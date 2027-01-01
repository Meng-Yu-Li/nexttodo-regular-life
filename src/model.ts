export type Lang = "zh" | "en";

export type PlanType = "daily" | "weekdays" | "interval" | "weekly" | "free";

export interface Plan {
  type: PlanType;
  /** weekdays: ISO weekday numbers, 1 = Monday … 7 = Sunday. */
  days?: number[];
  /** interval: every N days. */
  every?: number;
  /** interval: restart counting from the last completed day. */
  rolling?: boolean;
  /** weekly: how many days a week. */
  target?: number;
}

export interface Rule {
  from: string;
  plan: Plan;
}

export interface Goal {
  target: number;
  unit: string;
}

export interface Habit {
  id: string;
  name: string;
  description: string;
  color: string;
  group: string;
  numeric: boolean;
  goal: Goal | null;
  rules: Rule[];
  automatic: boolean;
  start: string | null;
  createdAt: number;
  order: number;
  /** Sorted above unpinned habits; never changes `order`. */
  pinned?: boolean;
  /** Optional built-in glyph (imported habits may carry one). */
  icon?: string;
}

export interface Settings {
  /** 0 = Sunday, 1 = Monday. */
  weekStart: 0 | 1;
  /** Mirror today's habits into the plugin's own NextTodo folder. */
  syncEnabled: boolean;
  /** Offer the postpone action on pending habits. Existing deferrals stay valid when off. */
  deferEnabled: boolean;
  /** Show the star to pin habits to the top. Existing pinned habits keep their spot when off. */
  pinEnabled: boolean;
}

/** A pending occurrence moved to a later day: snoozed on [from, to), due on `to`. */
export interface Deferral {
  from: string;
  to: string;
}

export interface Store {
  habits: Habit[];
  logs: Map<string, number>;
  /** `${habitId}|${date}` for occurrences given up ("放弃本次"). */
  skips: Set<string>;
  /** Active or expired deferrals, one per habit, keyed by habit id. */
  deferrals: Map<string, Deferral>;
  settings: Settings;
}

export const HABIT_PREFIX = "habit:";
export const LOG_PREFIX = "log:";
export const SKIP_PREFIX = "skip:";
export const DEFER_PREFIX = "defer:";
export const SETTINGS_KEY = "settings";

export const habitKey = (id: string) => HABIT_PREFIX + id;
export const logKey = (id: string, date: string) => `${LOG_PREFIX}${id}:${date}`;
export const skipKey = (id: string, date: string) => `${SKIP_PREFIX}${id}:${date}`;
export const deferKey = (id: string) => DEFER_PREFIX + id;
export const logMapKey = (id: string, date: string) => `${id}|${date}`;

/* ---------- dates ---------- */

export const pad2 = (n: number) => String(n).padStart(2, "0");

export function dateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function todayStr(): string {
  return dateStr(new Date());
}

export function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return dateStr(d);
}

/** Whole days from b to a (a - b). */
export function diffDays(a: string, b: string): number {
  return Math.round((parseDate(a).getTime() - parseDate(b).getTime()) / 86400000);
}

/** ISO weekday: 1 = Monday … 7 = Sunday. */
export function isoDow(s: string): number {
  const d = parseDate(s).getDay();
  return d === 0 ? 7 : d;
}

/** 0 = Sunday … 6 = Saturday. */
export function sunDow(s: string): number {
  return parseDate(s).getDay();
}

export function startOfWeek(s: string, weekStart: 0 | 1): string {
  const d = sunDow(s);
  const back = weekStart === 1 ? (d + 6) % 7 : d;
  return addDays(s, -back);
}

export function weekDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function fmtNum(n: number): string {
  return String(Number(n.toFixed(6)));
}

/* ---------- storage ---------- */

function isHabit(v: unknown): v is Habit {
  if (!v || typeof v !== "object") return false;
  const h = v as Partial<Habit>;
  return typeof h.id === "string" && typeof h.name === "string" && Array.isArray(h.rules);
}

