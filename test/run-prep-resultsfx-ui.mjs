/* PrepNucleus results screen v2 (resultsfx2) motion and visual polish verification in the REAL app.
 * Headless Chrome over CDP with touch. Checks:
 *  1. Segment count == question count with correct outcome colours (ok / no / skip) and no duplicate split/recap bars.
 *  2. Odometer rolls and settles on exact right-answer digits and %, with no card wrapper on the full-bleed hero.
 *  3. Reward strip XP delta, level, rank, level progress bar, level-up badge, and day streak match prep.js storage.
 *  4. Band celebrations: 90%+ one-shot 30-particle burst (<1.2 s, cleaned up); 100% shimmer sweep; <50% no particles + calm line.
 *  5. Tap-to-skip mid-reveal jumps immediately to settled final state.
 *  6. Opening a reviewed question ([data-act=reviewq]) and returning via PREP.back() does NOT replay animations or bursts.
 *  7. prefers-reduced-motion: reduce shows final state immediately with 0 WAAPI animations and 0 particles.
 *  8. Leaving the results screen mid-reveal leaves 0 active rAF callbacks and 0 rAF calls 3 s after leaving.
 *  9. Layout & a11y at 390px and 1024px (light & dark): >=44px review chips, no horizontal overflow, no em/en dashes, 0 console/page errors.
 * 10. Saves 0.4 s, 1.2 s, and settled screenshots at 390px and 1024px (light & dark) for 100%, 70%, and 30% sets,
 *     plus a 10-frame 2.4 s reveal sequence at 390px dark 70% into SHOTS (default ~/prep-data/add-az/shots-resultsfx2/).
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
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/prep-resultsfx2-chrome-" + PORT + "-" + Date.now();
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FIX = "/test/fixtures/prep/";
const SHOTS = process.env.SHOTS || join(os.homedir(), "prep-data", "add-az", "shots-resultsfx2");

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
  while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(50); }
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

// Plans: 100%, 70%, 30% (10 questions each). pick: 0 = right, 1 = wrong, -1 = skip.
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
const PLAN_30 = [
  { pick: 1, conf: "confident" },
  { pick: 0, conf: "confident" },
  { pick: 1, conf: "confused" },
  { pick: -1, conf: null },
  { pick: 0, conf: "guessing" },
  { pick: 1, conf: "confident" },
  { pick: 1, conf: "confused" },
  { pick: -1, conf: null },
  { pick: 0, conf: "confident" },
  { pick: 1, conf: "confused" }
];

function expectedStatuses(plan) {
  return plan.map((p) => (p.pick < 0 ? "skip" : p.pick === 0 ? "ok" : "no"));
}

// Starts a run of ITEMS, answers questions 0..8, sets elapsed time, finishes question 9,
// and returns the wall-clock timestamp immediately after result hero mounts.
async function runToLastAndFinish(plan, title, secsOffset, mode) {
  mode = mode || "study";
  await ev(`
    PREP._st.stack.length = 1;
    PREP._host.home();
    PREP._host.run(${JSON.stringify(ITEMS)}, ${JSON.stringify(mode)}, ${JSON.stringify(title)});
    return 1;
  `);
  await until(`return !!document.querySelector("#smdPrep .pn-q");`, 8000);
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
  const tStart = Date.now();
  await until(`return !!document.querySelector("#smdPrep .pn-res-hero");`, 4000);
  return tStart;
}

async function waitSince(tStart, targetMs) {
  const rem = targetMs - (Date.now() - tStart);
  if (rem > 0) await sleep(rem);
}

async function readSettledState() {
  const raw = await ev(`
    var body = document.querySelector("#smdPrep > .pn-body");
    var h = body.querySelector(".pn-res-hero");
    var segs = Array.prototype.slice.call(h.querySelectorAll(".pn-rseg"));
    var bgs = h.querySelectorAll(".pn-rseg-bg");
    var odoCols = Array.prototype.slice.call(h.querySelectorAll(".pn-odo-col"));
    var odoDigits = Array.prototype.map.call(h.querySelectorAll(".pn-odo-d"), function (d, idx) {
      var col = odoCols[idx];
      return {
        target: d.getAttribute("data-target"),
        opacity: getComputedStyle(d).opacity,
        transform: col ? col.style.transform : ""
      };
    });
    var store = JSON.parse(localStorage.getItem("smd_prep_v1") || "{}");
    var realXp = PREP._pure.xpOfStore(store);
    var realBand = PREP._pure.xpBand(realXp);
    var rew = body.querySelector(".pn-res-reward");
    var rewBar = rew ? rew.querySelector(".pn-rew-bar > i") : null;
    var rewXp = rew ? rew.querySelector("[data-reward-xp]") : null;
    var rewSk = rew ? rew.querySelector("[data-reward-streak]") : null;
    var rewTitle = rew ? rew.querySelector(".pn-rew-title") : null;
    var rewSub = rew ? rew.querySelector(".pn-rew-sub") : null;
    var rewLvlUp = rew ? rew.querySelector(".pn-rew-lvlup") : null;
    var r = PREP._st.run || {};
    var csOk = getComputedStyle(h.querySelector(".pn-rseg-ok") || h).stroke;
    var csNo = getComputedStyle(h.querySelector(".pn-rseg-no") || h).stroke;
    var csSk = getComputedStyle(h.querySelector(".pn-rseg-skip") || h).stroke;
    var chips = Array.prototype.map.call(document.querySelectorAll("#smdPrep .pn-rvf .pn-chip"), function (c) {
      return { t: c.textContent.trim(), h: Math.round(c.getBoundingClientRect().height) };
    });
    return JSON.stringify({
      hasSeen: body.classList.contains("pn-res-seen"),
      hasFx: body.classList.contains("pn-res-fx"),
      heroIsPanel: h.classList.contains("pn-panel"),
      heroWidth: Math.round(h.getBoundingClientRect().width),
      bodyWidth: Math.round(body.clientWidth),
      splitCount: body.querySelectorAll(".pn-split").length,
      recapCount: body.querySelectorAll(".pn-recap").length,
      bgCount: bgs.length,
      segCount: segs.length,
      segStates: segs.map(function (s) { return s.getAttribute("data-st"); }),
      segOffsets: segs.map(function (s) { return parseFloat(getComputedStyle(s).strokeDashoffset); }),
      segOpacities: segs.map(function (s) { return parseFloat(getComputedStyle(s).opacity); }),
      segColors: { ok: csOk, no: csNo, skip: csSk },
      odoDigits: odoDigits,
      bigN: h.querySelector(".pn-big-n").textContent,
      pctN: h.querySelector(".pn-pct-n").textContent,
      verdict: h.querySelector(".pn-res-verdict").textContent,
      sub: h.querySelector(".pn-res-sub").textContent,
      enc: (h.querySelector(".pn-res-enc") || {}).textContent || "",
      tiles: Array.prototype.map.call(h.querySelectorAll(".pn-res-stat b"), function (b) { return b.textContent; }),
      burstCount: h.querySelectorAll(".pn-res-burst").length,
      shimmerCount: h.querySelectorAll(".pn-res-shimmer").length,
      xp0: r.xp0,
      xp1: r.xp1,
      realXp: realXp,
      realBand: realBand,
      rewPresent: !!rew,
      rewTitle: rewTitle ? rewTitle.textContent : "",
      rewSub: rewSub ? rewSub.textContent : "",
      rewXpText: rewXp ? rewXp.textContent : "",
      rewXpVal: rewXp ? Number(rewXp.getAttribute("data-reward-xp")) : null,
      rewStreakVal: rewSk ? Number(rewSk.getAttribute("data-reward-streak")) : 0,
      rewLvlUp: !!rewLvlUp,
      rewBarTransform: rewBar ? getComputedStyle(rewBar).transform : "",
      daysCount: Object.keys(store.days || {}).length,
      chips: chips,
      ovf: body.scrollWidth > body.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1
    });
  `);
  if (typeof raw !== "string" || !raw.startsWith("{")) throw new Error("readSettledState eval failed: " + raw);
  return JSON.parse(raw);
}

function assertRewardMatchesStore(s, label) {
  const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  ok(s.xp1 === s.realXp, `${label}: run xp1 (${s.xp1}) equals prep.js store xpOfStore (${s.realXp})`);
  ok(s.rewPresent, `${label}: reward strip rendered from real store data`);
  ok(s.rewTitle === `Level ${s.realBand.lv} · ${s.realBand.rank}`,
    `${label}: reward level/rank matches store (${s.rewTitle})`);
  const expSub = `${fmt(s.realBand.xp - s.realBand.lo)} / ${fmt(s.realBand.hi - s.realBand.lo)} XP`;
  ok(s.rewSub === expSub, `${label}: reward XP progress text matches store (${s.rewSub} === ${expSub})`);
  const expEarned = Math.max(0, Math.round(s.xp1 - s.xp0));
  if (expEarned > 0) {
    ok(s.rewXpVal === expEarned && s.rewXpText === `+${expEarned} XP`,
      `${label}: earned XP badge matches delta (+${expEarned} XP)`);
  }
  if (s.daysCount > 0) {
    ok(s.rewStreakVal >= 1, `${label}: real day streak displayed (${s.rewStreakVal})`);
  }
  const m = /matrix\(([\d.-]+),/.exec(s.rewBarTransform);
  const actualScaleX = m ? parseFloat(m[1]) : (s.rewBarTransform === "none" ? 1 : NaN);
  ok(Math.abs(actualScaleX - s.realBand.p) < 0.02,
    `${label}: reward bar scaleX (${actualScaleX}) matches level progress (${s.realBand.p.toFixed(4)})`);
}

function assertSegmentsAndOdo(s, plan, expectedOk, expectedPct, label) {
  const expSt = expectedStatuses(plan);
  ok(s.segCount === ITEMS.length && s.bgCount === ITEMS.length,
    `${label}: segment count (${s.segCount}) == question count (${ITEMS.length})`);
  ok(JSON.stringify(s.segStates) === JSON.stringify(expSt),
    `${label}: segment outcome sequence matches answers (${s.segStates.join(",")})`);
  if (s.segStates.includes("ok") && s.segStates.includes("no")) {
    ok(s.segColors.ok !== s.segColors.no && s.segColors.no !== s.segColors.skip && s.segColors.ok !== s.segColors.skip,
      `${label}: segment colours distinct (${JSON.stringify(s.segColors)})`);
  }
  ok(s.segOffsets.every((o) => Math.abs(o) < 0.01) && s.segOpacities.every((o) => o === 1),
    `${label}: all segments settled at offset 0 and opacity 1`);
  const digits = String(expectedOk).split("");
  ok(s.bigN === String(expectedOk) && s.pctN === String(expectedPct) &&
     s.odoDigits.map((d) => d.target).join("") === digits.join("") &&
     s.odoDigits.every((d) => d.opacity === "1"),
    `${label}: odometer settled on ${expectedOk} (${expectedPct}%)`);
  ok(!s.heroIsPanel && s.heroWidth >= s.bodyWidth, `${label}: hero is full-bleed with no card wrapper`);
  ok(s.splitCount === 0 && s.recapCount === 0, `${label}: duplicate split bar and dashed recap removed`);
  ok(!/[!\u2013\u2014]/.test(s.verdict) && !/[\u{1F300}-\u{1FAFF}]/u.test(s.verdict),
    `${label}: calm verdict copy (${s.verdict})`);
  ok(!s.ovf && s.chips.every((c) => c.h >= 44), `${label}: no overflow and >=44px review chips`);
}

// Captures 0.4s, 1.2s, settled screenshots for a matrix case, optionally verifying mid-flight fx.
async function captureMatrixCase(w, h, theme, pctTag, plan, title, secs, mode, opts = {}) {
  await size(w, h);
  await ev(`document.body.classList.${theme === "dark" ? "add" : "remove"}("dark"); return 1;`);
  const t0 = await runToLastAndFinish(plan, title, secs, mode);

  await waitSince(t0, 400);
  if (opts.checkMid400) {
    const mid400 = JSON.parse(await ev(`
      var h = document.querySelector("#smdPrep .pn-res-hero");
      var segs = Array.prototype.slice.call(h.querySelectorAll(".pn-rseg"));
      return JSON.stringify({
        bigN: Number(h.querySelector(".pn-big-n").textContent),
        hiddenOrMoving: segs.filter(function (s) {
          return parseFloat(getComputedStyle(s).strokeDashoffset) > 0.02 || parseFloat(getComputedStyle(s).opacity) < 0.99;
        }).length
      });
    `));
    ok(mid400.hiddenOrMoving > 0, `${w} ${theme} ${pctTag}: segments still revealing sequentially at 0.4s (${mid400.hiddenOrMoving} pending)`);
  }
  await shotRaw(`result-${w}-${theme}-${pctTag}-0400ms.png`);

  await waitSince(t0, 1200);
  if (opts.checkBurstAt1200) {
    const burstSnap = JSON.parse(await ev(`
      var h = document.querySelector("#smdPrep .pn-res-hero");
      return JSON.stringify({
        dots: h.querySelectorAll(".pn-res-burst .pn-res-dot").length,
        shimmer: h.querySelectorAll(".pn-res-shimmer").length
      });
    `));
    ok(burstSnap.dots >= 24 && burstSnap.dots <= 40,
      `${w} ${theme} ${pctTag}: 90%+ particle burst active around 1.2s (${burstSnap.dots} dots)`);
    if (pctTag === "100") {
      ok(burstSnap.shimmer === 1, `${w} ${theme} ${pctTag}: 100% shimmer sweep active around 1.2s`);
    }
  }
  await shotRaw(`result-${w}-${theme}-${pctTag}-1200ms.png`);

  await waitSince(t0, 2500);
  await until(`return !document.getElementById("smdConfetti") && !document.querySelector("#smdCeleb .sc-card");`, 4500);
  await until(`return !document.querySelector("#smdPrep .pn-res-burst") && !document.querySelector("#smdPrep .pn-res-shimmer");`, 2000);
  const settled = await readSettledState();
  const expOk = plan.filter((p) => p.pick === 0).length;
  const expPct = Math.round(expOk * 100 / ITEMS.length);
  assertSegmentsAndOdo(settled, plan, expOk, expPct, `${w} ${theme} ${pctTag}`);
  assertRewardMatchesStore(settled, `${w} ${theme} ${pctTag}`);
  if (pctTag === "30") {
    ok(settled.burstCount === 0 && /Review the misses below/.test(settled.enc),
      `${w} ${theme} ${pctTag}: <50% set has no particles and shows calm encouraging line`);
  }
  await shotRaw(`result-${w}-${theme}-${pctTag}-settled.png`);
  return settled;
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
      (function () {
        var origRaf = window.requestAnimationFrame.bind(window);
        var origCancel = window.cancelAnimationFrame.bind(window);
        var live = {};
        window.__rafCalls = 0;
        window.__rafTrace = false;
        window.__rafStacks = [];
        window.__rafLiveCount = function () { return Object.keys(live).length; };
        window.requestAnimationFrame = function (cb) {
          window.__rafCalls++;
          if (window.__rafTrace) window.__rafStacks.push(String(new Error().stack || "").split("\\n").slice(1, 4).join(" | "));
          var id = origRaf(function (ts) {
            delete live[id];
            return cb(ts);
          });
          live[id] = 1;
          return id;
        };
        window.cancelAnimationFrame = function (id) {
          delete live[id];
          return origCancel(id);
        };
      })();
    `
  });

  await call("Page.navigate", { url: BASE + "?prep=1" });
  await until(`return !!(window.PREP && window.SMD_showHome);`, 30000);
  await ev(`["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`);
  await ev(`PREP.open(); return 1;`);
  const opened = await until(`return !!document.querySelector("#smdPrep .pn-home");`, 20000);
  ok(opened, "PrepNucleus opens");
  if (!opened) throw new Error("PrepNucleus did not open");
  await until(`return !document.querySelector(".smd-ld-cover");`, 6000);

  // ---- 1. 10-frame motion sequence over 2.4 s reveal at 390 dark 70% ----
  await size(390, 844);
  await ev(`document.body.classList.add("dark"); return 1;`);
  const seqStart = await runToLastAndFinish(PLAN_70, "Reveal Sequence 70%", 138, "exam");
  const frameTargets = [40, 280, 540, 800, 1060, 1320, 1580, 1840, 2100, 2400];
  for (let fi = 0; fi < frameTargets.length; fi++) {
    await waitSince(seqStart, frameTargets[fi]);
    const fn = `seq-390-dark-70-${String(fi + 1).padStart(2, "0")}.png`;
    await shotRaw(fn);
  }
  const seqSettled = await readSettledState();
  assertSegmentsAndOdo(seqSettled, PLAN_70, 7, 70, "390 dark sequence");
  assertRewardMatchesStore(seqSettled, "390 dark sequence");

  // ---- 2. Matrix screenshots: 390 & 1024, light & dark, 100% / 70% / 30% at 0.4s, 1.2s, settled ----
  await captureMatrixCase(390, 844, "light", "100", PLAN_100, "Perfect Anatomy Set", 125, "study", { checkMid400: true, checkBurstAt1200: true });
  await captureMatrixCase(390, 844, "light", "70", PLAN_70, "Mixed Anatomy Set", 142, "exam", { checkMid400: true });
  await captureMatrixCase(390, 844, "light", "30", PLAN_30, "Second Pass Set", 160, "exam", { checkMid400: true });

  await captureMatrixCase(390, 844, "dark", "100", PLAN_100, "Perfect Dark Set", 112, "study", { checkBurstAt1200: true });
  await captureMatrixCase(390, 844, "dark", "70", PLAN_70, "Mixed Dark Set", 142, "exam");
  await captureMatrixCase(390, 844, "dark", "30", PLAN_30, "Second Pass Dark Set", 175, "exam");

  // Scroll IQoach into view on 390 dark 30% to verify IntersectionObserver single-shot bars
  await ev(`document.querySelector("#smdPrep .ky-ins").scrollIntoView({ block: "start" }); return 1;`);
  await sleep(650);
  const iq390 = JSON.parse(await ev(`
    var targets = Array.prototype.slice.call(document.querySelectorAll("#smdPrep .ky-ins .ky-grid, #smdPrep .ky-ins .ky-tb"));
    return JSON.stringify({
      total: targets.length,
      waitLeft: document.querySelectorAll("#smdPrep .ky-ins .pn-iq-wait").length,
      doneCount: targets.filter(function (el) { return el.__pnIqDone === 1; }).length
    });
  `));
  ok(iq390.total > 0 && iq390.waitLeft === 0 && iq390.doneCount === iq390.total,
    "IQoach bars fill once when scrolled into view: " + JSON.stringify(iq390));
  await ev(`document.querySelector("#smdPrep > .pn-body").scrollTop = 0; return 1;`);

  await captureMatrixCase(1024, 900, "light", "100", PLAN_100, "iPad Light 100%", 95, "study", { checkBurstAt1200: true });
  await captureMatrixCase(1024, 900, "light", "70", PLAN_70, "iPad Light 70%", 118, "exam");
  await captureMatrixCase(1024, 900, "light", "30", PLAN_30, "iPad Light 30%", 152, "exam");

  await captureMatrixCase(1024, 900, "dark", "100", PLAN_100, "iPad Dark 100%", 104, "study", { checkBurstAt1200: true });
  await captureMatrixCase(1024, 900, "dark", "70", PLAN_70, "iPad Dark 70%", 134, "exam");
  await captureMatrixCase(1024, 900, "dark", "30", PLAN_30, "iPad Dark 30%", 168, "exam");

  // ---- 3. Level-up reward moment (seed store right below 100 XP threshold -> level 1 to level 2) ----
  await size(390, 844);
  await ev(`document.body.classList.remove("dark"); return 1;`);
  await ev(`
    var s = PREP._host.store();
    s.mod = { "ana-seed": { t: 50, ok: 42 } };
    PREP._host.save();
    return 1;
  `);
  const lvStart = await runToLastAndFinish(PLAN_70, "Level Up Set", 90, "exam");
  await waitSince(lvStart, 2500);
  const lvSettled = await readSettledState();
  ok(lvSettled.xp0 === 92 && lvSettled.xp1 === 109 && lvSettled.realBand.lv === 2 && lvSettled.rewLvlUp === true,
    "level-up crossing 100 XP shows Level 2 + Level up badge: " + JSON.stringify({ xp0: lvSettled.xp0, xp1: lvSettled.xp1, lv: lvSettled.realBand.lv, rewLvlUp: lvSettled.rewLvlUp }));
  assertRewardMatchesStore(lvSettled, "level-up");

  // ---- 4. Review question open and back: NO replay ----
  await click("#smdPrep [data-act=reviewq]");
  ok(await until(`return !!document.querySelector("#smdPrep #pnRvQ");`, 4000), "review question opens");
  await ev(`PREP.back(); return 1;`);
  await until(`return !!document.querySelector("#smdPrep .pn-res-hero");`, 4000);
  await sleep(60);
  const revisit = JSON.parse(await ev(`
    var b = document.querySelector("#smdPrep > .pn-body");
    var h = b.querySelector(".pn-res-hero");
    var segs = Array.prototype.slice.call(h.querySelectorAll(".pn-rseg"));
    var animCount = 0;
    [b, h].concat(segs).concat(Array.prototype.slice.call(b.children)).forEach(function (el) {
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
      segOffsets: segs.map(function (s) { return parseFloat(getComputedStyle(s).strokeDashoffset); })
    });
  `));
  ok(revisit.resSeen && revisit.hasSeenClass && !revisit.hasFxClass && revisit.animCount === 0 && revisit.bursts === 0,
    "returning from review does not replay animations: " + JSON.stringify(revisit));
  ok(revisit.bigN === "7" && revisit.pctN === "70" && revisit.segOffsets.every((o) => Math.abs(o) < 0.01),
    "returning from review keeps exact settled segments and odometer: " + JSON.stringify(revisit));

  // ---- 5. Tap-to-skip mid-reveal lands on final state immediately ----
  const skipStart = await runToLastAndFinish(PLAN_70, "Tap To Skip Set", 80, "exam");
  await waitSince(skipStart, 220);
  await click("#smdPrep .pn-res-hero");
  await sleep(30);
  const afterSkip = JSON.parse(await ev(`
    var b = document.querySelector("#smdPrep > .pn-body");
    var h = b.querySelector(".pn-res-hero");
    var segs = Array.prototype.slice.call(h.querySelectorAll(".pn-rseg"));
    var animCount = 0;
    [b, h].concat(segs).concat(Array.prototype.slice.call(b.children)).forEach(function (el) {
      if (el && el.getAnimations) {
        animCount += el.getAnimations().filter(function (a) { return a.id !== "pn-nav" && a.playState === "running"; }).length;
      }
    });
    return JSON.stringify({
      hasSeen: b.classList.contains("pn-res-seen"),
      hasFx: b.classList.contains("pn-res-fx"),
      bigN: h.querySelector(".pn-big-n").textContent,
      pctN: h.querySelector(".pn-pct-n").textContent,
      segOffsets: segs.map(function (s) { return parseFloat(getComputedStyle(s).strokeDashoffset); }),
      segOpacities: segs.map(function (s) { return parseFloat(getComputedStyle(s).opacity); }),
      bursts: h.querySelectorAll(".pn-res-burst").length,
      runningAnims: animCount
    });
  `));
  ok(afterSkip.hasSeen && !afterSkip.hasFx && afterSkip.bigN === "7" && afterSkip.pctN === "70" &&
     afterSkip.segOffsets.every((o) => Math.abs(o) < 0.01) && afterSkip.segOpacities.every((o) => o === 1) &&
     afterSkip.bursts === 0 && afterSkip.runningAnims === 0,
    "tap-to-skip lands immediately on settled final state: " + JSON.stringify(afterSkip));

  // ---- 6. Reduced motion: final state at once, no particles, no rolling digits ----
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await runToLastAndFinish(PLAN_100, "Reduced Motion 100% Set", 62, "exam");
  const rm = JSON.parse(await ev(`
    var b = document.querySelector("#smdPrep > .pn-body");
    var h = b.querySelector(".pn-res-hero");
    var segs = Array.prototype.slice.call(h.querySelectorAll(".pn-rseg"));
    var anims = 0;
    [b, h].concat(segs).concat(Array.prototype.slice.call(b.children)).forEach(function (el) {
      if (el && el.getAnimations) {
        anims += el.getAnimations().filter(function (a) { return a.id !== "pn-nav"; }).length;
      }
    });
    return JSON.stringify({
      bigN: h.querySelector(".pn-big-n").textContent,
      pctN: h.querySelector(".pn-pct-n").textContent,
      segOffsets: segs.map(function (s) { return parseFloat(getComputedStyle(s).strokeDashoffset); }),
      segOpacities: segs.map(function (s) { return parseFloat(getComputedStyle(s).opacity); }),
      bursts: h.querySelectorAll(".pn-res-burst").length,
      shimmer: h.querySelectorAll(".pn-res-shimmer").length,
      anims: anims,
      iqWait: document.querySelectorAll("#smdPrep .pn-iq-wait").length
    });
  `));
  ok(rm.bigN === "10" && rm.pctN === "100" && rm.segOffsets.every((o) => Math.abs(o) < 0.01) &&
     rm.segOpacities.every((o) => o === 1) && rm.bursts === 0 && rm.shimmer === 0 && rm.anims === 0 && rm.iqWait === 0,
    "prefers-reduced-motion shows final state immediately with 0 animations/particles: " + JSON.stringify(rm));
  await call("Emulation.setEmulatedMedia", { features: [] });

  // ---- 7. No rAF still running 3 s after leaving the results screen mid-reveal ----
  const rafStart = await runToLastAndFinish(PLAN_70, "rAF Cleanup Set", 70, "exam");
  await waitSince(rafStart, 220);
  await click("#smdPrep [data-act=donerun]");
  await until(`return !document.querySelector("#smdPrep .pn-res-hero");`, 4000);
  await sleep(3000);
  await ev(`window.__rafStacks = []; window.__rafTrace = true; return 1;`);
  const raf1 = await ev(`return JSON.stringify({ live: window.__rafLiveCount(), calls: window.__rafCalls });`).then(JSON.parse);
  await sleep(350);
  const raf2 = await ev(`window.__rafTrace = false; return JSON.stringify({ live: window.__rafLiveCount(), calls: window.__rafCalls, stacks: window.__rafStacks });`).then(JSON.parse);
  // Only frames scheduled from PrepNucleus code count; Home's own FAB scheduler (home.js) may tick once after navigation.
  const prepStacks = (raf2.stacks || []).filter((st) => /\/prep[\w-]*\.js/.test(st));
  ok(raf1.live === 0 && raf2.live === 0 && prepStacks.length === 0,
    "no rAF running 3 s after leaving results screen: " + JSON.stringify({ raf1, raf2 }));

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
