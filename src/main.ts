import "./style.css";
import {
  addDays,
  cleanDeleted,
  compareHabits,
  daySummary,
  deferKey,
  clearLog,
  clearSkip,
  fmtNum,
  habitKey,
  isDeferredOn,
  isDueOn,
  isDueRaw,
  isSkipped,
  lastInfo,
  logMapKey,
  logOf,
  metOn,
  metValue,
  pendingToday,
  planEquals,
  removeHabit,
  ruleAt,
  saveHabit,
  saveLog,
  saveSkip,
  startOfWeek,
  sunDow,
  statsStart,
  streak,
  todayStr,
  totalDays,
  weekDates,
  type Goal,
  type Habit,
  type Lang,
  type Plan,
  type PlanType,
  type Store,
} from "./model";
import { dict, fullDateLabel, shortDateLabel, type Dict } from "./i18n";
import { action, arrowRight, colorOf, component, el, habitGlyph, icon, lookIcon, tint } from "./dom";
import { openAmount, openPostpone, showError, watchStore } from "./live";
import { requestSync } from "./sync";

const PALETTE = ["blue", "orange", "green", "purple", "pink"];

interface FormState {
  mode: "new" | "edit";
  habitId?: string;
  original?: Habit;
  name: string;
  description: string;
  color: string;
  icon: string;
  group: string;
  numeric: boolean;
  target: string;
  unit: string;
  planType: PlanType;
  days: Set<number>;
  every: string;
  rolling: boolean;
  weekly: string;
  startDate: string | null;
  error: string;
}

interface AppState {
  store: Store;
  view: "list" | "form";
  form: FormState | null;
  group: string | null;
  weekOffset: number;
  today: string;
  lang: Lang;
  t: Dict;
}

const state: AppState = {
  store: { habits: [], logs: new Map(), skips: new Set(), deferrals: new Map(), settings: { weekStart: 0, syncEnabled: false, deferEnabled: false, pinEnabled: false } },
  view: "list",
  form: null,
  group: null,
  weekOffset: 0,
  today: todayStr(),
  lang: "zh",
  t: dict("zh"),
};

function defaultForm(today: string): FormState {
  const color = PALETTE[state.store.habits.length % PALETTE.length];
  return {
    mode: "new",
    name: "",
    description: "",
    color,
    icon: "check",
    group: state.group ?? "",
    numeric: false,
    target: "",
    unit: "",
    planType: "daily",
    days: new Set([1, 3, 5, 7]),
    every: "2",
    rolling: true,
    weekly: "3",
    startDate: today,
    error: "",
  };
}

function formFromHabit(h: Habit, today: string): FormState {
  const plan = ruleAt(h, today)?.plan ?? { type: "daily" as PlanType };
  const first = statsStart(h, state.store.logs);
  return {
    mode: "edit",
    habitId: h.id,
    original: h,
    name: h.name,
    description: h.description,
    color: h.color || PALETTE[0],
    icon: h.icon ?? "check",
    group: h.group,
    numeric: h.numeric,
    target: String(h.goal?.target ?? 1),
    unit: h.goal?.unit ?? "",
    planType: plan.type,
    days: new Set(plan.type === "weekdays" ? (plan.days ?? []) : [1, 3, 5, 7]),
    every: String(plan.type === "interval" ? (plan.every ?? 2) : 2),
    rolling: plan.type === "interval" ? plan.rolling !== false : true,
    weekly: String(plan.type === "weekly" ? (plan.target ?? 3) : 3),
    startDate: first,
    error: "",
  };
}

/* ---------- main list ---------- */

function goalText(h: Habit, today: string): string {
  const t = state.t;
  const store = state.store;
  const ws = store.settings.weekStart;
  if (isDeferredOn(h, store, today)) return t.deferredPill;
  if (isSkipped(store, h.id, today)) return t.skipped;
  const raw = logOf(store.logs, h.id, today);
  const plan = ruleAt(h, today)?.plan;
  const due = isDueOn(h, store, today, ws);
  const done = h.numeric ? (raw ?? 0) : raw !== undefined ? 1 : 0;
  const target = h.numeric ? (h.goal?.target ?? 1) : 1;
  const unit = h.numeric && h.goal?.unit ? ` ${h.goal.unit}` : "";

  if (plan?.type === "free") {
    if (h.numeric) return `${t.todayShort} ${fmtNum(done)}${unit}`;
    return `${t.todayShort} ${done}/1`;
  }
  if (due || raw !== undefined) {
    return `${t.todayShort} ${fmtNum(done)}/${fmtNum(target)}${unit}`;
  }
  if (plan?.type === "weekly") {
    const targetW = Math.max(1, Math.floor(plan.target ?? 1));
    const wk = startOfWeek(today, ws);
    let cnt = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(wk, i);
      if (d > today) break;
      if (metOn(h, store.logs, d)) cnt++;
    }
    if (cnt >= targetW) return t.weekMet;
  }
  return t.restToday;
}

