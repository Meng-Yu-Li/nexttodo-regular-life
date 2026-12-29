import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays, cleanDeleted, daySummary, diffDays, isDueRaw, lastInfo, loadStore, logKey,
  logMapKey, metOn, pendingToday, recordAmount, removeHabit, ruleAt, startOfWeek, streak,
  todayStr, totalDays, weekDates,
} from "../src/model.ts";

const date = "2026-12-29";
function habit(plan = { type: "daily" }, id = "old8char") {
  return { id, name: "阅读", automatic: false, start: "2026-11-01", createdAt: 1,
    numeric: false, goal: null, rules: [{ from: "2026-11-01", plan }] };
}
function db(entries = {}) {
  const map = new Map(Object.entries(entries));
  globalThis.nt = { storage: {
    get: async k => structuredClone(map.get(k)),
    keys: async () => [...map.keys()],
    set: async (k,v) => { map.set(k, structuredClone(v)); },
    remove: async k => { map.delete(k); },
  }};
  return map;
}

test("local dates cover leap day, DST boundaries, year end and both week starts", () => {
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(diffDays("2026-03-09", "2026-03-07"), 2);
  assert.equal(diffDays("2026-11-02", "2026-10-31"), 2);
  assert.equal(startOfWeek(date, 1), "2026-12-28");
  assert.equal(weekDates(startOfWeek(date, 0))[6], "2027-01-02");
});

test("legacy keys work with same-key edits, records and settings", async () => {
  const h = habit();
  h.numeric = true;
  h.goal = { target: 20, unit: "页" };
  const key = logKey(h.id, date);
  const map = db({ "habit:old8char": h, [key]: 10, settings: { weekStart: 0 } });
  const before = await loadStore();
  assert.equal(totalDays(h, before), 1);
  assert.equal(lastInfo(h, before, date, 0).status, "pending");
  map.set("habit:old8char", { ...h, name: "新名称" });
  map.set("settings", { weekStart: 1 });
  map.set(key, 20);
  const after = await loadStore();
  assert.equal(after.habits[0].name, "新名称");
  assert.equal(after.settings.weekStart, 1);
  assert.equal(metOn(h, after.logs, date), true);
  assert.equal(lastInfo(h, after, date, 1).status, "done");
  assert.deepEqual(daySummary(after, date, 1), { done: 1, due: 1 });
});

test("numeric updates read fresh amounts, preserve excess and reject stale inputs", async () => {
  const h = { ...habit(), numeric: true, goal: { target: 20, unit: "页" } };
  const day = todayStr();
  const key = logKey(h.id, day);
  const map = db({ "habit:old8char": h, [key]: 10 });
  const write = value => recordAmount(h, day, value, "changed");
  await write(3);
  assert.equal(map.get(key), 13);
  map.set(key, 14.1);
  await write(0.2);
  assert.equal(map.get(key), 14.3);
  await write("fill");
  assert.equal(map.get(key), 20);
  await write(4);
  await write("fill");
  assert.equal(map.get(key), 24);
  await assert.rejects(write(-1), /changed/);
  await assert.rejects(write(Infinity), /changed/);
  await assert.rejects(recordAmount(h, addDays(day, 1), 2, "future"), /future/);
  await write("clear");
  assert.equal(map.has(key), false);
  map.delete("habit:old8char");
  await assert.rejects(write(2), /changed/);
});

test("today's list matches the full store across all schedules including an overdue rolling habit", async () => {
  const plans = [{type:"daily"}, {type:"weekdays",days:[2]}, {type:"weekdays",days:[1]},
    {type:"interval",every:2,rolling:false}, {type:"interval",every:5,rolling:true},
    {type:"weekly",target:1}, {type:"free"}, {type:"interval",every:30,rolling:true}];
  const items = plans.map((p,i) => habit(p,String(i)));
  const map = db(Object.fromEntries(items.map(h => ["habit:"+h.id,h])));
  for (const id of ["4","7"]) map.set(logKey(id,"2026-12-16"),1);
  map.set(logKey("5", "2026-12-27"),1);
  map.set(logKey("0", "2026-11-01"),1);
  const full = await loadStore();
  const compact = await loadStore(date);
  assert.equal(compact.logs.has(logMapKey("0","2026-11-01")),false);
  for (const store of [full, compact]) {
    assert.deepEqual(items.map(h => pendingToday(h,store,date)), [true,true,false,true,true,false,true,false]);
    assert.equal(pendingToday(items[0], store, "2026-10-31"), false);
    store.settings.weekStart = 1;
    assert.equal(pendingToday(items[5],store,date),true);
  }
});

test("free habits do not inflate progress, skipping interrupts a streak and can be undone", async () => {
  for (const type of ["daily", "free"]) {
    const h = habit({type});
    db({ "habit:old8char": h, [logKey(h.id,addDays(date,-1))]:1 });
    const store = await loadStore();
    assert.equal(streak(h, store, date, 0).n,1);
    store.skips.add(logMapKey(h.id,date));
    assert.equal(streak(h, store, date, 0).n,0);
    assert.equal(pendingToday(h, store, date),false);
    assert.deepEqual(daySummary(store, date, 0), {due:type==="daily"?1:0,done:0});
    store.skips.clear();
    assert.equal(pendingToday(h, store, date),true);
    assert.equal(streak(h, store, date, 0).n,1);
  }
});

test("plan edits keep old dates and weekly streaks count completed weeks", async () => {
  const h = habit({type:"weekly",target:2});
  db({"habit:old8char":h, ...Object.fromEntries([1,2,8,9].map(d => [logKey(h.id,addDays(date,-d)),1]))});
  const store = await loadStore();
  assert.deepEqual(streak(h,store,date,0),{n:2,unit:"week"});
  assert.equal(isDueRaw(h,store,date,0),false);
  h.rules.push({from:date,plan:{type:"daily"}});
  assert.equal(ruleAt(h,addDays(date,-1)).plan.type,"weekly");
  assert.equal(isDueRaw(h,store,date,0),true);
});

test("cleanup is bounded, resumes and never deletes an unrelated out-of-order log", async () => {
  const h = habit();
  const other = logKey("newid",date);
  const map = db({ "habit:old8char":h, [other]:1 });
  for (let i=0;i<32;i++) map.set(logKey(h.id,addDays(date,-i)),1);
  map.set("skip:old8char:2026-01-01",1);
  await removeHabit(h);
  assert.equal(map.has("habit:old8char"),false);
  assert.equal(map.size,15);
  await cleanDeleted();
  assert.deepEqual([...map.keys()],[other]);
});
