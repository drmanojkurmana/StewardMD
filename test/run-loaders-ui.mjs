/* test/run-loaders-ui.mjs - every loader kind in a real headless Chrome (CDP), on test/loaders-harness.html.
 *
 * Owner 2026-12-16: one heart loader everywhere did not suit every screen, and on 3D Anatomy it sat over the body and
 * hid the real progress bar. This checks, for each of the 11 kinds, inline (inside its module root, found by the real
 * skeletons.js) and as the full-screen cover, in light and dark, on 320 / 390 / 430 px phones and an iPad:
 *   - the right kind appears for the module, and only the study loader shows a fact inline
 *   - the picture sits inside the screen, nothing scrolls sideways, and the fact never overlaps the picture
 *   - with reduced motion every loader holds still
 *   - a progress bar, or a note laid over a canvas or picture, keeps its own look and gets no loader
 * Pictures and short frame runs go to test-artifacts/loaders/ (CI uploads them) for the eye check.
 *
 * Linux: CHROME=/usr/bin/google-chrome node test/run-loaders-ui.mjs
 */
import { spawn } from "node:child_process";
import { rmSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = (process.env.BASE || "http://localhost:8996/").replace(/\/?$/, "/");
const PORT = 9396;
const OUT = join(HERE, "..", "test-artifacts", "loaders");
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/loaders-ui-chrome";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FRAMES = Number(process.env.LOADER_FRAMES || 16);

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8996"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
try { rmSync(userDir, { recursive: true, force: true }); } catch {}
rmSync(OUT, { recursive: true, force: true }); mkdirSync(join(OUT, "frames"), { recursive: true });

const chrome = spawn(CHROME, [
  ...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean),
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "--no-sandbox", "--hide-scrollbars"
], { stdio: "ignore" });

let msgId = 1;
const pending = new Map();
let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (expr) => {
  const r = await call("Runtime.evaluate", { expression: `(() => { try { return (${expr}); } catch (e) { return { __err: String(e) }; } })()`, returnByValue: true, awaitPromise: true });
  return r?.result?.result?.value;
};
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
async function shot(file, clip) {
  const r = await call("Page.captureScreenshot", clip ? { format: "png", clip: { ...clip, scale: 1 } } : { format: "png" });
  if (r?.result?.data) writeFileSync(join(OUT, file), Buffer.from(r.result.data, "base64"));
}
async function size(w, h, mobile) { await call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: !!mobile }); }
async function reduce(on) { await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: on ? "reduce" : "no-preference" }] }); }

const KINDS = ["heart", "breath", "capno", "ctg", "scan", "image", "eye", "scope", "think", "study", "pulse"];
const SIZES = [["320", 320, 568, true], ["390", 390, 844, true], ["430", 430, 932, true], ["ipad", 820, 1180, false]];

/* Layout facts for the loader on screen now. */
const LAYOUT = `(() => {
  const ld = document.querySelector(".smd-ld"); if (!ld) return null;
  const vis = ld.querySelector(".smd-ld-vis").getBoundingClientRect(), fact = ld.querySelector(".smd-ld-fact");
  const f = fact ? fact.getBoundingClientRect() : null;
  const overlap = f ? !(f.top >= vis.bottom - 0.5 || f.bottom <= vis.top + 0.5 || f.left >= vis.right || f.right <= vis.left) : false;
  return { kind: ld.getAttribute("data-kind"), fact: !!fact, overlap,
    inside: vis.left >= 0 && vis.right <= innerWidth && vis.top >= 0 && vis.bottom <= innerHeight && (!f || (f.left >= 0 && f.right <= innerWidth)),
    sideScroll: document.documentElement.scrollWidth > innerWidth + 1, visW: Math.round(vis.width), visH: Math.round(vis.height),
    vis: { x: vis.left, y: vis.top, w: vis.width, h: vis.height },
    why: "vis " + [vis.left, vis.top, vis.right, vis.bottom].map(Math.round) + " fact " + (f ? [f.left, f.top, f.right, f.bottom].map(Math.round) : "-") +
      " view " + innerWidth + "x" + innerHeight + " scrollW " + document.documentElement.scrollWidth };
})()`;

