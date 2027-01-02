/* functions/api/ai/_endoscopy-report.js - Endoscopy Clinical Reporting: MaiK wording of a draft report.
 * Pure, no Cloudflare dependencies, Node-testable. Imported by functions/api/ai/[[path]].js (kind "endoscopy-report").
 *
 * What MaiK is asked to do, and what it can never do:
 *   The phone sends minimised English: dictation events with random IDs, the findings the phone already parsed (with
 *   random IDs), procedure fields and site states. No names, hospital numbers, dates of birth, audio, video, images or
 *   photo IDs. MaiK is asked to WORD site sections and a draft impression, citing the finding and event IDs it used.
 *
 *   This file then throws away anything that:
 *     - names a site that is not in the fixed list, or cites an ID the phone did not send;
 *     - contains a number that is not in the cited evidence;
 *     - names a finding that was not recorded, states an absent finding as present or the reverse;
 *     - mentions photographs or figures (the phone links photographs, never MaiK);
 *     - claims a sign-off, or is longer than the limits below.
 *   The phone checks the reply again against the case as it is when the reply arrives (endoreport-model.js
 *   validateMaik) and shows what survives as suggestions the clinician accepts or ignores. Nothing is applied by itself.
 */

/* Tester accounts that may use MaiK wording while ENDOREPORT_AI is not "1" (owner 2026-12-16: "Complete all make it
 * shipping and use ready so I will test now"). Only a VERIFIED Firebase email counts (the caller checks the token).
 * ENDOREPORT_TESTERS (comma-separated) can add accounts; it cannot remove these. Everyone else gets 403 until ENDOREPORT_AI=1. */
export const ENDO_TESTERS = ["drmanojkurmana@gmail.com", "mkkmanojkumar0@gmail.com"];
export function endoTester(email, env) {
  const e = String(email || "").trim().toLowerCase();
  if (!e) return false;
  const extra = (env && env.ENDOREPORT_TESTERS) ? String(env.ENDOREPORT_TESTERS).split(",") : [];
  return ENDO_TESTERS.concat(extra).map((x) => String(x).trim().toLowerCase()).filter(Boolean).indexOf(e) >= 0;
}

export const SITES = ["oes_upper", "oes_mid", "oes_lower", "oesophagus", "gej", "cardia", "fundus", "body", "incisura", "antrum", "pylorus", "bulb", "d2", "duodenum", "stomach",
  "ti", "icv", "ao", "caecum", "ascending", "hepatic", "transverse", "splenic", "descending", "sigmoid", "rectosigmoid", "rectum", "anal", "colon"];
const OBS_WORDS = {
  ulcer: ["ulcer", "ulcers", "ulceration"], erosion: ["erosion", "erosions"], oesophagitis: ["oesophagitis", "esophagitis"], barretts: ["barrett"],
  varices: ["varices", "varix"], hiatus_hernia: ["hiatus hernia", "hiatal hernia"], gastritis: ["gastritis", "gastropathy"], erythema: ["erythema"],
  polyp: ["polyp", "polyps"], mass: ["mass", "growth", "tumour", "tumor"], nodule: ["nodule", "nodules"], stricture: ["stricture", "stenosis"],
  diverticulum: ["diverticul"], angiodysplasia: ["angiodysplasia", "angioectasia"], blood: ["blood", "clot"], bleeding: ["bleeding", "oozing", "spurting"],
  haemorrhoids: ["haemorrhoid", "hemorrhoid"], colitis: ["colitis", "proctitis"], lipoma: ["lipoma"], foreign_body: ["foreign body"], candida: ["candid"],
  deformity: ["deformity", "scar"], residue: ["residue"]
};
const MAX_EVENTS = 200, MAX_FINDINGS = 60, MAX_TEXT = 600, MAX_SECTIONS = 40, MAX_IMPRESSION = 10;
const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50 };

function str(x, n) { return String(x == null ? "" : x).replace(/[\u0000-\u001f]/g, " ").slice(0, n || MAX_TEXT); }
function cleanText(s) { return str(s, 2000).replace(/<[^>]*>/g, "").replace(/[—–]/g, ", ").replace(/\s+/g, " ").trim(); }
export function numbersIn(text) {
  const t = String(text || "").toLowerCase();
  const out = [];
  (t.match(/\d+(?:\.\d+)?/g) || []).forEach(n => out.push(parseFloat(n)));
  Object.keys(NUM_WORDS).forEach(w => { const re = new RegExp("\\b" + w + "\\b", "g"); const m = t.match(re); if (m) m.forEach(() => out.push(NUM_WORDS[w])); });
  return out;
}