function renderList(): HTMLElement {
  const t = state.t;
  const store = state.store;
  const ws = store.settings.weekStart;
  const today = state.today;
  const page = el("div", "page");

  const weekStartDate = addDays(startOfWeek(today, ws), -7 * state.weekOffset);
  const dates = weekDates(weekStartDate);

  const header = component("nt-card");
  const top = el("div", "top");
  const dateEl = el("h1", "date", fullDateLabel(state.lang, today));
  const topMain = el("div", "top-main");
  topMain.append(dateEl);
  if (store.habits.length) {
    const { due, done } = daySummary(store, today, ws);
    const summary = el("div", "summary", due ? `${t.todayCheck}  ${done} / ${due}` : t.noDue);
    if (due) {
      const progress = component("nt-progress");
      progress.setAttribute("value", String(done));
      progress.setAttribute("max", String(due));
      summary.append(progress);
    }
    topMain.append(summary);
  }
  const controls = el("div", "controls");

  const prevBtn = el("button", "nav-btn");
  prevBtn.type = "button";
  prevBtn.setAttribute("aria-label", t.prevWeek);
  prevBtn.title = t.prevWeek;
  prevBtn.append(icon("chevronLeft", 18));
  prevBtn.addEventListener("click", () => {
    state.weekOffset++;
    render();
  });

  const periodBtn = el("button", "period-btn", state.weekOffset === 0 ? t.recent : `${shortDateLabel(dates[0])} – ${shortDateLabel(dates[6])}`);
  periodBtn.type = "button";
  periodBtn.title = state.weekOffset === 0 ? t.recent : t.backToThisWeek;
  periodBtn.addEventListener("click", () => {
    if (state.weekOffset !== 0) {
      state.weekOffset = 0;
      render();
    }
  });

  const nextBtn = el("button", "nav-btn");
  nextBtn.type = "button";
  nextBtn.disabled = state.weekOffset <= 0;
  nextBtn.setAttribute("aria-label", t.nextWeek);
  nextBtn.title = t.nextWeek;
  nextBtn.append(icon("chevronRight", 18));
  nextBtn.addEventListener("click", () => {
    if (state.weekOffset > 0) {
      state.weekOffset--;
      render();
    }
  });

  const addBtn = action(t.add, undefined, "add-btn");
  addBtn.prepend(icon("plus", 16));
  addBtn.onclick = () => openForm(null);
  const weekNav = el("div", "week-nav");
  weekNav.append(prevBtn, periodBtn, nextBtn);
  if (store.habits.length) {
    const quick = action(t.quick, "tonal", "quick");
    quick.onclick = () => void nt.ui.go("shortcut", { id: "checkin" }).catch(showError);
    controls.append(quick);
  }
  controls.append(addBtn);
  top.append(topMain, controls);
  header.append(top);
  page.append(header);

  if (!store.habits.length) {
    const empty = el("div", "empty");
    const big = el("div", "empty-icon");
    big.append(icon("sprout", 38));
    const h2 = el("h2", "", t.emptyTitle);
    const p = el("p", "", t.emptyText);
    const btn = action(t.addLong);
    btn.onclick = () => openForm(null);
    empty.append(big, h2, p, btn);
    page.append(empty);
    return page;
  }

  const filters = el("div", "filters");
  const groups = [...new Set(store.habits.map(h => h.group))];
  if (groups.length < 2 || (state.group !== null && !groups.includes(state.group))) state.group = null;
  if (groups.length > 1) {
    const select = component("nt-select", "group-select");
    select.setAttribute("aria-label", t.groupLabel);
    select.append(new Option(t.all, "-1"));
    groups.forEach((name, i) => select.append(new Option(name || t.ungrouped, String(i))));
    select.setAttribute("value", String(state.group === null ? -1 : groups.indexOf(state.group)));
    select.onchange = () => {
      state.group = groups[Number(select.getAttribute("value"))] ?? null;
      render();
    };
    filters.append(select);
  }
  filters.append(weekNav);
  page.append(filters);
  const matrix = el("div", "matrix");
  const visible: Habit[] = [];
  for (const h of store.habits) {
    if (state.group !== null && h.group !== state.group) continue;
    visible.push(h);
    matrix.append(renderHabitRow(h, dates, today, ws));
  }
  page.append(matrix);
  const pinnedCount = visible.filter((h) => h.pinned).length;
  if (pinnedCount > 1 || visible.length - pinnedCount > 1) {
    page.append(el("div", "drag-hint", store.settings.pinEnabled ? t.dragHint : t.dragHintPlain));
  }
  return page;
}

