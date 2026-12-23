import type { Body, DayType, Target, Tracker } from "./model.ts";

const API = "https://api.notion.com/v1";
// From 2026-12-01 on, queries return only titles unless every column is named,
// and naming a column that does not exist is an error. This version returns them all.
const VERSION = "2026-03-11";

/** An error whose message is safe and useful to show on the page. */
export class SetupError extends Error {}

type Json = Record<string, any>;
type Names = "Meals" | "Days" | "Gym sessions" | "Targets" | "Body";
const NAMES: Names[] = ["Meals", "Days", "Gym sessions", "Targets", "Body"];

const text = (p?: Json): string =>
  ((p?.title ?? p?.rich_text ?? []) as Json[]).map((t) => t.plain_text ?? "").join("");
const number = (p?: Json): number | null => (typeof p?.number === "number" ? p.number : null);
const select = (p?: Json): string | null => p?.select?.name ?? null;
const date = (p?: Json): string => (p?.date?.start ?? "").slice(0, 10);
/** Accepts 8:10 or 08:10 and drops anything that is not a time of day. */
export const clock = (value: string): string | null =>
  /^([01]?\d|2[0-3]):[0-5]\d$/.test(value.trim()) ? value.trim().padStart(5, "0") : null;
const instant = (value: string): string | null => (Number.isNaN(Date.parse(value)) ? null : value);
const dayType = (p?: Json): DayType | null => {
  const v = select(p);
  return v === "Training" || v === "Rest" ? v : null;
};

async function post(token: string, path: string, body: Json, retries = 2): Promise<Json> {
  const res = await fetch(API + path, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": VERSION,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (res.ok) return res.json();
  await res.body?.cancel();
  if (retries && [429, 503, 529].includes(res.status)) {
    const wait = Math.min(Number(res.headers.get("Retry-After")) || 1, 5);
    await new Promise((r) => setTimeout(r, wait * 1000));
    return post(token, path, body, retries - 1);
  }
  if (res.status === 401) throw new SetupError("Notion did not accept the token. Check NOTION_TOKEN in Cloudflare.");
  if (res.status === 403) throw new SetupError("The Notion connection needs permission to read content.");
  throw new Error(`Notion answered ${res.status}`);
}

async function all(token: string, path: string, body: Json): Promise<Json[]> {
  const out: Json[] = [];
  let cursor: string | undefined;
  do {
    const page = await post(token, path, { ...body, page_size: 100, ...(cursor && { start_cursor: cursor }) });
    out.push(...page.results);
    cursor = page.has_more ? page.next_cursor : undefined;
  } while (cursor);
  return out;
}

/** Finds the databases by name among those shared with the connection. */
export async function findSources(token: string): Promise<Record<Names, string>> {
  const found = await all(token, "/search", { filter: { property: "object", value: "data_source" } });
  const ids = {} as Record<Names, string>;
  for (const name of NAMES) {
    const hits = found.filter((s) => !s.in_trash && text({ title: s.title }).trim() === name);
    if (hits.length === 0)
      throw new SetupError(`Can't find the "${name}" database. Give the Notion connection access to the page that holds it.`);
    if (hits.length > 1)
      throw new SetupError(`Found more than one database called "${name}". Limit the Notion connection to one page.`);
    ids[name] = hits[0]!.id;
  }
  return ids;
}

export async function readTracker(
  token: string,
  ids: Record<Names, string>,
  from: string,
  to: string,
  /** Older parts of a long period don't need the targets and body details again. */
  settings = true,
): Promise<Tracker> {
  const between = {
    filter: {
      and: [
        { property: "Date", date: { on_or_after: from } },
        { property: "Date", date: { on_or_before: to } },
      ],
    },
  };
  const rows = async (name: Names, body: Json) =>
    (await all(token, `/data_sources/${ids[name]}/query`, body)).map((r) => r.properties as Json);
  const [foods, days, sessions, targets, body] = await Promise.all([
    rows("Meals", { ...between, sorts: [{ timestamp: "created_time", direction: "ascending" }] }),
    rows("Days", between),
    rows("Gym sessions", between),
    settings ? rows("Targets", {}) : [],
    settings ? rows("Body", {}) : [],
  ]);
  return {
    foods: foods.map((p) => ({
      date: date(p.Date),
      time: clock(text(p.Time)),
      food: text(p.Food),
      meal: select(p.Meal),
      amount: text(p.Amount),
      guessed: select(p["Amount was"]) === "Guessed",
      kcal: number(p.kcal),
      low: number(p["kcal low"]),
      high: number(p["kcal high"]),
      protein: number(p.Protein),
      carbs: number(p.Carbs),
      fat: number(p.Fat),
    })),
    days: days.map((p) => ({ date: date(p.Date), type: dayType(p["Day type"]), steps: number(p.Steps) })),
    sessions: sessions.map((p) => ({
      date: date(p.Date),
      name: text(p.Session),
      start: instant(text(p["Start (UTC)"])),
      end: instant(text(p["End (UTC)"])),
      minutes: number(p.Minutes),
      sets: number(p["Working sets"]),
      details: text(p.Details),
    })),
    targets: targets.flatMap((p): Target[] => {
      const type = dayType(p["Day type"]);
      const kcal = number(p.kcal);
      if (!type || !kcal || !date(p.From)) return [];
      return [{ from: date(p.From), type, kcal, protein: number(p.Protein), carbs: number(p.Carbs), fat: number(p.Fat) }];
    }),
    body: body.flatMap((p): Body[] => {
      const sex = select(p.Sex);
      if (!date(p.From)) return [];
      return [{
        from: date(p.From), kg: number(p.Weight), cm: number(p.Height), birthYear: number(p["Birth year"]),
        sex: sex === "Female" || sex === "Male" ? sex : null,
      }];
    }),
  };
}
