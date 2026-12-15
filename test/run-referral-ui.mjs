/* Headless-browser UI test for Two-Sided Referral (referral.js, home.js, sidebar-redesign.js,
 * settings-ui.js, profile-setup.js, onboard-v2.js, prep-pro.js).
 *
 * USAGE: node test/run-referral-ui.mjs
 */
import { freePort } from "./free-port.mjs";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:" + (process.env.PORT || await freePort()) + "/").replace(/\/?$/, "/");
const PORT = +(process.env.CHROME_PORT || await freePort());
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/referral-chrome-" + PORT + "-" + Date.now();
const CHROME = process.env.CHROME_BIN || process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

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
  "--no-first-run", "--no-default-browser-check", "--disable-dev-shm-usage", "--disable-gpu", "--mute-audio",
], { stdio: ["ignore", "ignore", "pipe"] });
let chromeErr = "";
chrome.stderr.on("data", (d) => { chromeErr += d; });

let msgId = 1;
const pending = new Map();
let ws, sessionId;
const pageErrors = [];
const call = (m, p) => {
  const i = msgId++;
  return new Promise((r) => {
    pending.set(i, r);
    ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId }));
  });
};
const ev = async (e) => {
  const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return "ERR:"+String(x&&x.message||x)}})()`, returnByValue: true });
  return r.result && r.result.result ? r.result.result.value : undefined;
};
const until = async (e, ms = 12000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await ev(e) === true) return true;
    await sleep(120);
  }
  return false;
};
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

const BOOT_STUB = `
  window.__refCalls = [];
  window.__refState = {
    code: "ABCD2345",
    count: 2,
    daysEarned: 60,
    monthCount: 2,
    maxPerMonth: 10,
    rewardDays: 30,
    claimed: null,
    pendingCode: null,
    verified: { phone: false, clinician: false, ready: false }
  };
  var f0 = window.fetch;
  window.fetch = function (u, o) {
    var url = String((u && u.url) || u), m = (o && o.method) || "GET";
    if (url.indexOf("/api/referral") >= 0) {
      var path = url.split("/api/referral")[1] || "";
      var body = {};
      try { body = o && o.body ? JSON.parse(o.body) : {}; } catch (e) {}
      window.__refCalls.push({ method: m, path: path, body: body, hw: o && o.headers && o.headers["X-SMD-HW"], dev: o && o.headers && o.headers["X-SMD-Device"] });
      if (path === "/status" || path === "/code" || path === "") {
        return Promise.resolve(new Response(JSON.stringify(Object.assign({ ok: true }, window.__refState)), { status: 200, headers: { "Content-Type": "application/json" } }));
      }
      if (path === "/pending") {
        var pc = String(body.code || "").trim().toUpperCase();
        if (pc === "ABCD2345") return Promise.resolve(new Response(JSON.stringify({ ok: false, error: "self-referral" }), { status: 400 }));
        window.__refState.pendingCode = pc;
        return Promise.resolve(new Response(JSON.stringify({ ok: true, code: pc, pending: true }), { status: 200 }));
      }
      if (path === "/claim") {
        var cc = String(body.code || "").trim().toUpperCase();
        if (cc === "ABCD2345") return Promise.resolve(new Response(JSON.stringify({ ok: false, error: "self-referral" }), { status: 400 }));
        if (cc === "CAPREACH") return Promise.resolve(new Response(JSON.stringify({ ok: false, error: "referrer-cap-reached", cap: 10 }), { status: 429 }));
        if (!window.__refState.verified.ready) {
          return Promise.resolve(new Response(JSON.stringify({ ok: false, error: "verification-required", needsPhone: !window.__refState.verified.phone, needsClinician: !window.__refState.verified.clinician }), { status: 403 }));
        }
        if (window.__refState.claimed) {
          if (window.__refState.claimed.code === cc) {
            return Promise.resolve(new Response(JSON.stringify({ ok: true, already: true, code: cc, days: 30, rewardType: "pro" }), { status: 200 }));
          }
          return Promise.resolve(new Response(JSON.stringify({ ok: false, error: "already-claimed" }), { status: 409 }));
        }
        window.__refState.claimed = { code: cc, claimedAt: Date.now(), days: 30, rewardType: "pro" };
        window.__refState.pendingCode = null;
        return Promise.resolve(new Response(JSON.stringify({ ok: true, already: false, code: cc, days: 30, rewardType: "pro", referrerRewarded: true, refereeRewarded: true }), { status: 200 }));
      }
    }
    return f0.apply(this, arguments);
  };
