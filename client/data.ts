import { shiftDate, type Tracker } from "../src/model.ts";
import { demoData } from "./demo.ts";
import { localToday } from "./format.ts";

const FRESH_MS = 60_000;
/** Older weeks rarely change, so they are kept for longer while the page is open. */
const OLD_FRESH_MS = 60 * 60_000;
const cache = new Map<string, { at: number; data: Tracker }>();

export async function load(from: string, to: string, force = false, { old = false } = {}): Promise<Tracker> {
  if (__DEMO__) return demoData(localToday(), from, to);
  const query = `from=${from}&to=${to}${old ? "&log=only" : ""}`;
  const hit = cache.get(query);
  if (hit && !force && Date.now() - hit.at < (old ? OLD_FRESH_MS : FRESH_MS)) return hit.data;

  let res: Response;
  try {
    res = await fetch(`/api/data?${query}`, { redirect: "manual" });
  } catch {
    throw new Error("No connection. Check your signal and try again.");
  }
  if (res.type === "opaqueredirect") {
    // The login has expired, so Cloudflare is sending us to it. Only a full page load can go there.
    location.reload();
    return new Promise(() => {});
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error(body?.error ?? "Something went wrong loading your data. Try again.");
  cache.set(query, { at: Date.now(), data: body });
  return body;
}

/** Four weeks a request, because the Worker's free plan limits how much one request can read. */
const PART_DAYS = 28;
/** Notion answers about three queries a second, so more at once would only wait. */
const AT_ONCE = 2;

export function partsOf(from: string, today: string): [from: string, to: string][] {
  const parts: [string, string][] = [];
  // Whole parts counted back from today, so a longer period reuses what a shorter one loaded.
  for (let to = today; to >= from; to = shiftDate(to, -PART_DAYS)) parts.push([shiftDate(to, 1 - PART_DAYS), to]);
  return parts;
}

/** Loads a long period in parts. `progress` returns false once nobody is waiting for it. */
export async function loadHistory(from: string, today: string, progress: (done: number, of: number) => boolean): Promise<Tracker> {
  const parts = partsOf(from, today);
  const loaded: Tracker[] = [];
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < parts.length && progress(done, parts.length)) {
      const i = next++;
      loaded[i] = await load(...parts[i]!, false, { old: i > 0 });
      done++;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  const all = loaded.filter(Boolean);
  return {
    foods: all.flatMap((p) => p.foods), days: all.flatMap((p) => p.days), sessions: all.flatMap((p) => p.sessions),
    targets: loaded[0]?.targets ?? [], body: loaded[0]?.body ?? [],
  };
}
