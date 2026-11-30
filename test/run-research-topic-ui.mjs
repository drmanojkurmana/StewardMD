/* Headless UI test: ResearchMD find-a-thesis-topic screen.
 * Walks the real app bundle at 390px, skips every question, generates from a
 * mocked verified-topic response, checks the PMIDs and feasibility text, then
 * starts the thesis and confirms the project was updated.
 * Usage: node test/run-research-topic-ui.mjs
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

var ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
var PORT = 9139, CDP = 9539, PID = "prj_topic_1";
var MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
var calls = { generate: [], refine: [], put: [] };

var TOPIC = {
  title: "In children with severe pneumonia, does early oxygen use shorten hospital stay?",
  design: "cohort",
  studyType: "Cohort study",
  why: "Your ward exposure and 24 months give enough children to follow.",
  population: "Children aged 2 months to 5 years admitted with severe pneumonia",
  exposure: "Early oxygen within 6 hours",
  comparator: "Oxygen started later",
  outcome: "Length of hospital stay",
  primaryOutcome: "Length of hospital stay within 14 days",
  gap: "Local outcome data for this hospital are scarce.",
  evidence: { total: 84, last5: 9, india: 3, pmidCheck: "pubmed", papers: [
    { pmid: "30000001", title: "Oxygen timing and outcomes in childhood pneumonia", journal: "Indian Pediatr", year: 2022, authors: ["Rao A", "Menon K"] },
    { pmid: "30000002", title: "Severe pneumonia in Indian children", journal: "Pediatr Pulmonol", year: 2021, authors: ["Shah P"] },
    { pmid: "30000003", title: "Hypoxia in paediatric pneumonia", journal: "Lancet Child Adolesc Health", year: 2020, authors: ["Kumar S", "Das R", "Nair M"] }
  ] },
  scores: { feasibility: 88, novelty: 78, ethics: 85, cost: 90, time: 90, publishability: 72, overall: 82 },
  sampleSize: { needed: 246, capacity: 720, ratio: 0.34, feasible: true, paragraph: "Assuming an expected proportion of 20% and an absolute precision of 5%, 246 patients are needed.", method: "Single proportion", assumptions: { kind: "singleProportion", p: 0.2, precision: 0.05 } },
  sample: { kind: "singleProportion", p: 0.2, precision: 0.05 },
  monthsNeeded: 12,
  iecNeeds: "Full committee review with parental consent.",
  dataToCollect: ["Age", "Oxygen start time", "Length of stay"],
  risks: ["Missed follow-up after discharge."],
  journals: ["BMJ Open", "BMC Medicine"],
  ethicsRisk: "low", costRisk: "low"
};

var TOPIC2 = {
  title: "In children with severe pneumonia, does vitamin D level predict oxygen need?",
  design: "cross-sectional",
  studyType: "Observational Study",
  why: "A single blood test you already have access to.",
  population: "Children admitted with severe pneumonia",
  exposure: "Serum vitamin D at admission",
  comparator: "Children without low vitamin D",
  outcome: "Need for oxygen in the first 48 hours",
  primaryOutcome: "Oxygen need within 48 hours",
  gap: "Vitamin D thresholds are not validated in Indian children.",
  evidence: { total: 310, last5: 40, india: 12, pmidCheck: "pubmed", papers: [
    { pmid: "30000011", title: "Vitamin D and pneumonia severity", journal: "Indian J Pediatr", year: 2023, authors: ["Iyer R"] },
    { pmid: "30000012", title: "Vitamin D deficiency in Indian children", journal: "Pediatr Res", year: 2019, authors: ["Bose T"] }
  ] },
  scores: { feasibility: 70, novelty: 55, ethics: 90, cost: 70, time: 90, publishability: 63, overall: 71 },
  sampleSize: { needed: 380, capacity: 720, ratio: 0.53, feasible: true, paragraph: "380 patients are needed for this proportion.", method: "Single proportion", assumptions: { kind: "singleProportion", p: 0.5, precision: 0.05 } },
  sample: { kind: "singleProportion", p: 0.5, precision: 0.05 },
  monthsNeeded: 10,
  iecNeeds: "Review with parental consent for a blood test.",
  dataToCollect: ["Vitamin D level", "Oxygen use"],
  risks: ["Blood test may not be routine."],
  journals: ["BMJ Paediatrics Open"],
  ethicsRisk: "low", costRisk: "moderate"
};

var TOPIC_NARROW = Object.assign({}, TOPIC, {
  title: "In children aged 6 to 24 months with severe pneumonia, does early oxygen within 6 hours shorten hospital stay?",
  population: "Children aged 6 to 24 months admitted with severe pneumonia",
  scores: Object.assign({}, TOPIC.scores, { novelty: 84, feasibility: 90, overall: 85 })
});

var TOPIC_OUTCOME = Object.assign({}, TOPIC, {
  title: "In children with severe pneumonia, does early oxygen use shorten time to feed without a tube?",
  primaryOutcome: "Time to feed without a tube",
  outcome: "Time to full oral feeds",
  scores: Object.assign({}, TOPIC.scores, { novelty: 80, overall: 83 })
});

var server = http.createServer(function (req, res) {
  var u = new URL(req.url, "http://localhost");
  if (u.pathname.indexOf("/api/research") === 0) {
    var body = "";
    req.on("data", function (c) { body += c; });
    req.on("end", function () {
      res.setHeader("Content-Type", "application/json");
      var p = {};
      try { p = JSON.parse(body || "{}"); } catch (e) {}
      if (/\/v1\/credits$/.test(u.pathname)) {
        res.end(JSON.stringify({ mtPerInr: 2000, usdInrRate: 96, pricing: { mtPerInr: 2000, tasks: { thesis_topics: { tier: "T1", minMt: 8, maxMt: 24, minInr: 0.4, maxInr: 1.2 }, thesis_refine: { tier: "T1", minMt: 6, maxMt: 16, minInr: 0.3, maxInr: 0.8 } } }, tasks: { thesis_topics: { tier: "T1", minMt: 8, maxMt: 24, minInr: 0.4, maxInr: 1.2 }, thesis_refine: { tier: "T1", minMt: 6, maxMt: 16, minInr: 0.3, maxInr: 0.8 } } }));
        return;
      }
      if (/\/v1\/ai-quote/.test(u.pathname)) {
        var qt = u.searchParams.get("task") || "thesis_topics";
        var qr = qt === "thesis_refine" ? { minMt: 6, maxMt: 16, minInr: 0.3, maxInr: 0.8 } : { minMt: 8, maxMt: 24, minInr: 0.4, maxInr: 1.2 };
        res.end(JSON.stringify({ quote: { task: qt, tier: "T1", minMt: qr.minMt, maxMt: qr.maxMt, minInr: qr.minInr, maxInr: qr.maxInr } }));
        return;
      }
      if (/\/v1\/thesis-topics\/refine$/.test(u.pathname)) {
        calls.refine.push(p);
        var refined = p.mode === "outcome" ? TOPIC_OUTCOME : TOPIC_NARROW;
        res.end(JSON.stringify({ topics: [refined], dropped: [], mode: p.mode, newOutcome: p.newOutcome || "", costMt: 6, costInr: 0.3, model: "test" }));
        return;
      }
      if (/\/v1\/thesis-topics$/.test(u.pathname)) {
        calls.generate.push(p);
        res.end(JSON.stringify({ topics: [TOPIC, TOPIC2], dropped: [], notice: "", costMt: 14, costInr: 0.5, model: "test" }));
        return;
      }
      if (req.method === "PUT" && /\/v1\/projects\/[^/]+$/.test(u.pathname)) {
        calls.put.push(p);
        res.end(JSON.stringify({ project: Object.assign({ id: PID, role: "owner" }, p) }));
        return;
      }
      if (/\/v1\/projects$/.test(u.pathname) && req.method === "POST") {
        res.end(JSON.stringify({ project: { id: PID, title: p.title || "My thesis project", studyType: p.studyType || "", createdAt: Date.now() } }));
        return;
      }
      res.end(JSON.stringify({ ok: true }));
    });
    return;
  }
  var file = u.pathname === "/" ? "/index.html" : u.pathname;
  var full = path.join(ROOT, file);
  if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404);
    res.end("not found");
    return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(full)] || "application/octet-stream", "Cache-Control": "no-store" });
  fs.createReadStream(full).pipe(res);
});
await new Promise(function (r) { server.listen(PORT, "127.0.0.1", r); });

var CHROME = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome", "/opt/pw-browsers/chromium"].find(function (p) { return fs.existsSync(p); });
if (!CHROME) { console.error("No Chrome found"); process.exit(1); }

var chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + CDP,
  "--user-data-dir=/tmp/rmd-topic-chrome-" + process.pid, "--window-size=390,844", "--no-first-run", "about:blank"], { stdio: "ignore" });

async function getJson(url) { var r = await fetch(url); return r.json(); }
var target = null;
for (var i = 0; i < 60 && !target; i++) {
  await new Promise(function (r) { setTimeout(r, 250); });
  try { var ts = await getJson("http://127.0.0.1:" + CDP + "/json"); target = ts.find(function (t) { return t.type === "page"; }); } catch (e) {}
}
if (!target) { console.error("No CDP target"); chrome.kill(); server.close(); process.exit(1); }

var ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(function (r, j) { ws.onopen = r; ws.onerror = j; });
var msgId = 0, pending = new Map(), pageErrors = [];
ws.onmessage = function (m) {
  var d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { var p = pending.get(d.id); pending.delete(d.id); d.error ? p.reject(new Error(JSON.stringify(d.error))) : p.resolve(d.result); }
  if (d.method === "Runtime.exceptionThrown") pageErrors.push(JSON.stringify(d.params.exceptionDetails).slice(0, 400));
};
function call(method, params) { return new Promise(function (resolve, reject) { var id = ++msgId; pending.set(id, { resolve: resolve, reject: reject }); ws.send(JSON.stringify({ id: id, method: method, params: params || {} })); }); }
async function ev(expr) {
  var r = await call("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("page eval: " + JSON.stringify(r.exceptionDetails).slice(0, 400));
  return r.result.value;
}
var failures = [];
function ok(name, cond, detail) { if (cond) console.log("PASS " + name); else { failures.push(name); console.log("FAIL " + name + (detail ? " :: " + detail : "")); } }
async function until(expr, ms) { var t0 = Date.now(); while (Date.now() - t0 < (ms || 12000)) { if (await ev(expr)) return true; await new Promise(function (r) { setTimeout(r, 150); }); } return false; }
async function click(sel) { return ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");if(!e)return false;e.click();return true})()"); }
async function text(sel) { return ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return e?e.innerText:''})()"); }

try {
  await call("Page.enable");
  await call("Runtime.enable");
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await ev("(function(){try{['smd_research_state_v1','smd_rmd_topic_intake_v1','smd_rmd_topic_intake_v1_" + PID + "','smd_research_plan_" + PID + "','smd_rmd_topic_v1_" + PID + "','smd_rmd_thesis_timeline_v1_" + PID + "','smd_rmd_help','smd_rmd_seen'].forEach(function(k){localStorage.removeItem(k);});}catch(e){}})()");
  await call("Page.navigate", { url: "http://localhost:" + PORT + "/?research=1" });
  ok("modules load", await until("!!(window.SMD_RESEARCH && SMD_RESEARCH.screens && SMD_RESEARCH.screens.topic)", 20000));
  ok("new screen has a cache-busted tag", await ev("(function(){var s=document.querySelector('script[src*=\"research-screen-topic.js\"]');return !!s && /[?&]v=scip5/.test(s.getAttribute('src'))})()"));
  ok("timeline module and screen load", await ev("!!(SMD_RESEARCH.timeline && SMD_RESEARCH.screens.timeline && SMD_RESEARCH.openWhySheet)"));

  await ev("(function(){var s={activeProjectId:'" + PID + "',projects:[{id:'" + PID + "',serverId:'" + PID + "',title:'My thesis project',studyType:'Thesis topic search',role:'owner'}]};localStorage.setItem('smd_research_state_v1',JSON.stringify(s));if(SMD_RESEARCH.store&&SMD_RESEARCH.store.init)SMD_RESEARCH.store.init();return 1})()");
  await ev("(function(){var b=document.getElementById('smdBootSplash');if(b)b.style.display='none';return 1})()");
  await ev("SMD_RESEARCH.open({projectId:'" + PID + "'});1");
  ok("ResearchMD overlay is visible", await until("(function(){var r=document.querySelector('#researchMD');return !!r && !r.hasAttribute('hidden') && getComputedStyle(r).display !== 'none'})()", 10000));
  await ev("SMD_RESEARCH.navigate('topic',{projectId:'" + PID + "'});1");
  ok("intake opens one question at a time", await until("/What are you studying/.test((document.querySelector('.rmd-topic-q')||{}).innerText||'')", 10000));
  ok("intake card is actually laid out", await ev("(function(){var e=document.querySelector('.rmd-topic-q');if(!e)return false;var r=e.getBoundingClientRect();return r.width>100&&r.height>10})()"));
  ok("no horizontal overflow at 390px", await ev("document.documentElement.scrollWidth <= document.documentElement.clientWidth"));

  await click('[data-rmd-topic="why"][data-why="course"]');
  ok("why this matters sheet opens", await until("!!document.querySelector('#rmdWhyModal')", 4000));
  var whyText = await text("#rmdWhyModal");
  ok("why sheet gives a plain reason", /Your course decides/.test(whyText), whyText.slice(0, 220));
  ok("why sheet uses the glossary", /protocol/.test(whyText) && /A predefined, formal document/.test(whyText), whyText.slice(0, 320));
  await click("#rmdWhyModal [data-rmd-why-close]");
  ok("why sheet closes", await until("!document.querySelector('#rmdWhyModal')", 4000));

  for (var s = 0; s < 8; s++) {
    var skipped = await click('[data-rmd-topic="skip"]');
    if (!skipped) { await click('[data-rmd-topic="next"]'); }
    await new Promise(function (r) { setTimeout(r, 120); });
  }
  ok("skip path reaches the review", await until("/Ready to find topics/.test((document.querySelector('.rmd-topic-screen')||{}).innerText||'')", 5000));
  ok("skipped speciality gets a stated default", /General medicine/.test(await text(".rmd-topic-review")));
  ok("server cost quote is shown", await until("/Estimated|Checking live server estimate/.test((document.querySelector('.rmd-topic-cost')||{}).innerText||'')", 5000));

  await click('[data-rmd-topic="generate"]');
  ok("topics render from the server response", await until("/Your thesis topics/.test((document.querySelector('.rmd-topic-screen')||{}).innerText||'')", 10000));
  var card = await text(".rmd-topic-card");
  ok("verified PMID link is shown", /PMID 30000001/.test(card), card.slice(0, 200));
  ok("feasibility numbers are shown", /Needs about 246 patients/.test(card) && /720/.test(card), card.slice(0, 300));
  ok("India data count is shown", /Indian data: found \(3\)/.test(card));
  ok("PubMed confirmation is stated", /confirmed in PubMed and Europe PMC/.test(card));
  ok("cost charged is shown", /Charged: 14 MaiK Tokens/.test(await text(".rmd-topic-screen")));
  ok("no horizontal overflow on the result card", await ev("document.documentElement.scrollWidth <= document.documentElement.clientWidth"));
  await ev("(function(){var e=document.querySelector('.rmd-topic-card');if(!e)return false;var p=e;while(p&&p!==document.body){if(p.scrollHeight>p.clientHeight+2){var r=e.getBoundingClientRect(),pr=p.getBoundingClientRect();p.scrollTop += r.top - pr.top - 8;break}p=p.parentElement}return true})()");
  await new Promise(function (r) { setTimeout(r, 300); });
  ok("result card is in the screenshot view", await ev("(function(){var e=document.querySelector('.rmd-topic-card');if(!e)return false;var r=e.getBoundingClientRect();return r.top < innerHeight && r.bottom > 0})()"));
  ok("topic card is the top element (not covered by the splash)", await ev("(function(){var e=document.querySelector('.rmd-topic-card');var r=e.getBoundingClientRect();var t=document.elementFromPoint(r.left+r.width/2, r.top+Math.min(r.height/2,40));return !!(t&&e.contains(t))})()"));
  var shot = await call("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("/tmp/scifixP-topic-390.png", Buffer.from(shot.data, "base64"));

  ok("two topics can be picked for compare", (await ev("document.querySelectorAll('[data-rmd-topic=\"compare\"]').length")) >= 2);
  await click('[data-rmd-topic="compare"][data-rmd-topic-index="0"]');
  await click('[data-rmd-topic="compare"][data-rmd-topic-index="1"]');
  ok("comparison appears when two topics are picked", await until("/Compare these two topics/.test((document.querySelector('.rmd-topic-compare')||{}).innerText||'')", 5000));
  var cmp = await text(".rmd-topic-compare");
  ok("comparison shows both topics", /early oxygen use/.test(cmp) && /vitamin D level/.test(cmp), cmp.slice(0, 320));
  ok("comparison names the stronger side in plain words", /Stronger on/.test(cmp) && /Topic A:/.test(cmp) && /Topic B:/.test(cmp));
  ok("comparison shows feasibility for both", /Needs patients/.test(cmp) && /Fits your numbers/.test(cmp));
  ok("no horizontal overflow on the comparison", await ev("document.documentElement.scrollWidth <= document.documentElement.clientWidth"));
  var shotCmp = await call("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("/tmp/scifixP-topic-compare-390.png", Buffer.from(shotCmp.data, "base64"));

  await click('[data-rmd-topic="refine"][data-mode="narrower"]');
  ok("narrower replaces the card with the verified refinement", await until("(function(){var e=document.querySelector('.rmd-topic-card h3');return !!e&&/aged 6 to 24 months/i.test(e.innerText)})()", 8000));
  ok("narrower sent the shown topic to the refine endpoint", calls.refine.length === 1 && calls.refine[0].mode === "narrower" && /oxygen/i.test(calls.refine[0].topic.title), JSON.stringify(calls.refine));
  ok("the refine charge is added to the total", await until("/Charged: 20 MaiK Tokens/.test((document.querySelector('.rmd-topic-screen')||{}).innerText||'')", 4000));
  ok("no horizontal overflow after refine", await ev("document.documentElement.scrollWidth <= document.documentElement.clientWidth"));

  await click('[data-rmd-topic="refine"][data-mode="outcome"]');
  ok("change outcome asks for the new outcome first", await until("!!document.querySelector('#rmdTopicNewOutcome')", 4000));
  await ev("(function(){var e=document.querySelector('#rmdTopicNewOutcome');if(!e)return false;e.value='Time to full oral feeds';return true})()");
  await click('[data-rmd-topic="refine-apply"]');
  ok("outcome refine replaces the card with the verified refinement", await until("(function(){var e=document.querySelector('.rmd-topic-card h3');return !!e&&/time to feed/i.test(e.innerText)})()", 8000));
  ok("outcome refine sent the typed outcome", calls.refine.length === 2 && calls.refine[1].mode === "outcome" && calls.refine[1].newOutcome === "Time to full oral feeds", JSON.stringify(calls.refine));
  var shotRef = await call("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("/tmp/scifixP-topic-refine-390.png", Buffer.from(shotRef.data, "base64"));

  await click('[data-rmd-topic="start"]');
  ok("start saved the chosen topic", await until("!!localStorage.getItem('smd_rmd_topic_v1_" + PID + "')", 5000));
  ok("PUT carried the topic title and design", calls.put.length === 1 && /oxygen/i.test(calls.put[0].title) && calls.put[0].studyType === "Cohort study", JSON.stringify(calls.put));

  ok("start lands on Plan", await until("/Plan my study/.test((document.querySelector('.rmd-plan-screen')||{}).innerText||'')", 10000));
  ok("Plan seeds the sample-size aim from the topic", await ev("(function(){var e=document.querySelector('#rmd_ss_aim');return !!e&&e.value==='single_proportion'})()"));
  ok("Plan seeds the sample-size assumptions", await ev("(function(){var p=document.querySelector('#rmd_ss_p'),c=document.querySelector('#rmd_ss_prec');return !!p&&!!c&&Number(p.value)===0.2&&Number(c.value)===0.05})()"));
  ok("Plan seeds the IEC title from the topic", await ev("(function(){var e=document.querySelector('#rmd_iec_title');return !!e&&/oxygen/i.test(e.value)})()"));
  ok("Plan seeds the IEC sample-size paragraph", await ev("(function(){var e=document.querySelector('#rmd_iec_ss');return !!e&&/246 patients/.test(e.value)})()"));
  var shotPlan = await call("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("/tmp/scifixP-topic-plan-390.png", Buffer.from(shotPlan.data, "base64"));

  ok("start built a month-by-month timeline", await until("(function(){try{var t=JSON.parse(localStorage.getItem('smd_rmd_thesis_timeline_v1_" + PID + "')||'null');return !!t&&t.months===12&&t.plan.length===12&&t.checkpoints.length===6}catch(e){return false}})()", 5000));
  ok("timeline is tied to the chosen topic", await ev("(function(){try{var t=JSON.parse(localStorage.getItem('smd_rmd_thesis_timeline_v1_" + PID + "'));return /oxygen/i.test(t.title)}catch(e){return false}})()"));
  ok("Plan banner links to the timeline", await ev("!!document.querySelector('[data-rmd=\"plan-timeline\"]')"));

  await ev("SMD_RESEARCH.navigate('projects',{});1");
  ok("project card shows timeline progress", await until("(function(){var e=document.querySelector('[data-rmd-proj-timeline]');return !!e&&/0 of 6 checkpoints/.test(e.innerText)})()", 8000));
  ok("project card names the next checkpoint", await ev("(function(){var e=document.querySelector('[data-rmd-proj-timeline]');return !!e&&/Next: Synopsis and protocol/.test(e.innerText)})()"));

  await click('[data-rmd-timeline]');
  ok("timeline screen opens from the project", await until("/Month by month/.test((document.querySelector('.rmd-tl-screen')||{}).innerText||'')", 8000));
  var tlText = await text(".rmd-tl-screen");
  ok("timeline shows the 12 month plan", /Month 1/.test(tlText) && /Month 12/.test(tlText));
  ok("timeline lists checkpoints with plain explanations", /Ethics committee approval/.test(tlText) && /Get written approval/.test(tlText));
  ok("timeline links to app screens", (await ev("document.querySelectorAll('[data-rmd-tl=\"open\"]').length")) >= 6);
  ok("timeline text has no em or en dashes", !/[\u2014\u2013]/.test(tlText), tlText.slice(0, 200));
  ok("no horizontal overflow on the timeline", await ev("document.documentElement.scrollWidth <= document.documentElement.clientWidth"));
  var shotTl = await call("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("/tmp/scifixP-topic-timeline-390.png", Buffer.from(shotTl.data, "base64"));

  await click('[data-rmd-tl="why"][data-why-id="iec"]');
  ok("checkpoint why sheet opens", await until("!!document.querySelector('#rmdWhyModal')", 4000));
  var whyIec = await text("#rmdWhyModal");
  ok("checkpoint why sheet uses a real glossary term", /SPIRIT/.test(whyIec) && /33 core items/.test(whyIec), whyIec.slice(0, 300));
  await click("#rmdWhyModal [data-rmd-why-close]");
  await until("!document.querySelector('#rmdWhyModal')", 4000);

  await click('[data-rmd-tl="done"][data-check-id="synopsis"]');
  ok("mark done updates the timeline progress", await until("/1 of 6 checkpoints done/.test((document.querySelector('.rmd-tl-screen')||{}).innerText||'')", 4000));
  ok("mark done advances the next checkpoint", await ev("(function(){var e=document.querySelector('.rmd-tl-next');return !!e&&/Next: Ethics committee approval/.test(e.innerText)})()"));

  await click('[data-rmd-tl="open"][data-screen="protocol"]');
  ok("a checkpoint opens its app screen", await until("/Create Protocol from your topic|Your chosen topic is ready/.test((document.querySelector('.rmd-p2-screen')||{}).innerText||'')", 8000));

  await ev("SMD_RESEARCH.navigate('protocol',{projectId:'" + PID + "'});1");
  ok("protocol offers a topic-filled form", await until("/Your chosen topic is ready/.test((document.querySelector('.rmd-p2-screen')||{}).innerText||'')", 10000));
  await click('[data-rmd="proto-create"]');
  ok("protocol seeds PICO and primary outcome", await until("(function(){var p=document.querySelector('#rmd_proto_pop'),o=document.querySelector('#rmd_proto_out'),pr=document.querySelector('#rmd_proto_primary');return !!p&&/Children aged/.test(p.value)&&/oral feeds/.test(o.value)&&/Time to feed without a tube/.test(pr.value)})()", 5000));
  ok("protocol chooses PECO for an observational topic", await ev("(function(){var b=document.querySelector('[data-rmd-framework=\"PECO\"]');return !!b&&/rmd-chip-active/.test(b.className)})()"));
  var shotProto = await call("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("/tmp/scifixP-topic-protocol-390.png", Buffer.from(shotProto.data, "base64"));
  ok("no page errors", pageErrors.length === 0, pageErrors.join(" | ").slice(0, 400));
} catch (e) {
  failures.push("exception");
  console.log("FAIL exception :: " + (e && e.message));
} finally {
  console.log(failures.length ? "FAILURES: " + failures.join(", ") : "ALL PASS");
  try { ws.close(); } catch (e) {}
  chrome.kill();
  server.close();
  process.exit(failures.length ? 1 : 0);
}