/* Validate and shrink what the phone sent before it goes into a prompt. Returns { ok, payload } or { ok:false, error }. */
export function checkPayload(p) {
  if (!p || typeof p !== "object") return { ok: false, error: "no payload" };
  const procedure = p.procedure === "colon" ? "colon" : (p.procedure === "ogd" ? "ogd" : null);
  if (!procedure) return { ok: false, error: "bad procedure" };
  const events = (Array.isArray(p.events) ? p.events : []).slice(0, MAX_EVENTS).map(e => ({ id: str(e && e.id, 20), text: cleanText(e && e.text).slice(0, MAX_TEXT) }))
    .filter(e => /^e[0-9a-f]{6,16}$/.test(e.id) && e.text);
  const findings = (Array.isArray(p.findings) ? p.findings : []).slice(0, MAX_FINDINGS).map(f => ({
    id: str(f && f.id, 20), site: SITES.includes(f && f.site) ? f.site : null, observation: OBS_WORDS[f && f.observation] ? f.observation : null,
    polarity: f && f.polarity === "absent" ? "absent" : "present", certainty: f && f.certainty === "possible" ? "possible" : "definite",
    count: f && (typeof f.count === "number" || typeof f.count === "string") ? f.count : null,
    size: f && f.size && typeof f.size.value === "number" ? { value: f.size.value, unit: f.size.unit === "cm" ? "cm" : "mm", dims: Array.isArray(f.size.dims) ? f.size.dims.slice(0, 2).filter(n => typeof n === "number") : null } : null,
    classification: f && f.classification && f.classification.system ? { system: str(f.classification.system, 20), grade: str(f.classification.grade, 10) } : null,
    intervention: f && f.intervention ? { type: str(f.intervention.type, 30), status: str(f.intervention.status, 12) } : null,
    descriptors: Array.isArray(f && f.descriptors) ? f.descriptors.slice(0, 8).map(d => str(d, 40)) : [],
    confirmed: !!(f && f.confirmed),
    evidence: Array.isArray(f && f.evidence) ? f.evidence.slice(0, 10).map(x => str(x, 20)) : []
  })).filter(f => /^f[0-9a-f]{6,16}$/.test(f.id) && f.observation);
  const fields = {};
  if (p.fields && typeof p.fields === "object") Object.keys(p.fields).slice(0, 20).forEach(k => { if (/^[a-z_]{2,30}$/.test(k)) fields[k] = cleanText(p.fields[k]).slice(0, 300); });
  const sites = {};
  if (p.sites && typeof p.sites === "object") Object.keys(p.sites).forEach(k => { if (SITES.includes(k)) sites[k] = str(p.sites[k], 14); });
  if (!events.length && !findings.length) return { ok: false, error: "nothing to draft" };
  const revision = Number(p.revision);
  if (!Number.isFinite(revision)) return { ok: false, error: "no revision" };
  return { ok: true, payload: { procedure, revision, events, findings, fields, sites } };
}

/* A last screen for identifiers, in case a phone build missed one. The request is refused, not edited. */
export function looksIdentifying(payload) {
  const all = [].concat(payload.events.map(e => e.text), Object.values(payload.fields)).join(" \n ").toLowerCase();
  if (/\b\d{6,}\b/.test(all)) return "long number";
  if (/\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/.test(all)) return "date";
  if (/\b(uhid|mrn|aadhaar|aadhar|abha|ip number|op number|registration number)\b/.test(all)) return "record number";
  if (/\b(patient|his|her|their)\s+name\b|\bname is\b/.test(all)) return "name";
  if (/\b(mr|mrs|ms|shri|smt)\.?\s+[a-z]{2,}/.test(all)) return "name";
  if (/\b(phone|mobile)\s*(number|no)?\b/.test(all)) return "contact";
  return "";
}

export function endoReportPrompt(payload) {
  const proc = payload.procedure === "colon" ? "colonoscopy" : "upper GI endoscopy (OGD)";
  return [
    "You help an endoscopist word the draft of a " + proc + " report in British English. You are given the endoscopist's dictated events (each with an ID) and the findings already parsed from them (each with an ID).",
    "Rules. Break none of them.",
    "1. Use only what the findings and events say. Do not add findings, sizes, counts, grades, sites, interventions, specimens, drugs, follow-up intervals or diagnoses that are not stated.",
    "2. Every number you write must appear in the findings or events you cite. If you are unsure, leave it out.",
    "3. Keep negatives negative and uncertain findings uncertain (use 'possible' or 'suspected' exactly where the finding is marked possible).",
    "4. Never mention photographs, images or figures. Never say the report is signed, final, verified or approved.",
    "5. Cite, for every section and impression line, the finding IDs and event IDs you used.",
    "6. Site keys you may use: " + SITES.join(", ") + ".",
    "7. Recommendations: only restate what the events say about follow-up or management, with no numbers. If none, return an empty string.",
    "Return ONLY JSON: {\"revision\": <the revision number given>, \"sections\": [{\"site\": <site key>, \"text\": <one or two sentences>, \"findings\": [<finding IDs>], \"evidence\": [<event IDs>]}], \"impression\": [{\"text\": <short line>, \"findings\": [<finding IDs>], \"evidence\": [<event IDs>]}], \"recommendations\": <string>}",
    "INPUT:",
    JSON.stringify(payload)
  ].join("\n");
}

