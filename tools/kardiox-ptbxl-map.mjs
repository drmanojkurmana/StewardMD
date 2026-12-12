/* tools/kardiox-ptbxl-map.mjs — Map KardiQ X Learn lessons to PTB-XL SCP statements.
 *
 * Pure module (usable from CLI build scripts and node:test unit tests).
 * Uses PTB-XL scp_statements.csv concepts; never forces a match where PTB-XL lacks a clean SCP
 * representation (rare rhythms, channelopathies, electrolyte waveforms, pacing malfunctions, artifacts).
 */
import fs from "node:fs";
import path from "node:path";

export const PTBXL_CREDIT = "PTB-XL, Wagner et al., PhysioNet, CC BY 4.0";
export const PTBXL_LICENCE = "CC BY 4.0";

// Parse a Python-dict-like string from ptbxl_database.csv, e.g. "{'NORM': 100.0, 'SR': 0.0}".
export function parseScpDict(str) {
  const out = {};
  if (!str) return out;
  const re = /'([^']+)'\s*:\s*(-?[\d.]+)/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    out[m[1]] = Number(m[2]);
  }
  return out;
}

export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ",") { row.push(field); field = ""; }
      else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
      else if (ch !== "\r") field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  if (!rows.length) return [];
  const header = rows[0];
  return rows.slice(1).filter((r) => r.length >= header.length - 1 && r.some(Boolean)).map((r) => {
    const obj = {};
    for (let j = 0; j < header.length; j++) obj[header[j]] = r[j] ?? "";
    return obj;
  });
}

export function loadScpStatements(ptbxlDir) {
  const raw = fs.readFileSync(path.join(ptbxlDir, "scp_statements.csv"), "utf8");
  const rows = parseCsvRows(raw);
  const map = {};
  for (const r of rows) {
    const code = r[""] || r.code;
    if (!code) continue;
    map[code] = {
      code,
      description: r.description || "",
      diagnostic: r.diagnostic === "1.0",
      form: r.form === "1.0",
      rhythm: r.rhythm === "1.0",
      diagnosticClass: r.diagnostic_class || "",
      diagnosticSubclass: r.diagnostic_subclass || "",
    };
  }
  return map;
}

export function loadPtbxlDatabase(ptbxlDir) {
  const raw = fs.readFileSync(path.join(ptbxlDir, "ptbxl_database.csv"), "utf8");
  const rows = parseCsvRows(raw);
  return rows.map((r) => ({
    ecg_id: Number(r.ecg_id),
    patient_id: r.patient_id,
    age: r.age ? Number(r.age) : null,
    sex: r.sex,
    report: r.report || "",
    scp: parseScpDict(r.scp_codes),
    heart_axis: r.heart_axis || "",
    infarction_stadium1: r.infarction_stadium1 || "",
    infarction_stadium2: r.infarction_stadium2 || "",
    validated_by_human: r.validated_by_human === "True",
    baseline_drift: (r.baseline_drift || "").trim(),
    static_noise: (r.static_noise || "").trim(),
    burst_noise: (r.burst_noise || "").trim(),
    electrodes_problems: (r.electrodes_problems || "").trim(),
    pacemaker: (r.pacemaker || "").trim(),
    filename_lr: r.filename_lr || "",
  })).filter((r) => r.ecg_id && r.filename_lr);
}

// Clean lesson text for rule matching: title + criteria + tags + opening overview (excludes differentials/pitfall).
export function lessonSearchText(lesson) {
  const title = String(lesson.title || "")
    .replace(/^\[(?:blog|ecg)\]\s*/i, "")
    .replace(/^(?:ECG\s+Basics:\s*)+/i, "")
    .replace(/^Case\s+\d+\s*[-—:]*\s*/i, "")
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const criteria = Array.isArray(lesson.diagnosticCriteria) ? lesson.diagnosticCriteria.join(" | ") : "";
  const tags = Array.isArray(lesson.ecgFindingTags) ? lesson.ecgFindingTags.join(" | ") : "";
  const ov = String(lesson.overview || "");
  const ovLead = ov.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ");
  return {
    title,
    primary: [title, tags, criteria].filter(Boolean).join(" | "),
    full: [title, tags, criteria, ovLead].filter(Boolean).join(" | "),
  };
}

