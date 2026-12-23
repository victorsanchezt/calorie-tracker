const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
export const num = (v: number): string => whole.format(v);
export const grams = (v: number): string => `${num(v)} g`;

const asDate = (date: string) => new Date(date + "T00:00:00Z");
const fmt = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
  return (date: string) => f.format(asDate(date));
};
export const weekday = fmt({ weekday: "long" });
export const longDate = fmt({ day: "numeric", month: "long", year: "numeric" });
export const monthName = fmt({ month: "long", year: "numeric" });
export const shortWeekday = fmt({ weekday: "short" });
export const shortMonth = fmt({ month: "short" });
export const shortDate = fmt({ day: "numeric", month: "short" });
export const dayAndDate = fmt({ weekday: "short", day: "numeric", month: "short" });

/** Today's date where the phone is. */
export function localToday(): string {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

const timeOfDay = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** A UTC time in the phone's current time zone. */
export const localTime = (utc: string): string => timeOfDay.format(new Date(utc));

export function duration(minutes: number): string {
  const m = Math.round(minutes);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim();
}
