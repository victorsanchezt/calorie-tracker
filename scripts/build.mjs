// Bundles the browser code for the Worker.
// With --demo it writes one self-contained page with made-up data instead.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const demo = process.argv.includes("--demo");
const result = await build({
  entryPoints: ["client/app.ts"],
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2022",
  write: false,
  define: { __DEMO__: String(demo) },
});
const js = result.outputFiles[0].text;
await mkdir("dist", { recursive: true });

if (!demo) {
  await writeFile("dist/app.js.txt", js);
} else {
  const font = await readFile(
    "node_modules/@fontsource-variable/libre-franklin/files/libre-franklin-latin-wght-normal.woff2",
    "base64",
  );
  const palettes = await readFile("client/palettes.css", "utf8");
  const css = palettes + (await readFile("client/app.css", "utf8")).replace(
    "/font.woff2",
    `data:font/woff2;base64,${font}`,
  );
  const html = (await readFile("client/index.html", "utf8"))
    .replace('<link rel="stylesheet" href="/app.css">', () => `<style>${css}</style>`)
    .replace('<script src="/app.js" defer></script>', "")
    .replace("</body>", () => `<script>${js.replaceAll("</script", "<\\/script")}</script></body>`);
  await writeFile("dist/demo.html", html);
  console.log("Wrote dist/demo.html");
}
