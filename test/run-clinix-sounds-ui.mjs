/* test/run-clinix-sounds-ui.mjs - CliniX Heart sounds and Lung sounds, real-browser test (CDP).
 * Harness copied from test/run-clinix-habit-ui.mjs.
 *
 * Drives the ACTUAL app: real index.html, real script load order, the packs and clips fetched over HTTP.
 *   1. Flags off: neither row on CliniX home.
 *   2. Both courses: home row, course home, a lesson step that plays a real clip (the trace moves), the summary with its
 *      drawings, the MCQs, the listening test, a drill, compare and the glossary pop-up.
 *   3. Layout of every one of those screens on small, mid and large phones and an iPad, light and dark: nothing runs past
 *      the screen edge, no card spills out of its parent, no text box is cut. Screenshots go to test-artifacts/clinix-sounds/.
 *
 * Linux: CHROME=/path/to/chrome node test/run-clinix-sounds-ui.mjs
 */
import { spawn } from "node:child_process";
import { rmSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = (process.env.BASE || "http://localhost:8995/").replace(/\/?$/, "/");
const PORT = 9393;
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/clinix-sounds-ui-chrome";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SHOTS = join(HERE, "..", "test-artifacts", "clinix-sounds");
try { mkdirSync(SHOTS, { recursive: true }); } catch {}

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8995"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();
try { rmSync(userDir, { recursive: true, force: true }); } catch {}

const chrome = spawn(CHROME, [
  ...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean),
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "--no-sandbox", "--autoplay-policy=no-user-gesture-required"
], { stdio: "ignore" });

let msgId = 1;
const pending = new Map();
let ws, sessionId;
const call = (m, p) => {
  const i = msgId++;
  return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); });
};
const ev = async (expr) => {
  const r = await call("Runtime.evaluate", {
    expression: `(() => { try { return (${expr}); } catch (e) { return { __err: String(e) }; } })()`,
    returnByValue: true, awaitPromise: true
  });
  return r?.result?.result?.value;
};
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? "✅" : "❌") + " " + msg); if (!cond) fails++; };
const until = async (expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(expr)) return true; await sleep(150); } return false; };
const errors = [];

async function attach(url) {
  const { result } = await call("Target.createTarget", { url: "about:blank" });
  const t = await call("Target.attachToTarget", { targetId: result.targetId, flatten: true });
  sessionId = t.result.sessionId;
  await call("Page.enable");
  await call("Runtime.enable");
  await call("Page.navigate", { url });
  for (let i = 0; i < 80; i++) { if (await ev("!!(window.SMD_CLINIX_FLAGS && window.CLINIX)")) break; await sleep(400); }
  await ev(`(["introPoster","splash","accountGate","introOverlay"].forEach(id => { const el = document.getElementById(id); if (el) el.remove(); }), true)`);
  await ev("(window.SMD_PREP_ONBOARD = false, window.SMD_PREP_SETUP = false, true)");
  await sleep(300);
}
async function openCx() {
  await ev("window.CLINIX.open()");
  return until("!!(window.SMD_CLINIX_SCREENS && document.querySelector('#clinixRoot .cx-sys'))", 20000);
}
const click = (sel) => ev(`(() => { const b = document.querySelector('#clinixRoot ${sel}'); if (!b) return false; b.click(); return true; })()`);
const top = () => ev("SMD_CLINIX_SCREENS._state().stack.slice(-1)[0]");

