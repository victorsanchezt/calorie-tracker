import { type Day, type Tracker, average, bodyFor, dayFor, daysBetween, maintenanceFor, shiftDate, targetFor } from "../src/model.ts";
import { type ChartOptions, type Point, columnChart } from "./chart.ts";
import { h } from "./dom.ts";
import { dayAndDate, duration, grams, num, shortDate } from "./format.ts";

export const RANGES = [
  { days: 7, name: "7 days" },
  { days: 30, name: "30 days" },
  { days: 84, name: "12 weeks" },
] as const;

interface Row {
  day: Day;
  /** Null when no food was logged, which is not the same as eating nothing. */
  kcal: number | null;
  protein: number | null;
  kcalTarget: number | null;
  proteinTarget: number | null;
}

export function rowsFor(data: Tracker, from: string, to: string): Row[] {
  return Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => {
    const day = dayFor(data, shiftDate(from, i));
    const target = targetFor(data.targets, day.date, day.type ?? "Rest");
    const logged = day.foods.length > 0;
    return {
      day,
      kcal: logged ? day.totals.kcal : null,
      protein: logged ? day.totals.protein : null,
      kcalTarget: target?.kcal ?? null,
      proteinTarget: target?.protein ?? null,
    };
  });
}

type Measure = { value(r: Row): number | null; target?(r: Row): number | null; note?(r: Row): string | undefined };

/** One point per day, or per week of daily averages when `size` is 7. */
export function pointsFor(rows: Row[], size: number, m: Measure, combine = average): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < rows.length; i += size) {
    const part = rows.slice(i, i + size);
    const first = part[0]!;
    if (size === 1) {
      out.push({
        label: shortDate(first.day.date), name: dayAndDate(first.day.date), type: first.day.type ?? "Rest",
        value: m.value(first), target: m.target?.(first), note: m.note?.(first),
      });
      continue;
    }
    // Compare like with like: only days that have a value count towards the target.
    const counted = part.filter((r) => m.value(r) !== null);
    out.push({
      label: shortDate(first.day.date), name: `Week from ${shortDate(first.day.date)}`, type: null,
      value: combine(part.map(m.value)), target: m.target ? average(counted.map(m.target)) : undefined,
    });
  }
  return out;
}

const sum = (values: (number | null)[]): number => values.reduce<number>((a, b) => a + (b ?? 0), 0);

export function trendsView(data: Tracker, from: string, to: string, days: number, width: number, setRange: (days: number) => void): HTMLElement {
  const rows = rowsFor(data, from, to);
  const size = days > 31 ? 7 : 1;
  const logged = rows.filter((r) => r.kcal !== null);
  const kcal = average(logged.map((r) => r.kcal));
  const kcalTarget = average(logged.map((r) => r.kcalTarget));
  const protein = average(logged.map((r) => r.protein));
  const proteinTarget = average(logged.map((r) => r.proteinTarget));
  // Without steps the estimate is too low, so those days are left out.
  const kept = logged.filter((r) => r.day.steps !== null)
    .map((r) => maintenanceFor(bodyFor(data.body, r.day.date), r.day)?.total ?? null).filter((v) => v !== null);
  const maintenance = average(kept);
  const steps = average(rows.map((r) => r.day.steps));
  const sessions = rows.flatMap((r) => r.day.sessions);
  const minutes = average(sessions.map((s) => s.minutes));

  const against = (value: number | null, target: number | null, unit: (v: number) => string) =>
    value === null ? "" : `Average ${unit(value)} a day${target === null ? "" : `, target ${unit(target)}`}`;
  const kcalUnit = (v: number) => `${num(v)} kcal`;

  const charts: ChartOptions[] = [
    {
      title: "Calories", unit: "kcal", summary: against(kcal, kcalTarget, kcalUnit) + (maintenance === null ? ""
        : `. Maintenance about ${kcalUnit(Math.round(maintenance / 10) * 10)}${kept.length < logged.length ? ` on the ${kept.length} of those days with steps` : ""}`), empty: "No food logged in this period.",
      noteTitle: size === 1 ? "Likely range" : undefined,
      points: pointsFor(rows, size, {
        value: (r) => r.kcal, target: (r) => r.kcalTarget,
        note: ({ day: { totals: t } }) => (t.high > t.low ? `${num(t.low)} to ${num(t.high)}` : undefined),
      }),
    },
    {
      title: "Protein", unit: "g", summary: against(protein, proteinTarget, grams), empty: "No food logged in this period.",
      points: pointsFor(rows, size, { value: (r) => r.protein, target: (r) => r.proteinTarget }),
    },
    {
      title: "Gym time", unit: "min", empty: "No gym sessions in this period.",
      summary: `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}${minutes === null ? "" : `, ${duration(minutes)} on average`}`,
      points: pointsFor(rows, size, {
        value: (r) => (r.day.sessions.length ? sum(r.day.sessions.map((s) => s.minutes)) : null),
      }, (values) => (sessions.length ? sum(values) : null)),
    },
    {
      title: "Steps", unit: "steps", empty: "No steps logged in this period.",
      summary: steps === null ? "" : `Average ${num(steps)} a day`,
      points: pointsFor(rows, size, { value: (r) => r.day.steps }),
    },
  ];

  return h("article", { class: "label trends" },
    h("header", {},
      h("h1", {}, "Trends"),
      h("div", { class: "switch", role: "group", "aria-label": "Period" }, ...RANGES.map((r) =>
        h("button", { type: "button", "aria-pressed": String(r.days === days), onclick: () => setRange(r.days) }, r.name))),
      h("p", {}, `Up to yesterday. Food logged on ${logged.length} of ${rows.length} days; averages skip the rest.`)),
    h("ul", { class: "legend" },
      ...(size === 1
        ? [h("li", { class: "training" }, "Training day"), h("li", { class: "rest" }, "Rest day")]
        : [h("li", { class: "mixed" }, "Daily average per week, total per week for gym")]),
      h("li", { class: "target" }, "Target")),
    h("div", { class: "charts" }, ...charts.map((c) => columnChart(c, width))));
}
