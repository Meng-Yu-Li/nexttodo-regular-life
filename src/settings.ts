import "./style.css";
import { SETTINGS_KEY, type Settings } from "./model";
import { requestSync } from "./sync";
import { dict } from "./i18n";
import { component, el } from "./dom";
import { showError, watchStore } from "./live";

const root = document.getElementById("app")!;
let saving = false;
const refresh = watchStore(root, store => {
  const t = dict(nt.context.language);
  const week = component("nt-card");
  week.setAttribute("label", t.weekStartLabel);
  const seg = component("nt-segmented");
  seg.setAttribute("value", String(store.settings.weekStart));
  seg.append(new Option(t.weekStartSun, "0"), new Option(t.weekStartMon, "1"));
  seg.onchange = async () => {
    const weekStart = seg.getAttribute("value") === "1" ? 1 : 0;
    if (saving || weekStart === store.settings.weekStart) {
      seg.setAttribute("value", String(store.settings.weekStart));
      return;
    }
    saving = true;
    try {
      const previous = await nt.storage.get(SETTINGS_KEY);
      const keep = previous && typeof previous === "object" && !Array.isArray(previous) ? previous : {};
      await nt.storage.set(SETTINGS_KEY, { ...keep, weekStart });
    } catch (error) {
      seg.setAttribute("value", String(store.settings.weekStart));
      showError(error);
    } finally {
      saving = false;
      void refresh();
    }
  };
  const hint = el("div", "", t.weekStartHint);
  hint.slot = "note";
  const body = el("div", "settings-body");
  body.append(seg);
  week.append(body, hint);

  const write = async (patch: Partial<Settings>): Promise<void> => {
    if (saving) return;
    saving = true;
    try {
      const previous = await nt.storage.get(SETTINGS_KEY);
      const keep = previous && typeof previous === "object" && !Array.isArray(previous) ? previous : {};
      await nt.storage.set(SETTINGS_KEY, { ...keep, ...patch });
      if (patch.syncEnabled !== undefined) void requestSync();
    } catch (error) {
      showError(error);
    } finally {
      saving = false;
      void refresh();
    }
  };
  const toggle = (cls: string, checked: boolean, label: string, next: () => void): HTMLButtonElement => {
    const btn = el("button", "toggle" + (checked ? " on" : "") + " " + cls);
    btn.type = "button";
    btn.setAttribute("role", "switch");
    btn.setAttribute("aria-checked", String(checked));
    btn.setAttribute("aria-label", label);
    btn.append(el("span", "toggle-track"));
    btn.onclick = next;
    return btn;
  };
  const featureRow = (title: string, desc: string, switchBtn: HTMLButtonElement): HTMLElement => {
    const row = el("div", "settings-toggle-row");
    const text = el("div", "settings-toggle-text");
    text.append(el("strong", "", title), el("span", "note", desc));
    row.append(text, switchBtn);
    return row;
  };
  const features = component("nt-card");
  features.setAttribute("label", t.featuresTitle);
  const fbody = el("div", "settings-body");
  fbody.append(
    featureRow(
      t.syncLabel, t.syncHint,
      toggle("sync-toggle", store.settings.syncEnabled, t.syncLabel, () => void write({ syncEnabled: !store.settings.syncEnabled })),
    ),
    featureRow(
      t.deferLabel, t.deferHint,
      toggle("defer-toggle", store.settings.deferEnabled, t.deferLabel, () => void write({ deferEnabled: !store.settings.deferEnabled })),
    ),
    featureRow(
      t.pinLabel, t.pinHint,
      toggle("pin-toggle", store.settings.pinEnabled, t.pinLabel, () => void write({ pinEnabled: !store.settings.pinEnabled })),
    ),
  );
  features.append(fbody);

  const data = component("nt-card");
  data.setAttribute("label", t.dataTitle);
  const usage = el("div", "settings-body");
  usage.append(el("strong", "", t.usage(store.habits.length, store.logs.size)), el("p", "note", t.dataNote));
  data.append(usage);
  root.replaceChildren(week, features, data);
});
