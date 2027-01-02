/* test/run-clinix-habit-ui.mjs - CliniX daily habit + PrepNucleus bridge, real-browser test (CDP).
 * Harness copied from test/run-clinix-ui.mjs.
 *
 * Drives the ACTUAL app: real index.html, real script load order, real content fetched over HTTP.
 * The load-bearing assertions are the two gates and the flag-off no-op, because those are the three
 * things that would do harm if they silently regressed.
 *
 * Linux: CHROME=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node test/run-clinix-ui.mjs
 */
import { spawn } from "node:child_process";
import { rmSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
// Node 22's built-in WebSocket, same as test/run-abx-ui.mjs. Do not import "ws": it is not a
// dependency of this repo and the harness must run with no install step.

const HERE = dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = (process.env.BASE || "http://localhost:8994/").replace(/\/?$/, "/");
const PORT = 9391;
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/clinix-habit-ui-chrome";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8994"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();

/* A FRESH profile every run. CliniX flags persist to localStorage, and this harness deliberately
 * toggles one (viva voice mode, smd_clinix_viva_voice) as part of its own assertions - so reusing
 * the profile carried that ON into the next run and made "voice mode is off by default" fail,
 * plus the two checks after it, against code that was perfectly fine. A test that fails because
 * the LAST run of itself passed is worse than no test. */
try { rmSync(userDir, { recursive: true, force: true }); } catch {}

const chrome = spawn(CHROME, [
  ...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean),
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "--no-sandbox"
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

async function attach(url) {
  const { result } = await call("Target.createTarget", { url: "about:blank" });
  const t = await call("Target.attachToTarget", { targetId: result.targetId, flatten: true });
  sessionId = t.result.sessionId;
  await call("Page.enable");
  await call("Runtime.enable");
  await call("Page.navigate", { url });
  // Wait for the app shell, then dismiss the gates that sit in front of every screen.
  for (let i = 0; i < 80; i++) {
    const ready = await ev("!!(window.SMD_CLINIX_FLAGS && window.CLINIX)");
    if (ready) break;
    await sleep(400);
  }
  await ev(`(["introPoster","splash","accountGate","introOverlay"].forEach(id => { const el = document.getElementById(id); if (el) el.remove(); }), true)`);
  await sleep(300);
}


// ev() wraps the text as return (EXPR): use comma expressions, never "a; b".
const until = async (expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(expr)) return true; await sleep(150); } return false; };
const errors = [];

