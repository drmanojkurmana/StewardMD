/* Real-browser test: admin console > ResearchMD (owner, 2027-01-01: "give full admin controls of research md
 * for maik tokens, plans activation"). Same harness as run-userctl-admin-ui.mjs: fake owner sign-in and fake
 * API answers at document-start; the page is driven by real clicks and typing.
 *   CHROME=<chrome> node test/run-rmd-admin-ui.mjs
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const BASE = (process.env.BASE || "http://localhost:8916/").replace(/\/?$/, "/");
const PORT = 9441, userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/rmd-admin-chrome-" + Date.now();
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
const OVERVIEW = { ok: true, on: false, source: "default",
  plans: { starter: { amount: 39900, credits: 2, mt: 150000, label: "Starter" }, researcher: { amount: 49900, credits: 2, mt: 250000, label: "Researcher" },
    publisher: { amount: 87900, credits: 10, mt: 600000, label: "Publisher" }, thesis: { amount: 299900, credits: 0, thesis: 1, mt: 1000000, label: "Thesis pass" } },
  included: { pro: { credits: 2, mt: 300000, label: "Resident Pro" }, physicianpro: { credits: 6, mt: 600000, label: "Clinician Pro" }, ultimate: { credits: 6, mt: 600000, label: "Ultimate" } } };
const USER = { ok: true, uid: "u-rmd-000000000000000001", email: "res.doc@gmail.com", plan: { rmdPlan: "researcher", rmdPlanExp: NOW + 20 * DAY, rmdThesisExp: null, tier: null },
  holding: [{ id: "plan", plan: "researcher", label: "Researcher", credits: 2, creditsLeft: 1, thesisLeft: 0, mtPerPeriod: 250000, periodEnd: NOW + 20 * DAY }],
  previewUsed: true, papers: [{ projectId: "p1", kind: "study", openUntil: NOW + 300 * DAY }], walletMt: 180000 };
const BOOT = `
  window.__sent = [];
  var OVERVIEW = ${JSON.stringify(OVERVIEW)}, USER = ${JSON.stringify(USER)};
  var FAKE_USER = { email: "owner@stewardmd.in", getIdToken: function () { return Promise.resolve("faketoken"); } };
  window.firebase = { initializeApp: function () {}, auth: function () { return { currentUser: FAKE_USER, onAuthStateChanged: function (cb) { cb(FAKE_USER); }, signOut: function () {} }; } };
  window.firebase.auth.GoogleAuthProvider = function () {};
  var realFetch = window.fetch.bind(window);
  window.__cfg = { flags: { RMD_MT_PUBLISHER: "700000" }, prices: {} };
  window.fetch = function (url, opts) {
    opts = opts || {}; var u = String(url);
    if (u.indexOf("/api/") !== 0) return realFetch(url, opts);
    window.__sent.push({ url: u, method: opts.method || "GET", body: opts.body || null });
    var body = { ok: true }, st = 200;
    if (u.indexOf("/api/billing/admin/config") === 0) {
      if (opts.body) { var b = JSON.parse(opts.body); ["flags","prices"].forEach(function (k) { Object.keys(b[k] || {}).forEach(function (x) { if (b[k][x] === "") delete window.__cfg[k][x]; else window.__cfg[k][x] = b[k][x]; }); });
        OVERVIEW.on = window.__cfg.flags.RMD_PLANS_ON === "1"; OVERVIEW.source = window.__cfg.flags.RMD_PLANS_ON != null ? "admin" : "default"; }
      body = { ok: true, cfg: window.__cfg };
    } else if (u.indexOf("/api/ai/admin/rmd-overview") === 0) body = OVERVIEW;
    else if (u.indexOf("/api/ai/admin/rmd-user") === 0) {
      if (u.indexOf("nobody") > 0) { st = 404; body = { ok: false, error: "not_found" }; }
      else if (opts.method === "POST") { var pb = JSON.parse(opts.body); body = pb.tokens === 7 ? { ok: false, error: "bad-tokens" } : { ok: true, view: USER }; if (!body.ok) st = 400; }
      else body = USER;
    }
    return Promise.resolve(new Response(JSON.stringify(body), { status: st, headers: { "Content-Type": "application/json" } }));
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

  await ev(`window.__sent = []; document.querySelector('[data-p="researchmd"]').click(); return 1;`); await sleep(600);
  const pane = await ev(`return document.getElementById("rmCfg").innerText`);
  ok(/Plans are OFF/.test(pane) && /deployed default/.test(pane), "the pane says plans are off and why: " + pane.slice(0, 60).replace(/\s+/g, " "));
  ok(/Starter/.test(pane) && /Thesis pass/.test(pane) && /Resident Pro/.test(pane) && /Clinician Pro/.test(pane), "every plan and included tier is listed");
  ok(await ev(`return document.querySelector('[data-rm="F:RMD_MT_PUBLISHER"]').value`) === "700000", "a saved MaiK Tokens override shows in its box");
  ok(await ev(`return document.querySelector('[data-rm="F:RMD_MT_STARTER"]').placeholder`) === "150000", "an empty box shows the default as its hint");

  await ev(`window.__sent = []; document.getElementById("rmOn").value="1"; document.querySelector('[data-rm="F:RMD_MT_STARTER"]').value="200,000"; document.querySelector('[data-rm="P:RMD_STARTER_MONTHLY"]').value="449"; document.querySelector('[data-rm="F:RMD_MT_PUBLISHER"]').value=""; document.getElementById("rmSave").click(); return 1;`); await sleep(700);
  const post = (await sent()).find((s) => s.indexOf("POST /api/billing/admin/config") === 0) || "";
  const pj = JSON.parse(post.slice(post.indexOf("{")) || "{}");
  ok(pj.flags && pj.flags.RMD_PLANS_ON === "1", "Save sends the switch On");
  ok(pj.flags && pj.flags.RMD_MT_STARTER === "200000" && pj.prices && pj.prices.RMD_STARTER_MONTHLY === "44900", "and the new Starter MaiK Tokens and price (rupees to paise)");
  ok(pj.flags && pj.flags.RMD_MT_PUBLISHER === "", "a cleared box goes back to the default");
  ok(/Plans are ON/.test(await ev(`return document.getElementById("rmCfg").innerText`)) && /Saved/.test(await ev(`return document.getElementById("rmMsg").textContent`)), "after saving, the pane shows plans ON");

  await ev(`document.querySelector('[data-rm="F:RMD_CREDITS_PRO"]').value="abc"; window.__sent=[]; document.getElementById("rmSave").click(); return 1;`); await sleep(300);
  ok(!(await sent()).some((s) => s.indexOf("POST") === 0) && /Numbers only/.test(await ev(`return document.getElementById("rmMsg").textContent`)), "a word in a number box is refused before saving");
  await ev(`document.querySelector('[data-rm="F:RMD_CREDITS_PRO"]').value=""; return 1;`);

  await ev(`document.getElementById("rmWho").value="nobody@x.in"; document.getElementById("rmFind").click(); return 1;`); await sleep(400);
  ok(/No account/.test(await ev(`return document.getElementById("rmUMsg").textContent`)), "an unknown email says so");

  await ev(`document.getElementById("rmWho").value="res.doc@gmail.com"; document.getElementById("rmFind").click(); return 1;`); await sleep(500);
  const u = await ev(`return document.getElementById("rmUser").innerText`);
  ok(/res\.doc@gmail\.com/.test(u) && /researcher until/.test(u) && /1,80,000/.test(u) && /Used/.test(u), "the account shows its plan, MaiK Tokens and preview: " + u.slice(0, 120).replace(/\s+/g, " "));
  ok(/1 of 2 credits left/.test(u), "and its credits left this month");

  const act = async (js, re, label) => { await ev(`window.__sent = []; ${js}; return 1;`); await sleep(500); const s = await sent(); ok(s.some((x) => re.test(x)), label + " " + JSON.stringify(s.filter((x) => x.indexOf("POST") === 0))); };
  await act(`document.getElementById("rmGPlan").value="publisher"; document.getElementById("rmGDays").value="90"; document.querySelector('[data-rma="give_plan"]').click()`, /POST \/api\/ai\/admin\/rmd-user \{"action":"give_plan","uid":"u-rmd-000000000000000001","plan":"publisher","days":90\}/, "Give Publisher for 90 days");
  await act(`document.getElementById("rmTok").value="100,000"; document.querySelector('[data-rma="add_tokens"]').click()`, /rmd-user \{"action":"add_tokens","uid":"u-rmd-000000000000000001","tokens":100000\}/, "Add 100,000 MaiK Tokens");
  await act(`document.querySelector('[data-rma="reset_credits"]').click()`, /"action":"reset_credits"/, "Reset used credits");
  await act(`document.querySelector('[data-rma="reset_preview"]').click()`, /"action":"reset_preview"/, "Give the free preview again");
  await act(`document.querySelector('[data-rma="end_plan"][data-plan="monthly"]').click()`, /"action":"end_plan","uid":"u-rmd-000000000000000001","plan":"monthly"/, "End the monthly plan");
  await ev(`document.getElementById("rmTok").value="7"; document.querySelector('[data-rma="add_tokens"]').click(); return 1;`); await sleep(400);
  ok(/Failed: bad-tokens/.test(await ev(`return document.getElementById("rmUMsg").textContent`)), "a refused change shows the server's reason");
  await ev(`window.__sent=[]; document.getElementById("rmGDays").value="0"; document.querySelector('[data-rma="give_plan"]').click(); return 1;`); await sleep(300);
  ok(!(await sent()).length && /1 to 730/.test(await ev(`return document.getElementById("rmUMsg").textContent`)), "0 days is refused in the page");
  ok(!/\u2014/.test(await ev(`return document.getElementById("pane-researchmd").innerText`)), "no em dash on the pane");
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await sleep(300); await ev(`document.getElementById("rmCfg").scrollIntoView(); return 1;`); await sleep(200);
  const ow = await ev(`var p=document.getElementById("pane-researchmd"); return p.scrollWidth<=p.clientWidth+1`);
  ok(ow === true, "no sideways overflow of the pane on a 390px phone");
  await call("Page.captureScreenshot", { format: "png" }).then(async (r) => { const { writeFile } = await import("node:fs/promises"); await writeFile((process.env.OUT || "/tmp") + "/rmd-admin.png", Buffer.from(r.result.data, "base64")); });
} catch (e) { console.log("❌ harness: " + e.message); fails++; }
finally { try { ws && ws.close(); } catch {} chrome.kill(); if (serveProc) serveProc.kill(); }
console.log(fails ? `\n${fails} FAILED` : "\nALL GREEN"); process.exit(fails ? 1 : 0);