function normalizeHabit(raw: Habit): Habit {
  const rules = raw.rules
    .filter((r) => r && typeof r.from === "string" && r.plan && typeof r.plan.type === "string")
    .map((r) => ({ from: r.from, plan: { ...r.plan } }))
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  if (!rules.length) rules.push({ from: dateStr(new Date(raw.createdAt || Date.now())), plan: { type: "daily" } });
  return {
    id: raw.id,
    name: raw.name,
    description: typeof raw.description === "string" ? raw.description : "",
    color: typeof raw.color === "string" && raw.color ? raw.color : "#1a6df0",
    group: typeof raw.group === "string" ? raw.group : "",
    numeric: raw.numeric === true,
    goal:
      raw.numeric && raw.goal && typeof raw.goal === "object"
        ? {
            target: Number.isFinite(raw.goal.target) && raw.goal.target >= 0 ? raw.goal.target : 1,
            unit: typeof raw.goal.unit === "string" ? raw.goal.unit : "",
          }
        : raw.numeric
          ? { target: 1, unit: "" }
          : null,
    rules,
    automatic: raw.automatic !== false,
    start: typeof raw.start === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.start) ? raw.start : null,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    order: Number.isFinite(raw.order) ? raw.order : 0,
    ...(raw.pinned === true ? { pinned: true } : {}),
    ...(typeof raw.icon === "string" && raw.icon ? { icon: raw.icon } : {}),
  };
}

/** Pinned habits first, each part by manual order, then creation time. */
export function compareHabits(a: Habit, b: Habit): number {
  return (Number(b.pinned === true) - Number(a.pinned === true)) || (a.order - b.order) || (a.createdAt - b.createdAt);
}

/** Small windows only need this week, except when a plan depends on older completions. */
export async function loadStore(todayOnly?: string): Promise<Store> {
  const keys = await nt.storage.keys();
  const habitKeys = keys.filter((k) => k.startsWith(HABIT_PREFIX));
  const rawHabits = await Promise.all(habitKeys.map((k) => nt.storage.get(k)));
  const habits: Habit[] = [];
  for (const r of rawHabits) if (isHabit(r)) habits.push(normalizeHabit(r as Habit));
  habits.sort(compareHabits);

  const logs = new Map<string, number>();
  const needHistory = new Set(habits.filter((h) => {
    const p = todayOnly ? ruleAt(h, todayOnly)?.plan : undefined;
    return !p || h.automatic || !h.start || (p.type === "interval" && p.rolling);
  }).map(h => h.id));
  const since = todayOnly ? addDays(todayOnly, -6) : "";
  const ids = new Set(habits.map(h => h.id));
  const logKeys = keys.filter((k) => {
    if (!k.startsWith(LOG_PREFIX)) return false;
    const id = k.slice(LOG_PREFIX.length, -11);
    return ids.has(id) && (!todayOnly || (k.slice(-10) >= since && k.slice(-10) <= todayOnly) || needHistory.has(id));
  });
  // Keep the number of requests in flight bounded even after years of check-ins.
  for (let i = 0; i < logKeys.length; i += 64) {
    const batch = logKeys.slice(i, i + 64);
    const values = await Promise.all(batch.map(k => nt.storage.get(k)));
    batch.forEach((key, idx) => {
      const id = key.slice(LOG_PREFIX.length, -11);
      const date = key.slice(-10);
      const v = values[idx];
      if (id && key.at(-11) === ":" && typeof v === "number" && Number.isFinite(v) && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        logs.set(logMapKey(id, date), v);
      }
    });
  }

  const skips = new Set<string>();
  const skipKeys = keys.filter((k) => k.startsWith(SKIP_PREFIX));
  for (const k of skipKeys) {
    const rest = k.slice(SKIP_PREFIX.length);
    const cut = rest.indexOf(":");
    if (cut <= 0) continue;
    const id = rest.slice(0, cut);
    const date = rest.slice(cut + 1);
    if (ids.has(id) && /^\d{4}-\d{2}-\d{2}$/.test(date)) skips.add(logMapKey(id, date));
  }

  const deferrals = new Map<string, Deferral>();
  const deferKeys = keys.filter((k) => k.startsWith(DEFER_PREFIX) && ids.has(k.slice(DEFER_PREFIX.length)));
  const deferValues = await Promise.all(deferKeys.map((k) => nt.storage.get(k)));
  deferKeys.forEach((key, idx) => {
    const v = deferValues[idx];
    if (!v || typeof v !== "object" || Array.isArray(v)) return;
    const { from, to } = v as { from?: unknown; to?: unknown };
    if (typeof from !== "string" || typeof to !== "string") return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to <= from) return;
    deferrals.set(key.slice(DEFER_PREFIX.length), { from, to });
  });

  const rawSettings = await nt.storage.get(SETTINGS_KEY);
  let weekStart: 0 | 1 = 0;
  let syncEnabled = false;
  let deferEnabled = false;
  let pinEnabled = false;
  if (rawSettings && typeof rawSettings === "object" && !Array.isArray(rawSettings)) {
    const rs = rawSettings as { weekStart?: unknown; syncEnabled?: unknown; deferEnabled?: unknown; pinEnabled?: unknown };
    if (rs.weekStart === 1) weekStart = 1;
    if (rs.syncEnabled === true) syncEnabled = true;
    if (rs.deferEnabled === true) deferEnabled = true;
    if (rs.pinEnabled === true) pinEnabled = true;
  }
  return { habits, logs, skips, deferrals, settings: { weekStart, syncEnabled, deferEnabled, pinEnabled } };
}