try {
  let ver, t = 0;
  while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  ({ result: { sessionId } } = await call("Target.attachToTarget", { targetId, flatten: true }));
  await call("Runtime.enable"); await call("Page.enable");
  await size(390, 844, true);
  await call("Page.navigate", { url: BASE + "test/loaders-harness.html" });
  for (let i = 0; i < 40 && !(await ev(`!!(window.HARNESS && window.SMD_LOADER && window.SMD_SKEL_SEAM)`)); i++) await sleep(150);
  ok(await ev(`!!(window.SMD_LOADER && SMD_LOADER.kinds && SMD_LOADER.kinds.length === 11)`), "smd-loader.js offers the 11 kinds");

  // 1. Every kind, inline and as the cover, light and dark, on every size.
  for (const [label, w, h, mobile] of SIZES) {
    await size(w, h, mobile);
    for (const dark of [false, true]) {
      await ev(`HARNESS.theme(${dark})`);
      for (const kind of KINDS) {
        for (const mode of ["inline", "cover"]) {
          await ev(`HARNESS.clear()`);
          await ev(mode === "inline" ? `HARNESS.inline("${kind}")` : `HARNESS.cover("${kind}")`);
          await sleep(mode === "inline" ? 260 : 300);
          const L = await ev(LAYOUT);
          const tag = `${kind} ${mode} ${label}px ${dark ? "dark" : "light"}`;
          if (!L) { ok(false, tag + ": a loader appears"); continue; }
          ok(L.kind === kind, `${tag}: shows the ${kind} loader (got ${L.kind})`);
          const wantFact = mode === "cover" ? kind !== "pulse" : kind === "study";
          ok(L.fact === wantFact, `${tag}: fact ${wantFact ? "shown" : "left out"}`);
          ok(L.inside && !L.sideScroll, `${tag}: picture inside the screen, no sideways scroll (${L.visW}x${L.visH})` + (L.inside && !L.sideScroll ? "" : ": " + L.why));
          ok(!L.overlap, `${tag}: fact never overlaps the picture`);
          if (label === "390" || (kind === "heart" && mode === "cover")) await shot(`${kind}-${mode}-${label}-${dark ? "dark" : "light"}.png`);
          else if (kind === "study" || kind === "scan") await shot(`${kind}-${mode}-${label}-${dark ? "dark" : "light"}.png`);
        }
      }
    }
  }

  // 2. Short frame runs of each picture, for the preview video (390 px, cover, light and dark).
  await size(390, 844, true);
  for (const dark of [false, true]) {
    await ev(`HARNESS.theme(${dark})`);
    for (const kind of KINDS) {
      await ev(`HARNESS.clear()`); await ev(`HARNESS.inline("${kind}")`); await sleep(300);
      const L = await ev(LAYOUT); if (!L) continue;
      const pad = 22, clip = { x: Math.max(0, L.vis.x - pad), y: Math.max(0, L.vis.y - pad), width: L.vis.w + pad * 2, height: L.vis.h + pad * 2 };
      for (let f = 0; f < FRAMES; f++) { await shot(`frames/${dark ? "dark" : "light"}-${kind}-${String(f).padStart(2, "0")}.png`, clip); await sleep(110); }
    }
  }
  await ev(`HARNESS.theme(false)`);

  // 3. Reduced motion: every animated part of every loader is paused.
  await reduce(true);
  for (const kind of KINDS) {
    await ev(`HARNESS.clear()`); await ev(`HARNESS.inline("${kind}")`); await sleep(260);
    const still = await ev(`(() => { const a = [...document.querySelectorAll(".smd-ld *")].filter(e => getComputedStyle(e).animationName !== "none");
      return { n: a.length, moving: a.filter(e => getComputedStyle(e).animationPlayState !== "paused").map(e => e.className.baseVal || e.className).slice(0, 3) }; })()`);
    ok(still && still.moving.length === 0, `${kind}: holds still with reduced motion (${still && still.n} parts, moving: ${JSON.stringify(still && still.moving)})`);
    if (kind === "scan" || kind === "eye" || kind === "scope") await shot(`${kind}-reduced-motion-390-light.png`);
  }
  await reduce(false);

  // 4. 3D Anatomy: a progress bar over the body, and the "Loading CT" note over the picture, keep their own look.
  await ev(`HARNESS.clear()`); await ev(`HARNESS.overMedia()`); await sleep(500);
  ok(await ev(`!document.querySelector(".smd-ld")`), "3D Anatomy: no loader laid over the body or the CT picture");
  ok(await ev(`!document.querySelector(".smd-skel-host,.smd-ld-src")`), "3D Anatomy: the progress pill and the CT note stay visible as drawn");
  await shot("3d-anatomy-progress-kept-390-light.png");

  // 5. Unknown modules and old callers: html() with no kind is the quiet spinner with nothing to read.
  ok(await ev(`/data-kind="pulse"/.test(SMD_LOADER.html()) && !/smd-ld-fact/.test(SMD_LOADER.html())`), "html() with no kind is the spinner, no fact");
  ok(await ev(`SMD_LOADER.kindFor("THOREX") === "breath" && SMD_LOADER.kindFor("ward") === "pulse"`), "module names map to their loader");
} catch (e) {
  console.error(e); fails++;
} finally {
  try { chrome.kill("SIGKILL"); } catch {}
  try { serveProc && serveProc.kill(); } catch {}
}
console.log(fails ? `\n${fails} check(s) failed` : "\nAll loader checks passed");
process.exit(fails ? 1 : 0);
