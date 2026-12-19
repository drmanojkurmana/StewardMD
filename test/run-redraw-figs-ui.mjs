/* test/run-redraw-figs-ui.mjs — Unified headless UI verification for StewardMD redrawn textbook figures.
 * Verifies flag OFF (complete no-op, zero extra fetches) and flag ON (?redrawfigs=1) at 390x844 in light and dark:
 *   - MaiK answer strip (.maik-rfigs) renders thumbnail + fact text, loads local WebP, opens #smdImgLib viewer
 *   - PrepNucleus lesson (med-acs) renders linked figure (.pn-rfigs), loads local WebP, opens zoom viewer
 *   - CliniX pathway (copd) renders linked figure (.cx-redraw-fig)
 *   - Image Library shows base count (15,330) when off vs 22,334 when on
 *   - Image Library Procedure filter renders an animated procedure figure (800x450 WebP)
 *
 * USAGE: node test/run-redraw-figs-ui.mjs   (WEB_DIR=~/prep-data/imgbank/web)
 */
import { spawn, execSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { freePort } from "./free-port.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const WEB_DIR = process.env.WEB_DIR || join(homedir(), "prep-data", "imgbank", "web");
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); }
catch { pw = require(join(execSync("npm root -g").toString().trim(), "playwright")); }

const port = process.env.PORT || await freePort();
const BASE = (process.env.BASE || `http://localhost:${port}/`).replace(/\/?$/, "/");

let serveProc = null;
try { await fetch(BASE); } catch {
  serveProc = spawn("node", [join(HERE, "serve.mjs"), ROOT, String(port)], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) {
    try { await fetch(BASE); break; } catch { await sleep(200); }
  }
}

let fails = 0;
const ok = (cond, msg) => {
  console.log((cond ? "PASS " : "FAIL ") + msg);
  if (!cond) fails++;
};

async function assertAntiSave(page, containerSel, imgSel, label) {
  const res = await page.evaluate(({ cSel, iSel }) => {
    const root = document.querySelector(cSel);
    if (!root) return { ok: false, reason: "missing container " + cSel };
    const imgs = Array.from(root.querySelectorAll(iSel));
    if (!imgs.length) return { ok: false, reason: "no images matching " + iSel + " inside " + cSel };

    function hasTouchCalloutRule(img) {
      try {
        const inlineVal = img.style && img.style.webkitTouchCallout;
        if (inlineVal === "none") return true;
        const comp = getComputedStyle(img).getPropertyValue("-webkit-touch-callout");
        if (comp === "none") return true;
        for (const sheet of Array.from(document.styleSheets || [])) {
          let rules;
          try { rules = sheet.cssRules; } catch { continue; }
          if (!rules) continue;
          for (const rule of Array.from(rules)) {
            if (!rule.selectorText || !rule.style) continue;
            if (!/-webkit-touch-callout\s*:\s*none/i.test(rule.style.cssText)) continue;
            try {
              if (img.matches(rule.selectorText)) return true;
            } catch {}
          }
        }
      } catch {}
      return false;
    }

    for (let idx = 0; idx < imgs.length; idx++) {
      const im = imgs[idx];
      if (im.draggable !== false || im.getAttribute("draggable") !== "false") {
        return { ok: false, reason: `img[${idx}] missing draggable=false` };
      }
      const cs = getComputedStyle(im);
      const us = cs.userSelect || cs.webkitUserSelect;
      if (us !== "none") {
        return { ok: false, reason: `img[${idx}] user-select is "${us}", expected "none"` };
      }
      if (!hasTouchCalloutRule(im)) {
        return { ok: false, reason: `img[${idx}] missing -webkit-touch-callout:none` };
      }
      const evImg = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      im.dispatchEvent(evImg);
      if (!evImg.defaultPrevented) {
        return { ok: false, reason: `img[${idx}] contextmenu was NOT prevented` };
      }
      const holder = im.closest("button, .igl-vstage, .pv-stage, figure") || root;
      const evHolder = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      holder.dispatchEvent(evHolder);
      if (!evHolder.defaultPrevented) {
        return { ok: false, reason: `holder contextmenu was NOT prevented for img[${idx}]` };
      }
    }

    if (root.querySelector("a[download]")) {
      return { ok: false, reason: "found a[download] control" };
    }
    const btns = Array.from(root.querySelectorAll("button, a, [role='button']"));
    for (const b of btns) {
      const txt = ((b.textContent || "") + " " + (b.getAttribute("aria-label") || "")).trim();
      if (/\b(save|download|share|export|open in browser|open external|wikimedia|commons)\b/i.test(txt)) {
        return { ok: false, reason: "found disallowed save/share control: " + txt };
      }
    }
    return { ok: true, count: imgs.length };
  }, { cSel: containerSel, iSel: imgSel });
  ok(res.ok, `${label}: anti-save (${res.ok ? res.count + " img(s), touch-callout:none, user-select:none, draggable=false, contextmenu prevented, no save/share" : res.reason})`);
}

async function assertLegendCredit(page, figSel, imgSel, label, opts = {}) {
  const res = await page.evaluate(({ fSel, iSel, checkAbove }) => {
    const fig = document.querySelector(fSel);
    if (!fig) return { ok: false, reason: "missing figure " + fSel };
    const im = fig.querySelector(iSel);
    if (!im) return { ok: false, reason: "missing image " + iSel + " inside " + fSel };
    const cap = fig.querySelector("figcaption");
    if (!cap) return { ok: false, reason: "missing figcaption inside " + fSel };
    const legEl = cap.querySelector(".smd-rfig-leg");
    if (!legEl) return { ok: false, reason: "missing .smd-rfig-leg inside figcaption" };
    const legText = (legEl.textContent || "").replace(/\s+/g, " ").trim();
    if (legText.length < 5) return { ok: false, reason: "legend text too short: " + JSON.stringify(legText) };
    if (/[\u2013\u2014]/.test(legText)) return { ok: false, reason: "legend contains em/en dash: " + legText };
    const crEl = cap.querySelector(".smd-attrib");
    if (!crEl) return { ok: false, reason: "missing (i) credit line inside figcaption" };
    const crText = (crEl.textContent || "").replace(/\s+/g, " ").trim();
    if (crText !== "Image attribution and license" || !/StewardMD original/i.test(crEl.getAttribute("data-smd-attrib")) || /Credits: StewardMD/i.test(cap.textContent)) {
      return { ok: false, reason: `credit text mismatch: ${JSON.stringify(crText)}` };
    }
    const legCs = getComputedStyle(legEl);
    const crCs = getComputedStyle(crEl);
    const legPx = parseFloat(legCs.fontSize) || 0;
    if (legPx < 12.5 || legPx > 15) {
      return { ok: false, reason: `legend font-size ${legPx}px outside 13..14px range` };
    }
    if (legCs.visibility === "hidden" || legCs.display === "none" || crCs.visibility === "hidden" || crCs.display === "none") {
      return { ok: false, reason: "legend or credit is hidden" };
    }
    if (checkAbove) {
      const imR = im.getBoundingClientRect();
      const capR = cap.getBoundingClientRect();
      if (capR.top < imR.bottom - 6) {
        return { ok: false, reason: `figcaption top (${capR.top.toFixed(1)}) above img bottom (${imR.bottom.toFixed(1)})` };
      }
    }
    return { ok: true, legLen: legText.length, legPx };
  }, { fSel: figSel, iSel: imgSel, checkAbove: opts.checkAbove !== false });
  ok(res.ok, `${label}: legend + credit (${res.ok ? `len=${res.legLen}, ${res.legPx}px, credit behind (i)` : res.reason})`);
}

