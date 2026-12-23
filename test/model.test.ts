import { describe, expect, it } from "vitest";
import { stepFor } from "../client/chart.ts";
import { partsOf } from "../client/data.ts";
import { averages, pointsFor, rangeStart, rowsFor } from "../client/trends.ts";
import { type Food, type Tracker, addUp, bodyFor, dayFor, isDate, isTypeOpen, maintenanceFor, shiftDate, targetFor } from "../src/model.ts";

const food = (over: Partial<Food> = {}): Food => ({
  date: "2026-01-05", time: null, food: "Toast", meal: "Snack", amount: "1 slice", guessed: false,
  kcal: 100, low: null, high: null, protein: 4, carbs: 18, fat: 1, ...over,
});
const tracker = (over: Partial<Tracker> = {}): Tracker => ({ foods: [], days: [], sessions: [], targets: [], body: [], ...over });
const session = { date: "2026-01-05", name: "Legs", start: null, end: null, minutes: 10, sets: 3, details: "" };

describe("addUp", () => {
  it("adds ranges, and uses the plain value where there is no range", () => {
    const t = addUp([food(), food({ guessed: true, kcal: 300, low: 200, high: 450 })]);
    expect(t).toMatchObject({ kcal: 400, low: 300, high: 550, guessed: 1, missing: 0 });
  });
  it("keeps the total inside the range when Notion has them the wrong way round", () => {
    expect(addUp([food({ low: 150, high: 90 })])).toMatchObject({ low: 100, high: 100 });
  });
  it("counts foods without calories instead of hiding them", () => {
    expect(addUp([food({ kcal: null })])).toMatchObject({ kcal: 0, missing: 1 });
  });
});

describe("targetFor", () => {
  const base = { protein: null, carbs: null, fat: null };
  const targets = [
    { from: "2026-02-01", type: "Rest" as const, kcal: 1900, ...base },
    { from: "2026-01-01", type: "Rest" as const, kcal: 2000, ...base },
    { from: "2026-01-01", type: "Training" as const, kcal: 2500, ...base },
  ];
  it("keeps the old target for days before a change", () => {
    expect(targetFor(targets, "2026-01-31", "Rest")?.kcal).toBe(2000);
    expect(targetFor(targets, "2026-02-01", "Rest")?.kcal).toBe(1900);
    expect(targetFor(targets, "2026-02-01", "Training")?.kcal).toBe(2500);
  });
  it("has no target before the first one starts", () => {
    expect(targetFor(targets, "2025-12-31", "Rest")).toBeNull();
  });
});

describe("dayFor", () => {
  it("makes any session a training day, however short", () => {
    expect(dayFor(tracker({ sessions: [session] }), "2026-01-05").type).toBe("Training");
  });
  it("lets a day type set by hand win", () => {
    const days = [{ date: "2026-01-05", type: "Rest" as const, steps: null }];
    expect(dayFor(tracker({ sessions: [session], days }), "2026-01-05").type).toBe("Rest");
  });
  it("leaves the type open when nothing says", () => {
    expect(dayFor(tracker(), "2026-01-05").type).toBeNull();
  });
  it("treats Rest as open today, but settled once the day is over", () => {
    const rest = dayFor(tracker({ days: [{ date: "2026-01-05", type: "Rest", steps: null }] }), "2026-01-05");
    expect(isTypeOpen(rest, "2026-01-05")).toBe(true);
    expect(isTypeOpen(rest, "2026-01-06")).toBe(false);
    expect(isTypeOpen(dayFor(tracker({ sessions: [session] }), "2026-01-05"), "2026-01-05")).toBe(false);
  });
  it("orders foods by time, with unknown times last", () => {
    const foods = [food({ food: "c" }), food({ food: "b", time: "13:00" }), food({ food: "a", time: "08:10" })];
    expect(dayFor(tracker({ foods }), "2026-01-05").foods.map((f) => f.food)).toEqual(["a", "b", "c"]);
  });
});

