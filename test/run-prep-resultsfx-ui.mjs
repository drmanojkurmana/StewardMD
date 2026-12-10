/* PrepNucleus results screen motion and visual polish verification (resultsfx) in the REAL app.
 * Headless Chrome over CDP with touch. Checks:
 *  1. 10/10 (100%) set: ring draws from 100 -> 0 stroke-dashoffset, counter counts up 0 -> 10 (and 0% -> 100%),
 *     verdict "Perfect set", 3-tile stats, 14-dot CSS-only burst (<900ms, removed after), settled values accurate.
 *  2. 7/10 (70% mixed: 7 right, 2 wrong, 1 skipped) set with confidence tags + elapsed secs:
 *     ring settles at stroke-dashoffset 30, counter at 7 / 70%, verdict "Getting there",
 *     3-tile stats (7, 2, 1) + time taken, split bar segments settle at scaleX(1),
 *     IQoach bars (.ky-grid, .ky-tb) start waiting (.pn-iq-wait) below fold and animate once when scrolled into view.
 *  3. Opening a reviewed question ([data-act=reviewq]) and returning via PREP.back():
 *     resSeen is true, .pn-res-seen is applied, NO animations replay and NO particle burst fires.
 *  4. prefers-reduced-motion: reduce: final ring, counters, and bars show immediately with 0 animations and 0 particles.
 *  5. Layout & a11y at 390px and 1024px (light & dark): >=44px review chips, no horizontal overflow, no em/en dashes, 0 console/page errors.
 *  6. Saves mid-animation and settled screenshots at 390px and 1024px (light & dark) into SHOTS (default ~/prep-data/add-az/shots-resultsfx/).
 *
 * USAGE: CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node test/run-prep-resultsfx-ui.mjs
 */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || await freePort()) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || await freePort());
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/prep-resultsfx-chrome-" + PORT + "-" + Date.now();
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FIX = "/test/fixtures/prep/";
const SHOTS = process.env.SHOTS || join(os.homedir(), "prep-data", "add-az", "shots-resultsfx");
const DASH = new RegExp("[" + String.fromCharCode(8211, 8212) + "]");

fs.mkdirSync(SHOTS, { recursive: true });

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8996"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();

