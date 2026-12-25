/* test/run-loaders-ui.mjs - every loader kind in a real headless Chrome (CDP), on test/loaders-harness.html.
 *
 * Owner 2026-12-16: one heart loader everywhere did not suit every screen, and on 3D Anatomy it sat over the body and
 * hid the real progress bar. This checks, for each of the 13 places and each of its looks (58 in all), inline (inside its module root, found by the real
 * skeletons.js) and as the full-screen cover, in light and dark, on 320 / 390 / 430 px phones and an iPad:
 *   - the right kind appears for the module, and only the study loader shows a fact inline
 *   - the picture sits inside the screen, nothing scrolls sideways, and the fact never overlaps the picture
 *   - each kind but the spinner shows its touch hint, clear of the picture, the line and the back button
 *   - with reduced motion every loader holds still
 *   - touch (2026-12-16 classic premium): heart tap, breath hold, eye follow, scan drag, study deal, scope, spinner check,
 *     never passed to the screen behind, and nothing under reduced motion (frames for loaders-touch.mp4)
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
const ok = (c, m) => { if (c && c.__err) { m += ": " + c.__err; c = false; }   // a page error is an object, so it used to pass
  console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
async function shot(file, clip) {
  const r = await call("Page.captureScreenshot", clip ? { format: "png", clip: { ...clip, scale: 1 } } : { format: "png" });
  if (r?.result?.data) writeFileSync(join(OUT, file), Buffer.from(r.result.data, "base64"));
}
async function size(w, h, mobile) { await call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: !!mobile }); }
async function reduce(on) { await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: on ? "reduce" : "no-preference" }] }); }

const KINDS = ["heart", "breath", "capno", "ctg", "scan", "image", "eye", "scope", "think", "study", "clinix", "surgery", "pulse"];
const SIZES = [["320", 320, 568, true], ["390", 390, 844, true], ["430", 430, 932, true], ["ipad", 820, 1180, false]];

/* Layout facts for the loader on screen now. */
const LAYOUT = `(() => {
  const ld = document.querySelector(".smd-ld"); if (!ld) return null;
  /* The picture is the whole touch stage, so the line and the hint must clear the stage, not just the drawing on it. */
  const vis = ld.querySelector(".smd-ld-st").getBoundingClientRect(), fact = ld.querySelector(".smd-ld-fact"), hint = ld.querySelector(".smd-ld-hint");
  const f = fact ? fact.getBoundingClientRect() : null, hb = hint ? hint.getBoundingClientRect() : null;
  const hit = (a, b) => !!(a && b) && !(a.top >= b.bottom - 0.5 || a.bottom <= b.top + 0.5 || a.left >= b.right || a.right <= b.left);
  const back = document.querySelector(".smd-ld-cover .smd-ld-back"), bb = back ? back.getBoundingClientRect() : null;
  return { kind: ld.getAttribute("data-kind"), look: ld.getAttribute("data-look"), fact: !!fact, overlap: hit(f, vis), hint: !!hint,
    hintClear: !hb || (!hit(hb, vis) && !hit(hb, f) && hb.left >= 0 && hb.right <= innerWidth && hb.bottom <= Math.max(innerHeight, ld.getBoundingClientRect().bottom)),
    backClear: !bb || (!hit(bb, vis) && !hit(bb, f)),
    serif: !f || /Georgia|serif/i.test(getComputedStyle(fact).fontFamily),
    inside: vis.left >= 0 && vis.right <= innerWidth && vis.top >= 0 && vis.bottom <= innerHeight && (!f || (f.left >= 0 && f.right <= innerWidth)),
    sideScroll: document.documentElement.scrollWidth > innerWidth + 1, visW: Math.round(vis.width), visH: Math.round(vis.height),
    vis: { x: vis.left, y: vis.top, w: vis.width, h: vis.height },
    why: "vis " + [vis.left, vis.top, vis.right, vis.bottom].map(Math.round) + " fact " + (f ? [f.left, f.top, f.right, f.bottom].map(Math.round) : "-") +
      " view " + innerWidth + "x" + innerHeight + " scrollW " + document.documentElement.scrollWidth };
})()`;