function renderHabitRow(h: Habit, dates: string[], today: string, ws: 0 | 1): HTMLElement {
  const t = state.t;
  const store = state.store;
  const row = el("article", "habit" + (h.pinned ? " pinned" : ""));
  row.dataset.habitId = h.id;
  row.dataset.pinned = h.pinned ? "1" : "0";
  row.style.setProperty("--habit", tint(h.color));

  const metToday = metOn(h, store.logs, today);
  const todayPlan = ruleAt(h, today)?.plan;
  const todayDue = isDueOn(h, store, today, ws);
  const todayVal = logOf(store.logs, h.id, today);
  const skippedToday = isSkipped(store, h.id, today);
  const deferral = store.deferrals.get(h.id);
  const deferredToday = isDeferredOn(h, store, today);
  const restToday =
    today < statsStart(h, store.logs) || skippedToday || deferredToday || (todayPlan?.type === "interval" && !todayDue && todayVal === undefined);
  const avatar = el("button", "avatar" + (metToday ? " done" : "") + (restToday ? " rest" : ""));
  avatar.type = "button";
  avatar.disabled = restToday;
  const deferredLabel = deferredToday && deferral ? t.deferredUntil(shortDateLabel(deferral.to)) : "";
  const avatarLabel = restToday
    ? `${h.name} · ${deferredToday ? deferredLabel : skippedToday ? t.skipped : t.restToday}`
    : h.numeric ? `${t.record} ${h.name} ${today}` : t.valueAria(h.name, today, metToday);
  avatar.setAttribute("aria-label", avatarLabel);
  avatar.title = avatarLabel;
  avatar.append(metToday ? icon("check") : deferredToday ? icon("clock") : habitGlyph(h));
  avatar.addEventListener("click", () => {
    if (!restToday) onCheck(h, today);
  });

  const info = el("div", "info");
  const nameLine = el("div", "name-line");
  const nameBtn = el("button", "name-btn", h.name);
  nameBtn.type = "button";
  nameBtn.title = t.editAria(h.name);
  nameBtn.addEventListener("click", () => openForm(h));
  const li = lastInfo(h, store, today, ws);
  const statusLabel = {
    done: t.statusDone, skipped: t.statusSkipped, missed: t.statusMissed,
    pending: t.statusPending, none: t.statusNone,
  }[li.status];
  const lastNote = el(
    "span",
    "last-note",
    deferredToday && deferral ? deferredLabel : li.date ? t.lastNote(li.date.slice(5), statusLabel) : statusLabel,
  );
  nameLine.append(nameBtn, lastNote);
  const meta = el("div", "meta");
  const canCancelDefer = deferredToday && !!deferral;
  const goalCls = "goal" + (deferredToday ? " rest" : skippedToday ? " skipped" : restToday ? " rest" : "");
  let goal: HTMLElement;
  if (canCancelDefer) {
    const btn = el("button", goalCls + " defer-cancel", goalText(h, today));
    btn.type = "button";
    btn.title = t.cancelDefer;
    btn.setAttribute("aria-label", `${h.name} ${t.cancelDefer}`);
    btn.onclick = () => void cancelDefer(h);
    goal = btn;
  } else {
    goal = el("span", goalCls, goalText(h, today));
  }
  const total = el("span", "total");
  total.append(el("span", "", `${t.totalLabel} ${totalDays(h, store)}${t.dayShort}`));
  const sk = streak(h, store, today, ws);
  const st = el("span", "streak");
  st.append(el("span", "", `${t.streakLabel} ${sk.n}${sk.unit === "week" ? t.weekShort : t.dayShort}`));
  meta.append(goal, total, st);
  info.append(nameLine, meta);

  const actions = el("div", "row-actions");
  if (store.settings.pinEnabled) {
    const pinBtn = el("button", "pin-btn");
    pinBtn.type = "button";
    pinBtn.setAttribute("aria-pressed", String(h.pinned === true));
    pinBtn.setAttribute("aria-label", t.pinAria(h.name, h.pinned === true));
    pinBtn.title = h.pinned ? t.pinnedTitle : t.pinTitle;
    pinBtn.append(icon("star", 18));
    pinBtn.onclick = () => void togglePin(h);
    actions.append(pinBtn);
  }
  if (pendingToday(h, store, today)) {
    const postponeBtn = store.settings.deferEnabled ? action(t.postpone, "text", "postpone-btn") : null;
    if (postponeBtn) {
      postponeBtn.setAttribute("aria-label", t.postponeAria(h.name));
      postponeBtn.title = t.postpone;
      postponeBtn.onclick = () => void postponeHabit(h);
    }
    const skipBtn = action(t.skipThis, "text", "skip-btn");
    skipBtn.title = t.skipTitle(today);
    skipBtn.setAttribute("aria-label", `${h.name} ${t.skipThis}`);
    skipBtn.onclick = () => void writeDay(h, today, "skip");
    if (postponeBtn) actions.append(postponeBtn);
    actions.append(skipBtn);
  }
  info.append(actions);

  const week = el("div", "week");
  const ss = statsStart(h, store.logs);
  for (const d of dates) {
    const cell = el("div", "cell" + (d === today ? " today" : "") + (d > today ? " future" : ""));
    const label = el("span", "cd", String(Number(d.slice(8))));
    label.prepend(el("span", "weekday", t.weekdayHead[sunDow(d)]));
    cell.append(label);
    const rule = ruleAt(h, d);
    const val = logOf(store.logs, h.id, d);
    const met = !!rule && metValue(h, rule.plan, val);
    const skipped = isSkipped(store, h.id, d);
    const deferred = isDeferredOn(h, store, d);
    const dueRaw = isDueRaw(h, store, d, ws);
    const skip = !skipped && !deferred && rule?.plan.type === "interval" && d >= ss && !dueRaw && val === undefined;
    const dot = el(
      "button",
      "dot" +
        (met ? " done" : val !== undefined && h.numeric ? " partial" : "") +
        (skipped ? " skipped" : "") +
        (deferred ? " deferred" : "") +
        (skip ? " skip" : ""),
    );
    dot.type = "button";
    dot.disabled = d > today || d < ss || skip || deferred;
    const dotLabel = skipped
      ? `${h.name} ${d} ${t.undoSkip}`
      : deferred
        ? `${h.name} ${d} ${t.deferredPill}`
        : skip
          ? `${h.name} ${d} ${t.restToday}`
          : h.numeric ? `${t.record} ${h.name} ${d} · ${fmtNum(val ?? 0)} ${h.goal?.unit ?? ""}` : t.valueAria(h.name, d, met);
    dot.setAttribute("aria-label", dotLabel);
    dot.title = dotLabel;
    const mark = el("span", "dot-mark");
    if (met) {
      mark.append(icon("check", 14));
    } else if (deferred) {
      mark.append(arrowRight(16));
    } else if (skipped || skip) {
      mark.append(icon("x", 12));
    } else if (val !== undefined && h.numeric) {
      mark.append(el("span", "dot-val", fmtNum(val)));
    }
    dot.append(mark);
    if (!skip) {
      if (skipped) dot.addEventListener("click", () => void writeDay(h, d, "unskip"));
      else dot.addEventListener("click", () => onCheck(h, d));
    }
    cell.append(dot);
    week.append(cell);
  }

  row.append(avatar, info, week);
  const card = component("nt-card");
  card.append(row);
  return card;
}

