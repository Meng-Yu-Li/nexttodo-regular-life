import { loadStore, todayStr, type Habit, type Store } from "./model";
import { action } from "./dom";
import { dict } from "./i18n";

export function showError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  void nt.ui.toast(message).catch(() => undefined);
}

/** Coalesce overlapping reads. A data event can change a value without adding a key. */
export function watchStore(root: HTMLElement, draw: (store: Store, day: string) => void, compact: boolean | string = false) {
  let loading: Promise<void> | undefined;
  let language = nt.context.language;
  let dirty = false;
  let day = todayStr();
  let loaded = false;
  function refresh(): Promise<void> {
    dirty = true;
    return loading ??= drain();
  }
  async function drain(): Promise<void> {
    try {
      while (dirty) {
        dirty = false;
        const now = todayStr();
        try {
          const data = await loadStore(typeof compact === "string" ? compact : compact ? now : undefined);
          if (dirty) continue;
          day = now;
          draw(data, day);
          loaded = true;
        } catch (error) {
          if (dirty) continue;
          showError(error);
          if (!loaded) {
            const retry = action(dict(nt.context.language).tryAgain, "tonal");
            retry.onclick = () => void refresh();
            root.replaceChildren(retry);
          }
        }
      }
    } finally {
      loading = undefined;
    }
  }
  const resume = () => { if (!document.hidden) void refresh(); };
  nt.on("data", () => void refresh());
  nt.on("context", (ctx) => {
    if (ctx.language === language && day === todayStr()) return;
    language = ctx.language;
    void refresh();
  });
  window.addEventListener("focus", () => { if (day !== todayStr()) resume(); });
  document.addEventListener("visibilitychange", resume);
  // Check the calendar without querying storage unless the local date actually changes.
  window.setInterval(() => { if (day !== todayStr()) resume(); }, 60_000);
  void refresh();
  return refresh;
}

export async function openAmount(id: string, date: string): Promise<unknown> {
  return nt.ui.dialog("amount", { title: dict(nt.context.language).valueTitle, args: { id, date } });
}

export async function openPostpone(h: Habit, date: string): Promise<unknown> {
  return nt.ui.dialog("postpone", { title: dict(nt.context.language).postponeTitle(h.name), args: { id: h.id, date } });
}
