import "./panel.css";
import {
  clearSkip,
  fmtNum,
  isSkipped,
  loadStore,
  logMapKey,
  logOf,
  pendingDueDate,
  saveLog,
  saveSkip,
  todayStr,
  type Habit,
  type Lang,
  type Store,
} from "./model";
import { dict, type Dict } from "./i18n";
import { el, habitGlyph, icon } from "./dom";

let store: Store = { habits: [], logs: new Map(), skips: new Set(), settings: { weekStart: 0 } };
let lang: Lang = "zh";
let t: Dict = dict("zh");
let today = todayStr();
let lastKeys = "";

function showError(e: unknown): void {
  const msg = e instanceof Error ? e.message : String(e);
  void nt.ui.toast(msg || "failed").catch(() => undefined);
}

function pendingToday(): Habit[] {
  const ws = store.settings.weekStart;
  return store.habits.filter((h) => pendingDueDate(h, store, today, ws) === today);
}

async function complete(h: Habit): Promise<void> {
  try {
    if (isSkipped(store, h.id, today)) {
      await clearSkip(h.id, today);
      store.skips.delete(logMapKey(h.id, today));
    }
    const v = h.numeric ? (h.goal?.target ?? 1) : 1;
    await saveLog(h.id, today, v);
    store.logs.set(logMapKey(h.id, today), v);
  } catch (e) {
    showError(e);
  }
  render();
}

async function skip(h: Habit): Promise<void> {
  try {
    await saveSkip(h.id, today);
    store.skips.add(logMapKey(h.id, today));
  } catch (e) {
    showError(e);
  }
  render();
}

function render(): void {
  const root = document.getElementById("panel");
  if (!root) return;
  const items = pendingToday();
  root.replaceChildren();
  if (!items.length) return;

  const card = el("div", "panel-card");
  const head = el("div", "panel-head");
  const headIcon = el("span", "panel-head-icon");
  headIcon.append(icon("check", 14));
  head.append(headIcon, el("span", "panel-title", t.panelTitle));
  head.append(el("span", "panel-count", String(items.length)));
  card.append(head);

  for (const h of items) {
    const row = el("div", "p-row");
    row.style.setProperty("--habit", h.color);

    const av = el("span", "p-avatar");
    av.append(habitGlyph(h, 15));

    const info = el("div", "p-info");
    info.append(el("div", "p-name", h.name));
    const raw = logOf(store.logs, h.id, today);
    const done = h.numeric ? (raw ?? 0) : raw !== undefined ? 1 : 0;
    const target = h.numeric ? (h.goal?.target ?? 1) : 1;
    const unit = h.numeric && h.goal?.unit ? ` ${h.goal.unit}` : "";
    info.append(el("div", "p-goal", `${t.todayShort} ${fmtNum(done)}/${fmtNum(target)}${unit}`));

    const doneBtn = el("button", "p-btn p-done", t.panelDone);
    doneBtn.type = "button";
    doneBtn.setAttribute("aria-label", t.panelDoneAria(h.name));
    doneBtn.addEventListener("click", () => void complete(h));

    const skipBtn = el("button", "p-btn p-skip", t.panelSkip);
    skipBtn.type = "button";
    skipBtn.setAttribute("aria-label", t.panelSkipAria(h.name));
    skipBtn.addEventListener("click", () => void skip(h));

    row.append(av, info, doneBtn, skipBtn);
    card.append(row);
  }
  root.append(card);
}

async function reload(force = false): Promise<void> {
  try {
    const keys = (await nt.storage.keys()).sort().join(",");
    if (!force && keys === lastKeys) return;
    lastKeys = keys;
    store = await loadStore();
    render();
  } catch {
    /* keep the last good view */
  }
}

function checkMidnight(): void {
  const now = todayStr();
  if (now !== today) {
    today = now;
    render();
  }
}

async function boot(): Promise<void> {
  lang = nt.context.language === "en" ? "en" : "zh";
  t = dict(lang);
  today = todayStr();
  try {
    store = await loadStore();
    lastKeys = (await nt.storage.keys()).sort().join(",");
  } catch {
    /* empty */
  }
  render();
  nt.on("data", () => {
    void reload();
  });
  nt.on("context", (ctx) => {
    const l: Lang = ctx.language === "en" ? "en" : "zh";
    if (l !== lang) {
      lang = l;
      t = dict(lang);
      render();
    }
  });
  window.addEventListener("focus", () => void reload());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void reload();
  });
  window.setInterval(checkMidnight, 30000);
  window.setInterval(() => void reload(), 5000);
}

void boot();
