/* Real-browser test: admin console > User control (owner, 2026-10-08: "control users who just signed up,
 * see their profile, activate or deactivate, give any subscription, set limits for that account and see
 * usage by account"). Same harness as run-ota-admin-ui.mjs: a fake owner sign-in and fake API answers are
 * installed at document-start; the page is driven only by real clicks and typing.
 *   CHROME=<chrome> node test/run-userctl-admin-ui.mjs
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const BASE = (process.env.BASE || "http://localhost:8916/").replace(/\/?$/, "/");
const PORT = 9439, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/userctl-admin-chrome-" + Date.now();
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let fails = 0; const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fails++; };
let serveProc = null;
async function ensureServer() { try { await fetch(BASE); return; } catch {} const port = (BASE.match(/:(\d+)/) || [, "8916"])[1]; serveProc = spawn("node", [join(HERE, "serve.mjs"), ROOT, port], { stdio: "ignore" }); for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } } }
await ensureServer();
const chrome = spawn(CHROME, [...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, "--no-first-run", "--disable-gpu", "--mute-audio"], { stdio: "ignore" });
let msgId = 1; const pending = new Map(); let ws, sessionId;
const call = (m, p) => { const i = msgId++; return new Promise(r => { pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId })); }); };
const ev = async (e) => { const r = await call("Runtime.evaluate", { expression: `(function(){try{${e}}catch(x){return JSON.stringify({__err:String(x&&x.message||x)})}})()`, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
const J = async (e) => { const v = await ev(e); try { return JSON.parse(v); } catch { return v; } };
// This test environment DOES have outbound internet: the real Firebase SDK loads from gstatic.com and
// would overwrite our fake `window.firebase` the instant it does. Fail those two requests at the
// network layer so the fake stub (injected at document-start, before either script tag) survives —
// a CI run must never depend on Google's CDN being reachable, or on it NOT being reachable either.
function wireFetchBlock() {
  const orig = ws.onmessage;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Fetch.requestPaused") { call("Fetch.failRequest", { requestId: m.params.requestId, errorReason: "ConnectionRefused" }); return; }
    orig(e);
  };
}

const NOW = Date.now(), DAY = 86400000;
const USERS = [
  { uid: "u-new", email: "new.doc@gmail.com", name: "Asha Rao", phone: "", phoneVerified: false, provider: "google.com", signedUpAt: NOW - 3600e3, lastLoginAt: NOW, disabled: false, exists: true, status: "unverified", reviewReason: "", role: "", pro: false, proExp: null, freeWeekUntil: null },
  { uid: "u-pend", email: "sravani.ysn@gmail.com", name: "Sravani Yarrarapu", phone: "+919121974928", phoneVerified: true, provider: "google.com", signedUpAt: NOW - 2 * DAY, lastLoginAt: NOW - DAY, disabled: false, exists: true, status: "pending", reviewReason: "no_nmc_match", role: "doctor", pro: false, proExp: null, freeWeekUntil: NOW + 5 * DAY },
];
const DETAIL = { ok: true, account: USERS[1], claims: { provUntil: NOW + 5 * DAY, phoneVerified: true }, lifecycle: { firstSeen: NOW - 2 * DAY },
  profile: { name: "Sravani Yarrarapu", phone: "+919121974928", hospital: "Gandhi Medical College", degree: "MBBS", smdId: "SMD-MAVWWX" },
  verification: { status: "pending", reason: "no_nmc_match", role: "doctor", nameRead: "SIVA NAGA SRAVANI YARRARAPU", regNoRead: "100286", council: "Delhi Medical Council", confidence: 0.95, hasPhoto: true },
  plan: { tier: "free", tierExp: null, role: "physician", smdId: "SMD-MAVWWX", aiCapTokens: null, monthUsage: { used: 1200, cap: 50000 } },
  features: [{ key: "scribe_dictation", label: "MaiK Scribe clinical dictation", allowed: true, explicit: null }],
  limits: [{ id: "maik", label: "MaiK", defaultLimit: 50, limit: null }, { id: "research", label: "Evidence review", defaultLimit: 2, limit: null }],
  proTokens: { user: null, appWide: 20000, usedToday: 12000, effective: 20000 },
  usage: [{ day: "2026-10-08", req: 4, tokens: 5200, costInr: 0.42, byModule: { maik: 4 } }, { day: "2026-10-07", req: 1, tokens: 900, costInr: 0.05, byModule: { maik: 1 } }] };

const BOOT = `
  window.__sent = [];
  var USERS = ${JSON.stringify(USERS)}, DETAIL = ${JSON.stringify(DETAIL)};
  var FAKE_USER = { email: "owner@stewardmd.in", getIdToken: function () { return Promise.resolve("faketoken"); } };
  window.firebase = { initializeApp: function () {}, auth: function () { return { currentUser: FAKE_USER, onAuthStateChanged: function (cb) { cb(FAKE_USER); }, signOut: function () {} }; } };
  window.firebase.auth.GoogleAuthProvider = function () {};
  var realFetch = window.fetch.bind(window);
  window.fetch = function (url, opts) {
    opts = opts || {}; var u = String(url);
    if (u.indexOf("/api/") !== 0) return realFetch(url, opts);
    window.__sent.push({ url: u, method: opts.method || "GET", body: opts.body || null });
    var body = { ok: true };
    if (u.indexOf("/api/ai/admin/users-recent") === 0) {
      var p = new URL(u, location.origin).searchParams, f = p.get("filter"), q = (p.get("q") || "").toLowerCase();
      var list = USERS.filter(function (x) { return (f === "all" || !f || (f === "pending" && x.status === "pending")) && (!q || (x.email + x.name + x.phone).toLowerCase().indexOf(q) >= 0); });
      body = { ok: true, days: +p.get("days"), counts: { total: 2, today: 1, week: 2 }, users: list };
    } else if (u.indexOf("/api/ai/admin/user-detail") === 0) body = window.__detailErr ? Object.assign({}, DETAIL, { profile: {}, errors: { profile: "fs_get 403" } }) : DETAIL;
    else if (u.indexOf("/api/ai/admin/pro-tokens") === 0) { var pb = opts.body ? JSON.parse(opts.body) : null; if (pb) window.__pt = pb.tokens === "" ? null : +pb.tokens; body = { ok: true, tokens: window.__pt == null ? null : window.__pt, default: 20000, effective: window.__pt == null ? 20000 : window.__pt }; }
    else if (u.indexOf("/api/entitlements/admin/prep-status") === 0) body = { ok: true, uid: "u-pend", prepPro: window.__prep || { active: false, until: null, source: null } };
    else if (u.indexOf("/api/entitlements/admin/prep-grant") === 0) { window.__prep = { active: true, until: ${NOW} + 365 * ${DAY}, source: "admin", grant: { until: ${NOW} + 365 * ${DAY}, source: "admin" } }; body = { ok: true, uid: "u-pend", prepPro: window.__prep }; }
    else if (u.indexOf("/api/entitlements/admin/prep-revoke") === 0) { window.__prep = { active: false, until: null, source: null }; body = { ok: true, uid: "u-pend", removed: true, prepPro: window.__prep }; }
    else if (u.indexOf("/api/billing/coupon/list") === 0) body = { coupons: [{ code: "GMCPREP26", type: "prep", months: 12, studentsOnly: true, redeemedBy: ["a"], maxRedemptions: 100, note: "GMC batch", createdAt: 1 }, { code: "HOSPPRO", type: "pro", months: 12, redeemedBy: [], createdAt: 0 }] };
    else if (u.indexOf("/api/billing/coupon/create") === 0) body = { ok: true, coupon: Object.assign({ code: "NEWCODE" }, JSON.parse(opts.body || "{}")) };
    else if (u.indexOf("/api/ai/admin/model") === 0) body = { model: null, effective: "gemini-3.1-flash-lite", allowed: ["gemini-3.1-flash-lite"], rates: { "gemini-3.1-flash-lite": { in: 0.024, out: 0.144 } } };
    else if (u.indexOf("/api/entitlements/admin/set-budget") === 0 && window.__failBudget) return Promise.resolve(new Response(JSON.stringify({ ok: false, error: "fs_commit", status: 403, detail: "PERMISSION_DENIED: Missing or insufficient permissions." }), { status: 500, headers: { "Content-Type": "application/json" } }));
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } }));
  };
  window.confirm = function () { return true; };
`;

try {
  let ver, t = 0; while (t++ < 60) { try { ver = await (await fetch(`http://localhost:${PORT}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true }); sessionId = sid;
  await call("Runtime.enable", {}); await call("Page.enable", {});
  await call("Fetch.enable", { patterns: [{ urlPattern: "https://www.gstatic.com/firebasejs/*" }] });
  wireFetchBlock();
  await call("Emulation.setDeviceMetricsOverride", { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
  await call("Page.addScriptToEvaluateOnNewDocument", { source: BOOT });
  await call("Page.navigate", { url: BASE + "admin/index.html" });
  let ready = false;
  for (let i = 0; i < 90; i++) { await sleep(300); if (await ev(`return !!document.getElementById("nav")`) === true) { ready = true; break; } }
  if (!ready) throw new Error("admin console did not load");
  await sleep(400);
  const sent = () => J(`return JSON.stringify(window.__sent.map(function (s) { return s.method + " " + s.url + (s.body ? " " + s.body : ""); }))`);

  await ev(`window.__sent = []; document.querySelector('[data-p="userctl"]').click(); return 1;`); await sleep(500);
  const list = await J(`return JSON.stringify({ rows: document.querySelectorAll("#ucList .uc-row").length, first: (document.querySelector("#ucList .uc-row .nm")||{}).textContent, today: document.getElementById("ucToday").textContent, tags: (document.querySelectorAll("#ucList .uc-row")[1]||{}).textContent })`);
  ok(list.rows === 2 && list.first === "Asha Rao", `opening User control lists the newest sign-ups first (${JSON.stringify(list)})`);
  ok(list.today === "1", "signed up today is counted");
  ok(/Needs review/.test(list.tags) && /Free week/.test(list.tags) && /Not found on the national register/.test(list.tags), "a row says it needs review, why, and that the free week is on");

  await ev(`document.querySelector('[data-ucf="pending"]').click(); return 1;`); await sleep(400);
  ok((await sent()).some((s) => /users-recent\?days=30&filter=pending/.test(s)), "Needs review filter asks the server for pending accounts");
  ok(await ev(`return document.querySelectorAll("#ucList .uc-row").length`) === 1, "and shows only those");

  await ev(`document.querySelector("#ucList .uc-row").click(); return 1;`); await sleep(500);
  const det = await ev(`return document.getElementById("ucDetail").innerText`);
  ok(/Sravani Yarrarapu/.test(det) && /SMD-MAVWWX/.test(det) && /Gandhi Medical College/.test(det), "the detail shows the profile and StewardMD ID");
  ok(/SIVA NAGA SRAVANI YARRARAPU/.test(det) && /100286/.test(det) && /Delhi Medical Council/.test(det), "and what was read off the certificate");
  ok(/Questions/.test(det) && /Rs 0\.47/.test(det.replace(/\s+/g, " ")), "and 7-day usage with a total cost");
  ok(await ev(`return !!document.querySelector('#ucDetail a[href^="https://wa.me/919121974928"]')`), "WhatsApp link to the doctor");

  const act = async (js, re, label) => { await ev(`window.__sent = []; ${js}; return 1;`); await sleep(500); const s = await sent(); ok(s.some((x) => re.test(x)), label + " " + JSON.stringify(s.filter((x) => x.indexOf("POST") === 0))); };
  await act(`document.querySelector('#ucDetail [data-uv="approve"]').click()`, /POST \/api\/verifications\/approve \{"uid":"u-pend","regNo":"100286"\}/, "Approve calls the verification approve with the number read");
  await act(`document.querySelector('#ucDetail [data-ua="disable"]').click()`, /POST \/api\/ai\/admin\/user-action \{"uid":"u-pend","email":"sravani\.ysn@gmail\.com","action":"disable"\}/, "Deactivate sign-in");
  await act(`document.getElementById("ucTier").value="ultimate"; document.getElementById("ucDur").value="forever"; document.getElementById("ucGive").click()`, /POST \/api\/entitlements\/admin\/set-plan \{"uid":"u-pend","tier":"ultimate","forever":true\}/, "Give plan: Ultimate with no end date");
  await act(`var s=document.querySelector('#ucDetail [data-ff="scribe_dictation"]'); s.value="off"; s.dispatchEvent(new Event("change"))`, /set-flag \{"uid":"u-pend","feature":"scribe_dictation","enabled":false\}/, "Turn a feature off for this account");
  await act(`var i=document.querySelector('#ucDetail [data-ul="maik"]'); i.value="20"; i.dispatchEvent(new Event("change"))`, /user-limit \{"email":"sravani\.ysn@gmail\.com","module":"maik","limit":20\}/, "Set this account's MaiK daily limit");
  await act(`document.getElementById("ucBudget").value="80000"; document.getElementById("ucBudgetSave").click()`, /set-budget \{"uid":"u-pend","tokens":80000\}/, "Set this account's monthly AI budget");
  // Pro daily MaiK tokens for this account (owner, 2026-10-10)
  ok(/MaiK tokens per day \(Pro\)/.test(await ev(`return document.getElementById("ucDetail").innerText`)), "the account shows its Pro daily MaiK tokens control");
  ok(/Today: 12,000 of 20,000 \(app-wide\)/.test(await ev(`return document.getElementById("ucDetail").innerText`)), "with today's use against the app-wide allowance");
  await act(`document.getElementById("ucProTok").value="60000"; document.getElementById("ucProTokSave").click()`, /POST \/api\/ai\/admin\/user-tokens \{"email":"sravani\.ysn@gmail\.com","tokens":60000\}/, "Raise this account's daily MaiK tokens");
  await act(`document.getElementById("ucProTokUnl").click()`, /user-tokens \{"email":"sravani\.ysn@gmail\.com","tokens":"unlimited"\}/, "Unlimited for this account");
  // PrepNucleus Pro without payment (owner, 2026-12-04)
  ok(/PrepNucleus Pro/.test(await ev(`return document.getElementById("ucDetail").innerText`)) && /Not active\./.test(await ev(`return document.getElementById("ucPrepNow").textContent`)), "the account shows its PrepNucleus status");
  ok(await ev(`return document.getElementById("ucPrepRev").style.display==="none"`), "no Remove button without a free grant");
  await act(`document.getElementById("ucPrepDur").value="365"; document.getElementById("ucPrepNote").value="student scholarship"; document.getElementById("ucPrepGive").click()`, /POST \/api\/entitlements\/admin\/prep-grant \{"uid":"u-pend","note":"student scholarship","days":365\}/, "Give PrepNucleus Pro for a year, no payment");
  ok(/Active until .* given by admin/.test(await ev(`return document.getElementById("ucPrepNow").textContent`)) && await ev(`return document.getElementById("ucPrepRev").style.display===""`), "status updates and Remove appears");
  await act(`document.getElementById("ucPrepDur").value="forever"; document.getElementById("ucPrepGive").click()`, /prep-grant \{"uid":"u-pend","note":"student scholarship","forever":true\}/, "Give PrepNucleus Pro with no end date");
  await ev(`window.__confirm = window.confirm; window.confirm = function(){ return true; }; return 1;`);
  await act(`document.getElementById("ucPrepRev").click()`, /POST \/api\/entitlements\/admin\/prep-revoke \{"uid":"u-pend"\}/, "Remove free PrepNucleus access");
  ok(/Not active\./.test(await ev(`return document.getElementById("ucPrepNow").textContent`)), "and the status says so");
  // A failed change says WHY (owner, 2026-10-09: the pane showed only "Failed: 500").
  await ev(`window.__failBudget = true; document.getElementById("ucBudget").value="5000"; document.getElementById("ucBudgetSave").click(); return 1;`); await sleep(500);
  const fm = await ev(`return document.getElementById("ucActMsg").textContent`);
  ok(/fs_commit/.test(fm) && /403/.test(fm) && /PERMISSION_DENIED/.test(fm), "a failed change shows the server's reason: " + fm);
  // A part that could not be read is named, never shown as "not filled in".
  await ev(`window.__detailErr = true; document.querySelector("#ucList .uc-row").click(); return 1;`); await sleep(600);
  const dt = await ev(`return document.getElementById("ucDetail").innerText`);
  ok(/Could not read: profile \(fs_get 403\)/.test(dt) && !/Profile not filled in yet/.test(dt), "an unreadable profile is reported, not shown as empty");
  ok(!/—/.test(await ev(`return document.getElementById("pane-userctl").innerText`)), "no em dash on the pane");
  // Coupons: a PrepNucleus code, students only (owner, 2026-12-04)
  await ev(`document.querySelector('[data-p="pro"]').click(); return 1;`); await sleep(500);
  await ev(`document.getElementById("cpnReload").click(); return 1;`); await sleep(400);
  const cl = await ev(`return document.getElementById("cpnList").innerText`);
  ok(/GMCPREP26/.test(cl) && /PrepNucleus Pro, 12mo, students only/.test(cl) && /Pro, 12mo/.test(cl), "coupon list says what each code unlocks: " + cl.replace(/\s+/g, " ").slice(0, 160));
  ok(await ev(`return document.getElementById("cpnStuWrap").style.display==="none"`), "students-only choice hidden for a Pro code");
  await ev(`var k=document.getElementById("cpnKind"); k.value="prep"; k.dispatchEvent(new Event("change")); return 1;`);
  ok(await ev(`return document.getElementById("cpnStuWrap").style.display==="" && document.getElementById("cpnFoundOpt").disabled`), "PrepNucleus code: students-only shown, Founding offer not allowed");
  await act(`document.getElementById("cpnStu").value="1"; document.getElementById("cpnDur").value="months:6"; document.getElementById("cpnMax").value="200"; document.getElementById("cpnNote").value="GMC 2026 batch"; document.getElementById("cpnCreate").click()`,
    /POST \/api\/billing\/coupon\/create \{"note":"GMC 2026 batch","maxRedemptions":200,"type":"prep","studentsOnly":true,"months":6\}/, "Create a 6-month PrepNucleus code for students");
  // AI control: the app-wide Pro allowance, with what it costs on the live model
  await ev(`document.querySelector('[data-p="aictl"]').click(); return 1;`); await sleep(700);
  ok(/Now 20,000 a day/.test(await ev(`return document.getElementById("aicProTokCost").textContent`)), "AI control shows the Pro daily MaiK tokens now in force");
  await ev(`var i=document.getElementById("aicProTok"); i.value="60000"; i.dispatchEvent(new Event("input")); return 1;`);
  const cost = await ev(`return document.getElementById("aicProTokCost").textContent`);
  ok(/60,000 tokens on gemini-3\.1-flash-lite: about Rs 3\.6 a day typical, at most Rs 8\.6/.test(cost), "and what a new number would cost: " + cost);
  await act(`document.getElementById("aicProTokSave").click()`, /POST \/api\/ai\/admin\/pro-tokens \{"tokens":"60000"\}/, "Save the app-wide Pro allowance");
  ok(/Saved/.test(await ev(`return document.getElementById("aicProTokMsg").textContent`)) && /Now 60,000 a day/.test(await ev(`return document.getElementById("aicProTokCost").textContent`)), "saved and now in force");
  await ev(`document.querySelector("#ucDetail .uc-sec:nth-of-type(3)").scrollIntoView(); return 1;`); await sleep(200);
  await call("Page.captureScreenshot", { format: "png" }).then(async (r) => { const { writeFile } = await import("node:fs/promises"); await writeFile((process.env.OUT || "/tmp") + "/userctl.png", Buffer.from(r.result.data, "base64")); });
} catch (e) { console.log("❌ harness: " + e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); }
console.log(fails ? `\n${fails} FAILED` : "\nALL GREEN"); process.exit(fails ? 1 : 0);
