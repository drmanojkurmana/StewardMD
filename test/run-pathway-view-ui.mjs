/* Full-screen pathway viewer (reasoning.js pathView + kb/pathways/pathway-fit.js + pathway-theme.css).
 * Owner 2026-12-05 (iPad): the page was scaled down to fit and read tiny; then "all should fit in one page on horizontal
 * or vertical mode with good visibility without compromising anything, without a need to scroll anything, in Fit mode".
 *   - tablet, landscape AND portrait: controls, the whole tree and the whole treatment card on one screen, nothing
 *     scrolls (page, card, tree panel), nothing clipped, the frame at 1:1; text and tree at a readable size on screen;
 *     Compare fits its table in the tree's place with no word split across lines; Zoom draws the tree larger;
 *   - phones: one column at the screen width, scrolled, never scaled below 0.9;
 *   - a page without the standard template stays one column; off switch smd_pathview_wide = "0".
 * USAGE: node test/run-pathway-view-ui.mjs   (serves the repo root; WWW=1 serves www/ after npm run build:www)
 *        screenshots in $SHOTS or /tmp/stewardmd-pathview
 */
import { createRequire } from "node:module"; const require = createRequire(import.meta.url); const { chromium } = require("playwright");
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(process.env.WWW ? "../www/" : "../", import.meta.url));
const port = Number(process.env.PORT || 9072), SHOTS = process.env.SHOTS || "/tmp/stewardmd-pathview";
const BREAST = "/kb/pathways/breast-cancer-total-management-decision-tree.html";
const OTHERS = ["copd-stable-total-management-gold-2026", "renal-cell-carcinoma-rcc-total-management-decision-tree", "acute-gastroenteritis-total-management-who-iap-idsa", "dravet-syndrome-total-management-international-consensus-2022-ilae-nice-ng217"];
const srv = spawn("node", [fileURLToPath(new URL("./serve.mjs", import.meta.url)), root, String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1000));
await mkdir(SHOTS, { recursive: true });
const browser = await chromium.launch();
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

async function open(w, h, url) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: true, isMobile: w < 700 });
  const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.SMD_PATHVIEW, null, { timeout: 60000 });
  await page.evaluate(() => ["introPoster", "splash", "accountGate", "introOverlay", "smdBootSplash"].forEach((k) => document.getElementById(k)?.remove()));
  await page.evaluate((u) => window.SMD_PATHVIEW.open(u, "Pathway"), url);
  await page.waitForFunction(() => { const o = document.getElementById("smdPathView"); return o && o.getAttribute("data-mode") && o.getAttribute("data-mode") !== "page"; }, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(900);
  return { page, errs };
}
// geometry inside the frame, in the frame's own CSS px, plus the frame's scale
const MEASURE = () => {
  const o = document.getElementById("smdPathView"), f = o.querySelector(".ppv-frame"), d = f.contentDocument, de = d.documentElement;
  const m = /scale\(([\d.]+)\)/.exec(f.style.transform || ""), frameScale = m ? +m[1] : 1;
  const r = (sel) => { const e = d.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
  const svg = d.getElementById("tree-svg"), vb = svg ? svg.viewBox.baseVal : null, sb = r("#tree-svg");
  // on screen = drawn scale x the viewer's scale x the app's own zoom (home.js Display zoom, 1.15 on an iPad)
  const appZoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const treeScale = svg ? Math.min(sb.w / vb.width, sb.h / vb.height) * frameScale * appZoom : 0;
  // text size on screen = computed size x the solver's zoom on the card x the app's zoom
  const cardZoom = parseFloat((d.getElementById("summary-zone") || {}).style?.zoom) || 1;
  const fs = (sel) => { const e = d.querySelector(sel); return e ? Math.round(parseFloat(getComputedStyle(e).fontSize) * cardZoom * appZoom * 10) / 10 : 0; };
  const scrolls = (e) => !!e && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1);
  const read = d.querySelector(".pw-read");
  const pn = d.querySelector(".diagram-panel");
  return { mode: o.getAttribute("data-mode"), cls: de.className, tall: /pw-tall/.test(de.className), panelScrolls: !!pn && pn.scrollHeight > pn.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(pn).overflowY), frameScale, treeScale, vw: d.defaultView.innerWidth, vh: d.defaultView.innerHeight,
    scrollW: de.scrollWidth, svg: sb, panel: r(".diagram-panel"), deck: r(".control-deck"), card: r("#summary-zone"), cmp: r("#compare-panel"), read: r(".pw-read"),
    readScrolls: read ? read.scrollHeight > read.clientHeight && /auto|scroll/.test(getComputedStyle(read).overflowY) : false,
    anyScroll: [de, d.body, read, pn, d.getElementById("compare-panel"), d.querySelector(".compare-table-wrap"), d.querySelector(".control-deck")].filter((e) => e && getComputedStyle(e).display !== "none").some(scrolls) || o.querySelector(".ppv-stage").scrollHeight > o.querySelector(".ppv-stage").clientHeight + 1,
    legendB: (r(".pw-legend") || { b: 0 }).b, deckInside: (() => { const c = r(".widget-container"), k = r(".control-deck"); return !!c && !!k && k.b <= c.b + 1; })(),
    seqFs: fs("#sum-sequence"), metaFs: fs(".meta-block > .lumi-body-s"), verdictFs: fs("#sum-verdict"),
    warnBeforeMeta: (() => { const a = r("#sum-warning-box"), b = r(".summary-meta-grid"); return a && b ? a.y < b.y : false; })() };
};

