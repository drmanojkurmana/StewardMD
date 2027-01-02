/* PrepNucleus College Cohort client (prep-cohort.js) in the REAL app (headless Chrome over CDP),
 * against the fixture bank and a mocked /api/prep/cohort/* server via Fetch interception.
 *
 * Verifies:
 * - Flag smd_prep_cohort default OFF: prep-cohort.js is not loaded, no Home Batch card, zero /api/prep/cohort requests
 * - Flag ON (?cohort=1): guest, offline, verified-college join, unverified code join (validation + 404 + success)
 * - Answer tracking via prep.js record() -> noteAnswer() -> POST /api/prep/cohort/sync
 * - Weekly leaderboard with competition ties, short display names, zero emails/uids in DOM
 * - Hide / unhide visibility toggle, Home Batch card summary + mini preview, Leave confirmation sheet + Escape + Leave
 * - Accessibility & layout checks at 390px width in both dark and light modes: >=44px tap targets, >=16px inputs,
 *   labelled controls, zero horizontal overflow, zero em/en-dash, zero uncaught PrepNucleus errors.
 *
 * USAGE: node test/run-prep-cohort-ui.mjs   (CHROME=<path>; SHOTS=<dir> saves dark and light screenshots)
 */
import { spawn } from "node:child_process";
import { freePort } from "./free-port.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || await freePort()) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || await freePort());
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/prep-cohort-chrome-" + PORT + "-" + Date.now();
const CHROME = process.env.CHROME || (
  fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" :
  fs.existsSync("/opt/pw-browsers/chromium-1194/chrome-linux/chrome") ? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" :
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
);
const FIX = "/test/fixtures/prep/";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8997"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();