`;

const CLEAN_AND_SIGNIN = `
  ["introPoster","splash","accountGate","introOverlay","smdBootSplash","pfSetupRoot","phvRoot"].forEach(function(k){var e=document.getElementById(k); if(e) e.remove();});
  var vg=document.getElementById("verifyGate"); if (vg) { vg.classList.add("hidden"); vg.style.display="none"; }
  if (window.SMD_ACCOUNT) SMD_ACCOUNT.profile = function () { return { signedIn: true, name: "Dr Asha Rao", email: "asha@hospital.in", picture: "" }; };
  localStorage.setItem("stewardmd_account", JSON.stringify({ type: "google", name: "Dr Asha Rao", email: "asha@hospital.in" }));
  window.SMD_loadFirebase = function (cb) { cb && cb(); };
  window.SMD_AUTH = { currentUser: { uid: "u_ref_test", getIdToken: function () { return Promise.resolve("tok"); } } };
  window.SMD_DB = {
    collection: function (col) {
      return {
        doc: function () {
          if (col === "doctorDirectory") {
            return { get: function () { return Promise.resolve({ exists: false }); }, set: function () { return Promise.resolve(); } };
          }
          return {
            collection: function () {
              return {
                doc: function () {
                  return {
                    get: function () { return Promise.resolve({ exists: true, data: function () { return { smdId: "SMD-TEST01", hospital: "AIIMS", degree: "MD", speciality: "Internal Medicine", phone: "9876543210", phoneVerifiedAt: 1, phoneVerifiedNumber: "9876543210" }; } }); },
                    set: function () { return Promise.resolve(); }
                  };
                }
              };
            }
          };
        }
      };
    }
  };
  if (window.SMD_VERIFY) { SMD_VERIFY.isVerified = function () { return Promise.resolve(true); }; SMD_VERIFY.isTrainee = function () { return Promise.resolve(false); }; }
  return 1;
