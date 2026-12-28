// The words that explain a tool: when a doctor needs it, what it does, and what the doctor gets. Written from the tool itself (vault/modules) and the app's own
// stories (onboard-tales.js); a tool without words of its own here uses its story's. No dose, number or claim that is not already in the app.
// when: two short lines, a real moment. does: one sentence. get: one sentence. tag: a few words that stand beside the object. shape: what the dots draw.
export const WHY = {
  // Medicine, PG resident: one patient, one night
  'Antibiogram': { shape: 'bug', when: ['3:12 AM. Fever, low BP, infected urine.', 'Which antibiotic will still work?'], does: 'It shows how often each antibiotic still works, from real Indian lab reports.', tag: 'Which drug still works', get: 'You start a drug that is likely to work here, not one the bug already resists.' },
  'Dose calculator': { shape: 'kidney', when: ['You have picked the drug. Her kidneys are weak.', 'How much can you safely give?'], does: 'You enter age, weight and creatinine. It gives the dose for this one patient.', tag: 'The right dose for her', get: 'The dose fits her kidneys, and you can see how it was worked out.' },
  'Syndromes': { shape: 'pill', when: ['Next patient: a urine infection.', 'What do you start, and for how long?'], does: 'You pick the infection. It gives the first choice, the alternative and what to avoid.', tag: 'First choice for each infection', get: 'A treatment plan in one tap, with your local resistance beside it.' },
  'ResearchMD': { shape: 'flask', when: ['Your thesis is due.', 'How many patients do you need?'], does: 'It takes you from the question to the data, the analysis and the paper, step by step.', tag: 'Your thesis, start to finish', get: 'You always know the next step, and your numbers come from your own data.' },
  'NMC eLOGBook': { shape: 'book', when: ['You just put in a central line.', 'It has to go in your logbook.'], does: 'You log the case in a minute and send it to your guide to sign.', tag: 'Every case, signed', get: 'Your PG logbook is complete when the university asks.' },
  'Code Blue': { shape: 'heart', when: ['Bed 9 has no pulse.', 'Who is keeping time?'], does: 'It runs the clock, counts down to the next check and writes down every drug and shock.', tag: 'The clock and the record', get: 'Nobody has to watch the clock, and the record is ready after.' },
  'KardiQ X': { shape: 'wave', when: ['An ECG lands in your hand.', 'Can you read it by yourself?'], does: 'It teaches ECG and echo on real traces, then tests you with cases.', tag: 'Learn ECG and echo', get: 'You get better at ECGs before you need it at night.' },
  'Ask MaiK': { shape: 'bubble', when: ['A question at 2 AM.', 'No senior to ask.'], does: 'You ask in your own words. It answers, and checks each claim against the StewardMD library.', tag: 'Ask any clinical question', get: 'A second opinion with its sources. You decide.' },
  // Neurology, PG resident
  'Neûron': { shape: 'brain', when: ['Right face and arm weak. Words won\u2019t come.', 'Where is the lesion?'], does: 'You make a lesion in the brain, and watch what the patient loses.', tag: 'Touch it, make a lesion', get: 'You learn which lesion gives which sign, by making them yourself.',
    more: [['Stroke Lab', 'Score the NIHSS, read the CT, treat against the clock. 20 patients.', 'stroke'], ['EEG Lab', 'Read the traces, mark the pattern, name it. 24 records.', 'eeg'], ['Nerve Lab', 'Shock a nerve, measure the wave, name the problem. 16 studies.', 'nerve']] }, // the labs' own lines; the pictures are their own screens (shots.js)
  'Guides': { shape: 'book', when: ['He has been fitting for five minutes.', 'What do you give, and when?'], does: 'You name the emergency. The whole treatment protocol opens, step by step.', tag: 'Every protocol, one tap away', get: 'The next step is in front of you, with its source and year.' },
  'Calculators': { shape: 'clipboard', when: ['Your senior asks, \u201cWhat is the score?\u201d', 'You need it now.'], does: 'You tap what you found. It adds up the score and says what it means.', tag: 'Tap, and the score is ready', get: 'The score and its meaning in seconds, on the round.' },
  'Drugs': { shape: 'pill', when: ['An old prescription, only brand names.', 'What is the patient really taking?'], does: 'You type the brand. It shows the medicine inside, the dose and the cautions.', tag: 'Any brand, any medicine', get: 'You know every medicine on the list before you add one more.' },
  // the three tools whose story the app does not have yet
  'AnatoMotion': { shape: 'bone', when: ['Which muscle does this?', 'A book cannot show it moving.'], does: 'It moves real 3D muscles and bones as you drag.', tag: 'Muscles that move', get: 'You see which muscle does what.' },
  'EndoVision': { shape: 'target', when: ['Your first endoscopy is coming.', 'Where can you practise?'], does: 'It lets you steer a scope and name what you see.', tag: 'Steer the scope', get: 'You have practised before you touch a patient.' },
  'CME Credits': { shape: 'clock', when: ['Your registration is due for renewal.', 'Where are your CME certificates?'], does: 'It adds up your CME hours and keeps each certificate.', tag: 'Your CME hours', get: 'The proof is in one place when renewal comes.' }
};
// One short line for a list, in words a new doctor knows. Tools not here use the line in data.js.
export const SAY = {
  'Antibiogram': 'Which antibiotic still works', 'Dose calculator': 'The right dose for one patient', 'Syndromes': 'What to start for an infection', 'ResearchMD': 'Your thesis, from question to paper', 'NMC eLOGBook': 'Log a case, get it signed',
  'Code Blue': 'Clock and record for a cardiac arrest', 'KardiQ X': 'Learn to read ECG and echo', 'Ask MaiK': 'Ask any clinical question', 'Neûron': 'Make a lesion, see the signs', 'Guides': 'Emergency protocols, step by step', 'Calculators': 'Any clinical score, in seconds', 'Drugs': 'Look up any brand or medicine',
  'OPD Queue': 'Tokens, so nobody asks whose turn it is', 'Scan Meds': 'Photograph the strips, see what clashes', 'FollowCare': 'Reminds the patient to come back', 'Documents': 'Certificates and consent, drafted for you',
  'Ward Sync': 'One live list of your inpatients', 'Dictate': 'Speak your round, get a written note', 'Electrolytes': 'How to correct sodium and potassium', 'Insulin': 'The drip rate, then the switch', 'Bedside tools': 'Count drops, breaths and pulses',
  'ICU and Ward': 'Ventilator settings and drip rates', 'ThoreX AI': 'A second read on a chest X-ray', 'Dx Patient': 'What it could be, and what not to miss',
  'PrepNucleus': 'Exam questions that return until you know them', 'RadioAnatome': 'Anatomy on real CT and MRI', 'CliniX': 'Examination skills, step by step', 'Search ICD': 'Find a diagnosis code', 'Scheme Search': 'Is it covered, and under which code'
};
// The rest of the app, as one day. Every tool has one home here; the first ones that this doctor has not just seen are shown.
export const DAY = [
  { t: 'In the OPD', s: 'A full waiting room', k: ['OPD Queue', 'Scan Meds', 'FollowCare', 'Drugs', 'Start Case', 'Dx Patient', 'SknX AI', 'FundX AI', 'Search ICD', 'MAiTRI', 'Psychē'] },
  { t: 'On the ward round', s: 'Many patients, little time', k: ['Ward Sync', 'Dictate', 'Electrolytes', 'Insulin', 'Bedside dosing', 'Calculators', 'Dose calculator', 'Antibiogram', 'Syndromes', 'Bedside tools', 'Colleagues', 'Hospital', 'Neonatal'] },
  { t: 'In an emergency', s: 'When minutes count', k: ['Code Blue', 'ICU and Ward', 'ThoreX AI', 'KardiQ X AI', 'Guides', 'Ask MaiK'] },
  { t: 'When you study', s: 'For the exam, and for the ward', k: ['PrepNucleus', 'RadioAnatome', 'KardiQ X', 'CliniX', 'Neûron', 'Anaesthetica', 'Ophthalmós', 'Otós', 'Ostéon', 'Tokós', 'EndoVision', 'AnatoMotion'] },
  { t: 'For the paperwork', s: 'The part nobody enjoys', k: ['Documents', 'NMC eLOGBook', 'ResearchMD', 'Scheme Search', 'CME Credits', 'SURGx', 'Specialty Kits', 'AgentConnect', 'Review content', 'ONCQIS', 'OncoTree', 'Cancer Staging'] }
];
// a tool's own words, or its story's
const D = () => window.SMD_TALES?.raw || {}, txt = L => L ? L.filter(Boolean).join(' ') : '';
export function why(n, act) { if (WHY[n]) return WHY[n]; const S = D()['f_' + act] || [], q = i => S.find(x => x.id === 'f' + i), a = q(0); return { shape: a?.shape || 'target', when: a ? a.lines.filter(Boolean) : [n], does: txt(q(1)?.lines), get: txt(q(2)?.lines), tag: '', draft: 1 }; }
