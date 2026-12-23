import { type DayType, shiftDate, type Tracker } from "../src/model.ts";
import { calendarView } from "./calendar.ts";
import { load, loadHistory } from "./data.ts";
import { h } from "./dom.ts";
import { localToday } from "./format.ts";
import { todayView } from "./today.ts";
import { MACROS, type Macro, type Range, type Units, rangeStart, trendsView } from "./trends.ts";

const view = document.querySelector<HTMLElement>("#view")!;
const tabs = document.querySelector<HTMLElement>("#tabs")!;

let today = localToday();
let date = today;
let month = today.slice(0, 7);
let range: Range = "7d";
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

// How Trends was last set up, also kept on this phone.
function kept<T extends string>(key: string, allowed: readonly T[]): T {
  try {
    const value = localStorage.getItem(key) as T;
    if (allowed.includes(value)) return value;
  } catch { /* As above. */ }
  return allowed[0]!;
}
let macro: Macro = kept("macro", MACROS);
let units: Units = kept("units", ["amount", "percent"]);
function keep(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* As above. */ }
  paint();
}

type Tab = "today" | "calendar" | "trends";
const TABS: [Tab, string][] = [["today", "Today"], ["calendar", "Calendar"], ["trends", "Trends"]];
const tab = (): Tab => TABS.find(([id]) => location.hash === `#${id}`)?.[0] ?? "today";

function period(on: Tab): [from: string, to: string] {
  if (on === "trends") return [rangeStart(range, today), today];
  if (on === "calendar") return [`${month}-01`, shiftDate(`${shiftDate(`${month}-28`, 4).slice(0, 7)}-01`, -1)];
  return [date, date];
}

/** Opens a day on the Today tab, from anywhere. */
function open(day: string): void {
  date = day;
  if (tab() === "today") void show();
  else location.hash = "#today";
}

function chartWidth(): number {
  // Two columns of charts on a wide screen, one on a phone. Matches app.css.
  const wide = matchMedia("(min-width: 900px)").matches;
  const label = Math.min(view.clientWidth - 16, wide ? 960 : 480) - 26;
  return Math.max(240, Math.floor(wide ? (label - 40) / 2 : label));
}

function drawer(on: Tab, data: Tracker, from: string, to: string): () => HTMLElement {
  if (on === "calendar")
    return () => calendarView(data, month, today, { open, go(next) { month = next; void show(); } });
  if (on === "trends")
    return () => trendsView(data, from, to, { range, macro, units, plan: planFor(to) }, chartWidth(), {
      setRange(next) { range = next; void show(); },
      setMacro(next) { macro = next; keep("macro", next); },
      setUnits(next) { units = next; keep("units", next); },
    });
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

function progress(done: number, of: number): void {
  view.replaceChildren(h("p", { class: "notice", role: "status" }, `Loading older days, ${Math.round((done / of) * 100)}%`));
}

async function show(force = false): Promise<void> {
  const mine = ++request;
  const on = tab();
  tabs.replaceChildren(...TABS.map(([id, name]) => h("a", {
    href: `#${id}`, "aria-current": id === on ? "page" : undefined,
    // The Today tab always means today, even after looking at another day.
    onclick: id === "today" ? (e) => { e.preventDefault(); open(today); } : undefined,
  }, name)));
  const [from, to] = period(on);
  view.setAttribute("aria-busy", "true");
  if (!shown) view.replaceChildren(h("p", { class: "notice" }, "Loading from Notion"));
  try {
    const data = on === "trends"
      ? await loadHistory(from, to, (done, of) => {
        if (mine !== request) return false;
        // Months can take a while the first time, so say how far it is.
        if (of > 1) progress(done, of);
        return true;
      })
      : await load(from, to, force);
    if (mine !== request) return;
    shown = { draw: drawer(on, data, from, to) };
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
