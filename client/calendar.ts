import { type Tracker, dayFor, shiftDate } from "../src/model.ts";
import { h, heading } from "./dom.ts";
import { longDate, monthName } from "./format.ts";

const MEALS = ["Breakfast", "Lunch", "Dinner"];

export interface CalendarActions {
  go(month: string): void;
  open(date: string): void;
}

const dot = (kind: string) => h("i", { class: `dot ${kind}` });

export function calendarView(data: Tracker, month: string, today: string, actions: CalendarActions): HTMLElement {
  const first = `${month}-01`;
  const last = shiftDate(`${shiftDate(`${month}-28`, 4).slice(0, 7)}-01`, -1);
  const blanks = (new Date(first + "T00:00:00Z").getUTCDay() + 6) % 7; // Weeks start on Monday.
  const cells: HTMLElement[] = Array.from({ length: blanks }, () => h("span"));

  for (let date = first; date <= last; date = shiftDate(date, 1)) {
    const day = dayFor(data, date);
    const logged = MEALS.filter((meal) => day.foods.some((f) => f.meal === meal));
    const gym = day.sessions.length > 0;
    const says = [logged.length ? `${logged.join(", ").toLowerCase()} logged` : "no meals logged", gym && "gym session"];
    cells.push(h("button", {
      type: "button", disabled: date > today, "aria-current": date === today ? "date" : undefined,
      "aria-label": date > today ? longDate(date) : `${longDate(date)}: ${says.filter(Boolean).join(", ")}`,
      onclick: () => actions.open(date),
    }, String(Number(date.slice(8))),
      date <= today && h("span", { class: "dots" }, ...MEALS.map((meal) => dot(logged.includes(meal) ? "on" : ""))),
      gym && dot("gym")));
  }

  return h("article", { class: "label" },
    h("header", {}, h("div", { class: "row" },
      heading(monthName(first).split(" ")[0]!),
      h("div", { class: "steps" },
        h("button", { type: "button", "aria-label": "Previous month", onclick: () => actions.go(shiftDate(first, -1).slice(0, 7)) }, "‹"),
        h("button", { type: "button", "aria-label": "Next month", disabled: last >= today, onclick: () => actions.go(shiftDate(last, 1).slice(0, 7)) }, "›"))),
      h("p", {}, `${month.slice(0, 4)}. Tap a day to open it.`)),
    h("section", { class: "month" }, ...["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => h("span", {}, d)), ...cells),
    h("ul", { class: "key" },
      h("li", {}, h("span", { class: "dots" }, dot("on"), dot("on"), dot("on")), "Breakfast, lunch, dinner logged"),
      h("li", {}, dot(""), "Not logged"),
      h("li", {}, dot("gym"), "Gym session")));
}
