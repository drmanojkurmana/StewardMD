/* Real headless-browser UI test for MaiK Cite2 (flag smd_maik_cite2 / ?maikcite=1).
 * Uses the ME/CFS answer structure with a stubbed /api/ai/cite reply.
 * Saves dark and light 390px screenshots in /tmp/claude-501/maikon-g/.
 *
 * USAGE: node test/run-maik-cite2-ui.mjs   (CHROME=/path/to/chrome to override)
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

const PORT = 9098, CDP = 9498, OUT = "/tmp/claude-501/maikon-g";
const TYPES = {
  ".html": "text/html", ".js": "application/javascript", ".mjs": "application/javascript",
  ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2"
};

const MECFS_MD = [
  "Assumed: adult, no active acute medical crisis, stable baseline.",
  "",
  "### Answer",
  "There is no curative treatment for Myalgic Encephalomyelitis/Chronic Fatigue Syndrome (ME/CFS). Management is focused on symptom relief and improving quality of life through pacing.",
  "",
  "### Steps",
  "1. **Energy Management:** Help them stay within their energy limits to avoid relapses.",
  "2. **Symptom-Directed Therapy:**",
  "- **Orthostatic Intolerance:** Consider fludrocortisone if conservative measures fail.",
  "- **Pain:** Use standard analgesic protocols for muscle and joint aches.",
  "- **Graded Exercise:** Offer graded exercise therapy as a cure for all patients."
].join("\n");

const STUB_CITE = {
  ok: true,
  sentences: [
    {
      text: "There is no curative treatment for Myalgic Encephalomyelitis/Chronic Fatigue Syndrome (ME/CFS).",
      sources: [1],
      supported: true,
      status: "cited",
      warn: false
    },
    {
      text: "Management is focused on symptom relief and improving quality of life through pacing.",
      sources: [1],
      supported: true,
      status: "cited",
      warn: false
    },
    {
      text: "Energy Management: Help them stay within their energy limits to avoid relapses.",
      sources: [],
      supported: false,
      status: "uncited",
      warn: false
    },
    {
      text: "Orthostatic Intolerance: Consider fludrocortisone if conservative measures fail.",
      sources: [],
      supported: false,
      status: "uncited",
      warn: true
    },
    {
      text: "Pain: Use standard analgesic protocols for muscle and joint aches.",
      sources: [2],
      supported: true,
      status: "cited",
      warn: true,
      safety: {
        kind: "contradiction",
        why: "It recommends what the answer above rules out",
        clashText: "Management is focused on symptom relief and improving quality of life through pacing."
      }
    },
    {
      text: "Graded Exercise: Offer graded exercise therapy as a cure for all patients.",
      sources: [1],
      supported: false,
      status: "conflict",
      warn: true
    }
  ],
  proofSources: [
    {
      id: 1,
      title: "NICE NG206 ME/CFS guideline",
      url: "https://pubmed.ncbi.nlm.nih.gov/34714645/",
      pmid: "34714645",
      site: "NICE Guideline",
      year: "2021",
      strength: "Guideline",
      guidelines: [
        { org: "NICE", title: "Myalgic encephalomyelitis (or encephalopathy)/chronic fatigue syndrome: diagnosis and management", year: "2021", url: "https://www.nice.org.uk/guidance/ng206" },
        { org: "Bad scheme", title: "http link must be dropped", year: "2020", url: "http://example.org/nope" }
      ],
      passages: [
        { text: "There is currently no cure for ME/CFS; management focuses on symptom relief and energy management through pacing." },
        { text: "Do not offer graded exercise therapy as a cure for ME/CFS." }
      ]
    },
    {
      id: 2,
      title: "Harrison 22e",
      url: "",
      pmid: "",
      site: "",
      year: "",
      strength: "",
      passages: [
        { text: "Common accompanying symptoms include muscle and joint aches; manage pain symptomatically.", section: "harrison.pearl" }
      ]
    }
  ],
  strength: { label: "Guideline", counts: { Guideline: 1 } }
};

let releaseCite = null;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const p = decodeURIComponent(url.pathname);
  if (p === "/api/ai/explain" && req.method === "POST") {
    req.resume();
    req.on("end", async () => {
      if (url.searchParams.get("stream") === "1") {
        res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" });
        res.write("data: " + JSON.stringify({ delta: MECFS_MD }) + "\n\n");
        await sleep(80);
        res.write("data: " + JSON.stringify({ done: true, sentences: [{ text: "ignored", sources: [], supported: false }], proofSources: [] }) + "\n\n");
        res.end();
      } else {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ text: MECFS_MD, mode: "grounded" }));
      }
    });
    return;
  }
  if (p === "/api/ai/cite" && req.method === "POST") {
    req.resume();
    req.on("end", () => {
      const send = () => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(STUB_CITE));
      };
      releaseCite = send;
    });
    return;
  }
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
  `--user-data-dir=/tmp/maikcite2-chrome-${process.pid}`, "--no-first-run", "--disable-gpu", "--mute-audio"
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
  await mkdir(OUT, { recursive: true });
  const r = await call("Page.captureScreenshot", { format: "png" });
  await writeFile(`${OUT}/${name}.png`, Buffer.from(r.result.data, "base64"));
}

async function setTheme(mode) {
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: mode }] });
  if (mode === "dark") {
    await ev(`localStorage.setItem('smd_theme','dark'); document.body.classList.add('dark'); 1`);
  } else {
    await ev(`localStorage.setItem('smd_theme','light'); document.body.classList.remove('dark','v3-dark'); 1`);
  }
  await sleep(320);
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
  await call("Page.navigate", { url: `http://localhost:${PORT}/?maikcite=1` });

  ok(await until(`!!(window.SMD_askMaik && window.SMD_AI && window.SMD_MAIK_PROOF && window.SMD_MAIK_PROOF_FLAGS)`, 30000), "app loaded with ?maikcite=1");
  ok(await ev(`SMD_MAIK_PROOF_FLAGS.cite2On()`) === true, "smd_maik_cite2 enabled by ?maikcite=1");

  await setTheme("dark");
  await ev(`['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove()); window.AI_PROXY='/api/ai'; localStorage.setItem('smd_maik_kb_preview','0'); localStorage.setItem('smd_ai_cloud_ok1','1'); SMD_askMaik(''); 1`);
  ok(await until(`!!document.querySelector('#maikSheet #maikQ')`, 10000), "MaiK sheet opened");
  await sleep(300);

  await ev(`(() => { const q=document.querySelector('#maikQ'); q.value='ME CFS management'; q.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#maikSend').click(); })()`);
  ok(await until(`!!document.querySelector('#maikBody .maik-cite-pending')`, 15000), "answer shown immediately with Checking references line");

  const pendingState = await ev(`(() => {
    const b = document.querySelector('#maikBody .maik-b.ai:last-of-type');
    return {
      pendingText: b.querySelector('.maik-cite-pending')?.textContent.trim() || '',
      cites: b.querySelectorAll('.maik-proof-cite').length,
      unsup: b.querySelectorAll('.maik-unsup').length,
      flags: b.querySelectorAll('.maik-cite-flag').length,
      grades: b.querySelectorAll('.maik-proof-grade').length,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
    };
  })()`);
  ok(pendingState.pendingText === "Checking references", "pending text matches");
  ok(pendingState.cites === 0 && pendingState.unsup === 0 && pendingState.flags === 0 && pendingState.grades === 0, "no markers or coverage badge while checking");
  ok(!pendingState.overflow, "no horizontal overflow while checking");
  await shot("dark-checking");
  await setTheme("light");
  await shot("light-checking");

  // Release stubbed /cite reply
  if (releaseCite) releaseCite();
  ok(await until(`!!document.querySelector('#maikBody .maik-proof-strength')`, 10000), "/cite reply painted citations and Best evidence label");

  const citedState = await ev(`(() => {
    const b = document.querySelector('#maikBody .maik-b.ai:last-of-type');
    const cites = Array.from(b.querySelectorAll('.maik-proof-cite')).map(x => x.textContent.trim());
    const flags = Array.from(b.querySelectorAll('.maik-cite-flag')).map(x => ({ cls: x.className, text: x.textContent.trim(), tag: x.tagName }));
    const raw = b.textContent || '';
    const trig = b.querySelector('.maik-src-trigger');
    const trigH = trig ? trig.getBoundingClientRect().height : 0;
    const strength = b.querySelector('.maik-proof-strength')?.textContent.trim() || '';
    const unsup = b.querySelectorAll('.maik-unsup').length;
    const pending = b.querySelectorAll('.maik-cite-pending').length;
    const ansHtml = b.querySelector('.maik-sec--answer .maik-sec-body')?.innerHTML || '';
    return { cites, flags, trigH, strength, unsup, pending, ansHtml, hasOldWording: /not in the cited references/i.test(raw), hasHeadingFlag: /Symptom-Directed Therapy:\s*(No reference found|Reference disagrees)/i.test(raw), hasGrade: /\b(?:GRADE|proven)\b/i.test(strength), overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  })()`);
  console.log("DIAG ansHtml:", citedState.ansHtml);
  ok(citedState.cites.length >= 2, `superscript citations rendered (${citedState.cites.join(",")})`);
  ok(citedState.flags.some((f) => f.text === "No reference found. Check before use.") && citedState.flags.some((f) => f.text === "Reference disagrees"), "amber No-source-found and Reference disagrees markers rendered");
  ok(citedState.flags.some((f) => f.text === "Do not rely on this line: It recommends what the answer above rules out"), "Job W safety flag rendered with why text");
  ok(citedState.unsup === 0 && !citedState.hasOldWording, "old 'not in the cited references' wording completely gone");
  ok(!citedState.hasHeadingFlag, "heading 'Symptom-Directed Therapy:' is not marked");
  ok(citedState.pending === 0, "Checking references replaced");
  ok(citedState.strength === "Best evidence: Guideline (1)" && !citedState.hasGrade, `strength badge rendered (${citedState.strength})`);
  ok(citedState.trigH >= 44 - 0.1, `reference trigger >= 44px (${citedState.trigH}px)`);
  ok(!citedState.overflow, "no horizontal overflow after citing at 390px");

  await shot("light-cited");
  await setTheme("dark");
  await shot("dark-cited");

  // Open reference sheet
  await ev(`document.querySelector('#maikBody .maik-src-trigger').click(); 1`);
  await sleep(360);
  const sheetState = await ev(`(() => {
    const s = document.getElementById('maikProofSheet');
    const text = s ? s.textContent : '';
    const pubmedLink = [...s.querySelectorAll("a.maik-proof-ext")].find((a) => a.textContent.trim() === "Open on PubMed");
    const linkH = pubmedLink ? pubmedLink.getBoundingClientRect().height : 0;
    return {
      open: SMD_MAIK_PROOF.isOpen(),
      meta: s.querySelector('#maikProofMeta')?.textContent.trim() || '',
      counts: s.querySelector('.maik-proof-counts')?.textContent.trim() || '',
      badge: s.querySelector('.maik-proof-badge')?.textContent.trim() || '',
      linkText: pubmedLink ? pubmedLink.textContent.trim() : '',
      linkH,
      basedOn: (() => { const b = s.querySelector('.maik-proof-basedon'); const a = b ? b.querySelector('a') : null; return b ? { text: b.textContent.trim(), href: a ? a.getAttribute('href') : '', h: a ? a.getBoundingClientRect().height : 0, count: b.querySelectorAll('a').length } : null; })(),
      hasHarrison: text.includes('Harrison 22e'),
      hasClinRef: /Clinical reference/i.test(text),
      hasNice: text.includes('NICE NG206 ME/CFS guideline'),
      overflow: s.scrollWidth > s.clientWidth
    };
  })()`);
  ok(sheetState.open, "reference sheet opened");
  ok(sheetState.meta === "2 references, 2 of 6 statements referenced", `sheet meta exact, safety line not counted as referenced (${sheetState.meta})`);
  ok(sheetState.counts.includes("Guideline: 1"), `sheet counts rendered (${sheetState.counts})`);
  ok(sheetState.badge === "Guideline", `strength badge in sheet (${sheetState.badge})`);
  ok(sheetState.linkText === "Open on PubMed" && sheetState.linkH >= 44 - 0.1, `Open on PubMed link >= 44px (${sheetState.linkH}px)`);
  ok(sheetState.hasHarrison && sheetState.hasNice && !sheetState.hasClinRef, "real KB ref name shown, no bare 'Clinical reference'");
  ok(sheetState.basedOn && sheetState.basedOn.text.includes("Based on:") && sheetState.basedOn.text.includes("NICE") && sheetState.basedOn.count === 1 && sheetState.basedOn.href.startsWith("https://") && sheetState.basedOn.h >= 44 - 0.1, `Based-on guideline link https-only, >=44px (${JSON.stringify(sheetState.basedOn)})`);
  ok(!sheetState.overflow, "reference sheet has no horizontal overflow at 390px");
  const safetySheet = await ev(`(() => {
    const s = document.getElementById('maikProofSheet');
    const sec = s.querySelector('.maik-proof-safety');
    const topHtml = SMD_MAIK_PROOF.renderSafetyTopHTML([{ safety: { why: 'First line — clash here' } }]);
    return {
      hasSafety: !!sec,
      secText: sec ? sec.textContent : '',
      safetyFirst: sec ? (s.textContent.indexOf('Do not rely on these lines') < s.textContent.indexOf('Harrison 22e')) : false,
      topHasText: topHtml.includes('Do not rely on this line:') && !topHtml.includes('—'),
      topEmpty: SMD_MAIK_PROOF.renderSafetyTopHTML([{ text: 'plain line' }]) === ''
    };
  })()`);
  ok(safetySheet.hasSafety && safetySheet.secText.includes("Do not rely on this line: It recommends what the answer above rules out") && safetySheet.secText.includes("Clashes with: Management is focused on symptom relief"), "Job W sheet: flagged line first with clashing line under it");
  ok(safetySheet.safetyFirst, "Job W sheet: safety section before reference cards");
  ok(safetySheet.topHasText && safetySheet.topEmpty, "Job W top banner text for a flagged first line, no em dash");

  await shot("dark-sheet");
  await setTheme("light");
  const lightDiag = await ev(`(() => { const s = document.getElementById('maikProofSheet'); const cs = getComputedStyle(s); return { bg: cs.backgroundColor, op: cs.opacity, bf: cs.backdropFilter, cls: s.className }; })()`);
  console.log("DIAG lightSheet:", JSON.stringify(lightDiag));
  await shot("light-sheet");
} catch (e) {
  console.log("FAIL harness error:", e && e.stack || e);
  failures++;
} finally {
  try { ws.close(); } catch {}
  try { chrome.kill("SIGKILL"); } catch {}
  try { server.close(); } catch {}
}
console.log(failures ? `\n${failures} FAILED` : "\nALL PASS: MaiK Cite2 UI verified in light & dark 390px");
process.exit(failures ? 1 : 0);
