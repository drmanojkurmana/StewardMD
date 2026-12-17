// Real-browser headless CDP test: STROBE participant flow diagram (cohort / case-control / cross-sectional).
// Verifies:
// - Offered only for observational study designs (hidden in More for RCT, shown in More for Cohort)
// - Empty-by-default boxes (no prefill, empty SVG boxes render blank, not 0)
// - User-entered counts + dynamic add/remove exclusion & lost-to-follow-up reason rows
// - Arithmetic validation warning without auto-fix, clearing when balanced
// - 2-line "How to read this"
// - PNG (300/600 dpi pHYs), SVG, TIFF, PDF export via SMD_FIGURE_EXPORT
// - Save persistence and Manuscript DOCX export containing word/media/figure1.png
// - 390x844 phone and 1024x1366 iPad layouts with 44px touch targets, zero overflow, zero em/en dashes, zero page errors.
//   node test/run-research-strobe-ui.mjs
import { spawn } from "node:child_process";
import http from "node:http";
import { existsSync, readFile } from "node:fs";
import { extname, join, normalize } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const repo = fileURLToPath(new URL("../", import.meta.url));
const CHROME = process.env.CHROME || [
  "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  "/opt/pw-browsers/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
].find((p) => existsSync(p));

const PORT = 9145;
const CDP = Number(process.env.CDP_PORT || 9545);
const TYPES = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon"
};

function parseZipEntries(bytes) {
  const buf = Buffer.from(bytes);
  const entries = {};
  let off = 0;
  while (off + 30 <= buf.length) {
    if (buf.readUInt32LE(off) !== 0x04034b50) break;
    const comp = buf.readUInt16LE(off + 8);
    const csize = buf.readUInt32LE(off + 18);
    const nlen = buf.readUInt16LE(off + 26);
    const elen = buf.readUInt16LE(off + 28);
    const name = buf.subarray(off + 30, off + 30 + nlen).toString("utf8");
    const dataStart = off + 30 + nlen + elen;
    const raw = buf.subarray(dataStart, dataStart + csize);
    entries[name] = comp === 8 ? inflateRawSync(raw) : raw;
    off = dataStart + csize;
  }
  return entries;
}

const mans = {};
let projN = 0;

function baseManuscript(pid) {
  return {
    id: "man_" + pid,
    projectId: pid,
    version: 1,
    title: "Cohort Renal Pathway Study",
    authors: ["Dr. Clinician"],
    affiliations: "Teaching Hospital",
    status: "draft",
    sections: [
      { id: "abstract", heading: "Abstract", level: 1, text: "Background and findings." },
      { id: "methods", heading: "Methods", level: 1, text: "Observational cohort study." },
      { id: "results", heading: "Results", level: 1, text: "Participants were followed over 12 months." }
    ],
    references: [],
    tokens: {}
  };
}

const rootDir = existsSync(join(repo, "www", "index.html")) ? join(repo, "www") : repo;

const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://127.0.0.1:" + PORT).pathname);
  const send = (status, obj) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(obj));
  };
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    if (p.startsWith("/api/")) {
      let b = {};
      try { b = JSON.parse(body || "{}"); } catch { b = {}; }
      if (p === "/api/research/v1/projects" && req.method === "GET") {
        return send(200, { projects: [] });
      }
      if (p === "/api/research/v1/projects" && req.method === "POST") {
        projN++;
        const pid = "prj_strobe_" + projN;
        mans[pid] = baseManuscript(pid);
        return send(201, {
          project: {
            id: pid,
            title: b.title || "Cohort Study",
            discipline: b.discipline || "medicine",
            specialty: b.specialty || "",
            studyType: b.studyType || "Cohort study",
            role: "owner"
          },
          requestId: "req_" + projN
        });
      }
      const m = p.match(/^\/api\/research\/v1\/projects\/([^/]+)(\/.*)?$/);
      if (m) {
        const pid = m[1];
        const sub = m[2] || "";
        if (sub === "/manuscript" && req.method === "GET") {
          return send(200, { manuscript: mans[pid] || baseManuscript(pid) });
        }
        if (sub === "/manuscript/versions" && req.method === "GET") {
          return send(200, { versions: [] });
        }
        if (sub === "/manuscript/export" && req.method === "POST") {
          return send(200, { gatesPassed: true, gateFailures: [] });
        }
        if (sub === "/checklist-snapshot" && req.method === "GET") {
          return send(200, { snapshot: { checklistManual: {} } });
        }
        if (sub === "/format-check" && req.method === "GET") {
          return send(200, { journalName: "JAMA", checks: [] });
        }
        return send(200, { ok: true });
      }
      return send(200, { ok: true });
    }
    const clean = normalize(p === "/" ? "/index.html" : p).replace(/^(\.\.(\/|\\|$))+/, "");
    const fp = join(rootDir, clean);
    readFile(fp, (err, data) => {
      if (err) { res.writeHead(404); res.end("Not found"); return; }
      res.writeHead(200, { "content-type": TYPES[extname(fp)] || "application/octet-stream" });
      res.end(data);
    });
  });
});

