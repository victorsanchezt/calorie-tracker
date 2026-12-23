import html from "../client/index.html";
import css from "../client/app.css";
import palettes from "../client/palettes.css";
import js from "../dist/app.js.txt";
import font from "../node_modules/@fontsource-variable/libre-franklin/files/libre-franklin-latin-wght-normal.woff2";
import { daysBetween, isDate } from "./model.ts";
import { findSources, readTracker, SetupError } from "./notion.ts";

interface Env {
  NOTION_TOKEN?: string;
}
/** Set by Cloudflare only after a visitor has passed the login. */
interface Context {
  access?: { aud: string };
}

const MAX_DAYS = 100;

const HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};

function reply(body: BodyInit, type: string, status = 200, cache = "private, no-cache"): Response {
  return new Response(body, { status, headers: { ...HEADERS, "Content-Type": type, "Cache-Control": cache } });
}
const json = (value: unknown, status = 200) =>
  reply(JSON.stringify(value), "application/json; charset=utf-8", status, "no-store");

// Database IDs rarely change, so they are looked up once per running Worker.
let sources: ReturnType<typeof findSources> | undefined;

async function data(url: URL, env: Env): Promise<Response> {
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!isDate(from) || !isDate(to) || from > to || daysBetween(from, to) >= MAX_DAYS)
    return json({ error: "Ask for a valid range of dates." }, 400);
  if (!env.NOTION_TOKEN)
    return json({ error: "The Notion token is missing. Add NOTION_TOKEN as a secret in Cloudflare." }, 503);
  try {
    sources ??= findSources(env.NOTION_TOKEN);
    return json(await readTracker(env.NOTION_TOKEN, await sources, from, to, url.searchParams.get("log") !== "only"));
  } catch (err) {
    sources = undefined;
    if (err instanceof SetupError) return json({ error: err.message }, 503);
    console.error(err instanceof Error ? err.message : "Unknown error");
    return json({ error: "Notion did not answer properly. Try again in a minute." }, 502);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    // Nothing is served, not even the empty page, unless the login is on.
    if (!ctx.access)
      return reply("This site is private. Its Cloudflare Access login is not switched on.", "text/plain; charset=utf-8", 403, "no-store");
    if (request.method !== "GET") return reply("Not allowed", "text/plain", 405);
    const url = new URL(request.url);
    switch (url.pathname) {
      case "/": return reply(html, "text/html; charset=utf-8");
      case "/app.css": return reply(palettes + css, "text/css; charset=utf-8");
      case "/app.js": return reply(js, "text/javascript; charset=utf-8");
      case "/font.woff2": return reply(font, "font/woff2", 200, "private, max-age=31536000");
      case "/api/data": return data(url, env);
      default: return reply("Not found", "text/plain", 404);
    }
  },
};
