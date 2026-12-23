import {
  type Day, type DayType, type Tracker, average, bodyFor, dayFor, daysBetween, isTypeOpen, maintenanceFor, shiftDate, targetFor,
} from "../src/model.ts";
import { type ChartOptions, type Point, barChart, tableOf } from "./chart.ts";
import { h } from "./dom.ts";
import { dayAndDate, duration, monthName, num, shortDate, shortMonth, shortWeekday } from "./format.ts";

export const RANGES = ["7d", "4w", "6m", "1y"] as const;
export type Range = (typeof RANGES)[number];
const RANGE_NAMES: Record<Range, string> = { "7d": "7 days", "4w": "4 weeks", "6m": "6 months", "1y": "1 year" };
/** One bar per day, week or calendar month. */
const BARS: Record<Range, "day" | "week" | "month"> = { "7d": "day", "4w": "day", "6m": "week", "1y": "month" };
const LABEL_EVERY: Record<Range, number> = { "7d": 1, "4w": 7, "6m": 5, "1y": 2 };

export function rangeStart(range: Range, today: string): string {
  if (range === "7d") return shiftDate(today, -6);
  if (range === "4w") return shiftDate(today, -27);
  if (range === "6m") return shiftDate(today, 1 - 26 * 7);
  // Twelve calendar months, this one included.
  const [year, month] = today.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 12, 1)).toISOString().slice(0, 10);
}

export const MACROS = ["Protein", "Carbs", "Fat"] as const;
export type Macro = (typeof MACROS)[number];
export type Units = "amount" | "percent";

export interface Choices {
  range: Range;
  macro: Macro;
  units: Units;
  /** The target picked for today, while no gym session is logged. */
  plan: DayType;
}

export interface Row {
  day: Day;
  now: boolean;
  /** Null when no food was logged, which is not the same as eating nothing. */
  eaten: Record<"kcal" | "protein" | "carbs" | "fat", number> | null;
  target: Record<"kcal" | "protein" | "carbs" | "fat", number | null> | null;
}

export function rowsFor(data: Tracker, from: string, today: string, plan: DayType = "Rest"): Row[] {
  return Array.from({ length: daysBetween(from, today) + 1 }, (_, i) => {
    const day = dayFor(data, shiftDate(from, i));
    const now = day.date === today;
    const type = now && isTypeOpen(day, today) ? plan : (day.type ?? "Rest");
    return { day, now, eaten: day.foods.length ? day.totals : null, target: targetFor(data.targets, day.date, type) };
  });
}

interface Measure {
  value(r: Row): number | null;
  target?(r: Row): number | null;
  note?(r: Row): string | undefined;
  /** Adds the days of a bar up instead of averaging them. */
  total?: boolean;
}

/**
 * Average value and target over the days that count. Today is left out, because it
 * isn't over, and a target only counts on days that have a value.
 */
export function averages(rows: Row[], m: Measure): { value: number | null; target: number | null } {
  const counted = rows.filter((r) => !r.now && m.value(r) !== null);
  return { value: average(counted.map(m.value)), target: m.target ? average(counted.map(m.target)) : null };
}

export function pointsFor(rows: Row[], range: Range, m: Measure): Point[] {
  const bars = BARS[range];
  if (bars === "day") {
    return rows.map((r) => ({
      label: r.now ? "Today" : range === "7d" ? shortWeekday(r.day.date) : shortDate(r.day.date),
      name: r.now ? "Today" : dayAndDate(r.day.date),
      value: m.value(r), target: m.target?.(r) ?? null, note: m.note?.(r), now: r.now, gym: r.day.sessions.length > 0,
    }));
  }
  const groups = new Map<string, Row[]>();
  rows.forEach((r, i) => {
    const key = bars === "month" ? r.day.date.slice(0, 7) : String(Math.floor(i / 7));
    groups.set(key, [...(groups.get(key) ?? []), r]);
  });
  return [...groups.values()].map((group) => {
    const first = group[0]!.day.date;
    const point = {
      label: bars === "month" ? shortMonth(first) : shortDate(first),
      name: bars === "month" ? monthName(first) : `Week from ${shortDate(first)}`,
      now: false, gym: false,
    };
    if (m.total) {
      const values = group.map(m.value).filter((v) => v !== null);
      return { ...point, value: values.length ? values.reduce((a, b) => a + b, 0) : null, target: null };
    }
    const result = averages(group, m);
    // On the first day of a week or month there is only today to show.
    const today = group.find((r) => r.now);
    if (result.value === null && today && m.value(today) !== null)
      return { ...point, value: m.value(today), target: m.target?.(today) ?? null, now: true };
    return { ...point, ...result };
  });
}

export interface Actions {
  setRange(range: Range): void;
  setMacro(macro: Macro): void;
  setUnits(units: Units): void;
}

function choice<T extends string>(label: string, options: readonly (readonly [T, string, string?])[], on: T, pick: (value: T) => void): HTMLElement {
  return h("div", { class: "switch", role: "group", "aria-label": label }, ...options.map(([value, text, name]) =>
    h("button", { type: "button", "aria-label": name, "aria-pressed": String(value === on), onclick: () => pick(value) }, text)));
}