const writing = new Set<string>();
async function writeDay(h: Habit, date: string, op: "skip" | "unskip" | "set" | "clear"): Promise<void> {
  const key = logMapKey(h.id, date);
  if (date > todayStr() || writing.has(key)) return;
  writing.add(key);
  try {
    if (op === "skip") await saveSkip(h.id, date);
    else if (op === "unskip") await clearSkip(h.id, date);
    else if (op === "clear") await clearLog(h.id, date);
    else await saveLog(h.id, date, 1);
    await refresh();
    void requestSync();
  } catch (e) {
    showError(e);
  } finally {
    writing.delete(key);
  }
}

async function onCheck(h: Habit, date: string): Promise<void> {
  if (date > todayStr()) return;
  if (!h.numeric) {
    return writeDay(h, date, logOf(state.store.logs, h.id, date) === undefined ? "set" : "clear");
  }
  try {
    const saved = await openAmount(h.id, date);
    await refresh();
    if (saved) void requestSync();
  } catch (error) {
    showError(error);
  }
}

async function postponeHabit(h: Habit): Promise<void> {
  if (!state.store.settings.deferEnabled) return;
  try {
    const saved = await openPostpone(h, state.today);
    await refresh();
    if (saved) void requestSync();
  } catch (error) {
    showError(error);
  }
}

const cancellingDefer = new Set<string>();

async function cancelDefer(h: Habit): Promise<void> {
  if (cancellingDefer.has(h.id)) return;
  cancellingDefer.add(h.id);
  try {
    const raw = await nt.storage.get(deferKey(h.id));
    if (raw && typeof raw === "object") {
      const { from, to } = raw as { from?: unknown; to?: unknown };
      const today = todayStr();
      // Cancelling on a day inside the deferral window brings the occurrence back today.
      if (typeof from === "string" && typeof to === "string" && today >= from && today < to && from < today) {
        await nt.storage.set(deferKey(h.id), { from, to: today } as never);
      } else {
        await nt.storage.remove(deferKey(h.id));
      }
    }
    await refresh();
    void requestSync();
  } catch (error) {
    showError(error);
  } finally {
    cancellingDefer.delete(h.id);
  }
}

/* ---------- pin & drag order ---------- */

const writingOrder = new Set<string>();

async function togglePin(h: Habit): Promise<void> {
  if (!state.store.settings.pinEnabled || writingOrder.has(h.id)) return;
  writingOrder.add(h.id);
  try {
    const raw = await nt.storage.get(habitKey(h.id));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
    const next = { ...(raw as Record<string, unknown>) };
    if ((raw as { pinned?: unknown }).pinned === true) delete next.pinned;
    else next.pinned = true;
    await nt.storage.set(habitKey(h.id), next as never);
    await refresh();
  } catch (error) {
    showError(error);
  } finally {
    writingOrder.delete(h.id);
  }
}

async function saveOrder(id: string, order: number): Promise<void> {
  const raw = await nt.storage.get(habitKey(id));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  await nt.storage.set(habitKey(id), { ...(raw as Record<string, unknown>), order } as never);
}

/** Renumber every habit by its current shown order (only used when the gap between neighbours runs out). */
async function renumberOrders(): Promise<void> {
  const all = [...state.store.habits].sort(compareHabits);
  const raws = await Promise.all(all.map((h) => nt.storage.get(habitKey(h.id))));
  for (let i = 0; i < all.length; i++) {
    if (all[i].order === i) continue;
    const raw = raws[i];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    await nt.storage.set(habitKey(all[i].id), { ...(raw as Record<string, unknown>), order: i } as never);
  }
}