const BANK_CLIENT_STUB = `
  window.PREP_BANK_CLIENT = {
    ensureSession: function () { return Promise.resolve(true); },
    getSession: function () { return Promise.resolve({ sessionId: "s1" }); },
    mediaHosts: function () { return [String(window.SMD_API_BASE || "")]; },
    mediaHostFailed: function () {},
    clearSession: function () {},
    signImageUrl: function (u) { return u; },
    isGatedPath: function (p) { return !/^(?:health|status)/.test(String(p || "")); }
  };
`;

const MAIK_STUBS = `
  (function () {
    if (window.SMD_AI) {
      SMD_AI.setFlag && SMD_AI.setFlag(true);
      var fake = function () {
        return Promise.resolve({
          text: "## Clinical overview\\nSeldinger technique uses a hollow needle, guidewire, dilator, and catheter for safe vascular cannulation."
        });
      };
      SMD_AI.explainGrounded = fake;
      SMD_AI.explainGroundedStream = fake;
      SMD_AI.figures = function () { return Promise.resolve({ figures: [] }); };
    }
    window.StewardRAG = {
      ready: function () { return Promise.resolve(); },
      buildPackage: function (assess, opts) {
        return Promise.resolve({ retrieved: [], grounding: [], reasoning: { differential: [] }, question: (opts && opts.question) || "" });
      }
    };
    try {
      localStorage.setItem("smd_maik_v2", "1");
      localStorage.setItem("stewardmd.maikEngine", "cloud");
      localStorage.setItem("smd_prep", "1");
      localStorage.setItem("smd_prep_onboard", "1");
      localStorage.removeItem("smd_prep_v1");
    } catch (e) {}
  })();
`;

async function dismissGates(page) {
  await page.evaluate(() => {
    ["introPoster", "splash", "accountGate", "introOverlay", "smdBootSplash", "verifyGate", "pnSetup", "pnOnboard"]
      .forEach((id) => { const el = document.getElementById(id); if (el) el.remove(); });
  });
}

async function setupContext(browser, dsf = 1) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: dsf,
    isMobile: true,
    hasTouch: true,
  });
  await ctx.addInitScript(`
    window.SMD_PREP_ONBOARD = false;
    window.confirm = function () { return true; };
    ${BANK_CLIENT_STUB}
  `);
  await ctx.route("**/prep-bank-client.js*", (route) => {
    route.fulfill({ status: 200, contentType: "application/javascript", body: BANK_CLIENT_STUB });
  });
  await ctx.route("**/api/prep/bank/figs-redraw/**", (route) => {
    const url = new URL(route.request().url());
    const rel = url.pathname.replace(/^.*\/api\/prep\/bank\/figs-redraw\//, "");
    const safeRel = normalize(rel).replace(/^(\.\.[/\\])+/, "");
    // Exact copies (<book>-x/) and the small copies of the 2026-12-17 photos sit beside the older small ones.
    const fp = [join(WEB_DIR, safeRel), join(WEB_DIR, "..", "exact", "web", safeRel), join(WEB_DIR, "..", "exact", "small", safeRel), join(WEB_DIR, "..", "p12", "web", safeRel)].find(existsSync) || "";
    if (!fp) {
      route.fulfill({ status: 404, body: "Not found: " + safeRel });
      return;
    }
    route.fulfill({
      status: 200,
      contentType: /\.jpg$/.test(fp) ? "image/jpeg" : "image/webp",
      headers: { "access-control-allow-origin": "*", "cache-control": "no-store" },
      body: readFileSync(fp),
    });
  });
  // Stub non-redraw /api/ calls cleanly so tests never depend on external network
  await ctx.route("**/api/**", (route) => {
    const url = route.request().url();
    if (url.includes("/api/prep/bank/figs-redraw/")) return route.fallback();
    if (url.includes("/api/ai/")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, text: "Stubbed." }) });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ ok: false }) });
  });
  return ctx;
}

async function openMaikAndAsk(page, query) {
  await page.evaluate(MAIK_STUBS);
  let opened = false;
  for (let i = 0; i < 15 && !opened; i++) {
    await page.evaluate(() => {
      const btn = document.querySelector('[data-act="askai"]');
      if (btn) btn.click();
    });
    await sleep(250);
    opened = await page.evaluate(() => !!document.getElementById("maikQ"));
  }
  if (!opened) return false;
  await page.evaluate((q) => {
    const inp = document.getElementById("maikQ");
    inp.value = q;
    document.getElementById("maikSend").click();
  }, query);
  await page.waitForSelector("#maikBody .maik-b.ai .maik-fb, #maikBody .maik-b.ai .maik-answer, #maikBody .maik-b.ai p", { timeout: 15000 });
  return true;
}

async function closeMaik(page) {
  await page.evaluate(() => {
    const b = document.getElementById("maikClose");
    if (b) b.click();
    const s = document.getElementById("maikSheet");
    if (s) s.classList.remove("on");
  });
  await sleep(250);
}

