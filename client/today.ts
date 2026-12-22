import { type Day, type DayType, type Food, type Target, type Tracker, addUp, dayFor, bodyFor, isTypeOpen, maintenanceFor, targetFor } from "../src/model.ts";
import { h, heading, styled } from "./dom.ts";
import { duration, grams, localTime, longDate, num, weekday } from "./format.ts";

/** Usual times, used only to order meals that have no time in Notion. */
const USUAL: Record<string, string> = { Breakfast: "08:00", Lunch: "13:00", Snack: "16:00", Dinner: "20:00" };
const percent = (value: number, of: number) => `${Math.round((value / of) * 100)}%`;

/**
 * A meter whose full width is the target, or the total once it passes the target.
 * The solid part is certain; the hatched part runs from the low to the high estimate.
 */
function meter(low: number, high: number, target: number, label: string): HTMLElement {
  const full = Math.max(high, target);
  const bar = h("div", { class: "meter", role: "img", "aria-label": label },
    styled(h("i", { class: "solid" }), "width", `${(low / full) * 100}%`),
    high > low && styled(h("i", { class: "unsure" }), "width", `${((high - low) / full) * 100}%`));
  if (high > target) bar.append(styled(h("i", { class: "mark" }), "left", `${(target / full) * 100}%`));
  return bar;
}

function calories(day: Day, target: Target | null): HTMLElement {
  const { totals: t } = day;
  const gap = target ? target.kcal - t.kcal : 0;
  const ranged = t.high > t.low;
  return h("section", { class: "calories" },
    h("div", { class: "row total" }, h("h2", {}, "Calories"), h("strong", {}, num(t.kcal))),
    target && meter(t.low, t.high, target.kcal, `${num(t.kcal)} of ${num(target.kcal)} kcal`),
    h("div", { class: "row" },
      target
        ? h("span", {}, h("b", {}, `${num(Math.abs(gap))} ${gap < 0 ? "over" : "left"}`), ` of ${num(target.kcal)} kcal`)
        : h("span", {}, "No target set for this date. Add one to Targets in Notion."),
      target && h("b", {}, percent(t.kcal, target.kcal))),
    ranged && h("p", { class: "quiet" }, `Likely between ${num(t.low)} and ${num(t.high)}, as some portions were guessed.`),
    t.missing > 0 && h("p", { class: "quiet" },
      `${t.missing} ${t.missing === 1 ? "food has" : "foods have"} no calories in Notion, so this total is too low.`));
}

/** Published formulas are usually within about 10% for one person. */
const MARGIN = 0.1;
const tens = (v: number) => num(Math.round(v / 10) * 10);

function maintenance(data: Tracker, day: Day, today: string): HTMLElement {
  const m = maintenanceFor(bodyFor(data.body, day.date), day);
  const title = h("h2", {}, "Maintenance");
  if (!m)
    return h("section", { class: "maintenance" }, title,
      h("p", { class: "quiet" }, "Fill in weight, height, birth year and sex in Body in Notion to see this."));
  const over = day.totals.kcal - m.total;
  const settled = day.date < today && m.walking !== null;
  return h("section", { class: "maintenance" },
    h("div", { class: "row" }, title, h("strong", {}, `${settled ? "about" : "at least"} ${tens(m.total)}`)),
    settled && day.foods.length > 0 && h("p", {}, `You ate about ${tens(Math.abs(over))} kcal ${over < 0 ? "less" : "more"} than this.`),
    h("p", { class: "quiet" }, settled
      ? `Likely between ${tens(m.total * (1 - MARGIN))} and ${tens(m.total * (1 + MARGIN))}. An estimate, separate from your target.`
      : m.walking === null ? "Steps aren't logged, so walking is missing here." : "Goes up as today's steps and gym time come in."),
    h("details", {}, h("summary", {}, "What it's made of"),
      h("ul", {},
        h("li", { class: "row" }, h("span", {}, "Resting and everyday living"), h("span", {}, tens(m.base))),
        h("li", { class: "row" }, h("span", {}, "Walking"), h("span", {}, m.walking === null ? "–" : tens(m.walking))),
        h("li", { class: "row" }, h("span", {}, "Gym"), h("span", {}, tens(m.gym))))));
}

function macro(name: string, value: number, target: number | null | undefined): HTMLElement {
  return h("div", { class: "macro" },
    h("div", { class: "row" },
      h("span", {}, h("b", {}, name), ` ${grams(value)}`, target ? h("span", { class: "quiet" }, ` of ${grams(target)}`) : null),
      target ? h("b", {}, percent(value, target)) : null),
    target ? meter(value, value, target, `${name}: ${grams(value)} of ${grams(target)}`) : null);
}