/* Layout: inside #clinixScroll, nothing wider than the screen, no child past its card, no clipped text box. */
const GEO = `(() => {
  const sc = document.getElementById('clinixScroll'), vw = document.documentElement.clientWidth, bad = [];
  if (!sc) return { bad: ['no scroll host'] };
  if (sc.scrollWidth > sc.clientWidth + 1) bad.push('screen scrolls sideways: ' + sc.scrollWidth + ' > ' + sc.clientWidth);
  const root = sc.querySelector('.cxhs'); if (!root) return { bad: ['no .cxhs'] };
  const name = (el) => (el.className && el.className.baseVal === undefined ? String(el.className) : el.tagName).slice(0, 40);
  root.querySelectorAll('*').forEach((el) => {
    if (el.closest('svg') && el.tagName !== 'svg') return;
    if (el.closest('.cxhs-chips')) return;            // the pair chips scroll sideways on purpose
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    if (r.left < -0.5 || r.right > vw + 0.5) bad.push('past the screen edge: ' + name(el) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
    const card = el.parentElement && el.parentElement.closest('.cxhs-card, .cxhs-tile, .cxhs-hero, .cxhs-opt, .cxhs-fb, .cxhs-lf, .cxhs-tip');
    if (card && card !== el) {
      const c = card.getBoundingClientRect();
      if (r.left < c.left - 0.5 || r.right > c.right + 0.5) bad.push(name(el) + ' sticks out of ' + name(card));
    }
    const cs = getComputedStyle(el);
    if (cs.textOverflow !== 'ellipsis' && cs.overflowX !== 'visible' && cs.overflowX !== 'auto' && el.scrollWidth > el.clientWidth + 1 && el.tagName !== 'CANVAS')
      bad.push('cut text in ' + name(el) + ': ' + (el.textContent || '').trim().slice(0, 30));
  });
  root.querySelectorAll('button').forEach((b) => {
    const r = b.getBoundingClientRect(); if (!r.width) return;
    if (r.height < 30 && !b.classList.contains('cxhs-term') && !b.classList.contains('smd-attrib')) bad.push('small tap target ' + name(b) + ' ' + Math.round(r.height));
  });
  return { bad: [...new Set(bad)].slice(0, 8) };
})()`;
const SIZES = [[320, 640, "small phone"], [390, 844, "phone"], [430, 932, "large phone"], [820, 1180, "iPad"]];
// SOUNDS_PREVIEW=1 prints a small JPEG of each screen to the log between markers, so a preview can be pulled from the
// job log where the artifact store cannot be reached. Off by default.
async function preview(name) {
  if (!process.env.SOUNDS_PREVIEW) return;
  try {
    const m = await ev("JSON.stringify([innerWidth, innerHeight])"), [w, h] = JSON.parse(m);
    const s = await call("Page.captureScreenshot", { format: "jpeg", quality: 62, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
    console.log(`@@PREVIEW ${name} ${s.result.data} @@`);
  } catch {}
}
async function layout(label, file) {
  for (const [w, h, size] of SIZES) {
    for (const dark of [false, true]) {
      await call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: w < 700 });
      await ev(`(document.body.classList.toggle('dark', ${dark}), window.dispatchEvent(new Event('resize')), true)`);
      await sleep(350);
      const g = await ev(GEO);
      ok(g && g.bad && g.bad.length === 0, `${label}: ${size} ${w}px ${dark ? "dark" : "light"}` + (g && g.bad && g.bad.length ? " -> " + g.bad.join("; ") : ""));
      if (w === 390 && !dark) await preview(file);
      if (w === 390 || w === 820) {
        try {
          const full = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
          writeFileSync(join(SHOTS, `${file}-${w}-${dark ? "dark" : "light"}.png`), Buffer.from(full.result.data, "base64"));
        } catch {}
      }
    }
  }
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await ev("(document.body.classList.remove('dark'), true)");
}
const scrollTo = (sel) => ev(`(() => { const e = document.querySelector('#clinixRoot ${sel}'); if (e) e.scrollIntoView({ block: 'start' }); return !!e; })()`);