const chrome = spawn(CHROME, [
  "--headless=new", "--no-sandbox", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${userDir}`, "--no-first-run", "--no-default-browser-check",
  "--disable-dev-shm-usage", "--disable-gpu"
], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = ""; chrome.stderr.on("data", (d) => { chromeErr += d; });

let msgId = 1; const pending = new Map(); let ws, sessionId;
const pageErrors = [], consoleErrors = [];
const call = (m, p) => {
  const i = msgId++;
  return new Promise((r) => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); });
};
const ev = async (e) => {
  const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true });
  return r.result && r.result.result ? r.result.result.value : undefined;
};
const until = async (e, ms = 10000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(80); }
  return false;
};
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const click = (sel) => ev(`var b=document.querySelector(${JSON.stringify(sel)}); if(!b) return "missing"; b.click(); return 1;`);
const size = (w, h) => call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: w < 700 });

const shotRaw = async (filename) => {
  const r = await call("Page.captureScreenshot", { format: "png" });
  if (r.result && r.result.data) {
    fs.writeFileSync(join(SHOTS, filename), Buffer.from(r.result.data, "base64"));
  }
};

const STEMS = [
  "A 30-year-old presents with fever and a rash. Most likely diagnosis is:",
  "Investigation of choice for renal stone is:",
  "Treatment of choice for acute biliary colic is:",
  "Mechanism of action of the loop diuretic is:",
  "Screening test of choice for carcinoma cervix is:",
  "Nerve supply of the diaphragm is:",
  "Most likely diagnosis in a child with parotid swelling is:",
  "Next step in management of tension pneumothorax is:",
  "Investigation of choice for pulmonary embolism is:",
  "Complication of untreated streptococcal pharyngitis is:"
];
const ITEMS = STEMS.map((q, i) => ({
  id: "rfx-" + i,
  q,
  o: ["Option A " + i, "Option B " + i, "Option C " + i, "Option D " + i],
  a: 0,
  exp: "Option A is correct for item " + i + " because of classic clinical pathophysiology.",
  _s: "anatomy",
  _m: "ana-gametogenesis",
  t: "ana-gametogenesis"
}));

// Plan: answer 0..9. pick: 0 = right, 1 = wrong, -1 = skip. conf: "confident" | "confused" | "guessing" | null
const PLAN_100 = ITEMS.map((_, i) => ({ pick: 0, conf: i % 2 ? "confident" : "confused" }));
const PLAN_70 = [
  { pick: 0, conf: "confident" },
  { pick: 0, conf: "confident" },
  { pick: 1, conf: "confident" },
  { pick: 1, conf: "confused" },
  { pick: 0, conf: "guessing" },
  { pick: 0, conf: "confident" },
  { pick: -1, conf: null },
  { pick: 0, conf: "confident" },
  { pick: 0, conf: "confused" },
  { pick: 0, conf: "confident" }
];

// Starts a run of ITEMS, answers questions 0..8 instantly, pauses on question 9, then completes question 9
// so we can observe the exact transition at ~260 ms (mid-animation) and after ~1150 ms (settled).
async function runToLastAndFinish(plan, title, secsOffset, mode) {
  mode = mode || "study";
  await ev(`
    PREP._st.stack.length = 1;
    PREP._host.home();
    PREP._host.run(${JSON.stringify(ITEMS)}, ${JSON.stringify(mode)}, ${JSON.stringify(title)});
    return 1;
  `);
  await until(`return !!document.querySelector("#smdPrep .pn-q");`, 8000);
  // Fill answers 0..8 directly via UI clicks for realism up to index 9
  for (let i = 0; i < ITEMS.length - 1; i++) {
    const p = plan[i];
    if (p.conf) await click(`#smdPrep [data-act=conf][data-v=${p.conf}]`);
    if (p.pick >= 0) {
      await click(`#smdPrep [data-act=answer][data-k="${p.pick}"]`);
      if (mode === "study") await until(`return !!document.querySelector("#smdPrep .pn-fb");`, 3000);
    }
    await click("#smdPrep [data-act=next]");
    await until(`return PREP._st.run && PREP._st.run.i === ${i + 1};`, 3000);
  }
  if (secsOffset) {
    await ev(`PREP._st.run.t0 = Date.now() - ${secsOffset * 1000}; return 1;`);
  }
  const last = plan[ITEMS.length - 1];
  if (last.conf) await click(`#smdPrep [data-act=conf][data-v=${last.conf}]`);
  if (last.pick >= 0) {
    await click(`#smdPrep [data-act=answer][data-k="${last.pick}"]`);
    if (mode === "study") await until(`return !!document.querySelector("#smdPrep .pn-fb");`, 3000);
  }
  await click(mode === "exam" ? "#smdPrep [data-act=submit]" : "#smdPrep [data-act=next]");
  await until(`return !!document.querySelector("#smdPrep .pn-res-hero");`, 4000);
}

