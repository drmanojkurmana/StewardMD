/* Bank pictures inside the reading text, placed by meaning (SMD_IMGLIB.inline + kb/dist/imglib/place/, owner
   2026-12-03): Knowledge Library, CliniX lessons, SurgX chapters, PrepNucleus lesson steps. Real files in headless
   Chromium. The local server does not serve the picture bank (/api/prep/bank), so this checks where pictures are
   placed and what they are, not that the pixels load. node test/run-imglib-inline-ui.mjs (SHOTS=dir for screenshots) */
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
  const placed = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel + " .igl-inl")].map((f) => ({
    before: (f.previousElementSibling ? f.previousElementSibling.textContent : "").toLowerCase(),
    titles: [...f.querySelectorAll(".igl-strip-it")].map((b) => b.getAttribute("aria-label")) })), sel);
  await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => window.SMD_IMGLIB && window.SMD_IMGLIB.inline && window.DX && DX.openRef, null, { timeout: 60000 });
  await clean();
  await page.evaluate(() => { try { MEDDB.close && MEDDB.close(); } catch (e) {} });

  /* Knowledge Library: Hypertensive emergency, once the reference text has loaded (the reader shows a shorter
     article before that, and the placement map is built from the full one) */
  await page.evaluate(() => DX.openRef("htn_emergency", { standalone: true }));
  await page.waitForFunction(() => window.KB_ENRICHMENT && KB_ENRICHMENT.byId && KB_ENRICHMENT.byId.htn_emergency, null, { timeout: 90000 });
  await page.evaluate(() => DX.openRef("htn_emergency", { standalone: true }));
  let got = true; try { await page.waitForSelector("#dxMgmt .dx-reader-content .igl-inl .igl-strip-it", { timeout: 20000 }); } catch { got = false; }
  ok(got, "Knowledge Library: pictures sit inside the article text");
  await sleep(1500);   // the strip draws after the inline pass
  const kb = await placed("#dxMgmt .dx-reader-content");
  const all = kb.flatMap((p) => p.titles).join(" | ");
  const retino = kb.find((p) => p.titles.some((t) => /retinopath/i.test(t)));
  ok(!!retino && /fundus|funduscopy|retin/.test(retino.before), "Knowledge Library: the hypertensive retinopathy fundus picture sits after the funduscopy text " + JSON.stringify(kb.map((p) => p.titles)));
  ok(!/pressure injury|erythropoietin|coronary thrombosis drug therapy|arterial line/i.test(all), "Knowledge Library: none of the wrong pictures the name match placed");
  const srcs = await page.evaluate(() => [...document.querySelectorAll("#dxMgmt .igl-inl img, #dxMgmt .igl-strip img")].map((i) => (i.getAttribute("data-smd-rm") || i.getAttribute("src"))));
  const dup = await page.evaluate(() => { const seen = {}, d = []; document.querySelectorAll("#dxMgmt .igl-inl img, #dxMgmt .igl-strip img").forEach((i) => { const s = (i.getAttribute("data-smd-rm") || i.getAttribute("src")); if (seen[s]) d.push(s + " in " + (i.closest(".igl-strip") ? "strip" : "inline") + " and " + seen[s]); else seen[s] = i.closest(".igl-strip") ? "strip" : "inline"; }); return d; });
  ok(new Set(srcs).size === srcs.length, "Knowledge Library: no picture is shown twice (inline and strip) " + JSON.stringify(dup));
  ok(!(await page.$("#kbr-ddx .igl-inl, #kbr-refs .igl-inl, #kbr-related .igl-inl")), "Knowledge Library: differentials, references and related topics stay free of pictures");
  ok(!/\[object Object\]/.test(await page.evaluate(() => document.querySelector("#dxMgmt").textContent)), "Knowledge Library: no broken caption text");
  await page.evaluate(() => { const f = document.querySelector("#dxMgmt .igl-inl"); f && f.scrollIntoView({ block: "center" }); });
  await shot("kb");
  await page.click("#dxMgmt .igl-inl .igl-strip-it");
  ok(await page.evaluate(() => !document.getElementById("smdImgLib").hidden), "Knowledge Library: tapping an in-text picture opens the viewer");
  await page.evaluate(() => SMD_IMGLIB.back());

  /* SurgX: appendicectomy chapters */
  await page.evaluate(() => window.SURGX && SURGX.open());
  await page.waitForFunction(() => window.SMD_SURGX_SCREENS, null, { timeout: 30000 });
  await page.evaluate(() => SMD_SURGX_SCREENS.go("procedure/appendicectomy"));
  await page.waitForSelector("#surgxRoot .sgx-secnav", { timeout: 20000 });
  const tabs = await page.evaluate(() => [...document.querySelectorAll("#surgxRoot .sgx-secnav [data-sgx=tab]")].map((b) => b.getAttribute("data-id")));
  let sg = 0;
  for (const t of tabs) {
    await page.evaluate((t) => { const x = document.querySelector('#surgxRoot .sgx-secnav [data-sgx=tab][data-id="' + t + '"]'); x && x.click(); }, t);
    await sleep(600);
    const n = (await placed("#surgxRoot")).reduce((a, p) => a + p.titles.length, 0);
    if (n && !sg) await shot("surgx");
    sg += n;
  }
  ok(sg > 0, "SurgX: appendicectomy chapters carry bank pictures in their text (" + sg + ")");

  /* CliniX: the appendicitis case presentation lesson, every turn */
  await page.evaluate(() => { try { SURGX.close && SURGX.close(); } catch (e) {} window.CLINIX && CLINIX.open(); });
  await page.waitForFunction(() => window.SMD_CLINIX_SCREENS, null, { timeout: 30000 });
  await page.evaluate(() => { if (window.SMD_PRO) { SMD_PRO.isProSync = () => true; SMD_PRO.isPro = () => Promise.resolve(true); } });
  await page.evaluate(() => SMD_CLINIX_SCREENS.openDisease("acute-appendicitis"));
  await page.waitForSelector("#clinixScroll .cx-rail", { timeout: 20000 });
  const nTurns = await page.evaluate(() => {
    const s = SMD_CLINIX_SCREENS._state(); s.skillId = "skill.present.acute.appendicitis";
    s.turns = SMD_CLINIX_CONTENT.lessonFor(s.built, s.skillId, null); return s.turns.length;
  });
  let cx = 0, cxTitles = [], cxSrcs = [];
  for (let i = 0; i < nTurns; i++) {
    await page.evaluate((i) => { const s = SMD_CLINIX_SCREENS._state(); s.turnIndex = i; s.answered = {}; s.revealed = {}; SMD_CLINIX_SCREENS.go("lesson"); }, i);
    await sleep(500);
    const p = await placed("#clinixScroll .cx-turn");
    p.forEach((x) => { cx += x.titles.length; cxTitles = cxTitles.concat(x.titles); });
    cxSrcs = cxSrcs.concat(await page.evaluate(() => [...document.querySelectorAll("#clinixScroll .cx-turn .igl-inl img")].map((i) => (i.getAttribute("data-smd-rm") || i.getAttribute("src")))));
    if (p.length && cx === p.reduce((a, x) => a + x.titles.length, 0)) await shot("clinix");
    await page.evaluate(() => { try { SMD_CLINIX_SCREENS.back(); } catch (e) {} });
  }
  ok(cx > 0, "CliniX: the appendicitis presentation lesson carries bank pictures in its turns " + JSON.stringify(cxTitles.slice(0, 4)));
  ok(new Set(cxSrcs).size === cxSrcs.length, "CliniX: no picture repeats across the lesson");

  /* PrepNucleus: the CKD lesson's first step (no picture of its own) */
  await page.evaluate(() => { localStorage.setItem("smd_prep", "1"); localStorage.removeItem("smd_prep_v1"); });
  await page.goto(BASE + "?prep=1", { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => window.PREP && window.SMD_IMGLIB, null, { timeout: 60000 });
  await clean();
  await page.evaluate(() => PREP.open({ subject: "medicine" }));
  await page.waitForSelector("#smdPrep .pn-mod[data-m=med-ckd]", { timeout: 20000 });
  await page.evaluate(() => { const w = document.getElementById("pnSetup"); if (w) w.remove(); document.querySelector("#smdPrep .pn-mod[data-m=med-ckd]").click(); });
  await page.waitForSelector("#smdPrep [data-act=l-open]", { timeout: 8000 });
  await page.evaluate(() => document.querySelector("#smdPrep [data-act=l-open]").click());
  await page.waitForSelector("#smdPrep .pn-lsn-tx", { timeout: 8000 });
  // own = the picture the lesson itself names (step.vis); linked redrawn figures (.pn-rfig-img) may share a step
  let les = 0, bad = 0;
  for (let i = 0; i < 30 && !(await page.$("#smdPrep .pn-lsn-fin")); i++) {
    await sleep(700);
    const s = await page.evaluate(() => {
      const st = document.querySelector("#smdPrep .pn-lsn-step");
      return { inl: st ? st.querySelectorAll(".igl-inl .igl-strip-it").length : 0, own: st ? st.querySelectorAll("img:not(.igl-inl img):not(.pn-rfig-img)").length : 0 };
    });
    if (s.inl && s.own) bad++;
    if (s.inl && !les) await shot("prep");
    les += s.inl;
    await page.evaluate(() => { const b = document.querySelector("#smdPrep [data-act=l-next]"); b && b.click(); });
  }
  ok(les > 0, "PrepNucleus: the CKD lesson shows bank pictures on steps without their own (" + les + ")");
  ok(bad === 0, "PrepNucleus: a step with its own picture gets no bank picture");

  ok(errs.length === 0, "no uncaught error " + JSON.stringify(errs.slice(0, 3)));
} finally {
  await browser.close();
  if (serve) serve.kill();
}
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
