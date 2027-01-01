// Run after a build. Set NEXTTODO_COMPONENTS to a local copy of the host's components.ts
// to exercise the real controls as well as the bundled scripts, without accessing a live account.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const hostSource = process.env.NEXTTODO_COMPONENTS;
const native = hostSource && ts.transpileModule(
  fs.readFileSync(hostSource, "utf8").split('customElements.define("nt-select", NtSelect);')[0]
    .replace(/^import .*;$/gm, "") + '\ncustomElements.define("nt-select", NtSelect);',
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }
).outputText;
const browser = await chromium.launch(process.env.BROWSER_PATH
  ? { executablePath: process.env.BROWSER_PATH, headless: true }
  : { channel: process.env.BROWSER_CHANNEL || "msedge", headless: true });
const errors = [];
const day = "2026-12-29";
const base = { name: "晨间散步", id: "walk", start: "2026-12-01", createdAt: 1, automatic: false,
  color: "#13806a", rules: [{from:"2026-12-01",plan:{type:"daily"}}] };
const entries = {
  "habit:walk": base,
  "habit:water": { ...base, id: "water", name: "喝水", group: "健康", color: "blue", numeric: true, goal: {target:20,unit:"杯"} },
  "habit:book": { ...base, id: "book", name: "阅读", group:"学习", color: "purple",
    rules:[{from:"2026-12-01",plan:{type:"free"}}] },
  "log:water:2026-12-29": 10, "log:walk:2026-12-28":1, settings:{weekStart:0,other:42,syncEnabled:true,deferEnabled:true,pinEnabled:true}
};
const testStyles = `
  :root { --nt-text:#192434; --nt-text-variant:#525e70; --nt-surface-low:#edf1f6;
    --nt-primary:#235db4; --nt-on-primary:#fff; --nt-group:#fff; --nt-on-primary-container:#193662;
    --nt-primary-container:#dfebff; --nt-outline:#748090; --nt-outline-variant:#c8d1d9;
    --nt-color-blue:#1a6df0; --nt-color-purple:#8849bf; --nt-error:#b11424; --nt-error-container:#fee;
    --nt-rail:#dde2ee; --nt-card-margin:12px; --nt-card-edge:0 2px 5px #1121330c;
    --nt-radius:16px; --nt-radius-small:8px; --nt-radius-button:20px; --nt-font-size:16px;
    --nt-title-weight:700; --nt-font-weight:400; --nt-font:Arial,sans-serif; --nt-title-font:Arial,sans-serif;
    --nt-line-height:1.45; background:#f4f6fb; }
  input,textarea{font:inherit;padding:8px;border-radius:8px;border:1px solid #c8d1d9}
  nt-button,nt-card,nt-chip,nt-switch,nt-segmented,nt-select {display:inline-flex}
  nt-card{display:block}
  nt-button:not(:defined){padding:10px}
  nt-select:not(:defined) option{display:none}`;
const parts = `.label,.note{padding:8px;color:var(--nt-text-variant)} .seg {min-height:40px}
  .seg button,.chip,.switch {min-height:36px;border:0;border-radius:12px;padding:0 10px}
  .switch {width:48px} .on{color:white;background:var(--nt-primary)}`;

