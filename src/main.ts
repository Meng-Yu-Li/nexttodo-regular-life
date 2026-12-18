import "./style.css";
import {
  addDays,
  cleanOrphans,
  clearLog,
  clearSkip,
  fmtNum,
  isDueOn,
  isDueRaw,
  isSkipped,
  lastInfo,
  loadStore,
  logMapKey,
  logOf,
  makeId,
  metOn,
  metValue,
  pendingDueDate,
  planEquals,
  removeHabit,
  ruleAt,
  saveHabit,
  saveLog,
  saveSkip,
  startOfWeek,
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
import { el, habitGlyph, icon } from "./dom";

const PALETTE = ["#1a6df0", "#b85a00", "#0a8a36", "#a13ce6", "#db2186"];

interface FormState {
  mode: "new" | "edit";
  habitId?: string;
  name: string;
  description: string;
  color: string;
  group: string;
  numeric: boolean;
  target: string;
  unit: string;
  planType: PlanType;
  days: Set<number>;
  every: string;
  rolling: boolean;
  weekly: string;
  automatic: boolean;
  startDate: string | null;
  error: string;
}

interface ValueOverlay {
  habitId: string;
  date: string;
  value: string;
  error: string;
}

interface AppState {
  store: Store;
  view: "list" | "form";
  form: FormState | null;
  overlay: ValueOverlay | null;
  weekOffset: number;
  today: string;
  lang: Lang;
  t: Dict;
  lastKeys: string;
}

const state: AppState = {
  store: { habits: [], logs: new Map(), skips: new Set(), settings: { weekStart: 0 } },
  view: "list",
  form: null,
  overlay: null,
  weekOffset: 0,
  today: todayStr(),
  lang: "zh",
  t: dict("zh"),
  lastKeys: "",
};

function showError(e: unknown): void {
  const msg = e instanceof Error ? e.message : String(e);
  void nt.ui.toast(msg || "failed").catch(() => undefined);
}

function defaultForm(today: string): FormState {
  const color = PALETTE[state.store.habits.length % PALETTE.length];
  return {
    mode: "new",
    name: "",
    description: "",
    color,
    group: "",
    numeric: false,
    target: "",
    unit: "",
    planType: "daily",
    days: new Set([1, 3, 5, 7]),
    every: "2",
    rolling: true,
    weekly: "3",
    automatic: false,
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
    name: h.name,
    description: h.description,
    color: h.color || PALETTE[0],
    group: h.group,
    numeric: h.numeric,
    target: String(h.goal?.target ?? 1),
    unit: h.goal?.unit ?? "",
    planType: plan.type,
    days: new Set(plan.type === "weekdays" ? (plan.days ?? []) : [1, 3, 5, 7]),
    every: String(plan.type === "interval" ? (plan.every ?? 2) : 2),
    rolling: plan.type === "interval" ? plan.rolling !== false : true,
    weekly: String(plan.type === "weekly" ? (plan.target ?? 3) : 3),
    automatic: false,
    startDate: first,
    error: "",
  };
}

/* ---------- main list ---------- */

function goalText(h: Habit, today: string): string {
  const t = state.t;
  const store = state.store;
  const ws = store.settings.weekStart;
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

  const top = el("div", "top");
  const dateEl = el("h1", "date", fullDateLabel(state.lang, today));
  const topMain = el("div", "top-main");
  topMain.append(dateEl);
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

  const addBtn = el("button", "add-btn");
  addBtn.type = "button";
  addBtn.append(icon("plus", 15));
  addBtn.append(el("span", "", t.add));
  addBtn.addEventListener("click", () => openForm(null));

  const weekNav = el("div", "week-nav");
  weekNav.append(prevBtn, periodBtn, nextBtn);
  controls.append(weekNav, addBtn);
  top.append(topMain, controls);
  page.append(top);

  if (!store.habits.length) {
    const empty = el("div", "empty");
    const big = el("div", "empty-icon");
    big.append(icon("sprout", 38));
    const h2 = el("h2", "", t.emptyTitle);
    const p = el("p", "", t.emptyText);
    const btn = el("button", "add-btn");
    btn.type = "button";
    btn.append(icon("plus", 15));
    btn.append(el("span", "", t.addLong));
    btn.addEventListener("click", () => openForm(null));
    empty.append(big, h2, p, btn);
    page.append(empty);
    return page;
  }

  const matrix = el("div", "matrix");
  for (const h of store.habits) {
    matrix.append(renderHabitRow(h, dates, today, ws));
  }
  page.append(matrix);
  return page;
}

function renderHabitRow(h: Habit, dates: string[], today: string, ws: 0 | 1): HTMLElement {
  const t = state.t;
  const store = state.store;
  const row = el("article", "habit");
  row.style.setProperty("--habit", h.color);

  const metToday = metOn(h, store.logs, today);
  const todayPlan = ruleAt(h, today)?.plan;
  const todayDue = isDueOn(h, store, today, ws);
  const todayVal = logOf(store.logs, h.id, today);
  const skippedToday = isSkipped(store, h.id, today);
  const restToday =
    skippedToday || (todayPlan?.type === "interval" && !todayDue && todayVal === undefined);
  const avatar = el("button", "avatar" + (metToday ? " done" : "") + (restToday ? " rest" : ""));
  avatar.type = "button";
  avatar.disabled = restToday;
  const avatarLabel = restToday
    ? `${h.name} · ${skippedToday ? t.skipped : t.restToday}`
    : t.valueAria(h.name, today, metToday);
  avatar.setAttribute("aria-label", avatarLabel);
  avatar.title = avatarLabel;
  avatar.append(habitGlyph(h, 18));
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
  const statusLabel =
    li.status === "done" ? t.statusDone : li.status === "skipped" ? t.statusSkipped : t.statusMissed;
  const lastNote = el("span", "last-note", t.lastNote(li.date ? li.date.slice(5) : t.noRecord, statusLabel));
  nameLine.append(nameBtn, lastNote);
  const meta = el("div", "meta");
  const goal = el(
    "span",
    "goal" + (skippedToday ? " skipped" : restToday ? " rest" : ""),
    goalText(h, today),
  );
  const total = el("span", "total");
  total.append(icon("bolt", 12));
  total.append(el("span", "", `${t.totalLabel} ${totalDays(h, store)}${t.dayShort}`));
  const sk = streak(h, store, today, ws);
  const st = el("span", "streak");
  st.append(icon("fire", 12));
  st.append(el("span", "", `${t.streakLabel} ${sk.n}${sk.unit === "week" ? t.weekShort : t.dayShort}`));
  meta.append(goal, total, st);
  info.append(nameLine, meta);

  const pending = pendingDueDate(h, store, today, ws);
  if (pending) {
    const skipBtn = el("button", "skip-btn", t.skipThis);
    skipBtn.type = "button";
    skipBtn.title = t.skipTitle(pending);
    skipBtn.setAttribute("aria-label", `${h.name} ${t.skipThis}`);
    skipBtn.addEventListener("click", () => void onSkip(h, pending));
    info.append(skipBtn);
  }

  const week = el("div", "week");
  const ss = statsStart(h, store.logs);
  for (const d of dates) {
    const cell = el("div", "cell" + (d === today ? " today" : "") + (d > today ? " future" : ""));
    cell.append(el("span", "cd", String(Number(d.slice(8)))));
    const rule = ruleAt(h, d);
    const val = logOf(store.logs, h.id, d);
    const met = !!rule && metValue(h, rule.plan, val);
    const skipped = isSkipped(store, h.id, d);
    const dueRaw = isDueRaw(h, store, d, ws);
    const skip = !skipped && rule?.plan.type === "interval" && d >= ss && !dueRaw && val === undefined;
    const dot = el(
      "button",
      "dot" +
        (met ? " done" : val !== undefined && h.numeric ? " partial" : "") +
        (skipped ? " skipped" : "") +
        (skip ? " skip" : ""),
    );
    dot.type = "button";
    dot.disabled = d > today || skip;
    const dotLabel = skipped
      ? `${h.name} ${d} ${t.skipped}`
      : skip
        ? `${h.name} ${d} ${t.restToday}`
        : t.valueAria(h.name, d, met);
    dot.setAttribute("aria-label", dotLabel);
    dot.title = dotLabel;
    const mark = el("span", "dot-mark");
    if (met) {
      mark.append(icon("check", 14));
    } else if (skipped || skip) {
      mark.append(icon("x", 12));
    } else if (val !== undefined && h.numeric) {
      mark.append(el("span", "dot-val", fmtNum(val)));
    }
    dot.append(mark);
    if (!skip) {
      if (skipped) dot.addEventListener("click", () => void onUnskip(h, d));
      else dot.addEventListener("click", () => onCheck(h, d));
    }
    cell.append(dot);
    week.append(cell);
  }

  row.append(avatar, info, week);
  return row;
}

async function onSkip(h: Habit, date: string): Promise<void> {
  if (date > state.today) return;
  try {
    await saveSkip(h.id, date);
    state.store.skips.add(logMapKey(h.id, date));
  } catch (e) {
    showError(e);
  }
  render();
}

async function onUnskip(h: Habit, date: string): Promise<void> {
  try {
    await clearSkip(h.id, date);
    state.store.skips.delete(logMapKey(h.id, date));
  } catch (e) {
    showError(e);
  }
  render();
}

async function onCheck(h: Habit, date: string): Promise<void> {
  if (date > state.today) return;
  if (h.numeric) {
    state.overlay = {
      habitId: h.id,
      date,
      value: "",
      error: "",
    };
    renderOverlay();
    return;
  }
  const existing = logOf(state.store.logs, h.id, date);
  try {
    if (isSkipped(state.store, h.id, date)) {
      await clearSkip(h.id, date);
      state.store.skips.delete(logMapKey(h.id, date));
    }
    if (existing !== undefined) {
      await clearLog(h.id, date);
      state.store.logs.delete(logMapKey(h.id, date));
    } else {
      await saveLog(h.id, date, 1);
      state.store.logs.set(logMapKey(h.id, date), 1);
    }
  } catch (e) {
    showError(e);
  }
  render();
}

/* ---------- value overlay ---------- */

function renderOverlay(): void {
  const root = document.getElementById("overlay-root");
  if (!root) return;
  root.replaceChildren();
  const ov = state.overlay;
  if (!ov) return;
  const t = state.t;
  const h = state.store.habits.find((x) => x.id === ov.habitId);
  if (!h) {
    state.overlay = null;
    return;
  }
  const mask = el("div", "overlay");
  const card = el("div", "value-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.append(el("h3", "", t.valueTitle));
  const unit = h.goal?.unit ? ` · ${h.goal.unit}` : "";
  card.append(el("div", "value-sub", `${h.name} · ${fullDateLabel(state.lang, ov.date)}${unit}`));
  const existing = logOf(state.store.logs, h.id, ov.date);
  if (existing !== undefined) {
    const cur = fmtNum(existing) + (h.goal?.unit ? ` ${h.goal.unit}` : "");
    card.append(el("div", "value-note", t.valueCurrent(cur)));
  }

  const row = el("div", "value-row");
  const input = el("input", "text-input value-input");
  input.type = "number";
  input.step = "any";
  input.min = "0";
  input.inputMode = "decimal";
  input.placeholder = t.valuePh;
  input.value = ov.value;
  input.setAttribute("aria-label", t.valuePh);
  input.addEventListener("input", () => {
    ov.value = input.value;
  });
  row.append(input);
  card.append(row);
  const err = el("div", "form-error", ov.error);
  card.append(err);

  const actions = el("div", "value-actions");
  const clearBtn = el("button", "btn-ghost btn-danger-text", t.clear);
  clearBtn.type = "button";
  clearBtn.hidden = existing === undefined;
  const cancelBtn = el("button", "btn-ghost", t.cancel);
  cancelBtn.type = "button";
  const saveBtn = el("button", "btn-primary", t.save);
  saveBtn.type = "button";
  actions.append(clearBtn, cancelBtn, saveBtn);
  card.append(actions);

  const close = () => {
    state.overlay = null;
    renderOverlay();
  };
  cancelBtn.addEventListener("click", close);
  mask.addEventListener("click", (e) => {
    if (e.target === mask) close();
  });
  clearBtn.addEventListener("click", () => {
    void (async () => {
      try {
        await clearLog(h.id, ov.date);
        state.store.logs.delete(logMapKey(h.id, ov.date));
        state.overlay = null;
        renderOverlay();
        render();
      } catch (e) {
        showError(e);
      }
    })();
  });
  const save = () => {
    const raw = ov.value.trim();
    const v = raw === "" ? NaN : Number(raw);
    if (!Number.isFinite(v) || v < 0) {
      ov.error = t.invalidNumber;
      err.textContent = ov.error;
      return;
    }
    void (async () => {
      try {
        const base = logOf(state.store.logs, h.id, ov.date) ?? 0;
        const next = Math.round((base + v) * 1e6) / 1e6;
        await saveLog(h.id, ov.date, next);
        state.store.logs.set(logMapKey(h.id, ov.date), next);
        state.overlay = null;
        renderOverlay();
        render();
      } catch (e) {
        showError(e);
      }
    })();
  };
  saveBtn.addEventListener("click", save);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    } else if (e.key === "Escape") {
      close();
    }
  });

  mask.append(card);
  root.append(mask);
  input.focus();
  input.select();
}

