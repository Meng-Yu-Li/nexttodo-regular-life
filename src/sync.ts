import type { Folder, PluginOp, Task } from "@nexttodo/plugin";
import {
  addDays,
  canCheckOn,
  clearLog,
  isSkipped,
  loadStore,
  logOf,
  logMapKey,
  metOn,
  ruleAt,
  saveLog,
  saveSkip,
  todayStr,
  type Habit,
  type Store,
} from "./model";

/**
 * Mirrors today's habits into a folder of NextTodo's own (a plugin `edit` folder needs no
 * permission). One host task per occurrence; checking it in NextTodo writes the habit log and
 * checking in the plugin ticks the task off. Because the folder is the plugin's own, `nt.data()`
 * returns it without `read`, and `nt.apply` may change it without `write`.
 *
 * Storage:
 *   sync:<habitId>:<date>  { task, done, prev? }  one occurrence's host task, keyed by its due date
 *   syncgone:<habitId>:<date>  1                  the user deleted the task; don't make it again today
 *   syncFolder             folder id of the plugin's "规律生活" folder
 * Logs and skips stay in the model's own keys.
 */

const SYNC_PREFIX = "sync:";
const GONE_PREFIX = "syncgone:";
const FOLDER_KEY = "syncFolder";
const FOLDER_NAMES = ["规律生活", "规律生活 · 今日", "规律生活打卡"];
const RETENTION_DAYS = 6;
const POLL_MS = 60_000;

type HostTask = Task & { status?: string };

interface SyncRecord {
  task: string;
  /** The host's done state when last synced here. */
  done: boolean;
  /** For a numeric habit filled by a host check: the log value before the fill (null = none). */
  prev?: number | null;
}

interface Entry {
  hid: string;
  date: string;
  key: string;
  rec: SyncRecord;
}

function syncKey(id: string, date: string): string {
  return `${SYNC_PREFIX}${id}:${date}`;
}

function goneKey(id: string, date: string): string {
  return `${GONE_PREFIX}${id}:${date}`;
}

function datePart(s: string): string {
  return s.length >= 10 ? s.slice(-10) : "";
}

function isDateStr(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
}

function parseKey(k: string, prefix: string): { id: string; date: string } | null {
  if (!k.startsWith(prefix)) return null;
  const rest = k.slice(prefix.length);
  if (rest.length < 13) return null;
  const date = datePart(rest);
  if (rest[rest.length - 11] !== ":" || !isDateStr(date)) return null;
  const id = rest.slice(0, rest.length - 11);
  return id ? { id, date } : null;
}

function isRecord(v: unknown): v is SyncRecord {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const r = v as { task?: unknown; done?: unknown };
  return typeof r.task === "string" && r.task.length > 0 && typeof r.done === "boolean";
}

function isTaskDone(t: HostTask): boolean {
  return t.status === "done" || (t.done_at != null && !t.dropped && t.status !== "dropped");
}

function isTaskGone(t: HostTask): boolean {
  return t.dropped === true || t.status === "dropped";
}

function taskDescription(h: Habit): string {
  return h.description.trim().slice(0, 1000);
}

function folderName(folders: Folder[]): string {
  const taken = new Set(folders.map((f) => f.name));
  for (const name of FOLDER_NAMES) if (!taken.has(name)) return name;
  const base = FOLDER_NAMES[0];
  for (let i = 2; i < 100; i++) {
    const name = `${base} ${i}`;
    if (!taken.has(name)) return name;
  }
  return `${base} ${Date.now()}`;
}

/** Whether the habit needs a mirror task on `day`: pending or already met today, or a deferred target. */
function activeOn(h: Habit, store: Store, day: string): boolean {
  if (!canCheckOn(h, store, day)) return false;
  return true;
}

function targetOfNumeric(h: Habit, date: string): number {
  const plan = ruleAt(h, date)?.plan;
  if (plan?.type === "free") return 1;
  return Math.max(1, Math.round(h.goal?.target ?? 1));
}