async function frame(place, initial = entries, args, hostInit = { folders: [], tasks: [] }) {
  const page = await browser.newPage({ viewport: {width:390,height:860}, timezoneId:"America/New_York" });
  page.setDefaultTimeout(4000);
  page.on("pageerror", e => { console.error(place, e); errors.push(e.message); });
  await page.clock.setFixedTime(new Date(day + "T18:00:00Z"));
  await page.evaluate(({place,initial,args,hostInit}) => {
    const listeners = {};
    const db = window.db = structuredClone(initial);
    const host = window.host = structuredClone(hostInit);
    window.actions = [];
    let idSeq = 0;
    window.nextId = () => "new-id-" + (++idSeq);
    window.emit = name => Promise.all((listeners[name] || []).map(f => f(nt.context)));
    window.today = "2026-12-29";
    window.nt = {
      context:{
        place: place === "postpone" ? "dialog" : place,
        id: place === "postpone" ? "postpone" : place === "dialog" ? "amount" : undefined,
        plugin: "file/regular-life", language:"zh", args
      },
      id: window.nextId,
      on(name,f){ (listeners[name] ??= []).push(f); },
      storage:{
        keys:async()=>Object.keys(db), get:async k=>structuredClone(db[k]),
        set:async(k,v)=>{ window.actions.push(["set",k]); db[k]=structuredClone(v); void window.emit("data"); },
        remove:async k=>{ delete db[k]; void window.emit("data"); }
      },
      data: async()=>structuredClone({
        folders: host.folders, tasks: host.tasks.map(t=>({...t, status: t.dropped ? "dropped" : t.done_at != null ? "done" : "ready"}))
      }),
      apply: async(ops)=>{
        window.actions.push(["apply", structuredClone(ops)]);
        for (const op of ops) {
          if (op.op === "folder.create") host.folders.push({id:op.id, name:op.name, parent_id:null, access:op.access, show:op.show,
            plugin:{id:nt.context.plugin, access:op.access}});
          else if (op.op === "task.create") host.tasks.push({id:op.id, title:op.title, description:op.description ?? "",
            folder_id:op.folder_id ?? null, due:op.due ?? null, done_at: op.done ? Date.now() : null, dropped:false});
          else if (op.op === "task.update") {
            const t = host.tasks.find(t=>t.id===op.id);
            if (t) {
              if (op.title !== undefined) t.title = op.title;
              if (op.due !== undefined) t.due = op.due;
              if (op.done !== undefined) t.done_at = op.done ? Date.now() : null;
            }
          } else if (op.op === "task.delete") {
            host.tasks = host.tasks.filter(t=>t.id!==op.id);
          }
        }
      },
      ui:{
        onBack:f=>{ window.back=f; return ()=>{ window.back=null; }; },
        go:async(...x)=>window.actions.push(x), toast:async msg=>window.actions.push(["toast",msg]),
        close:async(result)=>{ window.actions.push(result === undefined ? ["close"] : ["close", structuredClone(result)]); },
        dialog:async(...x)=>{window.actions.push(x);return null;},
        confirm:async()=>true, pickLook:async()=>({color:"green",icon:"book"}),
        pickDate:async()=>"2026-12-20", showKeyboard:async()=>{}
      },
    };
  }, {place,initial,args,hostInit});
  const file = place==="page" ? "index" : place==="settings" ? "settings" : place==="background" ? "background" : "panel";
  const html=fs.readFileSync("dist/plugin/"+file+".html","utf8");
  const host = native ? `<script data-nt='${JSON.stringify({look:{parts}})}'></script><script>${native}</script>` : "";
  await page.setContent(html.replace("<head>", () => "<head><style>"+testStyles+"</style>"+host));
  if (place !== "background") await page.waitForFunction(()=>document.querySelector("#app > *, #panel > *"));
  return page;
}

