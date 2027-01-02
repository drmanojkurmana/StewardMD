/* tools/pathways-share.mjs must not change a pathway page: copies a spread of kb/pathways pages (the largest, then
   every Nth), shares their common blocks, and compares each original and shared page in headless Chromium at phone
   width: the DOM after every script ran, a full-page screenshot pixel for pixel, the __pwLayout result the app's
   viewer uses, and no page errors. node test/run-pathways-share-ui.mjs (N=<pages>, default 60) */
import { spawn, execSync } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdtempSync, mkdirSync, readdirSync, statSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { share } from "../tools/pathways-share.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), SRC = join(HERE, "..", "kb", "pathways");
const require = createRequire(import.meta.url);
let pw; try { pw = require("playwright"); } catch { pw = require(join(execSync("npm root -g").toString().trim(), "playwright")); }

const N = +process.env.N || 60;
const all = readdirSync(SRC).filter((f) => f.endsWith(".html")).sort();
const big = [...all].sort((a, b) => statSync(join(SRC, b)).size - statSync(join(SRC, a)).size).slice(0, 10);
const step = Math.max(1, Math.floor(all.length / (N - big.length)));
const pick = [...new Set([...big, ...all.filter((_, i) => i % step === 0)])].slice(0, N);

const root = mkdtempSync(join(tmpdir(), "pwshare-"));
for (const d of ["a", "b"]) {
  mkdirSync(join(root, d));
  for (const f of [...pick, "pathway-theme.css", "pathway-fit.js"]) copyFileSync(join(SRC, f), join(root, d, f));
}
const r = share(join(root, "b"));
const PORT = 8997, BASE = "http://localhost:" + PORT + "/";
const serve = spawn("node", [join(HERE, "serve.mjs"), root, String(PORT)], { stdio: "ignore" });
for (let i = 0; i < 40; i++) { try { await fetch(BASE + "a/pathway-fit.js"); break; } catch { await sleep(200); } }

let fails = 0;
const ok = (c, m) => { if (!c) { console.log("FAIL " + m); fails++; } };
ok(r.shared > 0 && r.after < r.before / 2, "the shared copy is under half the size (" + r.before + " -> " + r.after + ")");
const browser = await pw.chromium.launch({ args: ["--no-sandbox"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const look = async (url) => {
    const errs = []; const on = (e) => errs.push(String(e.message || e)); page.on("pageerror", on);
    await page.goto(url, { waitUntil: "load" });
    await sleep(300);
    const st = await page.evaluate(() => {
      // the only intended difference: <style>/<script> bodies became <link>/<script src>
      const c = document.documentElement.cloneNode(true);
      c.querySelectorAll("style, script, link[rel=stylesheet]").forEach((e) => e.remove());
      return { dom: c.outerHTML, layout: typeof window.__pwLayout === "function" ? String(window.__pwLayout({ w: 900, h: 700, zoom: false })) + "|" + String(window.__pwLayout({ w: 390, h: 844, zoom: false })) : "none",
        styles: document.styleSheets.length };
    });
    const png = await page.screenshot({ fullPage: true });
    page.off("pageerror", on);
    return { ...st, png, errs };
  };
  for (const f of pick) {
    const a = await look(BASE + "a/" + encodeURIComponent(f)), b = await look(BASE + "b/" + encodeURIComponent(f));
    ok(b.errs.length === 0 && a.errs.length === b.errs.length, f + ": page errors " + JSON.stringify(b.errs.slice(0, 2)));
    ok(a.dom === b.dom, f + ": DOM after scripts differs");
    ok(a.layout === b.layout, f + ": __pwLayout " + a.layout + " vs " + b.layout);
    ok(a.styles === b.styles, f + ": stylesheet count " + a.styles + " vs " + b.styles);
    ok(a.png.equals(b.png), f + ": screenshot differs");
  }
} finally {
  await browser.close(); serve.kill(); rmSync(root, { recursive: true, force: true });
}
console.log(fails ? "\n" + fails + " FAILED (" + pick.length + " pages)" : "\nALL PASS (" + pick.length + " pages identical)");
process.exit(fails ? 1 : 0);
