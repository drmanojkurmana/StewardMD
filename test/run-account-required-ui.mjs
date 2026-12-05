/* Headless check: no way to use the app without an account.
 *   A) signed-in user opens the gate manually: no X anywhere.
 *   B) no account, gate force-closed (the old X path) -> gate comes back.
 *   C) leftover guest session from before guest removal -> dropped, gate shown.
 *   D) signed-in user is never shown the gate by the guard.
 * Run: node test/serve.mjs . 8961 & node test/run-account-required-ui.mjs */
import { createRequire } from "node:module";
const require = createRequire("/usr/lib/node_modules/");
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:8961/index.html";
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const b = await chromium.launch();
async function page(seed) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); for (const k in s) localStorage.setItem(k, s[k]); } }, seed);
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(BASE); await p.waitForTimeout(4000); p._errs = errs; return p;
}
const gateUp = (p) => p.evaluate(() => { const g = document.getElementById("accountGate"); return !g.classList.contains("hidden") && getComputedStyle(g).display !== "none"; });
const hideAll = (p) => p.evaluate(() => { for (const id of ["smdBootSplash", "introPoster", "splash"]) { const e = document.getElementById(id); if (e) e.classList.add("hidden"); } });

// A + B: no account
{
  const p = await page({ smd_ob2_pre_done: "keep", smd_consent: "1" });
  await hideAll(p);
  await p.evaluate(() => { const g = document.getElementById("accountGate"); g.classList.remove("hidden"); const x = document.getElementById("accountGateClose"); x.style.display = "block"; });
  const xVisible = await p.evaluate(() => getComputedStyle(document.getElementById("accountGateClose")).display !== "none");
  ok(!xVisible, "gate X stays hidden even when code sets display:block");
  await p.evaluate(() => document.getElementById("accountGate").classList.add("hidden"));   // what the X used to do
  await p.waitForTimeout(400);
  ok(await gateUp(p), "no account: gate re-shown at once after being closed");
  await p.evaluate(() => { window.__t = 0; });
  ok(p._errs.length === 0, "no page errors (" + p._errs.slice(0, 2).join(" | ") + ")");
  await p.context().close();
}
// C: leftover guest session
{
  const p = await page({ smd_ob2_pre_done: "keep", smd_consent: "1", stewardmd_guest_used: "1", stewardmd_account: JSON.stringify({ type: "guest", expiresAt: Date.now() + 240000 }) });
  await hideAll(p); await p.evaluate(() => document.getElementById("accountGate").classList.add("hidden"));
  await p.waitForTimeout(2200);
  const acct = await p.evaluate(() => localStorage.getItem("stewardmd_account"));
  ok(acct === null, "guest account dropped");
  ok(await gateUp(p), "guest session: sign-in gate shown");
  await p.context().close();
}
// D: signed in
{
  const p = await page({ smd_ob2_pre_done: "keep", smd_consent: "1", stewardmd_account: JSON.stringify({ type: "google", name: "A", email: "a@x.in" }) });
  await p.waitForTimeout(2500);
  ok(!(await gateUp(p)), "signed-in user: gate stays closed");
  await p.context().close();
}
await b.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
