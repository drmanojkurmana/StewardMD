/* Headless-browser E2E + 390px light/dark visual & a11y verification for EBV & LDL deduplication.
 * node test/run-calc-dedup-ui.mjs */
import { spawn } from "node:child_process";
import http from "node:http";
import { existsSync, readFile } from "node:fs";
import { extname, join, normalize } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const CHROME = process.env.CHROME || [
  "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  "/opt/pw-browsers/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((p) => existsSync(p));
const PORT = 9098, CDP = 9498;
const TYPES = {
  ".html": "text/html", ".js": "application/javascript", ".mjs": "application/javascript",
  ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".woff2": "font/woff2",
};

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.startsWith("/api/")) { res.writeHead(404, { "content-type": "application/json" }); res.end('{"error":"not_found"}'); return; }
  const fp = join(repo, normalize(p === "/" ? "/index.html" : p).replace(/^(\.\.[/\\])+/, ""));
  readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end("404"); return; }
    res.writeHead(200, { "content-type": TYPES[extname(fp)] || "application/octet-stream" });
    res.end(data);
  });
}).listen(PORT);

const chrome = spawn(CHROME, [
  "--headless=new", "--no-sandbox", `--remote-debugging-port=${CDP}`,
  `--user-data-dir=/tmp/calcdedup-chrome-${process.pid}`, "--no-first-run", "--disable-gpu",
], { stdio: "ignore" });

let ws, sid, id = 0, failures = 0;
const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => {
  const n = ++id; pending.set(n, resolve);
  ws.send(JSON.stringify({ id: n, method, params, sessionId: sid }));
});
const ev = async (expression) => {
  const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
};
const ok = (pass, label) => { console.log(`${pass ? "PASS" : "FAIL"} ${label}`); if (!pass) failures++; };
const until = async (expr, ms = 10000) => {
  for (let t = 0; t < ms; t += 100) { try { if (await ev(expr)) return true; } catch {} await sleep(100); }
  return false;
};