await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const chrome = spawn(CHROME, [
  "--headless=new",
  "--no-sandbox",
  "--disable-gpu",
  "--remote-debugging-port=" + CDP,
  "--user-data-dir=/tmp/rmd-strobe-chrome-" + process.pid,
  "about:blank"
], { stdio: "ignore" });

let ws = null;
let failures = 0;
const pageErrors = [];
let msgId = 0;
const pending = new Map();

function ok(cond, label) {
  if (cond) {
    console.log("  PASS", label);
  } else {
    console.log("  FAIL", label);
    failures++;
  }
}

async function connectCdp() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${CDP}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === "page");
      if (page && page.webSocketDebuggerUrl) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => {
          ws.onopen = res;
          ws.onerror = rej;
        });
        ws.onmessage = (ev) => {
          const msg = JSON.parse(ev.data);
          if (msg.id && pending.has(msg.id)) {
            const { resolve, reject } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) reject(new Error(msg.error.message));
            else resolve(msg.result);
          }
          if (msg.method === "Runtime.exceptionThrown") {
            pageErrors.push(msg.params?.exceptionDetails?.text || "page exception");
          }
        };
        return;
      }
    } catch { /* retry */ }
    await sleep(150);
  }
  throw new Error("Chrome CDP not ready");
}

function call(method, params = {}) {
  const id = ++msgId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

async function ev(expr) {
  const r = await call("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) {
    throw new Error(r.exceptionDetails.text + ": " + JSON.stringify(r.exceptionDetails.exception));
  }
  return r.result ? r.result.value : undefined;
}

async function until(expr, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await ev(`Boolean(${expr})`)) return true;
    await sleep(100);
  }
  return false;
}

async function click(sel) {
  await ev(`(()=>{ const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('missing ' + ${JSON.stringify(sel)}); e.click(); return 1; })()`);
}

async function text(sel) {
  return ev(`(document.querySelector(${JSON.stringify(sel)}) || {}).innerText || ''`);
}

