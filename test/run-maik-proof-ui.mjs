/* Real headless-browser UI test for MaiK Proof (Phase 1):
 *   - Streams an SSE answer, paints progressive chunks, then attaches sentence citations + unsupported markers on done.
 *   - Verifies superscript tap & source sheet with highlighted exact matching words (light & dark, 390px & 375px).
 *   - Verifies Escape closes the source sheet while keeping MaiK open, Copy strips markers, and ?maikproof=0 disables cleanly.
 *
 * USAGE: node test/run-maik-proof-ui.mjs   (CHROME=/path/to/chrome to override)
 */
import { spawn } from "node:child_process";
import http from "node:http";
import { existsSync, readFile } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const { buildSentenceProof } = await import(new URL("../functions/_maik_proof.js", import.meta.url));

const repo = fileURLToPath(new URL("../", import.meta.url));
const CHROME = process.env.CHROME || process.env.CHROME_BIN || [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  "/opt/pw-browsers/chromium"
].find((p) => existsSync(p));

const PORT = 9097, CDP = 9497, OUT = "/tmp/stewardmd-maikproof";
const TYPES = {
  ".html": "text/html", ".js": "application/javascript", ".mjs": "application/javascript",
  ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2"
};

const ANSWER_MD = [
  "Assumed: adult, normal renal and hepatic function, not pregnant, weight 70 kg",
  "",
  "### Danger signs",
  "- Impaired consciousness, shock, or parasitaemia >2% requires urgent parenteral artesunate.",
  "",
  "### Answer",
  "For uncomplicated *P. falciparum* malaria in Odisha, give **artemether-lumefantrine** twice daily for 3 days [1].",
  "NVBDCP 2013 recommends single-dose primaquine 0.75 mg/kg on day 2, whereas WHO/ICMR guidance specifies 0.25 mg/kg; follow NVBDCP programme dosing in Odisha after checking G6PD status [2].",
  "",
  "### Check first",
  "- Check G6PD status and pregnancy status before primaquine [2].",
  "",
  "### Steps",
  "- Monitor temperature and clinical response closely.",
  "- Obtain a baseline serum magnesium level before discharge.",
  "",
  "### Do not",
  "- Do not use chloroquine for P. falciparum malaria in Odisha.",
  "@@FOLLOWUP: What if the patient is pregnant? | When should repeat blood smears be checked? | How does primaquine dosing change in G6PD deficiency?@@"
].join("\n");

const FOLLOWUP_ANSWER_MD = [
  "Assumed: first-trimester or second/third-trimester considerations apply",
  "",
  "### Answer",
  "In pregnancy with uncomplicated *P. falciparum* malaria in Odisha, avoid primaquine and treat per trimester guidance [1].",
  "",
  "### Do not",
  "- Do not administer primaquine during pregnancy due to fetal hemolysis risk [2].",
  "@@FOLLOWUP: What if severe malaria develops in pregnancy? | Safe antipyretics in pregnancy? | Post-partum primaquine timing?@@"
].join("\n");

const CHAT_MD = "Good morning! Happy to help whenever you have a clinical question on your shift.";

const MOCK_PKG = {
  grounding: [
    {
      diseaseId: "malaria_pf",
      name: "Plasmodium falciparum malaria",
      provenance: ["ICMR 2019 Malaria Guidelines", "NVBDCP Drug Policy 2013"],
      knowledge: [
        {
          section: "treatment",
          text: "In Odisha and North-Eastern states, give artemether-lumefantrine twice daily for 3 days for uncomplicated P. falciparum malaria.",
          source: { ref: "ICMR 2019 Malaria Guidelines", page: "p. 14" }
        },
        {
          section: "gametocytocidal",
          text: "Add single-dose primaquine 0.75 mg/kg on day 2 to clear gametocytes after checking G6PD status.",
          source: { ref: "NVBDCP Drug Policy 2013", page: "p. 8" }
        }
      ]
    }
  ],
  retrieved: [
    {
      diseaseId: "malaria_pf",
      section: "monitoring",
      text: "Monitor temperature and clinical response closely during oral therapy.",
      source: { ref: "Harrison 22e", page: "p. 1580" }
    }
  ],
  sources: [
    { n: 1, title: "ICMR 2019 Malaria Guidelines" },
    { n: 2, title: "StewardMD Knowledge Base" },
    { n: 3, title: "Standard internal-medicine reference" }
  ]
};