/** Move `id` to the slot between `prevId` and `nextId` (either may be absent) within its pin group. */
async function moveHabit(id: string, prevId: string | null, nextId: string | null): Promise<void> {
  if (writingOrder.has(id)) return;
  writingOrder.add(id);
  try {
    const all = [...state.store.habits].sort(compareHabits);
    const self = all.find((h) => h.id === id);
    if (!self) return;
    const pinned = self.pinned === true;
    const same = all.filter((h) => h.id !== id && (h.pinned === true) === pinned);
    const prev = prevId ? same.find((h) => h.id === prevId) : undefined;
    const next = nextId ? same.find((h) => h.id === nextId) : undefined;
    let order: number;
    if (!prev && !next) return;
    if (!prev) {
      order = next!.order - 1;
      if (same.length) order = Math.min(...same.map((h) => h.order)) - 1;
    } else if (!next) {
      order = Math.max(...same.map((h) => h.order)) + 1;
    } else if (Math.abs(next.order - prev.order) > 1e-6) {
      order = (prev.order + next.order) / 2;
    } else {
      await renumberOrders();
      await refresh();
      const refreshed = [...state.store.habits].sort(compareHabits);
      const p2 = refreshed.find((h) => h.id === prev.id)!;
      const n2 = refreshed.find((h) => h.id === next.id)!;
      order = (p2.order + n2.order) / 2;
    }
    await saveOrder(id, order);
    await refresh();
  } catch (error) {
    showError(error);
  } finally {
    writingOrder.delete(id);
  }
}

interface DragState {
  id: string;
  pinned: boolean;
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  lastY: number;
  row: HTMLElement;
  timer: number | null;
  active: boolean;
  index: number;
}

let drag: DragState | null = null;
let suppressClick = false;

function habitByRow(row: HTMLElement): Habit | undefined {
  return state.store.habits.find((h) => h.id === row.dataset.habitId);
}

function dragRows(pinned: boolean, excludeId: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(".matrix .habit[data-habit-id]")].filter(
    (r) => r.dataset.habitId !== excludeId && (r.dataset.pinned === "1") === pinned,
  );
}

function paintDrop(index: number): void {
  if (!drag) return;
  drag.index = index;
  const rows = dragRows(drag.pinned, drag.id);
  rows.forEach((r, i) => {
    r.classList.toggle("drop-target", i === index);
    r.classList.toggle("drop-after", index >= rows.length && i === rows.length - 1);
  });
}

function startDrag(): void {
  if (!drag || drag.active) return;
  drag.active = true;
  if (drag.timer !== null) { window.clearTimeout(drag.timer); drag.timer = null; }
  drag.row.classList.add("is-dragging");
  document.documentElement.classList.add("life-dragging");
  updateDrop(drag.lastY);
}

function dropIndexAt(y: number): number {
  if (!drag) return 0;
  const rows = dragRows(drag.pinned, drag.id);
  for (let i = 0; i < rows.length; i++) {
    const rect = rows[i].getBoundingClientRect();
    if (y < rect.top + rect.height / 2) return i;
  }
  return rows.length;
}

function updateDrop(y: number): void {
  if (!drag?.active) return;
  paintDrop(dropIndexAt(y));
}

function clearDrag(d: DragState): void {
  if (d.timer !== null) window.clearTimeout(d.timer);
  d.row.classList.remove("is-dragging");
  document.documentElement.classList.remove("life-dragging");
  for (const r of document.querySelectorAll(".matrix .habit")) r.classList.remove("drop-target", "drop-after");
}

function endDrag(commit: boolean): void {
  const d = drag;
  if (!d) return;
  clearDrag(d);
  drag = null;
  if (!d.active) return;
  suppressClick = true;
  window.setTimeout(() => { suppressClick = false; }, 350);
  if (!commit) return;
  const rows = document.querySelectorAll<HTMLElement>(".matrix .habit[data-habit-id]");
  const same = [...rows].filter((r) => r.dataset.habitId !== d.id && (r.dataset.pinned === "1") === d.pinned);
  const idx = Math.min(Math.max(d.index, 0), same.length);
  const prev = idx > 0 ? habitByRow(same[idx - 1]) : undefined;
  const next = idx < same.length ? habitByRow(same[idx]) : undefined;
  void moveHabit(d.id, prev?.id ?? null, next?.id ?? null);
}

const appRoot = document.getElementById("app")!;
appRoot.addEventListener("pointerdown", (event) => {
  if (state.view !== "list" || suppressClick || drag || event.button !== 0) return;
  const target = event.target as HTMLElement | null;
  if (!target || target.closest("button, nt-button, a, input, select, nt-select, nt-segmented, nt-switch, nt-chip")) return;
  const row = target.closest<HTMLElement>(".matrix .habit[data-habit-id]");
  if (!row || !appRoot.contains(row)) return;
  const id = row.dataset.habitId;
  if (!id) return;
  const pinned = row.dataset.pinned === "1";
  if (!dragRows(pinned, id).length) return;
  const touch = event.pointerType === "touch" || event.pointerType === "pen";
  drag = {
    id, pinned, pointerId: event.pointerId, touch,
    startX: event.clientX, startY: event.clientY, lastY: event.clientY,
    row, timer: null, active: false, index: 0,
  };
  if (touch) {
    drag.timer = window.setTimeout(() => { if (drag && !drag.active) startDrag(); }, 260);
  }
});

