const ICONS = {
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" fill="currentColor" stroke="none"/>',
  fire:
    '<path d="M12 22c4 0 7-2.8 7-6.6 0-2.6-1.5-4.6-3.3-6.2-.4 1.4-1.2 2.3-2.2 2.8.3-3.2-1.3-6.5-4-8.5.2 2.6-.9 4.4-2.5 6.2C5.6 11.4 5 13.1 5 15.4 5 19.2 8 22 12 22Z" fill="currentColor" stroke="none"/>',
  check: '<path d="m5 12.5 4.2 4.2L19 7" stroke-width="2.4"/>',
  sprout:
    '<path d="M12 21V10"/><path d="M12 12c0-4 3-7 7-7 0 4-3 7-7 7Z"/><path d="M12 15c0-3-2.4-5.5-5.5-5.5 0 3 2.4 5.5 5.5 5.5Z"/><path d="M5 21h14"/>',
  book:
    '<path d="M5 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V4Z"/><path d="M5 17h13"/><path d="M9 8h6"/><path d="M9 11.5h6"/>',
  trash:
    '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5"/><path d="M14 11v5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',

  // habit icons
  droplet: '<path d="M12 3c3.5 4 6 7 6 10.5a6 6 0 0 1-12 0C6 10 8.5 7 12 3Z"/>',
  leaf: '<path d="M5 19c0-8 6-14 14-14 0 8-6 14-14 14Z"/><path d="M5 19 13 11"/>',
  dumbbell:
    '<path d="M6 8v8"/><path d="M3 10v4"/><path d="M18 8v8"/><path d="M21 10v4"/><path d="M6 12h12"/>',
  heart: '<path d="M12 20s-7-4.4-7-9.5A4 4 0 0 1 12 7a4 4 0 0 1 7 3.5C19 15.6 12 20 12 20Z"/>',
  pill: '<path d="M8 4a5 5 0 0 1 7 0l5 5a5 5 0 0 1-7 7l-5-5a5 5 0 0 1 0-7Z"/><path d="m9.5 9.5 5 5"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/>',
  sun:
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  star: '<path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4 6.2 20.5l1.1-6.5L2.6 9.4l6.5-.9Z"/>',
  coffee:
    '<path d="M4 9h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V9Z"/><path d="M16 10h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M8 3v2"/><path d="M12 3v2"/>',
  pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2Z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  shirt: '<path d="m4 7 4-3 4 2 4-2 4 3-2 4-2-1v10H8V10l-2 1-2-4Z"/>',
  zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
  music: '<path d="M9 18V5l10-2v13"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="16" r="2"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01"/><path d="M15 9h.01"/>',
  bed: '<path d="M3 18V7"/><path d="M3 18h18v-4H3"/><path d="M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.6"/>',
  bike: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17 10 8h5l3 9"/><path d="M10 8h5"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M3 4h2l2.5 11h11L21 7H6"/>',
  gift: '<rect x="3" y="8" width="18" height="4"/><path d="M5 12v8h14v-8"/><path d="M12 8v12"/><path d="M12 8c-1-3-5-3-5 0h5Zm0 0c1-3 5-3 5 0h-5Z"/>',
  home: '<path d="M4 11 12 4l8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-6h4v6"/>',
  chart: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-5"/><path d="M12 16V8"/><path d="M16 16v-3"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4"/><path d="M16 3v4"/><path d="M3 10h18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
} as const;

export type IconName = keyof typeof ICONS;

/** Icons a habit can use for the round badge before its name ("text" uses the first character). */
export const HABIT_ICON_KEYS = [
  "text",
  "check",
  "book",
  "droplet",
  "leaf",
  "dumbbell",
  "heart",
  "pill",
  "moon",
  "sun",
  "star",
  "coffee",
  "pencil",
  "clock",
  "bell",
  "shirt",
  "zap",
  "music",
  "phone",
  "target",
  "sprout",
  "smile",
  "bed",
  "bike",
  "cart",
  "gift",
  "home",
  "chart",
] as const;

export type HabitIconKey = (typeof HABIT_ICON_KEYS)[number];

export const ICON_LABELS: Record<HabitIconKey, { zh: string; en: string }> = {
  text: { zh: "首字", en: "First letter" },
  check: { zh: "勾选", en: "Check" },
  book: { zh: "书本", en: "Book" },
  droplet: { zh: "水滴", en: "Water" },
  leaf: { zh: "叶子", en: "Leaf" },
  dumbbell: { zh: "哑铃", en: "Weights" },
  heart: { zh: "爱心", en: "Heart" },
  pill: { zh: "药丸", en: "Pill" },
  moon: { zh: "月亮", en: "Moon" },
  sun: { zh: "太阳", en: "Sun" },
  star: { zh: "星星", en: "Star" },
  coffee: { zh: "咖啡", en: "Coffee" },
  pencil: { zh: "铅笔", en: "Pencil" },
  clock: { zh: "时钟", en: "Clock" },
  bell: { zh: "铃铛", en: "Bell" },
  shirt: { zh: "衣服", en: "Clothes" },
  zap: { zh: "闪电", en: "Zap" },
  music: { zh: "音乐", en: "Music" },
  phone: { zh: "手机", en: "Phone" },
  target: { zh: "目标", en: "Goal" },
  sprout: { zh: "嫩芽", en: "Sprout" },
  smile: { zh: "微笑", en: "Smile" },
  bed: { zh: "睡觉", en: "Sleep" },
  bike: { zh: "骑行", en: "Bike" },
  cart: { zh: "购物", en: "Cart" },
  gift: { zh: "礼物", en: "Gift" },
  home: { zh: "家", en: "Home" },
  chart: { zh: "图表", en: "Chart" },
};

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function icon(name: IconName, size = 18, cls = ""): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = cls ? `ico ${cls}` : "ico";
  span.style.width = `${size}px`;
  span.style.height = `${size}px`;
  span.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return span;
}

export function habitGlyph(_h: { name: string; icon?: string }, size = 18): HTMLElement {
  return icon("check", size);
}