try {
  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
    try { wsUrl = (await (await fetch(`http://localhost:${PORT}/json/version`)).json()).webSocketDebuggerUrl; break; } catch { await sleep(300); }
  }
  if (!wsUrl) throw new Error("Chrome did not expose a debugger. Set CHROME to a chromium binary.");
  ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (e) => {
    const m = JSON.parse(typeof e.data === "string" ? e.data : String(e.data));
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  };

  console.log("\n--- flags OFF ---");
  await attach(BASE + "?clinix=1&clinixheart=0&clinixlung=0");
  await openCx();
  ok((await ev("!document.querySelector('#clinixRoot [data-act=\"cx-hs\"], #clinixRoot [data-act=\"cx-rs\"]')")) === true, "no Heart or Lung sounds rows with both flags off");

  await attach(BASE + "?clinix=1");
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  ok(await openCx(), "CliniX home renders");
  ok((await ev("!!document.querySelector('#clinixRoot [data-act=\"cx-hs\"]') && !!document.querySelector('#clinixRoot [data-act=\"cx-rs\"]')")) === true, "Heart sounds and Lung sounds rows on CliniX home");

  for (const [course, pre, lesson, test] of [["heart", "hs", "hs02", "hs09"], ["lung", "rs", "rs07", "rs13"]]) {
    console.log(`\n--- ${course} sounds ---`);
    await click(`[data-act="cx-${pre}"]`);
    ok(await until(`!!document.querySelector('#clinixRoot .cxhs-hero')`, 15000), `${course}: course home opens`);
    ok((await ev("getComputedStyle(document.querySelector('#clinixRoot .cxhs-card')).borderRadius !== '0px'")) === true, `${course}: clinix-sounds.css is applied`);
    await layout(`${course} home`, `${pre}-home`);

    await click(`.cxhs-lrow[data-id="${lesson}"]`);
    ok(await until(`!!document.querySelector('#clinixRoot .cxhs-step')`), `${course}: lesson ${lesson} opens on step 1`);
    await layout(`${course} lesson text step`, `${pre}-step-text`);
    await click('[data-act="cx-snd-next"]');
    ok(await until(`!!document.querySelector('#clinixRoot .cxhs-player')`), `${course}: step 2 has the player`);
    // Next starts the clip. A real AAC clip must load and play, and the playhead must move.
    const played = await until("(() => { const s = SMD_CLINIX_SOUNDS._state().cur; return s.state === 'playing' && document.querySelector('#clinixRoot .cxhs-time').textContent.indexOf('0:00 /') !== 0; })()", 12000);
    const why = await ev("JSON.stringify(SMD_CLINIX_SOUNDS._state().cur)");
    ok(played, `${course}: the recording plays and the time moves` + (played ? "" : " -> " + why));
    await sleep(1200);
    try { const s = await call("Page.captureScreenshot", { format: "png" }); writeFileSync(join(SHOTS, `${pre}-playing-390-light.png`), Buffer.from(s.result.data, "base64")); } catch {}
    await preview(`${pre}-playing`);
    const lit = await ev("(() => { const c = document.querySelector('#clinixRoot canvas.cxhs-scope'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; })()");
    ok(lit > 500, `${course}: the live trace draws (${lit} pixels)`);
    await click('[data-act="cx-snd-loop"]');
    ok((await ev("document.querySelector('#clinixRoot [data-act=\"cx-snd-loop\"]').getAttribute('aria-pressed')")) === "true", `${course}: Repeat toggles`);
    await click('[data-act="cx-snd-loop"]');
    await layout(`${course} lesson listen step`, `${pre}-step-listen`);
    await click('.cxhs-play');
    ok(await until("SMD_CLINIX_SOUNDS._state().cur.state === 'paused'", 3000), `${course}: Pause pauses`);

    // Walk to the summary.
    for (let i = 0; i < 30; i++) {
      if (await ev("/What to remember/.test(document.querySelector('#clinixRoot .cxhs').textContent) && !document.querySelector('#clinixRoot .cxhs-step')")) break;
      await click('[data-act="cx-snd-next"]'); await sleep(120);
    }
    ok(await until("!!document.querySelector('#clinixRoot .cxhs-kp')"), `${course}: What to remember`);
    ok((await ev("document.querySelectorAll('#clinixRoot .cxhs-dg').length")) === 2, `${course}: the timing drawing and the where-to-listen map`);
    ok(await until("SMD_CLINIX_SOUNDS._state().cur.state !== 'playing'", 3000), `${course}: leaving the step stops the sound`);
    await layout(`${course} summary`, `${pre}-summary`);
    await scrollTo('.cxhs-figs');
    try { const s = await call("Page.captureScreenshot", { format: "png" }); writeFileSync(join(SHOTS, `${pre}-figures-390-light.png`), Buffer.from(s.result.data, "base64")); } catch {}
    await preview(`${pre}-figures`);
    if (await ev("!!document.querySelector('#clinixRoot .cxhs-term')")) {
      await click('.cxhs-term');
      ok(await until("!!document.querySelector('#clinixRoot .cxhs-pop')"), `${course}: a glossary word opens its meaning`);
      try { const s = await call("Page.captureScreenshot", { format: "png" }); writeFileSync(join(SHOTS, `${pre}-glossary-pop-390-light.png`), Buffer.from(s.result.data, "base64")); } catch {}
      await preview(`${pre}-glossary-pop`);
      await click('.cxhs-pop [data-act="cx-snd-pop-close"]');
      ok(await until("!document.querySelector('#clinixRoot .cxhs-pop')"), `${course}: and closes`);
    }
    await click('[data-act="cx-snd-quiz"]');
    ok(await until("!!document.querySelector('#clinixRoot .cxhs-quiz')"), `${course}: the questions`);
    await click('.cxhs-opt[data-i="0"]');
    ok(await until("!!document.querySelector('#clinixRoot .cxhs-fb')"), `${course}: instant feedback`);
    await layout(`${course} question answered`, `${pre}-quiz`);
    for (let i = 0; i < 6 && !(await ev("!!document.querySelector('#clinixRoot .cxhs-score')")); i++) {
      if (await ev("!!document.querySelector('#clinixRoot .cxhs-opt:not([disabled])')")) await click('.cxhs-opt[data-i="1"]');
      await click('[data-act="cx-snd-qnext"]'); await sleep(100);
    }
    ok(await until("!!document.querySelector('#clinixRoot .cxhs-score')"), `${course}: the score`);
    ok((await ev(`!!SMD_CLINIX_SOUNDS.store('${course}').done['${lesson}']`)) === true, `${course}: the lesson is marked done`);
    await layout(`${course} score`, `${pre}-score`);

    // The listening test.
    await click(`[data-act="cx-snd-open"][data-id="${test}"]`);
    if (!(await until("!!document.querySelector('#clinixRoot .cxhs-step')", 4000))) { await click('[data-act="cx-snd-home"]'); await until("!!document.querySelector('#clinixRoot .cxhs-hero')"); await click(`.cxhs-tile[data-id="${test}"]`); }
    ok(await until("!!document.querySelector('#clinixRoot .cxhs-step')"), `${course}: the listening test opens`);
    await click('[data-act="cx-snd-next"]');
    ok(await until("!!document.querySelector('#clinixRoot [data-act=\"cx-snd-tpick\"]')"), `${course}: a test question with its choices`);
    ok((await ev("document.querySelector('#clinixRoot [data-act=\"cx-snd-next\"]').disabled")) === true, `${course}: Next waits for an answer`);
    await click('[data-act="cx-snd-tpick"][data-i="0"]');
    ok(await until("!!document.querySelector('#clinixRoot .cxhs-fb')"), `${course}: the answer and why`);
    await layout(`${course} listening test`, `${pre}-test`);

    // A drill and compare.
    await click('[data-act="cx-snd-home"]');
    if (!(await until("!!document.querySelector('#clinixRoot .cxhs-hero')", 3000))) { await ev("SMD_CLINIX_SCREENS.back()"); await until("!!document.querySelector('#clinixRoot .cxhs-hero')"); }
    await click('.cxhs-tile[data-act="cx-snd-drill"][data-id="time"]');
    ok(await until("!!document.querySelector('#clinixRoot [data-act=\"cx-snd-dpick\"]')"), `${course}: Time the sound drill`);
    ok((await ev("!document.querySelector('#clinixRoot .cxhs-marks')")) === true, `${course}: the drill hides the marker labels until answered`);
    await click('[data-act="cx-snd-dpick"]');
    ok(await until("!!document.querySelector('#clinixRoot .cxhs-fb')"), `${course}: drill feedback`);
    await layout(`${course} drill`, `${pre}-drill`);
    await ev("SMD_CLINIX_SCREENS.back()");
    await until("!!document.querySelector('#clinixRoot .cxhs-hero')");
    await click('.cxhs-tile[data-act="cx-snd-compare"]');
    ok(await until("document.querySelectorAll('#clinixRoot .cxhs-cmp .cxhs-player').length === 2"), `${course}: Compare two shows two players`);
    await layout(`${course} compare`, `${pre}-compare`);
    await ev("SMD_CLINIX_SCREENS.back()");
    await until("!!document.querySelector('#clinixRoot .cxhs-hero')");
    {
      // Each recording's source sits behind the small line, like a picture's.
      const first = course === "lung" ? "rs01" : "hs01";
      await click(`.cxhs-lrow[data-id="${first}"]`);
      await until("!!document.querySelector('#clinixRoot .cxhs-step')");
      await click('[data-act="cx-snd-next"]');
      ok(await until("!!document.querySelector('#clinixRoot .smd-attrib')"), `${course}: credit line under the player`);
      // Owner 2026-12-19: the line reads only "StewardMD Original" or "Creative Commons"; what it is about is on the sheet.
      // A credit whose licence is neither keeps the plain line, and never calls a recording an image.
      ok((await ev("/^(StewardMD Original|Creative Commons|Sound attribution and license)/.test(document.querySelector('#clinixRoot .smd-attrib').textContent)")) === true, `${course}: the credit line reads as the owner set it`);
      await click('.smd-attrib');
      ok(await until("!!document.querySelector('.smd-attrib-sheet')"), `${course}: tapping it shows the source and licence`);
      ok((await ev("document.querySelector('.smd-attrib-sheet').getAttribute('aria-label') === 'Sound attribution and license'")) === true, `${course}: the sheet says Sound, not Image`);
      try { const s = await call("Page.captureScreenshot", { format: "png" }); writeFileSync(join(SHOTS, `${pre}-attribution-390-light.png`), Buffer.from(s.result.data, "base64")); } catch {}
      await preview(`${pre}-attribution`);
      await ev("(document.querySelector('.smd-attrib-sheet [data-smd-attrib-close]').click(), true)");
    }
    await ev("(window.CLINIX.close(), true)"); await sleep(300); await openCx();
  }

  ok(errors.length === 0, "no uncaught errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
} catch (e) {
  console.log("❌ harness error: " + (e && e.stack || e)); fails++;
} finally {
  try { chrome.kill(); } catch {}
  try { serveProc && serveProc.kill(); } catch {}
  console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
  process.exit(fails ? 1 : 0);
}
