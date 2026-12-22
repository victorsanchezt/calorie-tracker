// Made-up data for the demo page and screenshots. None of it is real.
import { shiftDate, type Tracker } from "../src/model.ts";

const TIMES: Record<string, string> = { Breakfast: "08:10", Lunch: "13:00", Snack: "16:30", Dinner: "20:15" };
const MENU: [string, string, string, boolean, number, number, number, number][] = [
  // meal, food, amount, guessed, kcal, protein, carbs, fat
  ["Breakfast", "Greek yoghurt", "200 g", false, 190, 18, 8, 10],
  ["Breakfast", "Granola", "a handful", true, 240, 6, 34, 9],
  ["Lunch", "Chicken burrito", "1 large", true, 780, 42, 88, 27],
  ["Lunch", "Orange juice", "250 ml", false, 110, 2, 26, 0],
  ["Snack", "Peanut butter toast", "2 slices", false, 390, 15, 38, 19],
  ["Dinner", "Salmon", "180 g", false, 370, 37, 0, 24],
  ["Dinner", "Rice", "a bowl", true, 330, 6, 72, 1],
  ["Dinner", "Broccoli", "150 g", false, 50, 4, 7, 1],
];

export function demoData(today: string, from: string, to: string): Tracker {
  const data: Tracker = {
    foods: [], days: [], sessions: [],
    targets: [
      { from: "2020-01-01", type: "Training", kcal: 2600, protein: 150, carbs: 325, fat: 78 },
      { from: "2020-01-01", type: "Rest", kcal: 2200, protein: 140, carbs: 245, fat: 73 },
    ],
    body: [{ from: "2020-01-01", kg: 70, cm: 172, birthYear: 1990, sex: "Male" }],
  };
  for (let date = from; date <= to; date = shiftDate(date, 1)) {
    const n = Math.floor(Date.parse(date) / 86_400_000);
    const wobble = Math.sin(n * 2.3) * 0.13;
    const training = [1, 3, 5].includes(n % 7);
    const isToday = date === today;
    if (date > today) break;
    if (isToday || n % 11 !== 4) {
      const scale = isToday ? 1 : (training ? 1.05 : 0.88) + wobble;
      for (const [meal, food, amount, guessed, kcal, protein, carbs, fat] of MENU) {
        if (isToday && meal === "Dinner") continue;
        const k = Math.round((kcal * scale) / 10) * 10;
        data.foods.push({
          date, time: TIMES[meal]!, food, meal, amount, guessed, kcal: k,
          low: guessed ? Math.round((k * 0.75) / 10) * 10 : null,
          high: guessed ? Math.round((k * 1.3) / 10) * 10 : null,
          protein: Math.round(protein * scale), carbs: Math.round(carbs * scale), fat: Math.round(fat * scale),
        });
      }
    }
    if (isToday) continue;
    data.days.push({ date, type: training ? "Training" : "Rest", steps: Math.round(8200 + Math.sin(n * 1.7) * 3400) });
    if (training)
      data.sessions.push({
        date, name: ["Upper body", "Legs", "Push"][n % 3]!, 
        start: new Date(Date.parse(date + "T18:05:00")).toISOString(),
        end: new Date(Date.parse(date + "T18:05:00") + (58 + (n % 5) * 6) * 60_000).toISOString(),
        minutes: 58 + (n % 5) * 6, sets: 16 + (n % 4),
        details: "Bench Press (Barbell): W 40x8, 60x8, 60x8\nSeated Row: 50x10, 50x10\nPlank: 60s, 60s",
      });
  }
  return data;
}
