/* Headless, in the real app page: the 3D onboarding before sign-in.
 *   1. Fresh install: it opens after the brand intro with Sign in on top; role, specialty, a tool's story, save, Continue -> the Pro step -> sign-in; role and first tool kept.
 *   2. Skip and Sign in hand over to the steps it replaces.   3. Off switch: "Who are you?" as before. No 3D graphics: the older steps.   4. A lost building never leaves anyone stuck.
 * Run: node test/serve.mjs . 8962 & NODE_PATH=<folder with playwright, or playwright-core and @sparticuz/chromium> node test/run-onboard-3d-ui.mjs [1,2,3,4] */
import { createRequire } from "node:module";
const req = createRequire(process.env.NODE_PATH ? process.env.NODE_PATH + "/" : "/usr/lib/node_modules/"); let pw, launch = { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] };
try { pw = req("playwright"); } catch (e) { pw = req("playwright-core"); const c = req("@sparticuz/chromium").default || req("@sparticuz/chromium"); launch = { executablePath: await c.executablePath(), headless: true, args: [...c.args.filter((a) => !/gl|gpu|swift/i.test(a)), ...launch.args] }; }
const BASE = process.env.BASE || "http://127.0.0.1:8962/index.html", SHOT = process.env.SHOT, only = process.argv[2]?.split(","); let fails = 0; const ok = (c, m, x = "") => { console.log((c ? "PASS " : "FAIL ") + m, c ? "" : x); if (!c) fails++; };
const b = await pw.chromium.launch(launch), LONG = { timeout: 45000 };
async function open(path = "", seed = {}, init = "", route, size = { width: 390, height: 844 }) {
  const c = await b.newContext({ viewport: size, deviceScaleFactor: 1, serviceWorkers: "block" }); await c.addInitScript((s) => { for (const k in s) localStorage.setItem(k, s[k]); }, seed); if (init) await c.addInitScript(init); if (route) await c.route(...route);
  const p = await c.newPage(); p._errs = []; p.on("pageerror", (e) => p._errs.push(String(e).slice(0, 200))); await p.goto(BASE + path, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(1500); await p.evaluate(() => { const s = document.getElementById("introPosterSkip"); if (s) s.click(); }); return p;
}
const frame = async (p) => { await p.waitForSelector("#smdOb3d iframe", LONG); const f = await (await p.$("#smdOb3d iframe")).contentFrame(); await f.waitForFunction("window.__ready", null, LONG); return f; };
const shot = (p, n) => SHOT ? p.screenshot({ path: `${SHOT}/${n}.png` }) : 0, click = (f, s) => f.locator(s).first().dispatchEvent("click"), gone = (p) => p.waitForFunction("!document.querySelector('#smdOb3d')", null, LONG);
const T = {
  async 1() {
    const p = await open("", {}, "window.__h = []; const t = setInterval(() => { if (window.SMD_HAPTICS && !window.SMD_HAPTICS.__w) { for (const k of ['light','medium','heavy','success','warning','selection']) window.SMD_HAPTICS[k] = () => window.__h.push(k); window.SMD_HAPTICS.__w = 1; clearInterval(t); } }, 20);", undefined, { width: 320, height: 568 });
    const f = await frame(p); await p.waitForFunction("!document.querySelector('#smdOb3dLoader')", null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(600); ok(!(await p.$("#smdOb3dLoader")), "opens after the brand intro, the loader is gone"); await shot(p, "a1");
    ok(await p.locator("#smdOb2Pre button").isVisible(), "Sign in stays on top"); await click(f, ".solo, .bgo, .cta"); await f.waitForFunction("SMD_OB3D.state.step === 1", null, LONG); await p.waitForTimeout(900); await shot(p, "a2");
    ok((await p.evaluate("__h")).filter((x) => x === "heavy").length >= 2, "opening the capsule is felt through the app's haptics", await p.evaluate("__h.join()"));
    for (let i = 0; i < 2; i++) { await click(f, "[data-act=nextrole]"); await p.waitForTimeout(700); } await shot(p, "a3"); await click(f, ".solo, .bgo, .cta"); await f.waitForFunction("SMD_OB3D.state.list || __walk.WK.on", null, LONG); await click(f, ".chip >> text=/^Internal Medicine$/");
    await f.waitForFunction("__walk.WK.on === 1", null, LONG); for (let i = 0; i < 60; i++) { await p.waitForTimeout(1500); await f.locator("canvas").first().dispatchEvent("pointerdown", { clientX: 200, clientY: 300, pointerId: 1 }); await f.locator("canvas").first().dispatchEvent("pointerup", { clientX: 200, clientY: 300, pointerId: 1 }); if (await f.evaluate("__walk.WK.on > 2")) break; }
    await f.waitForFunction("__walk.WK.on > 2", null, { timeout: 120000 }); await p.waitForTimeout(1500); await shot(p, "a4"); ok(!(await f.evaluate("__walk.WK.err")), "walks from the building into the department's own room", await f.evaluate("__walk.WK.err")); ok(!(await f.$("#lvl")), "no test line inside the app");
    await click(f, ".solo, .bgo, .cta"); await f.waitForFunction("SMD_OB3D.state.step === 3", null, LONG); await p.waitForTimeout(1500); await shot(p, "a5"); ok(await p.evaluate("SMD_OB3D.back()"), "Android back is handled inside"); await f.waitForFunction("SMD_OB3D.state.step === 2", null, LONG); await click(f, ".solo, .bgo, .cta"); await f.waitForFunction("SMD_OB3D.state.step === 3", null, LONG);
    const ix = await f.evaluate("SMD_OB3D.tools().indexOf('Code Blue')"); await f.evaluate(`SMD_OB3D.makeFirst(${ix})`); await p.setViewportSize({ width: 240, height: 400 }); /* the walk out is drawn in software here: a small window keeps it to seconds */ await f.evaluate("SMD_OB3D.go(5)"); await f.waitForSelector("[data-act=finish]", { timeout: 300000 }); await p.setViewportSize({ width: 320, height: 568 }); await p.waitForTimeout(900); await shot(p, "a6"); await click(f, "[data-act=finish]");
    await p.waitForSelector("#ob2Root [data-a=profree]", LONG); await p.waitForTimeout(700); await shot(p, "a7"); await gone(p); ok(true, "Continue leads to the Pro step, the 3D page is gone");
    await p.locator("#ob2Root [data-a=profree]").click(); await p.waitForTimeout(1200); const pre = JSON.parse(await p.evaluate("localStorage.getItem('smd_ob2_pre')")); ok(pre.role === "resident" && pre.speciality === "Internal Medicine" && pre.first === "codeblue", "role, specialty and first tool are kept for after sign-in", JSON.stringify(pre));
    ok(await p.evaluate("['accountGate','disclaimerModal','splash'].some(i=>{const e=document.getElementById(i);return e&&!e.classList.contains('hidden')&&getComputedStyle(e).display!=='none'})"), "then sign-in"); ok(!p._errs.length, "no page errors", p._errs.join(" | ")); await p.context().close();
  },
  async 2() {
    const p = await open(), f = await frame(p); await f.evaluate("SMD_OB3D.go(1)"); await click(f, "[data-act=quit]"); await p.waitForSelector("#ob2Root .obp-role", LONG); await gone(p); ok(true, "Skip opens the steps it replaces"); await p.context().close();
    const q = await open(); await frame(q); await q.locator("#smdOb2Pre button").click(); await gone(q); ok(true, "Sign in closes it"); await q.context().close();
  },
  async 3() {
    const q = await open("?ob3d=0"); await q.waitForSelector("#ob2Root .obp-role", LONG); ok(!(await q.$("#smdOb3d")), "switched off: Who are you? as before"); await q.context().close();
    const r = await open("", {}, "const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,o){return /webgl/.test(k)?null:g.call(this,k,o)}"); await r.waitForSelector("#ob2Root .obp-role", LONG); await gone(r); ok(true, "no 3D graphics: the older steps run instead"); await r.context().close();
  },
  async 4() { const p = await open("", {}, "", [/onboard-3d\/models\/college2\.bin/, (r) => r.abort()]), f = await frame(p); await p.waitForTimeout(1500); ok(true, "the college is lost: the capsule still opens"); await shot(p, "l1"); await p.context().close(); },
};
await Promise.all(Object.keys(T).filter((k) => !only || only.includes(k)).map((k) => T[k]().catch((e) => ok(false, "part " + k + " threw", e.message.slice(0, 300)))));
console.log(fails ? fails + " FAILED" : "ALL PASSED"); await b.close(); process.exit(fails ? 1 : 0);