async function openMedAcsLessonStep6(page) {
  await page.evaluate(() => {
    localStorage.setItem("smd_prep", "1");
    localStorage.setItem("smd_prep_onboard", "1");
    PREP.open({ subject: "medicine" });
  });
  await page.waitForFunction(() => !!(window.PREP_LESSONS && document.querySelector("#smdPrep .pn-mod[data-m=med-acs]")), null, { timeout: 25000 });
  await page.evaluate(() => {
    const w = document.getElementById("pnSetup");
    if (w) w.remove();
    document.querySelector("#smdPrep .pn-mod[data-m=med-acs]").click();
  });
  await page.waitForSelector("#smdPrep [data-act=l-open]", { timeout: 10000 });
  await page.evaluate(() => document.querySelector("#smdPrep [data-act=l-open]").click());
  await page.waitForSelector("#smdPrep .pn-lsn-tx", { timeout: 10000 });
  const stepResults = [];
  for (let i = 0; i < 6; i++) {
    await sleep(150);
    const hasFig = await page.evaluate(() => document.querySelectorAll("#smdPrep .pn-rfig").length);
    stepResults.push(hasFig);
    if (i < 5) {
      await page.evaluate(() => { const b = document.querySelector("#smdPrep [data-act=l-next]"); if (b) b.click(); });
    }
  }
  return stepResults;
}