function obsMentioned(textLower) {
  const out = [];
  Object.keys(OBS_WORDS).forEach(k => { if (OBS_WORDS[k].some(w => textLower.includes(w))) out.push(k); });
  return out;
}
function negates(textLower, words) {
  return words.some(w => new RegExp("\\b(no|not|without|absence of|negative for|free of)\\b[^.]{0,30}" + w).test(textLower));
}

/* Check MaiK's reply. Returns { revision, sections, impression, recommendations, dropped: [reasons] }. */
export function sanitizeEndoReport(parsed, payload) {
  const out = { revision: payload.revision, sections: [], impression: [], recommendations: "", dropped: [] };
  if (!parsed || typeof parsed !== "object") { out.dropped.push("unreadable reply"); return out; }
  if (Number(parsed.revision) !== Number(payload.revision)) { out.dropped.push("revision mismatch"); return out; }
  const fById = new Map(payload.findings.map(f => [f.id, f]));
  const eById = new Map(payload.events.map(e => [e.id, e]));
  const recorded = new Set(payload.findings.map(f => f.observation));
  function check(item, where) {
    const text = cleanText(item && item.text);
    if (!text) return null;
    if (text.length > MAX_TEXT) { out.dropped.push(where + ": too long"); return null; }
    const fids = Array.isArray(item.findings) ? item.findings.map(x => str(x, 20)) : [];
    const eids = Array.isArray(item.evidence) ? item.evidence.map(x => str(x, 20)) : [];
    if (fids.some(id => !fById.has(id)) || eids.some(id => !eById.has(id))) { out.dropped.push(where + ": unknown ID"); return null; }
    const lower = text.toLowerCase();
    if (/\b(fig\.?|figure|photo|photograph|image|picture)s?\b/.test(lower)) { out.dropped.push(where + ": mentions photographs"); return null; }
    if (/\b(signed|verified|approved|finalised|finalized)\b/.test(lower)) { out.dropped.push(where + ": claims sign-off"); return null; }
    const allowed = new Set();
    fids.forEach(id => { const f = fById.get(id); if (f.size) { allowed.add(f.size.value); (f.size.dims || []).forEach(d => allowed.add(d)); } if (typeof f.count === "number") allowed.add(f.count); });
    eids.forEach(id => numbersIn(eById.get(id).text).forEach(n => allowed.add(n)));
    const bad = numbersIn(text).find(n => !allowed.has(n) && n !== 1);
    if (bad != null) { out.dropped.push(where + ": number " + bad + " not in evidence"); return null; }
    const named = obsMentioned(lower);
    if (named.some(k => !recorded.has(k))) { out.dropped.push(where + ": names an unrecorded finding"); return null; }
    for (const id of fids) {
      const f = fById.get(id); const words = OBS_WORDS[f.observation];
      if (!words.some(w => lower.includes(w))) continue;
      const neg = negates(lower, words);
      if (f.polarity === "absent" && !neg) { out.dropped.push(where + ": states an absent finding as present"); return null; }
      if (f.polarity === "present" && neg) { out.dropped.push(where + ": negates a recorded finding"); return null; }
    }
    return { text, findings: fids, evidence: eids };
  }
  (Array.isArray(parsed.sections) ? parsed.sections : []).slice(0, MAX_SECTIONS).forEach((s, i) => {
    if (!s || !SITES.includes(s.site)) { out.dropped.push("section " + (i + 1) + ": unknown site"); return; }
    const r = check(s, "section " + s.site);
    if (!r) return;
    if (r.findings.some(id => { const f = fById.get(id); return f.site && f.site !== s.site; })) { out.dropped.push("section " + s.site + ": cites a finding from another site"); return; }
    out.sections.push({ site: s.site, ...r });
  });
  (Array.isArray(parsed.impression) ? parsed.impression : []).slice(0, MAX_IMPRESSION).forEach((im, i) => { const r = check(im, "impression " + (i + 1)); if (r) out.impression.push(r); });
  const rec = cleanText(parsed.recommendations);
  if (rec) {
    if (numbersIn(rec).length) out.dropped.push("recommendations: contain numbers");
    else if (/\b(signed|verified|approved)\b/i.test(rec)) out.dropped.push("recommendations: claims sign-off");
    else if (rec.length <= MAX_TEXT) out.recommendations = rec;
  }
  return out;
}
