import { MORE } from './kits.js';
// Roles, specialties and first tools: carried over unchanged from the first StewardMD-3D.html.
const GP = ['Antibiogram', 'Dose calculator', 'Syndromes'];
const RES = {
  'Internal Medicine': GP, 'General Surgery': ['SURGx', 'Dictate', 'Antibiogram'], 'Obstetrics & Gynaecology': ['Tokós', 'Dose calculator', 'Documents'],
  'Paediatrics': ['Neonatal', 'Dose calculator', 'Calculators'], 'Anaesthesiology': ['Anaesthetica', 'ICU and Ward', 'Code Blue'], 'Orthopaedics': ['Ostéon', 'SURGx', 'RadioAnatome'],
  'Ophthalmology': ['Ophthalmós', 'FundX AI', 'Drugs'], 'Otorhinolaryngology (ENT)': ['Otós', 'SURGx', 'Dictate'], 'Emergency Medicine': ['Code Blue', 'ICU and Ward', 'Calculators'],
  'Critical Care Medicine': ['ICU and Ward', 'Anaesthetica', 'Antibiogram'], 'Radiodiagnosis': ['RadioAnatome', 'ThoreX AI', 'KardiQ X AI'], 'Cardiology': ['KardiQ X', 'KardiQ X AI', 'Code Blue'], 'Neurology': ['Neûron', 'Guides', 'Calculators'],
  'Medical Oncology': ['ONCQIS', 'OncoTree', 'Cancer Staging'], 'Radiation Oncology': ['ONCQIS', 'Cancer Staging', 'OncoTree'], 'Nuclear Medicine': ['ONCQIS', 'Cancer Staging', 'RadioAnatome']
};
const own = { 'Internal Medicine': 'Antibiogram', 'General Surgery': 'SURGx', 'Obstetrics & Gynaecology': 'Tokós', 'Paediatrics': 'Neonatal', 'Anaesthesiology': 'Anaesthetica', 'Orthopaedics': 'Ostéon', 'Ophthalmology': 'Ophthalmós', 'Otorhinolaryngology (ENT)': 'Otós', 'Emergency Medicine': 'Code Blue', 'Critical Care Medicine': 'ICU and Ward', 'Radiodiagnosis': 'RadioAnatome', 'Cardiology': 'KardiQ X', 'Neurology': 'Neûron' };
const CLI = {}; for (const k in own) CLI[k] = ['OPD Queue', 'FollowCare', own[k]];
// Every other specialty the app knows (onboard-tales.js) opens the room closest to it, so nobody is sent back to the older steps: [room, its specialties].
const ALSO = { 'Internal Medicine': ['Clinical Haematology', 'Clinical Immunology', 'Dermatology, Venereology & Leprosy', 'Endocrinology', 'Family Medicine', 'Gastroenterology', 'Geriatric Medicine', 'Hepatology', 'Infectious Diseases', 'Nephrology', 'Palliative Medicine', 'Respiratory Medicine', 'Rheumatology', 'Other'],
  'General Surgery': ['Cardiothoracic & Vascular Surgery', 'Endocrine Surgery', 'Neurosurgery', 'Paediatric Surgery', 'Plastic & Reconstructive Surgery', 'Surgical Gastroenterology', 'Surgical Oncology', 'Urology', 'Vascular Surgery'],
  'Paediatrics': ['Neonatology', 'Paediatric Cardiology'], 'Orthopaedics': ['Physical Medicine & Rehabilitation', 'Sports Medicine'], 'Otorhinolaryngology (ENT)': ['Dentistry / OMFS'], 'Emergency Medicine': ['Trauma Surgery'],
  duty: ['Anatomy', 'Biochemistry', 'Community Medicine', 'Forensic Medicine', 'Hospital Administration', 'Microbiology', 'Pathology', 'Pharmacology', 'Physiology', 'Psychiatry', 'Transfusion Medicine'] };
