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
const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || "msedge", headless: true});
const errors = [];
const day = "2026-12-29";
const base = { name: "晨间散步", id: "walk", start: "2026-12-01", createdAt: 1, automatic: false,
  color: "#13806a", rules: [{from:"2026-12-01",plan:{type:"daily"}}] };
const entries = {
  "habit:walk": base,
  "habit:water": { ...base, id: "water", name: "喝水", group: "健康", color: "blue", numeric: true, goal: {target:20,unit:"杯"} },
  "habit:book": { ...base, id: "book", name: "阅读", group:"学习", color: "purple",
    rules:[{from:"2026-12-01",plan:{type:"free"}}] },
  "log:water:2026-12-29": 10, "log:walk:2026-12-28":1, settings:{weekStart:0,other:42}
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

async function frame(place, initial = entries, args) {
  const page = await browser.newPage({ viewport: {width:390,height:860}, timezoneId:"America/New_York" });
  page.setDefaultTimeout(4000);
  page.on("pageerror", e => { console.error(place, e); errors.push(e.message); });
  await page.clock.setFixedTime(new Date(day + "T18:00:00Z"));
  await page.evaluate(({place,initial,args}) => {
    const listeners = {};
    const db = window.db = structuredClone(initial);
    window.actions = [];
    window.emit = name => Promise.all((listeners[name] || []).map(f => f(nt.context)));
    window.nt = {
      context:{place, language:"zh", args}, id:()=>"new-id",
      on(name,f){ (listeners[name] ??= []).push(f); },
      storage:{
        keys:async()=>Object.keys(db), get:async k=>structuredClone(db[k]),
        set:async(k,v)=>{ window.actions.push(["set",k]); db[k]=structuredClone(v); void window.emit("data"); },
        remove:async k=>{ delete db[k]; void window.emit("data"); }
      },
      ui:{
        onBack:f=>{ window.back=f; return ()=>{ window.back=null; }; },
        go:async(...x)=>window.actions.push(x), toast:async msg=>window.actions.push(["toast",msg]),
        close:async()=>window.actions.push(["close"]), dialog:async(...x)=>{window.actions.push(x);return null;},
        confirm:async()=>true, pickLook:async()=>({color:"green",icon:"book"}),
        pickDate:async()=>"2026-12-20", showKeyboard:async()=>{}
      },
    };
  }, {place,initial,args});
  const file = place==="page" ? "index" : place==="settings" ? "settings" : "panel";
  const html=fs.readFileSync("dist/plugin/"+file+".html","utf8");
  const host = native ? `<script data-nt='${JSON.stringify({look:{parts}})}'></script><script>${native}</script>` : "";
  await page.setContent(html.replace("<head>", () => "<head><style>"+testStyles+"</style>"+host));
  await page.waitForFunction(()=>document.querySelector("#app > *, #panel > *"));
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
  const created=await main.evaluate(()=>db["habit:new-id"]);
  assert.equal(created.icon,"book");
  assert.equal(created.rules[0].plan.type,"interval");
  await main.locator(".name-btn").last().click();
  await main.fill(".name-input","未保存的草稿");
  await main.evaluate(async()=>{ db["habit:new-id"].name="来自其他设备"; await emit("data"); });
  await main.waitForTimeout(50);
  await main.click(".save-btn");
  await main.waitForSelector(".form-error:not(:empty)");
  assert.equal(await main.evaluate(()=>db["habit:new-id"].name),"来自其他设备");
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

  const settings=await frame("settings");
  await select(settings,"nt-segmented","1");
  assert.deepEqual(await settings.evaluate(()=>db.settings),{weekStart:1,other:42});
  await checkLayout(settings,"settings");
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