document.addEventListener("pointermove", (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  drag.lastY = event.clientY;
  if (!drag.active) {
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= 9) return;
    if (drag.touch) { endDrag(false); return; }
    startDrag();
  }
  event.preventDefault();
  updateDrop(event.clientY);
}, { passive: false });

document.addEventListener("pointerup", (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  if (drag.active) event.preventDefault();
  endDrag(true);
});

document.addEventListener("pointercancel", (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  endDrag(false);
});

document.addEventListener("touchmove", (event) => {
  if (drag?.active && event.cancelable) event.preventDefault();
}, { passive: false });

/* ---------- form ---------- */

let offBack: (() => void) | undefined;

function openForm(h: Habit | null): void {
  state.form = h ? formFromHabit(h, state.today) : defaultForm(state.today);
  state.view = "form";
  offBack = nt.ui.onBack(() => { offBack = undefined; backToList(); },
    { title: h ? state.t.editHabit : state.t.newHabit });
  render();
  window.scrollTo(0, 0);
  document.querySelector<HTMLInputElement>(".name-input")?.focus();
  if (!h) void nt.ui.showKeyboard().catch(() => undefined);
}

function backToList(): void {
  offBack?.();
  offBack = undefined;
  state.form = null;
  state.view = "list";
  render();
}