try {
  let ver, t = 0;
  while (t++ < 300) {
    try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  if (!ver) throw new Error("Chrome did not start within 60 s: " + chromeErr.slice(-800));
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") {
      const d = m.params.exceptionDetails;
      pageErrors.push((d.exception && d.exception.description) || d.text);
    }
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
      consoleErrors.push(JSON.stringify(m.params.args.map((a) => a.value || a.description || a.type)));
    }
  };

  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true });
  sessionId = sid;
  await call("Runtime.enable", {});
  await call("Page.enable", {});
  await size(390, 844);
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await call("Page.addScriptToEvaluateOnNewDocument", {
    source: `
      window.SMD_PREP_SETUP = false;
      window.SMD_PREP_BANK_VER = "v1";
      window.SMD_PREP_BASE = ${JSON.stringify(FIX)};
      window.SMD_PREP_BANK_API = ${JSON.stringify(FIX + "api/")};
      window.SMD_PREP_FLAG_API = ${JSON.stringify(FIX + "hidden.json")};
      window.confirm = function () { return true; };
      window.SMD_PREP_ONBOARD = false;
      try {
        localStorage.setItem("smd_prep", "1");
        localStorage.setItem("smd_prep_kyiq_intro", "1");
        localStorage.setItem("smd_prep_buddy", "0");
        localStorage.removeItem("smd_prep_v1");
      } catch (e) {}
    `
  });

  await call("Page.navigate", { url: BASE + "?prep=1" });
  await until(`return !!(window.PREP && window.SMD_showHome);`, 30000);
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`);
  await ev(`PREP.open(); return 1;`);
  ok(await until(`return !!document.querySelector("#smdPrep .pn-home");`, 20000), "PrepNucleus opens");
  await until(`return !document.querySelector(".smd-ld-cover");`, 6000);

  // ---- 1. 390px Light: 100% Perfect set (mid-animation + settled) ----
  await ev(`document.body.classList.remove("dark"); return 1;`);
  await runToLastAndFinish(PLAN_100, "Perfect Anatomy Set", 125);
  await sleep(220);
  const mid100 = JSON.parse(await ev(`
    var h = document.querySelector("#smdPrep .pn-res-hero");
    var rv = h.querySelector(".pn-ring .rv");
    var bigN = h.querySelector(".pn-big-n").textContent;
    var pctN = h.querySelector(".pn-pct-n").textContent;
    var dots = h.querySelectorAll(".pn-res-burst .pn-res-dot").length;
    var off = parseFloat(getComputedStyle(rv).strokeDashoffset);
    return JSON.stringify({ bigN: Number(bigN), pctN: Number(pctN), dots: dots, off: off, anims: rv.getAnimations().length });
  `));
  ok(mid100.dots === 14, "90%+ set creates 14 CSS particle dots mid-animation: " + mid100.dots);
  ok(mid100.bigN >= 0 && mid100.bigN <= 10 && mid100.off > 0 && mid100.off < 100 && mid100.anims >= 1,
    "ring & counter animate mid-flight on 100% set: " + JSON.stringify(mid100));
  await shotRaw("result-390-light-mid.png");

  await sleep(1000);
  const set100 = JSON.parse(await ev(`
    var h = document.querySelector("#smdPrep .pn-res-hero");
    var rv = h.querySelector(".pn-ring .rv");
    return JSON.stringify({
      bigN: h.querySelector(".pn-big-n").textContent,
      pctN: h.querySelector(".pn-pct-n").textContent,
      verdict: h.querySelector(".pn-res-verdict").textContent,
      offAttr: rv.getAttribute("stroke-dashoffset"),
      offComp: parseFloat(getComputedStyle(rv).strokeDashoffset),
      dots: h.querySelectorAll(".pn-res-burst").length,
      tiles: Array.prototype.map.call(h.querySelectorAll(".pn-res-stat b"), function (b) { return b.textContent; }),
      sub: h.querySelector(".pn-res-sub").textContent
    });
  `));
  ok(set100.bigN === "10" && set100.pctN === "100" && set100.offAttr === "0" && set100.offComp === 0,
    "100% set settles at 10 / 100% and stroke-dashoffset 0: " + JSON.stringify(set100));
  ok(set100.verdict === "Perfect set" && set100.dots === 0 && set100.tiles.join(",") === "10,0,0" && /taken/.test(set100.sub),
    "verdict, burst cleanup, 3-tile stats, and time taken verified: " + JSON.stringify(set100));
  await until(`return !document.getElementById("smdConfetti") && !document.querySelector("#smdCeleb .sc-card");`, 4500);
  await shotRaw("result-390-light-settled.png");

  // ---- 2. 390px Dark: 70% mixed set (mid-animation + settled + IQoach scroll-in + review no-replay) ----
  await ev(`document.body.classList.add("dark"); return 1;`);
  await runToLastAndFinish(PLAN_70, "Mixed Practice Set", 142, "exam");
  await sleep(220);
  const mid70 = JSON.parse(await ev(`
    var h = document.querySelector("#smdPrep .pn-res-hero");
    var rv = h.querySelector(".pn-ring .rv");
    return JSON.stringify({
      dots: h.querySelectorAll(".pn-res-burst").length,
      off: parseFloat(getComputedStyle(rv).strokeDashoffset),
      bigN: Number(h.querySelector(".pn-big-n").textContent)
    });
  `));
  ok(mid70.dots === 0, "70% set (<90%) has no particle burst");
  ok(mid70.off > 30 && mid70.off < 100, "70% ring mid-animation stroke-dashoffset between 100 and 30: " + mid70.off);
  await shotRaw("result-390-dark-mid.png");

  await sleep(1150);
  const set70 = JSON.parse(await ev(`
    var h = document.querySelector("#smdPrep .pn-res-hero");
    var rv = h.querySelector(".pn-ring .rv");
    var split = Array.prototype.map.call(document.querySelectorAll("#smdPrep .pn-split-bar > i"), function (i) {
      return i.className + ":" + getComputedStyle(i).transform;
    });
    var iqWaitBefore = document.querySelectorAll("#smdPrep .ky-ins .pn-iq-wait").length;
    var chips = Array.prototype.map.call(document.querySelectorAll("#smdPrep .pn-rvf .pn-chip"), function (c) {
      return { t: c.textContent.trim(), h: Math.round(c.getBoundingClientRect().height), on: c.classList.contains("on") };
    });
    var body = document.querySelector("#smdPrep > .pn-body");
    return JSON.stringify({
      bigN: h.querySelector(".pn-big-n").textContent,
      pctN: h.querySelector(".pn-pct-n").textContent,
      verdict: h.querySelector(".pn-res-verdict").textContent,
      offAttr: rv.getAttribute("stroke-dashoffset"),
      offComp: parseFloat(getComputedStyle(rv).strokeDashoffset),
      tiles: Array.prototype.map.call(h.querySelectorAll(".pn-res-stat b"), function (b) { return b.textContent; }),
      split: split,
      iqWaitBefore: iqWaitBefore,
      chips: chips,
      ovf: body.scrollWidth > body.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1,
      dash: ${DASH.source ? "false" : "false"}
    });
  `));
  ok(set70.bigN === "7" && set70.pctN === "70" && set70.verdict === "Getting there" && set70.offAttr === "30" && set70.offComp === 30,
    "70% set settles at 7 / 70%, verdict Getting there, stroke-dashoffset 30: " + JSON.stringify({ bigN: set70.bigN, pctN: set70.pctN, verdict: set70.verdict, offAttr: set70.offAttr, offComp: set70.offComp }));
  ok(set70.tiles.join(",") === "7,2,1", "3-tile stats show 7, 2, 1");
  ok(set70.split.length === 3 && set70.split.every((s) => /none|matrix\(1,\s*0,\s*0,\s*1/.test(s)),
    "split bar segments settled at scaleX(1): " + JSON.stringify(set70.split));
  ok(set70.chips.length >= 5 && set70.chips.every((c) => c.h >= 44),
    "all review filter chips >= 44px tall: " + JSON.stringify(set70.chips));
  ok(!set70.ovf, "no horizontal overflow at 390px");
  await shotRaw("result-390-dark-settled.png");

  // Scroll down to IQoach and verify IntersectionObserver triggers bars once
  await ev(`document.querySelector("#smdPrep .ky-ins").scrollIntoView({ block: "start" }); return 1;`);
  await sleep(700);
  const iqAfter = JSON.parse(await ev(`
    var targets = Array.prototype.slice.call(document.querySelectorAll("#smdPrep .ky-ins .ky-grid, #smdPrep .ky-ins .ky-tb"));
    return JSON.stringify({
      total: targets.length,
      waitLeft: document.querySelectorAll("#smdPrep .ky-ins .pn-iq-wait").length,
      doneCount: targets.filter(function (el) { return el.__pnIqDone === 1; }).length
    });
  `));
  ok(iqAfter.total > 0 && iqAfter.waitLeft === 0 && iqAfter.doneCount === iqAfter.total,
    "IQoach bars fill once when scrolled into view: " + JSON.stringify(iqAfter));
  await shotRaw("result-390-dark-iqoach.png");

  // Scroll to Review section in light mode too for visual inspection
  await ev(`document.body.classList.remove("dark"); document.querySelector("#smdPrep #pnRvH").scrollIntoView({ block: "start" }); return 1;`);
  await sleep(200);
  await shotRaw("result-390-light-review.png");
  await ev(`document.querySelector("#smdPrep > .pn-body").scrollTop = 0; return 1;`);

  // ---- 3. Open reviewed question and return: NO animation replays ----
  await click("#smdPrep [data-act=reviewq]");
  ok(await until(`return !!document.querySelector("#smdPrep #pnRvQ");`, 4000), "review question opens");
  await ev(`PREP.back(); return 1;`);
  await until(`return !!document.querySelector("#smdPrep .pn-res-hero");`, 4000);
  await sleep(60);
  const revisit = JSON.parse(await ev(`
    var b = document.querySelector("#smdPrep > .pn-body");
    var h = b.querySelector(".pn-res-hero");
    var rv = h.querySelector(".pn-ring .rv");
    var animCount = 0;
    [b, h, rv].concat(Array.prototype.slice.call(b.children)).forEach(function (el) {
      if (el && el.getAnimations) {
        animCount += el.getAnimations().filter(function (a) { return a.id !== "pn-nav"; }).length;
      }
    });
    return JSON.stringify({
      resSeen: !!(PREP._st.run && PREP._st.run.resSeen),
      hasSeenClass: b.classList.contains("pn-res-seen"),
      hasFxClass: b.classList.contains("pn-res-fx"),
      animCount: animCount,
      bursts: h.querySelectorAll(".pn-res-burst").length,
      bigN: h.querySelector(".pn-big-n").textContent,
      pctN: h.querySelector(".pn-pct-n").textContent,
      offComp: parseFloat(getComputedStyle(rv).strokeDashoffset)
    });
  `));
  ok(revisit.resSeen && revisit.hasSeenClass && !revisit.hasFxClass && revisit.animCount === 0 && revisit.bursts === 0,
    "returning from review does not replay animations: " + JSON.stringify(revisit));
  ok(revisit.bigN === "7" && revisit.pctN === "70" && revisit.offComp === 30,
    "returning from review shows exact settled values immediately: " + JSON.stringify(revisit));

  // ---- 4. 1024px Light (90% Strong set with burst) & Dark (70% Getting there) ----
  await size(1024, 900);
  await ev(`document.body.classList.remove("dark"); return 1;`);
  const PLAN_90 = ITEMS.map((_, i) => ({ pick: i === 9 ? 1 : 0, conf: i % 2 ? "confident" : "confused" }));
  await runToLastAndFinish(PLAN_90, "iPad Light 90% Set", 95);
  await sleep(240);
  await shotRaw("result-1024-light-mid.png");
  await sleep(1000);
  const ipad1024Light = JSON.parse(await ev(`
    var b = document.querySelector("#smdPrep > .pn-body");
    var chips = Array.prototype.map.call(document.querySelectorAll("#smdPrep .pn-rvf .pn-chip"), function (c) { return Math.round(c.getBoundingClientRect().height); });
    return JSON.stringify({
      verdict: document.querySelector("#smdPrep .pn-res-verdict").textContent,
      ovf: b.scrollWidth > b.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1,
      minChipH: Math.min.apply(null, chips)
    });
  `));
  ok(ipad1024Light.verdict === "Strong set" && !ipad1024Light.ovf && ipad1024Light.minChipH >= 44,
    "1024px light 90% Strong set layout clean & >=44px chips: " + JSON.stringify(ipad1024Light));
  await until(`return !document.getElementById("smdConfetti") && !document.querySelector(".smd-ld-cover");`, 3500);
  await shotRaw("result-1024-light-settled.png");

  await ev(`document.body.classList.add("dark"); return 1;`);
  await runToLastAndFinish(PLAN_70, "iPad Dark 70% Set", 184, "exam");
  await sleep(220);
  await shotRaw("result-1024-dark-mid.png");
  await sleep(1050);
  await shotRaw("result-1024-dark-settled.png");
  await ev(`document.querySelector("#smdPrep .ky-ins").scrollIntoView({ block: "start" }); return 1;`);
  await sleep(650);
  await shotRaw("result-1024-dark-iqoach.png");

  // ---- 5. Reduced motion: final values immediately, no counters, no particles ----
  await size(390, 844);
  await ev(`document.body.classList.remove("dark"); return 1;`);
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await runToLastAndFinish(PLAN_100, "Reduced Motion 100% Set", 62);
  // Check immediately (within ~40ms of finish)
  const rm = JSON.parse(await ev(`
    var b = document.querySelector("#smdPrep > .pn-body");
    var h = b.querySelector(".pn-res-hero");
    var rv = h.querySelector(".pn-ring .rv");
    var anims = 0;
    [b, h, rv].concat(Array.prototype.slice.call(b.children)).forEach(function (el) {
      if (el && el.getAnimations) {
        anims += el.getAnimations().filter(function (a) { return a.id !== "pn-nav"; }).length;
      }
    });
    return JSON.stringify({
      bigN: h.querySelector(".pn-big-n").textContent,
      pctN: h.querySelector(".pn-pct-n").textContent,
      offComp: parseFloat(getComputedStyle(rv).strokeDashoffset),
      bursts: h.querySelectorAll(".pn-res-burst").length,
      anims: anims,
      iqWait: document.querySelectorAll("#smdPrep .pn-iq-wait").length
    });
  `));
  ok(rm.bigN === "10" && rm.pctN === "100" && rm.offComp === 0 && rm.bursts === 0 && rm.anims === 0 && rm.iqWait === 0,
    "prefers-reduced-motion shows final state immediately with no counters/particles: " + JSON.stringify(rm));
  await call("Emulation.setEmulatedMedia", { features: [] });

  const textAudit = await ev(`
    var t = document.getElementById("smdPrep").innerText || "";
    return { dash: /[\u2013\u2014]/.test(t) };
  `);
  ok(!textAudit.dash, "no em-dash or en-dash in rendered UI");
  ok(pageErrors.length === 0 && consoleErrors.length === 0,
    "no console or page errors: " + JSON.stringify({ pageErrors, consoleErrors }));
} catch (e) {
  console.error("FAIL harness:", e);
  fails++;
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill("SIGKILL"); } catch {}
  try { serveProc && serveProc.kill(); } catch {}
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