export const EXTRA = Object.fromEntries(Object.entries(ALSO).flatMap(([r, l]) => l.map(s => [s, r])).sort((a, b) => a[0] === 'Other' ? 1 : b[0] === 'Other' ? -1 : a[0] < b[0] ? -1 : 1));
for (const k in EXTRA) { if (MORE['resident|' + k]) RES[k] = MORE['resident|' + k].slice(0, 3); if (MORE['clinic|' + k]) CLI[k] = MORE['clinic|' + k].slice(0, 3); }
for (const k of ['Medical Oncology', 'Radiation Oncology', 'Nuclear Medicine']) if (MORE['clinic|' + k]) CLI[k] = MORE['clinic|' + k].slice(0, 3);
export const ROLES = [
  { id: 'student', label: 'MBBS student', sub: 'Learning, exams, wards', place: 'Medical college', house: 'Medical college', room: 'anatomy room', hour: 9, choices: { General: ['PrepNucleus', 'CliniX', 'KardiQ X'] } },
  { id: 'intern', label: 'Intern', sub: 'Wards, night duties, NEET-PG', place: 'Night ward', house: 'General hospital', room: 'night ward', hour: 22, choices: { General: ['PrepNucleus', 'Calculators', 'CliniX'] } },
  { id: 'resident', label: 'PG resident', sub: 'Your branch, thesis, logbook', place: 'Your department', house: 'General hospital', room: 'room of your branch', hour: 19, choices: RES },
  { id: 'consultant', label: 'Consultant', sub: 'Hospital practice', place: 'Superspeciality hospital', house: 'Superspeciality hospital', room: 'room of your branch', hour: 16, choices: RES },
  { id: 'mo', label: 'Medical officer', sub: 'Casualty, PHC, CHC, government hospital', place: 'Primary health centre', house: 'Primary health centre', room: 'consulting room', hour: 11, choices: { General: ['Code Blue', 'Antibiogram', 'Dose calculator'] } },
  { id: 'clinic', label: 'Own clinic or OPD', sub: 'Patients, prescriptions, follow-up', place: 'Your clinic', house: 'Family clinic', room: 'consulting room', hour: 20, choices: CLI }
];
export const TOOL = {
  'PrepNucleus': 'NEET-PG and exam questions', 'CliniX': 'Exam skills, step by step', 'KardiQ X': 'Axis, rate, rhythm, echo views and cases',
  'Calculators': 'qSOFA, NEWS2, MELD, Wells, CHA2DS2-VASc', 'Antibiogram': 'Your local resistance', 'Dose calculator': 'Dose for one patient',
  'Syndromes': 'Pneumonia, cellulitis, UTI. Which antibiotic to start?', 'SURGx': 'Speak once, the operation note fills', 'Dictate': 'Speak, get a written note',
  'Tokós': 'Learn O&G and CTG. Emergencies are practice drills.', 'Documents': 'Fitness, medical leave, consent, referral', 'Neonatal': 'Fluids and doses for newborns', 'Anaesthetica': 'Learn anaesthesia',
  'ICU and Ward': 'Critical care tools', 'Code Blue': 'Cardiac arrest timer and practice cases', 'RadioAnatome': 'Anatomy on CT and MRI',
  'Ophthalmós': 'Learn eye scans and images', 'FundX AI': 'AI reads a retina photo', 'Drugs': 'Look up any medicine', 'Otós': 'Learn ear, nose and throat',
  'ThoreX AI': 'AI reads a chest X-ray', 'KardiQ X AI': 'AI ECG, echo, cases and labs', 'OPD Queue': 'Manage your OPD patients', 'FollowCare': 'Follow up after discharge',
  'Ask MaiK': 'Ask any clinical question', 'Start Case': 'Assess a new patient', 'Dx Patient': 'Find the likely diagnosis', 'Ward Sync': 'Your inpatient list', 'Hospital': 'Your OPD, ICU and ward',
  'Bedside dosing': 'Insulin and electrolyte doses', 'Insulin': 'Insulin dose and switch', 'Electrolytes': 'Correct sodium, potassium', 'Scan Meds': 'Check medicines by photo', 'Specialty Kits': 'Tools for your specialty',
  'Search ICD': 'Find a diagnosis code', 'NMC eLOGBook': 'Log cases, get them signed', 'Cancer Staging': 'TNM stage for 32 cancers. Opens inside ONCQIS.', 'ONCQIS': 'Cancer staging and treatment', 'OncoTree': 'Cancer workup, step by step. Opens inside ONCQIS.',
  'SknX AI': 'AI checks a skin lesion', 'Colleagues': 'Refer and hand over patients', 'MAiTRI': 'Recovery help for patients', 'AgentConnect': 'Link your hospital EMR', 'Review content': 'Approve AI-drafted content',
  'Scheme Search': 'Scheme package codes, rates', 'CME Credits': 'Log CPD hours for renewal', 'AnatoMotion': 'Muscles in 3D motion', 'Neûron': 'Find the lesion', 'Psychē': 'Psychiatry on call and clinic', 'EndoVision': 'EndoSim scope trainer', 'Guides': 'Treatment protocols to read', 'ResearchMD': 'Study to paper, guided', 'Ostéon': 'Fractures, on call and clinic', 'Bedside tools': 'Counters, timers and coaches'
};
// Tools whose model shows a made-up trace, picture or number: the panel says Sample beside the name.
export const SAMPLE = ['KardiQ X AI', 'Calculators', 'FundX AI', 'ThoreX AI', 'OPD Queue', 'SknX AI', 'Dx Patient'];
// What needs StewardMD Pro, by the app's own lists and locks (onboard-v2.js BUDGET, ghis-ward.js, clinix-screens.js, kardia.js, ophthalmos.js, prep-pro.js): the whole tool, or a part of it. The tour says so beside the name.
export const PRO = { 'Dictate': 'Pro', 'Documents': 'Pro', 'OPD Queue': 'Pro', 'FollowCare': 'Pro', 'NMC eLOGBook': 'Pro', 'Ward Sync': 'Pro', 'CliniX': 'Part Pro', 'Ask MaiK': 'Part Pro', 'ICU and Ward': 'Part Pro', 'PrepNucleus': 'Part Pro', 'KardiQ X': 'Part Pro', 'Ophthalmós': 'Part Pro' };
// One home for every tool in the app: [tool id in home.js, name shown here]. check.mjs fails if one is missing or listed twice.
export const PLACES = [
  { place: 'Medical college', sky: ['#5c9bc6', '#b4d5e2', '#f4ebd2'], sub: 'Learn and practise', hour: 9, tools: [['clinix', 'CliniX'], ['prep', 'PrepNucleus'], ['atlas', 'RadioAnatome'], ['anatomotion', 'AnatoMotion'], ['tokos', 'Tokós'], ['ophthalmos', 'Ophthalmós'], ['otos', 'Otós'], ['neuron', 'Neûron'], ['psyche', 'Psychē'], ['narke', 'Anaesthetica'], ['endolab', 'EndoVision']] },
  { place: 'Night ward', in: 'General hospital', sky: ['#0f1f42', '#26447a', '#6f8fb4'], sub: 'Bedside and emergencies', hour: 22, tools: [['icu', 'ICU and Ward'], ['ward', 'Ward Sync'], ['codeblue', 'Code Blue'], ['neo', 'Neonatal'], ['dosecalc', 'Dose calculator'], ['dosing', 'Bedside dosing'], ['insulin', 'Insulin'], ['electrolytes', 'Electrolytes'], ['calculators', 'Calculators'], ['acctools', 'Bedside tools']] },
  { place: 'Duty room', in: 'General hospital', sky: ['#54708f', '#c7a58c', '#f3cf9f'], sub: 'Think, write, study', hour: 19, tools: [['askai', 'Ask MaiK'], ['startcase', 'Start Case'], ['reasoning', 'Dx Patient'], ['dictate', 'Dictate'], ['guidelines', 'Guides'], ['pglog', 'NMC eLOGBook'], ['research', 'ResearchMD'], ['cme', 'CME Credits'], ['kxinbox', 'Colleagues'], ['review', 'Review content']] },
  { place: 'Superspeciality hospital', sky: ['#5fb4cf', '#aee0e4', '#ffe9bd'], sub: 'Specialist tools', hour: 16, tools: [['kxlearn', 'KardiQ X'], ['kardiox', 'KardiQ X AI'], ['thorex', 'ThoreX AI'], ['sknx', 'SknX AI'], ['retinalscan', 'FundX AI'], ['surgx', 'SURGx'], ['speckit', 'Specialty Kits'], ['osteon', 'Ostéon'], ['hospital', 'Hospital'], ['agentconnect', 'AgentConnect']] },
  { place: 'Primary health centre', sky: ['#5f9cc4', '#b9d6de', '#f3e8cf'], sub: 'Medicines, infections, schemes', hour: 11, tools: [['drugmenu', 'Drugs'], ['interactions', 'Scan Meds'], ['antibiogram', 'Antibiogram'], ['syndromes', 'Syndromes'], ['icdsearch', 'Search ICD'], ['govschemes', 'Scheme Search']] },
  { place: 'Your clinic', sky: ['#1f2a4a', '#55587e', '#c79a86'], sub: 'Your own patients', hour: 20, tools: [['queue', 'OPD Queue'], ['followcare', 'FollowCare'], ['maitri', 'MAiTRI'], ['docs', 'Documents']] },
  { place: 'Cancer centre', sky: ['#86abc4', '#d5d8d8', '#f6e6d8'], sub: 'Cancer care, in one place', hour: 8, tools: [['oncohome', 'ONCQIS'], ['oncotree', 'OncoTree'], ['staging', 'Cancer Staging']] }
];