try {
  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
    try { wsUrl = (await (await fetch(`http://localhost:${PORT}/json/version`)).json()).webSocketDebuggerUrl; break; }
    catch { await sleep(300); }
  }
  if (!wsUrl) throw new Error("Chrome did not expose a debugger. Set CHROME to a chromium binary.");
  ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (e) => {
    const m = JSON.parse(typeof e.data === "string" ? e.data : String(e.data));
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  };
  async function openCx() {
    await ev("window.CLINIX.open()");
    return until("!!(window.SMD_CLINIX_SCREENS && document.querySelector('#clinixRoot .cx-sys'))", 20000);
  }

  /* 1. Flags off: no Today card, no bridge rows. */
  console.log("\n--- habit and bridge flags OFF ---");
  await attach(BASE + "?clinix=1&clinixhabit=0&clinixbridge=0");
  await ev("(window.SMD_PREP_ONBOARD = false, window.SMD_PREP_SETUP = false, true)");
  await openCx();
  ok((await ev("!document.querySelector('#clinixRoot .cxh-today')")) === true, "no Today card with smd_clinix_habit off");
  ok((await ev("window.SMD_CX_BRIDGE.prepRowHtml({_s:'medicine',_m:'med-copd'}) === ''")) === true, "no PrepNucleus answer row with smd_clinix_bridge off");

  /* 2. The Today card, the plan, the topic's Keep going section. */
  console.log("\n--- CliniX Today card and study plan ---");
  await attach(BASE + "?clinix=1");
  await ev("(window.SMD_PREP_ONBOARD = false, window.SMD_PREP_SETUP = false, true)");
  ok(await openCx(), "CliniX home renders");
  ok(await until("!!document.querySelector('#clinixRoot .cxh-today')"), "the Today card is on CliniX home");
  ok((await ev("document.querySelectorAll('#clinixRoot .cxh-item').length >= 2")) === true, "it lists today's items");
  ok((await ev("document.querySelectorAll('#clinixRoot .cxh-wd').length")) === 7, "seven day dots");
  ok((await ev("getComputedStyle(document.querySelector('#clinixRoot .cxh-today')).display !== 'none'")) === true, "clinix-habit.css is applied");
  /* Layout: every part of the Today card sits INSIDE the card with real padding (owner screenshot 2026-12-16: the study
   * plan box ran past the card's bottom edge because .cx-sec padding from the PrepNucleus look outranked the card's own).
   * Small, mid and large phones and an iPad, light and dark. Screenshots go to test-artifacts/clinix-habit/ (CI uploads them). */
  const shots = join(HERE, "..", "test-artifacts", "clinix-habit");
  try { mkdirSync(shots, { recursive: true }); } catch {}
  const GEO = `(() => {
    const card = document.querySelector('#clinixRoot .cxh-today'); if (!card) return { err: 'no card' };
    const c = card.getBoundingClientRect(), cs = getComputedStyle(card), bad = [];
    const vw = document.documentElement.clientWidth;
    if (c.left < 8 || c.right > vw - 8) bad.push('card not inside the screen: ' + Math.round(c.left) + '..' + Math.round(c.right) + ' of ' + vw);
    if (parseFloat(cs.paddingBottom) < 10) bad.push('card bottom padding ' + cs.paddingBottom);
    [...card.children].forEach((el) => {
      const r = el.getBoundingClientRect(), n = el.className || el.tagName;
      if (r.left < c.left + 10 || r.right > c.right - 10) bad.push(n + ' side gap ' + Math.round(r.left - c.left) + '/' + Math.round(c.right - r.right));
      if (r.top < c.top + 10 || r.bottom > c.bottom - 10) bad.push(n + ' top/bottom gap ' + Math.round(r.top - c.top) + '/' + Math.round(c.bottom - r.bottom));
    });
    const plan = card.querySelector('.cxh-plan'), last = card.querySelector('.cxh-item:last-child');
    if (plan && last && plan.getBoundingClientRect().top < last.getBoundingClientRect().bottom + 6) bad.push('study plan box touches the last row');
    card.querySelectorAll('*').forEach((el) => { if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible') bad.push('sideways overflow in ' + el.className); });
    card.querySelectorAll('.cxh-t, .cxh-s, .cxh-plan-t, .cxh-plan-s, .cxh-streak span').forEach((el) => {
      const r = el.getBoundingClientRect(); if (r.right > c.right - 6) bad.push('text runs to the card edge: ' + el.textContent.slice(0, 30));
    });
    const wk = card.querySelector('.cxh-week').getBoundingClientRect(), sk = card.querySelector('.cxh-streak').getBoundingClientRect();
    if (wk.top < sk.bottom - 2 && wk.left < sk.right) bad.push('streak and week dots overlap');
    const prev = card.parentElement.previousElementSibling, next = card.parentElement.nextElementSibling;
    if (prev && prev.getBoundingClientRect().bottom > c.top + 1) bad.push('overlaps the block above');
    if (next && next.getBoundingClientRect().top < c.bottom - 1) bad.push('overlaps the block below');
    const pr = plan ? plan.getBoundingClientRect() : c;
    const info = 'card ' + Math.round(c.left) + '..' + Math.round(c.right) + ' of ' + vw + ', h ' + Math.round(c.height) +
      ', plan box gaps L' + Math.round(pr.left - c.left) + ' R' + Math.round(c.right - pr.right) + ' B' + Math.round(c.bottom - pr.bottom) +
      ', pad ' + cs.padding + ', streak "' + card.querySelector('.cxh-streak').textContent.trim() + '"';
    return { bad, h: Math.round(c.height), info };
  })()`;
  for (const [w, h, label] of [[320, 640, "small phone"], [390, 844, "phone"], [430, 932, "large phone"], [820, 1180, "iPad"]]) {
    for (const dark of [false, true]) {
      await call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: w < 700 });
      await ev(`(document.body.classList.toggle('dark', ${dark}), true)`);
      await sleep(400);
      await ev("(document.querySelector('#clinixRoot .cxh-today').scrollIntoView({ block: 'center' }), true)");
      await sleep(250);
      const g = await ev(GEO);
      if (g && g.info) console.log("   " + g.info);
      ok(g && g.bad && g.bad.length === 0, `Today card lays out cleanly: ${label} ${w}px, ${dark ? "dark" : "light"}` + (g && g.bad && g.bad.length ? " -> " + g.bad.join("; ") : g && g.err ? " -> " + g.err : ""));
      try {
        const shot = await call("Page.captureScreenshot", { format: "png" });
        writeFileSync(join(shots, `today-${w}-${dark ? "dark" : "light"}.png`), Buffer.from(shot.result.data, "base64"));
      } catch {}
    }
  }
  await call("Emulation.clearDeviceMetricsOverride");
  await ev("(document.body.classList.remove('dark'), true)");
  await sleep(300);
  await ev("document.querySelector('#clinixRoot [data-act=\"cx-h-plan\"]').click()");
  ok(await until("!!document.querySelector('#clinixRoot [data-act=\"cx-h-save\"]')"), "Make your study plan opens the setup");
  await ev("document.querySelector('#clinixRoot [data-act=\"cx-h-save\"]').click()");
  ok(await until("!!(window.SMD_CLINIX_HABIT.store().plan)"), "Save stores the plan");
  ok(await until("/Topics in order/.test(document.getElementById('clinixRoot').textContent)"), "the plan screen lists the topics in order");

  await attach(BASE + "?clinix=1");
  await ev("(window.SMD_PREP_ONBOARD = false, window.SMD_PREP_SETUP = false, true)");
  await openCx();
  await ev("[...document.querySelectorAll('#clinixRoot .cx-sys')].find(b => b.textContent.includes('Respiratory')).click()");
  await until("!!document.querySelector('#clinixRoot .cx-row--dz')");
  await ev("document.querySelector('#clinixRoot .cx-row--dz').click()");
  ok(await until("/Keep going/.test(document.getElementById('clinixRoot').textContent)"), "the COPD screen has Keep going");
  ok((await ev("!!document.querySelector('#clinixRoot [data-act=\"cx-h-mcq\"]')")) === true, "with Practise MCQs in PrepNucleus");
  ok((await ev("!!document.querySelector('#clinixRoot [data-act=\"cx-h-learnt\"]')")) === true, "and Mark as learnt");
  await ev("document.querySelector('#clinixRoot [data-act=\"cx-h-learnt\"]').click()");
  ok(await until("!!window.SMD_CLINIX_HABIT.store().learnt.copd"), "Mark as learnt records the topic");
  ok((await ev("SMD_STUDY.count('clinix') >= 0 && SMD_STUDY.streak() >= 0")) === true, "the shared streak is readable");

  /* 3. CliniX -> PrepNucleus -> back to CliniX. */
  console.log("\n--- bridge: CliniX to PrepNucleus and back ---");
  await ev("document.querySelector('#clinixRoot [data-act=\"cx-h-mcq\"]').click()");
  ok(await until("!!document.querySelector('#smdPrep')", 20000), "PrepNucleus opens");
  ok((await ev("document.getElementById('clinixRoot').classList.contains('cx-away')")) === true, "CliniX steps aside (hidden, not closed)");
  const onCopd = await until("/COPD|Chronic obstructive/i.test(document.getElementById('smdPrep').textContent)", 20000);
  ok(onCopd, "on the COPD module");
  if (!onCopd) console.log("   PrepNucleus shows: " + (await ev("document.getElementById('smdPrep').textContent.replace(/\\s+/g,' ').slice(0,300)")));
  await ev("window.PREP.close()");
  ok(await until("!document.getElementById('clinixRoot').classList.contains('cx-away')", 5000), "closing PrepNucleus brings CliniX back");
  ok((await ev("/Keep going/.test(document.getElementById('clinixRoot').textContent)")) === true, "on the same COPD screen");

  /* 4. PrepNucleus -> a CliniX topic -> one Back returns. */
  console.log("\n--- bridge: a CliniX topic from PrepNucleus ---");
  await ev("(window.CLINIX.close(), true)");
  await sleep(300);
  // Clear the old screen so the next check cannot pass on the COPD screen left from step 3.
  const cleared = await ev("(() => { const sc = document.querySelector('#clinixRoot .cx-scroll'); if (!sc) return 'no scroll host'; sc.innerHTML = ''; return 'cleared'; })()");
  const opened = await ev("JSON.stringify({ r: window.SMD_CX_BRIDGE.openTopic('copd'), real: typeof CLINIX.openTopic, screensTopic: typeof SMD_CLINIX_SCREENS.openTopic })");
  console.log("   clear: " + JSON.stringify(cleared) + "  openTopic: " + JSON.stringify(opened));
  ok(await until("/Keep going/.test((document.getElementById('clinixRoot')||{}).textContent||'')", 20000), "openTopic lands on the COPD screen");
  await until("window.SMD_CLINIX_SCREENS._state().closeOnBack === 2 && !window.SMD_CLINIX_SCREENS._state().loading", 5000);
  const before = await ev("JSON.stringify({ stack: SMD_CLINIX_SCREENS._state().stack, cob: SMD_CLINIX_SCREENS._state().closeOnBack })");
  const backRes = await ev("(() => { try { window.SMD_CLINIX_SCREENS.back(); return 'ok'; } catch (e) { return 'threw: ' + e; } })()");
  console.log("   back(): " + JSON.stringify(backRes));
  const closedOk = await until("!document.querySelector('#clinixRoot.cx-open')", 5000);
  ok(closedOk, "one Back closes CliniX (back to where the student came from)");
  if (!closedOk) console.log("   before Back: " + before + "  after: " + (await ev("JSON.stringify({ stack: SMD_CLINIX_SCREENS._state().stack, cob: SMD_CLINIX_SCREENS._state().closeOnBack, open: CLINIX.isOpen() })")));

  ok(errors.length === 0, "no uncaught errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
} catch (e) {
  console.log("❌ harness error: " + (e && e.stack || e)); fails++;
} finally {
  try { chrome.kill(); } catch {}
  try { serveProc && serveProc.kill(); } catch {}
  console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
  process.exit(fails ? 1 : 0);
}
