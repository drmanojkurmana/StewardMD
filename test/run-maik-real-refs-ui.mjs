/* The owner's two screenshots of 2026-12-27, on the real screen:
 *   "Acanthodis Nugrixans" was met with "Could you tell me the condition" twice, and
 *   the reference list read "StewardMD Knowledge Base, StewardMD management protocol".
 * The stub runs the real server naming code on phone-style data (the app build strips book names), and
 * fails the citation check, because that is when the plain list shows.
 * USAGE: [SHOTS=dir] node test/run-maik-real-refs-ui.mjs */
import { spawn } from "node:child_process";
import http from "node:http";
import { existsSync, readFile } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const CHROME = process.env.CHROME || process.env.CHROME_BIN || [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  "/opt/pw-browsers/chromium"
].find((p) => existsSync(p));

const PORT = 9187, CDP = 9587, OUT = process.env.SHOTS || "";
const TYPES = {
  ".html": "text/html", ".js": "application/javascript", ".mjs": "application/javascript",
  ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2"
};

const { nameSources } = await import("../functions/_maik_source_names.js");
const { sourceNamesFor, buildSentenceProof } = await import("../functions/_maik_proof.js");
const { withArticleCards, articleLines } = await import("../functions/_maik_articles.js");
const ART = [{ pmid: "30000001", title: "Acanthosis nigricans: a review", site: "J Test Dermatol", year: "2024", pubTypes: ["Review"], line: "Acanthosis nigricans is a velvety hyperpigmented thickening of flexural skin." }];
let citeOk = false;
const LINE = "Standard textbooks: Rook's Textbook of Dermatology; Andrews' Diseases of the Skin";
const MD = "### Answer\nAcanthosis nigricans is most often a marker of insulin resistance.\n\n### Do not\n- Do not delay malignancy screening if the onset is abrupt.";
const asked = []; let cites = 0;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const p = decodeURIComponent(url.pathname);
  let body = "";
  if (p === "/api/ai/explain" && req.method === "POST") {
    req.on("data", (d) => { body += d; });
    req.on("end", () => {
      const pkg = (JSON.parse(body || "{}").package) || {};
      asked.push(pkg.question || "");
      const strip = (c) => { if (c && c.source && !/^stewardmd/i.test(c.source.ref || "")) c.source = { ref: LINE, page: "" }; };
      (pkg.grounding || []).forEach((g) => (g.knowledge || []).forEach(strip)); (pkg.retrieved || []).forEach(strip);
      nameSources(pkg);
      const pr = buildSentenceProof(MD, pkg), extra = { sentences: pr.sentences, proofSources: pr.sources, sourceNames: sourceNamesFor(pkg).concat(articleLines(ART)) };
      if (url.searchParams.get("stream") === "1") {
        res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8" });
        res.write("data: " + JSON.stringify({ delta: MD }) + "\n\n");
        res.end("data: " + JSON.stringify(Object.assign({ done: true }, extra)) + "\n\n");
      } else { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(Object.assign({ text: MD, mode: "grounded" }, extra))); }
    });
    return;
  }
  if (p === "/api/ai/cite") { cites++; req.resume(); req.on("end", () => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(citeOk ? { ok: true, stage: "final", complete: true, strength: null, conflicts: [],
    sentences: [{ text: "Acanthosis nigricans is most often a marker of insulin resistance.", sources: [1], supported: true, status: "cited" }],
    proofSources: withArticleCards([{ id: 1, title: "Rook's Textbook of Dermatology; Fitzpatrick's Dermatology", url: "", strength: "", refs: [], passages: [{ text: "Most commonly a marker of insulin resistance." }] }], ART) } : { ok: false })); }); return; }
  if (p.startsWith("/api/")) {
    res.writeHead(404, { "content-type": "application/json" });
    res.end('{"error":"not_found"}');
    return;
  }
  const fp = join(repo, normalize(p === "/" ? "/index.html" : p).replace(/^(\.\.[/\\])+/, ""));
  readFile(fp, (err, data) => {
    if (err) { res.writeHead(404); res.end("404"); return; }
    res.writeHead(200, { "content-type": TYPES[extname(fp)] || "application/octet-stream" });
    res.end(data);
  });
}).listen(PORT);

const chrome = spawn(CHROME, [
  "--headless=new", "--no-sandbox", `--remote-debugging-port=${CDP}`,
  `--user-data-dir=/tmp/maikrefs-chrome-${process.pid}`, "--no-first-run", "--disable-gpu", "--mute-audio"
], { stdio: "ignore" });

let ws, sid, id = 0, failures = 0;
const pending = new Map();
const call = (method, params = {}) => new Promise((resolve) => {
  const n = ++id;
  pending.set(n, resolve);
  ws.send(JSON.stringify({ id: n, method, params, sessionId: sid }));
});
const ev = async (expression) => {
  const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result && r.result.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result && r.result.result ? r.result.result.value : undefined;
};
const ok = (pass, label) => { console.log((pass ? "PASS " : "FAIL ") + label); if (!pass) failures++; };
const until = async (expr, ms = 15000) => {
  for (let t = 0; t < ms; t += 100) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(100);
  }
  return false;
};
async function shot(name) {
  await sleep(260);
  if (!OUT) return;
  await mkdir(OUT, { recursive: true });
  const r = await call("Page.captureScreenshot", { format: "png" });
  await writeFile(`${OUT}/${name}.png`, Buffer.from(r.result.data, "base64"));
}

const ask = (q) => ev(`(() => { const q=document.querySelector('#maikQ'); q.value=${JSON.stringify(q)}; q.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#maikSend').click(); })()`);
const GENERIC = /StewardMD Knowledge Base|StewardMD management protocol|Standard textbooks|Standard internal/;

