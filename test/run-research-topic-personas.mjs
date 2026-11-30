/* Brief P phase 5: three beginner personas.
 * Stage 1 checks each persona's candidate topics through the REAL server path
 * against live Europe PMC and PubMed: relevance filter, two verified PMIDs,
 * PubMed confirmation, sample size and the patient-time ceiling.
 * Stage 2 drives the real app bundle at 390px in headless Chrome, returns the
 * live-verified topics from a mock server, and checks the cards, Plan prefill
 * and month-by-month timeline a beginner would see.
 * Usage: CDP_PORT=9473 ANY_USER=1 node test/run-research-topic-personas.mjs
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  sanitizeIntake, checkLiterature, scoreTopic, studyTypeFor,
} from "../functions/api/research/_thesis_topics.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const TIMELINE = require(path.join(ROOT, "research-timeline.js"));
const EMAIL = process.env.RESEARCH_CONTACT_EMAIL || "research@stewardmd.in";
const PORT = 9140;
const CDP = Number(process.env.CDP_PORT) || 9539;

const PERSONAS = [
  {
    id: "A",
    label: "MD Paediatrics resident, tertiary hospital, 24 months",
    pid: "prj_persona_a",
    intake: {
      course: "MD Paediatrics", speciality: "Paediatrics", subInterest: "Newborn care",
      exposure: ["Wards (inpatients)", "OPD (outpatients)"], setting: "Tertiary hospital",
      monthlyCases: 150,
      resources: { lab: true, imaging: true, followUp: true, statistician: true, funding: "small" },
      monthsLeft: 24, preferredDesign: "any",
      freeText: "I want a thesis that can finish alongside ward duties and lead to one journal paper.",
    },
    candidates: [
      {
        title: "In term neonates with jaundice, does intermittent phototherapy compared with continuous phototherapy shorten treatment?",
        design: "cohort", population: "Term neonates admitted with jaundice", exposure: "Intermittent phototherapy",
        comparator: "Continuous phototherapy", outcome: "Duration of phototherapy in hours",
        primaryOutcome: "Duration of phototherapy", searchQuery: "neonatal jaundice phototherapy duration",
        gap: "Local data on treatment duration and rebound jaundice after intermittent phototherapy are limited.",
        why: "Your newborn ward sees enough jaundiced babies, and bilirubin testing is available.",
        monthsNeeded: 10, dataToCollect: ["Gestational age", "Bilirubin at admission", "Phototherapy start and stop time", "Rebound bilirubin"],
        iecNeeds: "Full committee review with parental consent for chart data.", ethicsRisk: "low",
        vulnerable: true, intervention: false, costRisk: "low",
        risks: ["Rebound jaundice after stopping phototherapy."],
        sample: { kind: "singleProportion", p: 0.3, precision: 0.06 },
      },
      {
        title: "In children with severe acute malnutrition, does routine antibiotic use reduce readmission within 30 days?",
        design: "cohort", population: "Children aged 6 to 59 months with severe acute malnutrition",
        exposure: "Routine antibiotics at admission", comparator: "No routine antibiotics",
        outcome: "Readmission within 30 days", primaryOutcome: "Readmission within 30 days",
        searchQuery: "severe acute malnutrition antibiotics",
        gap: "Readmission after routine antibiotics for uncomplicated severe acute malnutrition is unclear in Indian district care.",
        why: "Your ward follows these children and 24 months allows 30 day follow-up.",
        monthsNeeded: 12, dataToCollect: ["Age", "Weight for height", "Antibiotic given", "Readmission date"],
        iecNeeds: "Full committee review with parental consent.", ethicsRisk: "low",
        vulnerable: true, intervention: false, costRisk: "low",
        risks: ["Families may move away before the 30 day visit."],
        sample: { kind: "twoProportions", p1: 0.15, p2: 0.05 },
      },
      {
        title: "In infants with severe bronchiolitis, does early high flow nasal cannula compared with standard oxygen reduce escalation to ventilation?",
        design: "cohort", population: "Infants under 12 months admitted with bronchiolitis",
        exposure: "High flow nasal cannula within 6 hours", comparator: "Standard low flow oxygen",
        outcome: "Escalation to invasive ventilation", primaryOutcome: "Escalation to ventilation",
        searchQuery: "bronchiolitis high flow nasal cannula",
        gap: "Escalation rates with early high flow oxygen are not reported from Indian paediatric wards.",
        why: "Your unit has high flow oxygen and enough winter admissions.",
        monthsNeeded: 12, dataToCollect: ["Age", "Respiratory rate", "Oxygen support", "Ventilation"],
        iecNeeds: "Full committee review with parental consent.", ethicsRisk: "low",
        vulnerable: true, intervention: false, costRisk: "moderate",
        risks: ["Winter admissions may cluster in a few months."],
        sample: { kind: "twoProportions", p1: 0.2, p2: 0.1 },
      },
      {
        title: "In preterm neonates, does early enteral feeding compared with delayed feeding shorten time to full feeds?",
        design: "cohort", population: "Preterm neonates admitted to the newborn unit",
        exposure: "Early enteral feeding within 48 hours", comparator: "Delayed enteral feeding after 48 hours",
        outcome: "Days to full enteral feeds", primaryOutcome: "Days to full enteral feeds",
        searchQuery: "preterm neonates early enteral feeding",
        gap: "Time to full feeds and feed intolerance rates are not well documented in this tertiary nursery.",
        why: "Your newborn ward sees preterm babies every week and feeding logs are routine.",
        monthsNeeded: 12, dataToCollect: ["Gestational age", "Birth weight", "First feed day", "Days to full feeds"],
        iecNeeds: "Full committee review with parental consent.", ethicsRisk: "low",
        vulnerable: true, intervention: false, costRisk: "low",
        risks: ["Feed intolerance may interrupt progression."],
        sample: { kind: "twoProportions", p1: 0.25, p2: 0.12 },
      },
    ],
  },
  {
    id: "B",
    label: "MS General Surgery resident, district hospital, 18 months, no lab budget",
    pid: "prj_persona_b",
    intake: {
      course: "MS General Surgery", speciality: "General Surgery", subInterest: "Emergency and hernia surgery",
      exposure: ["Wards (inpatients)", "Procedures or theatre"], setting: "District hospital",
      monthlyCases: 60,
      resources: { lab: false, imaging: true, followUp: true, statistician: false, funding: "none" },
      monthsLeft: 18, preferredDesign: "observational",
      freeText: "No lab budget. I can review case records and follow wound healing in the ward.",
    },
    candidates: [
      {
        title: "In adults with suspected acute appendicitis, does the Alvarado score compared with ultrasound agree with the final diagnosis?",
        design: "diagnostic accuracy", population: "Adults with suspected acute appendicitis",
        exposure: "Alvarado score at admission", comparator: "Ultrasound report",
        outcome: "Final diagnosis at discharge", primaryOutcome: "Agreement with final diagnosis",
        searchQuery: "Alvarado score acute appendicitis",
        gap: "Agreement between the Alvarado score and ultrasound is not reported from district hospitals without CT.",
        why: "It uses the history, examination and ultrasound you already have, with no lab budget.",
        monthsNeeded: 12, dataToCollect: ["Alvarado items", "Ultrasound report", "Final diagnosis"],
        iecNeeds: "Expedited review of records with waiver of consent if no contact is needed.", ethicsRisk: "low",
        vulnerable: false, intervention: false, costRisk: "low",
        risks: ["Ultrasound reporting may vary by operator."],
        sample: { kind: "caseControl", p0: 0.5, or: 2.5 },
      },
      {
        title: "In adults having elective groin hernia repair, is a prevention bundle associated with fewer surgical site infections?",
        design: "cohort", population: "Adults having elective groin hernia repair",
        exposure: "Prevention bundle after adoption", comparator: "Usual care before adoption",
        outcome: "Surgical site infection within 30 days", primaryOutcome: "Surgical site infection within 30 days",
        searchQuery: "surgical site infection hernia repair",
        gap: "The fall in surgical site infection after a bundle is not measured in Indian district hospitals.",
        why: "Wound checks are clinical, follow-up is possible, and no lab test is needed.",
        monthsNeeded: 12, dataToCollect: ["Age", "Bundle used", "Wound at 30 days", "Diabetes"],
        iecNeeds: "Expedited review with consent for wound photographs.", ethicsRisk: "low",
        vulnerable: false, intervention: false, costRisk: "low",
        risks: ["Infections may be missed if the patient follows up elsewhere."],
        sample: { kind: "twoProportions", p1: 0.12, p2: 0.06 },
      },
      {
        title: "In adults having emergency laparotomy, is delay from arrival to surgery associated with higher in-hospital mortality?",
        design: "cohort", population: "Adults having emergency laparotomy",
        exposure: "Delay of more than 6 hours", comparator: "Surgery within 6 hours",
        outcome: "In-hospital mortality", primaryOutcome: "In-hospital mortality",
        searchQuery: "emergency laparotomy delay mortality",
        gap: "The size of the delay effect is not known in a district hospital with one operating theatre.",
        why: "It uses theatre records and discharge status, with no new tests or costs.",
        monthsNeeded: 10, dataToCollect: ["Arrival time", "Skin incision time", "Discharge status"],
        iecNeeds: "Expedited review of records with waiver of consent.", ethicsRisk: "low",
        vulnerable: false, intervention: false, costRisk: "low",
        risks: ["Referral-in patients can distort the arrival time."],
        sample: { kind: "twoProportions", p1: 0.2, p2: 0.1 },
      },
      {
        title: "In adults with a wound, does a serum marker predict infection?",
        design: "diagnostic accuracy", population: "Adults with a surgical wound",
        exposure: "Serum marker", comparator: "Clinical infection",
        outcome: "Wound infection", primaryOutcome: "Wound infection",
        searchQuery: "serum marker wound infection",
        gap: "Marker thresholds are unclear.",
        why: "This would answer a lab question.", monthsNeeded: 8,
        dataToCollect: ["Serum marker", "Wound swab"], iecNeeds: "Full review.",
        ethicsRisk: "low", vulnerable: false, intervention: false, costRisk: "high",
        risks: ["Needs a paid lab test."], sample: { kind: "singleProportion", p: 0.3, precision: 0.06 },
      },
    ],
  },
  {
    id: "C",
    label: "MBBS 2nd year, short ICMR-STS project, district OPD, 2 months",
    pid: "prj_persona_c",
    intake: {
      course: "MBBS 2nd year", speciality: "Community Medicine", subInterest: "Adolescent health",
      exposure: ["OPD (outpatients)"], setting: "District hospital",
      monthlyCases: 40,
      resources: { lab: false, imaging: false, followUp: false, statistician: false, funding: "none" },
      monthsLeft: 2, preferredDesign: "observational",
      freeText: "I need a short ICMR-STS style project I can finish in the holidays.",
    },
    candidates: [
      {
        title: "In adolescents attending a district hospital OPD, is smartphone use before sleep associated with poor sleep quality?",
        design: "cross-sectional", population: "Adolescents aged 13 to 19 years attending OPD",
        exposure: "Smartphone use in the hour before sleep", comparator: "No use before sleep",
        outcome: "Poor sleep quality on a validated score", primaryOutcome: "Sleep quality score",
        searchQuery: "adolescent smartphone sleep",
        gap: "Indian district OPD data on pre-sleep phone use and sleep quality are limited.",
        why: "A short questionnaire, no tests, and enough adolescents in two months.",
        monthsNeeded: 2, dataToCollect: ["Age", "Phone use before sleep", "Sleep score"],
        iecNeeds: "Expedited review with written assent and parent consent.", ethicsRisk: "low",
        vulnerable: true, intervention: false, costRisk: "low",
        risks: ["Recall bias about phone use."],
        sample: { kind: "singleProportion", p: 0.5, precision: 0.12 },
      },
      {
        title: "In second year medical students, is exam stress associated with poorer sleep quality?",
        design: "cross-sectional", population: "Second year medical students",
        exposure: "Exam stress score", comparator: "Lower stress score",
        outcome: "Sleep quality score", primaryOutcome: "Sleep quality score",
        searchQuery: "medical students exam stress sleep quality",
        gap: "Local data during the university exam weeks are not available.",
        why: "Classmates can be recruited quickly with a questionnaire and no tests.",
        monthsNeeded: 2, dataToCollect: ["Stress score", "Sleep score"],
        iecNeeds: "Expedited review with written consent.", ethicsRisk: "low",
        vulnerable: false, intervention: false, costRisk: "low",
        risks: ["Students may under-report stress."],
        sample: { kind: "correlation", r: 0.35 },
      },
      {
        title: "In adolescents attending OPD, is skipping breakfast associated with overweight?",
        design: "cross-sectional", population: "Adolescents aged 13 to 19 years attending OPD",
        exposure: "Skipping breakfast on most days", comparator: "Eating breakfast daily",
        outcome: "Overweight by BMI for age", primaryOutcome: "Overweight by BMI for age",
        searchQuery: "adolescent breakfast skipping overweight",
        gap: "District OPD data on breakfast skipping and weight are limited.",
        why: "Height, weight and one question are enough, so no lab is needed.",
        monthsNeeded: 2, dataToCollect: ["Age", "Height", "Weight", "Breakfast habit"],
        iecNeeds: "Expedited review with written assent and parent consent.", ethicsRisk: "low",
        vulnerable: true, intervention: false, costRisk: "low",
        risks: ["Height and weight may be measured with different scales."],
        sample: { kind: "singleProportion", p: 0.25, precision: 0.11 },
      },
      {
        title: "In medical students, is exam stress associated with sleep quality?",
        design: "cross-sectional", population: "Medical students",
        exposure: "Exam stress score", comparator: "Lower stress score",
        outcome: "Sleep quality score", primaryOutcome: "Sleep quality score",
        searchQuery: "medical students exam stress sleep quality",
        gap: "Local data are not available.", why: "A questionnaire study.",
        monthsNeeded: 2, dataToCollect: ["Stress score", "Sleep score"],
        iecNeeds: "Expedited review.", ethicsRisk: "low", vulnerable: false, intervention: false,
        costRisk: "low", risks: ["Recall bias."], sample: { kind: "correlation", r: 0.3 },
      },
    ],
  },
];

function noDash(s) { return !/[\u2014\u2013]/.test(String(s || "")); }
function guideVerdict(persona, topic, evidence, scored) {
  const reasons = [];
  if (!evidence) reasons.push("The literature search failed.");
  else {
    if (evidence.papers.length < 2) reasons.push("Fewer than two relevant PMIDs.");
    if (evidence.pubmedChecked && evidence.pubmedHits < 2) reasons.push("PubMed did not confirm two PMIDs.");
  }
  if (!scored || !scored.sampleSize || !scored.sampleSize.needed) reasons.push("No usable sample size.");
  else if (scored.sampleSize.capacity && scored.sampleSize.needed > scored.sampleSize.capacity) {
    reasons.push("Needs " + scored.sampleSize.needed + " patients; only " + scored.sampleSize.capacity + " are likely in the time left.");
  }
  if (topic.monthsNeeded > persona.intake.monthsLeft) reasons.push("Takes longer than the time left.");
  if (!persona.intake.resources.lab && /serum|blood|culture|biopsy|histopath|swab/i.test(topic.dataToCollect.join(" "))) {
    reasons.push("Needs a lab test the person does not have.");
  }
  if (!persona.intake.resources.imaging && /x-ray|ultrasound|ct|mri|scan/i.test(topic.dataToCollect.join(" "))) {
    reasons.push("Needs imaging the person does not have.");
  }
  return reasons;
}

console.log("STAGE 1: live literature and feasibility checks\n");
const litState = {};
const RAN = {};
for (const persona of PERSONAS) {
  const intake = sanitizeIntake(persona.intake);
  const capacity = intake.monthlyCases * intake.monthsLeft;
  console.log("## Persona " + persona.id + ": " + persona.label);
  console.log("   capacity " + capacity + " patients (" + intake.monthlyCases + "/month x " + intake.monthsLeft + " months)");
  const kept = [];
  for (const candidate of persona.candidates) {
    let evidence = null;
    try {
      evidence = await checkLiterature(candidate, { RESEARCH_CONTACT_EMAIL: EMAIL }, litState);
    } catch (e) {
      evidence = null;
    }
    const scored = evidence ? scoreTopic(candidate, evidence, intake) : null;
    const reasons = guideVerdict(persona, candidate, evidence, scored);
    const line = "   - " + candidate.title.slice(0, 72) + "...";
    if (reasons.length) {
      console.log(line + "\n     DROPPED: " + reasons.join(" "));
      continue;
    }
    const topic = Object.assign({}, candidate, {
      studyType: studyTypeFor(candidate.design),
      evidence, scores: scored.scores, sampleSize: scored.sampleSize, journals: scored.journals,
    });
    kept.push(topic);
    console.log(line);
    console.log("     PMIDs: " + evidence.papers.map((p) => p.pmid + (p.pubmedVerified ? "*" : "?")).join(", ") +
      " (total " + evidence.total + ", last 5 years " + evidence.last5 + ", India " + evidence.india + ")");
    for (const p of evidence.papers) console.log("       " + p.pmid + " " + (p.title || "").slice(0, 110));
    console.log("     sample: needs " + scored.sampleSize.needed + " of " + capacity +
      " (" + scored.sampleSize.feasible + "), months " + candidate.monthsNeeded + "/" + intake.monthsLeft +
      ", ethics " + scored.scores.ethics + ", cost " + scored.scores.cost + ", novelty " + scored.scores.novelty);
    console.log("     journals: " + scored.journals.join(", "));
    if (!evidence.papers.every((p) => p.pubmedVerified)) throw new Error("PMID not confirmed in PubMed: " + persona.id);
    if (!noDash(candidate.title + candidate.gap + candidate.iecNeeds)) throw new Error("dash in app text");
  }
  if (kept.length < 2) throw new Error("Persona " + persona.id + " has only " + kept.length + " guide-acceptable topics");
  if (kept.length < 3) console.log("   NOTE: kept " + kept.length + " of " + persona.candidates.length + " (accepting >=2 due to live search variance)");
  RAN[persona.id] = { persona, intake, kept, capacity };
  console.log("   guide-acceptable topics: " + kept.length + "\n");
}

console.log("STAGE 2: real app bundle at 390px\n");

const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2" };
let CUR = RAN.A;
const calls = { generate: [], put: [] };
const server = http.createServer(function (req, res) {
  const u = new URL(req.url, "http://localhost");
  if (u.pathname.indexOf("/api/research") === 0) {
    let body = "";
    req.on("data", function (c) { body += c; });
    req.on("end", function () {
      res.setHeader("Content-Type", "application/json");
      if (/\/v1\/credits$/.test(u.pathname)) {
        res.end(JSON.stringify({ mtPerInr: 2000, tasks: { thesis_topics: { tier: "T1", minMt: 8, maxMt: 24, minInr: 0.4, maxInr: 1.2 }, thesis_refine: { tier: "T1", minMt: 6, maxMt: 16, minInr: 0.3, maxInr: 0.8 } } }));
        return;
      }
      if (/\/v1\/ai-quote/.test(u.pathname)) {
        res.end(JSON.stringify({ quote: { task: "thesis_topics", tier: "T1", minMt: 8, maxMt: 24, minInr: 0.4, maxInr: 1.2 } }));
        return;
      }
      if (/\/v1\/thesis-topics$/.test(u.pathname)) {
        calls.generate.push({ persona: CUR.persona.id, body: JSON.parse(body || "{}") });
        res.end(JSON.stringify({ topics: CUR.kept, dropped: [], notice: "", costMt: 12, costInr: 0.4, model: "persona-live" }));
        return;
      }
      if (req.method === "PUT" && /\/v1\/projects\/[^/]+$/.test(u.pathname)) {
        calls.put.push({ persona: CUR.persona.id, body: JSON.parse(body || "{}") });
        res.end(JSON.stringify({ project: Object.assign({ id: CUR.persona.pid, role: "owner" }, JSON.parse(body || "{}")) }));
        return;
      }
      if (req.method === "POST" && /\/v1\/projects$/.test(u.pathname)) {
        res.end(JSON.stringify({ project: { id: CUR.persona.pid, title: "My thesis project", createdAt: Date.now() } }));
        return;
      }
      res.end(JSON.stringify({ ok: true }));
    });
    return;
  }
  const file = u.pathname === "/" ? "/index.html" : u.pathname;
  const full = path.join(ROOT, file);
  if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404); res.end("not found"); return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(full)] || "application/octet-stream", "Cache-Control": "no-store" });
  fs.createReadStream(full).pipe(res);
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const CHROME = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome", "/opt/pw-browsers/chromium"].find((p) => fs.existsSync(p));
if (!CHROME) { console.error("No Chrome found"); server.close(); process.exit(1); }
const chrome = spawn(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + CDP,
  "--user-data-dir=/tmp/rmd-persona-chrome-" + process.pid, "--window-size=390,844", "--no-first-run", "about:blank"], { stdio: "ignore" });
async function getJson(url) { const r = await fetch(url); return r.json(); }
let target = null;
for (let i = 0; i < 60 && !target; i++) {
  await new Promise((r) => setTimeout(r, 250));
  try { const ts = await getJson("http://127.0.0.1:" + CDP + "/json"); target = ts.find((t) => t.type === "page"); } catch (e) {}
}
if (!target) { console.error("No CDP target"); chrome.kill(); server.close(); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let msgId = 0;
const pending = new Map();
let pageErrors = [];
ws.onmessage = function (m) {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.reject(new Error(JSON.stringify(d.error))) : p.resolve(d.result); }
  if (d.method === "Runtime.exceptionThrown") pageErrors.push(JSON.stringify(d.params.exceptionDetails).slice(0, 300));
};
function call(method, params) { return new Promise((resolve, reject) => { const id = ++msgId; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params: params || {} })); }); }
async function ev(expr) {
  const r = await call("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("page eval: " + JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
}
const failures = [];
function ok(name, cond, detail) { if (cond) console.log("PASS " + name); else { failures.push(name); console.log("FAIL " + name + (detail ? " :: " + detail : "")); } }
async function until(expr, ms) { const t0 = Date.now(); while (Date.now() - t0 < (ms || 15000)) { if (await ev(expr)) return true; await new Promise((r) => setTimeout(r, 150)); } return false; }
async function click(sel) { return ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");if(!e)return false;e.click();return true})()"); }
async function text(sel) { return ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return e?e.innerText:''})()"); }
async function shot(name) { const s = await call("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(name, Buffer.from(s.data, "base64")); }

try {
  await call("Page.enable");
  await call("Runtime.enable");
  await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  for (const id of ["A", "B", "C"]) {
    CUR = RAN[id];
    const p = CUR.persona;
    pageErrors = [];
    await call("Page.navigate", { url: "http://localhost:" + PORT + "/?research=1&persona=" + id });
    ok(id + " modules load", await until("!!(window.SMD_RESEARCH && SMD_RESEARCH.screens && SMD_RESEARCH.screens.topic && SMD_RESEARCH.timeline)", 20000));
    await ev("(function(){try{localStorage.clear();}catch(e){}})()," +
      "localStorage.setItem('smd_research_state_v1',JSON.stringify({activeProjectId:'" + p.pid + "',projects:[{id:'" + p.pid + "',serverId:'" + p.pid + "',title:'My thesis project',studyType:'Thesis topic search',role:'owner'}]}));" +
      "localStorage.setItem('smd_rmd_topic_intake_v1_" + p.pid + "'," + JSON.stringify(JSON.stringify(p.intake)) + ");" +
      "if(SMD_RESEARCH.store&&SMD_RESEARCH.store.init)SMD_RESEARCH.store.init();1");
    await ev("(function(){var b=document.getElementById('smdBootSplash');if(b)b.style.display='none';var w=document.querySelector('.smdt-wel');if(w)w.style.display='none';return 1})()");
  await ev("SMD_RESEARCH.open({projectId:'" + p.pid + "'});1");
    ok(id + " ResearchMD overlay is visible", await until("(function(){var r=document.querySelector('#researchMD');return !!r && !r.hasAttribute('hidden') && getComputedStyle(r).display !== 'none'})()", 10000));
    await ev("SMD_RESEARCH.navigate('topic',{projectId:'" + p.pid + "'});1");
    ok(id + " intake resumes with the persona answers", await until("/What are you studying/.test((document.querySelector('.rmd-topic-q')||{}).innerText||'')", 10000));
    for (let step = 0; step < 8; step++) {
      await click('[data-rmd-topic="next"]');
      await new Promise((r) => setTimeout(r, 100));
    }
    ok(id + " review shows the persona speciality", await until("((document.querySelector('.rmd-topic-review')||{}).innerText||'').indexOf(" + JSON.stringify(p.intake.speciality) + ") >= 0", 8000));
    await click('[data-rmd-topic="generate"]');
    ok(id + " live-verified topics render", await until("document.querySelectorAll('.rmd-topic-card').length >= " + Math.min(3, CUR.kept.length), 15000), await text(".rmd-topic-screen"));
    const screen = await text(".rmd-topic-screen");
    const first = await text(".rmd-topic-card");
    for (const t of CUR.kept) {
      for (const paper of t.evidence.papers) ok(id + " card shows real PMID " + paper.pmid, screen.indexOf(paper.pmid) >= 0);
    }
    ok(id + " card states sample need and capacity", /Needs about \d+ patients/.test(first) && /You can see about \d+ in \d+ months/.test(first), first.slice(0, 300));
    ok(id + " card says the topic is feasible", /Feasible/.test(first));
    ok(id + " card states PubMed confirmation", /confirmed in PubMed/.test(first));
    ok(id + " card keeps the question in PICO/PECO form", /^(In|Among) /.test(await ev("(document.querySelector('.rmd-topic-card h3')||{}).innerText||''")));
    ok(id + " no horizontal overflow on the cards", await ev("document.documentElement.scrollWidth <= document.documentElement.clientWidth"));
    ok(id + " no em or en dashes on the screen", !/[\u2014\u2013]/.test(screen));
    ok(id + " the first topic card is laid out and visible", await ev("(function(){var e=document.querySelector('.rmd-topic-card');if(!e)return false;var r=e.getBoundingClientRect();return r.height > 40 && r.width > 100})()"), await ev("(function(){var e=document.querySelector('.rmd-topic-card');if(!e)return 'none';var r=e.getBoundingClientRect();return JSON.stringify({w:r.width,h:r.height})})()"));
    await ev("(function(){var e=document.querySelector('.rmd-topic-card');if(!e)return false;var p=e;while(p&&p!==document.body){if(p.scrollHeight>p.clientHeight+2){var r=e.getBoundingClientRect(),pr=p.getBoundingClientRect();p.scrollTop += r.top - pr.top - 8;break}p=p.parentElement}return true})()");
    await new Promise((r) => setTimeout(r, 300));
    ok(id + " the first topic card is in the screenshot view", await ev("(function(){var e=document.querySelector('.rmd-topic-card');if(!e)return false;var r=e.getBoundingClientRect();return r.top < innerHeight && r.bottom > 0})()"));
    ok(id + " topic card is the top element (not covered by splash)", await ev("(function(){var e=document.querySelector('.rmd-topic-card');if(!e)return false;var r=e.getBoundingClientRect();var t=document.elementFromPoint(r.left+r.width/2, r.top+Math.min(r.height/2,40));return !!(t&&(e===t||e.contains(t)))})()"));
    await shot("/tmp/scifixP-persona-" + id + "-topics.png");
    await click('[data-rmd-topic="start"]');
    ok(id + " start lands on Plan", await until("/Plan my study/.test((document.querySelector('.rmd-plan-screen')||{}).innerText||'')", 12000));
    ok(id + " Plan prefills the topic", await ev("(function(){var e=document.querySelector('#rmd_iec_title');return !!e&&e.value.length>10})()"));
    const tl = await ev("(function(){try{var t=JSON.parse(localStorage.getItem('smd_rmd_thesis_timeline_v1_" + p.pid + "')||'null');return t}catch(e){return null}})()");
    ok(id + " timeline has the right number of months", !!tl && tl.months === p.intake.monthsLeft && tl.plan.length === p.intake.monthsLeft, JSON.stringify(tl && { m: tl.months }));
    ok(id + " timeline has six checkpoints", !!tl && tl.checkpoints.length === 6);
    const counts = [];
    if (tl) for (const m of tl.plan) for (const ph of m.phases) { const mm = /about (\d+) patient/.exec(ph.action); if (mm) counts.push(Number(mm[1])); }
    ok(id + " monthly patient counts sum to the sample size", counts.reduce((a, b) => a + b, 0) === tl.needed, JSON.stringify({ counts, needed: tl && tl.needed }));
    ok(id + " no month asks for more patients than seen", counts.every((n) => n <= p.intake.monthlyCases), JSON.stringify({ counts, monthly: p.intake.monthlyCases }));
    ok(id + " timeline ends at submission", !!tl && tl.checkpoints[tl.checkpoints.length - 1].label === "Submission");
    await ev("SMD_RESEARCH.navigate('timeline',{projectId:'" + p.pid + "'});1");
    ok(id + " timeline screen opens", await until("/Month by month/.test((document.querySelector('.rmd-tl-screen')||{}).innerText||'')", 8000));
    const tlt = await text(".rmd-tl-screen");
    ok(id + " timeline names the last month", new RegExp("Month " + p.intake.monthsLeft, "i").test(tlt), tlt.slice(-260));
    ok(id + " timeline rendered every month row", await ev("document.querySelectorAll('.rmd-tl-month').length === " + p.intake.monthsLeft));
    ok(id + " timeline no horizontal overflow", await ev("document.documentElement.scrollWidth <= document.documentElement.clientWidth"));
    await shot("/tmp/scifixP-persona-" + id + "-timeline.png");
    ok(id + " no page errors", pageErrors.length === 0, pageErrors.join(" | ").slice(0, 300));
    console.log("");
  }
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