/* ---------- form ---------- */

function openForm(h: Habit | null): void {
  state.form = h ? formFromHabit(h, state.today) : defaultForm(state.today);
  state.view = "form";
  render();
}

function backToList(): void {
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
  const cancelBtn = el("button", "cancel-btn", t.cancel);
  cancelBtn.type = "button";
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
  const nameInput = el("input", "text-input");
  nameInput.type = "text";
  nameInput.maxLength = 200;
  nameInput.placeholder = t.namePh;
  nameInput.value = f.name;
  nameInput.setAttribute("aria-label", t.nameLabel);
  nameInput.addEventListener("input", () => {
    f.name = nameInput.value;
  });
  card.append(field(t.nameLabel, nameInput));

  // numeric
  const numericRow = el("div", "field");
  const numericLabel = el("label", "check-row");
  const numericBox = el("input", "checkbox");
  numericBox.type = "checkbox";
  numericBox.checked = f.numeric;
  numericLabel.append(numericBox, el("span", "", t.numericLabel));
  numericRow.append(numericLabel);

  const numericExtra = el("div", "numeric-extra");
  const targetInput = el("input", "text-input num-input");
  targetInput.type = "number";
  targetInput.min = "0";
  targetInput.step = "0.001";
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
  const planOptions = el("div", "plan-options");
  const planBtns: { type: PlanType; btn: HTMLButtonElement }[] = [];
  const planTypes: PlanType[] = ["daily", "weekdays", "interval", "weekly", "free"];
  const planNames = () => ({
    daily: t.planDaily,
    weekdays: t.planWeekdays,
    interval: t.planInterval,
    weekly: t.planWeekly,
    free: t.planFree,
  });
  const planExtra = el("div", "plan-extra");
  const syncNumeric = () => {
    numericExtra.hidden = !f.numeric;
    const free = f.planType === "free";
    targetInput.hidden = free;
    unitInput.classList.toggle("grow", free);
  };
  const paintPlan = () => {
    const names = planNames();
    for (const { type, btn } of planBtns) {
      btn.textContent = names[type];
      btn.setAttribute("aria-pressed", String(f.planType === type));
    }
    planExtra.replaceChildren();
    if (f.planType === "weekdays") {
      for (let i = 1; i <= 7; i++) {
        const chip = el("button", "day-chip", t.weekdays[i - 1]);
        chip.type = "button";
        chip.setAttribute("aria-pressed", String(f.days.has(i)));
        chip.setAttribute("aria-label", t.weekdays[i - 1]);
        chip.addEventListener("click", () => {
          if (f.days.has(i)) f.days.delete(i);
          else f.days.add(i);
          chip.setAttribute("aria-pressed", String(f.days.has(i)));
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
      const rollLabel = el("label", "check-row");
      const rollBox = el("input", "checkbox");
      rollBox.type = "checkbox";
      rollBox.checked = f.rolling;
      rollBox.addEventListener("change", () => {
        f.rolling = rollBox.checked;
      });
      rollLabel.append(rollBox, el("span", "", t.rolling));
      planExtra.append(el("span", "", t.every), everyInput, el("span", "", t.dayUnit), rollLabel);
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
  const names = planNames();
  for (const type of planTypes) {
    const btn = el("button", "plan-btn", names[type]);
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(f.planType === type));
    btn.addEventListener("click", () => {
      if (f.planType === type) return;
      f.planType = type;
      paintPlan();
    });
    planBtns.push({ type, btn });
    planOptions.append(btn);
  }
  planField.append(planOptions, planExtra);
  card.append(planField);
  paintPlan();

  numericBox.addEventListener("change", () => {
    f.numeric = numericBox.checked;
    syncNumeric();
  });
  syncNumeric();

  // statistics start: choose the date of the first record
  const startField = el("div", "field");
  startField.append(el("div", "label", t.startLabel));
  const startBtn = el("button", "start-picker");
  startBtn.type = "button";
  const paintStart = () => {
    startBtn.replaceChildren(icon("calendar", 15), el("span", "", f.startDate ?? state.today));
  };
  startBtn.addEventListener("click", () => {
    void (async () => {
      try {
        const d = await nt.ui.pickDate();
        if (d && d <= state.today) {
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

  const saveBtn = el("button", "save-btn");
  saveBtn.type = "button";
  saveBtn.append(icon("check", 16), el("span", "", t.save));
  saveBtn.addEventListener("click", () => void submitForm(errEl, saveBtn));
  card.append(saveBtn);

  if (f.mode === "edit") {
    const delBtn = el("button", "delete-btn", t.deleteHabit);
    delBtn.type = "button";
    delBtn.addEventListener("click", () => void deleteEditing(errEl));
    card.append(delBtn);
  }

  page.append(card);
  nameInput.focus();
  return page;
}

function parsePositiveInt(raw: string, max: number): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  if (!Number.isInteger(n) || n < 1 || n > max) return null;
  return n;
}

async function submitForm(errEl: HTMLElement, saveBtn: HTMLButtonElement): Promise<void> {
  const f = state.form;
  if (!f) return;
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
  saveBtn.disabled = true;
  try {
    if (f.mode === "new") {
      const from = f.startDate ?? state.today;
      const order = state.store.habits.reduce((m, h) => Math.max(m, h.order), 0) + 1;
      const h: Habit = {
        id: makeId(),
        name,
        icon: "check",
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
      state.store.habits.push(h);
    } else {
      const idx = state.store.habits.findIndex((x) => x.id === f.habitId);
      if (idx < 0) return setErr(t.errName);
      const old = state.store.habits[idx];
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
        icon: "check",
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
      state.store.habits[idx] = h;
    }
    backToList();
  } catch (e) {
    saveBtn.disabled = false;
    const msg = e instanceof Error ? e.message : String(e);
    setErr(msg);
  }
}

async function deleteEditing(errEl: HTMLElement): Promise<void> {
  const f = state.form;
  if (!f || !f.habitId) return;
  const h = state.store.habits.find((x) => x.id === f.habitId);
  if (!h) return;
  let ok = false;
  try {
    ok = await nt.ui.confirm(state.t.deleteAsk(h.name));
  } catch (e) {
    showError(e);
    return;
  }
  if (!ok) return;
  try {
    await removeHabit(h, state.store);
    state.store.habits = state.store.habits.filter((x) => x.id !== h.id);
    backToList();
    void cleanOrphans(state.store).catch(() => undefined);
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
  if (state.overlay) renderOverlay();
}

async function reload(force = false): Promise<void> {
  try {
    const keys = (await nt.storage.keys()).sort().join(",");
    if (!force && keys === state.lastKeys) return;
    state.lastKeys = keys;
    state.store = await loadStore();
    void cleanOrphans(state.store).catch(() => undefined);
    if (state.view === "list") render();
  } catch {
    /* ignore transient read errors */
  }
}

function checkMidnight(): void {
  const now = todayStr();
  if (now !== state.today) {
    state.today = now;
    state.weekOffset = 0;
    if (state.view === "list") render();
  }
}

async function boot(): Promise<void> {
  state.lang = nt.context.language === "en" ? "en" : "zh";
  state.t = dict(state.lang);
  state.today = todayStr();
  try {
    state.store = await loadStore();
    state.lastKeys = (await nt.storage.keys()).sort().join(",");
    void cleanOrphans(state.store).catch(() => undefined);
  } catch (e) {
    showError(e);
  }
  render();

  nt.on("data", () => {
    void reload();
  });
  nt.on("context", (ctx) => {
    const lang: Lang = ctx.language === "en" ? "en" : "zh";
    if (lang !== state.lang) {
      state.lang = lang;
      state.t = dict(lang);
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