// Every department opens its own room (owner, 2026-12-27): [folder of the room, its name].
export const ROOMS = { 'Internal Medicine': ['med', 'Medicine ward'], 'General Surgery': ['surg', 'Operating theatre'], 'Anaesthesiology': ['anaes', 'Theatre, at the anaesthesia machine'], 'Obstetrics & Gynaecology': ['ob', 'Labour room'], 'Paediatrics': ['paed', 'Children\u2019s ward'], 'Orthopaedics': ['ortho', 'Orthopaedic room'], 'Ophthalmology': ['eye', 'Eye examination room'], 'Otorhinolaryngology (ENT)': ['ent', 'ENT examination room'], 'Emergency Medicine': ['er', 'Casualty'], 'Critical Care Medicine': ['icu', 'ICU'], 'Radiodiagnosis': ['ct', 'CT room'], 'Cardiology': ['cath', 'Cath lab'], 'Neurology': ['med', 'Medicine ward'], 'Medical Oncology': ['chemo', 'Chemotherapy ward'], 'Radiation Oncology': ['linac', 'Linear accelerator room', 'proton', 'Proton therapy room'], 'Nuclear Medicine': ['petct', 'PET CT room'] };
for (const k in EXTRA) ROOMS[k] = ROOMS[EXTRA[k]] || ['duty', 'Duty room'];
export const ONCO = ['Medical Oncology', 'Radiation Oncology', 'Nuclear Medicine']; // these open ONCQIS, the cancer hospital
// Not shown here: tools that only open another tool (OncoTree and Cancer Staging open from inside ONCQIS) or are for reviewers, the four AI photo tools (not on iPhone or iPad, early access on Android), and Neonatal on iPhone and iPad, where the app holds it back (neo-flags.js).
const W = globalThis.window, cap = () => { try { return W.parent.Capacitor || W.Capacitor; } catch { return null; } }, ios = () => { const c = cap(); return c && c.getPlatform ? c.getPlatform() === 'ios' : /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1); };
export const OUT = new Set(W ? ['Bedside dosing', 'Review content', 'KardiQ X AI', 'ThoreX AI', 'SknX AI', 'FundX AI', 'OncoTree', 'Cancer Staging', ...(ios() ? ['Neonatal'] : [])] : []);
const SWAP = { 'OncoTree': ['ONCQIS', 'Scan Meds'], 'Cancer Staging': ['ONCQIS', 'Calculators'], 'FundX AI': ['Scan Meds', 'Guides'], 'ThoreX AI': ['AnatoMotion'], 'KardiQ X AI': ['Calculators', 'Guides', 'Scan Meds'], 'SknX AI': ['Drugs'], 'Neonatal': ['Drugs', 'Antibiogram'] };
export const shown = (l, spare = []) => { const a = l.filter(x => !OUT.has(x)), out = []; for (const x of l) { if (!OUT.has(x)) { out.push(x); continue; } const y = [...(SWAP[x] || []), ...spare].find(y => !a.includes(y) && !out.includes(y) && !OUT.has(y)); if (y) out.push(y); } return out; };
for (const p of PLACES) p.tools = p.tools.filter(t => !OUT.has(t[1]));
for (const r of ROLES) for (const k in r.choices) r.choices[k] = shown(r.choices[k], ['Dose calculator', 'Antibiogram', 'Documents']);