// Conditions that have NO clean PTB-XL SCP equivalent and must remain "ECG image being redrawn".
const UNMATCHABLE_RULES = [
  { reason: "Brugada syndrome/pattern (not coded in PTB-XL)", re: /\bbrugada\b/i },
  { reason: "Torsades de pointes / polymorphic VT (not in PTB-XL)", re: /\b(torsades?|polymorphic\s+vt|bidirectional\s+vt)\b/i },
  { reason: "Ventricular tachycardia / AIVR / VT vs SVT (no VT records in PTB-XL)", re: /\b(ventricular\s+tachycardia|monomorphic\s+vt|rvot\s+tachycardia|fascicular.*ventricular\s+tachycardia|accelerated\s+idioventricular|\baivr\b|\bvt\s+or\s+not\s+vt\b|\bvt\s+versus\s+svt\b|\bvt\s+vs\s+svt\b|\bpain\s+free\s+and\s+in\s+vt\b|wide[- ]complex\s+tachycardia|regular\s+really\s+wide\s+qrs|anti[- ]tachycardia\s+function\s+of\s+icd)/i },
  { reason: "Ventricular fibrillation / ventricular flutter (not in PTB-XL)", re: /\b(ventricular\s+fibrillation|ventricular\s+flutter|\bvfib\b)\b/i },
  { reason: "ARVC / ARVD / epsilon wave (not coded in PTB-XL)", re: /\b(arrhythmogenic\s+right\s+ventricular|\barvc\b|\barvd\b|epsilon\s+wave)\b/i },
  { reason: "Short QT syndrome (not coded in PTB-XL)", re: /\bshort\s+qt\b/i },
  { reason: "CPVT (not in PTB-XL)", re: /\bcpvt\b|catecholaminergic/i },
  { reason: "Hyperkalaemia / hypokalaemia / electrolyte-specific waveform (no specific K/Ca/Mg SCP code in PTB-XL)", re: /\b(hyperkal[ae]mia|hypokal[ae]mia|hypercalc[ae]mia|hypocalc[ae]mia|hypomagnes[ae]mia|prominent\s+u[- ]waves?|u\s+wave|k\+\s*=|renal\s+failure\s+with\s+hyperkalemia)/i },
  { reason: "Hypothermia / Osborn J-wave (not coded in PTB-XL)", re: /\b(hypothermia|osborn\s+wave|j\s+wave)\b/i },
  { reason: "Drug toxicity (TCA / sodium-channel / BB / CCB / digoxin toxicity)", re: /\b(tca\s+overdose|tricyclic\s+overdose|sodium[- ]channel\s+block|beta[- ]blocker\s+and\s+calcium|quetiapine\s+toxicity|carbamazepine\s+cardiotoxicity|digoxin\s+toxicity|digitalis\s+toxic)/i },
  { reason: "Endocrine / CNS / myocarditis / congenital pattern (not coded in PTB-XL)", re: /\b(raised\s+intracranial\s+pressure|hypothyroidism|hyperthyroidism|myocarditis|transposition\s+of\s+the\s+great\s+arteries)\b/i },
  { reason: "Dextrocardia / limb lead reversal / misplacement (technical)", re: /\b(dextrocardia|limb[- ]lead\s+(?:reversal|misplacement)|lead\s+reversal|electrode\s+lead\s+reversal|misplacement\s+of\s+v1)\b/i },
  { reason: "ECG artifact (tremor, AC mains, motion, pseudo-flutter)", re: /\b(tremor\s*\/\s*muscle|baseline\s+tremor\s+artifact|ac\s+mains\s+interference|motion\s*\/?\s*baseline|motion\s+artefact|pseudo[- ]flutter|artefact)\b/i },
  { reason: "Pacemaker malfunction / failure / oversensing / PMT / CRT / atrial pacing (only normal PACE in PTB-XL)", re: /\b(failure\s+to\s+capture|pacemaker\s+(?:malfunction|oversensing|panic)|oversensing|pacemaker[- ]mediated\s+tachycardia|\bpmt\b|biventricular\s+crt|crt\s+pacing|post[- ]op\s+pacing|atrial\s+pacing|dual[- ]chamber\s+pacemaker\s+with\s+av\s+sequential)\b/i },
  { reason: "Multifocal atrial tachycardia / wandering pacemaker (not coded in PTB-XL)", re: /\b(multifocal\s*(?:multiform\s*)?atrial\s+tachycardia|wandering\s+(?:atrial\s+)?pacemaker)\b/i },
  { reason: "Sinus pause / arrest / SA exit block / sick sinus syndrome (not coded in PTB-XL)", re: /\b(sinus\s+pause|sinus\s+arrest|sa\s+exit\s+block|sinoatrial\s+exit|2\s*:\s*1\s+sa\s+block|sick\s+sinus|sinus\s+node\s+dysfunction)\b/i },
  { reason: "Junctional rhythm / escape / tachycardia / PJC (not coded in PTB-XL)", re: /\b(junctional\s+(?:escape|tachycardia|rhythm|bradycardia)|accelerated\s+junctional|premature\s+junctional|\bpjc\b)\b/i },
  { reason: "Ventricular escape / idioventricular rhythm (not coded in PTB-XL)", re: /\b(ventricular\s+escape\s+rhythm|idioventricular\s+rhythm)\b/i },
  { reason: "Pre-excited AF / antidromic AVRT (not coded in PTB-XL)", re: /\b(antidromic\s+avrt|atrial\s+fibrillation\/flutter\s+in\s+pre[- ]excitation|af\s+with\s+wolff[- ]parkinson|pre[- ]excited\s+af)\b/i },
  { reason: "Ashman / fusion / Dressler beat (not coded in PTB-XL)", re: /\b(ashman\s+phenomenon|fusion\s+beats?|dressler\s+beat)\b/i },
  { reason: "Acute pericarditis / pericardial effusion / electrical alternans (not coded in PTB-XL)", re: /\b(pericarditis|pericardial\s+effusion|electrical\s+alternans)\b/i },
  { reason: "Pulmonary embolism / S1Q3T3 / RV strain (not coded in PTB-XL)", re: /\b(pulmonary\s+embolism|s1q3t3|right\s+ventricular\s+strain)\b/i },
  { reason: "Right-ventricular infarction (requires right-sided V4R not in PTB-XL)", re: /\bright[- ]?ventricular\s+infarction\b|\bwith\s+right\s+ventricular\s+m\.?i\b/i },
  { reason: "Cardiomyopathy (HCM / apical HCM / Takotsubo / DCM / RCM / Duchenne)", re: /\b(takotsubo|hypertrophic\s+cardiomyopathy|apical\s+hypertrophic|dilated\s+cardiomyopathy|restrictive\s+cardiomyopathy|duchenne)\b/i },
  { reason: "Special ischaemia sign without PTB-XL SCP code (Wellens / de Winter / Aslanger / Sgarbossa / hyperacute T)", re: /\b(wellens|de\s+winter|aslanger|sgarbossa|hyperacute\s+t[- ]waves?|katz[- ]wachtel)\b/i },
  { reason: "Benign early repolarization (not specifically coded in PTB-XL)", re: /\b(early\s+repolari[sz]ation|early\s+repol\b)\b/i },
  { reason: "Mobitz II second-degree AV block (PTB-XL 2AVB only has Wenckebach and 2:1/3:1)", re: /\bmobitz\s*(?:ii|type\s*2|type\s*ii)\b/i },
  { reason: "Paediatric / toddler / juvenile ECG variant (PTB-XL is adult cohort)", re: /\b(3\s*yo\s+boy|toddler|juvenile\s+t[- ]wave|paediatric|pediatric|benign\s+ecg.*t[- ]wave\s+inversions\s+in\s+v)\b/i },
  { reason: "Response to adenosine / dynamic manoeuvre / megacode vignette", re: /\b(response\s+to\s+adenosine|megacode|who'?s\s+afraid|winter\s+is\s+coming|cape\s+cod|flummoxing|bundgaard|sudden\s+syncope|paradoxical\s+alternative|electrocardiographic\s+exigency|subtle\s+sign\s+of\s+something|another\s+widow\s+maker|troubling\s+tachycardia|puzzling\s+paroxysmal|seizures,\s*somnolence|risky\s+rhythyms|conservative\s+management)\b/i },
];

const MI_WORD = "(?:m\\.?i\\.?(?!\\w)|myocardial\\s+infarction|stemi|infarct(?:ion)?)";

// Ordered from most specific (multi-finding) to general single-finding rules.
const MATCH_RULES = [
  // Multi-finding & specific conduction combos
  {
    key: "trifascicular",
    label: "Trifascicular block (CRBBB + LAFB + 1AVB)",
    re: /\btrifascicular\b/i,
    required: ["CRBBB", "LAFB", "1AVB"],
    exclude: ["PACE", "CLBBB"],
  },
  {
    key: "crbbb-lpfb",
    label: "Bifascicular block (CRBBB + LPFB)",
    re: new RegExp(`(?=.*\\b(?:rbbb|right\\s+bundle)\\b)(?=.*\\b(?:lpfb|left\\s+posterior\\s+fascicular)\\b)`, "i"),
    required: ["CRBBB", "LPFB"],
    exclude: ["PACE", "CLBBB"],
  },
  {
    key: "bifascicular",
    label: "Bifascicular block (CRBBB + LAFB)",
    re: /\bbifascicular\b|(?=.*\b(?:rbbb|right\s+bundle)\b)(?=.*\b(?:lafb|left\s+anterior\s+fascicular)\b)/i,
    required: ["CRBBB", "LAFB"],
    exclude: ["PACE", "CLBBB"],
  },
  {
    key: "aflt-2avb",
    label: "Atrial flutter with 2:1 AV conduction",
    re: /(?=.*\b(?:atrial\s+flutter|flutter)\b)(?=.*\b(?:2\s*:\s*1|av\s*block|rbbb)\b)/i,
    required: ["AFLT"],
    anyOf: ["2AVB", "CRBBB"],
    exclude: ["AFIB", "PACE"],
  },
  {
    key: "biatrial",
    label: "Biatrial enlargement",
    re: /\bbiatrial\b|(?=.*\bleft\s+atrial\b)(?=.*\bright\s+atrial\b)/i,
    required: ["LAO/LAE", "RAO/RAE"],
    exclude: ["PACE"],
  },
  {
    key: "biventricular",
    label: "Biventricular hypertrophy",
    re: /\bbiventricular\s+hypertrophy\b/i,
    required: ["LVH", "RVH"],
    exclude: ["PACE"],
  },
  {
    key: "lvh-strain",
    label: "LVH with strain pattern",
    re: /(?=.*\b(?:lvh|left\s+ventricular\s+hypertrophy)\b)(?=.*\bstrain\b)/i,
    required: ["LVH"],
    anyOf: ["STD_", "INVT", "ISC_"],
    exclude: ["CLBBB", "CRBBB", "PACE"],
  },
  {
    key: "ami-imi",
    label: "Anterior MI with inferior MI",
    re: new RegExp(`(?=.*\\banterior\\s+(?:wall\\s+)?${MI_WORD})(?=.*\\b(?:previous|prior|old)\\s+inferior\\b)`, "i"),
    required: ["AMI", "IMI"],
    exclude: ["PACE"],
  },
  {
    key: "imi-rbbb",
    label: "Inferior MI with RBBB",
    re: new RegExp(`(?=.*\\binferior\\b.*${MI_WORD})(?=.*\\b(?:rbbb|right\\s+bundle)\\b)`, "i"),
    required: ["IMI", "CRBBB"],
    exclude: ["PACE"],
  },
  {
    key: "lbbb-lvh",
    label: "LBBB with LVH",
    re: /(?=.*\b(?:lbbb|left\s+bundle)\b)(?=.*\b(?:lvh|left\s+ventricular\s+hypertrophy)\b)/i,
    required: ["CLBBB", "LVH"],
    exclude: ["PACE"],
  },

  // Infarction territory combos (specific multi-territory before single-territory)
  {
    key: "iplmi",
    label: "Inferoposterolateral MI",
    re: /\binfero[- ]?postero[- ]?lateral\b/i,
    required: ["IPLMI"],
    exclude: ["PACE"],
  },
  {
    key: "ipmi",
    label: "Inferoposterior MI",
    re: /\binfero[- ]?posterior\b/i,
    required: ["IPMI"],
    exclude: ["PACE"],
  },
  {
    key: "ilmi-acute",
    label: "Acute inferolateral STEMI / injury",
    re: /(?=.*\b(?:acute|stemi|st[- ]elevation|evolving)\b)(?=.*\binfero[- ]?lateral\b)/i,
    anyOf: ["INJIL", "ILMI"],
    exclude: ["PACE"],
    requireAcute: ["INJIL"],
  },
  {
    key: "ilmi",
    label: "Inferolateral MI",
    re: /\binfero[- ]?lateral\b/i,
    required: ["ILMI"],
    exclude: ["PACE"],
  },
  {
    key: "almi-acute",
    label: "Acute anterolateral STEMI / injury",
    re: /(?=.*\b(?:acute|stemi|st[- ]elevation|evolving)\b)(?=.*\bantero[- ]?lateral\b)/i,
    anyOf: ["INJAL", "ALMI"],
    exclude: ["PACE"],
    requireAcute: ["INJAL"],
  },
  {
    key: "almi",
    label: "Anterolateral MI",
    re: /\bantero[- ]?lateral\b/i,
    required: ["ALMI"],
    exclude: ["PACE"],
  },
  {
    key: "asmi-acute",
    label: "Acute anteroseptal STEMI / injury",
    re: /(?=.*\b(?:acute|stemi|st[- ]elevation|evolving)\b)(?=.*\bantero[- ]?septal\b)/i,
    anyOf: ["INJAS", "ASMI"],
    exclude: ["PACE"],
    requireAcute: ["INJAS"],
  },
  {
    key: "asmi",
    label: "Anteroseptal MI",
    re: /\bantero[- ]?septal\b/i,
    required: ["ASMI"],
    exclude: ["PACE"],
  },
  {
    key: "lv-aneurysm",
    label: "LV aneurysm (persistent ST elevation)",
    re: /\b(?:lv|left\s+ventricular)\s+aneurysm\b/i,
    required: ["ANEUR"],
    exclude: ["PACE"],
  },
  {
    key: "pmi",
    label: "Posterior MI",
    re: new RegExp(`\\bposterior\\s+(?:wall\\s+)?${MI_WORD}`, "i"),
    required: ["PMI"],
    exclude: ["PACE"],
  },
  {
    key: "imi-acute",
    label: "Acute inferior STEMI / injury",
    re: new RegExp(`(?=.*\\b(?:acute|stemi|st[- ]elevation|evolving|rca|subacute)\\b)(?=.*\\binferior\\s+(?:wall\\s+)?${MI_WORD})(?!.*\\b(?:previous|prior|old)\\s+inferior\\b)`, "i"),
    anyOf: ["INJIN", "IMI"],
    exclude: ["PACE"],
    requireAcute: ["INJIN"],
  },
  {
    key: "imi",
    label: "Inferior MI",
    re: new RegExp(`\\binferior\\s+(?:wall\\s+)?${MI_WORD}`, "i"),
    required: ["IMI"],
    exclude: ["PACE"],
  },
  {
    key: "ami-acute",
    label: "Acute anterior STEMI / injury",
    re: new RegExp(`(?=.*\\b(?:acute|stemi|st[- ]elevation|evolving|lad|tombstones)\\b)(?=.*\\banterior\\b)`, "i"),
    anyOf: ["INJAS", "AMI", "ASMI"],
    exclude: ["PACE"],
    requireAcute: ["INJAS"],
  },
  {
    key: "ami",
    label: "Anterior MI",
    re: new RegExp(`\\banterior\\s+(?:wall\\s+)?${MI_WORD}`, "i"),
    anyOf: ["AMI", "ASMI"],
    exclude: ["PACE"],
  },
  {
    key: "lmi-acute",
    label: "Acute lateral / high-lateral STEMI",
    re: /(?=.*\b(?:acute|stemi|st[- ]elevation|high\s+lateral)\b)(?=.*\blateral\b)/i,
    anyOf: ["INJLA", "INJAL", "LMI", "ALMI"],
    exclude: ["PACE"],
    requireAcute: ["INJLA", "INJAL"],
  },
  {
    key: "lmi",
    label: "Lateral MI",
    re: new RegExp(`\\blateral\\s+(?:wall\\s+)?${MI_WORD}`, "i"),
    anyOf: ["LMI", "ALMI"],
    exclude: ["PACE"],
  },
  {
    key: "old-mi-qwave",
    label: "Prior / old MI with pathologic Q waves",
    re: /\b(?:old\s+mi|pathologic(?:al)?\s+q[- ]?waves?|prior\s+(?:inferior|anterior|lateral)?\s*mi|q\s+wave)\b/i,
    required: ["QWAVE"],
    anyOf: ["IMI", "ASMI", "AMI", "LMI"],
    exclude: ["PACE", "AFIB", "AFLT"],
  },
  {
    key: "lmca-avr",
    label: "Left main / diffuse subendocardial ischaemia",
    re: /\b(?:left\s+main|avr\s+st[- ]elevation|st\s+elevation\s+in\s+avr)\b/i,
    anyOf: ["INJIL", "INJAS", "ISC_"],
    required: ["STD_"],
    exclude: ["PACE"],
  },

  // AV blocks
  {
    key: "3avb",
    label: "Complete (third-degree) AV block",
    re: /\b(?:complete\s+(?:heart|av)\s+block|third[- ]degree\s+av\s+block|3rd[- ]degree|3rd\s+degree|av\s+dissociation)\b/i,
    required: ["3AVB"],
    exclude: ["AFIB", "AFLT", "PACE"],
    reportExclude: /second\s+degree|2\.\s*grades/i,
  },
  {
    key: "2avb-wenckebach",
    label: "Second-degree AV block Mobitz I (Wenckebach)",
    re: /\b(?:mobitz\s*(?:type\s*)?i\b|mobitz\s+type\s*1|wenckebach|grouped\s+beating)\b/i,
    required: ["2AVB"],
    reportMatch: /wenckebach|typ\s*i\b/i,
    exclude: ["PACE"],
  },
  {
    key: "2avb-fixed",
    label: "Second-degree AV block (2:1 / high-grade / fixed ratio)",
    re: /\b(?:2\s*:\s*1\s+av\s+block|fixed\s+ratio|high[- ]grade\s+av|second[- ]degree\s+atrioventricular\s+block|2nd\s+degree\s+av\s+block)\b/i,
    required: ["2AVB"],
    reportMatch: /2:1|3:1|4:1|2\.\s*grades/i,
    exclude: ["PACE"],
  },
  {
    key: "1avb",
    label: "First-degree AV block",
    re: /\b(?:first[- ]degree\s+(?:av|heart)\s+block|1st[- ]degree|prolonged\s+pr|pr\s+interval)\b/i,
    required: ["1AVB"],
    exclude: ["2AVB", "3AVB", "AFIB", "AFLT", "PACE"],
  },

  // Bundle branch & fascicular blocks + WPW
  {
    key: "wpw",
    label: "Wolff-Parkinson-White (WPW) / Delta wave",
    re: /\b(?:wpw|wolff[- ]parkinson[- ]white|pre[- ]excitation|delta\s+wave)\b/i,
    required: ["WPW"],
    exclude: ["AFIB", "AFLT", "PACE"],
  },
  {
    key: "irbbb",
    label: "Incomplete RBBB",
    re: /\bincomplete\s+(?:rbbb|right\s+bundle\s+branch\s+block)\b/i,
    required: ["IRBBB"],
    exclude: ["CRBBB", "CLBBB", "PACE"],
  },
  {
    key: "crbbb",
    label: "Right bundle branch block (RBBB)",
    re: /\b(?:rbbb|right\s+bundle\s+branch\s+block)\b/i,
    required: ["CRBBB"],
    exclude: ["CLBBB", "PACE"],
  },
  {
    key: "ilbbb",
    label: "Incomplete LBBB",
    re: /\bincomplete\s+(?:lbbb|left\s+bundle\s+branch\s+block)\b/i,
    required: ["ILBBB"],
    exclude: ["CLBBB", "CRBBB", "PACE"],
  },
  {
    key: "clbbb",
    label: "Left bundle branch block (LBBB)",
    re: /\b(?:lbbb|left\s+bundle\s+branch\s+block)\b/i,
    required: ["CLBBB"],
    exclude: ["CRBBB", "PACE"],
  },
  {
    key: "lafb",
    label: "Left anterior fascicular block (LAFB)",
    re: /\b(?:lafb|left\s+anterior\s+(?:fascicular|hemi)\s*block)\b/i,
    required: ["LAFB"],
    exclude: ["CRBBB", "CLBBB", "PACE"],
  },
  {
    key: "lpfb",
    label: "Left posterior fascicular block (LPFB)",
    re: /\b(?:lpfb|left\s+posterior\s+(?:fascicular|hemi)\s*block)\b/i,
    required: ["LPFB"],
    exclude: ["CLBBB", "PACE"],
  },
  {
    key: "ivcd",
    label: "Nonspecific intraventricular conduction delay (IVCD)",
    re: /\b(?:ivcd|intraventricular\s+conduction\s+(?:delay|disturbance|block))\b/i,
    required: ["IVCD"],
    exclude: ["CRBBB", "CLBBB", "PACE"],
  },

  // Rhythms (before non-specific ST-T so AFib/PAC/PVC aren't hijacked by secondary ST-T wording)
  {
    key: "afib-rvr",
    label: "Atrial fibrillation with rapid ventricular response",
    re: /(?=.*\b(?:atrial\s+fibrillation|\bafib\b)\b)(?=.*\b(?:rapid\s+ventricular|\brvr\b|fast)\b)/i,
    required: ["AFIB"],
    exclude: ["AFLT", "PACE", "3AVB"],
    reportMatch: /tachykard|rapid|schnell/i,
  },
  {
    key: "afib",
    label: "Atrial fibrillation",
    re: /\b(?:atrial\s+fibrillation|\bafib\b|\baf\b)\b/i,
    required: ["AFIB"],
    exclude: ["AFLT", "PACE", "3AVB"],
  },
  {
    key: "aflt",
    label: "Atrial flutter",
    re: /\batrial\s+flutter\b/i,
    required: ["AFLT"],
    exclude: ["AFIB", "PACE"],
  },
  {
    key: "svt",
    label: "Supraventricular tachycardia (SVT / AVNRT / AVRT)",
    re: /\b(?:avnrt|orthodromic\s+avrt|avrt|supraventricular\s+tachycardia|\bpsvt\b|\bsvt\b|atrial\s+tachycardia)\b/i,
    anyOf: ["PSVT", "SVTAC"],
    exclude: ["AFIB", "AFLT", "PACE"],
  },
  {
    key: "pvc-bigeminy",
    label: "Ventricular bigeminy",
    re: /\bbigeminy\b|\bbigeminal\s+rhythm\b/i,
    required: ["BIGU", "PVC"],
    exclude: ["AFIB", "PACE"],
  },
  {
    key: "pvc-trigeminy",
    label: "Ventricular trigeminy",
    re: /\btrigeminy\b/i,
    required: ["TRIGU", "PVC"],
    exclude: ["AFIB", "PACE"],
  },
  {
    key: "pvc",
    label: "Premature ventricular complex (PVC)",
    re: /\b(?:premature\s+ventricular|ventricular\s+premature|\bpvc\b|\bpvcs\b|ventricular\s+ectop|sinus\s+rhythm\s+with\s+ectopy)\b/i,
    required: ["PVC"],
    exclude: ["AFIB", "AFLT", "PACE"],
  },
  {
    key: "pac",
    label: "Premature atrial complex (PAC)",
    re: /\b(?:premature\s+atrial|atrial\s+premature|atrial\s+couplets|\bpac\b|\bpacs\b|atrial\s+ectop|ectopic\s+atrial\s+rhythm)\b/i,
    required: ["PAC"],
    exclude: ["AFIB", "AFLT", "PACE"],
  },
  {
    key: "sarrh",
    label: "Sinus arrhythmia",
    re: /\bsinus\s+arrhythmia\b/i,
    required: ["SARRH"],
    exclude: ["AFIB", "AFLT", "PACE", "3AVB"],
  },
  {
    key: "sbrad",
    label: "Sinus bradycardia",
    re: /\bsinus\s+bradycardia\b|athlete'?s\s+heart/i,
    required: ["SBRAD"],
    exclude: ["AFIB", "AFLT", "PACE", "3AVB", "2AVB"],
  },
  {
    key: "stach",
    label: "Sinus tachycardia",
    re: /\bsinus\s+tachycardia\b/i,
    required: ["STACH"],
    exclude: ["AFIB", "AFLT", "PACE"],
  },
  {
    key: "nsr",
    label: "Normal sinus rhythm",
    re: /\b(?:normal\s+sinus\s+rhythm|normal\s+12[- ]lead\s+ecg|within\s+(?:the\s+)?normal\s+limits|normal\s+ecg|\bp\s+wave\b|\bqrs\s+interval\b|\br\s+wave\b|\brwpt\b)\b/i,
    required: ["NORM", "SR"],
    exclude: ["ABQRS", "PVC", "PAC", "1AVB", "2AVB", "3AVB", "LVH", "RVH", "IMI", "AMI", "ASMI", "CRBBB", "CLBBB", "LAFB", "AFIB", "AFLT", "PACE"],
  },

  // Hypertrophy / enlargement / voltage / axis
  {
    key: "lvh",
    label: "Left ventricular hypertrophy (LVH)",
    re: /\b(?:lvh|left\s+ventricular\s+hypertrophy)\b/i,
    required: ["LVH"],
    exclude: ["CLBBB", "CRBBB", "PACE"],
  },
  {
    key: "rvh",
    label: "Right ventricular hypertrophy (RVH)",
    re: /\b(?:rvh|right\s+ventricular\s+hypertrophy)\b/i,
    required: ["RVH"],
    exclude: ["CLBBB", "PACE"],
  },
  {
    key: "lae",
    label: "Left atrial enlargement (LAE)",
    re: /\b(?:lae|left\s+atrial\s+(?:enlargement|abnormality|overload)|p\s+mitrale)\b/i,
    required: ["LAO/LAE"],
    exclude: ["AFIB", "AFLT", "PACE"],
  },
  {
    key: "rae",
    label: "Right atrial enlargement (RAE)",
    re: /\b(?:rae|right\s+atrial\s+(?:enlargement|abnormality|overload)|p\s+pulmonale)\b/i,
    required: ["RAO/RAE"],
    exclude: ["AFIB", "AFLT", "PACE"],
  },
  {
    key: "lvolt",
    label: "Low QRS voltage",
    re: /\blow\s+(?:qrs\s+)?voltage\b/i,
    required: ["LVOLT"],
    exclude: ["PACE"],
  },
  {
    key: "lad",
    label: "Left axis deviation (LAD)",
    re: /\bleft\s+axis\s+deviation\b/i,
    anyOf: ["LAFB"],
    axis: ["LAD", "ALAD"],
    exclude: ["PACE"],
  },
  {
    key: "rad",
    label: "Right axis deviation (RAD)",
    re: /\bright\s+axis\s+deviation\b/i,
    anyOf: ["LPFB", "RVH"],
    axis: ["RAD", "ARAD"],
    exclude: ["PACE"],
  },
  {
    key: "axis",
    label: "ECG axis interpretation",
    re: /\becg\s+axis\s+interpretation\b/i,
    required: ["NORM", "SR"],
    exclude: ["PACE"],
  },

  // Drug / QT / Pacing
  {
    key: "lngqt",
    label: "Long QT interval / prolongation",
    re: /\b(?:long\s+qt|qt\s+prolongation|prolonged\s+qt|qt\s+interval)\b/i,
    required: ["LNGQT"],
    exclude: ["PACE"],
  },
  {
    key: "dig",
    label: "Digoxin effect",
    re: /\bdigoxin\s+effect\b/i,
    required: ["DIG"],
    exclude: ["PACE"],
  },
  {
    key: "pace",
    label: "Normal functioning artificial pacemaker",
    re: /\b(?:single[- ]chamber\s+paced|dual[- ]chamber\s+paced|pacemaker\s+rhythms?\s*[-—]\s*normal|paced\s+rhythm|ventricular\s+paced)\b/i,
    required: ["PACE"],
  },

  // General NSTEMI / Ischaemia / Non-specific ST-T (after specific rhythm/block rules)
  {
    key: "nstemi-ischaemia",
    label: "NSTEMI / myocardial ischaemia / ST-T changes",
    re: /\b(?:nstemi|subendocardial\s+isch[ae]mia|myocardial\s+isch[ae]mia|isch[ae]mic|st\s+depression|t[- ]wave\s+inversion|inverted\s+t|nonspecific\s+(?:st|t[- ]?wave)|poor\s+r[- ]wave\s+progression|reciprocal\s+st|the\s+st\s+segment|\bt\s+wave\b)\b/i,
    anyOf: ["ISC_", "ISCIN", "ISCAS", "ISCAL", "ISCIL", "ISCLA", "ISCAN", "STD_", "INVT", "NST_"],
    exclude: ["PACE", "AFIB", "AFLT"],
  },
];

// Strict mapping (licecg follow-up): a lesson earns a PTB-XL image only when EVERY finding
// asserted in its title, diagnostic criteria or finding tags maps to an SCP code, and the
// chosen record carries no code that contradicts the lesson. Findings are extracted per
// scope (title, each criteria item, tags) and unioned into one merged rule; a record must
// satisfy all of them (see strictContradictions and recordMatchesRule).
const RULE_BY_KEY = new Map(MATCH_RULES.map((r) => [r.key, r]));

export const MI_TERRITORY_GROUPS = {
  inferior: ["IMI", "INJIN", "ISCIN"],
  anteroseptal: ["ASMI", "INJAS", "ISCAS"],
  anterior: ["AMI", "ISCAN"],
  anterolateral: ["ALMI", "INJAL", "ISCAL"],
  lateral: ["LMI", "INJLA", "ISCLA"],
  inferolateral: ["ILMI", "INJIL", "ISCIL"],
  posterior: ["PMI"],
  inferoposterior: ["IPMI"],
  inferoposterolateral: ["IPLMI"],
};
const CODE_TO_TERRITORY = {};
for (const [group, codes] of Object.entries(MI_TERRITORY_GROUPS)) {
  for (const c of codes) CODE_TO_TERRITORY[c] = group;
}
// Rhythm codes that cannot coexist with a coded sinus rhythm (SR) in PTB-XL. First-degree
// AV block is deliberately absent: PTB-XL routinely co-codes SR with 1AVB (sinus rhythm
// with a prolonged PR interval), while SR never co-occurs with AFIB/AFLT or 2AVB.
const NONSINUS_CODES = new Set(["AFIB", "AFLT", "PSVT", "SVTAC", "PACE", "2AVB", "3AVB"]);
const SINUS_CODES = new Set(["SR", "SBRAD", "STACH", "SARRH"]);
const RHYTHM_CODES_FALLBACK = ["SR", "AFIB", "STACH", "SARRH", "SBRAD", "PACE", "SVARR", "BIGU", "AFLT", "SVTAC", "PSVT", "TRIGU"];

function ruleFinding(key) {
  const r = RULE_BY_KEY.get(key);
  if (!r) return null;
  return {
    key: r.key,
    label: r.label,
    fam: key,
    required: [...(r.required || [])],
    anyOf: [...(r.anyOf || [])],
    exclude: [...(r.exclude || [])],
    axis: r.axis || null,
    reportMatch: r.reportMatch || null,
    reportExclude: r.reportExclude || null,
    requireAcute: r.requireAcute || null,
  };
}

function ruleRe(key) {
  const r = RULE_BY_KEY.get(key);
  return r ? r.re : null;
}

function isAcuteFor(text, phraseRe) {
  if (!/\b(?:acute|stemi|st[- ]elevation|evolving)\b/i.test(text)) return false;
  const m = text.match(phraseRe);
  if (!m || m.index === undefined) return true;
  const before = text.slice(Math.max(0, m.index - 40), m.index);
  return !/\b(?:previous|prior|old)\b/i.test(before);
}

function extractTerritoryFindings(text, add) {
  const addT = (fam, key) => {
    const f = ruleFinding(key);
    if (f) { f.fam = "terr:" + fam; add(f); }
  };
  let coveredInferior = false;
  let coveredPosterior = false;
  let coveredLateral = false;
  let coveredAnterior = false;
  if (ruleRe("iplmi") && ruleRe("iplmi").test(text)) {
    addT("inferoposterolateral", "iplmi");
    coveredInferior = true; coveredPosterior = true; coveredLateral = true;
  } else {
    if (ruleRe("ipmi") && ruleRe("ipmi").test(text)) {
      addT("inferoposterior", "ipmi");
      coveredInferior = true; coveredPosterior = true;
    }
    if (/\binfero[- ]?lateral\b/i.test(text)) {
      addT("inferolateral", isAcuteFor(text, /\binfero[- ]?lateral\b/i) ? "ilmi-acute" : "ilmi");
      coveredInferior = true; coveredLateral = true;
    }
    if (!coveredPosterior && ruleRe("pmi") && ruleRe("pmi").test(text)) {
      addT("posterior", "pmi");
      coveredPosterior = true;
    }
    if (!coveredInferior && ruleRe("imi") && ruleRe("imi").test(text)) {
      addT("inferior", isAcuteFor(text, /\binferior\b/i) ? "imi-acute" : "imi");
      coveredInferior = true;
    }
  }
  if (/\bantero[- ]?lateral\b/i.test(text)) {
    addT("anterolateral", isAcuteFor(text, /\bantero[- ]?lateral\b/i) ? "almi-acute" : "almi");
    coveredAnterior = true; coveredLateral = true;
  }
  if (/\bantero[- ]?septal\b/i.test(text)) {
    addT("anteroseptal", isAcuteFor(text, /\bantero[- ]?septal\b/i) ? "asmi-acute" : "asmi");
    coveredAnterior = true;
  } else if (!coveredAnterior && ruleRe("ami") && ruleRe("ami").test(text)) {
    addT("anterior", isAcuteFor(text, /\banterior\b/i) ? "ami-acute" : "ami");
    coveredAnterior = true;
  }
  if (!coveredLateral && ruleRe("lmi") && ruleRe("lmi").test(text)) {
    addT("lateral", isAcuteFor(text, /\blateral\b/i) ? "lmi-acute" : "lmi");
  }
  if (ruleRe("lv-aneurysm") && ruleRe("lv-aneurysm").test(text)) addT("lv-aneurysm", "lv-aneurysm");
  if (ruleRe("lmca-avr") && ruleRe("lmca-avr").test(text)) addT("left-main", "lmca-avr");
}

// Criteria or tag items that do not assert a finding of the shown ECG: exclusion lists,
// comparisons and differentials, alternative patterns, definitional prose, optional or
// trigger mentions, and superlative marker statements. Such items are skipped for both
// finding extraction and the unmatchable scan. Titles are never skipped.
const ASSERTION_SKIP_RE = /\b(?:no\s+other\s+cause|diagnosis\s+of\s+exclusion|alternatively|differential|distinguish\w*|differentiation|versus|vs\.?|rather\s+than|instead\s+of|marker\s+of|most\s+specific|syndrome\s*=|defined\s+as|may\s+precede|may\s+also|may\s+be\s+present|can\s+also\s+be\s+seen|trigger\w*)/i;
export function isSkippedAssertion(text) {
  return !!text && ASSERTION_SKIP_RE.test(String(text));
}

function extractFindingsFromScope(text, kind) {
  const out = [];
  const seen = new Set();
  const add = (f) => {
    if (!f || seen.has(f.key)) return;
    seen.add(f.key);
    out.push(f);
  };
  const addKey = (key) => add(ruleFinding(key));
  const testRule = (key) => {
    const re = ruleRe(key);
    return !!re && re.test(text);
  };
  if (!text) return out;
  extractTerritoryFindings(text, add);
  // Composite conduction blocks (their required codes already include the components).
  if (testRule("trifascicular")) addKey("trifascicular");
  if (testRule("bifascicular")) addKey("bifascicular");
  if (testRule("crbbb-lpfb")) addKey("crbbb-lpfb");
  if (/\bbiatrial\b/i.test(text) || (/\bleft\s+atrial\b/i.test(text) && /\bright\s+atrial\b/i.test(text))) addKey("biatrial");
  if (/\bbiventricular\s+hypertrophy\b/i.test(text)) addKey("biventricular");
  // AV blocks. First-degree requires an explicit assertion; a bare "PR interval" mention
  // in criteria is measurement context, not a finding.
  if (testRule("3avb")) addKey("3avb");
  if (testRule("2avb-wenckebach")) addKey("2avb-wenckebach");
  else if (testRule("2avb-fixed")) addKey("2avb-fixed");
  if (/\b(?:first[- ]degree\s+(?:av|heart)\s+block|1st[- ]degree|prolonged\s+pr)\b/i.test(text)) addKey("1avb");
  // Bundle branch and fascicular blocks. Simile morphology ("LBBB-like QRS" of a paced
  // beat) describes a waveform resemblance, not a bundle branch block finding.
  const bbbText = text
    .replace(/\b(?:incomplete\s+)?(?:lbbb|rbbb)\s*-like\b/gi, " ")
    .replace(/\bleft\s*-\s*bundle\s*-\s*branch\s*-\s*block\s*-like\b/gi, " ")
    .replace(/\bright\s*-\s*bundle\s*-\s*branch\s*-\s*block\s*-like\b/gi, " ")
    .replace(/-like\b/gi, " ");
  const testBbb = (key) => {
    const re = ruleRe(key);
    return !!re && re.test(bbbText);
  };
  if (testRule("wpw")) addKey("wpw");
  if (/\bincomplete\s+(?:rbbb|right\s+bundle\s+branch\s+block)\b/i.test(bbbText)) addKey("irbbb");
  else if (testBbb("crbbb")) addKey("crbbb");
  if (/\bincomplete\s+(?:lbbb|left\s+bundle\s+branch\s+block)\b/i.test(bbbText)) addKey("ilbbb");
  else if (testBbb("clbbb")) addKey("clbbb");
  if (testRule("lafb")) addKey("lafb");
  if (testRule("lpfb")) addKey("lpfb");
  if (testRule("ivcd")) addKey("ivcd");
  // Rhythms. A bare "AF" abbreviation only counts in a title; in criteria it is ambiguous.
  if (testRule("afib-rvr")) { const f = ruleFinding("afib-rvr"); if (f) { f.fam = "rhythm:af"; add(f); } }
  else if (kind === "title" ? testRule("afib") : /\b(?:atrial\s+fibrillation|\bafib\b)\b/i.test(text)) {
    const f = ruleFinding("afib"); if (f) { f.fam = "rhythm:af"; add(f); }
  }
  if (kind === "title" || kind === "tags" ? /\b(?:atrial\s+)?flutter\b/i.test(text) : testRule("aflt")) addKey("aflt");
  if (testRule("svt")) addKey("svt");
  if (testRule("pvc-bigeminy")) addKey("pvc-bigeminy");
  else if (testRule("pvc-trigeminy")) addKey("pvc-trigeminy");
  else if (testRule("pvc")) addKey("pvc");
  if (testRule("pac")) addKey("pac");
  if (testRule("sarrh")) addKey("sarrh");
  if (testRule("sbrad")) addKey("sbrad");
  if (testRule("stach")) addKey("stach");
  // Hypertrophy, enlargement, voltage and axis.
  if (testRule("lvh-strain")) addKey("lvh-strain");
  if (testRule("lvh")) addKey("lvh");
  if (testRule("rvh")) addKey("rvh");
  if (testRule("lae")) addKey("lae");
  if (testRule("rae")) addKey("rae");
  if (testRule("lvolt")) addKey("lvolt");
  if (testRule("lad")) addKey("lad");
  if (testRule("rad")) addKey("rad");
  // QT, digoxin and pacing. QT requires an explicit prolongation assertion.
  if (/\b(?:long\s+qt|qt\s+prolongation|prolonged\s+qt)\b/i.test(text)) addKey("lngqt");
  if (testRule("dig")) addKey("dig");
  if (testRule("pace")) addKey("pace");
  if (/\b(?:pathologic(?:al)?\s+q(?:\s+waves?)?|old\s+mi)\b/i.test(text)) addKey("old-mi-qwave");
  // Ischaemia. Bare ST-T phrases in criteria are often descriptive detail of another
  // finding (for example LVH strain), so explicit ST depression / T inversion phrases
  // only assert an ischaemia finding in a title or tag; NSTEMI asserts it anywhere.
  const sttSubject = kind === "title" || kind === "tags";
  if (/\bnstemi\b/i.test(text) || /\bsubendocardial\s+isch[ae]mia\b/i.test(text)) addKey("nstemi-ischaemia");
  else if (sttSubject && (/\bst\s+depression\b/i.test(text) || /\bt[- ]wave\s+inversions?\b/i.test(text) || /\binverted\s+t\b/i.test(text) || /\bmyocardial\s+isch[ae]mia\b/i.test(text) || /\bisch[ae]mic\b/i.test(text))) addKey("nstemi-ischaemia");
  // Normal findings are tentative here and pruned when any other finding survives.
  if (/\b(?:normal\s+sinus\s+rhythm|normal\s+12[- ]lead\s+ecg|normal\s+ecg|within\s+(?:the\s+)?normal\s+limits)\b/i.test(text)) addKey("nsr");
  if (testRule("axis")) addKey("axis");
  return out;
}

function mergeStrictFindings(lists) {
  const byFam = new Map();
  for (const list of lists) {
    for (const f of list) {
      const fam = f.fam || f.key;
      const prev = byFam.get(fam);
      if (!prev) { byFam.set(fam, f); continue; }
      const preferNew = (f.key.endsWith("-acute") && !prev.key.endsWith("-acute")) ||
        (f.key === "afib-rvr" && prev.key === "afib");
      if (preferNew) byFam.set(fam, f);
    }
  }
  let findings = [...byFam.values()];
  const keys = new Set(findings.map((f) => f.key));
  const hasAbnormal = findings.some((f) => f.key !== "nsr" && f.key !== "axis");
  if (hasAbnormal) findings = findings.filter((f) => f.key !== "nsr" && f.key !== "axis");
  // Axis deviation already implied by an asserted fascicular block finding.
  if (keys.has("lafb") || keys.has("bifascicular") || keys.has("trifascicular")) findings = findings.filter((f) => f.key !== "lad");
  if (keys.has("lpfb") || keys.has("crbbb-lpfb")) findings = findings.filter((f) => f.key !== "rad");
  return findings;
}

export function extractLessonFindings(lesson) {
  const txt = lessonSearchText(lesson);
  const criteria = Array.isArray(lesson && lesson.diagnosticCriteria) ? lesson.diagnosticCriteria : [];
  const tagItems = Array.isArray(lesson && lesson.ecgFindingTags) ? lesson.ecgFindingTags : [];
  // Tags feed finding extraction but not the unmatchable scan: tags are index terms and
  // may name associated phenomena or triggers (for example torsades risk in a long QT
  // lesson) that are not findings of the shown ECG. Criteria items feed both, minus
  // the non-assertion items filtered by isSkippedAssertion.
  const scopes = [
    { text: txt.title, kind: "title", scanUnmatchable: true },
    ...criteria
      .map((c) => ({ text: String(c || ""), kind: "criteria", scanUnmatchable: true }))
      .filter((s) => s.text && !isSkippedAssertion(s.text)),
    ...tagItems
      .map((c) => ({ text: String(c || ""), kind: "tags", scanUnmatchable: false }))
      .filter((s) => s.text && !isSkippedAssertion(s.text)),
  ];
  // Tags are a fallback scope only: when title and criteria already assert findings,
  // tag index terms (associated rhythms, risks, differentials) must not add findings.
  const primaryScopes = scopes.filter((s) => s.kind !== "tags");
  const tagScopes = scopes.filter((s) => s.kind === "tags");
  let findings = mergeStrictFindings(primaryScopes.map((s) => extractFindingsFromScope(s.text, s.kind)));
  let matchSource = "strict-primary";
  if (!findings.length && tagScopes.length) {
    findings = mergeStrictFindings(tagScopes.map((s) => extractFindingsFromScope(s.text, s.kind)));
    matchSource = "strict-tags";
  }
  if (!findings.length && txt.full && txt.full !== txt.primary) {
    findings = mergeStrictFindings([extractFindingsFromScope(txt.full, "overview")]);
    matchSource = "strict-full";
  }
  return { findings, matchSource, scopes, full: txt.full };
}

function buildStrictRule(findings, matchSource) {
  const required = new Set();
  const anyOfGroups = [];
  const requireAcuteGroups = [];
  const axisGroups = [];
  const reportMatches = [];
  const reportExcludes = [];
  const excludeSet = new Set();
  for (const f of findings) {
    for (const c of f.required || []) required.add(c);
    if (f.anyOf && f.anyOf.length) anyOfGroups.push([...f.anyOf]);
    if (f.requireAcute && f.requireAcute.length) requireAcuteGroups.push([...f.requireAcute]);
    if (f.axis && f.axis.length) axisGroups.push([...f.axis]);
    if (f.reportMatch) reportMatches.push(f.reportMatch);
    if (f.reportExclude) reportExcludes.push(f.reportExclude);
    for (const c of f.exclude || []) excludeSet.add(c);
  }
  const wanted = new Set([
    ...required,
    ...anyOfGroups.flat(),
    ...requireAcuteGroups.flat(),
  ]);
  // Lesson territories come only from territory findings. Generic any-of groups
  // (for example the ischaemia or old-MI-Q-wave rules) list acceptable codes across
  // territories and must not widen the asserted territory set.
  const lessonTerritories = new Set();
  for (const f of findings) {
    if (!(f.fam || "").startsWith("terr:")) continue;
    for (const c of [...(f.required || []), ...(f.anyOf || []), ...(f.requireAcute || [])]) {
      const g = CODE_TO_TERRITORY[c];
      if (g) lessonTerritories.add(g);
    }
  }
  let lessonRhythmFamily = null;
  const keys = findings.map((f) => f.key);
  if (keys.some((k) => k === "afib" || k === "afib-rvr")) lessonRhythmFamily = "AF";
  else if (keys.includes("aflt")) lessonRhythmFamily = "AFLT";
  else if (keys.includes("svt")) lessonRhythmFamily = "SVT";
  else if (keys.includes("pace")) lessonRhythmFamily = "PACE";
  else if (keys.some((k) => ["sbrad", "stach", "sarrh", "nsr"].includes(k))) lessonRhythmFamily = "SINUS";
  const abnormal = findings.length > 0 && findings.some((f) => f.key !== "nsr" && f.key !== "axis");
  return {
    matched: true,
    ruleKey: findings.map((f) => f.key).join("+"),
    label: findings.map((f) => f.label).join(" + "),
    findings: findings.map((f) => ({ key: f.key, label: f.label, required: [...(f.required || [])], anyOf: [...(f.anyOf || [])] })),
    required: [...required],
    anyOf: [...new Set(anyOfGroups.flat())],
    anyOfGroups,
    exclude: [...excludeSet].filter((c) => !wanted.has(c)),
    axis: axisGroups[0] || null,
    axisGroups,
    reportMatch: reportMatches[0] || null,
    reportMatches,
    reportExclude: reportExcludes[0] || null,
    reportExcludes,
    requireAcute: requireAcuteGroups[0] || null,
    requireAcuteGroups,
    abnormal,
    lessonTerritories: [...lessonTerritories],
    lessonRhythmFamily,
    matchSource,
  };
}

// Map one lesson to an SCP rule, or { matched: false, reason } if no clean PTB-XL match exists.
export function mapLessonToScp(lesson) {
  const extracted = extractLessonFindings(lesson);
  // 1. Any finding with no SCP equivalent (title, criteria or tags) blocks an image.
  // Differentials, pearls, pitfalls and quiz text are not diagnosis fields and are
  // deliberately not scanned.
  for (const scope of extracted.scopes) {
    if (!scope.scanUnmatchable) continue;
    for (const u of UNMATCHABLE_RULES) {
      if (scope.text && u.re.test(scope.text)) {
        return { matched: false, reason: u.reason, matchSource: "strict-" + scope.kind, findings: [] };
      }
    }
  }
  if (!extracted.findings.length && extracted.matchSource === "strict-full") {
    for (const u of UNMATCHABLE_RULES) {
      if (u.re.test(extracted.full)) {
        return { matched: false, reason: u.reason, matchSource: "strict-full", findings: [] };
      }
    }
  }
  if (!extracted.findings.length) {
    return { matched: false, reason: "No clean PTB-XL SCP statement match for lesson finding", matchSource: "fallback", findings: [] };
  }
  return buildStrictRule(extracted.findings, extracted.matchSource);
}

export function strictContradictions(rec, rule, scpMeta) {
  const reasons = [];
  if (!rule || !rule.matched) return ["lesson has no strict PTB-XL rule"];
  if (rule.abnormal && hasScp(rec, "NORM", scpMeta)) {
    reasons.push("NORM contradicts an abnormal lesson");
  }
  const wanted = new Set([
    ...(rule.required || []),
    ...(rule.anyOfGroups || []).flat(),
    ...(rule.requireAcuteGroups || []).flat(),
    ...(rule.anyOf || []),
    ...(rule.requireAcute || []),
  ]);
  if ("SR" in rec.scp && [...wanted].some((c) => NONSINUS_CODES.has(c))) {
    reasons.push("SR contradicts a non-sinus rhythm, AV-block or paced lesson");
  }
  if (rule.lessonRhythmFamily) {
    const rhythmCodes = scpMeta && Object.keys(scpMeta).length
      ? Object.values(scpMeta).filter((m) => m.rhythm).map((m) => m.code)
      : RHYTHM_CODES_FALLBACK;
    for (const rc of rhythmCodes) {
      if (rc === "SR" || !(rc in rec.scp)) continue;
      let fam = null;
      if (SINUS_CODES.has(rc)) fam = "SINUS";
      else if (rc === "AFIB") fam = "AF";
      else if (rc === "AFLT") fam = "AFLT";
      else if (rc === "PSVT" || rc === "SVTAC") fam = "SVT";
      else if (rc === "PACE") fam = "PACE";
      if (fam && fam !== rule.lessonRhythmFamily) {
        reasons.push(rc + " rhythm contradicts the lesson rhythm");
      }
    }
  }
  if (rule.lessonTerritories && rule.lessonTerritories.length) {
    for (const code of Object.keys(rec.scp)) {
      const group = CODE_TO_TERRITORY[code];
      if (!group || rule.lessonTerritories.includes(group)) continue;
      if (!hasScp(rec, code, scpMeta)) continue;
      reasons.push("extra infarct territory " + code + " contradicts the lesson territory");
    }
  }
  return reasons;
}

export function countExtraCodes(rec, rule, scpMeta) {
  const wanted = new Set([
    ...(rule.required || []),
    ...(rule.anyOfGroups || []).flat(),
    ...(rule.requireAcuteGroups || []).flat(),
    ...(rule.anyOf || []),
    ...(rule.requireAcute || []),
  ]);
  let n = 0;
  for (const code of Object.keys(rec.scp)) {
    if (wanted.has(code) || code === "SR") continue;
    const meta = scpMeta && scpMeta[code];
    let asserted;
    if (meta) {
      if (meta.rhythm) asserted = true;
      else asserted = rec.scp[code] >= 50;
    } else {
      asserted = rec.scp[code] >= 50 || RHYTHM_CODES_FALLBACK.includes(code);
    }
    if (asserted) n++;
  }
  return n;
}

export function hasScp(rec, code, scpMeta) {
  if (!(code in rec.scp)) return false;
  const val = rec.scp[code];
  const meta = scpMeta && scpMeta[code];
  if (meta && meta.diagnostic && !meta.form && !meta.rhythm) {
    return val >= 50;
  }
  return val >= 0;
}

export function recordMatchesRule(rec, rule, scpMeta) {
  if (!rule || !rule.matched) return false;
  if (strictContradictions(rec, rule, scpMeta).length) return false;
  for (const ex of rule.exclude || []) {
    if (ex in rec.scp) return false;
  }
  for (const req of rule.required || []) {
    if (!hasScp(rec, req, scpMeta)) return false;
  }
  if (rule.anyOfGroups && rule.anyOfGroups.length) {
    for (const group of rule.anyOfGroups) {
      if (!group.some((c) => hasScp(rec, c, scpMeta))) return false;
    }
  } else if (rule.anyOf && rule.anyOf.length) {
    if (!rule.anyOf.some((c) => hasScp(rec, c, scpMeta))) return false;
  }
  const acuteGroups = rule.requireAcuteGroups && rule.requireAcuteGroups.length
    ? rule.requireAcuteGroups
    : (rule.requireAcute ? [rule.requireAcute] : []);
  for (const group of acuteGroups) {
    const hasAcuteCode = group.some((c) => hasScp(rec, c, scpMeta));
    const hasAcuteStage = rec.infarction_stadium1 === "Stadium I" || rec.infarction_stadium1 === "Stadium I-II";
    if (!hasAcuteCode && !hasAcuteStage) return false;
  }
  if (rule.axisGroups && rule.axisGroups.length) {
    for (const group of rule.axisGroups) {
      if (!group.includes(rec.heart_axis)) return false;
    }
  } else if (rule.axis && !rule.axis.includes(rec.heart_axis)) return false;
  const reportMatches = rule.reportMatches && rule.reportMatches.length ? rule.reportMatches : (rule.reportMatch ? [rule.reportMatch] : []);
  for (const re of reportMatches) {
    if (!re.test(rec.report || "")) return false;
  }
  const reportExcludes = rule.reportExcludes && rule.reportExcludes.length ? rule.reportExcludes : (rule.reportExclude ? [rule.reportExclude] : []);
  for (const re of reportExcludes) {
    if (re.test(rec.report || "")) return false;
  }
  return true;
}

export function scoreRecord(rec, rule) {
  let s = 0;
  if (rec.validated_by_human) s += 120;
  if (!rec.baseline_drift && !rec.static_noise && !rec.burst_noise && !rec.electrodes_problems) s += 50;
  else {
    if (!rec.baseline_drift) s += 10;
    if (!rec.static_noise) s += 10;
    if (!rec.burst_noise) s += 10;
    if (!rec.electrodes_problems) s += 20;
  }
  const wanted = new Set([
    ...(rule.required || []),
    ...(rule.anyOf || []),
    ...(rule.anyOfGroups || []).flat(),
    ...(rule.requireAcute || []),
    ...(rule.requireAcuteGroups || []).flat(),
  ]);
  for (const c of wanted) {
    if (rec.scp[c] === 100) s += 15;
    else if (c in rec.scp) s += 8;
  }
  if (rule.requireAcute) {
    if (rec.infarction_stadium1 === "Stadium I") s += 60;
    else if (rec.infarction_stadium1 === "Stadium I-II") s += 40;
    if (/st[- ]?hebung|st\s+segments?\s+(?:are\s+)?(?:markedly\s+)?elevat|st\s+elevation/i.test(rec.report)) s += 45;
    if (rule.requireAcute.some((c) => c in rec.scp)) s += 15;
  }
  // Penalize confounding pathology codes outside the target rule (SR and NORM are neutral).
  for (const code of Object.keys(rec.scp)) {
    if (wanted.has(code) || code === "SR" || code === "NORM") continue;
    s -= 15;
  }
  return s;
}

export function selectPtbxlRecord(rule, records, scpMeta, usageCountMap) {
  if (!rule || !rule.matched) return null;
  const candidates = records.filter((r) => recordMatchesRule(r, rule, scpMeta));
  if (!candidates.length) return null;
  candidates.sort((a, b) => {
    // Prefer the record with the fewest extra asserted codes beyond the lesson findings.
    const ea = countExtraCodes(a, rule, scpMeta);
    const eb = countExtraCodes(b, rule, scpMeta);
    if (ea !== eb) return ea - eb;
    const sa = scoreRecord(a, rule);
    const sb = scoreRecord(b, rule);
    const ua = (usageCountMap && usageCountMap.get(a.ecg_id)) || 0;
    const ub = (usageCountMap && usageCountMap.get(b.ecg_id)) || 0;
    // Rotate among top-tier clean records (within 15 points of best) before repeating a record.
    if (Math.abs(sb - sa) > 15) return sb - sa;
    if (ua !== ub) return ua - ub;
    if (sb !== sa) return sb - sa;
    return a.ecg_id - b.ecg_id;
  });
  const chosen = candidates[0];
  if (usageCountMap) usageCountMap.set(chosen.ecg_id, (usageCountMap.get(chosen.ecg_id) || 0) + 1);
  return chosen;
}