/** The heading shows the meal's first known time; a food eaten at another time shows its own. */
function foodRow(f: Food, mealTime: string | null): HTMLElement {
  const range = f.low !== null && f.high !== null && f.high > f.low ? `${num(f.low)} to ${num(f.high)}` : null;
  return h("li", { class: "row" },
    h("span", {}, f.time && f.time !== mealTime && `${f.time} `, f.food, h("span", { class: "quiet" }, f.amount && ` ${f.amount}`, f.guessed && " (guessed)")),
    h("span", { class: "figure" }, f.kcal === null ? "–" : num(f.kcal), range && h("small", {}, range)));
}

function meals(foods: Food[]): HTMLElement[] {
  const groups = Map.groupBy(foods, (f) => f.meal ?? "Other");
  const sorted = [...groups].map(([name, list]) => ({ name, foods: list, time: list.find((f) => f.time)?.time ?? null }))
    .sort((a, b) => (a.time ?? USUAL[a.name] ?? "99").localeCompare(b.time ?? USUAL[b.name] ?? "99"));
  return sorted.map(({ time, ...g }) => {
    return h("section", { class: "meal" },
      h("h3", { class: "row" }, h("span", {}, g.name, time && h("span", { class: "time" }, ` ${time}`)), h("span", {}, num(addUp(g.foods).kcal))),
      h("ul", {}, ...g.foods.map((f) => foodRow(f, time))));
  });
}

function activity(day: Day): HTMLElement {
  return h("section", { class: "activity" },
    ...day.sessions.map((s) => {
      const facts = [s.minutes !== null && duration(s.minutes), s.sets !== null && `${s.sets} sets`].filter(Boolean).join(", ");
      const time = s.start && (s.end ? `${localTime(s.start)} to ${localTime(s.end)}` : localTime(s.start));
      const line = [h("span", {}, h("b", {}, s.name || "Gym session"), time && h("span", { class: "quiet" }, ` ${time}`)), h("span", {}, facts)];
      return s.details
        ? h("details", {}, h("summary", { class: "row" }, ...line),
            h("ul", { class: "sets" }, ...s.details.split("\n").filter(Boolean).map((l) => h("li", {}, l))))
        : h("div", { class: "row" }, ...line);
    }),
    !day.sessions.length && h("div", { class: "row" }, h("b", {}, "Gym"), h("span", { class: "quiet" }, "No session logged")),
    h("div", { class: "row" }, h("b", {}, "Steps"),
      day.steps === null ? h("span", { class: "quiet" }, "Not logged") : h("span", {}, num(day.steps))));
}

export interface TodayActions {
  go(days: number): void;
  setPlan(type: DayType): void;
}

export function todayView(data: Tracker, date: string, today: string, plan: DayType, actions: TodayActions): HTMLElement {
  const day = dayFor(data, date);
  const open = isTypeOpen(day, today);
  const type = open ? plan : day.type!;
  const target = targetFor(data.targets, date, type);
  const t = day.totals;

  const choice = (value: DayType) =>
    h("button", { type: "button", "aria-pressed": String(type === value), onclick: () => actions.setPlan(value) }, value);

  return h("article", { class: "label" },
    h("header", {},
      h("div", { class: "row" },
        heading(date === today ? "Today" : weekday(date)),
        h("div", { class: "steps" },
          h("button", { type: "button", "aria-label": "Previous day", onclick: () => actions.go(-1) }, "‹"),
          h("button", { type: "button", "aria-label": "Next day", disabled: date >= today, onclick: () => actions.go(1) }, "›"))),
      h("p", {}, date === today ? `${weekday(date)} ${longDate(date)}` : longDate(date)),
      !open
        ? h("p", {}, h("b", {}, `${day.type} day`))
        : h("div", { class: "row plan" },
            h("span", {}, date === today ? "No session logged yet. Compare with" : "No day type logged. Compare with"),
            h("div", { class: "switch", role: "group", "aria-label": "Target to compare with" }, choice("Rest"), choice("Training")))),
    calories(day, target),
    h("section", { class: "macros" },
      h("p", { class: "row quiet" }, target ? "Part of the daily target" : "Eaten"),
      macro("Protein", t.protein, target?.protein),
      macro("Carbs", t.carbs, target?.carbs),
      macro("Fat", t.fat, target?.fat)),
    maintenance(data, day, today),
    h("section", { class: "foods" },
      ...(day.foods.length ? meals(day.foods)
        : [h("p", {}, date === today
            ? "Nothing logged yet. Tell Claude what you ate and it will show up here."
            : "No food was logged on this day.")])),
    activity(day),
    h("footer", { class: "quiet" }, "Food values are estimates."));
}