try {
  let version;
  for (let i = 0; i < 60; i++) { try { version = await (await fetch(`http://localhost:${CDP}/json/version`)).json(); break; } catch { await sleep(200); } }
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const created = await call("Target.createTarget", { url: "about:blank" });
  sid = (await call("Target.attachToTarget", { targetId: created.result.targetId, flatten: true })).result.sessionId;
  await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.navigate", { url: `http://localhost:${PORT}/` });

  ok(await until(`!!(window.SMD_askMaik && window.SMD_AI && window.SMD_MAIK_PROOF && window.SMD_EDGE)`, 30000), "app loaded");
  await ev(`['introPoster','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove()); document.getElementById('splash').classList.add('hidden'); window.AI_PROXY='/api/ai'; localStorage.setItem('smd_maik_kb_preview','0'); SMD_askMaik(''); 1`);
  ok(await until(`!!document.querySelector('#maikSheet #maikQ')`, 10000), "MaiK opened");
  await ask("Acanthodis Nugrixans");
  ok(await until(`/Showing results for acanthosis nigricans/i.test(document.querySelector('#maikBody').textContent)`, 20000), "the misspelling is corrected, and the correction is shown");
  await sleep(1500);
  let t = await ev(`document.querySelector('#maikBody').innerText`);
  console.log("AFTER MISSPELLING:\n" + String(t).slice(0, 700));
  ok(!/Could you tell me the condition/.test(t), "no dead-end reply");
  ok(/acanthosis nigricans/i.test(t.split(/Showing results for/i)[1] || ""), "MaiK goes on to answer about acanthosis nigricans");
  await shot("misspelling");

  // The first cloud answer waits for the login agreement, which covers cloud AI (privacy.js, 2026-12-28).
  ok(await until(`(() => { const g = document.querySelector('#consentOverlay.show .splash-disclaimer-gate'); if (!g) return false; const r = g.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + 40); return getComputedStyle(g).visibility === 'visible' && g.contains(t); })()`, 15000), "the login agreement opens before the first cloud answer, no separate question");
  await shot("agreement");
  await ev(`(() => { const c = document.getElementById('splashAckCheckbox'); if (!c.checked) c.click(); document.getElementById('splashContinueBtn').click(); })()`);
  // Send is Stop while an answer is still coming: let the first one finish.
  ok(await until(`document.querySelectorAll('#maikBody details.maik-src').length === 1`, 40000), "the corrected question is answered");
  await sleep(500);
  await ask("How do I manage acanthosis nigricans in an adult?");
  ok(await until(`document.querySelectorAll('#maikBody details.maik-src').length === 2`, 40000), "answer shown with its reference list");
  await ev(`document.querySelectorAll('#maikBody details.maik-src').forEach(d => { d.open = true; }); 1`);
  await sleep(700);
  const refs = await ev(`[...document.querySelectorAll('#maikBody details.maik-src li')].map(x => x.textContent.trim())`);
  console.log("REFERENCES:", JSON.stringify(refs), "asked:", JSON.stringify(asked), "checks tried:", cites);
  ok(refs.length && refs.every((r) => !GENERIC.test(r)) && /Rook/.test(refs.join()) && /Fitzpatrick/.test(refs.join()), "the list names the real books");
  ok(refs.length === 4 && refs.filter((x) => /Rook/.test(x)).length === 2, "two answers: the books once each, then the article");
  ok(refs.filter((x) => /Acanthosis nigricans: a review\. J Test Dermatol, 2024\. PubMed 30000001/.test(x)).length === 2, "every answer lists the PubMed article");
  ok(cites === 4, "a failed check is tried once more");
  await ev(`document.querySelector('#maikBody details.maik-src').scrollIntoView({block:'center'}); 1`);
  await shot("references");

  citeOk = true;
  await ask("What causes acanthosis nigricans in children?");
  ok(await until(`!!document.querySelector('#maikBody .maik-src-trigger')`, 40000), "a finished check shows the references button");
  await ev(`document.querySelector('#maikBody .maik-src-trigger').click(); 1`); await sleep(600);
  const sheet = await ev(`(() => { const s = document.getElementById('maikProofSheet'), a = [...s.querySelectorAll('a.maik-proof-ext')].find(x => /PubMed/.test(x.textContent)); return { t: s.innerText, href: a ? a.href : '', h: a ? a.getBoundingClientRect().height : 0, over: s.scrollWidth > s.clientWidth }; })()`);
  ok(/Rook's Textbook/.test(sheet.t) && /Acanthosis nigricans: a review/.test(sheet.t) && !GENERIC.test(sheet.t), "the sheet shows the book and the article");
  ok(sheet.href === "https://pubmed.ncbi.nlm.nih.gov/30000001/" && sheet.h >= 43.9 && !sheet.over, "the article opens on PubMed (" + sheet.h + " px)");
  await shot("sheet"); await ev(`SMD_MAIK_PROOF.close && SMD_MAIK_PROOF.close(); 1`); await sleep(400);

  await ask("zzyqlor");
  await sleep(2500);
  t = await ev(`document.querySelector('#maikBody').innerText`);
  ok(!/Could you tell me the condition/.test(t), "an unknown word goes to MaiK instead of a dead end");
  await ask("dose");
  await sleep(1200);
} catch (e) { console.error(e); failures++; }
finally { try { chrome.kill(); } catch {} server.close(); console.log(failures ? failures + " FAILED" : "ALL PASS"); process.exit(failures ? 1 : 0); }