export async function saveHabit(h: Habit): Promise<void> {
  await nt.storage.set(habitKey(h.id), h as unknown as Parameters<typeof nt.storage.set>[1]);
}

/** Only sweep records of explicitly deleted habits. Sync may deliver a new log before its habit. */
const DELETED = "deleted:";
export async function removeHabit(h: Habit): Promise<void> {
  await nt.storage.set(DELETED + h.id, 1);
  await nt.storage.remove(habitKey(h.id));
  await cleanDeleted().catch(() => undefined);
}

/** Bound cascading removals to leave room for check-ins under the per-minute write limit. */
export async function cleanDeleted(): Promise<void> {
  const keys = await nt.storage.keys();
  let budget = 20;
  for (const marker of keys.filter(key => key.startsWith(DELETED))) {
    const id = marker.slice(DELETED.length);
    if (!id || keys.includes(habitKey(id))) continue;
    for (const key of keys) {
      if (key !== deferKey(id) && !key.startsWith(logKey(id, "")) && !key.startsWith(skipKey(id, ""))) continue;
      if (budget-- <= 0) return;
      await nt.storage.remove(key);
    }
    if (budget-- <= 0) return;
    await nt.storage.remove(marker);
  }
}

export async function saveLog(id: string, date: string, value: number): Promise<void> {
  await nt.storage.set(logKey(id, date), value);
}

export async function clearLog(id: string, date: string): Promise<void> {
  await nt.storage.remove(logKey(id, date));
}

export function isSkipped(store: Store, id: string, date: string): boolean {
  return store.skips.has(logMapKey(id, date));
}

export async function saveSkip(id: string, date: string): Promise<void> {
  await nt.storage.set(skipKey(id, date), 1);
}

export async function clearSkip(id: string, date: string): Promise<void> {
  await nt.storage.remove(skipKey(id, date));
}

/* ---------- plans ---------- */

/** The rule in effect on a date; dates before the first rule use the first plan. */
export function ruleAt(h: Habit, date: string): Rule | null {
  if (!h.rules.length) return null;
  let r: Rule | null = null;
  for (const x of h.rules) {
    if (x.from <= date) r = x;
  }
  return r ?? h.rules[0];
}

export function firstRuleDate(h: Habit): string {
  return h.rules[0]?.from ?? dateStr(new Date(h.createdAt));
}

export function logOf(logs: Map<string, number>, id: string, date: string): number | undefined {
  return logs.get(logMapKey(id, date));
}

/** Whether a logged value counts as completed under a plan. */
export function metValue(h: Habit, plan: Plan, v: number | undefined): boolean {
  if (v === undefined || v === null || !Number.isFinite(v)) return false;
  if (!h.numeric) return v >= 1;
  if (plan.type === "free") return v > 0;
  const g = h.goal ?? { target: 1, unit: "" };
  return v >= g.target;
}

export function metOn(h: Habit, logs: Map<string, number>, date: string): boolean {
  const r = ruleAt(h, date);
  if (!r) return false;
  return metValue(h, r.plan, logOf(logs, h.id, date));
}

/** Earliest date the statistics count from. */
export function statsStart(h: Habit, logs: Map<string, number>): string {
  if (!h.automatic && h.start) return h.start;
  let first: string | null = null;
  for (const key of logs.keys()) {
    const cut = key.indexOf("|");
    if (cut <= 0) continue;
    if (key.slice(0, cut) !== h.id) continue;
    const date = key.slice(cut + 1);
    if (!first || date < first) first = date;
  }
  return first ?? firstRuleDate(h);
}

function lastMetBefore(h: Habit, logs: Map<string, number>, date: string): string | null {
  let last: string | null = null;
  for (const key of logs.keys()) {
    const cut = key.indexOf("|");
    if (cut <= 0) continue;
    if (key.slice(0, cut) !== h.id) continue;
    const d = key.slice(cut + 1);
    if (d >= date || (!h.automatic && h.start && d < h.start)) continue;
    if (last && d <= last) continue;
    if (metOn(h, logs, d)) last = d;
  }
  return last;
}

