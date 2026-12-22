import type { Tracker } from "../src/model.ts";
import { demoData } from "./demo.ts";
import { localToday } from "./format.ts";

const FRESH_MS = 60_000;
const cache = new Map<string, { at: number; data: Tracker }>();

export async function load(from: string, to: string, force = false): Promise<Tracker> {
  if (__DEMO__) return demoData(localToday(), from, to);
  const key = `${from}/${to}`;
  const hit = cache.get(key);
  if (hit && !force && Date.now() - hit.at < FRESH_MS) return hit.data;

  let res: Response;
  try {
    res = await fetch(`/api/data?from=${from}&to=${to}`, { redirect: "manual" });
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
  cache.set(key, { at: Date.now(), data: body });
  return body;
}