async function select(page, selector, value) {
  await page.locator(selector).evaluate((node, v)=>{
    node.setAttribute("value",v);
    node.dispatchEvent(new Event("change",{bubbles:true}));
  },value);
}
async function checkLayout(page, name) {
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({width,height:860});
    const overflow = await page.evaluate(()=>Array.from(document.querySelectorAll(
      "html,body,.habit,.form-card,.p-row,.actions,.week,.settings-body,.top,.amount"
    )).filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>x.className||x.tagName));
    assert.deepEqual(overflow,[],name+" overflow at "+width+": "+overflow.join());
  }
  await page.setViewportSize({width:390,height:860});
}
try {
  const main=await frame("page");
  assert.equal(await main.locator(".habit").count(),3);
  await checkLayout(main,"week");
  for (const width of [320, 360, 390, 430, 768]) {
    await main.setViewportSize({width, height:860});
    const aligned = await main.locator(".habit").evaluateAll(rows => rows.every(row => {
      const rect = selector => row.querySelector(selector).getBoundingClientRect();
      const button = rect(".skip-btn");
      const name = rect(".name-btn");
      return Math.abs(button.right - rect(".info").right) < 1 &&
        Math.abs(button.top - name.top) < 1 && name.right <= button.left &&
        button.bottom <= rect(".last-note").top && button.bottom <= rect(".meta").top;
    }));
    assert.ok(aligned, "phone skip alignment at " + width);
  }
  await main.setViewportSize({width:390,height:860});
  console.log("PASS mobile skip alignment: 320, 360, 390, 430, 768");
  await main.click(".quick");
  assert.deepEqual(await main.evaluate(()=>actions[0]),["shortcut",{id:"checkin"}]);
  await main.evaluate(async()=>{ db["log:water:2026-12-29"]=13; await emit("data"); });
  await main.waitForFunction(()=>document.querySelectorAll(".habit")[1].textContent.includes("13/20"));
  assert.equal(await main.evaluate(()=>actions.filter(a=>a[0]==="set").length),0);
  await main.locator(".habit").nth(1).locator(".avatar").click();
  assert.deepEqual(await main.evaluate(()=>actions.at(-1)[1].args),{id:"water",date:day});
  await main.locator(".habit").first().locator(".skip-btn").click();
  await main.click(".today .skipped");
  assert.equal(await main.evaluate(()=>db["skip:walk:2026-12-29"]),undefined);
  await main.locator(".habit").first().locator(".avatar").click();
  await main.waitForSelector(".avatar.done");
  await main.click(".nav-btn");
  await main.locator(".habit").first().locator(".dot").first().click();
  assert.equal(await main.evaluate(()=>db["log:walk:2026-12-20"]),1);
  await main.click(".period-btn");
  await select(main,".group-select","1");
  assert.equal(await main.locator(".habit").count(),1);
  await main.click(".add-btn");
  await main.fill(".name-input","读书");
  await main.click(".look");
  await main.evaluate(async()=>{ db.settings.weekStart=1; await emit("data"); });
  assert.equal(await main.inputValue(".name-input"),"读书");
  await select(main,".plan-options","interval");
  await checkLayout(main,"form");
  await main.click(".save-btn");
  await main.waitForSelector(".matrix");
  const created=await main.evaluate(()=>db[Object.keys(db).find(k=>k.startsWith("habit:new-id"))]);
  assert.equal(created.icon,"book");
  assert.equal(created.rules[0].plan.type,"interval");
  await main.locator(".name-btn").last().click();
  await main.fill(".name-input","未保存的草稿");
  await main.evaluate(async()=>{ db[Object.keys(db).find(k=>k.startsWith("habit:new-id"))].name="来自其他设备"; await emit("data"); });
  await main.waitForTimeout(50);
  await main.click(".save-btn");
  await main.waitForSelector(".form-error:not(:empty)");
  assert.equal(await main.evaluate(()=>db[Object.keys(db).find(k=>k.startsWith("habit:new-id"))].name),"来自其他设备");
  await main.evaluate(()=>window.back());
  await main.waitForSelector(".matrix");
  await main.clock.setFixedTime(new Date("2026-12-30T15:00:00Z"));
  await main.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
  await main.waitForFunction(()=>document.querySelector(".date").textContent.includes("30"));
  console.log("PASS week, edits, groups, skip/undo, same-key events, back, midnight");

  const quick=await frame("shortcut");
  await checkLayout(quick,"shortcut");
  await quick.locator(".p-done").nth(1).click();
  await quick.fill(".amount-input","3");
  await quick.evaluate(async()=>{ db["log:water:2026-12-29"]=12; await emit("data"); });
  await quick.waitForFunction(()=>document.querySelector(".amount .muted").textContent.includes("12 / 20"));
  assert.equal(await quick.inputValue(".amount-input"),"3");
  await checkLayout(quick,"amount");
  await quick.click(".save");
  await quick.waitForSelector(".p-row");
  assert.equal(await quick.evaluate(()=>db["log:water:2026-12-29"]),15);
  await quick.locator(".p-done").nth(1).click();
  await quick.click(".fill");
  await quick.waitForSelector(".p-row");
  assert.equal(await quick.evaluate(()=>db["log:water:2026-12-29"]),20);
  await quick.locator(".p-done").last().click();
  await quick.fill(".amount-input","2");
  await quick.press(".amount-input","Enter");
  await quick.waitForSelector(".p-row");
  assert.equal(await quick.evaluate(()=>db["log:water:2026-12-29"]),22);

  const dialog=await frame("dialog",entries,{id:"water",date:day});
  await dialog.fill(".amount-input","4");
  await dialog.click(".save");
  assert.equal(await dialog.evaluate(()=>db["log:water:2026-12-29"]),14);
  assert.equal(await dialog.evaluate(()=>actions.at(-1)[0]),"close");
  const panel=await frame("panel");
  await panel.locator(".p-done").first().click();
  await panel.waitForFunction(()=>document.querySelectorAll(".p-row").length===2);
  await panel.locator(".p-done").first().click();
  assert.equal(await panel.evaluate(()=>actions.at(-1)[0]),"amount");
  await panel.locator(".p-skip").last().click();
  assert.equal(await panel.evaluate(()=>db["skip:book:2026-12-29"]),1);
  console.log("PASS shortcut, live numeric editor, fill, continue, dialog, panel");

  // Sync: background mirrors today's pending habits into the plugin's own NextTodo folder.
  const bg=await frame("background");
  await bg.waitForFunction(()=>window.host.tasks.length===3);
  const host0=await bg.evaluate(()=>({folders:host.folders,tasks:host.tasks,
    syncKeys:Object.keys(db).filter(k=>k.startsWith("sync"))}));
  assert.equal(host0.folders.length,1);
  assert.equal(host0.folders[0].name,"规律生活");
  assert.deepEqual(host0.folders[0].show,["tree","next"]);
  assert.equal(host0.folders[0].plugin.access,"edit");
  assert.deepEqual(host0.tasks.map(t=>t.title).sort(),["晨间散步","喝水","阅读"].sort());
  assert.ok(host0.tasks.every(t=>t.due.date===day&&t.done_at===null&&t.folder_id===host0.folders[0].id));
  assert.ok(host0.syncKeys.includes("syncFolder"));
  // completing the task in NextTodo checks the habit in; numeric fills to goal and un-checking restores the old value
  await bg.evaluate(()=>{ host.tasks.find(t=>t.title==="晨间散步").done_at=Date.now(); window.dispatchEvent(new Event("pageshow")); });
  await bg.waitForFunction(()=>window.db["log:walk:2026-12-29"]===1);
  await bg.evaluate(()=>{ host.tasks.find(t=>t.title==="喝水").done_at=Date.now(); window.dispatchEvent(new Event("pageshow")); });
  await bg.waitForFunction(()=>window.db["log:water:2026-12-29"]===20);
  await bg.evaluate(()=>{ host.tasks.find(t=>t.title==="喝水").done_at=null; window.dispatchEvent(new Event("pageshow")); });
  await bg.waitForFunction(()=>window.db["log:water:2026-12-29"]===10);
  await bg.evaluate(()=>{ host.tasks.find(t=>t.title==="晨间散步").done_at=null; window.dispatchEvent(new Event("pageshow")); });
  await bg.waitForFunction(()=>window.db["log:walk:2026-12-29"]===undefined);
  // checking in inside the plugin ticks the host task; skipping removes it from the host today
  await bg.evaluate(()=>{ db["log:book:2026-12-29"]=1; window.dispatchEvent(new Event("pageshow")); });
  await bg.waitForFunction(()=>window.host.tasks.find(t=>t.title==="阅读").done_at!==null);
  // undoing that check-in in the plugin unticks the host task instead of checking it back in
  await bg.evaluate(()=>{ delete db["log:book:2026-12-29"]; window.dispatchEvent(new Event("pageshow")); });
  await bg.waitForFunction(()=>window.host.tasks.find(t=>t.title==="阅读").done_at===null);
  assert.equal(await bg.evaluate(()=>db["log:book:2026-12-29"]),undefined);
  await bg.evaluate(()=>{ db["log:book:2026-12-29"]=1; window.dispatchEvent(new Event("pageshow")); });
  await bg.waitForFunction(()=>window.host.tasks.find(t=>t.title==="阅读").done_at!==null);
  await bg.evaluate(()=>{ db["skip:water:2026-12-29"]=1; window.dispatchEvent(new Event("pageshow")); });
  await bg.waitForFunction(()=>!window.host.tasks.some(t=>t.title==="喝水"));
  await bg.evaluate(()=>{ delete db["skip:water:2026-12-29"]; window.dispatchEvent(new Event("pageshow")); });
  await bg.waitForFunction(()=>window.host.tasks.some(t=>t.title==="喝水"&&t.done_at===null));
  // deleting a task in NextTodo is respected for the rest of the day
  await bg.evaluate(()=>{ host.tasks=host.tasks.filter(t=>t.title!=="喝水"); window.dispatchEvent(new Event("pageshow")); });
  await bg.waitForFunction(()=>Object.keys(db).some(k=>k.startsWith("syncgone:water:")));
  await bg.evaluate(()=>window.dispatchEvent(new Event("pageshow")));
  await bg.waitForTimeout(120);
  assert.equal(await bg.evaluate(()=>window.host.tasks.some(t=>t.title==="喝水")),false);
  // a new day rolls the folder forward: yesterday's undone mirror disappears, today's come back
  await bg.clock.setFixedTime(new Date("2026-12-30T15:00:00Z"));
  await bg.evaluate(()=>window.dispatchEvent(new Event("pageshow")));
  await bg.waitForFunction(()=>window.host.tasks.some(t=>t.title==="晨间散步"&&t.due.date==="2026-12-30"));
  const host1=await bg.evaluate(()=>host.tasks);
  assert.equal(host1.some(t=>t.title==="晨间散步"&&t.due.date===day),false);
  assert.ok(host1.some(t=>t.title==="阅读"&&t.due.date===day&&t.done_at!==null));
  assert.ok(host1.filter(t=>t.due.date==="2026-12-30").length===3);
  // turning syncing off removes the mirrored tasks and bookkeeping; turning it on brings today's tasks back
  await bg.evaluate(async()=>{ db.settings={weekStart:0,other:42,syncEnabled:false}; await emit("data"); window.dispatchEvent(new Event("pageshow")); });
  await bg.waitForFunction(()=>window.host.tasks.length===0);
  assert.equal(await bg.evaluate(()=>Object.keys(db).filter(k=>k.startsWith("sync:")||k.startsWith("syncgone:")).length),0);
  assert.equal(await bg.evaluate(()=>typeof db.syncFolder), "string");
  await bg.evaluate(async()=>{ db.settings={weekStart:0,other:42,syncEnabled:true}; await emit("data"); window.dispatchEvent(new Event("pageshow")); });
  await bg.waitForFunction(()=>window.host.tasks.length===3);
  assert.equal(await bg.evaluate(()=>window.host.folders.length),1);
  console.log("PASS host sync: folder, two-way done/undo, numeric fill/restore, skip, delete tombstone, day rollover, disable/enable");

  // A deferral moves the synced task to the target day and keeps it out of today's tasks.
  const bgDefer=await frame("background", { ...entries, "defer:walk":{from:day,to:"2026-12-31"} });
  await bgDefer.waitForFunction(()=>window.host.tasks.length===3);
  const deferTasks=await bgDefer.evaluate(()=>host.tasks.map(t=>({title:t.title,due:t.due.date})));
  assert.deepEqual(deferTasks.find(t=>t.title==="晨间散步"), {title:"晨间散步",due:"2026-12-31"});
  assert.equal(deferTasks.filter(t=>t.due===day).length,2);
  await bgDefer.close();
  console.log("PASS host sync follows a deferral to its target day");

  // Postpone dialog: quick chip and validation write the deferral key and close with a result.
  const postpone=await frame("postpone", entries, {id:"water",date:day});
  await postpone.waitForSelector(".postpone-confirm");
  assert.equal(await postpone.locator(".amount-title").textContent(),"喝水");
  await checkLayout(postpone,"postpone");
  await postpone.fill(".amount-input","0");
  await postpone.click(".postpone-confirm");
  await postpone.waitForSelector(".error:not(:empty)");
  assert.equal(await postpone.evaluate(()=>db["defer:water"]),undefined);
  await postpone.locator(".postpone-chip").nth(2).click();
  assert.equal(await postpone.inputValue(".amount-input"),"3");
  await postpone.click(".postpone-confirm");
  await postpone.waitForFunction(()=>window.db["defer:water"]!==undefined);
  assert.deepEqual(await postpone.evaluate(()=>db["defer:water"]),{from:day,to:"2027-01-01"});
  assert.deepEqual(await postpone.evaluate(()=>actions.at(-1)),["close",{postponed:true,days:3}]);
  await postpone.close();
  console.log("PASS postpone dialog: validation, quick chip, close result");

  // Main page shows a deferred habit as postponed and offers postpone on pending rows.
  const deferredPage=await frame("page", { ...entries, "defer:walk":{from:day,to:"2026-12-30"} });
  await deferredPage.waitForSelector(".habit");
  const walkRow=deferredPage.locator(".habit").first();
  assert.ok((await walkRow.textContent()).includes("已延期至 12-30"));
  assert.equal(await walkRow.locator(".avatar").isDisabled(),true);
  assert.equal(await walkRow.locator(".postpone-btn").count(),0);
  assert.equal(await walkRow.locator(".skip-btn").count(),0);
  assert.equal(await walkRow.locator(".pin-btn").count(),1);
  assert.equal(await walkRow.locator(".today .dot-mark svg.dot-arrow-svg path").count(),1);
  assert.equal(await walkRow.locator(".today .dot").isDisabled(),true);
  assert.equal(await walkRow.locator(".goal.defer-cancel").textContent(),"已延期");
  await walkRow.locator(".goal.defer-cancel").click();
  await deferredPage.waitForFunction(()=>db["defer:walk"]===undefined);
  await walkRow.locator(".postpone-btn").waitFor();
  await deferredPage.locator(".habit").nth(1).locator(".postpone-btn").click();
  const openDialog=await deferredPage.evaluate(()=>actions.at(-1));
  assert.equal(openDialog[0],"postpone");
  assert.deepEqual(openDialog[1].args,{id:"water",date:day});
  await checkLayout(deferredPage,"deferred row");
  await deferredPage.close();

  // Checking in on the page syncs the host task right away.
  const pageSync=await frame("page");
  await pageSync.waitForSelector(".habit");
  await pageSync.locator(".habit").first().locator(".avatar").click();
  await pageSync.waitForSelector(".avatar.done");
  await pageSync.waitForFunction(()=>window.host.tasks.length===3);
  const syncedWalk=await pageSync.evaluate(()=>host.tasks.find(t=>t.title==="晨间散步"));
  assert.ok(syncedWalk.done_at!==null);
  assert.equal(await pageSync.evaluate(()=>host.folders.length),1);
  await pageSync.close();
  console.log("PASS page check-in syncs the host task immediately");

  // A multi-day deferral shows the drawn arrow on every postponed day, even for interval rest days,
  // and cancelling it mid-window brings the habit back as pending today.
  const intervalEntries = {
    "habit:stretch": {...base,id:"stretch",name:"拉伸",rules:[{from:"2026-12-01",plan:{type:"interval",every:3,rolling:true}}]},
    "log:stretch:2026-12-26":1,
    "defer:stretch":{from:"2026-12-28",to:"2026-12-31"},
    settings:{weekStart:0,syncEnabled:false,deferEnabled:true}
  };
  const restDefer=await frame("page", intervalEntries);
  await restDefer.waitForSelector(".habit");
  const stretchRow=restDefer.locator(".habit").first();
  assert.equal(await stretchRow.locator(".today .dot-mark svg.dot-arrow-svg path").count(),1);
  assert.equal(await stretchRow.locator(".today .dot").evaluate(el=>el.classList.contains("skip")),false);
  await stretchRow.locator(".goal.defer-cancel").click();
  await restDefer.waitForFunction(()=>db["defer:stretch"]?.to===window.today);
  assert.equal(await restDefer.evaluate(()=>db["defer:stretch"].from),"2026-12-28");
  await stretchRow.locator(".postpone-btn").waitFor();
  assert.equal(await stretchRow.locator(".today .dot-mark svg.dot-arrow-svg").count(),0);
  await restDefer.close();
  console.log("PASS multi-day deferral arrows and cancel mid-window restores today");

  // Turning the postpone feature off hides the postpone actions on the page and in the panel, keeping skip and pin.
  const noDefer=await frame("page",{ ...entries, settings:{weekStart:0,deferEnabled:false,pinEnabled:true} });
  await noDefer.waitForSelector(".habit");
  assert.equal(await noDefer.locator(".postpone-btn").count(),0);
  assert.equal(await noDefer.locator(".skip-btn").count(),3);
  assert.equal(await noDefer.locator(".pin-btn").count(),3);
  await checkLayout(noDefer,"no postpone");
  await noDefer.close();
  const noDeferPanel=await frame("panel",{ ...entries, settings:{weekStart:0,deferEnabled:false,pinEnabled:true} });
  await noDeferPanel.waitForSelector(".p-row");
  assert.equal(await noDeferPanel.locator(".p-postpone").count(),0);
  assert.equal(await noDeferPanel.locator(".p-skip").count(),3);
  await noDeferPanel.close();
  console.log("PASS postpone feature switch hides page and panel entry");

  // Pin toggles above unpinned habits; drag moves a row within its group without rewriting others.
  const orderedEntries=Object.fromEntries([["a","甲"],["b","乙"],["c","丙"]].map(([id,name],i)=>["habit:"+id,
    {...base,id,name,order:i,createdAt:i+1}]));
  const sortPage=await frame("page", { ...orderedEntries, settings:{weekStart:0,pinEnabled:true} });
  await sortPage.waitForSelector(".drag-hint");
  assert.equal(await sortPage.locator(".habit").count(),3);
  await sortPage.locator('.habit[data-habit-id="c"] .pin-btn').click();
  await sortPage.waitForFunction(()=>db["habit:c"].pinned===true);
  await sortPage.waitForFunction(()=>document.querySelector(".habit").dataset.habitId==="c");
  assert.equal(await sortPage.locator('.habit[data-habit-id="c"] .pin-btn').getAttribute("aria-pressed"),"true");
  await sortPage.locator('.habit[data-habit-id="c"] .pin-btn').click();
  await sortPage.waitForFunction(()=>db["habit:c"].pinned===undefined);
  await sortPage.waitForFunction(()=>document.querySelector(".habit").dataset.habitId==="a");
  // drag 甲 below 丙 with the mouse
  const fromBox=await sortPage.locator('.habit[data-habit-id="a"] .last-note').boundingBox();
  const toBox=await sortPage.locator('.habit[data-habit-id="c"]').boundingBox();
  await sortPage.mouse.move(fromBox.x+6,fromBox.y+4);
  await sortPage.mouse.down();
  await sortPage.mouse.move(toBox.x+toBox.width/2,toBox.y+toBox.height-10,{steps:6});
  await sortPage.waitForFunction(()=>document.querySelector(".habit.is-dragging")?.dataset.habitId==="a");
  await sortPage.mouse.up();
  await sortPage.waitForFunction(()=>Object.keys(db).filter(k=>k.startsWith("habit:")).map(k=>db[k]).find(h=>h.id==="a").order>db["habit:c"].order);
  await sortPage.waitForFunction(()=>[...document.querySelectorAll(".habit")].map(r=>r.dataset.habitId).join()==="b,c,a");
  const orders=await sortPage.evaluate(()=>Object.fromEntries(Object.keys(db).filter(k=>k.startsWith("habit:")).map(k=>[db[k].id,db[k].order])));
  assert.equal(orders.a>orders.c,true);
  assert.equal(orders.b,1);
  assert.equal(orders.c,2);
  await checkLayout(sortPage,"pinned and reordered");
  await sortPage.close();
  console.log("PASS pin/unpin and drag reorder");

  const settings=await frame("settings");
  await select(settings,"nt-segmented","1");
  assert.deepEqual(await settings.evaluate(()=>db.settings),{weekStart:1,other:42,syncEnabled:true,deferEnabled:true,pinEnabled:true});
  assert.equal(await settings.getAttribute(".sync-toggle","aria-checked"),"true");
  assert.equal(await settings.getAttribute(".defer-toggle","aria-checked"),"true");
  assert.equal(await settings.getAttribute(".pin-toggle","aria-checked"),"true");
  await settings.click(".defer-toggle");
  await settings.waitForFunction(()=>db.settings.deferEnabled===false);
  assert.deepEqual(await settings.evaluate(()=>db.settings),{weekStart:1,other:42,syncEnabled:true,deferEnabled:false,pinEnabled:true});
  assert.equal(await settings.getAttribute(".defer-toggle","aria-checked"),"false");
  await settings.click(".pin-toggle");
  await settings.waitForFunction(()=>db.settings.pinEnabled===false);
  assert.deepEqual(await settings.evaluate(()=>db.settings),{weekStart:1,other:42,syncEnabled:true,deferEnabled:false,pinEnabled:false});
  assert.equal(await settings.getAttribute(".pin-toggle","aria-checked"),"false");
  await settings.click(".sync-toggle");
  await settings.waitForFunction(()=>db.settings.syncEnabled===false);
  assert.deepEqual(await settings.evaluate(()=>db.settings),{weekStart:1,other:42,syncEnabled:false,deferEnabled:false,pinEnabled:false});
  assert.equal(await settings.getAttribute(".sync-toggle","aria-checked"),"false");
  await settings.click(".sync-toggle");
  await settings.waitForFunction(()=>db.settings.syncEnabled===true);
  await settings.click(".defer-toggle");
  await settings.waitForFunction(()=>db.settings.deferEnabled===true);
  assert.equal(await settings.getAttribute(".defer-toggle","aria-checked"),"true");
  await settings.click(".pin-toggle");
  await settings.waitForFunction(()=>db.settings.pinEnabled===true);
  assert.equal(await settings.getAttribute(".pin-toggle","aria-checked"),"true");
  await checkLayout(settings,"settings");
  const freshSettings=await frame("settings",{ settings:{weekStart:0} });
  assert.equal(await freshSettings.getAttribute(".sync-toggle","aria-checked"),"false");
  assert.equal(await freshSettings.getAttribute(".defer-toggle","aria-checked"),"false");
  assert.equal(await freshSettings.getAttribute(".pin-toggle","aria-checked"),"false");
  await freshSettings.close();

  // Pin is off by default: no star buttons, plain drag hint; existing pinned habits still sort first.
  const pinOff=await frame("page",{ ...orderedEntries, "habit:p":{...base,id:"p",name:"置顶项",order:5,createdAt:9,pinned:true}, settings:{weekStart:0} });
  await pinOff.waitForSelector(".habit");
  assert.equal(await pinOff.locator(".pin-btn").count(),0);
  assert.equal(await pinOff.locator(".drag-hint").textContent(),"长按拖动调整顺序");
  assert.equal(await pinOff.locator(".habit").first().getAttribute("data-habit-id"),"p");
  await checkLayout(pinOff,"pin feature off");
  await pinOff.close();
  console.log("PASS pin feature switch hides star and keeps existing pinned order");
  const long = "Long habit title ".repeat(10);
  const many=await frame("page",Object.fromEntries(Array.from({length:80},(_,i)=>["habit:"+i,
    {...base,id:String(i),name:i===0?long:base.name+i,group:i%2?"组一":"组二"}])));
  assert.equal(await many.locator(".habit").count(),80);
  await checkLayout(many,"80 habits");
  await many.close();
  const empty=await frame("shortcut",{});
  await empty.waitForSelector(".open");
  for (const view of [main,settings,quick,panel,empty]) {
    await view.evaluate(async()=>{
      nt.context.language="en";
      document.documentElement.style.setProperty("--nt-font-size","20px");
      document.documentElement.style.setProperty("--nt-group","#252526");
      document.documentElement.style.setProperty("--nt-text","#fff");
      await emit("context");
    });
    await checkLayout(view,"large font, en");
  }
  assert.equal(await main.locator(".quick").textContent(),"Quick check-in");
  assert.deepEqual(errors,[]);
  console.log("PASS settings, empty shortcut, zh/en, large text, 320–1440 px",native?"with host components":"with test stubs");
} finally {
  await browser.close();
}