const chrome = spawn(CHROME, [
  "--headless=new", "--no-sandbox", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`,
  "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage", "--disable-gpu"
], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = "";
chrome.stderr.on("data", (d) => { chromeErr += d; });

/* ---- mocked /api/prep/cohort/* server ---- */
const S = {
  user: "asha", // "asha" (verified AIIMS) or "chitra" (unverified)
  joined: false,
  hidden: false,
  isAdmin: false,
  batch: null,
  calls: [],
  syncedDays: [],
  extraAnswered: 0,
  extraCorrect: 0,
};

function currentRows() {
  const myAns = 64 + S.extraAnswered;
  const myCor = 52 + S.extraCorrect;
  const myAcc = myAns > 0 ? Math.round((myCor / myAns) * 100) : null;
  const list = [
    { name: "Eshan V", answered: 120, accuracy: 85, streak: 6, isMe: false },
    { name: "Bilal K", answered: 80, accuracy: 75, streak: 3, isMe: false },
    { name: "Deepa N", answered: 80, accuracy: 75, streak: 3, isMe: false },
    { name: S.user === "asha" ? "Asha R" : "Chitra M", answered: myAns, accuracy: myAcc, streak: 4, isMe: true, hidden: S.hidden },
  ];
  const vis = list.filter((x) => !x.hidden).sort((a, b) => b.answered - a.answered || (b.accuracy || 0) - (a.accuracy || 0));
  let prev = null, rank = 0, myRank = null;
  const rows = vis.map((x, i) => {
    const k = `${x.answered}|${x.accuracy}|${x.streak}`;
    if (k !== prev) { rank = i + 1; prev = k; }
    if (x.isMe) myRank = rank;
    return { rank, name: x.name, answered: x.answered, accuracy: x.accuracy, streak: x.streak, ...(x.isMe ? { me: true } : {}) };
  });
  const mine = list.find((x) => x.isMe);
  const me = { rank: S.hidden ? null : myRank, name: mine.name, answered: mine.answered, accuracy: mine.accuracy, streak: mine.streak, hidden: S.hidden };
  return { rows, me, visibleCount: vis.length };
}

function cohortApi(method, path, body) {
  S.calls.push(method + " " + path);
  const elig = S.user === "asha"
    ? { verified: true, college: "AIIMS New Delhi", state: "Delhi" }
    : { verified: false, college: null, state: null };
  const disp = S.user === "asha" ? "Asha R" : "Chitra M";

  if (method === "GET" && (!path || path === "status")) {
    return [200, {
      joined: S.joined,
      eligible: elig,
      member: S.joined ? { displayName: disp, hidden: S.hidden, isAdmin: S.isAdmin, joinedAt: Date.now() - 3600e3 } : null,
      batch: S.joined ? { ...S.batch, ...(S.isAdmin ? { code: S.batch.code } : {}) } : null,
    }];
  }
  if (method === "POST" && (path === "join" || path === "create")) {
    if (body && body.code) {
      if (body.code !== "AHMS2345") return [404, { error: "not_found" }];
      S.joined = true; S.hidden = false; S.isAdmin = false;
      S.batch = { id: "b_aiims21", college: "AIIMS New Delhi", state: "Delhi", batchYear: "2021", label: "Batch 2021", memberCount: 4, code: "AHMS2345" };
    } else {
      if (!elig.verified) return [403, { error: "verified_college_required" }];
      if (!body || !body.batchYear) return [400, { error: "bad-batch-year" }];
      S.joined = true; S.hidden = false; S.isAdmin = true;
      S.batch = { id: "b_aiims21", college: elig.college, state: elig.state, batchYear: body.batchYear, label: body.label || ("Batch " + body.batchYear), memberCount: 4, code: "AHMS2345" };
    }
    if (Array.isArray(body && body.days)) S.syncedDays = body.days;
    return [200, {
      ok: true,
      batch: { id: S.batch.id, college: S.batch.college, state: S.batch.state, batchYear: S.batch.batchYear, label: S.batch.label, memberCount: S.batch.memberCount, ...(S.isAdmin ? { code: S.batch.code } : {}) },
      member: { displayName: disp, hidden: false, isAdmin: S.isAdmin, joinedAt: Date.now() },
    }];
  }
  if (method === "POST" && path === "sync") {
    if (!S.joined) return [403, { error: "not_joined" }];
    S.syncedDays = (body && body.days) || [];
    const todayRec = S.syncedDays[S.syncedDays.length - 1];
    if (todayRec) { S.extraAnswered = todayRec.answered; S.extraCorrect = todayRec.correct; }
    return [200, { ok: true, accepted: S.syncedDays.length, week: "2026-12-07" }];
  }
  if (method === "GET" && path === "board") {
    if (!S.joined) return [403, { error: "not_joined" }];
    const { rows, me, visibleCount } = currentRows();
    return [200, {
      week: "2026-12-07",
      today: "2026-12-09",
      batch: { id: S.batch.id, college: S.batch.college, state: S.batch.state, batchYear: S.batch.batchYear, label: S.batch.label, memberCount: S.batch.memberCount, visibleCount, ...(S.isAdmin ? { code: S.batch.code } : {}) },
      rows,
      me,
    }];
  }
  if (method === "POST" && path === "visibility") {
    if (!S.joined) return [403, { error: "not_joined" }];
    S.hidden = !!(body && body.hidden);
    return [200, { ok: true, hidden: S.hidden }];
  }
  if ((method === "POST" && path === "leave") || method === "DELETE") {
    S.joined = false; S.hidden = false; S.isAdmin = false; S.batch = null; S.extraAnswered = 0; S.extraCorrect = 0;
    return [200, { ok: true, left: true }];
  }
  return [404, { error: "not-found" }];
}

let msgId = 1;
const pending = new Map();
let ws, sessionId;
const errors = [];
const reqs = [];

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
  while (Date.now() - t0 < ms) { if (await ev(e) === true) return true; await sleep(100); }
  return false;
};
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const click = (sel) => ev(`var b=document.querySelector(${JSON.stringify(sel)}); if(!b) return "missing"; b.click(); return 1;`);

const shot = async (name) => {
  if (!process.env.SHOTS) return;
  fs.mkdirSync(process.env.SHOTS, { recursive: true });
  for (const mode of ["dark", "light"]) {
    await ev(`document.body.classList.toggle("dark", ${mode === "dark"}); return 1;`);
    await sleep(140);
    const r = await call("Page.captureScreenshot", { format: "png" });
    if (r.result) fs.writeFileSync(join(process.env.SHOTS, `cohort-${mode}-${name}.png`), Buffer.from(r.result.data, "base64"));
  }
  await ev(`document.body.classList.add("dark"); return 1;`);
};

const checkUiInBothThemes = async (label) => {
  for (const mode of ["dark", "light"]) {
    await ev(`document.body.classList.toggle("dark", ${mode === "dark"}); return 1;`);
    await sleep(80);
    const res = JSON.parse(await ev(`
      var root = document.getElementById("smdPrep");
      if (!root) return JSON.stringify({ err: "no root" });
      var body = root.querySelector(".pn-body");
      var overflow = body ? body.scrollWidth > body.clientWidth + 1 : false;
      var els = root.querySelectorAll(".pn-ch-home button, .pn-ch-body button, .pn-ch-body input, .pn-ch-body select, #pnChSheet button");
      var badTarget = [], badFont = [], unlabelled = [];
      for (var i = 0; i < els.length; i++) {
        var el = els[i], rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.height < 44) badTarget.push(el.tagName + ":" + rect.height.toFixed(1));
        if (el.tagName === "INPUT" || el.tagName === "SELECT") {
          var fs = parseFloat(getComputedStyle(el).fontSize);
          if (fs < 16) badFont.push(el.id + ":" + fs);
          var hasLbl = el.id && !!root.querySelector('label[for="' + el.id + '"]');
          if (!hasLbl && !el.getAttribute("aria-label")) unlabelled.push(el.id || el.name);
        }
      }
      var chText = "";
      var chNodes = root.querySelectorAll("#pnCohortHome, .pn-ch-body, #pnChSheet");
      for (var j = 0; j < chNodes.length; j++) chText += " " + chNodes[j].textContent;
      var hasDash = /[\u2013\u2014]/.test(chText);
      var hasEmail = /@example\.com|uid-/.test(chText);
      return JSON.stringify({ overflow: overflow, badTarget: badTarget, badFont: badFont, unlabelled: unlabelled, hasDash: hasDash, hasEmail: hasEmail });
    `));
    ok(!res.overflow, `${label} (${mode}): no horizontal overflow at 390px`);
    ok(!res.badTarget.length, `${label} (${mode}): all interactive targets >= 44px (${res.badTarget.join(",")})`);
    ok(!res.badFont.length, `${label} (${mode}): all inputs >= 16px (${res.badFont.join(",")})`);
    ok(!res.unlabelled.length, `${label} (${mode}): all form fields labelled (${res.unlabelled.join(",")})`);
    ok(!res.hasDash, `${label} (${mode}): zero em-dash or en-dash in UI text`);
    ok(!res.hasEmail, `${label} (${mode}): zero emails or uids in DOM`);
  }
  await ev(`document.body.classList.add("dark"); return 1;`);
};

const SIGN_IN_ASHA = `window.SMD_AUTH={currentUser:{uid:"uid-asha-secret-1",displayName:"Dr. Asha Kumari Rao",email:"asha.rao@example.com",getIdToken:function(){return Promise.resolve("tok-asha");}}}; return 1;`;
const SIGN_IN_CHITRA = `window.SMD_AUTH={currentUser:{uid:"uid-chitra-secret-3",displayName:"Chitra Menon",email:"chitra@example.com",getIdToken:function(){return Promise.resolve("tok-chitra");}}}; return 1;`;

try {
  let ver, t = 0;
  while (t++ < 300) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  if (!ver) throw new Error("Chrome did not start within 60 s: " + chromeErr.slice(-800));
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Network.requestWillBeSent") reqs.push(m.params.request.url);
    if (m.method === "Fetch.requestPaused") {
      const rq = m.params.request;
      const tail = (rq.url.split("/api/prep/cohort")[1] || "").replace(/^\/+/, "");
      let body = null; try { body = rq.postData ? JSON.parse(rq.postData) : null; } catch {}
      const auth = (rq.headers && (rq.headers.Authorization || rq.headers.authorization)) || "";
      const [code, json] = (auth === "Bearer tok-asha" || auth === "Bearer tok-chitra") ? cohortApi(rq.method, tail, body) : [401, { error: "sign-in-required" }];
      call("Fetch.fulfillRequest", {
        requestId: m.params.requestId,
        responseCode: code,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }],
        body: Buffer.from(JSON.stringify(json)).toString("base64"),
      });
    }
    if (m.method === "Runtime.exceptionThrown") {
      const d = m.params.exceptionDetails;
      if (/prep|PREP|cohort|COHORT/.test(JSON.stringify(d))) errors.push((d.exception && d.exception.description) || d.text);
    }
  };

  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true });
  sessionId = sid;
  await call("Runtime.enable", {}); await call("Network.enable", {}); await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.SMD_PREP_BANK_VER="v1"; window.SMD_PREP_PYQ_VER="v2"; window.SMD_PREP_BASE=${JSON.stringify(FIX)}; window.SMD_PREP_BANK_API=${JSON.stringify(FIX + "api/")}; window.SMD_PREP_FLAG_API=${JSON.stringify(FIX + "hidden.json")}; window.SMD_PREP_ONBOARD=false;`
  });
  await call("Fetch.enable", { patterns: [{ urlPattern: "*/api/prep/cohort*" }] });

  const clean = `["introPoster","splash","accountGate","introOverlay","smdBootSplash"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();}); return 1;`;
  const load = async (url) => {
    reqs.length = 0;
    await call("Page.navigate", { url });
    await until(`return !!(window.PREP && window.SMD_showHome);`, 30000);
    await ev(clean);
    await sleep(300);
  };
  const openPrep = async () => {
    await ev(`PREP.close(); PREP.open(); return 1;`);
    return until(`return !!document.querySelector("#smdPrep .pn-tile[data-s=anatomy] small") && /MCQs/.test(document.querySelector("#smdPrep .pn-tile[data-s=anatomy] small").textContent);`, 20000);
  };

  // ---- 1. Default flag OFF: prep-cohort not loaded, no Home card, zero cohort requests
  await load(BASE + "?prep=1&cohort=0");   // default is ON (owner 2026-12-09): test OFF explicitly
  await ev(`localStorage.removeItem("smd_prep_cohort"); localStorage.removeItem("smd_prep_v1"); indexedDB.deleteDatabase("prep-bank"); return 1;`);
  await ev(SIGN_IN_ASHA);
  ok(await openPrep(), "PrepNucleus opens with flag OFF");
  ok(await ev(`return !window.PREP_COHORT && !document.getElementById("pnCohortHome");`) === true, "flag OFF: prep-cohort.js not loaded and no Home Batch card");
  ok(!S.calls.length && !reqs.some((u) => /\/api\/prep\/cohort/.test(u)), "flag OFF: zero /api/prep/cohort requests");

  // ---- 2. Flag ON (?cohort=1): Guest + Offline states
  await load(BASE + "?prep=1&cohort=1");
  await ev(`window.SMD_AUTH={currentUser:null}; return 1;`);
  ok(await openPrep(), "PrepNucleus opens with ?cohort=1");
  ok(await until(`return !!window.PREP_COHORT && !!document.getElementById("pnCohortHome");`, 5000), "flag ON: Home Batch card renders");
  ok(await ev(`return /Sign in to join your college batch/.test(document.getElementById("pnCohortHome").textContent);`) === true, "guest: Home Batch card asks to sign in");
  await click("#pnCohortHome [data-act=ch-open]");
  ok(await until(`return /Sign in to join your batch/.test(document.querySelector("#smdPrep .pn-ch-body").textContent);`, 4000), "guest: Cohort screen explains opt-in and privacy");
  await checkUiInBothThemes("guest");

  // Offline check
  await call("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await ev(SIGN_IN_ASHA);
  await openPrep();
  ok(await ev(`return /Needs a connection/.test(document.getElementById("pnCohortHome").textContent);`) === true, "offline: Home Batch card shows offline message");
  await call("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

  // ---- 3. Verified college user (Asha) joins Batch 2021
  await openPrep();
  ok(await until(`return /AIIMS New Delhi/.test((document.getElementById("pnCohortHome")||{}).textContent||"");`, 5000), "verified user: Home card offers AIIMS New Delhi");
  await click("#pnCohortHome [data-act=ch-open]");
  ok(await until(`return !!document.querySelector("#chBatchYear") && /AIIMS New Delhi, Delhi/.test(document.querySelector("#smdPrep .pn-ch-body").textContent);`, 5000), "verified user: Join screen shows verified college and batch year selector");
  await checkUiInBothThemes("join-college");
  await shot("join-college");

  await ev(`document.getElementById("chBatchYear").value="2021"; return 1;`);
  await click('#smdPrep [data-cform="ch-join-college"] button[type=submit]');
  ok(await until(`return !!document.querySelector("#smdPrep .pn-ch-board") && /Batch 2021/.test(document.querySelector("#smdPrep .pn-ch-head").textContent);`, 5000), "verified join creates/joins Batch 2021 and loads leaderboard");
  ok(await ev(`return /AHMS2345/.test(document.querySelector("#smdPrep .pn-ch-share").textContent);`) === true, "batch admin sees shareable batch code AHMS2345");
  ok(await ev(`var ranks=Array.from(document.querySelectorAll("#smdPrep .pn-ch-board .pn-lb-r")).map(function(n){return n.textContent.trim();}).join(","); return ranks;`) === "1,2,2,4", "competition ranking ties render as 1, 2, 2, 4");
  ok(await ev(`return !!document.querySelector("#smdPrep .pn-ch-board .pn-lb.me") && /Asha R/.test(document.querySelector("#smdPrep .pn-ch-board .pn-lb.me").textContent);`) === true, "user row is highlighted as Asha R (no full surname/email)");
  await checkUiInBothThemes("board");
  await shot("board");

  // ---- 4. Answer tracking via record() -> noteAnswer() -> sync
  await ev(`PREP._host.record({ id:"q_coh_1", a:0, _s:"anatomy", _m:"ana-gametogenesis" }, 0, null); return 1;`);
  ok(await ev(`var st=PREP._host.store(); return !!(st.chd && Object.keys(st.chd).length);`) === true, "prep.js record() records answer into store.chd");
  ok(await (async () => {
    for (let i = 0; i < 40; i++) { if (S.calls.includes("POST sync")) return true; await sleep(150); }
    return false;
  })(), "debounced sync posts daily answered/correct counts to /api/prep/cohort/sync");
  ok(S.syncedDays.length >= 1 && S.syncedDays[S.syncedDays.length - 1].answered >= 1 && S.syncedDays[S.syncedDays.length - 1].correct >= 1, "sync payload contains answered & correct counts");

  // ---- 5. Hide / Unhide toggle
  await click("#smdPrep [data-act=ch-vis]");
  ok(await until(`return /Hidden from batchmates/.test((document.querySelector("#smdPrep .pn-ch-vis")||{}).textContent||"") && !document.querySelector("#smdPrep .pn-ch-board .pn-lb.me");`, 5000), "hide toggle hides user from board rows while keeping private summary");
  await shot("hidden");
  await click("#smdPrep [data-act=ch-vis]");
  ok(await until(`return !!document.querySelector("#smdPrep .pn-ch-board .pn-lb.me");`, 5000), "unhide restores user to board rows");

  // ---- 6. Home Batch card when joined
  await ev(`PREP.back(); return 1;`);
  ok(await until(`return !!document.querySelector("#pnCohortHome .pn-ch-hbtn") && !!document.querySelector("#pnCohortHome .pn-ch-mini");`, 5000), "Home Batch card shows summary stats and top-3 preview when joined");
  await ev(`var h=document.getElementById("pnCohortHome"); if(h) h.scrollIntoView({block:"center"}); var t=document.querySelector(".pn-toast"); if(t) t.remove(); return 1;`);
  await checkUiInBothThemes("home-joined");
  await shot("home-joined");

  // ---- 7. Leave batch confirmation sheet (Escape cancels, Leave confirms)
  await click("#pnCohortHome [data-act=ch-open]");
  await until(`return !!document.querySelector("#smdPrep [data-act=ch-leave-ask]");`, 5000);
  await click("#smdPrep [data-act=ch-leave-ask]");
  ok(await until(`return !!document.querySelector("#pnChSheet .pn-sheet");`, 4000), "Leave batch opens confirmation sheet");
  const activeAct = await ev(`return document.activeElement && (document.activeElement.getAttribute("data-act") || document.activeElement.tagName);`);
  ok(activeAct === "ch-leave-no", "safe button (Keep my spot) is focused first (got " + activeAct + ")");
  await checkUiInBothThemes("leave-sheet");
  await ev(`PREP.back(); return 1;`);
  ok(await until(`return !document.getElementById("pnChSheet");`, 3000) && S.joined, "back() closes Leave confirmation sheet without leaving");

  await click("#smdPrep [data-act=ch-leave-ask]");
  await until(`return !!document.querySelector("#pnChSheet [data-act=ch-leave-yes]");`, 3000);
  await click("#pnChSheet [data-act=ch-leave-yes]");
  ok(await until(`return !!document.querySelector("#chBatchYear");`, 5000) && !S.joined, "confirming Leave wipes membership and returns to join screen");

  // ---- 8. Unverified student (Chitra) joins via batch code (validation, 404, success)
  S.user = "chitra";
  S.joined = false;
  await ev(SIGN_IN_CHITRA);
  await openPrep();
  await click("#pnCohortHome [data-act=ch-open]");
  ok(await until(`return !!document.querySelector("#chCode") && !document.querySelector("#chBatchYear");`, 5000), "unverified user sees batch code join form only");
  await sleep(250);
  await ev(`document.getElementById("chCode").value="12"; return 1;`);
  await click('#smdPrep [data-cform="ch-join-code"] button[type=submit]');
  ok(await until(`return /6 to 12 character/.test((document.getElementById("chCodeMsg")||{}).textContent||"") && document.getElementById("chCode").getAttribute("aria-invalid")==="true";`, 3000), "short code triggers accessible inline validation");

  await ev(`document.getElementById("chCode").value="BAD99999"; return 1;`);
  await click('#smdPrep [data-cform="ch-join-code"] button[type=submit]');
  const badMsg = await (async () => {
    for (let i = 0; i < 40; i++) {
      const m = await ev(`return (document.getElementById("chCodeMsg")||{}).textContent||"";`);
      if (/No batch matches/.test(m)) return m;
      await sleep(100);
    }
    return await ev(`return "MSG:" + ((document.getElementById("chCodeMsg")||{}).textContent||"") + " ERR:" + JSON.stringify(PREP_COHORT._s.err) + " ST:" + JSON.stringify(PREP_COHORT._s.status);`);
  })();
  ok(/No batch matches that code/.test(badMsg), "unknown code shows 404 friendly error (" + badMsg + ")");

  await ev(`document.getElementById("chCode").value="AHMS2345"; return 1;`);
  await click('#smdPrep [data-cform="ch-join-code"] button[type=submit]');
  ok(await until(`return !!document.querySelector("#smdPrep .pn-ch-board") && /Chitra M/.test(document.querySelector("#smdPrep .pn-ch-board").textContent);`, 5000), "valid batch code joins Chitra M and shows board");
  ok(await ev(`return !document.querySelector("#smdPrep .pn-ch-share");`) === true, "non-admin member does not see admin invite code box");

  await ev(`PREP.close(); return 1;`);
  ok(!errors.length, "no uncaught PrepNucleus/cohort JS errors" + (errors.length ? ": " + errors.join(" | ") : ""));
} catch (e) {
  console.error(e);
  fails++;
} finally {
  try { ws && ws.close(); } catch {}
  chrome.kill("SIGKILL");
  if (serveProc) serveProc.kill();
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
