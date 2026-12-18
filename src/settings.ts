import "./style.css";
import { loadStore, SETTINGS_KEY, type Lang, type Store } from "./model";
import { dict, type Dict } from "./i18n";
import { el, icon } from "./dom";

let lang: Lang = "zh";
let t: Dict = dict("zh");
let store: Store = { habits: [], logs: new Map(), skips: new Set(), settings: { weekStart: 0 } };

function render(): void {
  const app = document.getElementById("app");
  if (!app) return;
  app.replaceChildren();
  const page = el("div", "settings-page");
  const hero = el("div", "settings-hero");
  const mark = el("span", "hero-mark");
  mark.append(icon("sprout", 21));
  hero.append(mark, el("h1", "", t.settingsTitle));
  page.append(hero);

  const sectionTitle = (iconName: "calendar" | "chart" | "info", text: string): HTMLElement => {
    const title = el("div", "set-title");
    title.append(icon(iconName, 15), el("span", "", text));
    return title;
  };

  // week start
  const sec1 = el("section", "set-section");
  sec1.append(sectionTitle("calendar", t.weekStartLabel));
  const seg = el("div", "seg");
  const opts: { v: 0 | 1; label: string }[] = [
    { v: 0, label: t.weekStartSun },
    { v: 1, label: t.weekStartMon },
  ];
  for (const o of opts) {
    const b = el("button", "", o.label);
    b.type = "button";
    b.setAttribute("aria-pressed", String(store.settings.weekStart === o.v));
    b.addEventListener("click", () => {
      void (async () => {
        try {
          await nt.storage.set(SETTINGS_KEY, { weekStart: o.v });
          store.settings.weekStart = o.v;
          render();
        } catch (e) {
          void nt.ui.toast(e instanceof Error ? e.message : String(e)).catch(() => undefined);
        }
      })();
    });
    seg.append(b);
  }
  sec1.append(seg);
  sec1.append(el("div", "set-hint", t.weekStartHint));
  page.append(sec1);

  // data
  const sec2 = el("section", "set-section");
  sec2.append(sectionTitle("chart", t.dataTitle));
  const card = el("div", "set-card", t.dataNote);
  card.append(el("div", "usage", t.usage(store.habits.length, store.logs.size)));
  sec2.append(card);
  page.append(sec2);

  // about
  const sec3 = el("section", "set-section");
  sec3.append(sectionTitle("info", t.aboutTitle));
  sec3.append(el("div", "set-card", t.aboutNote));
  page.append(sec3);

  app.append(page);
}

async function boot(): Promise<void> {
  lang = nt.context.language === "en" ? "en" : "zh";
  t = dict(lang);
  try {
    store = await loadStore();
  } catch {
    /* show empty state */
  }
  render();
  nt.on("context", (ctx) => {
    const l: Lang = ctx.language === "en" ? "en" : "zh";
    if (l !== lang) {
      lang = l;
      t = dict(lang);
      render();
    }
  });
}

void boot();
