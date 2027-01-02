/* Other names under every disease (kb/other-names.json) in the real app, built bundle, Playwright Chromium.
 *   index row, saved/recent row, disease page, related topics, universal search; phones 320-430 px, iPad, dark;
 *   no empty line for a disease without other names; kill switch ?kbother=0.
 * USAGE: bash scripts/build-www.sh && CHROME=/path/to/chromium node test/run-kb-othernames-ui.mjs [shots dir] */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require("playwright")); } catch (e) { ({ chromium } = createRequire("/opt/node-tools/node_modules/x.js")("playwright")); }
const repo = new URL("../", import.meta.url).pathname, port = 9057, SHOTS = process.argv[2] || "/tmp/smd-othernames";
mkdirSync(SHOTS, { recursive: true });
const srv = spawn("node", [repo + "test/serve.mjs", repo + "www/", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1000));
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ["--no-sandbox"] } : {});
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
async function open(qs, vp) {
  const ctx = await b.newContext({ viewport: vp || { width: 390, height: 844 }, deviceScaleFactor: 2 }); const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await p.goto(`http://localhost:${port}/index.html${qs || ""}`, { waitUntil: "load", timeout: 90000 });
  await p.waitForFunction(() => window.SB && SB.__smdKbWrapped && window.SMD_KB_READY && window.SMD_KB && Object.keys((window.KB_ENRICHMENT || {}).byId || {}).length > 5000, null, { timeout: 60000 });
  await p.evaluate(() => { ["introPoster", "splash", "accountGate", "introOverlay", "smdBootSplash"].forEach((k) => document.getElementById(k)?.remove()); document.body.classList.remove("dark"); });
  return { ctx, p, errs };
}
const library = (p) => p.evaluate(() => { SB.openRef("syndromes"); document.activeElement?.blur(); });
const type = async (p, q) => { await p.evaluate((q) => { const i = document.querySelector("#kblibQ"); i.value = q; i.dispatchEvent(new Event("input", { bubbles: true })); }, q); await p.waitForTimeout(900); };
const page = async (p, id) => { await p.evaluate((id) => SMD_KB.open(id), id); await p.waitForFunction(() => document.querySelector("#dxMgmt.on .dx-mgmt-name"), null, { timeout: 15000 }); await p.waitForTimeout(700); };
try {
  const { ctx, p, errs } = await open();
  const O = await p.evaluate(() => { const o = SMD_KB_OTHER.byId, K = KB_ENRICHMENT.byId, ids = Object.keys(o); return { n: ids.length, missing: ids.filter((i) => !K[i]).length, all: Object.keys(K).length, longest: ids.sort((a, b) => o[b].join().length - o[a].join().length)[0], none: Object.keys(K).find((i) => !o[i]) }; });
  ok(O.n > 4000 && O.missing <= 5, `names loaded for ${O.n} of ${O.all} pages (${O.missing} only in the core set, not in the index)`);
  await library(p);
  const rows = () => p.evaluate(() => [...document.querySelectorAll("#kblibGrid .kblib-row")].map((r) => { const a = r.querySelector(".kblib-aka"); return { id: r.dataset.kb, t: a && a.textContent, h: a && a.getBoundingClientRect().height, want: (SMD_KB_OTHER.byId[r.dataset.kb] || []).length }; }));
  let R = await rows();
  ok(R.length === 40 && R.every((r) => !!r.want === !!r.t), "every row with other names shows them, rows without show nothing");
  ok(R.every((r) => !r.t || (r.h > 10 && r.h < 48)), "the subtitle is one or two lines");
  for (const w of [320, 360, 390, 430]) {
    await p.setViewportSize({ width: w, height: 844 });
    ok(await p.evaluate(() => document.querySelector("#kblibGrid").scrollWidth <= innerWidth && [...document.querySelectorAll("#kblibGrid .kblib-aka")].every((a) => a.getBoundingClientRect().right <= innerWidth)), `index fits at ${w}px`);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(() => document.querySelector("#kblibGrid").scrollIntoView()); await p.waitForTimeout(300); await p.screenshot({ path: SHOTS + "/list-phone.png" });
  for (const [q, id, first] of [["hay fever", "allergic_rhinitis", "Hay fever"], ["barry-perkins-young", "young_syndrome", "Barry-Perkins-Young syndrome"], ["lou gehrig", "", "Lou Gehrig disease"]]) {
    await type(p, q); R = await rows();
    ok(R[0] && (!id || R[0].id === id) && String(R[0].t).startsWith(first), `search "${q}" finds the disease and shows the matched name first (${R[0] && R[0].id}: ${R[0] && R[0].t})`);
  }
  await type(p, "pneumonia"); await p.screenshot({ path: SHOTS + "/search-phone.png" });
  await type(p, "");
  for (const w of [320, 390, 430]) {
    await p.setViewportSize({ width: w, height: 844 }); await page(p, O.longest);
    const g = await p.evaluate((id) => { const a = document.querySelector("#dxMgmt .dx-aka"), b = document.querySelector("#dxMgmt .dx-mgmt-body"); return { n: a.querySelectorAll(".dx-aka-n").length, want: SMD_KB_OTHER.byId[id].length, right: a.getBoundingClientRect().right, over: b.scrollWidth - b.clientWidth, under: a.getBoundingClientRect().top >= document.querySelector("#dxMgmt .dx-mgmt-name").getBoundingClientRect().bottom - 1 }; }, O.longest);
    ok(g.n === g.want && g.right <= w && g.over <= 0 && g.under, `page with the longest names shows all ${g.want} under the title at ${w}px`);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await page(p, O.none); ok(await p.evaluate(() => !document.querySelector("#dxMgmt .dx-aka")), `no other names (${O.none}): no line at all`);
  await page(p, "allergic_rhinitis"); await p.screenshot({ path: SHOTS + "/page-phone.png" });
  const rel = await p.evaluate(() => [...document.querySelectorAll("#dxMgmt .kbr-rel")].map((b) => ({ id: b.dataset.kbrel, a: (b.querySelector(".kbr-aka") || {}).textContent || "" })).filter((r) => (SMD_KB_OTHER.byId[r.id] || []).length));
  ok(rel.length > 0 && rel.every((r) => r.a), `related topics carry their other names (${rel.length})`);
  await p.evaluate(() => { document.querySelector("#dxMgmtBack").click(); }); await p.waitForTimeout(300); await library(p); await p.waitForTimeout(300);
  ok(await p.evaluate(() => { const r = document.querySelector('.kbl-recent .kblib-row[data-kb="allergic_rhinitis"]'); return !!r && /Hay fever/.test(r.textContent); }), "recently viewed rows show them too");
  const us = await p.evaluate(async () => { const r = (await SMD_KB.searchAsync("hay fever", 5))[0]; return [r.name, SMD_KB.otherLine(r.id, "hay fever")]; });
  ok(us[0] === "Allergic rhinitis" && /^Hay fever/.test(us[1]), "universal search gets the same line");
  ok((await p.evaluate(() => SMD_KB._worker().state)) === "ready", "the search worker runs with the names");
  await p.evaluate(() => document.body.classList.add("dark")); await type(p, "anaemia"); await p.screenshot({ path: SHOTS + "/search-dark.png" });
  await page(p, "young_syndrome"); await p.screenshot({ path: SHOTS + "/page-dark.png" });
  ok(!errs.length, "no script errors " + errs.slice(0, 3).join(" | "));
  await ctx.close();
  const t = await open("", { width: 1024, height: 768 }); await library(t.p); await t.p.evaluate(() => document.querySelector("#kblibGrid").scrollIntoView()); await t.p.waitForTimeout(300); await t.p.screenshot({ path: SHOTS + "/list-tablet.png" }); await t.ctx.close();
  const k = await open("?kbother=0"); await library(k.p); await page(k.p, "allergic_rhinitis");
  ok(await k.p.evaluate(() => !document.querySelector(".kblib-aka, .dx-aka")), "kill switch ?kbother=0 hides them"); await k.ctx.close();
} catch (e) { console.error(e); fails++; }
await b.close(); srv.kill();
console.log(fails ? `FAILED ${fails}` : "ALL PASS"); process.exit(fails ? 1 : 0);