async function viewport(w, h, mobile) {
  await call("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
}

try {
  await connectCdp();
  await call("Page.enable");
  await call("Runtime.enable");
  await viewport(390, 844, true);
  await call("Page.navigate", { url: `http://127.0.0.1:${PORT}/?research=1` });

  ok(await until(`!!window.SMD_RESEARCH && !!window.SMD_RESEARCH.screens && !!window.SMD_RESEARCH.screens.strobe`, 20000), "App loaded with STROBE screen");

  // 1. Non-observational (RCT) does NOT offer STROBE in More and shows observational-only guard
  await ev(`SMD_RESEARCH.open({ screen: "start" }); 1`);
  ok(await until(`!!document.querySelector('[data-rmd-start-choice="trial"]')`, 5000), "Start screen ready");
  await click('[data-rmd-start-choice="trial"]');
  ok(await until(`!!document.querySelector('#rmd_start_title')`, 3000), "Trial form shown");
  await ev(`(()=>{ document.getElementById('rmd_start_title').value = 'RCT Control Test'; return 1; })()`);
  await click('[data-rmd="start-create"]');
  ok(await until(`SMD_RESEARCH.store.getActiveProject() && /Trial/i.test(SMD_RESEARCH.store.getActiveProject().studyType || '')`, 5000), "RCT project created");
  await click('[data-rmd-action="toggle-more"]');
  await sleep(100);
  ok(await ev(`!document.querySelector('[data-rmd-tab="strobe"]')`), "RCT More drawer does NOT offer STROBE");
  await ev(`SMD_RESEARCH.navigate("strobe", {}); 1`);
  ok(await until(`!!document.querySelector('.rmd-strobe-screen')`, 3000), "STROBE guard screen rendered on RCT");
  ok(/offered only for observational studies/i.test(await text(".rmd-strobe-screen")), "RCT shows observational-only notice");

  // 2. Observational (Cohort) offers STROBE in More and opens empty form
  await ev(`SMD_RESEARCH.open({ screen: "start" }); 1`);
  ok(await until(`!!document.querySelector('[data-rmd-start-choice="cohort"]')`, 5000), "Start screen ready for cohort");
  await click('[data-rmd-start-choice="cohort"]');
  ok(await until(`!!document.querySelector('#rmd_start_title')`, 3000), "Cohort form shown");
  await ev(`(()=>{ document.getElementById('rmd_start_title').value = 'Cohort Renal Pathway Study'; return 1; })()`);
  await click('[data-rmd="start-create"]');
  ok(await until(`SMD_RESEARCH.store.getActiveProject() && /Cohort/i.test(SMD_RESEARCH.store.getActiveProject().studyType || '')`, 5000), "Cohort project created");

  await click('[data-rmd-action="toggle-more"]');
  ok(await until(`!!document.querySelector('[data-rmd-tab="strobe"]')`, 3000), "Cohort More drawer offers STROBE");
  await click('[data-rmd-tab="strobe"]');
  ok(await until(`!!document.querySelector('.rmd-strobe-form')`, 5000), "STROBE form rendered for Cohort");

  // 3. Boxes start empty and SVG renders blank, not 0
  const emptyCheck = await ev(`(()=>{
    const ids = ['rmd-sf-potentially','rmd-sf-examined','rmd-sf-excluded','rmd-sf-confirmed','rmd-sf-included','rmd-sf-completed','rmd-sf-lost','rmd-sf-analysed'];
    const allBlank = ids.every(id => (document.getElementById(id) || {}).value === '');
    const svg = (document.querySelector('#rmd-strobe-svg-wrap svg') || {}).outerHTML || '';
    const countsBlank = Array.from(document.querySelectorAll('#rmd-strobe-svg-wrap [data-count-for]')).every(el => el.textContent === '');
    return allBlank && svg.indexOf('n = 0') < 0 && countsBlank;
  })()`);
  ok(emptyCheck, "Inputs start empty and SVG boxes render blank, not 0");
  ok(/How to read this:/.test(await text('[data-rmd="strobe-how-to-read"]')), "2-line How to read this caption present");

  // 4. Enter counts, add & remove exclusion reason rows, check mismatch warning and clear
  await click('[data-rmd="strobe-add-excl-reason"]');
  await click('[data-rmd="strobe-add-excl-reason"]');
  ok(await ev(`document.querySelectorAll('.rmd-strobe-excl-row').length === 2`), "Added 2 exclusion reason rows");
  await click('.rmd-strobe-excl-row[data-idx="1"] [data-rmd="strobe-rm-excl-reason"]');
  ok(await ev(`document.querySelectorAll('.rmd-strobe-excl-row').length === 1`), "Removed 1 exclusion reason row");
  await click('[data-rmd="strobe-add-lost-reason"]');
  ok(await ev(`document.querySelectorAll('.rmd-strobe-lost-row').length === 1`), "Added 1 lost-to-follow-up reason row");

  await ev(`(()=>{
    function setVal(id, v) {
      const el = document.getElementById(id);
      el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    setVal('rmd-sf-potentially', '300');
    setVal('rmd-sf-examined', '260');
    setVal('rmd-sf-excluded', '40');
    setVal('rmd-sf-confirmed', '200'); // mismatch: 40 + 200 != 260
    const er = document.querySelector('.rmd-strobe-excl-row');
    er.querySelector('.rmd-strobe-reason-text').value = 'Missing baseline lab';
    er.querySelector('.rmd-strobe-reason-count').value = '40';
    er.querySelector('.rmd-strobe-reason-count').dispatchEvent(new Event('input', { bubbles: true }));
    setVal('rmd-sf-included', '180');
    setVal('rmd-sf-completed', '165');
    setVal('rmd-sf-lost', '15');
    const lr = document.querySelector('.rmd-strobe-lost-row');
    lr.querySelector('.rmd-strobe-reason-text').value = 'Moved away';
    lr.querySelector('.rmd-strobe-reason-count').value = '15';
    lr.querySelector('.rmd-strobe-reason-count').dispatchEvent(new Event('input', { bubbles: true }));
    setVal('rmd-sf-analysed', '165');
    return true;
  })()`);
  await sleep(100);
  const warnText = await text("#rmd-strobe-banner");
  ok(/Examined for eligibility \(260\) does not equal excluded \(40\) plus confirmed eligible \(200\)/.test(warnText), "Mismatch warning shown without auto-fixing");
  ok(await ev(`document.getElementById('rmd-sf-confirmed').value === '200'`), "Mismatch count was not auto-fixed");

  // Fix confirmed eligible -> 220
  await ev(`(()=>{
    const el = document.getElementById('rmd-sf-confirmed');
    el.value = '220';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await sleep(100);
  ok(/Flow numbers balance across the filled stages\./.test(await text("#rmd-strobe-banner")), "Warning clears when numbers add up");
  ok(await ev(`/Missing baseline lab: 40/.test(document.querySelector('#rmd-strobe-svg-wrap svg').textContent)`), "Live SVG shows exclusion reason");

  // Save numbers
  await click('[data-rmd="strobe-save"]');
  ok(await until(`/Saved/.test((document.querySelector('[data-rmd="strobe-save"]')||{}).textContent||'')`, 3000), "Save numbers persists to RMDStore");

  // 5. Layout checks at 390px and iPad (1024x1366)
  ok(await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`), "No horizontal overflow at 390px");
  const touchBad390 = await ev(`(()=>{
    const els = document.querySelectorAll('.rmd-strobe-screen button, .rmd-strobe-screen input, .rmd-strobe-screen select');
    return Array.from(els).map(el => ({ tag: el.tagName, cls: el.className, r: el.offsetHeight })).filter(x => x.r < 44); /* layout height: btn-motion.js scales a just-tapped button */
  })()`);
  if (touchBad390.length) console.log("  INFO touch targets <44px:", JSON.stringify(touchBad390));
  ok(touchBad390.length === 0, "All STROBE controls meet >= 44px touch target height at 390px");

  await viewport(1024, 1366, false);
  await sleep(150);
  ok(await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`), "No horizontal overflow at 1024px iPad");
  await viewport(390, 844, true);
  await sleep(100);

  // 6. Export PNG 300/600, SVG, TIFF, PDF via SMD_FIGURE_EXPORT
  const exportRes = await ev(`(async()=>{
    const proj = SMD_RESEARCH.store.getActiveProject();
    const data = await window.RMDStore.get(proj.id, 'strobe', 'flow');
    const blobs = {};
    const orig = URL.createObjectURL;
    URL.createObjectURL = (b) => {
      if (b) (blobs[b.type] = blobs[b.type] || []).push(b);
      return 'blob:mock';
    };
    for (const [format, dpi] of [['png',300],['png',600],['svg',300],['tiff',300],['pdf',300]]) {
      await window.SMD_RESEARCH_STROBE.exportFigure(data, proj, { format, dpi, widthIn: 3.5 });
    }
    URL.createObjectURL = orig;
    const pngInfo = async (blob) => {
      const ab = await blob.arrayBuffer();
      const dv = new DataView(ab);
      return { phys: String.fromCharCode(...new Uint8Array(ab.slice(37, 41))) === 'pHYs', ppm: dv.getUint32(41) };
    };
    const p300 = await pngInfo(blobs['image/png'][0]);
    const p600 = await pngInfo(blobs['image/png'][1]);
    const svgText = await blobs['image/svg+xml'][0].text();
    const tiffDv = new DataView(await blobs['image/tiff'][0].arrayBuffer());
    const pdfAb = await blobs['application/pdf'][0].arrayBuffer();
    const pdfText = new TextDecoder().decode(pdfAb);
    return {
      png300: p300.phys && p300.ppm === 11811,
      png600: p600.phys && p600.ppm === 23622,
      svg: svgText.indexOf('<svg') >= 0 && svgText.indexOf('width="336"') >= 0,
      tiff: tiffDv.getUint16(0, true) === 0x4949 && tiffDv.getUint16(2, true) === 42,
      pdf: pdfText.indexOf('%PDF-1.4') === 0 && pdfText.indexOf('/MediaBox [0 0 252 ') >= 0
    };
  })()`);
  ok(exportRes.png300, "STROBE PNG export at 300 dpi carries pHYs");
  ok(exportRes.png600, "STROBE PNG export at 600 dpi carries pHYs");
  ok(exportRes.svg, "STROBE SVG export carries requested print width");
  ok(exportRes.tiff, "STROBE TIFF export produces valid baseline TIFF");
  ok(exportRes.pdf, "STROBE PDF export produces valid PDF 1.4");

  // 7. Manuscript DOCX export contains STROBE figure in word/media/figure1.png
  await click('[data-rmd-tab="manuscript"]');
  ok(await until(`!!document.querySelector('[data-rmd="manuscript-export"]')`, 5000), "Manuscript screen opens");
  const docxB64 = await ev(`(async()=>{
    let captured = null;
    const origDl = SMD_RESEARCH.p2.downloadBytes;
    SMD_RESEARCH.p2.downloadBytes = async (name, bytes) => { captured = Array.from(bytes); return true; };
    const btn = document.querySelector('[data-rmd="manuscript-export"]');
    if (btn) btn.click();
    const t0 = Date.now();
    while (!captured && Date.now() - t0 < 10000) await new Promise(r => setTimeout(r, 80));
    SMD_RESEARCH.p2.downloadBytes = origDl;
    return captured;
  })()`);
  ok(Array.isArray(docxB64) && docxB64.length > 500, "Manuscript DOCX exported non-empty bytes");
  if (Array.isArray(docxB64)) {
    const zip = parseZipEntries(new Uint8Array(docxB64));
    const fig1 = zip["word/media/figure1.png"];
    ok(!!fig1 && fig1[0] === 0x89 && fig1[1] === 0x50 && fig1[2] === 0x4e && fig1[3] === 0x47, "DOCX contains valid PNG at word/media/figure1.png");
    const docXml = zip["word/document.xml"] ? zip["word/document.xml"].toString("utf8") : "";
    ok(/Figure 1\.[\s\S]*STROBE participant flow/.test(docXml), "DOCX captions Figure 1 as STROBE participant flow");
    ok(/illustrated in Figure 1/.test(docXml), "DOCX body cites Figure 1");
  }

  const dashes = await ev(`(()=>{ const t = (document.querySelector('#researchMD')||{}).innerText || ''; return (t.match(/[\\u2013\\u2014]/g)||[]).length; })()`);
  ok(dashes === 0, "Zero em/en dashes in visible ResearchMD text");
  ok(pageErrors.length === 0, "Zero uncaught page errors");
  if (pageErrors.length) console.log(pageErrors.join("\n"));

  console.log(failures === 0 ? "\nALL STROBE UI CHECKS PASSED" : `\n${failures} STROBE UI CHECK(S) FAILED`);
  process.exitCode = failures === 0 ? 0 : 1;
} catch (err) {
  console.error("Harness error:", err);
  process.exitCode = 1;
} finally {
  try { ws && ws.close(); } catch {}
  chrome.kill();
  server.close();
}