`;

try {
  let ver, t = 0;
  while (t++ < 200) {
    try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); }
  }
  if (!ver) throw new Error("Chrome failed to start: " + chromeErr.slice(-800));
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === "Runtime.exceptionThrown") {
      const d = m.params.exceptionDetails;
      pageErrors.push((d.exception && d.exception.description) || d.text);
    }
  };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  sessionId = (await call("Target.attachToTarget", { targetId, flatten: true })).result.sessionId;
  await call("Runtime.enable", {});
  await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: BOOT_STUB });

  // ── 1. Flag OFF (default): zero visible UI, zero network calls ──
  await call("Page.navigate", { url: BASE + "?referral2=0" });   // default is ON (owner 2026-12-09): test OFF explicitly
  await until(`return typeof window.SMD_openProfile === "function" && typeof window.SMD_openSettings === "function" && typeof window.SMD_REFERRAL === "object";`, 30000);
  await sleep(400);
  await ev(CLEAN_AND_SIGNIN);
  await ev(`SMD_openProfile(); return 1;`);
  await sleep(400);
  ok(await ev(`return SMD_REFERRAL.enabled() === false;`) === true, "flag OFF (?referral2=0): smd_referral2 is false");
  ok(await ev(`return !document.getElementById("pfReferralCard");`) === true, "flag OFF: Profile has no referral card");
  ok(await ev(`return window.__refCalls.length === 0;`) === true, "flag OFF: zero /api/referral requests made");
  await ev(`document.getElementById("hvScrim") && document.getElementById("hvScrim").click(); SMD_openSettings(); return 1;`);
  await sleep(300);
  ok(await ev(`return !document.querySelector('#sbrSettings [data-sbr-act="invite"]');`) === true, "flag OFF: Settings has no Invite colleagues row");
  await ev(`var s=document.getElementById("sbrSettings"); if(s) s.remove(); return 1;`);
  await ev(`SMD_PROFILE_SETUP.open(false); return 1;`);
  await sleep(300);
  ok(await ev(`return !document.getElementById("pfsRefCode");`) === true, "flag OFF: profile-setup has no referral field");
  await ev(`SMD_PROFILE_SETUP.close(); return 1;`);

  // ── 2. Flag ON (?referral2=1): Profile card, copy fallback, Capacitor Share, error & claim states ──
  await call("Page.navigate", { url: BASE + "?referral2=1" });
  await until(`return typeof window.SMD_openProfile === "function" && typeof window.SMD_openSettings === "function" && typeof window.SMD_REFERRAL === "object";`, 30000);
  await sleep(400);
  await ev(CLEAN_AND_SIGNIN);

  // Stub clipboard in headless context so copy fallback is deterministically observable
  await ev(`
    window.__copied = "";
    try { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: function (s) { window.__copied = String(s); return Promise.resolve(); } } }); } catch (e) {}
    return 1;
  `);

  await ev(`SMD_openProfile(); return 1;`);
  await until(`return !!document.getElementById("refMyCode");`, 6000);
  ok(await ev(`return document.getElementById("refMyCode").textContent.trim() === "ABCD2345";`) === true, "flag ON: Profile shows personal code ABCD2345");
  ok(await ev(`return document.getElementById("refInviteCount").textContent.trim() === "2" && document.getElementById("refDaysEarned").textContent.trim() === "60";`) === true, "flag ON: Profile shows 2 verified invites and 60 days earned");

  // Layout, tap target >= 44px, input font-size >= 16px, zero horizontal overflow at 390px
  const metrics = await ev(`
    var sh = document.getElementById("hvSheet");
    var btn = document.querySelector("[data-ref-share]");
    var inp = document.getElementById("refCodeInput");
    var sub = document.querySelector("[data-ref-submit]");
    return {
      overflow: sh.scrollWidth > sh.clientWidth + 1,
      shareH: Math.round(btn.getBoundingClientRect().height),
      submitH: Math.round(sub.getBoundingClientRect().height),
      inpH: Math.round(inp.getBoundingClientRect().height),
      inpFont: parseFloat(getComputedStyle(inp).fontSize)
    };
  `);
  ok(metrics && !metrics.overflow, "390px layout: zero horizontal overflow in Profile referral card (" + JSON.stringify(metrics) + ")");
  ok(metrics && metrics.shareH >= 44 && metrics.submitH >= 44 && metrics.inpH >= 44, "tap targets >= 44px (" + JSON.stringify(metrics) + ")");
  ok(metrics && metrics.inpFont >= 16, "input font-size >= 16px (" + (metrics && metrics.inpFont) + "px)");

  // Copy fallback when Capacitor Share plugin is absent
  await ev(`document.querySelector("[data-ref-share]").click(); return 1;`);
  await sleep(150);
  ok(await ev(`return window.__copied === "ABCD2345";`) === true, "Share button falls back to copying code when Capacitor Share plugin is absent");

  // Capacitor Share plugin installed -> calls Share.share
  await ev(`
    window.__sharedPayload = null;
    window.Capacitor = { isNativePlatform: function(){return true;}, getPlatform: function(){return "ios";}, Plugins: { Share: { share: function(p){ window.__sharedPayload = p; return Promise.resolve({ activityType: "copy" }); } } } };
    SMD_openProfile(); return 1;
  `);
  await until(`return !!document.querySelector("[data-ref-share]");`, 6000);
  await ev(`document.querySelector("[data-ref-share]").click(); return 1;`);
  await sleep(150);
  ok(await ev(`return !!(window.__sharedPayload && window.__sharedPayload.text.indexOf("ABCD2345") >= 0);`) === true, "Share button uses Capacitor Share plugin when installed");
  await ev(`delete window.Capacitor; return 1;`);

  // Unverified user enters code -> saves pending
  await ev(`document.getElementById("refCodeInput").value = "WXYZ6789"; document.querySelector("[data-ref-submit]").click(); return 1;`);
  ok(await until(`return /Code saved: WXYZ6789/.test((document.getElementById("pfReferralCard")||{}).textContent||"");`, 5000), "unverified user entering code saves pending referral and shows verification prompt");

  // Auto-claim when verification events complete
  await ev(`window.__refState.verified = { phone: true, clinician: true, ready: true }; document.dispatchEvent(new CustomEvent("smd:clinician-verified")); return 1;`);
  ok(await until(`return /Invite reward claimed/.test((document.getElementById("pfReferralCard")||{}).textContent||"");`, 5000), "completing verification auto-claims pending referral and shows claimed state");

  // Error states (self-referral and monthly cap) on a fresh unverified/verified user without claimed state
  await ev(`window.__refState.claimed = null; window.__refState.pendingCode = null; window.__refState.verified = { phone: true, clinician: true, ready: true }; SMD_REFERRAL.invalidate(); SMD_openProfile(); return 1;`);
  await until(`return !!document.getElementById("refCodeInput");`, 5000);
  await ev(`document.getElementById("refCodeInput").value = "ABCD2345"; document.querySelector("[data-ref-submit]").click(); return 1;`);
  ok(await until(`return /own invite code/i.test((document.getElementById("refCardMsg")||{}).textContent||"");`, 5000), "self-referral shows clear inline error");
  await ev(`document.getElementById("refCodeInput").value = "CAPREACH"; document.querySelector("[data-ref-submit]").click(); return 1;`);
  ok(await until(`return /monthly invite limit/i.test((document.getElementById("refCardMsg")||{}).textContent||"");`, 5000), "monthly cap error shows clear inline error");

  // Dark + light mode check
  for (const dark of [true, false]) {
    await ev(`document.body.classList.toggle("dark", ${dark}); return 1;`);
    await sleep(100);
    const col = await ev(`var c=getComputedStyle(document.getElementById("refMyCode")).color, b=getComputedStyle(document.querySelector("[data-ref-share]")).backgroundColor; return !!(c && b);`);
    ok(col === true, `${dark ? "dark" : "light"} mode renders referral card tokens cleanly`);
  }

  // ── 3. Settings row & iOS push sheet ──
  await ev(`document.getElementById("hvScrim") && document.getElementById("hvScrim").click(); SMD_openSettings(); return 1;`);
  await sleep(300);
  ok(await ev(`return !!document.querySelector('#sbrSettings [data-sbr-act="invite"]');`) === true, "flag ON: Settings shows Invite colleagues row");
  await ev(`document.querySelector('#sbrSettings [data-sbr-act="invite"]').click(); return 1;`);
  await sleep(600);
  const pushed = await ev(`var sh=document.getElementById("hvSheet"); return { pushed: sh.classList.contains("sbr-pushed") && sh.classList.contains("on"), title: (sh.querySelector(".sbr-nav-t")||{}).textContent, card: !!document.getElementById("refSheetCard"), code: (document.getElementById("refMyCode")||{}).textContent };`);
  ok(pushed && pushed.pushed && pushed.title === "Invite colleagues" && pushed.card && pushed.code === "ABCD2345", "Settings Invite colleagues pushes dedicated sheet (" + JSON.stringify(pushed) + ")");
  await ev(`document.querySelector("#hvSheet .sbr-round-back").click(); return 1;`);
  await sleep(500);
  await ev(`document.querySelector("#sbrSettings [data-sset=close]").click(); return 1;`);
  await sleep(200);

  // ── 4. Onboarding code entry (profile-setup.js) ──
  await ev(`SMD_PROFILE_SETUP.open(false); return 1;`);
  await until(`return !!document.getElementById("pfsRefCode");`, 5000);
  ok(await ev(`return parseFloat(getComputedStyle(document.getElementById("pfsRefCode")).fontSize) >= 16;`) === true, "flag ON: profile-setup renders optional invite code field (>= 16px)");
  await ev(`SMD_PROFILE_SETUP.close(); return 1;`);

  // ── 4b. Onboarding v2 Step 3 referral card ──
  await ev(`
    window.__refState.claimed = null;
    window.__refState.pendingCode = null;
    window.__refState.verified = { phone: false, clinician: false, ready: false };
    SMD_REFERRAL.invalidate();
    if (window.SMD_OB2 && SMD_OB2.run) {
      window.__rf_ob = window.fetch;
      window.fetch = function (u, o) {
        var s = String((u && u.url) || u);
        if (s.indexOf("/api/onboarding/arm") >= 0) return Promise.resolve(new Response(JSON.stringify({ arm: "b", doneAt: null }), { status: 200 }));
        if (s.indexOf("/api/billing/status") >= 0) return Promise.resolve(new Response(JSON.stringify({ pro: false, reason: "unverified" }), { status: 200 }));
        if (s.indexOf("/api/billing/plans") >= 0) return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
        if (s.indexOf("/api/onboarding/") >= 0) return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
        return window.__rf_ob.apply(this, arguments);
      };
      localStorage.setItem("smd_onboard_v2", "1");
      localStorage.setItem("smd_ob2_state:u_ref_test", JSON.stringify({ v: 1, step: 3, role: "doctor", job: "abx", pain: "check", state: "Delhi", startedAt: Date.now() }));
      SMD_OB2.run();
    }
    return 1;
  `);
  await until(`return !!document.getElementById("ob2RefCode");`, 6000);
  const ob2Fs = await ev(`var el = document.getElementById("ob2RefCode"); return el ? parseFloat(getComputedStyle(el).fontSize) : -1;`);
  ok(ob2Fs >= 16, "flag ON: onboard-v2 Step 3 renders optional invite code input (>= 16px, got " + ob2Fs + ")");
  await ev(`document.getElementById("ob2RefCode").value = "OB2CODE9"; document.querySelector('#ob2Root [data-a="refapply"]').click(); return 1;`);
  ok(await until(`return /Code saved/i.test((document.getElementById("ob2RefMsg")||{}).textContent||"");`, 5000), "flag ON: onboard-v2 Step 3 Apply saves invite code");
  await ev(`var r=document.getElementById("ob2Root"); if(r) r.remove(); localStorage.removeItem("smd_onboard_v2"); localStorage.removeItem("smd_ob2_state:u_ref_test"); return 1;`);

  // ── 4c. PrepNucleus two-sided referral copy behind smd_referral2 ──
  await ev(`
    window.SMD_PREP_ONBOARD = false;
    window.SMD_PREP_SETUP = false;
    window.SMD_PREP_BASE = "/test/fixtures/prep/";
    window.SMD_PREP_BANK_API = "/test/fixtures/prep/api/";
    localStorage.removeItem("smd_prep_pro");
    if (window.PREP && PREP.open) PREP.open();
    return 1;
  `);
  await until(`return !!(window.PrepPro && window.PREP && PREP._host && document.getElementById("smdPrep"));`, 15000);
  await ev(`PrepPro.openPricing(); return 1;`);
  await until(`return !!document.getElementById("ppRef");`, 6000);
  ok(await ev(`return /invite code or StewardMD ID/i.test(document.getElementById("ppPricing").textContent) && /both you and your friend get 30 extra days/i.test(document.getElementById("ppPricing").textContent);`) === true, "flag ON: PrepNucleus pricing invites personal invite code or StewardMD ID for 30 extra days");
  await ev(`if (window.PREP && PREP.close) PREP.close(); return 1;`);

  // ── 5. Device headers sent to /api/referral ──
  ok(await ev(`return window.__refCalls.some(function(c){ return !!(c.dev || c.hw); });`) === true, "API calls include device header for anti-abuse check");

  ok(pageErrors.length === 0, "zero page runtime errors (" + JSON.stringify(pageErrors) + ")");
} finally {
  try { ws && ws.close(); } catch {}
  try { chrome.kill(); } catch {}
  try { serveProc && serveProc.kill(); } catch {}
}

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