try {
  let version;
  for (let i = 0; i < 60; i++) {
    try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; }
    catch { await sleep(200); }
  }
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const created = await call("Target.createTarget", { url: "about:blank" });
  sid = (await call("Target.attachToTarget", { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await call("Page.navigate", { url: `http://localhost:${PORT}/` });
  ok(await until(`!!(window.MEDCALC && window.SMD_openRoute && document.querySelector("#homeV2"))`, 30000), "app loaded");

  // 1. Pre-seed legacy favourites & recents in localStorage and open list
  await ev(`localStorage.removeItem("smd_calc_v2"); localStorage.setItem("smd_watch_calc_favs", JSON.stringify(["blood_volume", "ldl_friedewald"])); localStorage.setItem("smd_calc_recent", JSON.stringify(["blood_volume", "ldl_friedewald"])); window.MEDCALC.openList(); 1`);
  ok(await until(`!!document.querySelector("#mcList .mc-card")`), "calculator list rendered");

  const listState = await ev(`(() => {
    const cards = [...document.querySelectorAll("#mcList .mc-card")].map((c) => c.getAttribute("data-id"));
    const starredGrp = document.querySelector("#mcList .mc-grp-h")?.textContent || "";
    const firstGrid = document.querySelector("#mcList .mc-grid");
    const starredCards = firstGrid ? [...firstGrid.querySelectorAll(".mc-card")].map((c) => c.getAttribute("data-id")) : [];
    return { oldEbv: cards.includes("blood_volume"), oldLdl: cards.includes("ldl_friedewald"), starredGrp, starredCards };
  })()`);
  ok(!listState.oldEbv && !listState.oldLdl, "legacy IDs blood_volume and ldl_friedewald do not appear in list");
  ok(/Starred/i.test(listState.starredGrp) && listState.starredCards.includes("ebv") && listState.starredCards.includes("ldl"), `legacy favs migrate into Starred section (${JSON.stringify(listState.starredCards)})`);

  // 2. Search in calculator list: single entry for EBV and Friedewald LDL
  const searchRes = await ev(`(() => {
    const si = document.getElementById("mcSearch");
    si.value = "blood volume"; si.dispatchEvent(new Event("input", { bubbles: true }));
    const bv = [...document.querySelectorAll("#mcList .mc-card")].map((c) => c.getAttribute("data-id"));
    si.value = "friedewald"; si.dispatchEvent(new Event("input", { bubbles: true }));
    const ldl = [...document.querySelectorAll("#mcList .mc-card")].map((c) => c.getAttribute("data-id"));
    si.value = ""; si.dispatchEvent(new Event("input", { bubbles: true }));
    return { bv, ldl };
  })()`);
  ok(searchRes.bv.filter((x) => x === "ebv" || x === "blood_volume").length === 1 && searchRes.bv.includes("ebv"), `calculator search "blood volume" returns single EBV (${JSON.stringify(searchRes.bv)})`);
  ok(searchRes.ldl.length === 1 && searchRes.ldl[0] === "ldl", `calculator search "friedewald" returns single LDL (${JSON.stringify(searchRes.ldl)})`);

  // 3. Universal Search finds kept calculators and omits old duplicates
  await ev(`window.openSearch(); 1`);
  ok(await until(`!!document.getElementById("usInput")`), "universal search opened");
  await ev(`(() => { const i = document.getElementById("usInput"); i.value = "friedewald"; i.dispatchEvent(new Event("input", { bubbles: true })); })(); 1`);
  await sleep(300);
  const usLdl = await ev(`[...document.querySelectorAll(".us-row[data-cat=calcs]")].map((r) => r.textContent.trim())`);
  ok(usLdl.length === 1 && /LDL \(Friedewald\)/.test(usLdl[0]), `universal search "friedewald" shows single LDL entry (${JSON.stringify(usLdl)})`);
  await ev(`window.closeSearch(); 1`);

  // 4. MEDCALC.open("blood_volume", { wt: 10, group: "70" }, cb) redirects to ebv, prefills, computes, shows How? + citation
  await ev(`window.__cbOut = null; window.MEDCALC.open("blood_volume", { wt: 10, group: "70" }, function(id, out){ window.__cbOut = { id: id, v: out.v, u: out.u }; }); 1`);
  ok(await until(`!!document.getElementById("mcScore_ebv")`), "MEDCALC.open('blood_volume') opens canonical ebv screen");
  ok(await ev(`document.getElementById("mcCvStar").getAttribute("aria-pressed") === "true"`), "ebv star reflects migrated blood_volume favourite");
  ok(await ev(`document.getElementById("mc_ebv_wt").value === "10" && document.getElementById("mc_ebv_grp").value === "70"`), "legacy prefill { wt: 10, group: '70' } fills wt and grp");
  await ev(`document.getElementById("mcCalc_ebv").click(); 1`);
  await sleep(200);
  const ebvCb = await ev(`window.__cbOut`);
  ok(ebvCb && ebvCb.id === "ebv" && ebvCb.v === 700 && ebvCb.u === "mL", `EBV opener callback receives canonical id 'ebv' and 700 mL (${JSON.stringify(ebvCb)})`);
  await ev(`document.getElementById("mcScoreBar_ebv").click(); 1`);
  ok(await until(`/Working/.test(document.querySelector("#mcScore_ebv .mc-score-detail").textContent)`, 5000), "EBV How? shows Working steps");
  const ebvDet = await ev(`document.querySelector("#mcScore_ebv .mc-score-detail").textContent`);
  ok(/Morgan and Mikhail/i.test(ebvDet) && /Litman/i.test(ebvDet), "EBV expanded score card cites Morgan & Mikhail + Litman");

  // 5. MEDCALC.open("ldl_friedewald") redirects to ldl, tests mg/dL, mmol/L, and TG > 400 mg/dL error in v2 score card
  await ev(`window.MEDCALC.open("ldl_friedewald"); 1`);
  ok(await until(`!!document.getElementById("mcScore_ldl")`), "MEDCALC.open('ldl_friedewald') opens canonical ldl screen");
  ok(await ev(`document.getElementById("mc_ldl_unit").value === "mgdl"`), "LDL defaults to mg/dL");
  await ev(`(() => { [["tc","200"],["hdl","50"],["tg","150"]].forEach(([k,v]) => { const e = document.getElementById("mc_ldl_"+k); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }); })(); 1`);
  await sleep(200);
  ok(/120\s*mg\/dL/.test(await ev(`document.querySelector("#mcScore_ldl .mc-score-main").textContent`)), "LDL computes 120 mg/dL for 200/50/150");
  // Trigger TG > 400 mg/dL rule
  await ev(`(() => { const e = document.getElementById("mc_ldl_tg"); e.value = "450"; e.dispatchEvent(new Event("input", { bubbles: true })); })(); 1`);
  await sleep(200);
  const tgErr = await ev(`({ txt: document.querySelector("#mcScore_ldl .mc-score-main").textContent, errEl: !!document.querySelector("#mcScore_ldl .mc-score-err"), done: document.getElementById("mcScore_ldl").classList.contains("mc-score-done") })`);
  ok(tgErr.errEl && !tgErr.done && />400 mg\/dL/.test(tgErr.txt), `TG > 400 mg/dL renders error rule in v2 score card (${JSON.stringify(tgErr)})`);
  // Switch to mmol/L
  await ev(`(() => { const btn = document.querySelector("[data-seg=mc_ldl_unit][data-v=mmol]"); btn.click(); [["tc","5.5"],["hdl","1.2"],["tg","2.2"]].forEach(([k,v]) => { const e = document.getElementById("mc_ldl_"+k); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }); })(); 1`);
  await sleep(200);
  ok(/3\.3\s*mmol\/L/.test(await ev(`document.querySelector("#mcScore_ldl .mc-score-main").textContent`)), "LDL mmol/L mode computes 3.3 mmol/L for 5.5/1.2/2.2");

  // 6. Deep-link routing via SMD_openRoute("calculators", { id })
  await ev(`window.MEDCALC.close(); window.SMD_openRoute("calculators", { id: "blood_volume" }); 1`);
  ok(await until(`!!document.getElementById("mcScore_ebv") && document.getElementById("mcOverlay").classList.contains("on")`), "deep-link route 'blood_volume' opens ebv");
  await ev(`window.MEDCALC.close(); window.SMD_openRoute("calculators", { id: "ldl_friedewald" }); 1`);
  ok(await until(`!!document.getElementById("mcScore_ldl") && document.getElementById("mcOverlay").classList.contains("on")`), "deep-link route 'ldl_friedewald' opens ldl");

  // 7. 390px Light & Dark visual/a11y compliance check on LDL (with TG > 400 error visible)
  await ev(`(() => { document.querySelector("[data-seg=mc_ldl_unit][data-v=mgdl]").click(); [["tc","200"],["hdl","50"],["tg","450"]].forEach(([k,v]) => { const e = document.getElementById("mc_ldl_"+k); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }); })(); 1`);
  await sleep(200);

  const inspectTheme = async (dark) => {
    await ev(`document.body.classList.toggle("dark", ${dark ? "true" : "false"}); 1`);
    await sleep(150);
    return ev(`(() => {
      const lum = (c) => {
        const m = c.match(/[\\d.]+/g).map(Number);
        const v = (/^color/.test(c) ? m.slice(0,3).map((x) => x * 255) : m.slice(0,3)).map((x) => {
          x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
      };
      const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
      const cv = document.getElementById("mcCalcView");
      const h2 = cv.querySelector(".mc-cv-title h2");
      const lbl = cv.querySelector(".mc-flbl");
      const inp = cv.querySelector(".mc-num");
      const form = cv.querySelector(".mc-form");
      const score = cv.querySelector(".mc-score");
      const err = cv.querySelector(".mc-score-err");
      const segOn = cv.querySelector(".mc-seg-btn.on");
      const unlabelled = [...cv.querySelectorAll("input, select")].filter((el) => {
        if (el.id && cv.querySelector('label[for="' + el.id + '"]')) return false;
        if (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby")) return false;
        return true;
      }).length;
      const smallInputs = [...cv.querySelectorAll("input.mc-num")].filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16).length;
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        titleRatio: +ratio(getComputedStyle(h2).color, getComputedStyle(cv).backgroundColor).toFixed(2),
        lblRatio: +ratio(getComputedStyle(lbl).color, getComputedStyle(form).backgroundColor).toFixed(2),
        inpRatio: +ratio(getComputedStyle(inp).color, getComputedStyle(form).backgroundColor).toFixed(2),
        errRatio: err ? +ratio(getComputedStyle(err).color, getComputedStyle(score).backgroundColor).toFixed(2) : 0,
        segOnRatio: segOn ? +ratio(getComputedStyle(segOn).color, getComputedStyle(segOn).backgroundColor).toFixed(2) : 0,
        unlabelled,
        smallInputs,
        dashes: (cv.textContent.match(/[\\u2013\\u2014]/g) || []).length,
      };
    })()`);
  };

  const light = await inspectTheme(false);
  const dark = await inspectTheme(true);
  for (const [name, m] of [["light", light], ["dark", dark]]) {
    ok(!m.overflow, `${name} 390px: no horizontal overflow`);
    ok(m.titleRatio >= 4.5 && m.lblRatio >= 4.5 && m.inpRatio >= 4.5 && m.errRatio >= 4.5 && m.segOnRatio >= 4.5, `${name} 390px: contrast >= 4.5:1 (${JSON.stringify(m)})`);
    ok(m.unlabelled === 0, `${name} 390px: all controls labelled`);
    ok(m.smallInputs === 0, `${name} 390px: numeric inputs >= 16px`);
    ok(m.dashes === 0, `${name} 390px: no em-dash or en-dash in calculator UI`);
  }
} catch (e) {
  console.log("FAIL", e.message);
  failures++;
} finally {
  try { ws?.close(); } catch {}
  chrome.kill();
  server.close();
}
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
