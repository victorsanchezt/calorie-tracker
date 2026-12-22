import type { DayType } from "../src/model.ts";
import { h, s } from "./dom.ts";
import { num } from "./format.ts";

export interface Point {
  /** Axis label, such as "4 Dec". */
  label: string;
  /** Full name for the readout and table. */
  name: string;
  value: number | null;
  target?: number | null;
  /** Null for a column that mixes training and rest days. */
  type: DayType | null;
  /** Extra detail for the readout and table, such as a range. */
  note?: string;
}

export interface ChartOptions {
  title: string;
  unit: string;
  points: Point[];
  summary: string;
  empty: string;
  noteTitle?: string;
}

const HEIGHT = 168;
const TOP = 10;
const BOTTOM = 22;
const LEFT = 40;

/** Rounds the top of the scale up so the axis has two or three clean steps. */
export function scaleFor(max: number): { top: number; step: number } {
  const rough = Math.max(max, 1) / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((v) => v >= rough)!;
  return { top: Math.ceil(max / step) * step || step, step };
}

const withUnit = (v: number, unit: string) => (unit ? `${num(v)} ${unit}` : num(v));

export function columnChart(options: ChartOptions, width: number): HTMLElement {
  const { title, unit, points, summary, empty, noteTitle } = options;
  const hasTarget = points.some((p) => p.target);
  const section = h("section", { class: "chart" }, h("h2", {}, title));
  if (!points.some((p) => p.value !== null)) {
    section.append(h("p", { class: "quiet" }, empty));
    return section;
  }

  const readout = h("p", { class: "readout", "aria-live": "polite" }, summary);
  const { top, step } = scaleFor(Math.max(...points.map((p) => Math.max(p.value ?? 0, p.target ?? 0))));
  const plot = HEIGHT - TOP - BOTTOM;
  const slot = (width - LEFT) / points.length;
  const bar = Math.min(24, Math.max(2, slot - 2));
  const y = (v: number) => TOP + plot * (1 - v / top);
  const x = (i: number) => LEFT + slot * i;

  const svg = s("svg", {
    viewBox: `0 0 ${width} ${HEIGHT}`, width, height: HEIGHT, tabindex: 0, role: "img",
    "aria-label": `${title}. ${summary}. Use the left and right arrow keys to read each column.`,
  });
  for (let v = 0; v <= top + step / 2; v += step) {
    svg.append(
      s("line", { x1: LEFT, x2: width, y1: y(v), y2: y(v), class: v === 0 ? "baseline" : "grid" }),
      s("text", { x: LEFT - 6, y: y(v) + 4, "text-anchor": "end" }, num(v)),
    );
  }

  const columns = points.map((p, i) => {
    const g = s("g", { class: "column" });
    if (p.value) {
      const left = x(i) + (slot - bar) / 2;
      const r = Math.min(4, bar / 2, y(0) - y(p.value));
      g.append(s("path", {
        class: p.type ? p.type.toLowerCase() : "mixed",
        d: `M${left} ${y(0)}V${y(p.value) + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${y(0)}Z`,
      }));
    }
    svg.append(g);
    return g;
  });
  points.forEach((p, i) => {
    if (p.target) svg.append(s("line", { x1: x(i), x2: x(i) + slot, y1: y(p.target), y2: y(p.target), class: "target" }));
  });

  // Label as many columns as fit, counting back from the newest.
  const every = Math.ceil(52 / slot);
  points.forEach((p, i) => {
    if ((points.length - 1 - i) % every || x(i) + slot / 2 < LEFT + 14) return;
    const last = i === points.length - 1 && slot < 44;
    svg.append(s("text", {
      x: last ? width : x(i) + slot / 2, y: HEIGHT - 5, "text-anchor": last ? "end" : "middle",
    }, p.label));
  });

  let selected = -1;
  const select = (i: number) => {
    selected = i;
    svg.classList.toggle("selecting", i >= 0);
    columns.forEach((c, n) => c.classList.toggle("selected", n === i));
    const p = points[i];
    if (!p) return void readout.replaceChildren(summary);
    const parts = [p.value === null ? "nothing logged" : withUnit(p.value, unit)];
    if (p.target) parts.push(`target ${num(p.target)}`);
    if (p.note) parts.push(p.note);
    readout.replaceChildren(h("strong", {}, p.name), ` ${parts.join(", ")}`);
  };
  const pick = (e: PointerEvent) => {
    const box = svg.getBoundingClientRect();
    const i = Math.floor((((e.clientX - box.left) / box.width) * width - LEFT) / slot);
    select(Math.max(0, Math.min(points.length - 1, i)));
  };
  svg.addEventListener("pointermove", (e) => pick(e as PointerEvent));
  svg.addEventListener("pointerdown", (e) => pick(e as PointerEvent));
  svg.addEventListener("pointerleave", (e) => (e as PointerEvent).pointerType === "mouse" && select(-1));
  svg.addEventListener("blur", () => select(-1));
  svg.addEventListener("keydown", (event) => {
    const { key } = event as KeyboardEvent;
    if (key === "Escape") return select(-1);
    if (key !== "ArrowLeft" && key !== "ArrowRight") return;
    event.preventDefault();
    const from = selected < 0 ? (key === "ArrowLeft" ? points.length : -1) : selected;
    select(Math.max(0, Math.min(points.length - 1, from + (key === "ArrowLeft" ? -1 : 1))));
  });

  const cell = (v: number | null | undefined) => h("td", {}, v === null || v === undefined ? "–" : num(v));
  section.append(readout, svg, h("details", {},
    h("summary", {}, "Show as a table"),
    h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, unit || title),
        hasTarget && h("th", {}, "Target"), noteTitle && h("th", {}, noteTitle))),
      h("tbody", {}, ...points.map((p) => h("tr", {}, h("th", { scope: "row" }, p.name), cell(p.value),
        hasTarget && cell(p.target), noteTitle && h("td", {}, p.note ?? "–")))))));
  return section;
}
