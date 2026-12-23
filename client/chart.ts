import { h, s } from "./dom.ts";
import { num } from "./format.ts";

export interface Point {
  /** Axis label, such as "Mon" or "4 Dec". */
  label: string;
  /** Full name for the readout and table. */
  name: string;
  value: number | null;
  target: number | null;
  /** Today isn't over, so its bar is paler. */
  now: boolean;
  /** Marks a training day with a dot. */
  gym: boolean;
  /** Extra detail for the table, such as a range. */
  note?: string;
}

export interface ChartOptions {
  title: string;
  unit: string;
  points: Point[];
  /** What the line above the bars says until a bar is picked. */
  summary: (Node | string)[];
  /** What it says for one bar. */
  read(p: Point): string;
  height: number;
  /** Label a bar every so many, counting back from the newest. */
  every: number;
}

const TOP = 8;
const BOTTOM = 30;
const RIGHT = 38;

/** Clean steps for the axis: two or three lines below the highest value. */
export function stepFor(max: number): number {
  const rough = Math.max(max, 1) / 3.2;
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((v) => v >= rough)!;
}

/** Narrow rounded bars, each inside a grey one that reaches that day's target. */
export function barChart(options: ChartOptions, width: number): HTMLElement {
  const { title, points, summary, read, height, every } = options;
  const readout = h("p", { class: "readout", "aria-live": "polite" }, ...summary);
  const section = h("div", { class: "chart" }, readout);

  const max = Math.max(1, ...points.map((p) => Math.max(p.value ?? 0, p.target ?? 0)));
  const step = stepFor(max);
  const plot = width - RIGHT;
  const slot = plot / points.length;
  const bar = Math.max(4, Math.min(20, slot * 0.42));
  const y = (v: number) => TOP + (height - TOP - BOTTOM) * (1 - v / max);
  const floor = y(0);

  const svg = s("svg", {
    viewBox: `0 0 ${width} ${height}`, width, height, tabindex: 0, role: "img",
    "aria-label": `${title}. ${readout.textContent}. Use the left and right arrow keys to read each bar.`,
  });
  for (let v = 0; v <= max; v += step) {
    svg.append(
      s("line", { x1: 0, x2: plot, y1: y(v), y2: y(v), class: "rule" }),
      s("text", { x: width, y: y(v) + 4, "text-anchor": "end" }, num(v)),
    );
  }

  const column = (x: number, value: number, name: string) => {
    // A very low bar gets a flatter top, so it never dips below the floor.
    const rise = Math.min(bar / 2, floor - y(value));
    return s("path", { class: name, d: `M${x} ${floor}V${y(value) + rise}a${bar / 2} ${rise} 0 0 1 ${bar} 0V${floor}Z` });
  };
  const columns = points.map((p, i) => {
    const g = s("g", { class: "column" });
    const middle = slot * (i + 0.5);
    const x = middle - bar / 2;
    if (p.target) g.append(column(x, p.target, p.value === null ? "goal none" : "goal"));
    if (p.value) g.append(column(x, p.value, p.now ? "fill now" : "fill"));
    // Past the target, a gap in the bar shows where the target was.
    if (p.value && p.target && y(p.target) - y(p.value) > 3)
      g.append(s("line", { x1: x - 1, x2: x + bar + 1, y1: y(p.target), y2: y(p.target), class: "notch" }));
    if (p.gym) g.append(s("circle", { cx: middle, cy: floor + 8, r: points.length > 7 ? 2 : 3, class: "gym" }));
    const last = i === points.length - 1;
    if ((points.length - 1 - i) % every === 0 && (last || middle > 14)) {
      const edge = last && slot < 40;
      g.append(s("text", {
        x: edge ? plot : middle, y: height - 2, "text-anchor": edge ? "end" : "middle", class: p.now && "today",
      }, p.label));
    }
    svg.append(g);
    return g;
  });

  let selected = -1;
  const select = (i: number) => {
    if (i === selected) return;
    selected = i;
    svg.classList.toggle("selecting", i >= 0);
    columns.forEach((c, n) => c.classList.toggle("selected", n === i));
    const p = points[i];
    if (p) readout.replaceChildren(h("strong", {}, p.name), ` ${read(p)}`);
    else readout.replaceChildren(...summary);
  };
  const clamp = (i: number) => Math.max(0, Math.min(points.length - 1, i));
  const pick = (e: Event) => {
    const box = svg.getBoundingClientRect();
    select(clamp(Math.floor(((((e as PointerEvent).clientX - box.left) / box.width) * width) / slot)));
  };
  svg.addEventListener("pointermove", pick);
  svg.addEventListener("pointerdown", pick);
  svg.addEventListener("pointerleave", (e) => (e as PointerEvent).pointerType === "mouse" && select(-1));
  svg.addEventListener("blur", () => select(-1));
  svg.addEventListener("keydown", (event) => {
    const { key } = event as KeyboardEvent;
    if (key === "Escape") return select(-1);
    if (key !== "ArrowLeft" && key !== "ArrowRight") return;
    event.preventDefault();
    const from = selected < 0 ? (key === "ArrowLeft" ? points.length : -1) : selected;
    select(clamp(from + (key === "ArrowLeft" ? -1 : 1)));
  });

  section.append(svg);
  return section;
}

/** The same numbers as a chart, for reading exactly or with a screen reader. */
export function tableOf({ title, unit, points }: ChartOptions): HTMLElement {
  const cell = (v: number | null) => h("td", {}, v === null ? "–" : num(v));
  const target = points.some((p) => p.target !== null);
  const note = points.some((p) => p.note);
  return h("table", {},
    h("caption", {}, title),
    h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, unit),
      target && h("th", {}, "Target"), note && h("th", {}, "Likely range"))),
    h("tbody", {}, ...points.map((p) => h("tr", {}, h("th", { scope: "row" }, p.name), cell(p.value),
      target && cell(p.target), note && h("td", {}, p.note ?? "–")))));
}
