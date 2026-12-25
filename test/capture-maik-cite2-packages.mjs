/* Capture REAL MaiK packages for Cite2 (Job J step 1) without a listening port.
 *
 * The headless-Chrome twin is test/run-maik-cite2-packages.mjs (same questions,
 * same output dir); this Node twin exists because the agent sandbox blocks
 * listening sockets. It drives the SAME code the app sends from:
 * kb/ai/steward-ai.browser.js StewardRAG.buildPackage (cite2 flag on via
 * maik-proof-flags localStorage) + the home.js protocol attach
 * (SMD_MAIK_LOCAL.protocolForQuestion, protocols warmed from
 * kb/clinical-protocols/index.json). Network is stubbed: fetch always rejects,
 * so the hybrid vector arm degrades to lexical-only exactly as offline.
 * The one shim: the browser code dynamic-imports "/kb/ai/interface.mjs?v=...",
 * rewritten here to the same file's file:// URL. No logic changes.
 *
 * Saves each /explain request body to test/maik-eval/packages/<nn>-<slug>.json
 * plus summary.json. No paid or live AI calls.
 *
 * USAGE: node test/capture-maik-cite2-packages.mjs [--set unseen|fresh]
 * --set unseen captures the unseen-questions set (Job P) into
 * test/maik-eval/packages-unseen/ instead of the default set.
 */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const repo = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const _setIdx = process.argv.indexOf("--set");
const SET = _setIdx >= 0 && ["unseen", "fresh"].includes(process.argv[_setIdx + 1]) ? process.argv[_setIdx + 1] : "default";
const OUT = join(repo, SET === "default" ? "test/maik-eval/packages" : "test/maik-eval/packages-" + SET);

const UNSEEN_QUESTIONS = [["dengue", "dengue with warning signs fluid management"], ["gout", "acute gout in a patient with CKD stage 4"], ["hf", "starting treatment in HFrEF, which drugs first"], ["snake", "saanp ne kaata hai, ASV kab aur kitna dena hai"], ["croup", "croup in a 2 year old, dexamethasone dose"], ["warfarin", "INR 9 on warfarin, no bleeding, what to do"], ["tb", "new pulmonary TB adult regimen and duration"], ["sah", "how to diagnose subarachnoid haemorrhage"], ["anaphylaxis", "anaphylaxis adrenaline dose adult and child"], ["htn-preg", "BP 170/112 at 34 weeks, what to give"], ["statin", "statin for a 55 year old diabetic, which intensity"], ["hypothyroid", "levothyroxine start dose in elderly with angina"]];