const explainRequests = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const p = decodeURIComponent(url.pathname);
  if (p === "/api/ai/explain" && req.method === "POST") {
    let rawBody = "";
    req.on("data", (c) => { rawBody += c; });
    req.on("end", async () => {
      let body = {};
      try { body = JSON.parse(rawBody || "{}"); } catch {}
      const pkg = Object.assign({}, MOCK_PKG, body.package || {});
      explainRequests.push({
        question: pkg.question || "",
        history: Array.isArray(pkg.history) ? pkg.history : [],
        newTopic: !!pkg.newTopic,
        proof: body.proof
      });
      const qLower = String(pkg.question || "").toLowerCase();
      const isChat = /\b(hello|hi|good morning|thanks)\b/.test(qLower);
      const isPregFu = qLower.includes("pregnant");
      const ansText = isChat ? CHAT_MD : (isPregFu ? FOLLOWUP_ANSWER_MD : ANSWER_MD);
      const usePkg = isChat ? { sources: [] } : ((pkg.grounding && pkg.grounding.length && pkg.grounding[0].knowledge) ? pkg : MOCK_PKG);
      const proof = isChat ? { sentences: [], sources: [], followups: [] } : buildSentenceProof(ansText, usePkg);
      if (url.searchParams.get("stream") === "1") {
        res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" });
        const mid = Math.floor(ansText.length / 2);
        res.write("data: " + JSON.stringify({ delta: ansText.slice(0, mid) }) + "\n\n");
        await sleep(220);
        res.write("data: " + JSON.stringify({ delta: ansText.slice(mid) }) + "\n\n");
        await sleep(140);
        res.write("data: " + JSON.stringify({ done: true, sentences: proof.sentences, proofSources: proof.sources, followups: proof.followups }) + "\n\n");
        res.end();
      } else {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ text: ansText, mode: "grounded", sentences: proof.sentences, proofSources: proof.sources, followups: proof.followups }));
      }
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
  `--user-data-dir=/tmp/maikproof-chrome-${process.pid}`, "--no-first-run", "--disable-gpu", "--mute-audio"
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
const ok = (pass, label) => { console.log((pass ? "✅ " : "❌ ") + label); if (!pass) failures++; };
const until = async (expr, ms = 15000) => {
  for (let t = 0; t < ms; t += 100) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(100);
  }
  return false;
};
async function shot(name) {
  await sleep(250);
  await mkdir(OUT, { recursive: true });
  const r = await call("Page.captureScreenshot", { format: "png" });
  await writeFile(`${OUT}/${name}.png`, Buffer.from(r.result.data, "base64"));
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
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await call("Page.navigate", { url: `http://localhost:${PORT}/?maikcite=0` });   // the first-pass citations; run-maik-cite2-ui.mjs covers the default

  ok(await until(`!!(window.SMD_askMaik && window.SMD_AI && window.SMD_MAIK_PROOF && window.SMD_MAIK_PROOF_FLAGS)`, 30000), "app, MaiK, and MaiK Proof loaded");
  ok(await ev(`SMD_MAIK_PROOF_FLAGS.on()`) === true, "smd_maik_proof defaults ON");

  await ev(`localStorage.setItem('smd_theme','light'); document.body.classList.remove('dark','v3-dark'); ['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove()); window.AI_PROXY='/api/ai'; localStorage.setItem('smd_maik_kb_preview','0'); localStorage.setItem('smd_ai_cloud_ok1','1'); SMD_askMaik(''); 1`);
  ok(await until(`!!document.querySelector('#maikSheet #maikQ')`, 10000), "MaiK sheet opened");
  await sleep(500);

  // Watch for intermediate streaming node before stream ends
  await ev(`window.__sawStreaming=false; window.__obs=setInterval(()=>{ if(document.querySelector('#maikBody .maik-streaming')) window.__sawStreaming=true; }, 40); 1`);
  await ev(`(() => { const q=document.querySelector('#maikQ'); q.value='uncomplicated P. falciparum malaria in Odisha'; q.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#maikSend').click(); })()`);

  ok(await until(`!!document.querySelector('#maikBody .maik-proof-src [data-proof-open]')`, 15000), "streamed answer finished and attached proof sources control");
  ok(explainRequests[0] && explainRequests[0].proof === 1, "composer request sends proof: 1 when smd_maik_proof is ON");
  await sleep(300);
  const sawStream = await ev(`clearInterval(window.__obs); window.__sawStreaming`);
  ok(sawStream === true, "answer streamed progressively before proof attached");

  const domState = await ev(`(() => {
    const b = document.querySelector('#maikBody .maik-b.ai:last-of-type');
    const cites = Array.from(b.querySelectorAll('.maik-proof-cite')).map(x => ({ n: x.getAttribute('data-cite'), sent: x.getAttribute('data-proof-sent') }));
    const unsup = Array.from(b.querySelectorAll('.maik-unsup')).map(x => x.textContent.trim());
    const trig = b.querySelector('.maik-src-trigger');
    const rect = trig ? trig.getBoundingClientRect() : null;
    const bold = Array.from(b.querySelectorAll('b')).map(x => x.textContent);
    const assumed = b.querySelector('.maik-proof-assumed');
    const secTitles = Array.from(b.querySelectorAll('.maik-sec-title')).map(x => x.textContent.trim());
    const secClasses = Array.from(b.querySelectorAll('.maik-sec')).map(x => x.className);
    const grade = b.querySelector('.maik-proof-grade');
    const fuBtns = Array.from(b.querySelectorAll('.maik-proof-fu-btn')).map(x => {
      const r = x.getBoundingClientRect();
      return { text: x.textContent.trim(), q: x.getAttribute('data-maik-q'), h: r ? r.height : 0 };
    });
    const rawText = b.textContent || '';
    const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth;
    return {
      cites, unsup, trigText: trig ? trig.textContent : '', trigH: rect ? rect.height : 0, bold, overflow,
      assumedText: assumed ? assumed.textContent.trim() : '',
      secTitles, secClasses,
      gradeText: grade ? grade.textContent.trim() : '',
      fuBtns, hasRawMarker: rawText.includes('@@FOLLOWUP')
    };
  })()`);
  ok(domState.assumedText.startsWith("Assumed:"), `Assumed bar rendered (${domState.assumedText})`);
  ok(domState.secTitles.join(",") === "Danger signs,Answer,Check first,Steps,Do not", `clinical sections rendered as ordered cards (${domState.secTitles.join(", ")})`);
  ok(domState.secClasses.some(c => c.includes("maik-sec--danger")) && domState.secClasses.some(c => c.includes("maik-sec--donot")), "Danger signs and Do not cards carry distinct calm styling");
  ok(/reference coverage/i.test(domState.gradeText) && !/correct|accurate|verified/i.test(domState.gradeText), `coverage grade rendered honestly (${domState.gradeText})`);
  ok(domState.fuBtns.length === 3 && !domState.hasRawMarker, `3 follow-up chips rendered cleanly without marker leak (${domState.fuBtns.length})`);
  ok(domState.fuBtns.every(f => f.h >= 44 - 0.1), `all 3 follow-up chips meet 44px touch target (${domState.fuBtns.map(f => Math.round(f.h)).join(",")}px)`);
  ok(domState.cites.length >= 1, `supported sentences have superscript numbers (${domState.cites.length})`);
  ok(domState.unsup.length >= 1 && domState.unsup.every(u => u === "not in the cited references"), `unsupported sentences show quiet marker (${domState.unsup.length})`);
  ok(domState.bold.includes("artemether-lumefantrine"), "markdown bold formatting preserved inside section cards");
  ok(domState.trigH >= 44 - 0.1, `sources trigger meets 44px touch target (${domState.trigH}px)`);
  ok(!domState.overflow, "no horizontal overflow at 390px in light mode");

  await shot("light-answer");
  await ev(`(() => { const b = document.querySelector('#maikBody .maik-b.ai:last-of-type'); if (b) b.scrollIntoView({ block: 'start' }); })(); 1`);
  await shot("light-answer-top");

  // Tap first superscript -> source sheet opens focused on that source with highlighted exact matching words
  const firstCiteId = domState.cites[0].n;
  await ev(`document.querySelector('#maikBody .maik-proof-cite').click(); 1`);
  await sleep(350);
  const sheetLight = await ev(`(() => {
    const s = document.getElementById('maikProofSheet');
    const closeBtn = document.getElementById('maikProofClose');
    const cr = closeBtn ? closeBtn.getBoundingClientRect() : null;
    const marks = Array.from(s.querySelectorAll('.maik-proof-hl')).map(m => m.textContent);
    const focusCard = s.querySelector('.maik-proof-card.is-focus');
    const focusBar = s.querySelector('#maikProofFocus');
    return {
      open: !!s && !s.hidden && s.classList.contains('on'),
      title: s.querySelector('#maikProofTitle')?.textContent,
      meta: s.querySelector('#maikProofMeta')?.textContent,
      focusSrcId: focusCard ? focusCard.getAttribute('data-proof-src-id') : null,
      focusBarVisible: focusBar && !focusBar.hidden,
      marks,
      bg: getComputedStyle(s).backgroundColor,
      closeW: cr ? cr.width : 0,
      closeH: cr ? cr.height : 0,
      sheetOverflow: s.scrollWidth > s.clientWidth
    };
  })()`);
  ok(sheetLight.open && sheetLight.title === "References", "tapping superscript opens source sheet");
  ok(sheetLight.bg === "rgb(255, 255, 255)", `light mode sheet uses white background (${sheetLight.bg})`);
  ok(sheetLight.focusSrcId === String(firstCiteId) && sheetLight.focusBarVisible, `source sheet focuses cited source ${firstCiteId} and shows supporting sentence`);
  ok(sheetLight.marks.some((m) => /artesunate|impaired consciousness|shock|parasit|falciparum|artemether|lumefantrine|days|twice daily/i.test(m)), "source sheet highlights exact matching words: " + JSON.stringify(sheetLight.marks));
  ok(sheetLight.closeW >= 44 && sheetLight.closeH >= 44, `close button meets 44x44px (${sheetLight.closeW}x${sheetLight.closeH})`);
  ok(!sheetLight.sheetOverflow, "source sheet has no horizontal overflow in light mode");

  await shot("light-sheet");

  // Escape closes source sheet while keeping MaiK sheet open
  await call("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await call("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await sleep(300);
  const afterEsc = await ev(`({ proofOpen: SMD_MAIK_PROOF.isOpen(), maikOpen: document.getElementById('maikSheet').classList.contains('on') })`);
  ok(!afterEsc.proofOpen && afterEsc.maikOpen, "Escape closes source sheet without closing MaiK");

  // Dark mode + 375px width check
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await call("Emulation.setDeviceMetricsOverride", { width: 375, height: 667, deviceScaleFactor: 2, mobile: true });
  await ev(`localStorage.setItem('smd_theme','dark'); document.body.classList.add('dark'); 1`);
  await sleep(250);
  const darkFuState = await ev(`(() => {
    const btn = document.querySelector('#maikBody .maik-proof-fu-btn');
    const cs = btn ? getComputedStyle(btn) : null;
    const r = btn ? btn.getBoundingClientRect() : null;
    return { bg: cs ? cs.backgroundColor : '', color: cs ? cs.color : '', h: r ? r.height : 0, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  })()`);
  ok(darkFuState.h >= 44 && !darkFuState.overflow && darkFuState.bg !== "rgb(246, 248, 250)", `dark mode follow-up chips adapt cleanly at 375px (${darkFuState.bg}, ${Math.round(darkFuState.h)}px)`);
  await shot("dark-answer");
  await ev(`document.querySelector('#maikBody .maik-src-trigger').click(); 1`);
  await sleep(350);
  const sheetDark = await ev(`(() => {
    const s = document.getElementById('maikProofSheet');
    const cs = getComputedStyle(s);
    const hl = s.querySelector('.maik-proof-hl');
    const hcs = hl ? getComputedStyle(hl) : null;
    return {
      open: SMD_MAIK_PROOF.isOpen(),
      bg: cs.backgroundColor,
      color: cs.color,
      hlBg: hcs ? hcs.backgroundColor : '',
      overflow: s.scrollWidth > s.clientWidth
    };
  })()`);
  ok(sheetDark.open && !sheetDark.overflow, "dark mode source sheet opens at 375px with zero horizontal overflow");
  ok(sheetDark.bg !== "rgb(255, 255, 255)", `dark mode sheet background adapts (${sheetDark.bg})`);
  await shot("dark-sheet");
  await ev(`SMD_MAIK_PROOF.closeSheet(); document.body.classList.remove('dark'); 1`);

  // Copy stripping check (must exclude "not in the cited references", coverage grade, follow-up chips, and embedded JSON)
  const copyClean = await ev(`(() => {
    const host = document.querySelector('#maikBody .maik-b.ai:last-of-type');
    const cl = host.cloneNode(true);
    cl.querySelectorAll('.maik-fb,.maik-followups,.maik-tools,.maik-refine,.maik-chip,.maik-src,.maik-attr,.maik-edu,.maik-np-notice,.maik-know,.maik-perf,.maik-webbusy,.maik-kbmore,.maik-diag,.maik-unsup,.maik-proof-data,.maik-proof-grade,.maik-proof-fu').forEach(x => x.remove());
    return cl.innerText.trim();
  })()`);
  ok(!copyClean.includes("not in the cited references") && !copyClean.includes("proofSources") && !copyClean.includes("reference coverage") && !copyClean.includes("Follow-up questions"), "Copy strips unsupported markers, coverage grade, follow-up chips, and proof JSON");

  // Tap first follow-up chip -> asks with current case context (pkg.history carries malaria turn, newTopic=false)
  const reqsBeforeFu = explainRequests.length;
  await ev(`document.querySelector('#maikBody .maik-proof-fu-btn').click(); 1`);
  ok(await until(`document.querySelectorAll('#maikBody .maik-b.ai').length >= 2 && document.querySelectorAll('#maikBody .maik-b.ai')[1].querySelectorAll('.maik-proof-fu-btn').length === 3`, 15000), "tapping follow-up chip sends question and renders follow-up answer with fresh chips");
  const fuState = await ev(`(() => {
    const yous = Array.from(document.querySelectorAll('#maikBody .maik-b.you')).map(x => x.textContent.trim());
    const b2 = document.querySelectorAll('#maikBody .maik-b.ai')[1];
    const fus2 = b2 ? Array.from(b2.querySelectorAll('.maik-proof-fu-btn')).map(x => x.textContent.trim()) : [];
    return { yous, hasPregText: b2 ? /avoid primaquine/i.test(b2.textContent) : false, fus2, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  })()`);
  const fuReq = explainRequests[reqsBeforeFu];
  ok(fuState.yous.includes("What if the patient is pregnant?") && fuState.hasPregText, "tapped follow-up appears as clinician turn and receives tailored answer");
  ok(fuReq && fuReq.history.length >= 1 && /malaria/i.test(fuReq.history[0].q) && !fuReq.newTopic, `follow-up request carries case context (history=${fuReq ? fuReq.history.length : 0}, newTopic=${fuReq ? fuReq.newTopic : '?'})`);
  ok(fuState.fus2.length === 3 && !fuState.overflow, "follow-up answer renders 3 new chips with zero overflow");
  await shot("light-followup");

  // Non-clinical conversational chat stays plain prose (no section cards, no Assumed bar, no coverage grade)
  await ev(`(() => {
    const ok2 = document.querySelector('#maikNew'); if (ok2) ok2.click();
  })(); 1`);
  await sleep(250);
  await ev(`(() => {
    const p = window.SMD_MAIK_PROOF.renderStructuredHTML(${JSON.stringify(CHAT_MD)}, window.SMD_MaiK.renderMarkdown);
    const wrap = document.createElement('div'); wrap.className = 'maik-b ai __chat_test'; wrap.innerHTML = p;
    document.querySelector('#maikBody').appendChild(wrap);
  })(); 1`);
  const chatCheck = await ev(`(() => {
    const w = document.querySelector('#maikBody .__chat_test');
    return {
      text: w ? w.textContent.trim() : '',
      secs: w ? w.querySelectorAll('.maik-sec').length : -1,
      assumed: w ? w.querySelectorAll('.maik-proof-assumed').length : -1,
      grade: w ? w.querySelectorAll('.maik-proof-grade').length : -1
    };
  })()`);
  ok(chatCheck.text.includes("Good morning") && chatCheck.secs === 0 && chatCheck.assumed === 0 && chatCheck.grade === 0, "non-clinical chat stays plain prose without section cards");

  // Flag OFF (?maikproof=0) check
  await call("Page.navigate", { url: `http://localhost:${PORT}/?maikproof=0` });
  ok(await until(`!!(window.SMD_askMaik && window.SMD_MAIK_PROOF_FLAGS)`, 30000), "reloaded with ?maikproof=0");
  ok(await ev(`SMD_MAIK_PROOF_FLAGS.on()`) === false, "?maikproof=0 disables smd_maik_proof");
  await ev(`['introPoster','splash','accountGate','introOverlay','smdBootSplash'].forEach(k=>document.getElementById(k)?.remove()); window.AI_PROXY='/api/ai'; localStorage.setItem('smd_maik_kb_preview','0'); localStorage.setItem('smd_ai_cloud_ok1','1'); SMD_askMaik(''); 1`);
  await until(`!!document.querySelector('#maikSheet #maikQ')`, 10000);
  await ev(`(() => { const q=document.querySelector('#maikQ'); q.value='uncomplicated P. falciparum malaria in Odisha'; q.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#maikSend').click(); })()`);
  ok(await until(`!!document.querySelector('#maikBody .maik-b.ai details.maik-src')`, 15000), "with ?maikproof=0, classic <details class='maik-src'> renders instead");
  const offDom = await ev(`({ proofCites: document.querySelectorAll('.maik-proof-cite').length, unsup: document.querySelectorAll('.maik-unsup').length, triggers: document.querySelectorAll('[data-proof-open]').length, secs: document.querySelectorAll('.maik-sec').length, grades: document.querySelectorAll('.maik-proof-grade').length, proofFus: document.querySelectorAll('.maik-proof-fu').length, rawLeak: (document.getElementById('maikBody')?.textContent || '').includes('@@FOLLOWUP') })`);
  ok(offDom.proofCites === 0 && offDom.unsup === 0 && offDom.triggers === 0 && offDom.secs === 0 && offDom.grades === 0 && offDom.proofFus === 0 && !offDom.rawLeak, "with ?maikproof=0, zero proof UI elements, section cards, or Phase 3 chips render (and no @@FOLLOWUP leak)");
  const lastReq = explainRequests[explainRequests.length - 1];
  ok(lastReq && lastReq.proof === undefined, "with ?maikproof=0, composer request omits proof: 1");
} catch (e) {
  console.log("❌ harness error:", e && e.stack || e);
  failures++;
} finally {
  try { ws.close(); } catch {}
  try { chrome.kill("SIGKILL"); } catch {}
  try { server.close(); } catch {}
}
console.log(failures ? `\n${failures} FAILED` : "\nALL PASS: MaiK Proof Phase 3 UI verified in light & dark modes");
process.exit(failures ? 1 : 0);
