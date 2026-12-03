/* Bank pictures inside the reading text (SMD_IMGLIB.inline, owner 2026-12-03): Knowledge Library, CliniX, SurgX,
   PrepNucleus lessons. Real files in headless Chromium. node test/run-imglib-inline-ui.mjs (SHOTS=dir for screenshots) */
import { spawn, execSync } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE || "http://localhost:8996/").replace(/\/?$/, "/");
const SHOTS = process.env.SHOTS || "";
const require = createRequire(import.meta.url);
let pw; try { pw = require("playwright"); } catch { pw = require(join(execSync("npm root -g").toString().trim(), "playwright")); }
let serve = null;
try { await fetch(BASE); } catch {
  serve = spawn("node", [join(HERE, "serve.mjs"), join(HERE, ".."), (BASE.match(/:(\d+)/) || [, "8996"])[1]], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(BASE); break; } catch { await sleep(200); } }
}
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const browser = await pw.chromium.launch({ args: ["--no-sandbox"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const shot = async (n) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, "inline-" + n + ".png") }); };
  const errs = []; page.on("pageerror", (e) => errs.push(String((e && e.message) || e)));
  const clean = () => page.evaluate(() => { ["introPoster", "splash", "accountGate", "introOverlay", "smdBootSplash", "verifyGate"].forEach((k) => { const e = document.getElementById(k); if (e) e.remove(); }); });
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForFunction(() => window.SMD_IMGLIB && window.SMD_IMGLIB.inline && window.DX && DX.openRef, null, { timeout: 40000 });
  await clean();
  await page.evaluate(() => { try { MEDDB.close && MEDDB.close(); } catch (e) {} });

  /* Knowledge Library: Hypertensive emergency names hypertensive retinopathy in its text */
  await page.evaluate(() => DX.openRef("htn_emergency", { standalone: true }));
  let got = true; try { await page.waitForSelector("#dxMgmt .dx-reader-content .igl-inl .igl-strip-it", { timeout: 20000 }); } catch { got = false; }
  ok(got, "Knowledge Library: pictures sit inside the article text");
  await sleep(1500);   // let the strip draw after the inline pass
  const kb = await page.evaluate(() => {
    const figs = [...document.querySelectorAll("#dxMgmt .dx-reader-content .igl-inl")];
    return {
      n: figs.length,
      places: figs.map((f) => ({ before: (f.previousElementSibling ? f.previousElementSibling.textContent : "").toLowerCase(), titles: [...f.querySelectorAll(".igl-strip-it")].map((b) => b.getAttribute("aria-label")) })),
      inDdx: !!document.querySelector("#kbr-ddx .igl-inl, #kbr-refs .igl-inl, #kbr-related .igl-inl"),
      srcs: [...document.querySelectorAll("#dxMgmt .igl-inl img, #dxMgmt .igl-strip img")].map((i) => i.getAttribute("src"))
    };
  });
  const retino = kb.places.find((p) => p.titles.some((t) => /retinopath|fundus/i.test(t)));
  ok(!!retino, "Knowledge Library: a hypertensive retinopathy fundus picture is placed " + JSON.stringify(kb.places.map((p) => p.titles)));
  ok(!!retino && /hypertensive retinopathy/.test(retino.before), "Knowledge Library: it sits right after the text naming hypertensive retinopathy");
  ok(!kb.inDdx, "Knowledge Library: differentials, references and related topics stay free of pictures");
  ok(new Set(kb.srcs).size === kb.srcs.length, "Knowledge Library: no picture is shown twice (inline and strip)");
  await page.evaluate(() => { const f = document.querySelector("#dxMgmt .igl-inl"); f && f.scrollIntoView({ block: "center" }); });
  await shot("kb");
  await page.click("#dxMgmt .igl-inl .igl-strip-it");
  ok(await page.evaluate(() => !document.getElementById("smdImgLib").hidden), "Knowledge Library: tapping an in-text picture opens the viewer");
  await page.evaluate(() => SMD_IMGLIB.back());

  /* SurgX operation chapter */
  await page.evaluate(() => window.SURGX && SURGX.open());
  await page.waitForFunction(() => window.SMD_SURGX_SCREENS, null, { timeout: 30000 });
  await page.evaluate(() => SMD_SURGX_SCREENS.go("procedures"));
  await page.waitForSelector("#surgxRoot .sgx-row", { timeout: 20000 });
  await page.evaluate(() => { const r = [...document.querySelectorAll("#surgxRoot .sgx-row")].find((x) => /Appendicectomy/.test(x.textContent)); r && r.click(); });
  await sleep(2500);
  const sg = await page.evaluate(() => [...document.querySelectorAll("#surgxRoot .igl-inl")].length);
  console.log("info SurgX appendicectomy in-text picture rows: " + sg);
  await shot("surgx");

  /* CliniX topic */
  await page.evaluate(() => { try { SURGX.close && SURGX.close(); } catch (e) {} window.CLINIX && CLINIX.open(); });
  await page.waitForFunction(() => window.SMD_CLINIX_SCREENS, null, { timeout: 30000 });
  await page.evaluate(() => { if (window.SMD_PRO) { SMD_PRO.isProSync = () => true; SMD_PRO.isPro = () => Promise.resolve(true); } });
  await page.evaluate(() => SMD_CLINIX_SCREENS.openDisease("acute-appendicitis"));
  await sleep(2500);
  const cx = await page.evaluate(() => ({ inl: document.querySelectorAll("#clinixScroll .igl-inl").length, rail: !!document.querySelector("#clinixScroll .cx-rail .igl-inl"),
    srcs: [...document.querySelectorAll("#clinixScroll .igl-inl img, #clinixScroll .igl-strip img")].map((i) => i.getAttribute("src")) }));
  console.log("info CliniX appendicitis in-text picture rows: " + cx.inl);
  ok(!cx.rail, "CliniX: the pathway rail stays free of pictures");
  ok(new Set(cx.srcs).size === cx.srcs.length, "CliniX: no picture is shown twice (inline and strip)");
  await shot("clinix");

  /* PrepNucleus lesson: steps with their own picture get none from the bank */
  await page.evaluate(() => { localStorage.setItem("smd_prep", "1"); localStorage.removeItem("smd_prep_v1"); });
  await page.goto(BASE + "?prep=1", { waitUntil: "load" });
  await page.waitForFunction(() => window.PREP && window.SMD_IMGLIB, null, { timeout: 40000 });
  await clean();
  await page.evaluate(() => PREP.open({ subject: "surgery" }));
  await page.waitForSelector("#smdPrep .pn-mod[data-m=sur-breast-cancer]", { timeout: 20000 });
  await page.evaluate(() => { const w = document.getElementById("pnSetup"); if (w) w.remove(); document.querySelector("#smdPrep .pn-mod[data-m=sur-breast-cancer]").click(); });
  await page.waitForSelector("#smdPrep [data-act=l-open]", { timeout: 8000 });
  await page.evaluate(() => document.querySelector("#smdPrep [data-act=l-open]").click());
  await page.waitForSelector("#smdPrep .pn-lsn-tx", { timeout: 8000 });
  let bad = 0, added = 0, seen = [];
  for (let i = 0; i < 20 && !(await page.$("#smdPrep .pn-lsn-fin")); i++) {
    await sleep(700);
    const s = await page.evaluate(() => {
      const st = document.querySelector("#smdPrep .pn-lsn-step");
      const inl = st ? [...st.querySelectorAll(".igl-inl img")].map((i) => i.getAttribute("src")) : [];
      const own = st ? st.querySelectorAll("img:not(.igl-inl img)").length : 0;
      return { inl, own };
    });
    if (s.inl.length && s.own) bad++;
    added += s.inl.length; seen = seen.concat(s.inl);
    await page.evaluate(() => { const b = document.querySelector("#smdPrep [data-act=l-next]"); b && b.click(); });
  }
  console.log("info PrepNucleus breast cancer lesson in-text pictures: " + added);
  ok(bad === 0, "PrepNucleus: a step with its own picture gets no bank picture");
  ok(new Set(seen).size === seen.length, "PrepNucleus: a bank picture shows on one step only");

  /* PrepNucleus CKD lesson: a step with no picture of its own that names a topic gets one under its text */
  await page.goto(BASE + "?prep=1", { waitUntil: "load" });
  await page.waitForFunction(() => window.PREP && window.SMD_IMGLIB, null, { timeout: 40000 });
  await clean();
  await page.evaluate(() => PREP.open({ subject: "medicine" }));
  await page.waitForSelector("#smdPrep .pn-mod[data-m=med-ckd]", { timeout: 20000 });
  await page.evaluate(() => { const w = document.getElementById("pnSetup"); if (w) w.remove(); document.querySelector("#smdPrep .pn-mod[data-m=med-ckd]").click(); });
  await page.waitForSelector("#smdPrep [data-act=l-open]", { timeout: 8000 });
  await page.evaluate(() => document.querySelector("#smdPrep [data-act=l-open]").click());
  await page.waitForSelector("#smdPrep .pn-lsn-tx", { timeout: 8000 });
  let ckd = 0;
  for (let i = 0; i < 30 && !(await page.$("#smdPrep .pn-lsn-fin")); i++) {
    await sleep(700);
    const n = await page.evaluate(() => document.querySelectorAll("#smdPrep .pn-lsn-step .igl-inl .igl-strip-it").length);
    if (n && !ckd) await shot("prep");
    ckd += n;
    await page.evaluate(() => { const b = document.querySelector("#smdPrep [data-act=l-next]"); b && b.click(); });
  }
  ok(ckd > 0, "PrepNucleus: the CKD lesson shows bank pictures on steps without their own (" + ckd + ")");

  ok(errs.length === 0, "no uncaught error " + JSON.stringify(errs.slice(0, 3)));
} finally {
  await browser.close();
  if (serve) serve.kill();
}
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
