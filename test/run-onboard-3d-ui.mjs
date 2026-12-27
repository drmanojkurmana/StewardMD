/* Headless, in the real app page: the 3D onboarding before sign-in. Needs a graphics chip (WebGL 2 without a slow fallback).
 *   1. Fresh install: it opens after the brand intro with Sign in on top; role, a tool's story, save, Continue -> the Pro step -> sign-in; role and first tool kept.
 *   2. Another specialty, and Sign in, hand over to the steps it replaces.   3. Off switch and no WebGL 2: "Who are you?" as before.
 * Run: node test/serve.mjs . 8962 & node test/run-onboard-3d-ui.mjs */
import { createRequire } from "node:module";
const { chromium } = createRequire(process.env.NODE_PATH ? process.env.NODE_PATH + "/" : "/usr/lib/node_modules/")("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:8962/index.html", SHOT = process.env.SHOT; let fails = 0; const ok = (c, m, x = "") => { console.log((c ? "PASS " : "FAIL ") + m, c ? "" : x); if (!c) fails++; };
const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] });
async function open(path = "", seed = {}, init = "") {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }); await c.addInitScript((s) => { for (const k in s) localStorage.setItem(k, s[k]); }, seed); if (init) await c.addInitScript(init);
  const p = await c.newPage(); p._errs = []; p.on("pageerror", (e) => p._errs.push(String(e).slice(0, 200))); await p.goto(BASE + path); await p.waitForTimeout(1500); await p.evaluate(() => { const s = document.getElementById("introPosterSkip"); if (s) s.click(); }); return p;
}
const frame = async (p) => { await p.waitForSelector("#smdOb3d iframe", { timeout: 15000 }); const f = await (await p.$("#smdOb3d iframe")).contentFrame(); await f.waitForFunction("window.__ready", null, { timeout: 15000 }); return f; };
const shot = (p, n) => SHOT ? p.screenshot({ path: `${SHOT}/${n}.png` }) : 0, click = (f, s) => f.locator(s).first().dispatchEvent("click");
{
  const p = await open("", {}, "window.__h = []; const t = setInterval(() => { if (window.SMD_HAPTICS && !window.SMD_HAPTICS.__w) { for (const k of ['light','medium','heavy','success','warning','selection']) window.SMD_HAPTICS[k] = () => window.__h.push(k); window.SMD_HAPTICS.__w = 1; clearInterval(t); } }, 20);");
  const f = await frame(p); await p.waitForTimeout(900); ok(true, "opens after the brand intro"); await shot(p, "a1");
  ok(await p.locator("#smdOb2Pre button").isVisible(), "Sign in stays on top"); await click(f, ".cta"); await p.waitForTimeout(1500); await shot(p, "a2");
  ok((await p.evaluate("__h")).filter((x) => x === "heavy").length >= 2, "opening the capsule is felt through the app's haptics", await p.evaluate("__h.join()"));
  await f.evaluate("SMD_OB3D.setRole(2)"); await click(f, ".cta"); await f.evaluate("SMD_OB3D.setSpec('Cardiology')"); await click(f, ".cta"); await p.waitForTimeout(1200); await shot(p, "a3");
  await click(f, "[data-act=try]"); await f.waitForFunction("SMD_STORY.playing()"); await p.waitForTimeout(2500); await shot(p, "a4"); ok(true, "Try plays the tool's story");
  ok(await p.evaluate("SMD_OB3D.back()"), "Android back is handled inside"); await f.waitForFunction("!SMD_OB3D.state.tale && SMD_OB3D.state.step === 7"); await p.waitForTimeout(900); await shot(p, "a5"); await click(f, "[data-act=back]");
  await click(f, "[data-act=next]"); await f.evaluate("SMD_OB3D.makeFirst(2)"); await f.focus(".slide"); await f.press(".slide", "Enter"); await f.waitForFunction("SMD_OB3D.state.step === 5"); await p.waitForTimeout(900); await shot(p, "a6"); const first = await f.evaluate("document.querySelector('.done b').textContent"); await click(f, "[data-act=finish]");
  await p.waitForSelector("#ob2Root [data-a=profree]", { timeout: 5000 }); await p.waitForTimeout(700); await shot(p, "a7"); ok(!(await p.$("#smdOb3d")), "Continue leads to the Pro step, the 3D page is gone");
  await p.locator("#ob2Root [data-a=profree]").click(); await p.waitForTimeout(900); const pre = JSON.parse(await p.evaluate("localStorage.getItem('smd_ob2_pre')")); ok(pre.role === "resident" && pre.speciality === "Cardiology" && pre.first === "codeblue", "role, specialty and first tool are kept for after sign-in (" + first + ")", JSON.stringify(pre));
  ok(await p.evaluate("['accountGate','disclaimerModal','splash'].some(i=>{const e=document.getElementById(i);return e&&!e.classList.contains('hidden')&&getComputedStyle(e).display!=='none'})"), "then sign-in"); ok(!p._errs.length, "no page errors", p._errs.join(" | ")); await p.context().close();
}
{
  const p = await open(); const f = await frame(p); await click(f, ".cta"); await f.evaluate("SMD_OB3D.setRole(3)"); await click(f, ".cta"); await click(f, "[data-act=list]"); await click(f, "[data-act=other]");
  await p.waitForSelector("#ob2Root .obp-spec", { timeout: 5000 }); await p.waitForFunction("!document.querySelector('#smdOb3d')", null, { timeout: 3000 }); ok(true, "Another specialty opens the live picker"); ok(await p.locator("#ob2Root .obp-role[aria-pressed=true]").count() === 1, "with the role already chosen"); await p.context().close();
}
{
  const p = await open(); await frame(p); await p.locator("#smdOb2Pre button").click(); await p.waitForFunction("!document.querySelector('#smdOb3d')", null, { timeout: 5000 }); ok(true, "Sign in closes it"); await p.context().close();
  const q = await open("?ob3d=0"); await q.waitForSelector("#ob2Root .obp-role", { timeout: 15000 }); ok(!(await q.$("#smdOb3d")), "switched off: Who are you? as before"); await q.context().close();
  const r = await open("", {}, "const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,o){return k==='webgl2'?null:g.call(this,k,o)}"); await r.waitForSelector("#ob2Root .obp-role", { timeout: 15000 }); ok(!(await r.$("#smdOb3d")), "no WebGL 2: Who are you? as before"); await r.context().close();
}
console.log(fails ? fails + " FAILED" : "ALL PASSED"); await b.close(); process.exit(fails ? 1 : 0);