// Run once, never tuned on: the honest score (2026-12-23).
const FRESH_QUESTIONS = [["bronchiolitis", "6 month old bronchiolitis, oxygen kab dena hai"], ["cellulitis", "cellulitis leg, outpatient antibiotic and days"], ["aki", "creatinine 1 to 3.2 in two days, how to approach"], ["vertigo", "sudden vertigo with hearing normal, how to tell stroke from neuritis"], ["pph", "pph after normal delivery, drugs in order with dose"], ["malaria", "falciparum malaria, pregnant second trimester"], ["stroke", "stroke 3 hours, BP 200/110, thrombolysis possible?"], ["neutropenia", "febrile neutropenia first antibiotic"], ["opioid", "morphine overdose naloxone dose"], ["scabies", "scabies in whole family, khujli bahut hai"], ["hyponatremia", "sodium 112 with seizure"], ["depression", "starting an SSRI in a 70 year old on aspirin"]];
const QUESTIONS = SET === "fresh" ? FRESH_QUESTIONS : SET === "unseen" ? UNSEEN_QUESTIONS : [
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

// ---- browser-global stubs (host realm; window === globalThis) ----
globalThis.window = globalThis;
const lsMap = new Map([["smd_maik_cite2", "1"]]);
globalThis.localStorage = {
  getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
  setItem: (k, v) => lsMap.set(k, String(v)),
  removeItem: (k) => lsMap.delete(k)
};
try { globalThis.location = { search: "?maikcite=1" }; } catch {}
// Network stubbed, except the app's own shipped protocol files, served from disk so the
// cite2 protocol attach can fetch the matched protocol's dose lines exactly as on the phone.
globalThis.fetch = async (url) => {
  const u = String(url || "");
  if (u.includes("/kb/clinical-protocols/")) {
    const clean = u.split("?")[0].replace(/^\//, "");
    return new Response(readFileSync(join(repo, clean), "utf8"), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  throw new Error("network stubbed (capture)");
};
globalThis.document = {
  querySelector: () => null,
  createElement: () => ({ setAttribute() {} }),
  head: {
    appendChild(s) {
      const clean = String(s.src || "").split("?")[0].replace(/^\//, "");
      const code = readFileSync(join(repo, clean), "utf8");
      (0, eval)(code);
      if (s.onload) s.onload();
      return s;
    }
  }
};
globalThis.SMD_MAIK_PROTOCOLS = JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/index.json"), "utf8"));

function loadGlobal(rel) {
  (0, eval)(readFileSync(join(repo, rel), "utf8"));
}
loadGlobal("kb/dist/kb.enrichment.js");
loadGlobal("kb/dist/kb.enrichment.2.js");
loadGlobal("kb/dist/kb.core.js");
loadGlobal("dxmgmt.js");
require("../maik-proof-flags.js");

let stewardSrc = readFileSync(join(repo, "kb/ai/steward-ai.browser.js"), "utf8");
const ifaceUrl = pathToFileURL(join(repo, "kb/ai/interface.mjs")).href;
stewardSrc = stewardSrc.replace(/import\("\/kb\/ai\/interface\.mjs[^"]*"\)/, `import(${JSON.stringify(ifaceUrl)})`);
(0, eval)(stewardSrc);

try { loadGlobal("maik-local.js"); } catch (e) { console.log("WARN maik-local.js load failed:", String(e && e.message || e).slice(0, 200)); }

function summariseBody(body) {
  const pkg = (body && body.package) || {};
  const grounding = Array.isArray(pkg.grounding) ? pkg.grounding : [];
  return {
    question: pkg.question || "",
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
    protocolTitle: (pkg.protocol && pkg.protocol.title) || "",
    protocolId: (pkg.protocol && pkg.protocol.id) || "",
    protocolLineCount: pkg.protocol && Array.isArray(pkg.protocol.lines) ? pkg.protocol.lines.length : 0,
    protocolLines: pkg.protocol && Array.isArray(pkg.protocol.lines) ? pkg.protocol.lines.slice(0, 6) : [],
    refsDrug: (pkg.refs && pkg.refs.drug) || [],
    refsStewardship: pkg.refs && Array.isArray(pkg.refs.stewardship) ? pkg.refs.stewardship.length : 0,
    retrievedCount: Array.isArray(pkg.retrieved) ? pkg.retrieved.length : 0,
    retrievedSections: Array.isArray(pkg.retrieved) ? pkg.retrieved.map((c) => c.diseaseId + "#" + c.section) : [],
    topicMatch: pkg.topicMatch || null
  };
}

const ready = await window.StewardRAG.ready();
console.log("StewardRAG ready:", ready);
if (window.SMD_MAIK_LOCAL && SMD_MAIK_LOCAL.loadProtocols) {
  try { await SMD_MAIK_LOCAL.loadProtocols(); console.log("protocols warmed"); } catch (e) { console.log("WARN protocol warm failed:", String(e).slice(0, 160)); }
}
console.log("cite2On:", !!(window.SMD_MAIK_PROOF_FLAGS && SMD_MAIK_PROOF_FLAGS.cite2On && SMD_MAIK_PROOF_FLAGS.cite2On()));

mkdirSync(OUT, { recursive: true });
const summary = [];
let n = 0;
for (const [slug, question] of QUESTIONS) {
  n++;
  const pkg = await window.StewardRAG.buildPackage(
    { infectious: [], nonInfectious: [], gate: null, dominantSystem: null },
    { question, hospitalId: "GIMSR", caseData: {} }
  );
  if (!pkg) { console.log(`FAIL ${slug}: buildPackage returned null`); summary.push({ slug, question, error: "null-package" }); continue; }
  // home.js parity: protocol attach for treatment questions.
  try {
    if (!pkg.protocol && window.SMD_MAIK_LOCAL && SMD_MAIK_LOCAL.protocolForQuestion) {
      const pr = SMD_MAIK_LOCAL.protocolForQuestion(Object.assign({}, pkg, { question }));
      if (pr) pkg.protocol = pr;
    }
  } catch {}
  const explainBody = { package: pkg, depth: "concise", tier: 1, cite2: 1 };
  const file = `${String(n).padStart(2, "0")}-${slug}.json`;
  writeFileSync(join(OUT, file), JSON.stringify(explainBody, null, 1));
  const s = summariseBody(explainBody);
  summary.push(Object.assign({ slug, file }, s));
  console.log(`OK ${file} | matched=${s.matched.map((m) => m.diseaseId).join(",") || "NONE"} | treatment=${s.hasTreatment} protocol=${s.hasProtocol}(${s.protocolTitle}) | sections=${s.matched.flatMap((m) => m.sections).join(",")}`);
}
writeFileSync(join(OUT, "summary.json"), JSON.stringify(summary, null, 1));
console.log(`\nCaptured ${summary.filter((s) => !s.error).length}/${QUESTIONS.length} packages in ${OUT}`);
