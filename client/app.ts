import { type DayType, shiftDate, type Tracker } from "../src/model.ts";
import { load } from "./data.ts";
import { h } from "./dom.ts";
import { localToday } from "./format.ts";
import { todayView } from "./today.ts";
import { trendsView } from "./trends.ts";

const view = document.querySelector<HTMLElement>("#view")!;
const tabs = document.querySelector<HTMLElement>("#tabs")!;

let today = localToday();
let date = today;
let range = 30;
let shown: { draw: () => HTMLElement } | undefined;
let request = 0;

// The chosen target for a day with no day type yet. Kept on this phone only.
const planKey = (d: string) => `plan:${d}`;
const plans = new Map<string, DayType>();
function planFor(d: string): DayType {
  const kept = plans.get(d);
  if (kept) return kept;
  try {
    if (localStorage.getItem(planKey(d)) === "Training") return "Training";
  } catch { /* Storage is blocked, so the choice lasts until the page closes. */ }
  return "Rest";
}
function setPlan(d: string, type: DayType): void {
  plans.set(d, type);
  try { localStorage.setItem(planKey(d), type); } catch { /* As above. */ }
}

const onTrends = () => location.hash === "#trends";

function chartWidth(): number {
  // Two columns of charts on a wide screen, one on a phone. Matches app.css.
  const wide = matchMedia("(min-width: 900px)").matches;
  const label = Math.min(view.clientWidth - 16, wide ? 960 : 480) - 26;
  return Math.max(240, Math.floor(wide ? (label - 40) / 2 : label));
}

function drawer(data: Tracker, from: string, to: string): () => HTMLElement {
  if (onTrends())
    return () => trendsView(data, from, to, range, chartWidth(), (days) => { range = days; void show(); });
  return () => todayView(data, date, today, planFor(date), {
    go(days) { date = shiftDate(date, days); void show(); },
    setPlan(type) { setPlan(date, type); paint(); },
  });
}

function paint(): void {
  if (!shown) return;
  // Redrawing replaces the buttons, so put keyboard focus back where it was.
  const buttons = () => [...view.querySelectorAll("button")];
  const at = buttons().indexOf(document.activeElement as HTMLButtonElement);
  view.replaceChildren(...(__DEMO__ ? [h("p", { class: "notice" }, "Demo with made-up data")] : []), shown.draw());
  if (at >= 0) buttons()[at]?.focus();
}

async function show(force = false): Promise<void> {
  const mine = ++request;
  const trends = onTrends();
  tabs.replaceChildren(
    h("a", { href: "#today", "aria-current": trends ? undefined : "page" }, "Today"),
    h("a", { href: "#trends", "aria-current": trends ? "page" : undefined }, "Trends"),
  );
  const to = trends ? shiftDate(today, -1) : date;
  const from = trends ? shiftDate(today, -range) : date;
  view.setAttribute("aria-busy", "true");
  if (!shown) view.replaceChildren(h("p", { class: "notice" }, "Loading from Notion"));
  try {
    const data = await load(from, to, force);
    if (mine !== request) return;
    shown = { draw: drawer(data, from, to) };
    paint();
  } catch (err) {
    if (mine !== request) return;
    shown = undefined;
    view.replaceChildren(h("article", { class: "label" },
      h("h1", {}, "Not loaded"),
      h("p", {}, err instanceof Error ? err.message : "Something went wrong."),
      h("p", {}, h("button", { type: "button", class: "retry", onclick: () => void show(true) }, "Try again"))));
  } finally {
    if (mine === request) view.removeAttribute("aria-busy");
  }
}

addEventListener("hashchange", () => { scrollTo(0, 0); void show(); });

// Phones tint the bar above the page with this colour.
const dark = matchMedia("(prefers-color-scheme: dark)");
const tintBrowser = () => document.querySelector("meta[name=theme-color]")
  ?.setAttribute("content", getComputedStyle(document.documentElement).backgroundColor);
dark.addEventListener("change", tintBrowser);
tintBrowser();

let width = innerWidth;
addEventListener("resize", () => {
  // Phones fire this while scrolling, when only the height changes.
  if (innerWidth !== width) { width = innerWidth; paint(); }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  // Coming back to the app: pick up new meals, and move on if midnight has passed.
  const now = localToday();
  if (now !== today) {
    if (date === today) date = now;
    today = now;
  }
  void show();
});

void show();
