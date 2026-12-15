/* Headless Chrome UI test for UPI AutoPay (paywall + Settings mandate status & cancel).
 * Exercises the real shipping files (pro-paywall.js, upi-autopay-flags.js, sidebar-redesign.js,
 * settings-ui.js, settings-ui.css) at 390px mobile width in both light and dark modes.
 * Never hits real Razorpay (mocks fetch + window.Razorpay in page context).
 *
 * USAGE: node test/run-upi-autopay-ui.mjs
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const BASE = (process.env.BASE || "http://localhost:8997/").replace(/\/?$/, "/");
const PORT = 9399;
const userDir = (process.env.CLAUDE_JOB_DIR || "/tmp") + "/upi-autopay-ui-chrome-" + Date.now();
const CHROME = process.env.CHROME_BIN || process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let serveProc = null;
async function ensureServer() {
  try { await fetch(BASE); return; } catch {}
  const port = (BASE.match(/:(\d+)/) || [, "8997"])[1];
  serveProc = spawn("node", [join(HERE, "serve.mjs"), ROOT, port], { stdio: "ignore" });
  for (let i = 0; i < 30; i++) { try { await fetch(BASE); return; } catch { await sleep(200); } }
}
await ensureServer();

const chrome = spawn(CHROME, [
  ...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean),
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`,
  "--no-first-run", "--disable-gpu", "--mute-audio", "--window-size=390,844",
], { stdio: "ignore" });

let msgId = 1;
const pending = new Map();
let ws, sessionId;
const call = (m, p) => {
  const i = msgId++;
  return new Promise((r) => {
    pending.set(i, r);
    ws.send(JSON.stringify({ id: i, method: m, params: p || {}, sessionId }));
  });
};
const ev = async (e) => {
  const r = await call("Runtime.evaluate", {
    expression: `(function(){try{${e}}catch(x){return "__ERR:"+String(x&&x.message||x)}})()`,
    returnByValue: true,
    awaitPromise: true,
  });
  return r.result && r.result.result ? r.result.result.value : null;
};

let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

async function connect() {
  for (let i = 0; i < 40; i++) {
    try {
      const j = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
      ws = new WebSocket(j.webSocketDebuggerUrl);
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      };
      return true;
    } catch { await sleep(300); }
  }
  return false;
}

try {
  if (!await connect()) throw new Error("could not attach to Chrome");
  const { result: { targetId } } = await call("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId: sid } } = await call("Target.attachToTarget", { targetId, flatten: true });
  sessionId = sid;
  await call("Runtime.enable", {});
  await call("Page.enable", {});
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  // ── Part 1: Paywall UPI AutoPay UI (light + dark, 390px) ──────────────────────────
  for (const dark of [false, true]) {
    const tag = dark ? "[paywall dark] " : "[paywall light] ";
    const url = BASE + "test/fixtures/paywall-sheet.html?upiautopay=1" + (dark ? "&dark=1" : "");
    await call("Page.navigate", { url });
    let ready = false;
    for (let i = 0; i < 40; i++) {
      await sleep(150);
      if (await ev(`return !!(window.SMD_PRO && typeof SMD_PRO.openPaywall === "function")`) === true) { ready = true; break; }
    }
    ok(ready, tag + "paywall loaded");

    await ev(`
      window.PLANS.rzpSubsOn = true;
      window.PLANS.rzpSubsPlans = { "physician:monthly": true, "pro:monthly": true };
      window.STATUS.rzpSubsOn = true;
      window.__subCalls = [];
      window.__rzpOpened = [];
      var origFetch = window.fetch;
      window.fetch = function (u, init) {
        if (String(u).indexOf("/api/billing/razorpay/subscription") > -1) {
          window.__subCalls.push(JSON.parse(init && init.body || "{}"));
          return Promise.resolve({
            ok: true, status: 200,
            clone: function () { return this; },
            json: function () { return Promise.resolve({ subscriptionId: "sub_ui_123", keyId: "rzp_test_ui", plan: "physician:monthly", label: "Physician (Monthly)" }); }
          });
        }
        return origFetch.apply(this, arguments);
      };
      window.Razorpay = function (opts) {
        this.opts = opts;
        window.__rzpOpened.push(opts);
        this.on = function () {};
        this.open = function () {};
      };
      SMD_PRO.openPaywall("test");
      return 1;
    `);
    for (let i = 0; i < 20; i++) {
      await sleep(100);
      if (await ev(`return document.querySelectorAll('[data-pp="tier"]').length > 0`) === true) break;
    }

    const annualHasBtn = await ev(`return !!document.querySelector('[data-pp="buy-sub"]');`);
    ok(annualHasBtn === false, tag + "annual plan hides UPI AutoPay button");

    await ev(`document.querySelector('[data-pp="cycle"][data-cycle="monthly"]').click(); return 1;`);
    await sleep(100);
    const btnMetrics = await ev(`
      var b = document.querySelector('[data-pp="buy-sub"]');
      if (!b) return null;
      var r = b.getBoundingClientRect();
      var dlg = document.querySelector('#proPay [role="dialog"]');
      return JSON.stringify({
        text: b.innerText.trim(),
        h: Math.round(r.height),
        w: Math.round(r.width),
        overflowX: dlg ? (dlg.scrollWidth > dlg.clientWidth) : false
      });
    `);
    const bm = btnMetrics ? JSON.parse(btnMetrics) : null;
    ok(bm && bm.text === "Pay monthly with UPI AutoPay", tag + "monthly plan shows 'Pay monthly with UPI AutoPay'");
    ok(bm && bm.h >= 44, tag + "button tap target >= 44px (" + (bm && bm.h) + "px)");
    ok(bm && !bm.overflowX, tag + "no horizontal overflow at 390px");

    await ev(`document.querySelector('[data-pp="buy-sub"]').click(); return 1;`);
    await sleep(150);
    const callRes = await ev(`return JSON.stringify({ subCalls: window.__subCalls, rzpOpened: window.__rzpOpened.map(function(o){ return { key: o.key, subscription_id: o.subscription_id, order_id: o.order_id }; }) });`);
    const cr = JSON.parse(callRes);
    ok(cr.subCalls.length === 1 && cr.subCalls[0].tier === "physician" && cr.subCalls[0].cycle === "monthly", tag + "calls /api/billing/razorpay/subscription");
    ok(cr.rzpOpened.length === 1 && cr.rzpOpened[0].subscription_id === "sub_ui_123" && !cr.rzpOpened[0].order_id, tag + "opens Razorpay Checkout with subscription_id");
  }

  // ── Part 2: Settings Mandate Status & Cancel (real app, light + dark, 390px) ──────
  for (const dark of [false, true]) {
    const tag = dark ? "[settings dark] " : "[settings light] ";
    // First confirm default-OFF shows NO Subscription section in Settings
    await call("Page.navigate", { url: BASE });
    let appReady = false;
    for (let i = 0; i < 60; i++) {
      await sleep(250);
      if (await ev(`return !!(window.SMD_openSettings && window.SMD_UPI_AUTOPAY_FLAGS);`) === true) { appReady = true; break; }
    }
    ok(appReady, tag + "app booted with SMD_openSettings + SMD_UPI_AUTOPAY_FLAGS");

    const offHasSub = await ev(`
      ["introPoster","splash","accountGate","introOverlay","smdBootSplash","ghisPanel"].forEach(function(id){ var n=document.getElementById(id); if(n) n.remove(); });
      localStorage.setItem("smd_upi_autopay", "0");   // default is ON (owner 2026-12-09): test OFF explicitly
      SMD_openSettings();
      var has = !!document.querySelector("#sbrSettings #sbrSubCard");
      var cl = document.querySelector("#sbrSettings [data-sset=close]"); if (cl) cl.click();
      return has;
    `);
    ok(offHasSub === false, tag + "with smd_upi_autopay OFF, Settings renders no Subscription section");

    // Now turn smd_upi_autopay ON and mock /api/billing/status + /api/billing/razorpay/subscription/cancel
    await ev(`
      document.body.classList.toggle("dark", ${dark ? "true" : "false"});
      localStorage.setItem("smd_upi_autopay", "1");
      localStorage.setItem("stewardmd_account", JSON.stringify({ type: "google", name: "Dr Test", email: "doc@hospital.in" }));
      window.SMD_AUTH = { currentUser: { uid: "u1", getIdToken: function () { return Promise.resolve("tok"); } } };
      window.__cancelCalls = [];
      window.__subStatus = {
        signedIn: true, pro: true, rzpSubsOn: true,
        subscription: {
          subscriptionId: "sub_live_1",
          planKey: "physician:monthly",
          planLabel: "Physician (Monthly)",
          status: "active",
          cancelAtPeriodEnd: false,
          currentEnd: Date.UTC(2026, 11, 25),
          chargeAt: Date.UTC(2026, 11, 25),
          canCancel: true
        }
      };
      var origFetch = window.fetch;
      window.fetch = function (u, init) {
        var s = String(u);
        if (s.indexOf("/api/billing/status") > -1) {
          return Promise.resolve({ ok: true, status: 200, clone: function () { return this; }, json: function () { return Promise.resolve(window.__subStatus); } });
        }
        if (s.indexOf("/api/billing/razorpay/subscription/cancel") > -1) {
          window.__cancelCalls.push(JSON.parse(init && init.body || "{}"));
          window.__subStatus = {
            signedIn: true, pro: true, rzpSubsOn: true,
            subscription: {
              subscriptionId: "sub_live_1",
              planKey: "physician:monthly",
              planLabel: "Physician (Monthly)",
              status: "active",
              cancelAtPeriodEnd: true,
              currentEnd: Date.UTC(2026, 11, 25),
              canCancel: false
            }
          };
          return Promise.resolve({ ok: true, status: 200, clone: function () { return this; }, json: function () { return Promise.resolve({ ok: true, subscription: window.__subStatus.subscription }); } });
        }
        return origFetch.apply(this, arguments);
      };
      SMD_openSettings();
      return 1;
    `);

    for (let i = 0; i < 20; i++) {
      await sleep(100);
      if (await ev(`return !!document.querySelector("#sbrSettings #sbrSubCancel");`) === true) break;
    }

    const activeView = await ev(`
      var ov = document.getElementById("sbrSettings");
      var card = ov && ov.querySelector("#sbrSubCard");
      var btn = ov && ov.querySelector("#sbrSubCancel");
      if (!card || !btn) return null;
      var br = btn.getBoundingClientRect();
      return JSON.stringify({
        text: card.innerText.replace(/\\s+/g, " ").trim(),
        pill: (card.querySelector("#sbrSubPill") || {}).textContent,
        btnH: Math.round(br.height),
        overflowX: ov.scrollWidth > ov.clientWidth
      });
    `);
    const av = activeView ? JSON.parse(activeView) : null;
    ok(av && av.pill === "Active" && av.text.includes("Physician (Monthly)") && av.text.includes("Renews automatically"), tag + "Settings shows mandate status & renewal date");
    ok(av && av.btnH >= 44, tag + "Cancel button >= 44px (" + (av && av.btnH) + "px)");
    ok(av && !av.overflowX, tag + "Settings has no horizontal overflow at 390px");

    // Step 1: tap Cancel -> inline confirmation -> tap Keep mandate
    await ev(`document.querySelector("#sbrSettings #sbrSubCancel").click(); return 1;`);
    await sleep(80);
    const confirmVisible = await ev(`return !!(document.querySelector("#sbrSettings [data-sub-confirm]") && document.querySelector("#sbrSettings [data-sub-keep]"));`);
    ok(confirmVisible === true, tag + "tapping Cancel opens inline confirmation");
    await ev(`document.querySelector("#sbrSettings [data-sub-keep]").click(); return 1;`);
    await sleep(80);
    ok(await ev(`return !!document.querySelector("#sbrSettings #sbrSubCancel");`) === true, tag + "Keep mandate restores active view without cancelling");

    // Step 2: tap Cancel -> Confirm cancel -> posts cancel and updates status to Cancelling
    await ev(`document.querySelector("#sbrSettings #sbrSubCancel").click(); return 1;`);
    await sleep(60);
    await ev(`document.querySelector("#sbrSettings [data-sub-confirm]").click(); return 1;`);
    for (let i = 0; i < 20; i++) {
      await sleep(100);
      if (await ev(`var p=document.querySelector("#sbrSettings #sbrSubPill"); return p && p.textContent === "Cancelling";`) === true) break;
    }
    const postCancel = await ev(`
      var card = document.querySelector("#sbrSettings #sbrSubCard");
      return JSON.stringify({
        calls: window.__cancelCalls,
        pill: (card.querySelector("#sbrSubPill") || {}).textContent,
        meta: (card.querySelector("#sbrSubMeta") || {}).textContent,
        hasCancel: !!card.querySelector("#sbrSubCancel")
      });
    `);
    const pc = JSON.parse(postCancel);
    ok(pc.calls.length === 1 && pc.calls[0].subscriptionId === "sub_live_1", tag + "POST /api/billing/razorpay/subscription/cancel called");
    ok(pc.pill === "Cancelling" && /Pro stays active until/.test(pc.meta) && !pc.hasCancel, tag + "Settings updates mandate to Cancelling and keeps Pro until period end");
  }
} finally {
  try { chrome.kill(); } catch {}
  try { if (serveProc) serveProc.kill(); } catch {}
}

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