function countMetBetween(h: Habit, logs: Map<string, number>, from: string, to: string): number {
  if (from > to) return 0;
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (metOn(h, logs, d)) n++;
  }
  return n;
}

/** Whether `date` is inside the snoozed part of a deferral: not due, not missed. */
export function isDeferredOn(h: Habit, store: Store, date: string): boolean {
  const d = store.deferrals.get(h.id);
  return !!d && date >= d.from && date < d.to;
}

/** Move a pending occurrence from `from` to the later day `to`. */
export async function deferHabit(id: string, from: string, to: string): Promise<void> {
  await nt.storage.set(deferKey(id), { from, to });
}

/** Whether a habit is scheduled on a date, ignoring a skipped occurrence. */
export function isDueRaw(h: Habit, store: Store, date: string, ws: 0 | 1): boolean {
  const ss = statsStart(h, store.logs);
  if (date < ss) return false;
  const d = store.deferrals.get(h.id);
  if (d) {
    if (date >= d.from && date < d.to) return false;
    if (date === d.to) return ruleAt(h, date)?.plan.type !== "free";
  }
  const r = ruleAt(h, date);
  if (!r) return false;
  const p = r.plan;
  switch (p.type) {
    case "daily":
      return true;
    case "weekdays":
      return (p.days ?? []).includes(isoDow(date));
    case "interval": {
      const n = Math.max(1, Math.floor(p.every ?? 1));
      if (!p.rolling) {
        const gap = diffDays(date, r.from);
        return gap >= 0 && gap % n === 0;
      }
      const last = lastMetBefore(h, store.logs, date);
      if (!last) return date >= r.from;
      return diffDays(date, last) >= n;
    }
    case "weekly": {
      const target = Math.max(1, Math.floor(p.target ?? 1));
      const wk = startOfWeek(date, ws);
      const before = countMetBetween(h, store.logs, wk < ss ? ss : wk, addDays(date, -1));
      return before < target;
    }
    case "free":
      return false;
  }
}

/** Whether a habit still needs a check-in on a date (skipped occurrences don't count). */
export function isDueOn(h: Habit, store: Store, date: string, ws: 0 | 1): boolean {
  return isDueRaw(h, store, date, ws) && !isSkipped(store, h.id, date);
}

/** Whether the habit can be checked in on a date: scheduled (or a deferral target), free, or not. */
export function canCheckOn(h: Habit, store: Store, date: string): boolean {
  if (date < statsStart(h, store.logs) || isSkipped(store, h.id, date)) return false;
  if (isDeferredOn(h, store, date)) return false;
  return ruleAt(h, date)?.plan.type === "free" || isDueRaw(h, store, date, store.settings.weekStart);
}

/** A skipped, deferred or overdue rolling occurrence must not hide today's next opportunity. */
export function pendingToday(h: Habit, store: Store, date: string): boolean {
  if (metOn(h, store.logs, date)) return false;
  return canCheckOn(h, store, date);
}

/** Read the latest synced value at submission, including changes while the number editor was open. */
export async function recordAmount(h: Habit, date: string, amount: number | "fill" | "clear", invalid: string): Promise<void> {
  const [habit, skipped, raw] = await Promise.all([
    nt.storage.get(habitKey(h.id)), nt.storage.get(skipKey(h.id, date)), nt.storage.get(logKey(h.id, date))
  ]);
  if (!isHabit(habit) || !habit.numeric || skipped !== undefined || date > todayStr()) throw new Error(invalid);
  const current = normalizeHabit(habit);
  if (current.goal?.unit !== h.goal?.unit || current.goal?.target !== h.goal?.target ||
      (!current.automatic && current.start && date < current.start) ||
      (amount === "fill" && ruleAt(current, date)?.plan.type === "free")) throw new Error(invalid);
  if (amount === "clear") return clearLog(h.id, date);
  const base = typeof raw === "number" ? raw : 0;
  const value = amount === "fill" ? Math.max(base, h.goal?.target ?? 1) : Math.round((base + amount) * 1e6) / 1e6;
  if (!Number.isFinite(value) || (typeof amount === "number" && amount < 0)) throw new Error(invalid);
  if (raw !== value) await saveLog(h.id, date, value);
}