try {
  let ver, t = 0;
  // Up to 60 s: a busy CI runner can take over 12 s to start Chrome.
  while (t++ < 300) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  ({ result: { sessionId } } = await call("Target.attachToTarget", { targetId, flatten: true }));
  await call("Runtime.enable"); await call("Page.enable");
  await size(390, 844, true);
  await call("Page.navigate", { url: BASE + "test/loaders-harness.html" });
  for (let i = 0; i < 40 && !(await ev(`!!(window.HARNESS && window.SMD_LOADER && window.SMD_SKEL_SEAM)`)); i++) await sleep(150);
  ok(await ev(`!!(window.SMD_LOADER && SMD_LOADER.kinds && SMD_LOADER.kinds.length === 13)`), "smd-loader.js offers the 13 places");
  const SETS = await ev(`SMD_LOADER.slotLooks`), LOOKS = await ev(`SMD_LOADER.looks`);
  ok(LOOKS.length === 58 && new Set(LOOKS).size === 58, `58 different looks (got ${LOOKS.length})`);
  ok(LOOKS.every(l => KINDS.some(k => SETS[k].includes(l))), "every look is used in at least one place");
  /* The places each look is checked in: every look in every place that uses it, at 390 px; each place's first look elsewhere. */
  const looksFor = (kind, label) => label === "390" ? SETS[kind] : [SETS[kind][0]];

  // 1. Every kind, inline and as the cover, light and dark, on every size.
  for (const [label, w, h, mobile] of SIZES) {
    await size(w, h, mobile);
    for (const dark of [false, true]) {
      await ev(`HARNESS.theme(${dark})`);
      for (const kind of KINDS) for (const look of looksFor(kind, label)) {
        for (const mode of ["inline", "cover"]) {
          await ev(`HARNESS.clear()`); await ev(`HARNESS.force(${JSON.stringify(look)})`);
          await ev(mode === "inline" ? `HARNESS.inline("${kind}")` : `HARNESS.cover("${kind}")`);
          await sleep(mode === "inline" ? 260 : 300);
          const L = await ev(LAYOUT);
          const tag = `${kind}/${look} ${mode} ${label}px ${dark ? "dark" : "light"}`;
          if (!L) { ok(false, tag + ": a loader appears"); continue; }
          ok(L.kind === kind && L.look === look, `${tag}: shows the ${kind} place with ${look} (got ${L.kind}/${L.look})`);
          ok(L.fact, `${tag}: a fact or a funny line is shown`);
          ok(L.inside && !L.sideScroll, `${tag}: picture inside the screen, no sideways scroll (${L.visW}x${L.visH})` + (L.inside && !L.sideScroll ? "" : ": " + L.why));
          ok(!L.overlap, `${tag}: fact never overlaps the picture`);
          ok(L.hint, `${tag}: touch hint shown`);
          ok(await ev(`!document.querySelector(".smd-ld-dial,.smd-ld-pl")`), `${tag}: no turning ring and no spinner`);
          ok(L.hintClear, `${tag}: hint clear of the picture and the line, inside the screen` + (L.hintClear ? "" : ": " + L.why));
          ok(L.backClear, `${tag}: back button clear of the picture and the line`);
          ok(L.serif, `${tag}: the line is set in serif`);
          if (label === "390") await shot(`${kind}-${look}-${mode}-390-${dark ? "dark" : "light"}.png`);
          else if (look === SETS[kind][0] && (kind === "heart" || kind === "surgery" || kind === "study")) await shot(`${kind}-${look}-${mode}-${label}-${dark ? "dark" : "light"}.png`);
        }
      }
    }
  }

  // 2. Short frame runs of each picture, for the preview video (390 px, cover, light and dark).
  await size(390, 844, true);
  for (const dark of [false, true]) {
    await ev(`HARNESS.theme(${dark})`);
    for (const kind of KINDS) for (const look of SETS[kind]) {
      if (dark && look !== SETS[kind][0]) continue;
      await ev(`HARNESS.clear()`); await ev(`HARNESS.force(${JSON.stringify(look)})`); await ev(`HARNESS.inline("${kind}")`); await sleep(300);
      const L = await ev(LAYOUT); if (!L) continue;
      const pad = 22, clip = { x: Math.max(0, L.vis.x - pad), y: Math.max(0, L.vis.y - pad), width: L.vis.w + pad * 2, height: L.vis.h + pad * 2 };
      for (let f = 0; f < FRAMES; f++) { await shot(`frames/${dark ? "dark" : "light"}-${kind}-${look}-${String(f).padStart(2, "0")}.png`, clip); await sleep(110); }
    }
  }
  await ev(`HARNESS.theme(false)`);

  // 3. Reduced motion: every animated part of every loader is paused.
  await reduce(true);
  for (const kind of KINDS) for (const look of SETS[kind]) {
    await ev(`HARNESS.clear()`); await ev(`HARNESS.force(${JSON.stringify(look)})`); await ev(`HARNESS.inline("${kind}")`); await sleep(260);
    const still = await ev(`(() => { const a = [...document.querySelectorAll(".smd-ld *")].filter(e => getComputedStyle(e).animationName !== "none");
      return { n: a.length, moving: a.filter(e => getComputedStyle(e).animationPlayState !== "paused").map(e => e.className.baseVal || e.className).slice(0, 3) }; })()`);
    ok(still && still.moving.length === 0, `${kind}/${look}: holds still with reduced motion (${still && still.n} parts, moving: ${JSON.stringify(still && still.moving)})`);
    if (look === SETS[kind][0] && (kind === "scan" || kind === "eye" || kind === "scope" || kind === "surgery")) await shot(`${kind}-reduced-motion-390-light.png`);
  }
  await reduce(false);

  // 4. 3D Anatomy: a progress bar over the body, and the "Loading CT" note over the picture, keep their own look.
  await ev(`HARNESS.clear()`); await ev(`HARNESS.overMedia()`); await sleep(500);
  ok(await ev(`!document.querySelector(".smd-ld")`), "3D Anatomy: no loader laid over the body or the CT picture");
  ok(await ev(`!document.querySelector(".smd-skel-host,.smd-ld-src")`), "3D Anatomy: the progress pill and the CT note stay visible as drawn");
  await shot("3d-anatomy-progress-kept-390-light.png");

  // 5. Touch: each loader answers a finger, only as a delight layer, and the tap never reaches the screen behind.
  //    Frames go to touch/ and CI joins them into loaders-touch.mp4.
  mkdirSync(join(OUT, "touch"), { recursive: true });
  await size(390, 844, true); await ev(`HARNESS.theme(false)`);
  let fr = 0;
  const film = async (n, gap) => { for (let i = 0; i < n; i++) { await shot(`touch/${String(fr++).padStart(4, "0")}.png`); await sleep(gap || 80); } };
  const at = async (sel, fx, fy) => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left + r.width * ${fx}, y: r.top + r.height * ${fy} }; })()`);
  const mouse = (type, p) => call("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
  const tap = async (p) => { await mouse("mousePressed", p); await sleep(40); await mouse("mouseReleased", p); };
  const open = async (kind, look) => {
    await ev(`HARNESS.clear()`); await ev(`HARNESS.force(${JSON.stringify(look || kind)})`); await ev(`HARNESS.cover("${kind}")`); await sleep(750);
    await ev(`(window.__behind = 0, document.body.onclick = () => { window.__behind++; }, window.__pe = {}, window.__peOn || (window.__peOn = 1,
      ["pointerdown", "pointermove", "pointerup"].forEach(t => addEventListener(t, e => { __pe[t] = (__pe[t] || 0) + 1; __pe.last = t + " " + (e.target.className.baseVal || e.target.className) + " " + Math.round(e.clientX) + "," + Math.round(e.clientY); }, true))), 1)`);
  };
  const hint = () => ev(`(document.querySelector(".smd-ld-hint") || {}).textContent || ""`);

  await open("heart"); await film(6);
  await tap(await at(".smd-ld-st", 0.5, 0.45)); await sleep(60);
  ok(await ev(`document.querySelectorAll(".smd-ld-burst").length >= 8`), "heart: a tap throws a burst of small hearts");
  ok(/tachycardia/.test(await hint()), "heart: the hint answers the tap");
  ok(await ev(`document.querySelector(".smd-ld-beat").getAnimations()[0].playbackRate > 2`), "heart: it races after a tap");
  await film(14);
  ok(await ev(`window.__behind === 0`), "heart: the tap never reaches the screen behind");

  await open("breath"); await film(4);
  const lung = await at(".smd-ld-st", 0.5, 0.5);
  await mouse("mousePressed", lung); await sleep(120);
  ok(await ev(`document.querySelector(".smd-ld-lung").classList.contains("in")`), "breath: press and hold breathes in");
  await film(14, 110);
  await mouse("mouseReleased", lung); await sleep(60);
  ok(await ev(`!document.querySelector(".smd-ld-lung").classList.contains("in")`), "breath: letting go breathes out");
  await film(12, 110);

  await open("eye"); await film(4);
  for (const [fx, fy] of [[0.05, 0.5], [0.3, 0.2], [0.95, 0.45], [0.7, 0.85], [0.5, 0.5]]) {
    await mouse("mouseMoved", await at(".smd-ld-st", fx, fy)); await film(4, 70);
  }
  await mouse("mouseMoved", await at(".smd-ld-st", 0.98, 0.5)); await sleep(260);
  ok(await ev(`parseFloat(document.querySelector(".smd-ld-ey .ir").style.transform.split("(")[1]) >= 10`), "eye: the iris follows the finger: " + JSON.stringify(await ev(`({ pe: __pe, t: document.querySelector(".smd-ld-ey .ir").style.transform })`)));

  await open("scan"); await film(4);
  const top = await at(".smd-ld-sc", 0.5, 0.1);
  await mouse("mousePressed", top);
  for (let i = 1; i <= 8; i++) { await mouse("mouseMoved", { x: top.x, y: top.y + i * 14 }); await film(2, 50); }
  ok(await ev(`(() => { const b = document.querySelector(".smd-ld-sc"); return b.classList.contains("man") && parseFloat(b.querySelector("u").style.transform.split("(")[1]) >= 40; })()`), "scan: the line follows a drag down the body: " + JSON.stringify(await ev(`({ pe: __pe, c: document.querySelector(".smd-ld-sc").className, t: document.querySelector(".smd-ld-sc u").style.transform })`)));
  for (let i = 7; i >= 3; i--) { await mouse("mouseMoved", { x: top.x, y: top.y + i * 14 }); await film(2, 50); }
  await mouse("mouseReleased", { x: top.x, y: top.y + 42 }); await film(6);
  ok(await ev(`window.__behind === 0`), "scan: dragging never reaches the screen behind");

  await open("study"); await film(4);
  for (let i = 0; i < 3; i++) { await tap(await at(".smd-ld-st", 0.5, 0.5)); await film(10, 90); }
  ok(/Card 4\./.test(await hint()), "study: each tap deals a card and counts it");

  await open("scope"); await tap(await at(".smd-ld-st", 0.5, 0.5)); await sleep(80);
  ok(await ev(`document.querySelector(".smd-ld-sco").classList.contains("zoom")`), "scope: a tap travels further in");
  for (const look of ["ausc", "aperture", "signature", "pen-cardio", "focus-pulmo", "dots-obs", "layers-neuro", "motion-surgery"]) {
    const kind = KINDS.find(k => SETS[k].includes(look));
    await open(kind, look); await film(3);
    await tap(await at(".smd-ld-st", 0.5, 0.5)); await sleep(80);
    ok(await ev(`(() => { const a = document.querySelector(".smd-ld-vis").getAnimations({ subtree: true }); return a.length > 0 && a.every(x => x.playbackRate > 2); })()`), `${look}: a tap quickens the drawing`);
    ok(/Quicker/.test(await hint()) && await ev(`!!document.querySelector(".smd-ld-fact")`), `${look}: the hint answers the tap, and the line stays`);
    await film(8);
    ok(await ev(`window.__behind === 0`), `${look}: the tap never reaches the screen behind`);
  }

  await reduce(true); await open("heart");
  await tap(await at(".smd-ld-st", 0.5, 0.45)); await sleep(60);
  ok(await ev(`!document.querySelector(".smd-ld-burst")`), "reduced motion: a tap stays still");
  await reduce(false); await ev(`HARNESS.clear()`); await ev(`HARNESS.force(null)`);

  // 6. Unknown modules and old callers: html() with no kind is the "everything else" set, with a line, and each
  //    place moves on to its next look every time it loads.
  ok(await ev(`/data-kind="pulse"/.test(SMD_LOADER.html()) && /smd-ld-fact/.test(SMD_LOADER.html("pulse", false))`), "html() with no kind is the everything-else set, and still has a line");
  ok(await ev(`(() => { const seen = new Set(); for (let i = 0; i < 12; i++) seen.add(/data-look="([^"]+)"/.exec(SMD_LOADER.html("ctg"))[1]); return seen.size === 11; })()`), "Tokos shows all 11 of its looks in turn");
  ok(await ev(`SMD_LOADER.kindFor("THOREX") === "breath" && SMD_LOADER.kindFor("ward") === "pulse"`), "module names map to their loader");
} catch (e) {
  console.error(e); fails++;
} finally {
  try { chrome.kill("SIGKILL"); } catch {}
  try { serveProc && serveProc.kill(); } catch {}
}
console.log(fails ? `\n${fails} check(s) failed` : "\nAll loader checks passed");
process.exit(fails ? 1 : 0);
