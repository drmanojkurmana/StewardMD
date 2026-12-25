// Roles, specialties and first tools: carried over unchanged from the first StewardMD-3D.html.
const GP = ['Antibiogram', 'Dose calculator', 'Syndromes'];
const RES = {
  'Internal Medicine': GP, 'General Surgery': ['SURGx', 'Dictate', 'Antibiogram'], 'Obstetrics & Gynaecology': ['Tokós', 'Dose calculator', 'Documents'],
  'Paediatrics': ['Neonatal', 'Dose calculator', 'Calculators'], 'Anaesthesiology': ['Anaesthetica', 'ICU and Ward', 'Code Blue'], 'Orthopaedics': ['SURGx', 'RadioAnatome', 'Dictate'],
  'Ophthalmology': ['Ophthalmós', 'FundX AI', 'Drugs'], 'Otorhinolaryngology (ENT)': ['Otós', 'SURGx', 'Dictate'], 'Emergency Medicine': ['Code Blue', 'ICU and Ward', 'Calculators'],
  'Critical Care Medicine': ['ICU and Ward', 'Anaesthetica', 'Antibiogram'], 'Radiodiagnosis': ['RadioAnatome', 'ThoreX AI', 'KardiQ X AI'], 'Cardiology': ['KardiQ X', 'KardiQ X AI', 'Code Blue']
};
const own = { 'Internal Medicine': 'Antibiogram', 'General Surgery': 'SURGx', 'Obstetrics & Gynaecology': 'Tokós', 'Paediatrics': 'Neonatal', 'Anaesthesiology': 'Anaesthetica', 'Orthopaedics': 'SURGx', 'Ophthalmology': 'Ophthalmós', 'Otorhinolaryngology (ENT)': 'Otós', 'Emergency Medicine': 'Code Blue', 'Critical Care Medicine': 'ICU and Ward', 'Radiodiagnosis': 'RadioAnatome', 'Cardiology': 'KardiQ X' };
const CLI = {}; for (const k in own) CLI[k] = ['OPD Queue', 'FollowCare', own[k]];
export const ROLES = [
  { id: 'student', label: 'MBBS student', sub: 'Learning, exams, wards', place: 'Medical college', hour: 9, choices: { General: ['PrepNucleus', 'CliniX', 'KardiQ X'] } },
  { id: 'intern', label: 'Intern', sub: 'Wards, night duties, NEET-PG', place: 'Night ward', hour: 22, choices: { General: ['PrepNucleus', 'Calculators', 'CliniX'] } },
  { id: 'resident', label: 'PG resident', sub: 'Your branch, thesis, logbook', place: 'Duty room', hour: 19, choices: RES },
  { id: 'consultant', label: 'Consultant', sub: 'Hospital practice', place: 'Superspeciality hospital', hour: 16, choices: RES },
  { id: 'mo', label: 'Medical officer', sub: 'Casualty, PHC, CHC, government hospital', place: 'Primary health centre', hour: 11, choices: { General: ['Code Blue', 'Antibiogram', 'Dose calculator'] } },
  { id: 'clinic', label: 'Own clinic or OPD', sub: 'Patients, prescriptions, follow-up', place: 'Your clinic', hour: 20, choices: CLI }
];
export const TOOL = {
  'PrepNucleus': 'NEET-PG and exam questions', 'CliniX': 'Exam skills, step by step', 'KardiQ X': 'Axis, rate, rhythm, echo views and cases',
  'Calculators': 'qSOFA, NEWS2, MELD, Wells, CHA2DS2-VASc', 'Antibiogram': 'Your local resistance', 'Dose calculator': 'Dose for one patient',
  'Syndromes': 'Pneumonia, cellulitis, UTI. Which antibiotic to start?', 'SURGx': 'Surgery notes and checklists', 'Dictate': 'Speak, get a written note',
  'Tokós': 'Learn O&G and CTG. Emergencies are practice drills.', 'Documents': 'Fitness, medical leave, consent, referral', 'Neonatal': 'Newborn and NICU care', 'Anaesthetica': 'Learn anaesthesia',
  'ICU and Ward': 'Critical care tools', 'Code Blue': 'Cardiac arrest timer and practice cases', 'RadioAnatome': 'Anatomy on CT and MRI',
  'Ophthalmós': 'Learn eye scans and images', 'FundX AI': 'AI reads a retina photo', 'Drugs': 'Look up any medicine', 'Otós': 'Learn ear, nose and throat',
  'ThoreX AI': 'AI reads a chest X-ray', 'KardiQ X AI': 'AI ECG, echo, cases and labs', 'OPD Queue': 'Manage your OPD patients', 'FollowCare': 'Follow up after discharge',
  'Ask MaiK': 'Ask any clinical question', 'Start Case': 'Assess a new patient', 'Dx Patient': 'Find the likely diagnosis', 'Ward Sync': 'Your inpatient list', 'Hospital': 'Your OPD, ICU and ward',
  'Bedside dosing': 'Insulin and electrolyte doses', 'Insulin': 'Insulin dose and switch', 'Electrolytes': 'Correct sodium, potassium', 'Scan Meds': 'Check medicines by photo', 'Specialty Kits': 'Tools for your specialty',
  'Search ICD': 'Find a diagnosis code', 'NMC eLOGBook': 'Log cases, get them signed', 'Cancer Staging': 'TNM stage for 32 cancers. Opens inside ONCQIS.', 'ONCQIS': 'Cancer staging and treatment', 'OncoTree': 'Cancer workup, step by step. Opens inside ONCQIS.',
  'SknX AI': 'AI checks a skin lesion', 'Colleagues': 'Refer and hand over patients', 'MAiTRI': 'Recovery help for patients', 'AgentConnect': 'Link your hospital EMR', 'Review content': 'Approve AI-drafted content',
  'Scheme Search': 'Scheme package codes, rates', 'CME Credits': 'Log CPD hours for renewal', 'AnatoMotion': 'Muscles in 3D motion', 'Neûron': 'Find the lesion', 'Psychē': 'Psychiatry on call and clinic', 'EndoVision': 'EndoSim scope trainer', 'Guides': 'Treatment protocols to read', 'ResearchMD': 'Study to paper, guided'
};
// Tools whose model shows a made-up trace, picture or number: the panel says Sample beside the name.
export const SAMPLE = ['KardiQ X', 'KardiQ X AI', 'Calculators', 'FundX AI', 'ThoreX AI', 'ICU and Ward', 'Code Blue', 'Anaesthetica', 'OPD Queue', 'Scan Meds', 'SknX AI', 'Dx Patient'];
// One home for every tool in the app: [tool id in home.js, name shown here]. check.mjs fails if one is missing or listed twice.
export const PLACES = [
  { place: 'Medical college', sky: ['#8fcbb4', '#d3ebcf', '#fff3cf'], sub: 'Learn and practise', hour: 9, tools: [['clinix', 'CliniX'], ['prep', 'PrepNucleus'], ['atlas', 'RadioAnatome'], ['anatomotion', 'AnatoMotion'], ['tokos', 'Tokós'], ['ophthalmos', 'Ophthalmós'], ['otos', 'Otós'], ['neuron', 'Neûron'], ['psyche', 'Psychē'], ['narke', 'Anaesthetica'], ['endolab', 'EndoVision']] },
  { place: 'Night ward', sky: ['#1b3f86', '#2f66ad', '#7fb0d8'], sub: 'Bedside and emergencies', hour: 22, tools: [['icu', 'ICU and Ward'], ['ward', 'Ward Sync'], ['codeblue', 'Code Blue'], ['neo', 'Neonatal'], ['dosecalc', 'Dose calculator'], ['dosing', 'Bedside dosing'], ['insulin', 'Insulin'], ['electrolytes', 'Electrolytes'], ['calculators', 'Calculators']] },
  { place: 'Duty room', sky: ['#5a3462', '#c0607a', '#ffb36b'], sub: 'Think, write, study', hour: 19, tools: [['askai', 'Ask MaiK'], ['startcase', 'Start Case'], ['reasoning', 'Dx Patient'], ['dictate', 'Dictate'], ['guidelines', 'Guides'], ['pglog', 'NMC eLOGBook'], ['research', 'ResearchMD'], ['cme', 'CME Credits'], ['kxinbox', 'Colleagues'], ['review', 'Review content']] },
  { place: 'Superspeciality hospital', sky: ['#5fb4cf', '#aee0e4', '#ffe9bd'], sub: 'Specialist tools', hour: 16, tools: [['kxlearn', 'KardiQ X'], ['kardiox', 'KardiQ X AI'], ['thorex', 'ThoreX AI'], ['sknx', 'SknX AI'], ['retinalscan', 'FundX AI'], ['surgx', 'SURGx'], ['speckit', 'Specialty Kits'], ['hospital', 'Hospital'], ['agentconnect', 'AgentConnect']] },
  { place: 'Primary health centre', sky: ['#f0b64a', '#fbd98a', '#fff4d2'], sub: 'Medicines, infections, schemes', hour: 11, tools: [['drugmenu', 'Drugs'], ['interactions', 'Scan Meds'], ['antibiogram', 'Antibiogram'], ['syndromes', 'Syndromes'], ['icdsearch', 'Search ICD'], ['govschemes', 'Scheme Search']] },
  { place: 'Your clinic', sky: ['#2c2566', '#6a3f94', '#e0719a'], sub: 'Your own patients', hour: 20, tools: [['queue', 'OPD Queue'], ['followcare', 'FollowCare'], ['maitri', 'MAiTRI'], ['docs', 'Documents']] },
  { place: 'Cancer centre', sky: ['#e9a3b6', '#f8cfd0', '#fff0e2'], sub: 'Cancer care, in one place', hour: 8, tools: [['oncohome', 'ONCQIS'], ['oncotree', 'OncoTree'], ['staging', 'Cancer Staging']] }
];