describe("maintenanceFor", () => {
  const body = { from: "2026-01-01", kg: 70, cm: 170, birthYear: 1996, sex: "Male" as const };
  const day = (steps: number | null, minutes: number | null) => dayFor(tracker({
    days: [{ date: "2026-01-05", type: null, steps }],
    sessions: minutes === null ? [] : [{ ...session, minutes }],
  }), "2026-01-05");
  it("adds resting, walking and gym", () => {
    // Resting: 700 + 1062.5 - 150 + 5 = 1617.5. Walking: 7.038 km. Gym: half an hour.
    const m = maintenanceFor(body, day(10_000, 30))!;
    expect(m.base).toBeCloseTo(1941);
    expect(m.walking).toBeCloseTo(246.33);
    expect(m.gym).toBeCloseTo(140);
    expect(m.total).toBeCloseTo(2327.33);
  });
  it("tells missing steps from no steps", () => {
    expect(maintenanceFor(body, day(null, null))?.walking).toBeNull();
    expect(maintenanceFor(body, day(0, null))?.walking).toBe(0);
  });
  it("gives nothing rather than a guess when a detail is missing", () => {
    expect(maintenanceFor({ ...body, sex: null }, day(0, 0))).toBeNull();
    expect(maintenanceFor(null, day(0, 0))).toBeNull();
  });
  it("uses the weight in force on the day, or the first one before that", () => {
    const rows = [{ ...body, from: "2026-02-01", kg: 72 }, body];
    expect(bodyFor(rows, "2026-02-03")?.kg).toBe(72);
    expect(bodyFor(rows, "2026-01-31")?.kg).toBe(70);
    expect(bodyFor(rows, "2025-12-01")?.kg).toBe(70);
  });
});

describe("trends", () => {
  const kcal = { value: (r: ReturnType<typeof rowsFor>[number]) => r.eaten?.kcal ?? null, target: (r: ReturnType<typeof rowsFor>[number]) => r.target?.kcal ?? null };
  const none = { protein: null, carbs: null, fat: null };
  const targets = [
    { from: "2025-01-01", type: "Rest" as const, kcal: 200, ...none },
    { from: "2025-01-01", type: "Training" as const, kcal: 400, ...none },
  ];
  it("treats a day with no food as a gap, not as zero", () => {
    const rows = rowsFor(tracker({ foods: [food()], targets }), "2026-01-05", "2026-01-11");
    expect(rows.map(kcal.value)).toEqual([100, null, null, null, null, null, null]);
    expect(averages(rows, kcal)).toEqual({ value: 100, target: 200 });
  });
  it("shows today but keeps it out of the average", () => {
    const foods = [food({ kcal: 300 }), food({ date: "2026-01-06", kcal: 50 })];
    const rows = rowsFor(tracker({ foods, targets }), "2026-01-05", "2026-01-06");
    expect(averages(rows, kcal).value).toBe(300);
    expect(pointsFor(rows, "7d", kcal).map((p) => [p.label, p.value, p.now])).toEqual([["Mon", 300, false], ["Today", 50, true]]);
  });
  it("uses the target picked for today until a session is logged", () => {
    const rows = rowsFor(tracker({ targets }), "2026-01-05", "2026-01-06", "Training");
    expect(rows.map(kcal.target)).toEqual([200, 400]);
  });
  it("covers each range with whole bars", () => {
    const today = "2026-03-10";
    const bars = (["7d", "4w", "6m", "1y"] as const).map((range) => pointsFor(rowsFor(tracker(), rangeStart(range, today), today), range, kcal).length);
    expect(bars).toEqual([7, 28, 26, 12]);
    expect(rangeStart("1y", today)).toBe("2025-04-01");
  });
  it("shows today alone when a month has just started", () => {
    const rows = rowsFor(tracker({ foods: [food({ date: "2026-03-01" })] }), rangeStart("1y", "2026-03-01"), "2026-03-01");
    expect(pointsFor(rows, "1y", kcal).at(-1)).toMatchObject({ label: "Mar", value: 100, now: true });
  });
  it("adds gym time up over a week instead of averaging it", () => {
    const sessions = [{ ...session, minutes: 30 }, { ...session, date: "2026-01-07", minutes: 40 }];
    const rows = rowsFor(tracker({ sessions }), "2026-01-05", "2026-01-11");
    expect(pointsFor(rows, "6m", { value: (r) => r.day.sessions[0]?.minutes ?? null, total: true })[0]?.value).toBe(70);
  });
  it("loads a long period in parts that meet without gaps or overlaps", () => {
    const parts = partsOf("2025-04-01", "2026-03-10");
    parts.slice(1).forEach(([, to], i) => expect(shiftDate(to, 1)).toBe(parts[i]![0]));
    expect(parts[0]![1]).toBe("2026-03-10");
    expect(parts.at(-1)![0] <= "2025-04-01").toBe(true);
  });
  it("gives the axis clean steps", () => {
    expect([2900, 160, 0].map(stepFor)).toEqual([1000, 50, 0.5]);
  });
});

describe("dates", () => {
  it("moves across months and years", () => {
    expect(shiftDate("2025-12-31", 1)).toBe("2026-01-01");
    expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("rejects dates that do not exist", () => {
    expect(isDate("2026-02-30")).toBe(false);
    expect(isDate("2026-02-28")).toBe(true);
    expect(isDate(null)).toBe(false);
  });
});
