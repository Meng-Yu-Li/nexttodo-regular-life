import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays, cleanDeleted, daySummary, deferHabit, diffDays, isDeferredOn, isDueRaw, lastInfo, loadStore,
  logKey, logMapKey, metOn, pendingToday, recordAmount, removeHabit, ruleAt, saveLog, startOfWeek, streak,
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
  assert.equal(after.settings.syncEnabled, false);
  assert.equal(after.settings.deferEnabled, false);
  assert.equal(after.settings.pinEnabled, false);
  map.set("settings", { weekStart: 0, syncEnabled: true, deferEnabled: true, pinEnabled: true });
  const on = await loadStore();
  assert.equal(on.settings.syncEnabled, true);
  assert.equal(on.settings.deferEnabled, true);
  assert.equal(on.settings.pinEnabled, true);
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

test("pinned habits sort above unpinned ones and only valid deferrals load", async () => {
  const a = { ...habit({ type: "daily" }, "a"), name: "A", order: 0, createdAt: 1 };
  const b = { ...habit({ type: "daily" }, "b"), name: "B", order: 1, createdAt: 2, pinned: true };
  const c = { ...habit({ type: "daily" }, "c"), name: "C", order: 2, createdAt: 3 };
  db({ "habit:a": a, "habit:b": b, "habit:c": c,
    "defer:a": { from: date, to: addDays(date, 3) },
    "defer:b": { from: date, to: "2026-12-01" },
    "defer:c": "bad" });
  const store = await loadStore();
  assert.deepEqual(store.habits.map(h => h.id), ["b", "a", "c"]);
  assert.equal(store.habits[0].pinned, true);
  assert.deepEqual(store.deferrals.get("a"), { from: date, to: addDays(date, 3) });
  assert.equal(store.deferrals.has("b"), false);
  assert.equal(store.deferrals.has("c"), false);
  assert.equal(pendingToday(c, store, date), true);
});

test("deferring snoozes without missing or breaking the streak, then returns on the target day", async () => {
  const h = habit({ type: "daily" });
  db({ "habit:old8char": h, [logKey(h.id, addDays(date, -2))]: 1, [logKey(h.id, addDays(date, -1))]: 1 });
  await deferHabit(h.id, date, addDays(date, 2));
  let store = await loadStore();
  const target = addDays(date, 2);
  assert.equal(store.deferrals.get(h.id).to, target);
  assert.equal(isDeferredOn(h, store, date), true);
  assert.equal(pendingToday(h, store, date), false);
  assert.equal(pendingToday(h, store, addDays(date, 1)), false);
  assert.equal(isDueRaw(h, store, date, 0), false);
  assert.deepEqual(daySummary(store, date, 0), { due: 0, done: 0 });
  assert.equal(streak(h, store, date, 0).n, 2);
  // target day: due and pending again; not yet met keeps the streak (today's grace)
  assert.equal(pendingToday(h, store, target), true);
  assert.equal(isDeferredOn(h, store, target), false);
  assert.equal(isDueRaw(h, store, target, 0), true);
  assert.deepEqual(daySummary(store, target, 0), { due: 1, done: 0 });
  assert.equal(lastInfo(h, store, target, 0).status, "pending");
  assert.equal(streak(h, store, target, 0).n, 2);
  // meeting the target day counts as the next scheduled success and skips the snoozed days
  await saveLog(h.id, target, 1);
  store = await loadStore();
  assert.equal(pendingToday(h, store, target), false);
  assert.equal(streak(h, store, target, 0).n, 3);
  // days after the target follow the normal schedule again
  assert.equal(isDueRaw(h, store, addDays(target, 1), 0), true);
});

test("a free habit can be deferred and comes back due on the target day without counting as planned", async () => {
  const h = habit({ type: "free" });
  db({ "habit:old8char": h });
  await deferHabit(h.id, date, addDays(date, 1));
  const store = await loadStore();
  const target = addDays(date, 1);
  assert.equal(pendingToday(h, store, date), false);
  assert.equal(pendingToday(h, store, target), true);
  assert.equal(isDueRaw(h, store, target, 0), false);
  assert.deepEqual(daySummary(store, target, 0), { due: 0, done: 0 });
});

test("deferring a rolling interval keeps the streak through the gap up to the target", async () => {
  const h = habit({ type: "interval", every: 3, rolling: true });
  db({ "habit:old8char": h, [logKey(h.id, "2026-12-26")]: 1 });
  await deferHabit(h.id, date, "2026-12-31");
  let store = await loadStore();
  assert.equal(streak(h, store, date, 0).n, 1);
  assert.equal(streak(h, store, addDays(date, 1), 0).n, 1);
  assert.equal(pendingToday(h, store, "2026-12-31"), true);
  await saveLog(h.id, "2026-12-31", 1);
  store = await loadStore("2026-12-31");
  assert.equal(streak(h, store, "2026-12-31", 0).n, 2);
});

test("cleaning a deleted habit also removes its deferral", async () => {
  const h = habit();
  const map = db({ "habit:old8char": h, "defer:old8char": { from: date, to: addDays(date, 2) } });
  await removeHabit(h);
  await cleanDeleted();
  assert.equal(map.has("defer:old8char"), false);
});