function renderForm(): HTMLElement {
  const f = state.form!;
  const t = state.t;
  const page = el("div", "form-page");
  const card = el("div", "form-card");

  const bar = el("div", "form-bar");
  const cancelBtn = action(t.cancel, "text");
  cancelBtn.addEventListener("click", backToList);
  bar.append(cancelBtn, el("strong", "form-title", f.mode === "new" ? t.newHabit : t.editHabit));
  card.append(bar);

  const field = (labelText: string, control: HTMLElement): HTMLElement => {
    const wrap = el("div", "field");
    const lab = el("div", "label", labelText);
    wrap.append(lab, control);
    return wrap;
  };

  // name
  const nameInput = el("input", "text-input name-input");
  nameInput.type = "text";
  nameInput.maxLength = 200;
  nameInput.placeholder = t.namePh;
  nameInput.value = f.name;
  nameInput.setAttribute("aria-label", t.nameLabel);
  nameInput.addEventListener("input", () => {
    f.name = nameInput.value;
  });
  card.append(field(t.nameLabel, nameInput));

  const look = action(t.look, "tonal", "look");
  const paintLook = () => {
    const preview = el("span", "preview");
    preview.style.color = tint(f.color);
    preview.append(habitGlyph(f));
    look.replaceChildren(preview, el("span", "", t.look));
  };
  paintLook();
  look.onclick = async () => {
    try {
      const result = await nt.ui.pickLook({
        name: (f.name.trim() || t.newHabit).slice(0, 100), icon: lookIcon(f.icon), color: colorOf(f.color),
      });
      if (result) {
        f.color = result.color ?? "blue";
        f.icon = result.icon ?? "check";
        paintLook();
      }
    } catch (error) { showError(error); }
  };
  const group = el("input", "text-input");
  group.value = f.group;
  group.placeholder = t.groupPh;
  group.maxLength = 60;
  group.setAttribute("aria-label", t.groupLabel);
  group.oninput = () => { f.group = group.value; };
  const detail = el("div", "detail");
  detail.append(field(t.groupLabel, group), look);
  card.append(detail);

  // numeric
  const numericRow = el("div", "field");
  const numericBox = component("nt-switch", "check-row", t.numericLabel);
  numericBox.toggleAttribute("checked", f.numeric);
  numericRow.append(numericBox);

  const numericExtra = el("div", "numeric-extra");
  const targetInput = el("input", "text-input num-input");
  targetInput.type = "number";
  targetInput.min = "0";
  targetInput.step = "any";
  targetInput.inputMode = "decimal";
  targetInput.value = f.target;
  targetInput.placeholder = t.targetPh;
  targetInput.setAttribute("aria-label", t.targetLabel);
  targetInput.addEventListener("input", () => {
    f.target = targetInput.value;
  });
  const unitInput = el("input", "text-input unit-input");
  unitInput.type = "text";
  unitInput.placeholder = t.unitPh;
  unitInput.value = f.unit;
  unitInput.setAttribute("aria-label", t.unitPh);
  unitInput.addEventListener("input", () => {
    f.unit = unitInput.value;
  });
  numericExtra.append(targetInput, unitInput);
  numericRow.append(numericExtra);
  card.append(numericRow);

  // plan
  const planField = el("div", "field");
  planField.append(el("div", "label", t.planLabel));
  const planOptions = component("nt-select", "plan-options");
  planOptions.setAttribute("aria-label", t.planLabel);
  const planTypes: PlanType[] = ["daily", "weekdays", "interval", "weekly", "free"];
  const names = {
    daily: t.planDaily,
    weekdays: t.planWeekdays,
    interval: t.planInterval,
    weekly: t.planWeekly,
    free: t.planFree,
  };
  const planExtra = el("div", "plan-extra");
  const syncNumeric = () => {
    numericExtra.hidden = !f.numeric;
    const free = f.planType === "free";
    targetInput.hidden = free;
  };
  const paintPlan = () => {
    planExtra.replaceChildren();
    if (f.planType === "weekdays") {
      for (let i = 1; i <= 7; i++) {
        const chip = component("nt-chip", "day-chip", t.weekdays[i - 1]);
        chip.toggleAttribute("selected", f.days.has(i));
        chip.setAttribute("aria-label", t.weekdays[i - 1]);
        chip.addEventListener("click", () => {
          if (f.days.has(i)) f.days.delete(i);
          else f.days.add(i);
          chip.toggleAttribute("selected", f.days.has(i));
        });
        planExtra.append(chip);
      }
    } else if (f.planType === "interval") {
      const everyInput = el("input", "text-input num-input small");
      everyInput.type = "number";
      everyInput.min = "1";
      everyInput.max = "365";
      everyInput.value = f.every;
      everyInput.setAttribute("aria-label", t.planInterval);
      everyInput.addEventListener("input", () => {
        f.every = everyInput.value;
      });
      const rollBox = component("nt-switch", "check-row", t.rolling);
      rollBox.toggleAttribute("checked", f.rolling);
      rollBox.onchange = () => { f.rolling = rollBox.hasAttribute("checked"); };
      planExtra.append(el("span", "", t.every), everyInput, el("span", "", t.dayUnit), rollBox);
    } else if (f.planType === "weekly") {
      const weekInput = el("input", "text-input num-input small");
      weekInput.type = "number";
      weekInput.min = "1";
      weekInput.max = "7";
      weekInput.value = f.weekly;
      weekInput.setAttribute("aria-label", t.planWeekly);
      weekInput.addEventListener("input", () => {
        f.weekly = weekInput.value;
      });
      planExtra.append(el("span", "", t.weekly), weekInput, el("span", "", t.timeUnit));
    } else if (f.planType === "free") {
      planExtra.append(el("div", "note", t.freeNote));
    }
    syncNumeric();
  };
  for (const type of planTypes) planOptions.append(new Option(names[type], type));
  planOptions.setAttribute("value", f.planType);
  planOptions.onchange = () => {
    f.planType = planOptions.getAttribute("value") as PlanType;
    paintPlan();
  };
  planField.append(planOptions, planExtra);
  card.append(planField);
  paintPlan();

  numericBox.addEventListener("change", () => {
    f.numeric = numericBox.hasAttribute("checked");
    syncNumeric();
  });
  syncNumeric();

  // statistics start: choose the date of the first record
  const startField = el("div", "field");
  startField.append(el("div", "label", t.startLabel));
  const startBtn = action("", "tonal", "start-picker");
  const paintStart = () => {
    startBtn.replaceChildren(icon("calendar", 15), el("span", "", f.startDate ?? state.today));
  };
  startBtn.addEventListener("click", () => {
    void (async () => {
      try {
        const d = await nt.ui.pickDate();
        if (d && d > state.today) return await nt.ui.toast(t.future);
        if (d) {
          f.startDate = d;
          paintStart();
        }
      } catch (e) {
        showError(e);
      }
    })();
  });
  paintStart();
  startField.append(startBtn);
  card.append(startField);

  if (f.mode === "edit") {
    card.append(el("div", "note plan-note", t.planChangeNote));
  }

  const errEl = el("div", "form-error", f.error);
  errEl.setAttribute("role", "alert");
  card.append(errEl);

  const saveBtn = action("", undefined, "save-btn");
  saveBtn.append(icon("check", 16), el("span", "", t.save));
  saveBtn.addEventListener("click", () => void submitForm(errEl, saveBtn));
  card.append(saveBtn);

  if (f.mode === "edit") {
    const delBtn = action(t.deleteHabit, "danger", "delete-btn");
    delBtn.addEventListener("click", () => void deleteEditing(errEl));
    card.append(delBtn);
  }

  const desc = el("textarea", "text-input");
  desc.placeholder = t.descPh;
  desc.rows = 2;
  desc.value = f.description;
  desc.setAttribute("aria-label", t.descLabel);
  desc.oninput = () => { f.description = desc.value; };
  card.insertBefore(field(t.descLabel, desc), errEl);
  const shell = component("nt-card");
  shell.append(card);
  page.append(shell);
  return page;
}

function parsePositiveInt(raw: string, max: number): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  if (!Number.isInteger(n) || n < 1 || n > max) return null;
  return n;
}

