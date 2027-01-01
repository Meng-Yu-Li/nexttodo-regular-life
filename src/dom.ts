import type { FolderColor, FolderIcon } from "@nexttodo/plugin";

const icons = {
  chevronLeft: "chevron-left", chevronRight: "chevron-right", plus: "plus",
  check: "check", calendar: "calendar", x: "x", sprout: "leaf",
  star: "star", clock: "clock",
} as const;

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


export function component(tag: `nt-${string}`, cls = "", text?: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function action(label: string, variant?: "tonal" | "danger" | "text", cls = ""): HTMLElement {
  const btn = component("nt-button", cls, label);
  if (variant) btn.setAttribute("variant", variant);
  return btn;
}

export function icon(name: keyof typeof icons, size = 18): HTMLElement {
  const node = component("nt-icon", "ico");
  node.setAttribute("name", icons[name]);
  node.setAttribute("size", String(size));
  return node;
}

/** A drawn right arrow, independent of the active theme font. */
export function arrowRight(size = 16, cls = "dot-arrow-svg"): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", cls);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.4");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", "M4.5 12h14M12.5 5.5 19 12l-6.5 6.5");
  svg.append(path);
  return svg;
}

const preset = /^(red|orange|amber|yellow|lime|green|teal|cyan|blue|indigo|purple|pink|brown|gray)$/;
export function colorOf(color: string): FolderColor | null {
  return preset.test(color) || /^#[0-9a-f]{6}$/i.test(color) ? color as FolderColor : null;
}

export function tint(color: string): string {
  if (!colorOf(color)) return "var(--nt-primary)";
  return color.startsWith("#") ? color : `var(--nt-color-${color})`;
}

export function lookIcon(value?: string): FolderIcon | null {
  // Older releases stored "check" and some imports have non-NextTodo icons.
  const valid = /^(briefcase|graduation-cap|book|pen|file|laptop|code|flask|calculator|lightbulb|target|house|cart|utensils|coffee|shirt|baby|paw|heart|gift|dumbbell|bike|heart-pulse|pill|wallet|piggy-bank|plane|car|map-pin|music|camera|palette|gamepad|star|flag|rocket|trophy|wrench|leaf|users)$/;
  return value && valid.test(value) ? value as FolderIcon : null;
}

export function habitGlyph(h: { icon?: string }, size = 20): HTMLElement {
  const code = lookIcon(h.icon);
  if (!code) return icon("check", size);
  const node = component("nt-glyph");
  node.setAttribute("icon", code);
  node.setAttribute("size", String(size));
  return node;
}
