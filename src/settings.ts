import "./style.css";
import { SETTINGS_KEY } from "./model";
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
  const data = component("nt-card");
  data.setAttribute("label", t.dataTitle);
  const usage = el("div", "settings-body");
  usage.append(el("strong", "", t.usage(store.habits.length, store.logs.size)), el("p", "note", t.dataNote));
  data.append(usage);
  root.replaceChildren(week, data);
});