/** Count of logged days (any value) from the statistics start. */
export function totalDays(h: Habit, store: Store): number {
  const ss = statsStart(h, store.logs);
  let n = 0;
  for (const key of store.logs.keys()) {
    const cut = key.indexOf("|");
    if (cut <= 0) continue;
    if (key.slice(0, cut) !== h.id) continue;
    if (key.slice(cut + 1) >= ss) n++;
  }
  return n;
}

function scheduledOn(h: Habit, store: Store, date: string): boolean {
  const d = store.deferrals.get(h.id);
  if (d) {
    if (date >= d.from && date < d.to) return false;
    if (date === d.to) return true;
  }
  const r = ruleAt(h, date);
  if (!r) return false;
  const p = r.plan;
  if (p.type === "daily") return true;
  if (p.type === "weekdays") return (p.days ?? []).includes(isoDow(date));
  if (p.type === "interval" && !p.rolling) {
    const n = Math.max(1, Math.floor(p.every ?? 1));
    const gap = diffDays(date, r.from);
    return gap >= 0 && gap % n === 0;
  }
  return false;
}

export interface Streak {
  n: number;
  unit: "day" | "week";
}

export function streak(h: Habit, store: Store, today: string, ws: 0 | 1): Streak {
  const ss = statsStart(h, store.logs);
  const logs = store.logs;
  const plan = ruleAt(h, today)?.plan ?? { type: "daily" as PlanType };
  const type = plan.type;

  if (type === "weekly") {
    const target = Math.max(1, Math.floor((plan as { target?: number }).target ?? 1));
    const weekMet = (start: string): boolean => {
      let cnt = 0;
      for (let i = 0; i < 7; i++) {
        const d = addDays(start, i);
        if (d > today || d < ss) continue;
        if (metOn(h, logs, d)) cnt++;
      }
      return cnt >= target;
    };
    let wk = startOfWeek(today, ws);
    if (!weekMet(wk)) wk = addDays(wk, -7);
    let n = 0;
    for (let i = 0; i < 520; i++) {
      if (addDays(wk, 6) < ss) break;
      if (!weekMet(wk)) break;
      n++;
      wk = addDays(wk, -7);
    }
    return { n, unit: "week" };
  }

  if (type === "interval" && (plan as { rolling?: boolean }).rolling) {
    const every = Math.max(1, Math.floor((plan as { every?: number }).every ?? 1));
    const met: string[] = [];
    const skipped: string[] = [];
    for (const key of store.skips) {
      const cut = key.indexOf("|");
      if (cut <= 0 || key.slice(0, cut) !== h.id) continue;
      const d = key.slice(cut + 1);
      if (d < ss || d > today) continue;
      // a day that was also checked in is a success, not a failure
      if (metOn(h, logs, d)) continue;
      skipped.push(d);
    }
    for (const key of logs.keys()) {
      const cut = key.indexOf("|");
      if (cut <= 0) continue;
      if (key.slice(0, cut) !== h.id) continue;
      const d = key.slice(cut + 1);
      if (d < ss || d > today) continue;
      if (metOn(h, logs, d)) met.push(d);
    }
    if (!met.length) return { n: 0, unit: "day" };
    met.sort();
    const latest = met[met.length - 1];
    // giving up an occurrence after the latest check-in is a failure: streak resets
    for (const d of skipped) if (d > latest) return { n: 0, unit: "day" };
    const dueAfter = addDays(latest, every);
    const defer = store.deferrals.get(h.id);
    const deferActive = !!defer && today >= defer.from && today <= defer.to;
    if (today > dueAfter && !metOn(h, logs, today) && !deferActive) return { n: 0, unit: "day" };
    let n = 1;
    for (let i = met.length - 1; i > 0; i--) {
      let gap = diffDays(met[i], met[i - 1]);
      if (defer && met[i - 1] <= defer.from && met[i] === defer.to && gap > every) gap = every;
      if (gap > every) break;
      // a skipped occurrence between two check-ins also breaks the chain
      if (skipped.some((d) => d > met[i - 1] && d < met[i])) break;
      n++;
    }
    return { n, unit: "day" };
  }

  if (type === "free") {
    if (isSkipped(store, h.id, today)) return { n: 0, unit: "day" };
    let cursor = today;
    if (!metOn(h, logs, cursor)) cursor = addDays(cursor, -1);
    let n = 0;
    while (cursor >= ss) {
      // giving up a day counts as a failure and ends the streak
      if (isSkipped(store, h.id, cursor)) break;
      if (!metOn(h, logs, cursor)) break;
      n++;
      cursor = addDays(cursor, -1);
    }
    return { n, unit: "day" };
  }

  // daily, weekdays, fixed interval: count consecutive scheduled dates that were met.
  // A skipped occurrence ("放弃本次") counts as a failure: it ends the streak,
  // including when today itself was skipped (no grace for a failure).
  let d = today;
  let started = false;
  let n = 0;
  for (let i = 0; i < 4000 && d >= ss; i++) {
    if (!scheduledOn(h, store, d)) {
      d = addDays(d, -1);
      continue;
    }
    if (isSkipped(store, h.id, d)) break;
    if (!started) {
      started = true;
      if (d === today && !metOn(h, logs, d)) {
        d = addDays(d, -1);
        continue;
      }
    }
    if (metOn(h, logs, d)) {
      n++;
      d = addDays(d, -1);
    } else break;
  }
  return { n, unit: "day" };
}

