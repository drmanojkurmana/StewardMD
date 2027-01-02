/* StewardMD persona onboarding map (onboard-persona.js). window.SMD_PERSONA. ES5, no library.
   Owner, 2026-12-04: "every one gets the same onboarding ... first lets ask who they are then start onboarding
   accordingly". The first question is the role (and the specialty for PG residents, consultants and clinic doctors).
   That picks a persona FAMILY, and the family picks:
     story   the particle story track in onboard-story.js ("p_<family>")
     demo    the playable demo: "case" (onboard-case.js, the night-call antibiotic case) or one of onboard-demos.js
     tools   the ranked toolkit: the persona's own modules first, then the tools most doctors use every day
     pro     the Pro lines for THEIR tools, and the plan preselected for their role
   Every tool id is a real Home tool (home.js HOME_TOOLS act); test/onboard-persona.test.mjs checks that.
   Pure under node; the browser part only adds html builders and CSS for the role, toolkit and Pro screens. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  /* ================================= pure ================================= */
  var ROLES = [
    { id: "student", label: "MBBS student", sub: "Learning, exams, wards", glyph: "cap" },
    { id: "intern", label: "Intern", sub: "Wards, night duties, NEET-PG", glyph: "steth" },
    { id: "resident", label: "PG resident", sub: "Your branch, thesis, logbook", glyph: "book" },
    { id: "consultant", label: "Consultant", sub: "Hospital practice", glyph: "badge" },
    { id: "mo", label: "Medical officer", sub: "Casualty, PHC, CHC, government hospital", glyph: "cross" },
    { id: "clinic", label: "Own clinic or OPD", sub: "Patients, prescriptions, follow-up", glyph: "clinic" }
  ];
  function needsSpecialty(role) { return role === "resident" || role === "consultant" || role === "clinic"; }

  // The specialties shown as chips (most common first); the rest are in the full list (profile-setup.js).
  var TOP_SPECS = ["Internal Medicine", "General Surgery", "Obstetrics & Gynaecology", "Paediatrics", "Anaesthesiology",
    "Orthopaedics", "Ophthalmology", "Otorhinolaryngology (ENT)", "Emergency Medicine", "Critical Care Medicine",
    "Radiodiagnosis", "Cardiology"];
  var SHORT = { "Internal Medicine": "Medicine", "General Surgery": "Surgery", "Obstetrics & Gynaecology": "O&G",
    "Otorhinolaryngology (ENT)": "ENT", "Anaesthesiology": "Anaesthesia", "Critical Care Medicine": "Critical care",
    "Emergency Medicine": "Emergency", "Radiodiagnosis": "Radiology", "Dermatology, Venereology & Leprosy": "Dermatology" };
  function shortSpec(s) { return SHORT[s] || s || ""; }

  var SURGICAL = ["General Surgery", "Orthopaedics", "Otorhinolaryngology (ENT)", "Urology", "Neurosurgery",
    "Cardiothoracic & Vascular Surgery", "Surgical Oncology", "Plastic & Reconstructive Surgery", "Paediatric Surgery",
    "Surgical Gastroenterology", "Vascular Surgery", "Endocrine Surgery", "Trauma Surgery", "Dentistry / OMFS"];
  var ICU = ["Critical Care Medicine", "Emergency Medicine", "Respiratory Medicine"];
  var PAEDS = ["Paediatrics", "Neonatology", "Paediatric Cardiology"];
  /* Not at a ward bedside at 3 AM: a night-call antibiotic case would be the wrong story for them. They skip the
     story and the demo and go straight to their toolkit (owner audit, 2026-12-04). */
  var DESK = ["Radiodiagnosis", "Pathology", "Pharmacology", "Physiology", "Anatomy", "Biochemistry", "Forensic Medicine",
    "Community Medicine", "Hospital Administration", "Nuclear Medicine", "Transfusion Medicine", "Psychiatry",
    "Physical Medicine & Rehabilitation", "Sports Medicine"];
  function familyOf(role, spec) {
    if (role === "student") return "student";
    if (role === "intern") return "intern";
    if (role === "clinic") return "clinic";
    if (role === "mo") return "mo";
    if (!spec) return "medicine";
    if (spec === "Ophthalmology") return "eye";
    if (spec === "Anaesthesiology") return "anaes";
    if (spec === "Obstetrics & Gynaecology") return "obg";
    if (PAEDS.indexOf(spec) > -1) return "paeds";
    if (SURGICAL.indexOf(spec) > -1) return "surgery";
    if (ICU.indexOf(spec) > -1) return "icu";
    if (DESK.indexOf(spec) > -1) return "desk";
    return "medicine";
  }

  /* Per family: the story track, the demo, the ranked tools, and the words used on the toolkit screen.
     tools: the persona's own modules first, in the order they should meet them. */
  var FAMILY = {
    student: { story: "p_student", demo: "student", name: "MBBS student",
      tools: ["prep", "clinix", "kxlearn", "atlas", "ophthalmos", "tokos", "narke", "otos", "askai", "guidelines"],
      line: "Questions for your exams, clinical skills step by step, and the visual subjects learned by doing." },
    intern: { story: "p_intern", demo: "intern", name: "Intern",
      tools: ["prep", "calculators", "clinix", "drugmenu", "dosecalc", "kxlearn", "askai", "guidelines"],
      line: "NEET-PG practice between calls, and the bedside tools for night duty: scores, doses and drug checks." },
    medicine: { story: "p_case", demo: "case", name: "Medicine",
      tools: ["antibiogram", "narke", "retinalscan", "dosecalc", "syndromes", "kxlearn", "thorex", "calculators", "drugmenu", "interactions", "askai", "guidelines"],
      line: "Antibiotics from your local data, kidney-adjusted doses, ventilation, fundus and ECG reads." },
    icu: { story: "p_case", demo: "case", name: "ICU and Emergency",
      tools: ["icu", "antibiogram", "narke", "codeblue", "electrolytes", "dosing", "dosecalc", "calculators", "thorex", "askai"],
      line: "Critical care on one screen: antibiotics, ventilation, Code Blue, electrolytes and drips." },
    surgery: { story: "p_surgery", demo: "surgeon", name: "Surgery",
      tools: ["surgx", "dictate", "askai", "antibiogram", "docs", "atlas", "drugmenu", "calculators", "guidelines"],
      line: "Checklists and OT notes with SURGx, notes spoken to MaiK, evidence for every step, and antibiotic prophylaxis." },
    eye: { story: "p_eye", demo: "eye", name: "Ophthalmology",
      tools: ["ophthalmos", "retinalscan", "askai", "drugmenu", "docs", "guidelines"],
      line: "Every eye scan and image, taught. FundX AI gives a second read on the fundus." },
    anaes: { story: "p_anaes", demo: "anaes", name: "Anaesthesia",
      tools: ["narke", "icu", "codeblue", "dosecalc", "drugmenu", "calculators", "electrolytes", "askai"],
      line: "Ventilation, drugs and blocks with Anaesthetica, and the ICU and Code Blue tools beside it." },
    obg: { story: "p_obg", demo: "obg", name: "Obstetrics and Gynaecology",
      tools: ["tokos", "dosecalc", "antibiogram", "calculators", "docs", "askai", "guidelines"],
      line: "CTG and O&G learned with Tokós, and the doses and protocols you check in the labour room." },
    paeds: { story: "p_paeds", demo: "paeds", name: "Paediatrics",
      tools: ["neo", "dosecalc", "antibiogram", "calculators", "electrolytes", "kxlearn", "askai", "guidelines"],
      line: "Weight-based doses checked in seconds, newborn and NICU care, and the paediatric protocols." },
    mo: { story: "p_mo", demo: "case", name: "Medical officer",
      tools: ["codeblue", "antibiogram", "dosecalc", "docs", "calculators", "drugmenu", "interactions", "icu", "askai", "guidelines"],
      line: "Casualty and ward on one phone: Code Blue, antibiotics from local data, doses, and certificates and MLC paperwork." },
    desk: { story: null, demo: null, name: "Your specialty",
      tools: ["askai", "guidelines", "drugmenu", "interactions", "calculators", "docs"],
      line: "The tools for your own specialty first, and MaiK for any question, with its references." },
    clinic: { story: "p_clinic", demo: "clinic", name: "Clinic and OPD",
      tools: ["queue", "followcare", "interactions", "dictate", "docs", "drugmenu", "antibiogram", "askai"],
      line: "Your OPD on your phone: the queue, prescriptions, FollowCare reminders and documents." }
  };

  // A specialty's own module goes first (or right after the family's first).
  var SPEC_FIRST = {
    "Cardiology": ["kxlearn", "kardiox"], "Paediatric Cardiology": ["kxlearn"],
    "Dermatology, Venereology & Leprosy": ["sknx"],
    "Medical Oncology": ["oncohome", "staging", "oncotree"], "Radiation Oncology": ["oncohome", "staging"], "Surgical Oncology": ["surgx", "staging", "oncohome"],
    "Radiodiagnosis": ["atlas", "thorex"], "Respiratory Medicine": ["thorex", "narke"], "Nephrology": ["dosecalc", "electrolytes"],
    "Endocrinology": ["insulin"], "Infectious Diseases": ["antibiogram", "syndromes"], "Microbiology": ["antibiogram", "syndromes"],
    "Pharmacology": ["interactions", "drugmenu"], "Psychiatry": ["psyche", "drugmenu", "interactions"], "Anatomy": ["atlas"],
    "Orthopaedics": ["osteon"], "Neonatology": ["neo"], "Emergency Medicine": ["codeblue", "icu"], "Critical Care Medicine": ["icu", "narke"],
    "Ophthalmology": ["ophthalmos", "retinalscan"], "Anaesthesiology": ["narke"], "Otorhinolaryngology (ENT)": ["otos", "surgx"], "Obstetrics & Gynaecology": ["tokos"]
  };
  // What residents and consultants add: the thesis and logbook for residents, the patients after discharge for consultants.
  var ROLE_ADD = { resident: ["research", "pglog"], consultant: ["followcare", "maitri", "docs"], clinic: [], mo: [] };
  // The specialty story library (onboard-tales.js): one story and one ranked toolkit per specialty.
  function tales() { try { return (G && G.SMD_TALES) || (NODE ? require("./onboard-tales.js") : null); } catch (e) { return null; } }

  function uniq(a) { var o = [], seen = {}; for (var i = 0; i < a.length; i++) if (a[i] && !seen[a[i]]) { seen[a[i]] = 1; o.push(a[i]); } return o; }
  /* The ranked toolkit: specialty modules, the family's own, the role's additions (after the top three), then the
     everyday tools. max: how many to show (default 8). */
  var EVERYDAY = ["drugmenu", "askai", "dosecalc", "interactions", "calculators", "guidelines"];
  function toolsFor(role, spec, max) {
    var fam = FAMILY[familyOf(role, spec)];
    var T = needsSpecialty(role) ? tales() : null, specTools = T && spec ? T.toolsOf(spec) : null;
    var own = specTools || fam.tools;
    // A clinic doctor runs the clinic first (queue, FollowCare); their specialty's own tools come right after.
    if (role === "clinic") own = uniq(["queue", "followcare"].concat(own));
    var add = ROLE_ADD[role] || [];
    if (familyOf(role, spec) === "desk" && role !== "resident") add = ["docs"];   // no ward patients to follow up
    // Owner 2026-12-05: "add code blue story in all": every toolkit carries Code Blue, at most 7th (the toolkit
    // shows seven), and wowOrder() lifts it near the top of the list because it has a playable example.
    var list = uniq(own.slice(0, 3).concat(add, ["codeblue"], own.slice(3), EVERYDAY));
    list = list.slice(0, max || 8);
    // Owner 2026-12-27 ("fix all"): Ask MaiK is the one tool every doctor uses, so no toolkit goes without it.
    if (list.indexOf("askai") < 0) list[list.length - 1] = "askai";
    return list;
  }

  /* Pro, honestly: only features that are paid in the app today (onboard-v2.js BUDGET "P" items), worded for the
     persona. plan: the tier preselected (pro-paywall.js ids). */
  var L = { cloud: "Cloud MaiK answers for a second check on your cases", sync: "Your cases on your phone and iPad",
    scribe: "MaiK Scribe drafts your discharge summaries",
    scribeOt: "MaiK Scribe turns your spoken notes into a written note", scribeOpd: "MaiK Scribe drafts your OPD notes",
    docs: "Certificates, consent and referral letters ready to sign", opd: "OPD Queue and EMR for your clinic",
    fc: "FollowCare reminders for your patients", rx: "Prescription pad and RxChoice", explain: "MaiK explanations on every question",
    logbook: "Your NMC PG eLogbook" };
  // The paid feature (onboard-v2.js BUDGET, marked "P") behind each line; the test checks every one, so no line is a new promise.
  var FEATURE = { cloud: "MaiK cloud answers", sync: "Case sync on phone and iPad",
    scribe: "MaiK Scribe", scribeOt: "MaiK Scribe", scribeOpd: "MaiK Scribe for OPD notes", docs: "Clinical Documents",
    opd: "OPD Queue and EMR", fc: "FollowCare", rx: "Prescription pad and RxChoice", explain: "MaiK explanations", logbook: "NMC PG eLogbook" };
  var PRO = {
    student: [L.explain, L.cloud, L.sync], intern: [L.explain, L.cloud, L.sync],
    medicine: [L.cloud, L.scribe, L.sync], icu: [L.cloud, L.scribe, L.sync],
    surgery: [L.scribeOt, L.docs, L.sync], eye: [L.cloud, L.docs, L.sync],
    anaes: [L.cloud, L.sync, L.scribe], obg: [L.cloud, L.docs, L.sync],
    paeds: [L.cloud, L.sync, L.scribe], desk: [L.cloud, L.sync, L.docs], mo: [L.docs, L.cloud, L.sync], clinic: [L.opd, L.fc, L.scribeOpd]
  };
  function proFor(role, spec) {
    var fam = familyOf(role, spec), lines = PRO[fam] || PRO.medicine;
    if (role === "resident" && fam !== "student" && fam !== "intern") lines = lines.slice(0, 2).concat([L.logbook]);
    var plan = (role === "student" || role === "intern") ? "student" : role === "resident" ? "pro" : "physician";
    return { lines: lines, plan: plan };
  }
  function personaFor(role, spec) {
    var fam = familyOf(role, spec), f = FAMILY[fam];
    var T = needsSpecialty(role) ? tales() : null, tr = T && spec ? T.trackFor(spec, role) : null;
    if (tr) return { family: fam, story: tr, demo: T.demoFor(spec, role), name: shortSpec(spec), line: T.SPEC[spec].s[2][1] + " " + T.SPEC[spec].s[2][2], tools: toolsFor(role, spec), pro: proFor(role, spec) };
    return { family: fam, story: f.story, demo: f.demo, name: f.name, line: f.line, tools: toolsFor(role, spec), pro: proFor(role, spec) };
  }
  var PURE = { ROLES: ROLES, TOP_SPECS: TOP_SPECS, FAMILY: FAMILY, SPEC_FIRST: SPEC_FIRST, ROLE_ADD: ROLE_ADD, EVERYDAY: EVERYDAY, PRO: PRO, PRO_LINES: L, PRO_FEATURE: FEATURE,
    needsSpecialty: needsSpecialty, familyOf: familyOf, toolsFor: toolsFor, proFor: proFor, personaFor: personaFor, shortSpec: shortSpec };
  if (NODE) { module.exports = PURE; return; }

  /* ================================= browser ================================= */
  var D = G.document;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function reduced() { try { return G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }

  // Line glyphs, 24 px grid, 1.6 stroke: drawn here so the role cards never depend on a web font loading.
  var GLYPH = {
    cap: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.2c1.6 1.3 3.5 1.9 5.5 1.9s3.9-.6 5.5-1.9v-4.2"/><path d="M21.5 9.5v5"/>',
    steth: '<path d="M6 3v5a4 4 0 0 0 8 0V3"/><path d="M10 12v2.5a5 5 0 0 0 10 0V13"/><circle cx="20" cy="11" r="2"/>',
    cross: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/>',
    book: '<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5"/><path d="M12 6.5C14 5 17 4.5 20 5v13c-3-.5-6 0-8 1.5"/><path d="M12 6.5v13"/>',
    badge: '<rect x="4" y="3.5" width="16" height="17" rx="3"/><circle cx="12" cy="10" r="2.8"/><path d="M7.5 17c.9-2 2.5-3 4.5-3s3.6 1 4.5 3"/>',
    clinic: '<path d="M4 20V9l8-5 8 5v11"/><path d="M9.5 20v-5h5v5"/><path d="M12 8.5v4M10 10.5h4"/>'
  };
  function glyph(k) { return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + (GLYPH[k] || "") + '</svg>'; }

  var CSS =
    ".obp-roles{display:flex;flex-direction:column;gap:10px;margin-top:6px}" +
    ".obp-role{position:relative;display:flex;align-items:center;gap:14px;min-height:72px;padding:12px 16px;border-radius:20px;border:1.5px solid var(--o-line);background:var(--o-card);color:var(--o-ink);text-align:left;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .14s ease,border-color .18s ease,background-color .18s ease}" +
    ".obp-role:active{transform:scale(.98)}" +
    ".obp-role .g{flex:none;width:44px;height:44px;border-radius:14px;background:var(--o-card2);display:flex;align-items:center;justify-content:center;color:var(--o-ink);transition:background-color .2s ease,color .2s ease}" +
    ".obp-role .g svg{width:24px;height:24px}" +
    ".obp-role .t{display:flex;flex-direction:column;gap:2px;min-width:0}.obp-role .t b{font:600 1.0625rem/1.25 var(--o-f)}.obp-role .t span{color:var(--o-mut);font-size:.875rem;text-wrap:pretty}" +
    ".obp-role .ck{margin-left:auto;flex:none;width:22px;height:22px;border-radius:50%;border:1.5px solid var(--o-line);transition:background-color .15s ease,border-color .15s ease}" +
    ".obp-role[aria-pressed=true]{border-color:var(--o-acc);background:var(--o-acc-soft)}" +
    ".obp-role[aria-pressed=true] .g{background:var(--o-acc);color:var(--o-on)}" +
    ".obp-role[aria-pressed=true] .ck{background:var(--o-acc);border-color:var(--o-acc);box-shadow:inset 0 0 0 5px var(--o-acc-soft)}" +
    ".obp-specs{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}" +
    ".obp-spec{min-height:44px;padding:0 16px;border-radius:999px;border:1.5px solid var(--o-line);background:var(--o-card);color:var(--o-ink);font:600 .9375rem/1 var(--o-f);cursor:pointer;transition:transform .14s ease,border-color .18s ease,background-color .18s ease}" +
    ".obp-spec:active{transform:scale(.96)}.obp-spec[aria-pressed=true]{border-color:var(--o-acc);background:var(--o-acc-soft)}" +
    ".obp-spec.more{border-style:dashed;color:var(--o-mut)}" +
    // Toolkit: the first tool is the hero card, the rest a ranked list that deals in one by one.
    ".obp-hero{position:relative;overflow:hidden;border-radius:24px;padding:20px;margin-top:6px;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.12)}" +
    "html:not(.smd-ob-teal) body:not(.dark):not(.v3-dark) .obp-hero{background:#ffffff;border-color:rgba(0,0,0,.1)}html:not(.smd-ob-teal) body:not(.dark):not(.v3-dark) .obp-hero:after{display:none}" +
    ".obp-hero .rk{font:700 .75rem/1 var(--o-f);color:var(--o-acc);letter-spacing:.02em}" +
    ".obp-hero .ic{width:56px;height:56px;border-radius:16px;background:var(--o-acc);color:var(--o-on);display:flex;align-items:center;justify-content:center;margin:14px 0 12px}" +
    ".obp-hero .ic .material-symbols-rounded{font-size:30px}" +
    ".obp-hero b{display:block;font:700 1.5rem/1.15 var(--o-f)}.obp-hero span.s{display:block;color:var(--o-mut);margin-top:4px}" +
    ".obp-hero:after{content:'';position:absolute;inset:0;background:linear-gradient(105deg,transparent 40%,rgba(255,255,255,.08) 50%,transparent 60%);transform:translateX(-100%);animation:obp-sheen 1.6s .5s var(--o-ease) both}" +
    "@keyframes obp-sheen{to{transform:translateX(100%)}}" +
    ".obp-list{margin-top:12px;border-radius:20px;background:var(--o-card);border:1px solid var(--o-line);overflow:hidden}" +
    ".obp-it{display:flex;align-items:center;gap:12px;min-height:60px;padding:10px 14px;border-bottom:1px solid var(--o-line)}" +
    ".obp-it:last-child{border-bottom:0}" +
    "button.obp-it,button.obp-hero{width:100%;text-align:left;font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}button.obp-it{background:transparent;border:0;border-bottom:1px solid var(--o-line)}button.obp-it:last-child{border-bottom:0}" +
    "button.obp-it:active,button.obp-hero:active{background:var(--o-card2)}" +
    ".obp-play{margin-left:auto;flex:none;display:inline-flex;align-items:center;gap:5px;min-height:32px;padding:0 12px;border-radius:16px;border:1px solid var(--o-line);font:600 .8125rem/1 var(--o-f);color:var(--o-ink)}" +
    ".obp-play svg{width:10px;height:10px}.obp-hero .obp-play{position:absolute;top:18px;right:18px}" +
    ".obp-it .n{flex:none;width:20px;font:600 .8125rem/1 var(--o-f);color:var(--o-mut);font-variant-numeric:tabular-nums;text-align:right}" +
    ".obp-it .ic{flex:none;width:36px;height:36px;border-radius:11px;background:var(--o-card2);display:flex;align-items:center;justify-content:center}" +
    ".obp-it .ic .material-symbols-rounded{font-size:20px}" +
    ".obp-it .t{min-width:0}.obp-it .t b{display:block;font-weight:600}.obp-it .t span{display:block;color:var(--o-mut);font-size:.8125rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".obp-deal>*{animation:obp-deal .5s var(--o-ease) both;animation-delay:calc(var(--i,0) * 70ms + 250ms)}" +
    "@keyframes obp-deal{from{opacity:0;transform:translateY(14px) scale(.98)}}" +
    // Pro: the lines tick in; the plan is named, never pushed.
    ".obp-pro{border-radius:24px;padding:20px;margin-top:6px;background:var(--o-card);border:1px solid var(--o-line)}" +
    ".obp-pro .tag{display:inline-block;font:700 .75rem/1 var(--o-f);padding:6px 10px;border-radius:999px;background:var(--o-acc);color:var(--o-on)}" +
    ".obp-pro ul{list-style:none;margin:14px 0 0;padding:0;display:flex;flex-direction:column;gap:12px}" +
    ".obp-pro li{display:flex;gap:12px;align-items:flex-start;font-weight:600;text-wrap:pretty}" +
    ".obp-pro li i{flex:none;width:22px;height:22px;border-radius:50%;background:var(--o-acc-soft);border:1.5px solid var(--o-acc);display:flex;align-items:center;justify-content:center;margin-top:1px}" +
    ".obp-pro li i svg{width:12px;height:12px}" +
    ".obp-free{margin-top:12px;color:var(--o-mut);font-size:.875rem;text-wrap:pretty}" +
    "@media (prefers-reduced-motion:reduce){.obp-deal>*,.obp-hero:after{animation:none !important}}";
  function css() { if (D.getElementById("obpCss")) return; var st = D.createElement("style"); st.id = "obpCss"; st.textContent = CSS; D.head.appendChild(st); }

  // Tool names and icons from Home itself (home.js SMD_HOME_TOOLS), so the toolkit always matches the app.
  var FALLBACK = { prep: ["PrepNucleus", "NEET-PG and exam questions", "quiz"], clinix: ["CliniX", "Exam skills, step by step", "school"],
    surgx: ["SURGx", "Surgery notes and checklists", "content_cut"], ophthalmos: ["Ophthalmós", "Learn eye scans and images", "eye"],
    psyche: ["Psychē", "Psychiatry on call and clinic", "self_improvement"], osteon: ["Ostéon", "Fractures, on call and clinic", "orthopedics"], neuron: ["Neûron", "Find the lesion", "psychology"], otos: ["Otós", "Learn ear, nose and throat", "hearing"], narke: ["Anaesthetica", "Learn anaesthesia", "masks"], tokos: ["Tokós", "Learn O&G and CTG", "monitor_heart"],
    neo: ["Neonatal", "Newborn and NICU care", "child_care"], queue: ["OPD Queue", "Manage your OPD patients", "groups"],
    followcare: ["FollowCare", "Follow up after discharge", "health_and_safety"], antibiogram: ["Antibiogram", "Your local resistance", "biotech"],
    askai: ["Ask MaiK", "Ask any clinical question", "auto_awesome"], dictate: ["Dictate", "Speak, get a written note", "mic"],
    dosecalc: ["Dose calculator", "Dose for one patient", "medication"], drugmenu: ["Drugs", "Look up any medicine", "medication"] };
  // Home draws some tiles with an animation instead of a glyph, so their "ic" is not always a real symbol name.
  var IC_FIX = { ophthalmos: "visibility" };
  function toolMeta(act) {
    var m = toolMeta0(act); if (m && IC_FIX[act]) m.ic = IC_FIX[act]; return m;
  }
  function toolMeta0(act) {
    try {
      var list = G.SMD_HOME_TOOLS ? G.SMD_HOME_TOOLS() : null;
      if (list) for (var i = 0; i < list.length; i++) if (list[i].act === act) return { act: act, tt: list[i].tt, sub: list[i].sub, ic: list[i].ic };
    } catch (e) {}
    var f = FALLBACK[act]; return f ? { act: act, tt: f[0], sub: f[1], ic: f[2] } : null;
  }
  function icon(ic) { return '<span class="material-symbols-rounded" aria-hidden="true">' + esc(ic || "apps") + '</span>'; }

  function rolesHtml(sel) {
    return '<div class="obp-roles" role="group" aria-label="Your role">' + ROLES.map(function (r) {
      return '<button type="button" class="obp-role" data-a="prole" data-v="' + r.id + '" aria-pressed="' + (sel === r.id ? "true" : "false") + '">' +
        '<span class="g">' + glyph(r.glyph) + '</span><span class="t"><b>' + esc(r.label) + '</b><span>' + esc(r.sub) + '</span></span><span class="ck" aria-hidden="true"></span></button>';
    }).join("") + '</div>';
  }
  function specsHtml(sel) {
    var chips = TOP_SPECS.map(function (s) { return '<button type="button" class="obp-spec" data-a="pspec" data-v="' + esc(s) + '" aria-pressed="' + (sel === s ? "true" : "false") + '">' + esc(shortSpec(s)) + '</button>'; });
    var other = sel && TOP_SPECS.indexOf(sel) < 0;
    chips.push('<button type="button" class="obp-spec more" data-a="pspecmore"' + (other ? ' aria-pressed="true"' : "") + '>' + (other ? esc(shortSpec(sel)) : "Another specialty") + '</button>');
    return '<div class="obp-specs" role="group" aria-label="Your specialty">' + chips.join("") + '</div>';
  }
  // Only tools this person can open (role locks, eligibility) are shown; the list stays ranked.
  function availableTools(p) {
    var open = null;
    try { if (G.SMD_HOME_TOOLS) { open = {}; G.SMD_HOME_TOOLS().forEach(function (t) { open[t.act] = 1; }); } } catch (e) { open = null; }
    return p.tools.map(toolMeta).filter(function (m) { return m && (!open || open[m.act]); });
  }
  /* Owner 2026-12-05: "order of storys should be in order of wow factor". The persona still picks which tools show
     (and the first one); the rest are ordered by how striking their playable example is, then the ones with only a
     story, in the persona's order. */
  var WOW = ["antibiogram", "interactions", "codeblue", "dictate", "electrolytes", "insulin", "dosecalc", "calculators", "drugmenu", "pglog", "icdsearch", "followcare"];
  function hasExample(a) { try { return a === "antibiogram" ? !!(G.SMD_CASE && G.SMD_CASE.play) : !!(G.SMD_DEMOS && G.SMD_DEMOS.has && G.SMD_DEMOS.has("t_" + a)); } catch (e) { return false; } }
  function wowOrder(list) {
    return list.map(function (t, i) { var w = hasExample(t.act) ? WOW.indexOf(t.act) : -1; return { t: t, k: w > -1 ? w : 100 + i }; })
      .sort(function (a, b) { return a.k - b.k; }).map(function (x) { return x.t; });
  }
  function toolkitHtml(p) {
    var ts = availableTools(p); if (!ts.length) return "";
    var hero = ts[0], rest = wowOrder(ts.slice(1, 7)), T = tales();
    // Every tool has its own story (owner, 2026-12-04): a tool with one plays it from here.
    var has = function (a) { return !!(T && T.FEATURE[a]); };
    var pill = function (a) { return has(a) ? '<span class="obp-play" aria-hidden="true">' + PLAY + (hasExample(a) ? "Try it" : "Story") + '</span>' : ""; };
    var tag = function (t, cls, inner) { return has(t.act) ? '<button type="button" class="' + cls + '" data-a="ptool" data-v="' + esc(t.act) + '" aria-label="' + esc(t.tt) + ': watch its story">' + inner + '</button>' : '<div class="' + cls + '">' + inner + '</div>'; };
    return '<div class="obp-deal">' +
      tag(hero, "obp-hero", '<div class="rk">Your first tool</div><div class="ic">' + icon(hero.ic) + '</div><b>' + esc(hero.tt) + '</b><span class="s">' + esc(hero.sub) + '</span>' + pill(hero.act)).replace('class="obp-hero"', 'class="obp-hero" style="--i:0"') +
      '<div class="obp-list" style="--i:1" aria-label="Your next tools, in order">' + rest.map(function (t, i) {
        return tag(t, "obp-it", '<span class="n">' + (i + 2) + '</span><span class="ic">' + icon(t.ic) + '</span><span class="t"><b>' + esc(t.tt) + '</b><span>' + esc(t.sub) + '</span></span>' + pill(t.act));
      }).join("") + '</div></div>';
  }
  var PLAY = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 2.2l6 3.8-6 3.8z" fill="currentColor"/></svg>';
  var TICK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.2 2.2 4.8-4.9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function proHtml(p, planName, marked) {
    return '<div class="obp-pro obp-deal"><span class="tag" style="--i:0">' + esc(planName || "Pro") + '</span><ul>' + p.pro.lines.map(function (l, i) {
      return '<li style="--i:' + (i + 1) + '"><i>' + TICK + '</i><span>' + esc(l) + '</span></li>';
    }).join("") + '</ul></div>' +
      '<p class="obp-free">' + (marked ? "The parts marked Pro need Pro. The rest is free today." : "The lines above need Pro, and a few tools are partly Pro.") + ' Plans and prices are shown after you sign in.</p>';
  }
  // Pin the persona's top tools on Home, in order (home.js SMD_HOME_PIN puts each one first, so pin in reverse).
  function pinTools(p, n) {
    var list = availableTools(p).slice(0, n || 4).map(function (t) { return t.act; }), done = 0;
    if (typeof G.SMD_HOME_PIN !== "function") return 0;
    for (var i = list.length - 1; i >= 0; i--) { try { if (G.SMD_HOME_PIN(list[i])) done++; } catch (e) {} }
    return done;
  }

  /* A symbol name the font does not know renders as its letters ("EYE"); swap any such icon for a neutral one once
     the font is ready, so a bad name can never spill out of its tile. */
  function fixIcons(root) {
    if (!root) return;
    var run = function () {
      var all = root.querySelectorAll(".material-symbols-rounded");
      for (var i = 0; i < all.length; i++) {
        var el = all[i], fs = parseFloat(G.getComputedStyle(el).fontSize) || 20;
        if (el.scrollWidth > fs * 1.4) el.textContent = "apps";
      }
    };
    try { if (D.fonts && D.fonts.ready) D.fonts.ready.then(function () { G.setTimeout(run, 50); }); else G.setTimeout(run, 400); } catch (e) {}
  }
  G.SMD_PERSONA = { WOW: WOW, hasExample: hasExample, wowOrder: wowOrder, fixIcons: fixIcons, css: css, rolesHtml: rolesHtml, specsHtml: specsHtml, toolkitHtml: toolkitHtml, proHtml: proHtml, availableTools: availableTools,
    pinTools: pinTools, reduced: reduced, _pure: PURE };
  for (var k in PURE) if (Object.prototype.hasOwnProperty.call(PURE, k)) G.SMD_PERSONA[k] = PURE[k];
})(typeof window !== "undefined" ? window : this);
