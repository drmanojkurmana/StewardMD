/* Full-screen pathway viewer (reasoning.js pathView + kb/pathways/pathway-fit.js + pathway-theme.css), owner 2026-12-05:
 * on the iPad the page was scaled down to fit the screen height and read tiny. Now nothing is shrunk to fit the height:
 *   - iPad landscape: two panes, controls + treatment card on the left, the whole tree on the right, the frame at 1:1;
 *     the tree drawn at a readable scale, the reading pane scrolls on its own, Compare puts its table where the tree was;
 *   - iPad portrait and phone: one column at the screen width, scrolled top to bottom, never scaled below 0.9;
 *   - Zoom draws the tree larger, panned inside its own panel;
 *   - a page without the standard template stays one column.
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
  const fs = (sel) => { const e = d.querySelector(sel); return e ? parseFloat(getComputedStyle(e).fontSize) : 0; };
  const read = d.querySelector(".pw-read");
  const pn = d.querySelector(".diagram-panel");
  return { mode: o.getAttribute("data-mode"), cls: de.className, tall: /pw-tall/.test(de.className), panelScrolls: !!pn && pn.scrollHeight > pn.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(pn).overflowY), frameScale, treeScale, vw: d.defaultView.innerWidth, vh: d.defaultView.innerHeight,
    scrollW: de.scrollWidth, svg: sb, panel: r(".diagram-panel"), deck: r(".control-deck"), card: r("#summary-zone"), cmp: r("#compare-panel"), read: r(".pw-read"),
    readScrolls: read ? read.scrollHeight > read.clientHeight && /auto|scroll/.test(getComputedStyle(read).overflowY) : false,
    seqFs: fs("#sum-sequence"), metaFs: fs(".meta-block > .lumi-body-s"), verdictFs: fs("#sum-verdict"),
    warnBeforeMeta: (() => { const a = r("#sum-warning-box"), b = r(".summary-meta-grid"); return a && b ? a.y < b.y : false; })() };
};

try {
  // iPad landscape (11-inch) and iPad mini landscape
  for (const [w, h, minTree] of [[1180, 820, 0.78], [1133, 744, 0.68], [1366, 1024, 0.9]]) {
    const { page, errs } = await open(w, h, BREAST);
    const g = await page.evaluate(MEASURE);
    ok(g.mode === "wide" && /pw-wide/.test(g.cls), `${w}x${h}: two-pane layout (${g.mode})`);
    ok(g.frameScale === 1, `${w}x${h}: page not scaled down (frame scale ${g.frameScale})`);
    ok(g.treeScale >= minTree, `${w}x${h}: tree on screen at ${g.treeScale.toFixed(2)} (>= ${minTree}; was 0.46 when the page was shrunk)`);
    ok(g.deck.r <= g.panel.x && g.card.r <= g.panel.x, `${w}x${h}: controls and treatment left of the tree`);
    ok(g.svg.x >= g.panel.x - 1 && g.svg.r <= g.panel.r + 1 && g.panel.b <= g.vh + 1 && (g.tall ? g.panelScrolls : g.svg.y >= g.panel.y - 1 && g.svg.b <= g.panel.b + 1), `${w}x${h}: tree inside its panel${g.tall ? " (long tree: fills the width, scrolls in the panel)" : ", whole tree on screen"}`);
    ok(g.scrollW <= g.vw + 1, `${w}x${h}: no sideways overflow (${g.scrollW} <= ${g.vw})`);
    ok(g.read.b <= g.vh + 1 && g.readScrolls, `${w}x${h}: treatment pane on screen and scrolls on its own`);
    ok(g.seqFs >= 17 && g.verdictFs >= 22 && g.metaFs >= 15, `${w}x${h}: treatment text at reading size (plan ${g.seqFs}px, title ${g.verdictFs}px, details ${g.metaFs}px)`);
    ok(g.warnBeforeMeta, `${w}x${h}: clinical guardrail shown before the details`);
    await page.screenshot({ path: `${SHOTS}/${w}x${h}-wide.png` });
    if (w === 1180) {
      await page.evaluate(() => document.querySelector("#smdPathView .ppv-frame").contentDocument.querySelector('[data-biomarker]:not(.is-active)').click());
      await page.waitForTimeout(400);
      const g2 = await page.evaluate(MEASURE);
      ok(g2.mode === "wide" && /pw-wide/.test(g2.cls) && g2.treeScale >= minTree, `${w}x${h}: still two panes after changing the biomarker (tree ${g2.treeScale.toFixed(2)})`);
      await page.evaluate(() => document.querySelector("#smdPathView .ppv-frame").contentDocument.getElementById("compare-toggle").click());
      await page.waitForTimeout(400);
      const c = await page.evaluate(MEASURE);
      ok(c.cmp && c.cmp.x >= c.deck.r && c.cmp.b <= c.vh + 1, `${w}x${h}: Compare table takes the tree's place on the right`);
      await page.screenshot({ path: `${SHOTS}/${w}x${h}-compare.png` });
      await page.evaluate(() => document.querySelector("#smdPathView .ppv-frame").contentDocument.getElementById("compare-toggle").click());
      await page.click("#smdPathView .ppv-fit"); await page.waitForTimeout(500);
      const z = await page.evaluate(MEASURE);
      ok(/pw-zoom/.test(z.cls) && z.treeScale > g.treeScale * 1.2 && z.frameScale === 1, `${w}x${h}: Zoom draws the tree larger (${z.treeScale.toFixed(2)}) in its own panel`);
      ok(await page.evaluate(() => { const p = document.querySelector("#smdPathView .ppv-frame").contentDocument.querySelector(".diagram-panel"); return p.scrollWidth > p.clientWidth || p.scrollHeight > p.clientHeight; }), `${w}x${h}: zoomed tree pans inside its panel`);
      await page.screenshot({ path: `${SHOTS}/${w}x${h}-zoom.png` });
      await page.click("#smdPathView .ppv-fit"); await page.waitForTimeout(400);
      const back = await page.evaluate(MEASURE);
      ok(!/pw-zoom/.test(back.cls) && back.treeScale < z.treeScale && back.treeScale >= minTree, `${w}x${h}: Fit returns to the fitted tree (${back.treeScale.toFixed(2)})`);
      // rotate to portrait: one column again
      await page.setViewportSize({ width: 820, height: 1180 }); await page.waitForTimeout(700);
      const p = await page.evaluate(MEASURE);
      ok(p.mode === "flow" && !/pw-wide/.test(p.cls) && p.frameScale >= 0.9, `${w}x${h} rotated to portrait: one column, not shrunk (${p.frameScale})`);
    }
    ok(errs.length === 0, `${w}x${h}: no page errors ${errs.slice(0, 2).join(" | ")}`);
    await page.close();
  }
  // iPad portrait and phones: one column, at (near) full size, scrolled
  for (const [w, h] of [[820, 1180], [1032, 1376], [390, 844], [360, 780]]) {
    const { page, errs } = await open(w, h, BREAST);
    const g = await page.evaluate(MEASURE);
    ok(g.mode === "flow", `${w}x${h}: one column (${g.mode})`);
    ok(g.frameScale >= 0.9, `${w}x${h}: page not shrunk to fit the height (frame scale ${g.frameScale}; was 0.49 on a phone)`);
    ok(g.treeScale >= (w < 700 ? 0.5 : 1), `${w}x${h}: tree at ${g.treeScale.toFixed(2)} on screen`);
    ok(g.scrollW <= g.vw + 1, `${w}x${h}: no sideways overflow`);
    ok(g.deck.x >= 8 && g.card.x >= 8, `${w}x${h}: cards keep a side gutter`);
    ok(await page.evaluate(() => { const s = document.querySelector("#smdPathView .ppv-stage"); return s.scrollHeight > s.clientHeight && /auto|scroll/.test(getComputedStyle(s).overflowY); }), `${w}x${h}: scrolls top to bottom`);
    ok(g.seqFs >= 17 && g.metaFs >= 15 && g.warnBeforeMeta, `${w}x${h}: treatment text ${g.seqFs}/${g.metaFs}px, guardrail before details`);
    await page.screenshot({ path: `${SHOTS}/${w}x${h}-flow.png` });
    ok(errs.length === 0, `${w}x${h}: no page errors ${errs.slice(0, 2).join(" | ")}`);
    await page.close();
  }
  // other pages on the standard template, and the one page that is not
  for (const id of OTHERS) {
    const { page, errs } = await open(1180, 820, `/kb/pathways/${id}.html`);
    const g = await page.evaluate(MEASURE);
    ok(g.mode === "wide" && g.frameScale === 1 && g.treeScale >= 0.78 && g.scrollW <= g.vw + 1 && (g.tall ? g.panelScrolls : g.svg.b <= g.panel.b + 1), `${id}: two panes, tree ${g.treeScale.toFixed(2)}${g.tall ? " (scrolls in its panel)" : ""}, fits`);
    ok(g.card.y < g.vh - 160, `${id}: treatment card starts on screen (top ${Math.round(g.card.y)} of ${g.vh})`);
    ok(errs.length === 0, `${id}: no page errors`);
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