export interface DaySummary {
  due: number;
  done: number;
}

/** How many habits are due that day and how many of them were met. */
export function daySummary(store: Store, date: string, ws: 0 | 1): DaySummary {
  let due = 0;
  let done = 0;
  for (const h of store.habits) {
    // Skipped occurrences still count in the denominator: giving up is a failure, not an exemption.
    if (!isDueRaw(h, store, date, ws)) continue;
    due++;
    if (metOn(h, store.logs, date)) done++;
  }
  return { due, done };
}

/** Whether a plan equals another (for edit comparisons). */
export function planEquals(a: Plan, b: Plan): boolean {
  return JSON.stringify(planForCompare(a)) === JSON.stringify(planForCompare(b));
}

function planForCompare(p: Plan): Record<string, unknown> {
  switch (p.type) {
    case "weekdays":
      return { type: "weekdays", days: [...(p.days ?? [])].sort((x, y) => x - y) };
    case "interval":
      return { type: "interval", every: p.every ?? 1, rolling: p.rolling !== false };
    case "weekly":
      return { type: "weekly", target: p.target ?? 1 };
    default:
      return { type: p.type };
  }
}

export type CheckStatus = "done" | "skipped" | "missed" | "pending" | "none";

export interface LastInfo {
  /** Date (YYYY-MM-DD) of the latest met check-in, null when never completed. */
  date: string | null;
  /** Status of the latest check-in occurrence (log, skip or due date) up to today. */
  status: CheckStatus;
}

/** What to write after a habit's name: last completion date and last check-in status. */
export function lastInfo(h: Habit, store: Store, today: string, ws: 0 | 1): LastInfo {
  const logs = store.logs;
  const ss = statsStart(h, logs);
  let lastDone: string | null = null;
  let eventDate: string | null = null;
  let eventType: "done" | "skipped" | "missed" = "missed";
  const rank = { missed: 0, skipped: 1, done: 2 } as const;

  for (const key of logs.keys()) {
    const cut = key.indexOf("|");
    if (cut <= 0 || key.slice(0, cut) !== h.id) continue;
    const d = key.slice(cut + 1);
    if (d > today || d < ss || !metOn(h, logs, d)) continue;
    if (!lastDone || d > lastDone) lastDone = d;
    if (!eventDate || d > eventDate) {
      eventDate = d;
      eventType = "done";
    } else if (d === eventDate && rank["done"] > rank[eventType]) {
      eventType = "done";
    }
  }
  for (const key of store.skips) {
    const cut = key.indexOf("|");
    if (cut <= 0 || key.slice(0, cut) !== h.id) continue;
    const d = key.slice(cut + 1);
    if (d > today) continue;
    if (!eventDate || d > eventDate) {
      eventDate = d;
      eventType = "skipped";
    } else if (d === eventDate && rank["skipped"] > rank[eventType]) {
      eventType = "skipped";
    }
  }
  const current = ruleAt(h, today);
  const from = current?.plan.type === "free" ? addDays(current.from, -1) : today;
  for (let d = from, i = 0; i < 4000 && d >= ss && (!eventDate || d > eventDate); i++, d = addDays(d, -1)) {
    if (isDueRaw(h, store, d, ws)) {
      if (!eventDate || d > eventDate) {
        eventDate = d;
        eventType = "missed";
      }
      break;
    }
  }
  if (!eventDate) return { date: lastDone, status: "none" };
  let status: CheckStatus = eventType;
  if (eventType === "missed" && eventDate === today) status = "pending";
  if (eventDate < ss) return { date: lastDone, status: "none" };
  return { date: lastDone, status };
}