try {
  // tablets, both ways up: everything on one screen, nothing scrolls
  const TABS = [[1180, 820, 0.68, 14], [1133, 744, 0.62, 13], [1366, 1024, 0.82, 16], [820, 1180, 0.7, 14], [744, 1133, 0.62, 13], [1032, 1376, 0.8, 16]];
  for (const [w, h, minTree, minTxt] of TABS) {
    const { page, errs } = await open(w, h, BREAST);
    const g = await page.evaluate(MEASURE);
    const tag = `${w}x${h} ${w > h ? "landscape" : "portrait"}`;
    ok(g.mode === "wide" && /pw-wide/.test(g.cls), `${tag}: one-screen fit (${g.mode} ${g.cls.replace("pw-fit pw-wide", "").trim()})`);
    ok(g.frameScale === 1, `${tag}: frame not scaled (${g.frameScale})`);
    ok(!g.anyScroll, `${tag}: nothing scrolls (page, card, tree panel, controls)`);
    ok(g.svg.y >= g.panel.y - 1 && g.svg.b <= g.panel.b + 1 && g.svg.x >= g.panel.x - 1 && g.svg.r <= g.panel.r + 1 && g.panel.b <= g.vh + 1, `${tag}: whole tree on screen`);
    ok(g.card.b <= g.vh + 1 && g.deckInside && g.legendB <= g.vh + 1 && g.scrollW <= g.vw + 1, `${tag}: whole card, controls and key on screen`);
    ok(g.treeScale >= minTree, `${tag}: tree on screen at ${g.treeScale.toFixed(2)} (>= ${minTree}; was 0.46 shrunk)`);
    ok(g.seqFs >= minTxt + 0.5 && g.metaFs >= minTxt - 1.5, `${tag}: treatment text on screen plan ${g.seqFs}px, details ${g.metaFs}px`);
    ok(g.warnBeforeMeta, `${tag}: clinical guardrail before the details`);
    await page.screenshot({ path: `${SHOTS}/${w}x${h}-fit.png` });
    if (w === 1180 || w === 820) {
      for (let k = 0; k < 2; k++) { // another biomarker, then another subtype: still fits
        await page.evaluate((k) => { const d = document.querySelector("#smdPathView .ppv-frame").contentDocument; (k ? d.querySelector("[data-group]:not(.is-active)") : d.querySelector("[data-biomarker]:not(.is-active)")).click(); }, k);
        await page.waitForTimeout(500);
        const g2 = await page.evaluate(MEASURE);
        ok(g2.mode === "wide" && !g2.anyScroll && g2.card.b <= g2.vh + 1 && g2.svg.b <= g2.panel.b + 1, `${tag}: still fits after changing the ${k ? "subtype" : "biomarker"}`);
      }
      await page.evaluate(() => document.querySelector("#smdPathView .ppv-frame").contentDocument.getElementById("compare-toggle").click());
      await page.waitForTimeout(500);
      const c = await page.evaluate(MEASURE);
      ok(c.cmp && c.cmp.b <= c.vh + 1 && !c.anyScroll, `${tag}: Compare table fits in the tree's place, no scroll, no word split`);
      await page.screenshot({ path: `${SHOTS}/${w}x${h}-compare.png` });
      await page.evaluate(() => document.querySelector("#smdPathView .ppv-frame").contentDocument.getElementById("compare-toggle").click());
      await page.waitForTimeout(400);
      const g3 = await page.evaluate(MEASURE);
      await page.click("#smdPathView .ppv-fit"); await page.waitForTimeout(500);
      const z = await page.evaluate(MEASURE);
      ok(/pw-zoom/.test(z.cls) && z.treeScale > g3.treeScale * 1.2 && z.frameScale === 1, `${tag}: Zoom draws the tree larger (${z.treeScale.toFixed(2)})`);
      await page.click("#smdPathView .ppv-fit"); await page.waitForTimeout(500);
      const back = await page.evaluate(MEASURE);
      ok(!/pw-zoom/.test(back.cls) && !back.anyScroll && Math.abs(back.treeScale - g3.treeScale) < 0.03, `${tag}: Fit returns to one screen (${back.treeScale.toFixed(2)})`);
      await page.setViewportSize({ width: h, height: w }); await page.waitForTimeout(800);
      const rot = await page.evaluate(MEASURE);
      ok(rot.mode === "wide" && !rot.anyScroll && rot.card.b <= rot.vh + 1 && rot.svg.b <= rot.panel.b + 1, `${tag} rotated: still one screen, nothing scrolls`);
    }
    ok(errs.length === 0, `${tag}: no page errors ${errs.slice(0, 2).join(" | ")}`);
    await page.close();
  }
  // phones: one column, at (near) full size, scrolled
  for (const [w, h] of [[390, 844], [360, 780]]) {
    const { page, errs } = await open(w, h, BREAST);
    const g = await page.evaluate(MEASURE);
    ok(g.mode === "flow", `${w}x${h}: one column (${g.mode})`);
    ok(g.frameScale >= 0.9, `${w}x${h}: page not shrunk to fit the height (frame scale ${g.frameScale}; was 0.49 on a phone)`);
    ok(g.treeScale >= 0.5, `${w}x${h}: tree at ${g.treeScale.toFixed(2)} on screen`);
    ok(g.scrollW <= g.vw + 1, `${w}x${h}: no sideways overflow`);
    ok(g.deck.x >= 8 && g.card.x >= 8, `${w}x${h}: cards keep a side gutter`);
    ok(await page.evaluate(() => { const s = document.querySelector("#smdPathView .ppv-stage"); return s.scrollHeight > s.clientHeight && /auto|scroll/.test(getComputedStyle(s).overflowY); }), `${w}x${h}: scrolls top to bottom`);
    ok(g.seqFs >= 16 && g.metaFs >= 14 && g.warnBeforeMeta, `${w}x${h}: treatment text ${g.seqFs}/${g.metaFs}px on screen, guardrail before details`);
    await page.screenshot({ path: `${SHOTS}/${w}x${h}-flow.png` });
    ok(errs.length === 0, `${w}x${h}: no page errors ${errs.slice(0, 2).join(" | ")}`);
    await page.close();
  }
  // other pages on the standard template, both ways up
  for (const id of OTHERS) for (const [w, h] of [[1180, 820], [820, 1180]]) {
    const { page, errs } = await open(w, h, `/kb/pathways/${id}.html`);
    const g = await page.evaluate(MEASURE);
    ok(g.mode === "wide" && g.frameScale === 1 && !g.anyScroll && g.card.b <= g.vh + 1 && g.svg.b <= g.panel.b + 1 && g.scrollW <= g.vw + 1, `${id} ${w}x${h}: one screen, nothing scrolls (tree ${g.treeScale.toFixed(2)}, plan text ${g.seqFs}px)`);
    ok(errs.length === 0, `${id} ${w}x${h}: no page errors`);
    await page.close();
  }
  {
    const { page } = await open(1180, 820, "/kb/pathways/oncology-hyponatremia-clinical-decision-tree.html");
    const g = await page.evaluate(MEASURE);
    ok(g.mode === "flow" && !/pw-wide/.test(g.cls) && g.frameScale >= 0.9, `non-standard page stays one column (${g.mode}, ${g.frameScale})`);
    await page.close();
  }
  {
    // per-device off switch: one column on the iPad too, still not shrunk to fit the height
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, hasTouch: true });
    await page.addInitScript(() => { try { localStorage.setItem("smd_pathview_wide", "0"); } catch (_) {} });
    await page.goto(`http://localhost:${port}/`);
    await page.waitForFunction(() => window.SMD_PATHVIEW, null, { timeout: 60000 });
    await page.evaluate((u) => window.SMD_PATHVIEW.open(u, "Pathway"), BREAST);
    await page.waitForTimeout(2500);
    const g = await page.evaluate(MEASURE);
    ok(g.mode === "flow" && !/pw-wide/.test(g.cls) && g.frameScale >= 0.9, `smd_pathview_wide=0: one column, not shrunk (${g.mode}, ${g.frameScale})`);
    await page.close();
  }
} finally {
  await browser.close(); srv.kill();
}
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
