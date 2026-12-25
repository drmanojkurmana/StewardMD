/* Capture REAL /explain packages for MaiK Cite2 (Job J step 1).
 * Headless Chrome, flag on (?maikcite=1), network stubbed: every /api/ai/* call is
 * recorded, /explain answers canned text, /cite answers ok:false. Each question is
 * asked in a fresh page load so no thread history leaks between questions.
 * Saves each /explain request body to test/maik-eval/packages/<nn>-<slug>.json
 * plus summary.json. No paid or live AI calls.
 *
 * USAGE: node test/run-maik-cite2-packages.mjs   (CHROME=/path/to/chrome to override)
 */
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
if (!CHROME) { console.log("FAIL no Chrome found"); process.exit(1); }

const PORT = 9107, CDP = 9517;
const OUT = join(repo, "test/maik-eval/packages");
const TYPES = {
  ".html": "text/html", ".js": "application/javascript", ".mjs": "application/javascript",
  ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2"
};

const QUESTIONS = [
  ["mecfs", "ME/CFS management"],
  ["dka", "DKA fluids insulin potassium"],
  ["asthma", "acute severe asthma first hour"],
  ["pe", "anticoagulation in acute PE"],
  ["apixaban-af", "apixaban dose in AF"],
  ["acromegaly", "acromegaly first line and monitoring"],
  ["cap", "community pneumonia empiric antibiotics"],
  ["hyperkalaemia", "hyperkalaemia with ECG changes"],
  ["status-epilepticus", "status epilepticus first 30 minutes"],
  ["eclampsia", "eclampsia magnesium"],
  ["septic-shock", "septic shock first hour"],
  ["uti-pregnancy", "uncomplicated UTI in a pregnant woman"]
];

const CANNED = "Stub answer for package capture. Checking references is not needed for this capture run.";
let captured = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const p = decodeURIComponent(url.pathname);
  if (p.startsWith("/api/ai/") && req.method === "POST") {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", async () => {
      let body = null;
      try { body = JSON.parse(raw); } catch {}
      captured.push({ path: p, body });
      if (p === "/api/ai/explain") {
        if (url.searchParams.get("stream") === "1") {
          res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" });
          res.write("data: " + JSON.stringify({ delta: CANNED }) + "\n\n");
          await sleep(60);
          res.write("data: " + JSON.stringify({ done: true, sentences: [], proofSources: [] }) + "\n\n");
          res.end();
        } else {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ text: CANNED, mode: "grounded" }));
        }
      } else if (p === "/api/ai/cite") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: false }));
      } else {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
      }
    });
    return;
  }
  if (p.startsWith("/api/")) {
    res.writeHead(200, { "content-type": "application/json" });
    res.end("{}");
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
  `--user-data-dir=/tmp/maikcite2-pkg-chrome-${process.pid}`, "--no-first-run", "--disable-gpu", "--mute-audio"
], { stdio: "ignore" });

let ws, sid, id = 0;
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
const until = async (expr, ms = 30000) => {
  for (let t = 0; t < ms; t += 100) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(100);
  }
  return false;
};

function summariseBody(body) {
  const pkg = (body && body.package) || {};
  const grounding = Array.isArray(pkg.grounding) ? pkg.grounding : [];
  return {
    question: pkg.question || (body && body.question) || "",
    cite2: body && body.cite2 === 1 ? 1 : 0,
    depth: body && body.depth,
    tier: body && body.tier,
    matched: grounding.map((g) => ({
      diseaseId: g.diseaseId, name: g.name,
      sections: (g.knowledge || []).map((k) => k.section),
      knowledgeCount: (g.knowledge || []).length,
      drugRefs: g.drugRefs || [],
      aliases: g.aliases || ""
    })),
    hasTreatment: !!pkg.treatment,
    treatmentDefault: pkg.treatment && pkg.treatment.default ? {
      line: pkg.treatment.default.line || "",
      dosing: pkg.treatment.default.dosing || [],
      steps: pkg.treatment.default.steps || [],
      source: pkg.treatment.default.source || ""
    } : null,
    hasProtocol: !!(pkg.protocol && pkg.protocol.summary),
    protocolTitle: pkg.protocol && pkg.protocol.title || "",
    refsDrug: pkg.refs && pkg.refs.drug || [],
    refsStewardship: pkg.refs && Array.isArray(pkg.refs.stewardship) ? pkg.refs.stewardship.length : 0,
    retrievedCount: Array.isArray(pkg.retrieved) ? pkg.retrieved.length : 0,
    retrievedSections: Array.isArray(pkg.retrieved) ? pkg.retrieved.map((c) => c.diseaseId + "#" + c.section) : [],
    topicMatch: pkg.topicMatch || null
  };
}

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

  await mkdir(OUT, { recursive: true });
  const summary = [];
  let n = 0;
  for (const [slug, question] of QUESTIONS) {
    n++;
    captured = [];
    await call("Page.navigate", { url: `http://localhost:${PORT}/?maikcite=1` });
    const loaded = await until(`!!(window.SMD_askMaik && window.SMD_AI && window.SMD_MAIK_PROOF && window.SMD_MAIK_PROOF_FLAGS)`, 45000);
    if (!loaded) { console.log(`FAIL ${slug}: app did not load`); summary.push({ slug, question, error: "app-not-loaded" }); continue; }
    await ev(`['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove()); window.AI_PROXY='/api/ai'; localStorage.setItem('smd_maik_kb_preview','0'); SMD_askMaik(''); 1`);
    const opened = await until(`!!document.querySelector('#maikSheet #maikQ')`, 15000);
    if (!opened) { console.log(`FAIL ${slug}: sheet did not open`); summary.push({ slug, question, error: "sheet-not-open" }); continue; }
    await sleep(300);
    await ev(`(() => { const q=document.querySelector('#maikQ'); q.value=${JSON.stringify(question)}; q.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#maikSend').click(); })()`);
    // Wait for the first /explain capture (lazy tier-1 first, then possibly tier-2 fetch
    // is demand-driven; one explain is enough for the package).
    let explainBody = null;
    for (let t = 0; t < 120; t++) {
      const hit = captured.find((c) => c.path === "/api/ai/explain");
      if (hit) { explainBody = hit.body; break; }
      await sleep(250);
    }
    if (!explainBody) {
      console.log(`FAIL ${slug}: no /explain captured; calls=${captured.map((c) => c.path).join(",")}`);
      summary.push({ slug, question, error: "no-explain", calls: captured.map((c) => c.path) });
      continue;
    }
    const file = `${String(n).padStart(2, "0")}-${slug}.json`;
    await writeFile(join(OUT, file), JSON.stringify(explainBody, null, 1));
    const s = summariseBody(explainBody);
    summary.push(Object.assign({ slug, file }, s));
    console.log(`OK ${file} | matched=${s.matched.map((m) => m.diseaseId).join(",") || "NONE"} | treatment=${s.hasTreatment} protocol=${s.hasProtocol} | sections=${s.matched.flatMap((m) => m.sections).join(",")}`);
    await sleep(400);
  }
  await writeFile(join(OUT, "summary.json"), JSON.stringify(summary, null, 1));
  console.log(`\nCaptured ${summary.filter((s) => !s.error).length}/${QUESTIONS.length} packages in test/maik-eval/packages/`);
} catch (e) {
  console.log("FAIL harness error:", e && e.stack || e);
} finally {
  try { ws.close(); } catch {}
  try { chrome.kill("SIGKILL"); } catch {}
  try { server.close(); } catch {}
}
