import "./panel.css";
import {
  addDays, deferHabit, fmtNum, isSkipped, logOf, metOn, pendingToday, recordAmount, ruleAt, saveLog,
  saveSkip, statsStart, todayStr, type Habit, type Store,
} from "./model";
import { dict, fullDateLabel } from "./i18n";
import { action, component, el, habitGlyph, tint } from "./dom";
import { openAmount, openPostpone, showError, watchStore } from "./live";
import { requestSync } from "./sync";

const root = document.getElementById("panel")!;
const shortcut = nt.context.place === "shortcut";
const dialog = nt.context.place === "dialog";
const postponeDialog = dialog && nt.context.id === "postpone";
const args = nt.context.args as { id: string; date: string } | undefined;
const pending = new Set<string>();
let editing = dialog && !postponeDialog ? args : undefined;
let offBack: (() => void) | undefined;
let t = dict(nt.context.language);
let day = todayStr();
let data: Store;
let editor: ReturnType<typeof amountEditor> | undefined;
let postponeUI: ReturnType<typeof postponeEditor> | undefined;

async function dismiss(result?: unknown) {
  if (dialog) return nt.ui.close(result as never);
  offBack?.();
  offBack = undefined;
  editing = undefined;
  editor = undefined;
  drawList();
}

function amountEditor(h: Habit, date: string) {
  const card = component("nt-card");
  const form = el("div", "amount");
  const title = el("strong", "amount-title");
  const note = el("span", "muted");
  const input = el("input", "amount-input");
  input.type = "number";
  input.min = "0";
  input.step = "any";
  input.inputMode = "decimal";
  const error = el("div", "error");
  error.setAttribute("role", "alert");
  const footer = el("div", "actions");
  const clear = action("", "danger", "clear");
  const cancel = action("", "text", "cancel");
  const fill = action("", "tonal", "fill");
  const save = action("", undefined, "save");
  footer.append(clear, cancel, fill, save);
  form.append(title, note, input, error, footer);
  card.append(form);
  let busy = false;

  async function submit(op: "add" | "fill" | "clear") {
    if (busy) return;
    const value = input.valueAsNumber;
    if (op === "add" && (!Number.isFinite(value) || value < 0)) {
      error.textContent = t.invalidNumber;
      return;
    }
    busy = true;
    for (const btn of footer.children) btn.setAttribute("disabled", "");
    try {
      await recordAmount(h, date, op === "add" ? value : op, t.changed);
      if (dialog) {
        await dismiss({ saved: true });
        return;
      }
      if (shortcut) await refresh();
      await dismiss();
      void requestSync();
    } catch (e) {
      error.textContent = e instanceof Error ? e.message : String(e);
      busy = false;
      for (const btn of footer.children) btn.removeAttribute("disabled");
    }
  }
  clear.onclick = () => void submit("clear");
  cancel.onclick = () => void dismiss();
  fill.onclick = () => void submit("fill");
  save.onclick = () => void submit("add");
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      void submit("add");
    }
  };

  function update(current: Habit) {
    const raw = logOf(data.logs, h.id, date);
    const unit = current.goal?.unit ? " " + current.goal.unit : "";
    title.textContent = current.name + " · " + fullDateLabel(nt.context.language, date);
    const free = ruleAt(current, date)?.plan.type === "free";
    const target = free ? "" : " / " + fmtNum(current.goal?.target ?? 1);
    note.textContent = t.valueCurrent(fmtNum(raw ?? 0) + target + unit);
    input.placeholder = t.valuePh + unit;
    input.setAttribute("aria-label", t.valuePh);
    clear.textContent = t.clear;
    clear.hidden = raw === undefined;
    cancel.textContent = t.cancel;
    fill.textContent = t.fill;
    fill.hidden = free || metOn(current, data.logs, date);
    save.textContent = t.save;
  }
  update(h);
  root.replaceChildren(card);
  input.focus();
  void nt.ui.showKeyboard().catch(() => undefined);
  return { update };
}

