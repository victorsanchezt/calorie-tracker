// Data shapes and day calculations, shared by the Worker and the page.

export type DayType = "Training" | "Rest";

export interface Food {
  date: string;
  /** Local time eaten as HH:MM, or null when not known. */
  time: string | null;
  food: string;
  meal: string | null;
  amount: string;
  guessed: boolean;
  kcal: number | null;
  low: number | null;
  high: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}

export interface DayRow {
  date: string;
  type: DayType | null;
  steps: number | null;
}

export interface Session {
  date: string;
  name: string;
  /** UTC times as Hevy gives them, or null when missing. */
  start: string | null;
  end: string | null;
  minutes: number | null;
  sets: number | null;
  details: string;
}

export interface Target {
  from: string;
  type: DayType;
  kcal: number;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}

export interface Tracker {
  foods: Food[];
  days: DayRow[];
  sessions: Session[];
  targets: Target[];
}

export interface Totals {
  kcal: number;
  low: number;
  high: number;
  protein: number;
  carbs: number;
  fat: number;
  count: number;
  /** Foods whose amount was guessed. */
  guessed: number;
  /** Foods with no kcal value, so the total is too low. */
  missing: number;
}

export interface Day {
  date: string;
  type: DayType | null;
  foods: Food[];
  totals: Totals;
  sessions: Session[];
  steps: number | null;
}

/**
 * Adds up foods. The low and high totals assume every guess is off in the same
 * direction, so the real figure should rarely fall outside them.
 */
export function addUp(foods: Food[]): Totals {
  const t: Totals = {
    kcal: 0, low: 0, high: 0, protein: 0, carbs: 0, fat: 0,
    count: foods.length, guessed: 0, missing: 0,
  };
  for (const f of foods) {
    if (f.guessed) t.guessed++;
    if (f.kcal === null) t.missing++;
    const kcal = f.kcal ?? 0;
    t.kcal += kcal;
    t.low += Math.min(f.low ?? kcal, kcal);
    t.high += Math.max(f.high ?? kcal, kcal);
    t.protein += f.protein ?? 0;
    t.carbs += f.carbs ?? 0;
    t.fat += f.fat ?? 0;
  }
  return t;
}

/** The target in force on a date: the latest row that had started by then. */
export function targetFor(targets: Target[], date: string, type: DayType): Target | null {
  let best: Target | null = null;
  for (const t of targets) {
    if (t.type === type && t.from <= date && (!best || t.from > best.from)) best = t;
  }
  return best;
}

export function dayFor(data: Tracker, date: string): Day {
  const row = data.days.find((d) => d.date === date);
  // Foods without a time keep the order they were logged in, after those with one.
  const foods = data.foods.filter((f) => f.date === date)
    .sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"));
  const sessions = data.sessions.filter((s) => s.date === date);
  return {
    date,
    // A day type set in Notion wins. Otherwise any gym session makes a training day.
    type: row?.type ?? (sessions.length ? "Training" : null),
    foods,
    totals: addUp(foods),
    sessions,
    steps: row?.steps ?? null,
  };
}

/**
 * Whether the day type can still change. Notion can say Rest for today before
 * a gym session has been logged, so that is a starting point, not an answer.
 */
export function isTypeOpen(day: Day, today: string): boolean {
  return day.type === null || (day.type === "Rest" && day.date === today);
}

export function average(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
}

const DAY_MS = 86_400_000;

export function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(date + "T00:00:00Z") + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

export function isDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value + "T00:00:00Z");
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}