async function submitForm(errEl: HTMLElement, saveBtn: HTMLElement): Promise<void> {
  const f = state.form;
  if (!f || saveBtn.hasAttribute("disabled")) return;
  const t = state.t;
  const setErr = (msg: string) => {
    f.error = msg;
    errEl.textContent = msg;
  };
  const name = f.name.trim();
  if (!name) return setErr(t.errName);
  if (state.store.habits.some((h) => h.name === name && h.id !== f.habitId)) return setErr(t.errDup);

  let plan: Plan;
  if (f.planType === "weekdays") {
    if (!f.days.size) return setErr(t.errDays);
    plan = { type: "weekdays", days: [...f.days].sort((a, b) => a - b) };
  } else if (f.planType === "interval") {
    const every = parsePositiveInt(f.every, 365);
    if (every === null) return setErr(t.errInt + "365");
    plan = { type: "interval", every, rolling: f.rolling };
  } else if (f.planType === "weekly") {
    const target = parsePositiveInt(f.weekly, 7);
    if (target === null) return setErr(t.errInt + "7");
    plan = { type: "weekly", target };
  } else if (f.planType === "daily") {
    plan = { type: "daily" };
  } else {
    plan = { type: "free" };
  }

  let goal: Goal | null = null;
  if (f.numeric) {
    let target = 1;
    if (f.planType !== "free") {
      const v = Number(f.target.trim());
      if (f.target.trim() === "" || !Number.isFinite(v) || v < 0) return setErr(t.errTarget);
      target = v;
    } else if (f.target.trim() !== "" && Number.isFinite(Number(f.target)) && Number(f.target) >= 0) {
      target = Number(f.target);
    }
    goal = { target, unit: f.unit.trim() };
  }

  setErr("");
  saveBtn.setAttribute("disabled", "");
  try {
    if (f.mode === "new") {
      const from = f.startDate ?? state.today;
      const order = state.store.habits.reduce((m, h) => Math.max(m, h.order), 0) + 1;
      const h: Habit = {
        id: nt.id(),
        name,
        icon: f.icon,
        description: f.description.trim(),
        color: f.color,
        group: f.group.trim(),
        numeric: f.numeric,
        goal,
        rules: [{ from, plan }],
        automatic: false,
        start: from,
        createdAt: Date.now(),
        order,
      };
      await saveHabit(h);
    } else {
      const idx = state.store.habits.findIndex((x) => x.id === f.habitId);
      if (idx < 0) throw new Error(t.changed);
      const old = state.store.habits[idx];
      if (JSON.stringify(old) !== JSON.stringify(f.original)) throw new Error(t.changed);
      const prevStart = statsStart(old, state.store.logs);
      const curPlan = ruleAt(old, state.today)?.plan ?? { type: "daily" as PlanType };
      let rules = old.rules.map((r) => ({ from: r.from, plan: { ...r.plan } }));
      if (!planEquals(curPlan, plan)) {
        rules = [...rules.filter((r) => r.from < state.today), { from: state.today, plan }];
      }
      let start = f.startDate ?? prevStart;
      if (start !== prevStart && rules.length) {
        if (rules.length > 1 && start >= rules[1].from) {
          start = addDays(rules[1].from, -1);
        }
        rules[0] = { from: start, plan: rules[0].plan };
      }
      const h: Habit = {
        ...old,
        name,
        icon: f.icon,
        description: f.description.trim(),
        color: f.color,
        group: f.group.trim(),
        numeric: f.numeric,
        goal,
        rules,
        automatic: false,
        start,
      };
      await saveHabit(h);
    }
    state.group = null;
    await refresh();
    void requestSync();
    if (state.form === f) backToList();
  } catch (e) {
    saveBtn.removeAttribute("disabled");
    const msg = e instanceof Error ? e.message : String(e);
    setErr(msg);
  }
}

async function deleteEditing(errEl: HTMLElement): Promise<void> {
  const f = state.form;
  if (!f || !f.habitId) return;
  const h = state.store.habits.find((x) => x.id === f.habitId);
  if (!h || JSON.stringify(h) !== JSON.stringify(f.original)) {
    errEl.textContent = state.t.changed;
    return;
  }
  let ok = false;
  try {
    ok = await nt.ui.confirm(state.t.deleteAsk(h.name));
  } catch (e) {
    showError(e);
    return;
  }
  if (!ok) return;
  try {
    await removeHabit(h);
    await refresh();
    void requestSync();
    if (state.form === f) backToList();
  } catch (e) {
    errEl.textContent = e instanceof Error ? e.message : String(e);
  }
}

/* ---------- app ---------- */

function render(): void {
  const app = document.getElementById("app");
  if (!app) return;
  app.replaceChildren();
  if (state.view === "form" && state.form) app.append(renderForm());
  else app.append(renderList());
}

const refresh = watchStore(document.getElementById("app")!, (store, day) => {
  const changedLanguage = state.lang !== nt.context.language;
  state.lang = nt.context.language;
  state.t = dict(state.lang);
  if (state.today !== day) state.weekOffset = 0;
  state.today = day;
  state.store = store;
  if (state.view === "list" || changedLanguage) render();
});

// The cleanup queue is only touched after an explicit deletion or on startup, never in a data event.
void cleanDeleted().catch(() => undefined);