export function trendsView(data: Tracker, from: string, today: string, choices: Choices, width: number, actions: Actions): HTMLElement {
  const { range, macro, units, plan } = choices;
  const rows = rowsFor(data, from, today, plan);
  const daily = BARS[range] === "day";
  const every = LABEL_EVERY[range];
  const key = macro.toLowerCase() as "protein" | "carbs" | "fat";

  const intake = (title: string, field: "kcal" | "protein" | "carbs" | "fat", unit: string, height: number): ChartOptions => {
    const measure: Measure = {
      value: (r) => r.eaten?.[field] ?? null,
      target: (r) => r.target?.[field] ?? null,
      note: field === "kcal" ? ({ day: { totals: t } }) => (t.high > t.low ? `${num(t.low)} to ${num(t.high)}` : undefined) : undefined,
    };
    const { value, target } = averages(rows, measure);
    const share = (v: number, of: number) => `${num((v / of) * 100)}%`;
    const amount = (v: number) => `${num(v)} ${unit}`;
    return {
      title, unit, height, every, points: pointsFor(rows, range, measure),
      summary: value === null
        ? [rows.some((r) => r.eaten) ? "Only today is logged so far." : "No food logged in this period."]
        : units === "percent" && target
          ? [h("strong", {}, share(value, target)), ` of target, average ${amount(value)}`]
          : [h("strong", {}, amount(value)), ` a day on average${target ? `, target ${num(target)}` : ""}`],
      read: (p) => p.value === null ? "nothing logged"
        : !p.target ? amount(p.value)
          : units === "percent" ? `${share(p.value, p.target)}, ${num(p.value)} of ${amount(p.target)}`
            : `${amount(p.value)}, target ${num(p.target)}`,
    };
  };
  const calories = intake("Calories", "kcal", "kcal", 200);
  const chosen = intake(macro, key, "g", 138);

  const sessions = rows.flatMap((r) => r.day.sessions);
  const minutes = average(sessions.map((s) => s.minutes));
  const gym: ChartOptions = {
    title: "Gym time", unit: "min", height: 138, every,
    points: pointsFor(rows, range, {
      value: (r) => (r.day.sessions.length ? r.day.sessions.reduce((sum, s) => sum + (s.minutes ?? 0), 0) : null), total: true,
    }).map((p) => ({ ...p, gym: false })),
    summary: sessions.length
      ? [h("strong", {}, `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`), minutes === null ? "" : `, ${duration(minutes)} on average`]
      : ["No gym sessions in this period."],
    read: (p) => (p.value === null ? "no session" : duration(p.value) + (daily ? "" : " in total")),
  };
  const walked: Measure = { value: (r) => r.day.steps };
  const steps = averages(rows, walked).value;
  const walking: ChartOptions = {
    title: "Steps", unit: "steps", height: 138, every,
    points: pointsFor(rows, range, walked).map((p) => ({ ...p, gym: false })),
    summary: steps === null ? ["No steps logged in this period."] : [h("strong", {}, num(steps)), " a day on average"],
    read: (p) => (p.value === null ? "no steps logged" : `${num(p.value)} steps${daily ? "" : " a day"}`),
  };

  // Without steps the estimate is too low, so those days are left out.
  const kept = rows.filter((r) => !r.now && r.eaten && r.day.steps !== null)
    .map((r) => maintenanceFor(bodyFor(data.body, r.day.date), r.day)?.total ?? null).filter((v) => v !== null);
  const maintenance = average(kept);

  const drawn = (options: ChartOptions) => options.points.some((p) => p.value !== null)
    ? barChart(options, width) : h("p", { class: "readout" }, ...options.summary);
  const logged = rows.filter((r) => r.eaten).length;

  return h("article", { class: "label trends" },
    h("header", { class: "row" },
      h("h1", {}, "Trends"),
      choice("Period", RANGES.map((r) => [r, r, RANGE_NAMES[r]] as const), range, actions.setRange)),
    h("div", { class: "charts" },
      h("section", {},
        h("div", { class: "row" },
          h("h2", {}, "Calories"),
          choice("Show averages as", [["amount", "Amount"], ["percent", "% target", "Percent of target"]], units, actions.setUnits)),
        drawn(calories)),
      h("section", {},
        choice("Macro", MACROS.map((m) => [m, m] as const), macro, actions.setMacro),
        drawn(chosen)),
      h("p", { class: "key" },
        h("span", {}, "Grey is the target."),
        daily ? h("span", { class: "gym" }, "Gym day") : h("span", {}, `Each bar is a daily average for one ${BARS[range]}.`)),
      h("section", {}, h("h2", {}, "Gym time"), drawn(gym)),
      h("section", {}, h("h2", {}, "Steps"), drawn(walking))),
    h("footer", {},
      maintenance !== null && h("p", {}, `Maintenance is about ${num(Math.round(maintenance / 10) * 10)} kcal a day, estimated from ${kept.length} ${kept.length === 1 ? "day" : "days"} with food and steps.`),
      h("p", {}, `Food logged on ${logged} of ${rows.length} days. Averages skip the rest, and today until it's over.`),
      h("details", {}, h("summary", {}, "Show as tables"), ...[calories, chosen, gym, walking].map(tableOf))));
}