function postponeEditor(h: Habit, date: string) {
  const card = component("nt-card");
  const form = el("div", "amount postpone");
  const title = el("strong", "amount-title", h.name);
  const note = el("span", "muted");
  const chips = el("div", "postpone-chips");
  const input = el("input", "amount-input");
  input.type = "number";
  input.min = "1";
  input.max = "365";
  input.step = "1";
  input.inputMode = "numeric";
  const error = el("div", "error");
  error.setAttribute("role", "alert");
  const footer = el("div", "actions");
  const cancel = action(t.cancel, "text", "cancel");
  const confirm = action(t.postponeConfirm, undefined, "postpone-confirm");
  footer.append(cancel, confirm);
  form.append(title, note, chips, input, error, footer);
  card.append(form);
  let busy = false;

  const syncChips = () => {
    const n = Number(input.value);
    for (const chip of chips.children) chip.toggleAttribute("selected", Number(chip.getAttribute("data-days")) === n);
  };
  for (const n of [1, 2, 3, 7]) {
    const chip = component("nt-chip", "postpone-chip", t.postponeChip(n));
    chip.setAttribute("data-days", String(n));
    chip.setAttribute("aria-label", t.postponeChip(n));
    chip.onclick = () => {
      input.value = String(n);
      error.textContent = "";
      syncChips();
    };
    chips.append(chip);
  }
  input.addEventListener("input", syncChips);

  async function submit() {
    if (busy) return;
    const raw = input.value.trim();
    if (!/^\d+$/.test(raw)) {
      error.textContent = t.postponeInvalid;
      return;
    }
    const days = Number(raw);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      error.textContent = t.postponeInvalid;
      return;
    }
    if (date !== todayStr() || !pendingToday(h, data, date)) {
      error.textContent = t.changed;
      return;
    }
    busy = true;
    confirm.setAttribute("disabled", "");
    try {
      await deferHabit(h.id, date, addDays(date, days));
      await dismiss({ postponed: true, days });
    } catch (e) {
      error.textContent = e instanceof Error ? e.message : String(e);
      busy = false;
      confirm.removeAttribute("disabled");
    }
  }
  cancel.onclick = () => void dismiss();
  confirm.onclick = () => void submit();
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      void submit();
    }
  };

  function update(current: Habit) {
    title.textContent = current.name;
    note.textContent = t.postponeNote;
    input.setAttribute("aria-label", t.postponeDaysLabel);
    input.placeholder = t.postponeDaysLabel;
    cancel.textContent = t.cancel;
    confirm.textContent = t.postponeConfirm;
  }
  update(h);
  root.replaceChildren(card);
  input.focus();
  void nt.ui.showKeyboard().catch(() => undefined);
  return { update };
}

function drawPostpone() {
  const h = data.habits.find(item => item.id === args?.id);
  const date = args?.date;
  if (!h || !date || date !== day || !pendingToday(h, data, date)) {
    const cancel = action(t.cancel, "text");
    cancel.onclick = () => void dismiss();
    root.replaceChildren(el("p", "muted", t.changed), cancel);
    postponeUI = undefined;
    return;
  }
  if (postponeUI) postponeUI.update(h);
  else postponeUI = postponeEditor(h, date);
}

function drawEditor() {
  const h = data.habits.find(item => item.id === editing?.id);
  const date = editing!.date;
  if (!h?.numeric || !date || date > day || date < statsStart(h, data.logs) || isSkipped(data, h.id, date)) {
    const cancel = action(t.cancel, "text");
    cancel.onclick = () => void dismiss();
    root.replaceChildren(el("p", "muted", t.changed), cancel);
    editor = undefined;
    return;
  }
  if (editor) editor.update(h);
  else editor = amountEditor(h, date);
}