/** Remove the plugin's mirrored tasks and sync bookkeeping after the user turns syncing off. */
async function teardownSync(tasks: HostTask[]): Promise<void> {
  const keys = await nt.storage.keys();
  const syncKeys = keys.filter((k) => k.startsWith(SYNC_PREFIX) || k.startsWith(GONE_PREFIX));
  const values = await Promise.all(syncKeys.map((k) => nt.storage.get(k)));
  const tracked = new Set<string>();
  for (let i = 0; i < syncKeys.length; i++) {
    if (!parseKey(syncKeys[i], SYNC_PREFIX)) continue;
    const v = values[i];
    if (isRecord(v)) tracked.add(v.task);
  }
  const present = new Set(tasks.map((t) => t.id));
  const ops: PluginOp[] = [];
  for (const id of tracked) if (present.has(id)) ops.push({ op: "task.delete", id } as PluginOp);
  let applied = true;
  if (ops.length) {
    try {
      await nt.apply(ops);
    } catch (error) {
      applied = false;
      console.warn("regular-life sync: teardown failed", error);
    }
  }
  if (applied) for (const k of syncKeys) await nt.storage.remove(k);
}

async function syncOnce(): Promise<void> {
  const day = todayStr();
  const store = await loadStore(day);
  const raw = (await nt.data()) as Partial<Awaited<ReturnType<typeof nt.data>>>;
  const folders: Folder[] = Array.isArray(raw.folders) ? raw.folders : [];
  const tasks: HostTask[] = Array.isArray(raw.tasks) ? (raw.tasks as HostTask[]) : [];
  if (!store.settings.syncEnabled) {
    await teardownSync(tasks);
    return;
  }
  const keys = await nt.storage.keys();

  const habits = new Map(store.habits.map((h) => [h.id, h]));
  const tasksById = new Map(tasks.map((t) => [t.id, t]));
  const doneNow = new Map<string, boolean>();
  for (const t of tasks) doneNow.set(t.id, isTaskDone(t));

  // Storage changes: baseline updates are saved even if nt.apply fails (logs were written already);
  // created records and removals only after nt.apply succeeds.
  const nowSets = new Map<string, unknown>();
  const nowRemoves = new Set<string>();
  const afterSets = new Map<string, unknown>();
  const afterRemoves = new Set<string>();
  const ops: PluginOp[] = [];
  let folderCreatedId: string | null = null;

  // ---- read sync state ----------------------------------------------------------------
  const syncKeys = keys.filter((k) => k.startsWith(SYNC_PREFIX) || k.startsWith(GONE_PREFIX));
  const syncValues = await Promise.all(syncKeys.map((k) => nt.storage.get(k)));
  const entries = new Map<string, Entry>();
  const gone = new Set<string>();
  const goneKeyByKey = new Map<string, string>();
  let folderId: string | null = null;
  const storedFolder = await nt.storage.get(FOLDER_KEY);
  if (typeof storedFolder === "string" && storedFolder) folderId = storedFolder;

  syncKeys.forEach((key, i) => {
    const val = syncValues[i];
    const sp = parseKey(key, SYNC_PREFIX);
    if (sp) {
      if (habits.has(sp.id) && isRecord(val)) {
        entries.set(`${sp.id}|${sp.date}`, { hid: sp.id, date: sp.date, key, rec: val });
      } else if (!habits.has(sp.id) || !isRecord(val)) {
        nowRemoves.add(key);
      }
      return;
    }
    const gp = parseKey(key, GONE_PREFIX);
    if (gp && val !== undefined && val !== null) {
      gone.add(`${gp.id}|${gp.date}`);
      goneKeyByKey.set(`${gp.id}|${gp.date}`, key);
    }
  });

  let folder = folderId ? folders.find((f) => f.id === folderId) ?? null : null;
  if (!folder) {
    const own = folders.filter((f) => f.plugin?.id === nt.context.plugin && f.plugin?.access === "edit");
    folder = own.find((f) => FOLDER_NAMES.includes(f.name)) ?? own[0] ?? null;
    if (folder) folderId = folder.id;
  }
  const folderArchived = !!folder?.archived_at;
  if (folderArchived) return;

  // A habit whose folder was removed from NextTodo: its tasks are gone from the host side.
  const ensureFolder = (): string => {
    if (folder) return folder.id;
    const id = nt.id();
    folderCreatedId = id;
    folderId = id;
    folder = { id, name: folderName(folders), access: "edit", show: ["tree", "next"] } as unknown as Folder;
    ops.unshift({ op: "folder.create", id, name: folderName(folders), access: "edit", show: ["tree", "next"], icon: "target" } as PluginOp);
    return id;
  };

  const hostCheck = async (h: Habit, date: string, rec: SyncRecord): Promise<void> => {
    const rawValue = logOf(store.logs, h.id, date);
    if (!h.numeric) {
      if (!metOn(h, store.logs, date)) {
        await saveLog(h.id, date, 1);
        store.logs.set(logMapKey(h.id, date), 1);
      }
      delete rec.prev;
    } else {
      const target = targetOfNumeric(h, date);
      const base = typeof rawValue === "number" ? rawValue : 0;
      if (!metOn(h, store.logs, date)) {
        const value = Math.max(base, target);
        rec.prev = rawValue === undefined ? null : rawValue;
        await saveLog(h.id, date, value);
        store.logs.set(logMapKey(h.id, date), value);
      }
    }
    rec.done = true;
    nowSets.set(syncKey(h.id, date), rec);
  };

  const hostUncheck = async (h: Habit, date: string, rec: SyncRecord): Promise<void> => {
    if (h.numeric && typeof rec.prev === "number") {
      await saveLog(h.id, date, rec.prev);
      store.logs.set(logMapKey(h.id, date), rec.prev);
    } else if (metOn(h, store.logs, date)) {
      await clearLog(h.id, date);
      store.logs.delete(logMapKey(h.id, date));
    }
    rec.done = false;
    delete rec.prev;
    nowSets.set(syncKey(h.id, date), rec);
  };

  // ---- 1. reconcile existing records with what the host has ---------------------------
  const trackedTaskIds = new Set<string>();
  for (const entry of entries.values()) trackedTaskIds.add(entry.rec.task);
  const retentionStart = addDays(day, -RETENTION_DAYS);
  for (const entry of [...entries.values()]) {
    const h = habits.get(entry.hid);
    const task = tasksById.get(entry.rec.task);
    if (!h) {
      if (task) ops.push({ op: "task.delete", id: task.id } as PluginOp);
      nowRemoves.add(entry.key);
      entries.delete(`${entry.hid}|${entry.date}`);
      continue;
    }
    if (!task) {
      // The user deleted the task (or the folder): don't create it again today.
      if (entry.date >= day) {
        const gk = goneKey(entry.hid, entry.date);
        gone.add(`${entry.hid}|${entry.date}`);
        goneKeyByKey.set(`${entry.hid}|${entry.date}`, gk);
        afterSets.set(gk, 1);
      }
      afterRemoves.add(entry.key);
      entries.delete(`${entry.hid}|${entry.date}`);
      continue;
    }
    if (isTaskGone(task)) {
      if (entry.date === day && !isSkipped(store, entry.hid, day) && !metOn(h, store.logs, day)) {
        await saveSkip(entry.hid, day);
        store.skips.add(logMapKey(entry.hid, day));
      }
      if (entry.date >= day) {
        const gk = goneKey(entry.hid, entry.date);
        gone.add(`${entry.hid}|${entry.date}`);
        goneKeyByKey.set(`${entry.hid}|${entry.date}`, gk);
        afterSets.set(gk, 1);
      }
      afterRemoves.add(entry.key);
      entries.delete(`${entry.hid}|${entry.date}`);
      continue;
    }
    if (entry.date > day) continue; // future deferred occurrence: done state waits for its day
    const hostDone = doneNow.get(task.id) === true;
    const met = metOn(h, store.logs, entry.date);
    if (hostDone && !met) {
      if (entry.rec.done) {
        // Both were done at the last sync and the log has since been removed in the plugin:
        // this is an undo from the plugin, so untick the host task instead of checking it in again.
        ops.push({ op: "task.update", id: task.id, done: false } as PluginOp);
        doneNow.set(task.id, false);
        entry.rec.done = false;
        delete entry.rec.prev;
        nowSets.set(syncKey(h.id, entry.date), entry.rec);
      } else {
        await hostCheck(h, entry.date, entry.rec);
      }
    } else if (!hostDone && met && entry.rec.done) {
      await hostUncheck(h, entry.date, entry.rec);
    } else if (hostDone && met && !entry.rec.done) {
      entry.rec.done = true;
      nowSets.set(syncKey(h.id, entry.date), entry.rec);
    } else if (!hostDone && !met && entry.rec.done) {
      entry.rec.done = false;
      nowSets.set(syncKey(h.id, entry.date), entry.rec);
    }
  }

  // ---- 2. move deferred occurrences (and their tasks) to their new due day -----------
  for (const [hid, d] of store.deferrals) {
    const h = habits.get(hid);
    if (!h || d.to < day) continue;
    const cands = [...entries.values()].filter((e) => e.hid === hid && e.date >= d.from && e.date <= d.to);
    const keep = cands.find((e) => e.date === d.to) ?? cands[0];
    if (!keep) continue;
    for (const extra of cands) {
      if (extra === keep) continue;
      const t = tasksById.get(extra.rec.task);
      if (t && !doneNow.get(t.id)) ops.push({ op: "task.delete", id: t.id } as PluginOp);
      afterRemoves.add(extra.key);
      entries.delete(`${extra.hid}|${extra.date}`);
    }
    const task = tasksById.get(keep.rec.task);
    if (task && task.due?.date !== d.to) {
      ops.push({ op: "task.update", id: task.id, due: { date: d.to } } as PluginOp);
      task.due = { ...(task.due ?? {}), date: d.to } as Task["due"];
    }
    if (keep.date !== d.to) {
      const oldKey = keep.key;
      entries.delete(`${keep.hid}|${keep.date}`);
      keep.date = d.to;
      keep.key = syncKey(hid, d.to);
      entries.set(`${hid}|${d.to}`, keep);
      nowRemoves.add(oldKey);
      nowSets.set(keep.key, keep.rec);
    }
  }

  // ---- 3. make sure today's (and deferred future) occurrences have their task ---------
  const ensure: { h: Habit; date: string }[] = [];
  for (const h of store.habits) {
    const d = store.deferrals.get(h.id);
    if (d && day >= d.from && day < d.to) {
      // snoozed today: its task (if any) is already moved to d.to; make sure a future task exists
      if (!gone.has(`${h.id}|${d.to}`) && !entries.has(`${h.id}|${d.to}`)) ensure.push({ h, date: d.to });
      continue;
    }
    if (activeOn(h, store, day) && !gone.has(`${h.id}|${day}`)) ensure.push({ h, date: day });
  }

  if (ensure.length && !folderArchived) {
    for (const { h, date } of ensure) {
      const k = `${h.id}|${date}`;
      const title = h.name.slice(0, 200);
      let entry = entries.get(k);
      if (!entry) {
        if (gone.has(k)) continue;
        // Adopt a task already made for this occurrence (for instance when an earlier pass was cut
        // off by the write limit, or another device made it first) instead of making a duplicate.
        const adopted = tasks.find(
          (t) => !trackedTaskIds.has(t.id) && !isTaskGone(t) && t.title === title &&
            (t.due?.date === date || (date < day && t.due?.date === undefined)),
        );
        if (adopted) {
          trackedTaskIds.add(adopted.id);
          const hostDone = doneNow.get(adopted.id) === true;
          const met = date <= day ? metOn(h, store.logs, date) : false;
          const rec: SyncRecord = { task: adopted.id, done: hostDone };
          if (hostDone && !met && date <= day) {
            await hostCheck(h, date, rec);
          } else if (hostDone && met) {
            // already both done: baseline is done
          } else if (!hostDone && met && date <= day) {
            ops.push({ op: "task.update", id: adopted.id, done: true } as PluginOp);
            doneNow.set(adopted.id, true);
            rec.done = true;
          }
          const created: Entry = { hid: h.id, date, key: syncKey(h.id, date), rec };
          entries.set(k, created);
          afterSets.set(created.key, rec);
          continue;
        }
        const fid = ensureFolder();
        const tid = nt.id();
        trackedTaskIds.add(tid);
        const met = date <= day ? metOn(h, store.logs, date) : false;
        const desc = taskDescription(h);
        ops.push({
          op: "task.create",
          id: tid,
          folder_id: fid,
          title,
          ...(desc ? { description: desc } : {}),
          due: { date },
          ...(met ? { done: true } : {}),
        } as PluginOp);
        const rec: SyncRecord = { task: tid, done: met };
        const created: Entry = { hid: h.id, date, key: syncKey(h.id, date), rec };
        entries.set(k, created);
        doneNow.set(tid, met);
        afterSets.set(created.key, rec);
        continue;
      }
      const task = tasksById.get(entry.rec.task);
      if (!task) continue;
      if (date <= day) {
        const met = metOn(h, store.logs, date);
        const hostDone = doneNow.get(task.id) === true;
        if (met && !hostDone) {
          ops.push({ op: "task.update", id: task.id, done: true } as PluginOp);
          doneNow.set(task.id, true);
          entry.rec.done = true;
          afterSets.set(entry.key, entry.rec);
        }
      }
    }
  }

  // ---- 4. clean up old records, stale tasks and gone marks ---------------------------
  for (const entry of [...entries.values()]) {
    const h = habits.get(entry.hid);
    if (!h) continue; // handled in 1
    if (entry.date < retentionStart) {
      const oldTask = tasksById.get(entry.rec.task);
      if (oldTask && !doneNow.get(oldTask.id)) ops.push({ op: "task.delete", id: oldTask.id } as PluginOp);
      afterRemoves.add(entry.key);
      entries.delete(`${entry.hid}|${entry.date}`);
      continue;
    }
    const task = tasksById.get(entry.rec.task);
    if (entry.date > day) {
      const d = store.deferrals.get(entry.hid);
      if (!d || d.to !== entry.date || d.from > entry.date) {
        if (task && !doneNow.get(task.id)) ops.push({ op: "task.delete", id: task.id } as PluginOp);
        afterRemoves.add(entry.key);
        entries.delete(`${entry.hid}|${entry.date}`);
      }
      continue;
    }
    if (entry.date < day) {
      if (!task) {
        afterRemoves.add(entry.key);
        entries.delete(`${entry.hid}|${entry.date}`);
        continue;
      }
      if (!doneNow.get(task.id)) {
        ops.push({ op: "task.delete", id: task.id } as PluginOp);
        afterRemoves.add(entry.key);
        entries.delete(`${entry.hid}|${entry.date}`);
      }
      continue;
    }
    // entry.date === day: skip / no longer scheduled / paused before start → remove today's task
    if (!canCheckOn(h, store, day)) {
      if (task && !isTaskGone(task) && !doneNow.get(task.id)) ops.push({ op: "task.delete", id: task.id } as PluginOp);
      afterRemoves.add(entry.key);
      entries.delete(`${entry.hid}|${entry.date}`);
    }
  }
  for (const gk of [...gone]) {
    const [hid, date] = gk.split("|");
    const key = goneKeyByKey.get(gk);
    if (!key) continue;
    if (!habits.has(hid) || date < day) {
      afterRemoves.add(key);
      gone.delete(gk);
    }
  }

  // ---- 5. write host changes first, then the bookkeeping ------------------------------
  let applied = true;
  if (ops.length) {
    try {
      await nt.apply(ops);
    } catch (error) {
      applied = false;
      console.warn("regular-life sync: apply failed", error);
    }
  }
  if (folderCreatedId && applied) afterSets.set(FOLDER_KEY, folderCreatedId);
  if (applied) {
    for (const key of afterRemoves) await nt.storage.remove(key);
    for (const [key, value] of afterSets) await nt.storage.set(key, value as never);
  }
  for (const key of nowRemoves) await nt.storage.remove(key);
  for (const [key, value] of nowSets) await nt.storage.set(key, value as never);
}

let running: Promise<void> | null = null;
let again = false;

/** Run a sync pass; calls made while one runs coalesce into another pass right after. */
export function requestSync(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      try {
        await syncOnce();
      } catch (error) {
        console.warn("regular-life sync failed", error);
      }
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

/** In the background page: sync at once and whenever new data may have arrived. */
export function startBackgroundSync(): () => void {
  const run = () => {
    void requestSync();
  };
  run();
  const timer = window.setInterval(run, POLL_MS);
  const onVisible = () => {
    if (!document.hidden) run();
  };
  const onOnline = () => run();
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", onOnline);
  window.addEventListener("pageshow", run);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("pageshow", run);
  };
}