const browser = await pw.chromium.launch({ args: ["--no-sandbox"] });
try {
  /* ── 1. FLAG OFF (default / ?redrawfigs=0) ─────────────────────────────── */
  console.log("\n--- 1. Flag OFF (390x844, light) ---");
  {
    const ctx = await setupContext(browser);
    const page = await ctx.newPage();
    const errs = [];
    const fetched = [];
    page.on("pageerror", (e) => errs.push(String((e && e.message) || e)));
    page.on("request", (req) => {
      const u = req.url();
      if (/maik-figs-(data|vec)|redraw-figures-links|-redraw(?:-\d+)?\.json|figs-redraw/.test(u)) fetched.push(u);
    });

    await page.goto(BASE + "?redrawfigs=0&prep=1", { waitUntil: "load" });
    await page.waitForFunction(() => !!(window.SMD_AI && window.SMD_IMGLIB && window.SMD_MAIK_FIGS && window.PREP), null, { timeout: 40000 });
    await dismissGates(page);

    ok(await page.evaluate(() => SMD_MAIK_FIGS.flagOn() === false && SMD_IMGLIB.redrawFigsOn() === false),
      "flag OFF: SMD_MAIK_FIGS.flagOn() and SMD_IMGLIB.redrawFigsOn() are both false");

    const maikOk = await openMaikAndAsk(page, "Seldinger technique central venous cannulation");
    ok(maikOk, "flag OFF: MaiK opens and answers");
    await sleep(600);
    ok(await page.evaluate(() => document.querySelectorAll("#maikBody .maik-rfigs, #maikBody .maik-rfig").length === 0),
      "flag OFF: MaiK answer renders zero .maik-rfigs figures");
    await closeMaik(page);

    const stepCounts = await openMedAcsLessonStep6(page);
    ok(stepCounts.every((n) => n === 0), "flag OFF: PrepNucleus med-acs lesson renders zero .pn-rfig across all steps");
    await page.evaluate(() => { try { PREP.close(); } catch (e) {} });

    await page.evaluate(() => { window.CLINIX && CLINIX.open(); });
    await page.waitForFunction(() => !!(window.SMD_CLINIX_SCREENS), null, { timeout: 25000 });
    await page.evaluate(() => {
      if (window.SMD_PRO) { SMD_PRO.isProSync = () => true; SMD_PRO.isPro = () => Promise.resolve(true); }
      SMD_CLINIX_SCREENS.openDisease("copd");
    });
    await page.waitForSelector("#clinixScroll", { timeout: 10000 });
    await sleep(300);
    ok(await page.evaluate(() => document.querySelectorAll("#clinixScroll .cx-redraw-fig").length === 0),
      "flag OFF: CliniX copd pathway renders zero .cx-redraw-fig");
    await page.evaluate(() => { try { CLINIX.close(); } catch (e) {} });

    // Phase 1 Flag OFF checks: KB disease, Protocol, Neo
    await page.evaluate(() => { try { window.DX && DX.openRef("copd_exac_ni", { standalone: true }); } catch (e) {} });
    await sleep(400);
    ok(await page.evaluate(() => document.querySelectorAll(".kbr-redraw-fig").length === 0),
      "flag OFF: Knowledge Library renders zero .kbr-redraw-fig");
    await page.evaluate(() => { try { var b = document.getElementById("dxMgmtBack"); if (b) b.click(); } catch (e) {} });

    await page.evaluate(() => { try { window.SMD_KBPROTO && SMD_KBPROTO.open({ id: "acute-asthma-adult" }); } catch (e) {} });
    await sleep(400);
    ok(await page.evaluate(() => document.querySelectorAll(".kbp-redraw-fig").length === 0),
      "flag OFF: Clinical Protocol renders zero .kbp-redraw-fig");
    await page.evaluate(() => { try { document.querySelectorAll(".sb-ov").forEach((el) => el.removeAttribute("open")); var r = document.getElementById("sbref"); if (r) { r.classList.remove("on"); r.hidden = true; } } catch (e) {} });

    await page.evaluate(() => { try { window.SMD_NEO_HUB && SMD_NEO_HUB.open("bili"); } catch (e) {} });
    await sleep(350);
    ok(await page.evaluate(() => document.querySelectorAll("#neoHub .nh-redraw-fig").length === 0),
      "flag OFF: Neonatal Bilirubin renders zero .nh-redraw-fig");
    await page.evaluate(() => { try { SMD_NEO_HUB.close(); } catch (e) {} });

    await page.evaluate(() => SMD_IMGLIB.open());
    await page.waitForSelector("#smdImgLib .igl-count", { timeout: 10000 });
    await page.waitForFunction(() => /15,330/.test((document.querySelector("#smdImgLib .igl-count") || {}).textContent || ""), null, { timeout: 10000 });
    ok(await page.evaluate(() => /15,330/.test(document.querySelector("#smdImgLib .igl-count").textContent) && !document.querySelector('[data-from="Redrawn figures"]')),
      "flag OFF: Image Library shows base count (15,330) without Redrawn figures");
    await page.evaluate(() => SMD_IMGLIB.close());

    ok(fetched.length === 0, "flag OFF: zero redraw data/image network requests (" + JSON.stringify(fetched) + ")");
    ok(errs.length === 0, "flag OFF: zero uncaught page errors (" + JSON.stringify(errs) + ")");
    await ctx.close();
  }

  /* ── 1b. Exact redrawn figures: small first look, then the exact file where the picture is shown large ── */
  {
    console.log("\n--- 1b. Small first look, then the exact picture (390x844 @3x) ---");
    const ctx = await setupContext(browser, 3);
    const page = await ctx.newPage();
    const bank = JSON.parse(readFileSync(join(ROOT, "kb/imglib/redraw-figures.json"), "utf8")).items.filter((f) => /-x\//.test(f.src) && f.w > 1600);
    const big = bank.find((f) => /\.webp$/.test(f.src)), lost = bank.find((f) => /\.jpg$/.test(f.src)), thumb = bank.filter((f) => f !== big && f !== lost)[5];
    const asked = [];
    await ctx.route("**" + lost.src + "*", (r) => r.fulfill({ status: 404, body: "" }));
    page.on("request", (r) => { const m = /figs-redraw\/[^?]+/.exec(r.url()); if (m) asked.push(m[0]); });
    await page.goto(BASE, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.SMD_REMOTE_MEDIA, null, { timeout: 40000 });
    await dismissGates(page);
    await page.evaluate(([a, b, c]) => {
      const box = document.createElement("div"); box.id = "xq"; box.style.cssText = "position:fixed;inset:0;z-index:999999;background:#fff";
      window.__seen = [];
      for (const [id, w, src] of [["xqA", 360, a], ["xqB", 360, b], ["xqC", 120, c]]) {
        const i = document.createElement("img"); i.id = id; i.style.cssText = `width:${w}px;height:${w / 2}px`;
        i.addEventListener("load", () => { if (i.naturalWidth > 1) window.__seen.push(id + ":" + Math.max(i.naturalWidth, i.naturalHeight)); });
        i.setAttribute("data-kb-src", src); i.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";   // how every screen writes it
        box.appendChild(i);
      }
      document.body.appendChild(box);
    }, [big.src, lost.src, thumb.src]);
    const max = Math.max(big.w, big.h);
    await page.waitForFunction((m) => { const i = document.getElementById("xqA"); return Math.max(i.naturalWidth, i.naturalHeight) === m; }, max, { timeout: 15000 }).catch(() => {});
    await sleep(1200);
    const seen = await page.evaluate(() => window.__seen), of = (id) => seen.filter((s) => s.startsWith(id)).join();
    ok(of("xqA") === `xqA:1600,xqA:${max}`, `a large picture shows its small copy first, then the exact ${big.w}x${big.h} file (${seen})`);
    ok(of("xqB") === "xqB:1600", "when the exact file does not arrive the first look stays");
    ok(of("xqC") === "xqC:1600" && !asked.some((u) => thumb.src.endsWith(u)), "a thumbnail never downloads the exact file");
    await page.evaluate(() => { const z = document.createElement("img"); z.id = "xqZ"; z.style.cssText = "width:380px;height:300px"; z.src = document.getElementById("xqC").src; document.getElementById("xq").prepend(z); });
    const zm = Math.max(thumb.w, thumb.h);
    ok(await page.waitForFunction((m) => { const i = document.getElementById("xqZ"); return Math.max(i.naturalWidth, i.naturalHeight) === m; }, zm, { timeout: 15000 }).then(() => true, () => false), "a zoom screen that copies a thumbnail's address gets the exact file");
    await ctx.close();
  }

  /* ── 2. FLAG ON — Light & Dark modes (390x844) ────────────────────────── */
  for (const theme of ["light", "dark"]) {
    console.log(`\n--- 2. Flag ON (?redrawfigs=1, 390x844, ${theme}) ---`);
    const ctx = await setupContext(browser);
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(String((e && e.message) || e)));

    await page.goto(BASE + "?redrawfigs=1&prep=1", { waitUntil: "load" });
    await page.waitForFunction(() => !!(window.SMD_AI && window.SMD_IMGLIB && window.SMD_MAIK_FIGS && window.PREP), null, { timeout: 40000 });
    await dismissGates(page);
    await page.evaluate((isDark) => {
      if (isDark) document.body.classList.add("dark");
      else document.body.classList.remove("dark");
    }, theme === "dark");

    ok(await page.evaluate(() => SMD_MAIK_FIGS.flagOn() === true && SMD_IMGLIB.redrawFigsOn() === true),
      `${theme}: flags are ON`);

    // 2a. MaiK answer + thumbnail + viewer
    const maikOk = await openMaikAndAsk(page, "Seldinger technique central venous cannulation");
    ok(maikOk, `${theme}: MaiK sheet opens and answers`);
    await page.waitForSelector("#maikBody .maik-rfigs .maik-rfig", { timeout: 15000 });
    await page.waitForFunction(() => {
      const img = document.querySelector("#maikBody .maik-rfig-img");
      return !!(img && img.complete && img.naturalWidth > 100);
    }, null, { timeout: 15000 });

    const maikInfo = await page.evaluate(() => {
      const card = document.querySelector("#maikBody .maik-rfig");
      const img = card.querySelector(".maik-rfig-img");
      const rect = card.getBoundingClientRect();
      return {
        title: (card.querySelector(".maik-rfig-t") || {}).textContent || "",
        fact: (card.querySelector(".maik-rfig-fact") || {}).textContent || "",
        w: img.naturalWidth,
        h: img.naturalHeight,
        btnH: rect.height,
        bg: getComputedStyle(card).backgroundColor,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      };
    });
    ok(/Seldinger/i.test(maikInfo.title) && maikInfo.fact.length > 20 && maikInfo.w > 100 && maikInfo.btnH >= 44 && !maikInfo.overflow,
      `${theme}: MaiK renders Seldinger figure + fact (${maikInfo.w}x${maikInfo.h}, no overflow)`);
    await assertLegendCredit(page, "#maikBody .maik-rfigs .maik-rfig", ".maik-rfig-img", `${theme}: MaiK thumbnail`);
    await assertAntiSave(page, "#maikBody .maik-rfigs", ".maik-rfig-img", `${theme}: MaiK thumbnail`);

    // Open full-screen viewer from MaiK thumbnail
    await page.click("#maikBody .maik-rfig");
    await page.waitForSelector("#smdImgLib:not([hidden]) .igl-vimg", { timeout: 10000 });
    await page.waitForFunction(() => {
      const img = document.querySelector("#smdImgLib .igl-vimg");
      return !!(img && img.complete && img.naturalWidth > 100);
    }, null, { timeout: 10000 });
    const viewerInfo = await page.evaluate(() => ({
      open: !document.getElementById("smdImgLib").hidden,
      credit: ((document.querySelector("#smdImgLib .igl-vcredit .smd-attrib") || { getAttribute: function () { return ""; } }).getAttribute("data-smd-attrib")) || "",
      cap: (document.querySelector("#smdImgLib .igl-vcap") || {}).textContent || "",
      w: document.querySelector("#smdImgLib .igl-vimg").naturalWidth,
    }));
    ok(viewerInfo.open && viewerInfo.w > 100 && /StewardMD original/i.test(viewerInfo.credit) && viewerInfo.cap.length > 10,
      `${theme}: tapping MaiK thumbnail opens #smdImgLib viewer (${viewerInfo.credit})`);
    await assertAntiSave(page, "#smdImgLib .igl-viewer", ".igl-vimg", `${theme}: #smdImgLib viewer`);
    await page.evaluate(() => SMD_IMGLIB.back());
    ok(await page.evaluate(() => document.getElementById("smdImgLib").hidden && !!document.querySelector("#maikBody .maik-rfig")),
      `${theme}: Back closes viewer cleanly`);
    await closeMaik(page);

    // 2b. PrepNucleus lesson (med-acs step 6)
    const stepCounts = await openMedAcsLessonStep6(page);
    ok(stepCounts[5] >= 1, `${theme}: PrepNucleus med-acs step 6 shows linked figure (${JSON.stringify(stepCounts)})`);
    await page.evaluate(() => { const f = document.querySelector("#smdPrep .pn-rfig"); if (f) f.scrollIntoView(); });
    await page.waitForFunction(() => {
      const img = document.querySelector("#smdPrep .pn-rfig-img");
      return !!(img && img.complete && img.naturalWidth > 100);
    }, null, { timeout: 15000 });

    const pnInfo = await page.evaluate(() => {
      const fig = document.querySelector("#smdPrep .pn-rfig");
      const btn = fig.querySelector('button.pn-vimg');
      const img = fig.querySelector(".pn-rfig-img");
      const title = fig.querySelector(".pn-rfig-t");
      return {
        title: title ? title.textContent : "",
        w: img.naturalWidth,
        h: img.naturalHeight,
        btnH: btn.getBoundingClientRect().height,
        bg: getComputedStyle(fig).backgroundColor,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      };
    });
    const darkTokenOk = theme === "light" || pnInfo.bg === "rgb(13, 29, 35)";
    ok(/Acute Coronary Syndrome/i.test(pnInfo.title) && pnInfo.w > 100 && pnInfo.btnH >= 44 && !pnInfo.overflow && darkTokenOk,
      `${theme}: PrepNucleus figure loads (${pnInfo.w}x${pnInfo.h}, bg=${pnInfo.bg})`);
    await assertLegendCredit(page, "#smdPrep .pn-rfig", ".pn-rfig-img", `${theme}: PrepNucleus lesson figure`);
    await assertAntiSave(page, "#smdPrep .pn-rfig", ".pn-rfig-img", `${theme}: PrepNucleus lesson figure`);

    // Tap to zoom inside PrepNucleus
    await page.click('#smdPrep .pn-rfig button.pn-vimg');
    await page.waitForSelector(".pv img", { timeout: 8000 });
    await page.waitForFunction(() => {
      const im = document.querySelector(".pv img");
      return !!(im && im.complete && im.naturalWidth > 100);
    }, null, { timeout: 8000 });
    ok(await page.evaluate(() => !!document.querySelector(".pv img") && PREP_VIEWER.isOpen()), `${theme}: PrepNucleus zoom viewer opens with real WebP`);
    await assertLegendCredit(page, ".pv", ".pv-img", `${theme}: PREP_VIEWER zoom`, { checkAbove: false });
    await assertAntiSave(page, ".pv", ".pv-img", `${theme}: PREP_VIEWER zoom`);
    await page.evaluate(() => { PREP_VIEWER.close(); });
    await page.evaluate(() => { try { PREP.close(); } catch (e) {} });

    // 2c. CliniX pathway (copd)
    await page.evaluate(() => { window.CLINIX && CLINIX.open(); });
    await page.waitForFunction(() => !!(window.SMD_CLINIX_SCREENS), null, { timeout: 25000 });
    await page.evaluate(() => {
      if (window.SMD_PRO) { SMD_PRO.isProSync = () => true; SMD_PRO.isPro = () => Promise.resolve(true); }
      SMD_CLINIX_SCREENS.openDisease("copd");
    });
    await page.waitForSelector("#clinixScroll .cx-redraw-fig", { timeout: 12000 });
    await page.waitForFunction(() => {
      const im = document.querySelector("#clinixScroll .cx-redraw-img");
      return !!(im && im.complete && im.naturalWidth > 100);
    }, null, { timeout: 12000 });
    ok(await page.evaluate(() => {
      const im = document.querySelector("#clinixScroll .cx-redraw-img");
      return !!(im && im.naturalWidth > 100 && document.documentElement.scrollWidth <= window.innerWidth + 2);
    }), `${theme}: CliniX copd pathway renders linked redrawn figure`);
    await assertLegendCredit(page, "#clinixScroll .cx-redraw-fig", ".cx-redraw-img", `${theme}: CliniX pathway figure`);
    await assertAntiSave(page, "#clinixScroll .cx-redraw-fig", ".cx-redraw-img", `${theme}: CliniX pathway figure`);
    await page.evaluate(() => { try { CLINIX.close(); } catch (e) {} });

    // 2d. Image Library total (light pass)
    if (theme === "light") {
      await page.evaluate(() => SMD_IMGLIB.open());
      await page.waitForSelector("#smdImgLib .igl-count", { timeout: 10000 });
      await page.waitForFunction(() => /22,334/.test((document.querySelector("#smdImgLib .igl-count") || {}).textContent || ""), null, { timeout: 10000 });
      ok(await page.evaluate(() => /22,334/.test(document.querySelector("#smdImgLib .igl-count").textContent)),
        `${theme}: Image Library shows 22,334 total with flag ON`);

      // Image Library Procedure filter renders animated procedure figure
      await page.click('#smdImgLib .igl-sys[data-v="emergency-and-critical-care"]');
      await page.waitForSelector('#smdImgLib .igl-chip[data-k="kind"][data-v="Procedure"]', { timeout: 10000 });
      await page.click('#smdImgLib .igl-chip[data-k="kind"][data-v="Procedure"]');
      await page.waitForFunction(() => {
        const im = document.querySelector("#smdImgLib .igl-grid .igl-card img");
        return !!(im && im.complete && im.naturalWidth === 800 && im.naturalHeight === 450);
      }, null, { timeout: 12000 });
      const procInfo = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll("#smdImgLib .igl-grid .igl-card"));
        const im = cards[0] && cards[0].querySelector("img");
        return {
          countText: (document.querySelector("#smdImgLib .igl-count") || {}).textContent || "",
          cards: cards.length,
          src: im ? (im.getAttribute("data-kb-src") || im.getAttribute("src") || "") : "",
          w: im ? im.naturalWidth : 0,
          h: im ? im.naturalHeight : 0,
        };
      });
      ok(procInfo.cards === 5 && /5 images/.test(procInfo.countText) && /\/figs-redraw\/procedures\/[a-z0-9_-]+\.webp/.test(procInfo.src) && procInfo.w === 800 && procInfo.h === 450,
        `${theme}: Image Library Procedure filter renders animated procedure WebP (${procInfo.cards} cards, ${procInfo.w}x${procInfo.h})`);
      await assertAntiSave(page, "#smdImgLib .igl-grid", ".igl-card img", `${theme}: Image Library Procedure card`);

      await page.evaluate(() => SMD_IMGLIB.close());
    }

    // 2e. Phase 1 & 4b surfaces (light & dark): KB disease, Clinical Protocol, CliniX OSCE station, CliniX skill, Prep ECG atlas, Neo Bili, Ophthalmós, Narkē, Tokós
    {
      // Knowledge Library disease
      await page.evaluate(() => { window.DX && DX.openRef("copd_exac_ni", { standalone: true }); });
      await page.waitForSelector(".kbr-redraw-fig img", { state: "attached", timeout: 12000 });
      await page.evaluate(() => { const f = document.querySelector(".kbr-redraw-fig"); if (f) f.scrollIntoView(); });
      await page.waitForFunction(() => {
        const im = document.querySelector(".kbr-redraw-fig img");
        return !!(im && im.complete && im.naturalWidth > 100);
      }, null, { timeout: 12000 });
      ok(await page.evaluate(() => {
        const im = document.querySelector(".kbr-redraw-fig img");
        return !!(im && im.naturalWidth > 100 && document.documentElement.scrollWidth <= window.innerWidth + 2);
      }), `${theme}: Knowledge Library copd_exac_ni renders .kbr-redraw-fig WebP`);
      await assertLegendCredit(page, ".kbr-redraw-fig", "img.kbr-media", `${theme}: Knowledge Library figure`);
      await assertAntiSave(page, ".kbr-redraw-fig", "img.kbr-media", `${theme}: Knowledge Library figure`);
      await page.evaluate(() => { try { var b = document.getElementById("dxMgmtBack"); if (b) b.click(); var r = document.getElementById("dxOverlay"); if (r) r.classList.remove("on", "dx-reference-mode"); document.body.classList.remove("dx-lock"); } catch (e) {} });

      // Clinical Protocol (Respiratory: Acute Asthma in Adults)
      await page.evaluate(() => { window.SMD_KBPROTO && SMD_KBPROTO.open({ id: "acute-asthma-adult" }); });
      await page.waitForSelector(".kbp-redraw-fig img", { state: "attached", timeout: 12000 });
      await page.evaluate(() => { const f = document.querySelector(".kbp-redraw-fig"); if (f) f.scrollIntoView(); });
      await page.waitForFunction(() => {
        const im = document.querySelector(".kbp-redraw-fig img");
        return !!(im && im.complete && im.naturalWidth > 100);
      }, null, { timeout: 12000 });
      ok(await page.evaluate(() => {
        const im = document.querySelector(".kbp-redraw-fig img");
        return !!(im && im.naturalWidth > 100);
      }), `${theme}: Clinical Protocol acute-asthma-adult renders .kbp-redraw-fig WebP`);
      await assertLegendCredit(page, ".kbp-redraw-fig", "img.kbp-diagram-img", `${theme}: Clinical Protocol figure`);
      await assertAntiSave(page, ".kbp-redraw-fig", "img.kbp-diagram-img", `${theme}: Clinical Protocol figure`);
      await page.evaluate(() => { try { document.querySelectorAll(".sb-ov").forEach((el) => el.removeAttribute("open")); var r = document.getElementById("sbref"); if (r) { r.classList.remove("on"); r.hidden = true; } } catch (e) {} });

      // CliniX OSCE station intro (osce.caesarean.surgical_steps_complications) + Skill lesson (skill.approach.hygiene)
      await page.evaluate(() => {
        window.CLINIX && CLINIX.open();
        if (window.SMD_PRO) { SMD_PRO.isProSync = () => true; SMD_PRO.isPro = () => Promise.resolve(true); }
      });
      await page.waitForFunction(() => !!(window.SMD_CLINIX_SCREENS), null, { timeout: 15000 });
      await page.evaluate(() => SMD_CLINIX_SCREENS.openDisease("caesarean-section"));
      await page.waitForSelector('#clinixScroll [data-act="cx-station"][data-id="osce.caesarean.surgical_steps_complications"]', { timeout: 10000 });
      await page.evaluate(() => document.querySelector('#clinixScroll [data-act="cx-station"][data-id="osce.caesarean.surgical_steps_complications"]').click());
      await page.waitForSelector("#clinixScroll .cx-station .cx-redraw-fig", { timeout: 12000 });
      await page.waitForFunction(() => {
        const im = document.querySelector("#clinixScroll .cx-station .cx-redraw-img");
        return !!(im && im.complete && im.naturalWidth > 100);
      }, null, { timeout: 12000 });
      ok(await page.evaluate(() => {
        const im = document.querySelector("#clinixScroll .cx-station .cx-redraw-img");
        return !!(im && im.naturalWidth > 100);
      }), `${theme}: CliniX OSCE station osce.caesarean.surgical_steps_complications renders .cx-redraw-fig WebP`);
      await assertLegendCredit(page, "#clinixScroll .cx-station .cx-redraw-fig", ".cx-redraw-img", `${theme}: CliniX OSCE figure`);
      await assertAntiSave(page, "#clinixScroll .cx-station .cx-redraw-fig", ".cx-redraw-img", `${theme}: CliniX OSCE figure`);

      // Navigate into a CliniX skill lesson (skill.approach.hygiene) via chapter or skills screen
      await page.evaluate(() => document.querySelector('#clinixScroll [data-act="cx-back"]')?.click());
      await page.waitForSelector('#clinixScroll .cx-rail-btn', { timeout: 10000 });
      await page.evaluate(() => { document.querySelector('#clinixScroll [data-act="cx-back"]')?.click(); });
      await sleep(200);
      await page.evaluate(() => {
        var b = document.querySelector('#clinixScroll [data-act="cx-skills"]');
        if (b) b.click(); else SMD_CLINIX_SCREENS.go("skills");
      });
      await page.waitForSelector('#clinixScroll [data-act="cx-skill"][data-id="skill.approach.hygiene"]', { timeout: 10000 });
      await page.evaluate(() => document.querySelector('#clinixScroll [data-act="cx-skill"][data-id="skill.approach.hygiene"]').click());
      await page.waitForSelector("#clinixScroll .cx-lesson-prog ~ .cx-redraw-slot .cx-redraw-fig, #clinixScroll .cx-redraw-slot .cx-redraw-fig", { timeout: 12000 });
      await page.waitForFunction(() => {
        const im = document.querySelector("#clinixScroll .cx-redraw-img");
        return !!(im && im.complete && im.naturalWidth > 100);
      }, null, { timeout: 12000 });
      ok(await page.evaluate(() => {
        const im = document.querySelector("#clinixScroll .cx-redraw-img");
        return !!(im && im.naturalWidth > 100);
      }), `${theme}: CliniX skill lesson skill.approach.hygiene renders .cx-redraw-fig WebP`);
      await assertLegendCredit(page, "#clinixScroll .cx-redraw-slot .cx-redraw-fig", ".cx-redraw-img", `${theme}: CliniX skill figure`);
      await assertAntiSave(page, "#clinixScroll .cx-redraw-slot .cx-redraw-fig", ".cx-redraw-img", `${theme}: CliniX skill figure`);
      await page.evaluate(() => { try { CLINIX.close(); } catch (e) {} });

      // PrepNucleus ECG Atlas
      await page.evaluate(() => {
        localStorage.setItem("smd_prep", "1");
        localStorage.setItem("smd_prep_onboard", "1");
        PREP.open({ subject: "ss-cardiology" });
      });
      await page.waitForSelector('#smdPrep [data-act="il-ecg"]', { timeout: 15000 });
      await page.evaluate(() => document.querySelector('#smdPrep [data-act="il-ecg"]').click());
      await page.waitForSelector("#smdPrep .pn-il-redraw .pn-rfig-img", { state: "attached", timeout: 12000 });
      await page.evaluate(() => { const f = document.querySelector("#smdPrep .pn-il-redraw"); if (f) f.scrollIntoView(); });
      await page.waitForFunction(() => {
        const im = document.querySelector("#smdPrep .pn-il-redraw .pn-rfig-img");
        return !!(im && im.complete && im.naturalWidth > 100);
      }, null, { timeout: 12000 });
      ok(await page.evaluate(() => {
        const im = document.querySelector("#smdPrep .pn-il-redraw .pn-rfig-img");
        return !!(im && im.naturalWidth > 100);
      }), `${theme}: PrepNucleus ECG atlas renders .pn-il-redraw WebP`);
      await assertLegendCredit(page, "#smdPrep .pn-il-redraw .pn-rfig", ".pn-rfig-img", `${theme}: Prep ECG atlas figure`);
      await assertAntiSave(page, "#smdPrep .pn-il-redraw", ".pn-rfig-img", `${theme}: Prep ECG atlas figure`);
      await page.evaluate(() => { try { PREP.close(); } catch (e) {} });

      // Neonatal Bilirubin
      await page.evaluate(() => { window.SMD_NEO_HUB && SMD_NEO_HUB.open("bili"); });
      await page.waitForSelector("#neoHub .nh-redraw-fig img", { state: "attached", timeout: 12000 });
      await page.evaluate(() => { const f = document.querySelector("#neoHub .nh-redraw-fig"); if (f) f.scrollIntoView(); });
      await page.waitForFunction(() => {
        const im = document.querySelector("#neoHub .nh-redraw-img");
        return !!(im && im.complete && im.naturalWidth > 100);
      }, null, { timeout: 12000 });
      ok(await page.evaluate(() => {
        const im = document.querySelector("#neoHub .nh-redraw-img");
        return !!(im && im.naturalWidth > 100 && document.documentElement.scrollWidth <= window.innerWidth + 2);
      }), `${theme}: Neonatal Bilirubin renders .nh-redraw-fig WebP`);
      await assertLegendCredit(page, "#neoHub .nh-redraw-fig", ".nh-redraw-img", `${theme}: Neonatal Bilirubin figure`);
      await assertAntiSave(page, "#neoHub .nh-redraw-fig", ".nh-redraw-img", `${theme}: Neonatal Bilirubin figure`);
      await page.evaluate(() => { try { SMD_NEO_HUB.close(); } catch (e) {} });

      // Ophthalmós Learn lesson (amd-basics) -> advance to "See it" step where .oph-redraw-img mounts
      await page.evaluate(() => { window.OPHTHALMOS && OPHTHALMOS.open(); });
      await page.waitForSelector('#smdOphthalmos [data-act="lnpick"][data-t="learn"], #smdOphthalmos [data-act="lesson"]', { timeout: 20000 });
      await page.evaluate(() => {
        var pk = document.querySelector('#smdOphthalmos [data-act="lnpick"][data-t="learn"]');
        if (pk) pk.click();
      });
      await page.waitForSelector('#smdOphthalmos [data-act="lesson"][data-l="amd-basics"], #smdOphthalmos .ln-unit', { timeout: 12000 });
      await page.evaluate(() => {
        document.querySelectorAll('#smdOphthalmos .ln-unit').forEach((d) => { d.open = true; });
        var r = document.querySelector('#smdOphthalmos [data-act="lesson"][data-l="amd-basics"]');
        if (r) r.click();
      });
      for (let stp = 0; stp < 5; stp++) {
        await sleep(250);
        const found = await page.evaluate(() => !!document.querySelector("#smdOphthalmos .oph-redraw-img"));
        if (found) break;
        await page.evaluate(() => {
          const nxt = document.querySelector('#smdOphthalmos [data-act="lnnext"], #smdOphthalmos .ln-foot .oph-btn.pri');
          if (nxt) nxt.click();
        });
      }
      await page.waitForSelector("#smdOphthalmos .oph-redraw-img", { state: "attached", timeout: 15000 });
      await page.evaluate(() => { const f = document.querySelector("#smdOphthalmos .oph-redraw-img"); if (f) f.scrollIntoView(); });
      await page.waitForFunction(() => {
        const im = document.querySelector("#smdOphthalmos .oph-redraw-img");
        return !!(im && im.complete && im.naturalWidth > 100);
      }, null, { timeout: 12000 });
      ok(await page.evaluate(() => {
        const im = document.querySelector("#smdOphthalmos .oph-redraw-img");
        return !!(im && im.naturalWidth > 100);
      }), `${theme}: Ophthalmós lesson renders .oph-redraw-img WebP`);
      await assertLegendCredit(page, "#smdOphthalmos .oph-redraw-fig", ".oph-redraw-img", `${theme}: Ophthalmós figure`);
      await assertAntiSave(page, "#smdOphthalmos .oph-redraw-fig", ".oph-redraw-img", `${theme}: Ophthalmós figure`);
      await page.evaluate(() => { try { OPHTHALMOS.close(); } catch (e) {} });

      // Narkē Learn lesson (as2-bls-adult) -> advance to "See it" step where .sp-redraw-img mounts
      await page.evaluate(() => { window.NARKE && NARKE.open(); });
      await page.waitForSelector('#smdNarke [data-act="pick"][data-t="learn"], #smdNarke [data-act="lesson"]', { timeout: 20000 });
      await page.evaluate(() => {
        var pk = document.querySelector('#smdNarke [data-act="pick"][data-t="learn"]');
        if (pk) pk.click();
      });
      await page.waitForSelector('#smdNarke [data-act="lesson"][data-l="as2-bls-adult"], #smdNarke .ln-unit', { timeout: 12000 });
      await page.evaluate(() => {
        document.querySelectorAll('#smdNarke .ln-unit').forEach((d) => { d.open = true; });
        var r = document.querySelector('#smdNarke [data-act="lesson"][data-l="as2-bls-adult"]');
        if (r) r.click();
      });
      for (let stp = 0; stp < 5; stp++) {
        await sleep(250);
        const found = await page.evaluate(() => !!document.querySelector("#smdNarke .sp-redraw-img"));
        if (found) break;
        await page.evaluate(() => {
          const nxt = document.querySelector('#smdNarke [data-act="lnnext"], #smdNarke .ln-foot .sp-btn.pri');
          if (nxt) nxt.click();
        });
      }
      await page.waitForSelector("#smdNarke .sp-redraw-img", { state: "attached", timeout: 15000 });
      await page.evaluate(() => { const f = document.querySelector("#smdNarke .sp-redraw-img"); if (f) f.scrollIntoView(); });
      await page.waitForFunction(() => {
        const im = document.querySelector("#smdNarke .sp-redraw-img");
        return !!(im && im.complete && im.naturalWidth > 100);
      }, null, { timeout: 12000 });
      ok(await page.evaluate(() => {
        const im = document.querySelector("#smdNarke .sp-redraw-img");
        return !!(im && im.naturalWidth > 100);
      }), `${theme}: Narkē lesson as2-bls-adult renders .sp-redraw-img WebP`);
      await assertLegendCredit(page, "#smdNarke .sp-redraw-fig", ".sp-redraw-img", `${theme}: Narkē figure`);
      await assertAntiSave(page, "#smdNarke .sp-redraw-fig", ".sp-redraw-img", `${theme}: Narkē figure`);
      await page.evaluate(() => { try { NARKE.close(); } catch (e) {} });

      // Tokós Learn lesson (ob5-classification) -> advance to "See it" step where .sp-redraw-img mounts
      await page.evaluate(() => { window.TOKOS && TOKOS.open(); });
      await page.waitForSelector('#smdTokos [data-act="pick"][data-t="learn"], #smdTokos [data-act="lesson"]', { timeout: 20000 });
      await page.evaluate(() => {
        var pk = document.querySelector('#smdTokos [data-act="pick"][data-t="learn"]');
        if (pk) pk.click();
      });
      await page.waitForSelector('#smdTokos [data-act="lesson"][data-l="ob5-classification"], #smdTokos .ln-unit', { timeout: 12000 });
      await page.evaluate(() => {
        document.querySelectorAll('#smdTokos .ln-unit').forEach((d) => { d.open = true; });
        var r = document.querySelector('#smdTokos [data-act="lesson"][data-l="ob5-classification"]');
        if (r) r.click();
      });
      for (let stp = 0; stp < 5; stp++) {
        await sleep(250);
        const found = await page.evaluate(() => !!document.querySelector("#smdTokos .sp-redraw-img"));
        if (found) break;
        await page.evaluate(() => {
          const nxt = document.querySelector('#smdTokos [data-act="lnnext"], #smdTokos .ln-foot .sp-btn.pri');
          if (nxt) nxt.click();
        });
      }
      await page.waitForSelector("#smdTokos .sp-redraw-img", { state: "attached", timeout: 15000 });
      await page.evaluate(() => { const f = document.querySelector("#smdTokos .sp-redraw-img"); if (f) f.scrollIntoView(); });
      await page.waitForFunction(() => {
        const im = document.querySelector("#smdTokos .sp-redraw-img");
        return !!(im && im.complete && im.naturalWidth > 100);
      }, null, { timeout: 12000 });
      ok(await page.evaluate(() => {
        const im = document.querySelector("#smdTokos .sp-redraw-img");
        return !!(im && im.naturalWidth > 100);
      }), `${theme}: Tokós lesson ob5-classification renders .sp-redraw-img WebP`);
      await assertLegendCredit(page, "#smdTokos .sp-redraw-fig", ".sp-redraw-img", `${theme}: Tokós figure`);
      await assertAntiSave(page, "#smdTokos .sp-redraw-fig", ".sp-redraw-img", `${theme}: Tokós figure`);
      await page.evaluate(() => { try { TOKOS.close(); } catch (e) {} });
    }

    ok(await page.evaluate(() => {
      for (let i = 0; i < localStorage.length; i++) {
        const v = String(localStorage.getItem(localStorage.key(i)) || "");
        if (/([?&])s=[^&]+&exp=\d+&sig=/.test(v)) return false;
      }
      return true;
    }), `${theme}: no signed bank URLs written to localStorage`);
    ok(errs.length === 0, `${theme}: zero uncaught page errors (${JSON.stringify(errs)})`);
    await ctx.close();
  }
} finally {
  await browser.close();
  if (serveProc) serveProc.kill();
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