async function handle(h: Habit, op: "check" | "skip") {
  if (pending.has(h.id)) return;
  const date = day;
  if (date !== todayStr()) return refresh();
  pending.add(h.id);
  try {
    if (op === "skip") await saveSkip(h.id, date);
    else if (!h.numeric) await saveLog(h.id, date, 1);
    else if (shortcut) {
      editing = { id: h.id, date };
      offBack = nt.ui.onBack(() => { offBack = undefined; void dismiss(); }, { title: t.valueTitle });
      drawEditor();
      return;
    } else {
      const saved = await openAmount(h.id, date);
      await refresh();
      if (saved) void requestSync();
      return;
    }
    await refresh();
    void requestSync();
  } catch (error) {
    showError(error);
  } finally {
    pending.delete(h.id);
  }
}

async function postponeFromPanel(h: Habit): Promise<void> {
  if (!data.settings.deferEnabled) return;
  try {
    const saved = await openPostpone(h, day);
    await refresh();
    if (saved) void requestSync();
  } catch (error) {
    showError(error);
  }
}

function habitRow(h: Habit, more = false) {
  const row = el("div", "p-row");
  const avatar = el("span", "p-avatar");
  avatar.style.setProperty("--habit", tint(h.color));
  avatar.append(habitGlyph(h));
  const info = el("div", "p-info");
  info.append(el("strong", "p-name", h.name));
  if (h.numeric) {
    const raw = logOf(data.logs, h.id, day) ?? 0;
    const goal = ruleAt(h, day)?.plan.type === "free" ? "" : "/" + fmtNum(h.goal?.target ?? 1);
    const unit = h.goal?.unit ? " " + h.goal.unit : "";
    info.append(el("div", "muted", t.todayShort + " " + fmtNum(raw) + goal + unit));
  }
  const label = h.numeric ? t.record : t.panelDone;
  const done = action(label, more ? "tonal" : undefined, "p-done");
  done.setAttribute("aria-label", label + " " + h.name);
  done.onclick = () => void handle(h, "check");
  row.append(avatar, info, done);
  if (!more) {
    if (data.settings.deferEnabled) {
      const postpone = action(t.postpone, "text", "p-postpone");
      postpone.setAttribute("aria-label", t.postponeAria(h.name));
      postpone.onclick = () => void postponeFromPanel(h);
      row.append(postpone);
    }
    const skip = action(t.panelSkip, "text", "p-skip");
    skip.setAttribute("aria-label", t.panelSkipAria(h.name));
    skip.onclick = () => void handle(h, "skip");
    row.append(skip);
  }
  return row;
}

function drawList() {
  const items = data.habits.filter(h => pendingToday(h, data, day));
  root.replaceChildren();
  if (!items.length && !shortcut) return;
  const card = component("nt-card");
  const content = el("div", "panel-content");
  if (items.length) {
    const head = el("div", "panel-head", t.panelTitle);
    head.append(el("span", "panel-count", String(items.length)));
    content.append(head);
    for (const h of items) content.append(habitRow(h));
  } else {
    content.append(el("p", "muted", data.habits.length ? t.nothingLeft : t.emptyTitle));
  }
  if (shortcut) {
    const more = data.habits.filter(h => h.numeric && metOn(h, data.logs, day) && !isSkipped(data, h.id, day));
    if (more.length) {
      content.append(el("div", "panel-head", t.more));
      for (const h of more) content.append(habitRow(h, true));
    }
    const open = action(t.openPage, "text", "open");
    open.onclick = () => void nt.ui.go("page", { id: "life" }).catch(showError);
    content.append(open);
  }
  card.append(content);
  root.append(card);
}

const refresh = watchStore(root, (store, today) => {
  data = store;
  t = dict(nt.context.language);
  day = today;
  if (postponeDialog) drawPostpone();
  else if (editing) drawEditor();
  else drawList();
}, dialog ? args?.date : true);
