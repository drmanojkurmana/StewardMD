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
  { id: 'consultant', label: 'Consultant', sub: 'Hospital practice', place: 'Superspeciality hospital', hour: 17, choices: RES },
  { id: 'mo', label: 'Medical officer', sub: 'Casualty, PHC, CHC, government hospital', place: 'Primary health centre', hour: 11, choices: { General: ['Code Blue', 'Antibiogram', 'Dose calculator'] } },
  { id: 'clinic', label: 'Own clinic or OPD', sub: 'Patients, prescriptions, follow-up', place: 'Your clinic', hour: 20, choices: CLI }
];
export const TOOL = {
  'PrepNucleus': 'NEET-PG and exam questions', 'CliniX': 'Exam skills, step by step', 'KardiQ X': 'Axis, rate, rhythm, echo views and cases',
  'Calculators': 'qSOFA, NEWS2, MELD, Wells, CHA2DS2-VASc', 'Antibiogram': 'Your local resistance', 'Dose calculator': 'Dose for one patient',
  'Syndromes': 'Pneumonia, cellulitis, UTI. Which antibiotic to start?', 'SURGx': 'Surgery notes and checklists', 'Dictate': 'Speak, get a written note',
  'Tokós': 'Learn O&G and CTG', 'Documents': 'Fitness, medical leave, consent, referral', 'Neonatal': 'Newborn and NICU care', 'Anaesthetica': 'Learn anaesthesia',
  'ICU and Ward': 'ICU, bed 3. Ventilator, drips, sedation.', 'Code Blue': 'Cardiac arrest. Compressions started.', 'RadioAnatome': 'Anatomy on CT and MRI',
  'Ophthalmós': 'Learn eye scans and images', 'FundX AI': 'A retina photo from the diabetic clinic', 'Drugs': 'Look up any medicine', 'Otós': 'Learn ear, nose and throat',
  'ThoreX AI': 'A chest X-ray from casualty', 'KardiQ X AI': 'An ECG at 3 AM. Nobody to show it to.', 'OPD Queue': 'Manage your OPD patients', 'FollowCare': 'Follow up after discharge'
};
