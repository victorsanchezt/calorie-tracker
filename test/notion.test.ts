import { afterEach, describe, expect, it, vi } from "vitest";
import { clock, findSources, readTracker, SetupError } from "../src/notion.ts";

const TOKEN = "made-up-token";
const title = (t: string) => ({ title: [{ plain_text: t }] });
const words = (t: string) => ({ rich_text: [{ plain_text: t }] });
const source = (id: string, name: string) => ({ id, ...title(name) });
const page = (results: unknown[], next: string | null = null) =>
  Response.json({ results, has_more: next !== null, next_cursor: next });
const all = [source("m", "Meals"), source("d", "Days"), source("g", "Gym sessions"), source("t", "Targets"), source("b", "Body")];
const ids = { Meals: "m", Days: "d", "Gym sessions": "g", Targets: "t", Body: "b" };

function mockFetch(answer: (path: string, body: any) => Response) {
  const mock = vi.fn(async (url: string, init: RequestInit) =>
    answer(url.replace("https://api.notion.com/v1", ""), JSON.parse(init.body as string)));
  vi.stubGlobal("fetch", mock);
  return mock;
}
afterEach(() => vi.unstubAllGlobals());

describe("findSources", () => {
  it("finds the databases by name, across pages", async () => {
    mockFetch((_, body) => (body.start_cursor ? page(all.slice(2)) : page(all.slice(0, 2), "next")));
    expect(await findSources(TOKEN)).toEqual(ids);
  });
  it("names the database it can't find", async () => {
    mockFetch(() => page(all.filter((s) => s.id !== "t")));
    await expect(findSources(TOKEN)).rejects.toThrow('"Targets"');
  });
  it("refuses to guess between two with the same name", async () => {
    mockFetch(() => page([...all, source("m2", "Meals")]));
    await expect(findSources(TOKEN)).rejects.toThrow("more than one");
  });
  it("explains a rejected token without repeating it", async () => {
    mockFetch(() => new Response("{}", { status: 401 }));
    const error = await findSources(TOKEN).catch((e) => e);
    expect(error).toBeInstanceOf(SetupError);
    expect(error.message).not.toContain(TOKEN);
  });
});

describe("readTracker", () => {
  const empty = () => page([]);
  it("reads a food, including one with empty columns", async () => {
    mockFetch((path) => path !== "/data_sources/m/query" ? empty() : page([
      { properties: {
        Food: title("Rice"), Date: { date: { start: "2026-01-05" } }, Time: words("8:10"), Meal: { select: { name: "Dinner" } },
        Amount: words("a bowl"), "Amount was": { select: { name: "Guessed" } }, "Original words": words("some rice"),
        kcal: { number: 300 }, "kcal low": { number: 200 }, "kcal high": { number: 400 },
        Protein: { number: 6 }, Carbs: { number: 65 }, Fat: { number: 1 },
      } },
      { properties: { Food: title("Tea"), Date: { date: { start: "2026-01-05" } }, Meal: { select: null }, kcal: { number: null } } },
    ]));
    const { foods } = await readTracker(TOKEN, ids, "2026-01-05", "2026-01-05");
    expect(foods[0]).toEqual({
      date: "2026-01-05", time: "08:10", food: "Rice", meal: "Dinner", amount: "a bowl", guessed: true,
      kcal: 300, low: 200, high: 400, protein: 6, carbs: 65, fat: 1,
    });
    expect(foods[1]).toMatchObject({ food: "Tea", time: null, meal: null, kcal: null, low: null, guessed: false });
  });
  it("skips targets that are not filled in", async () => {
    mockFetch((path) => path !== "/data_sources/t/query" ? empty() : page([
      { properties: { From: { date: { start: "2026-01-01" } }, "Day type": { select: { name: "Rest" } }, kcal: { number: 2000 } } },
      { properties: { From: { date: null }, "Day type": { select: { name: "Rest" } }, kcal: { number: 2000 } } },
    ]));
    expect((await readTracker(TOKEN, ids, "2026-01-05", "2026-01-05")).targets).toHaveLength(1);
  });
  it("skips the settings when only the log is asked for", async () => {
    const mock = mockFetch(empty);
    await readTracker(TOKEN, ids, "2026-01-05", "2026-01-05", false);
    expect(mock.mock.calls.map(([url]) => url.split("/").at(-2))).toEqual(["m", "d", "g"]);
  });
  it("waits and tries once more when Notion is busy", async () => {
    let first = true;
    const mock = mockFetch(() => {
      if (!first) return empty();
      first = false;
      return new Response("", { status: 429, headers: { "Retry-After": "0.01" } });
    });
    await readTracker(TOKEN, ids, "2026-01-05", "2026-01-05");
    expect(mock).toHaveBeenCalledTimes(6);
  });
});

it("keeps only real times of day", () => {
  expect(["8:10", "23:59", "24:00", "around noon", ""].map(clock)).toEqual(["08:10", "23:59", null, null, null]);
});
