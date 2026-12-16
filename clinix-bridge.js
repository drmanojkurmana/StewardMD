/* clinix-bridge.js - the bridge between CliniX and PrepNucleus, and the one study streak they share.
 * Loads with the app (its own small script tag in index.html, outside the lazy CliniX block), so PrepNucleus can link to CliniX before CliniX
 * itself has ever been opened. Small on purpose: data and glue only, no screens.
 *
 *   window.SMD_STUDY      one day log for both modules. CliniX writes its own days here (mark); PrepNucleus's days are
 *                         mirrored here from its own store on every save (prepSaved), so the streak CliniX shows counts
 *                         a PrepNucleus day and the streak PrepNucleus shows counts a CliniX day (prep.js load() hands
 *                         specialty-core.js streak() the CliniX days as store.xdays, never saved into the prep store).
 *   window.SMD_CX_BRIDGE  CliniX topic <-> PrepNucleus QBank module map (TOPICS below, hand-checked 2026-12-16; the
 *                         ids are checked against clinix/manifest.json and prep/taxonomy.json by
 *                         test/clinix-bridge.test.mjs), the rows each module draws for the other, and the hand-off:
 *                         CliniX -> PrepNucleus hides CliniX (state kept) and opens the module's MCQs; closing
 *                         PrepNucleus shows CliniX again. PrepNucleus -> CliniX opens the topic over PrepNucleus;
 *                         one Back from that topic returns to the question.
 *   Reminders             the CliniX daily reminder and the evening streak reminder (local notifications, plugin
 *                         already in the app, so no store build). Texts come from clinix-habit.js (stored in its
 *                         key); this file re-schedules them at launch so the 7-day window keeps rolling even on days
 *                         CliniX is not opened. Permission is asked only when the student turns the switch on.
 *
 * Flags: smd_clinix_bridge (the cross links) and smd_clinix_habit (reminders, the shared streak), clinix-flags.js.
 * Both are no-ops with smd_clinix off. Nothing here touches a clinical or patient screen.
 */
(function (G) {
  "use strict";

  /* id: [title, CliniX system, minutes, ["prepSubject|module", ...]]. The FIRST module is the one "Practise MCQs" opens. */
  var TOPICS = {
    "resp-exam": ["Examination of the Respiratory System", "respiratory", 90, ["medicine|med-examination", "medicine|med-pft-abg"]],
    "copd": ["COPD", "respiratory", 75, ["medicine|med-copd"]],
    "pleural-effusion": ["Pleural effusion", "respiratory", 45, ["medicine|med-pleural"]],
    "pneumonia": ["Pneumonia", "respiratory", 60, ["medicine|med-pneumonia"]],
    "bronchial-asthma": ["Bronchial asthma", "respiratory", 65, ["medicine|med-asthma"]],
    "tuberculosis": ["Pulmonary tuberculosis", "respiratory", 65, ["medicine|med-tb"]],
    "cvs-exam": ["Examination of the Cardiovascular System", "cardiovascular", 100, ["medicine|med-clinical-cardiology"]],
    "rheumatic-heart-disease": ["Rheumatic heart disease", "cardiovascular", 75, ["medicine|med-valvular"]],
    "congestive-cardiac-failure": ["Congestive cardiac failure", "cardiovascular", 75, ["medicine|med-heart-failure"]],
    "ischaemic-heart-disease": ["Ischaemic heart disease", "cardiovascular", 75, ["medicine|med-acs", "medicine|med-cad-stable"]],
    "infective-endocarditis": ["Infective endocarditis", "cardiovascular", 45, ["medicine|med-endocarditis"]],
    "congenital-heart-disease": ["Congenital heart disease", "cardiovascular", 50, ["paediatrics|ped-congenital-heart"]],
    "gi-exam": ["Examination of the Abdomen", "abdomen", 110, ["medicine|med-jaundice"]],
    "chronic-liver-disease": ["Chronic liver disease", "abdomen", 80, ["medicine|med-cirrhosis", "surgery|sur-portal-hypertension"]],
    "ascites": ["Ascites", "abdomen", 40, ["medicine|med-cirrhosis"]],
    "splenomegaly": ["Splenomegaly", "abdomen", 35, ["surgery|sur-spleen", "medicine|med-mpn"]],
    "hepatomegaly": ["Hepatomegaly", "abdomen", 35, ["medicine|med-fatty-liver"]],
    "jaundice": ["Jaundice", "abdomen", 35, ["medicine|med-jaundice", "medicine|med-viral-hepatitis"]],
    "neuro-exam": ["Examination of the Nervous System", "neurology", 150, ["medicine|med-localisation"]],
    "stroke": ["Stroke", "neurology", 75, ["medicine|med-stroke", "medicine|med-ich"]],
    "cord-compression": ["Spinal cord compression", "neurology", 70, ["medicine|med-spinal-cord"]],
    "parkinsonism": ["Parkinsonism", "neurology", 40, ["medicine|med-movement"]],
    "peripheral-neuropathy": ["Peripheral neuropathy", "neurology", 40, ["medicine|med-neuropathy"]],
    "cranial-nerve-palsy": ["Cranial nerve palsy", "neurology", 35, ["medicine|med-localisation"]],
    "ataxia": ["Ataxia", "neurology", 40, ["medicine|med-movement"]],
    "obgyn-osce": ["OSCE and viva stations", "obgyn", 150, ["obstetrics-gynaecology|obg-diagnosis-antenatal-care"]],
    "pre-eclampsia": ["Pre-eclampsia and eclampsia", "obgyn", 60, ["obstetrics-gynaecology|obg-hypertensive-disorders"]],
    "antenatal-care": ["Antenatal care", "obgyn", 60, ["obstetrics-gynaecology|obg-diagnosis-antenatal-care"]],
    "anaemia-in-pregnancy": ["Anaemia in pregnancy", "obgyn", 60, ["obstetrics-gynaecology|obg-anaemia-pregnancy"]],
    "gestational-diabetes": ["Gestational diabetes", "obgyn", 60, ["obstetrics-gynaecology|obg-diabetes-pregnancy"]],
    "placenta-praevia": ["Placenta praevia", "obgyn", 60, ["obstetrics-gynaecology|obg-aph"]],
    "abruptio-placentae": ["Abruptio placentae", "obgyn", 60, ["obstetrics-gynaecology|obg-aph"]],
    "postpartum-haemorrhage": ["Postpartum haemorrhage", "obgyn", 60, ["obstetrics-gynaecology|obg-pph"]],
    "preterm-labour": ["Preterm labour and PPROM", "obgyn", 60, ["obstetrics-gynaecology|obg-preterm-prom-postterm"]],
    "breech-presentation": ["Breech presentation", "obgyn", 60, ["obstetrics-gynaecology|obg-abnormal-labour"]],
    "uterine-fibroid": ["Uterine fibroid", "obgyn", 60, ["obstetrics-gynaecology|obg-fibroid"]],
    "abnormal-uterine-bleeding": ["Abnormal uterine bleeding", "obgyn", 60, ["obstetrics-gynaecology|obg-aub"]],
    "endometriosis": ["Endometriosis and adenomyosis", "obgyn", 60, ["obstetrics-gynaecology|obg-endometriosis-adenomyosis"]],
    "pcos": ["Polycystic ovary syndrome", "obgyn", 60, ["obstetrics-gynaecology|obg-pcos-hirsutism"]],
    "carcinoma-cervix": ["Carcinoma cervix", "obgyn", 60, ["obstetrics-gynaecology|obg-cervical-cancer"]],
    "ovarian-tumour": ["Ovarian tumour", "obgyn", 60, ["obstetrics-gynaecology|obg-benign-ovarian", "obstetrics-gynaecology|obg-ovarian-cancer"]],
    "genital-prolapse": ["Pelvic organ prolapse", "obgyn", 60, ["obstetrics-gynaecology|obg-prolapse-urogynaecology"]],
    "pelvic-inflammatory-disease": ["Vaginal discharge and pelvic inflammatory disease", "obgyn", 60, ["obstetrics-gynaecology|obg-pid-genital-tb", "obstetrics-gynaecology|obg-vaginitis-sti"]],
    "infertility": ["Infertility", "obgyn", 60, ["obstetrics-gynaecology|obg-infertility"]],
    "menopause": ["Menopause", "obgyn", 60, ["obstetrics-gynaecology|obg-puberty-menopause"]],
    "miscarriage": ["Abortion and miscarriage", "obgyn", 60, ["obstetrics-gynaecology|obg-abortion"]],
    "ectopic-pregnancy": ["Ectopic pregnancy", "obgyn", 60, ["obstetrics-gynaecology|obg-ectopic"]],
    "post-term-pregnancy": ["Post-term pregnancy and induction of labour", "obgyn", 60, ["obstetrics-gynaecology|obg-induction", "obstetrics-gynaecology|obg-preterm-prom-postterm"]],
    "twin-pregnancy": ["Twin pregnancy", "obgyn", 60, ["obstetrics-gynaecology|obg-multiple-pregnancy"]],
    "fetal-growth-restriction": ["Fetal growth restriction and oligohydramnios", "obgyn", 60, ["obstetrics-gynaecology|obg-fetal-growth-surveillance", "obstetrics-gynaecology|obg-amniotic-fluid"]],
    "rh-isoimmunisation": ["Rh isoimmunisation", "obgyn", 60, ["obstetrics-gynaecology|obg-rh-isoimmunisation"]],
    "puerperal-sepsis": ["Puerperal sepsis", "obgyn", 45, ["obstetrics-gynaecology|obg-puerperium"]],
    "heart-disease-in-pregnancy": ["Heart disease in pregnancy", "obgyn", 60, ["obstetrics-gynaecology|obg-heart-disease-pregnancy"]],
    "hyperemesis-gravidarum": ["Hyperemesis gravidarum", "obgyn", 60, ["obstetrics-gynaecology|obg-other-medical"]],
    "caesarean-section": ["Caesarean section", "obgyn", 45, ["obstetrics-gynaecology|obg-operative-obstetrics"]],
    "amenorrhoea": ["Amenorrhoea", "obgyn", 60, ["obstetrics-gynaecology|obg-amenorrhoea"]],
    "endometrial-carcinoma": ["Endometrial carcinoma", "obgyn", 60, ["obstetrics-gynaecology|obg-endometrial-cancer"]],
    "urinary-incontinence-women": ["Urinary incontinence in women", "obgyn", 40, ["obstetrics-gynaecology|obg-prolapse-urogynaecology"]],
    "gestational-trophoblastic-disease": ["Gestational trophoblastic disease", "obgyn", 35, ["obstetrics-gynaecology|obg-gtd"]],
    "cervical-screening-cin": ["Cervical screening and CIN", "obgyn", 60, ["obstetrics-gynaecology|obg-cervical-cancer"]],
    "contraception": ["Contraception counselling", "obgyn", 60, ["obstetrics-gynaecology|obg-contraception"]],
    "anaesthesia-osce": ["OSCE and viva stations", "anaesthesia", 120, ["anaesthesia|ans-preop", "anaesthesia|ans-difficult-airway"]],
    "anemia": ["Anaemia", "general", 40, ["medicine|med-microcytic", "medicine|med-megaloblastic", "medicine|med-haemolytic"]],
    "paediatrics-osce": ["OSCE and viva stations", "paediatrics", 180, ["paediatrics|ped-development", "paediatrics|ped-growth"]],
    "nephrotic-syndrome": ["Nephrotic syndrome", "paediatrics", 60, ["paediatrics|ped-glomerular"]],
    "severe-acute-malnutrition": ["Protein energy malnutrition", "paediatrics", 60, ["paediatrics|ped-malnutrition"]],
    "rickets": ["Rickets", "paediatrics", 60, ["paediatrics|ped-micronutrients"]],
    "acute-diarrhoea-dehydration": ["Acute Diarrhoea and Dehydration", "paediatrics", 60, ["paediatrics|ped-diarrhoea"]],
    "childhood-pneumonia": ["Pneumonia in Children", "paediatrics", 60, ["paediatrics|ped-respiratory-infections"]],
    "febrile-seizures": ["Febrile seizures", "paediatrics", 60, ["paediatrics|ped-seizures"]],
    "bacterial-meningitis": ["Bacterial meningitis", "paediatrics", 60, ["paediatrics|ped-neuro-disorders", "medicine|med-cns-infections"]],
    "neonatal-jaundice": ["Neonatal jaundice", "paediatrics", 60, ["paediatrics|ped-neonatal-jaundice"]],
    "neonatal-sepsis": ["Neonatal sepsis", "paediatrics", 60, ["paediatrics|ped-neonatal-infections"]],
    "birth-asphyxia": ["Birth asphyxia", "paediatrics", 60, ["paediatrics|ped-neonatal-misc", "paediatrics|ped-newborn-care"]],
    "anaemia-thalassaemia-child": ["Anaemia and thalassaemia in children", "paediatrics", 60, ["paediatrics|ped-haematology"]],
    "rheumatic-fever-chd-child": ["Rheumatic fever and congenital heart disease", "paediatrics", 60, ["paediatrics|ped-acquired-heart", "paediatrics|ped-congenital-heart"]],
    "asthma-child": ["Bronchial asthma and bronchiolitis in children", "paediatrics", 60, ["paediatrics|ped-chronic-respiratory"]],
    "acute-glomerulonephritis": ["Acute glomerulonephritis", "paediatrics", 60, ["paediatrics|ped-glomerular"]],
    "urinary-tract-infection-child": ["Urinary tract infection in children", "paediatrics", 60, ["paediatrics|ped-urinary-tract"]],
    "tuberculosis-child": ["Tuberculosis in children", "paediatrics", 60, ["paediatrics|ped-childhood-infections"]],
    "enteric-dengue-malaria": ["Typhoid, dengue and malaria in children", "paediatrics", 60, ["paediatrics|ped-childhood-infections"]],
    "cerebral-palsy-development": ["Cerebral palsy and developmental delay", "paediatrics", 60, ["paediatrics|ped-development", "paediatrics|ped-neuro-disorders"]],
    "down-syndrome": ["Down syndrome", "paediatrics", 60, ["paediatrics|ped-chromosomal"]],
    "type-1-diabetes-child": ["Type 1 diabetes in children", "paediatrics", 60, ["paediatrics|ped-diabetes-puberty"]],
    "prematurity-low-birth-weight": ["Prematurity and low birth weight", "paediatrics", 60, ["paediatrics|ped-preterm-lbw"]],
    "hypothyroidism-child": ["Congenital hypothyroidism", "paediatrics", 60, ["paediatrics|ped-thyroid-adrenal"]],
    "surgery-osce": ["OSCE and viva stations", "surgery", 160, ["surgery|sur-periop", "surgery|sur-wound-healing"]],
    "thyroid-swelling": ["Thyroid swelling", "surgery", 60, ["surgery|sur-thyroid"]],
    "breast-lump": ["Breast lump", "surgery", 60, ["surgery|sur-breast-benign", "surgery|sur-breast-cancer"]],
    "inguinal-hernia": ["Inguinal hernia", "surgery", 60, ["surgery|sur-hernia"]],
    "acute-appendicitis": ["Acute appendicitis", "surgery", 60, ["surgery|sur-appendix"]],
    "intestinal-obstruction": ["Intestinal obstruction", "surgery", 60, ["surgery|sur-obstruction"]],
    "peritonitis-perforation": ["Peritonitis and perforated peptic ulcer", "surgery", 60, ["surgery|sur-peritoneum", "surgery|sur-stomach"]],
    "cholelithiasis": ["Gallstones and cholecystitis", "surgery", 60, ["surgery|sur-gallbladder"]],
    "obstructive-jaundice": ["Obstructive jaundice", "surgery", 60, ["surgery|sur-bile-duct"]],
    "varicose-veins": ["Varicose veins", "surgery", 60, ["surgery|sur-venous"]],
    "peripheral-arterial-disease": ["Peripheral arterial disease and gangrene", "surgery", 60, ["surgery|sur-arterial"]],
    "leg-ulcer": ["Leg ulcer", "surgery", 60, ["surgery|sur-venous"]],
    "sinus-fistula-abscess": ["Abscess, sinus and fistula", "surgery", 60, ["surgery|sur-infections"]],
    "lymphadenopathy": ["Lymph node enlargement", "surgery", 60, ["surgery|sur-lymphatic", "surgery|sur-neck"]],
    "bph-urinary-retention": ["Benign prostatic hyperplasia", "surgery", 60, ["surgery|sur-prostate"]],
    "renal-calculus": ["Urinary calculus", "surgery", 60, ["surgery|sur-urolithiasis"]],
    "carcinoma-oesophagus": ["Carcinoma oesophagus", "surgery", 60, ["surgery|sur-oesophagus"]],
    "colorectal-carcinoma": ["Carcinoma colon and rectum", "surgery", 60, ["surgery|sur-colorectal-cancer"]],
    "anorectal-conditions": ["Haemorrhoids, fissure and fistula in ano", "surgery", 60, ["surgery|sur-anorectal"]],
    "acute-pancreatitis": ["Acute pancreatitis", "surgery", 60, ["surgery|sur-pancreas", "medicine|med-pancreatitis"]],
    "head-injury": ["Head injury", "surgery", 60, ["surgery|sur-head-injury"]],
    "salivary-gland-swelling": ["Salivary gland swelling", "surgery", 60, ["surgery|sur-salivary"]],
    "scrotal-swellings": ["Hydrocele and scrotal swellings", "surgery", 60, ["surgery|sur-testis"]],
    "gi-bleeding": ["Gastrointestinal bleeding", "surgery", 60, ["medicine|med-peptic-gi-bleed"]],
    "deep-vein-thrombosis": ["Deep vein thrombosis", "surgery", 60, ["surgery|sur-venous"]],
    "abdominal-trauma": ["Abdominal and chest trauma", "surgery", 60, ["surgery|sur-abdominal-trauma", "surgery|sur-chest-trauma"]],
    "burns": ["Burns", "surgery", 60, ["surgery|sur-burns"]],
    "carcinoma-stomach": ["Carcinoma stomach", "surgery", 60, ["surgery|sur-stomach"]],
    "neck-swellings": ["Neck swellings", "surgery", 60, ["surgery|sur-neck"]],
    "oral-cancer": ["Oral cavity cancer and ulcer", "surgery", 60, ["surgery|sur-oral"]],
    "cleft-lip-palate": ["Cleft lip and palate and congenital anomalies", "surgery", 60, ["surgery|sur-plastic"]]
  };

  var STUDY_KEY = "smd_study_days_v1", HABIT_KEY = "smd_clinix_habit_v1", KEEP_DAYS = 400;
  var NOTIF_BASE = 2147483200, NOTIF_DAYS = 7, NOTIF_EVE = 2147483210;

  function lsGet(k) { try { return G.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) G.localStorage.removeItem(k); else G.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function readJSON(k) { try { return JSON.parse(lsGet(k) || "null"); } catch (e) { return null; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function dayNum(ms, tz) { return Math.floor((ms - tz * 60000) / 864e5); }
  function today() { return dayNum(Date.now(), new Date().getTimezoneOffset()); }
  // clinix-flags.js loads with CliniX (lazy); before that, the same rule read directly: ?query, then the stored "1"/"0", then on.
  var QUERY = { smd_clinix_bridge: "clinixbridge", smd_clinix_habit: "clinixhabit" };
  function flag(k) {
    try {
      if (G.SMD_CLINIX_FLAGS && G.SMD_CLINIX_FLAGS.DEFS && G.SMD_CLINIX_FLAGS.DEFS[k]) return !!G.SMD_CLINIX_FLAGS.bool(k);
      var m = ((G.location && G.location.search) || "").match(new RegExp("[?&]" + QUERY[k] + "=([^&]+)")), v = m ? m[1] : lsGet(k);
      return v == null ? true : (v === "1" || v === "on" || v === "true");
    } catch (e) { return false; }
  }
  function cxOn() { try { return !!(G.CLINIX && G.CLINIX.isOn && G.CLINIX.isOn()); } catch (e) { return false; } }
  function bridgeOn() { return cxOn() && flag("smd_clinix_bridge"); }
  function habitOn() { return cxOn() && flag("smd_clinix_habit"); }

  /* ---------- the shared day log ---------- */
  var mem = null;
  function trim(o, t) { var out = {}; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k) && +k > t - KEEP_DAYS && o[k] > 0) out[k] = o[k]; return out; }
  function store() {
    if (mem) return mem;
    var s = readJSON(STUDY_KEY);
    if (!s || s.v !== 1) s = { v: 1, cx: {}, pn: {}, pf: [] };
    if (!s.cx) s.cx = {}; if (!s.pn) s.pn = {}; if (!s.pf) s.pf = [];
    // First run after this update: copy the PrepNucleus days once, so a PrepNucleus streak shows in CliniX at once.
    if (!s.seeded) { s.seeded = 1; var p = readJSON("smd_prep_v1"); if (p && p.days) copyPrep(s, p); lsSet(STUDY_KEY, JSON.stringify(s)); }
    return (mem = s);
  }
  function save() { if (mem) lsSet(STUDY_KEY, JSON.stringify(mem)); }
  function copyPrep(s, p) {
    var t = today();
    s.pn = trim(p.days || {}, t);
    s.pf = (p.frz && p.frz.used || []).filter(function (d) { return d > t - KEEP_DAYS; });
  }
  // Pure: the shared streak. days: [map, map, ...] of dayNum -> count; frozen: PrepNucleus streak-freeze days (links, not counted).
  function streakOf(days, frozen, t) {
    var on = function (d) { for (var i = 0; i < days.length; i++) if (days[i][d]) return true; return false; };
    var link = function (d) { return on(d) || (frozen && frozen.indexOf(d) >= 0); }, n = 0;
    for (var d = on(t) ? t : t - 1; link(d); d--) if (on(d)) n++;
    return n;
  }
  var STUDY = {
    today: today, dayNum: dayNum, _streakOf: streakOf,
    // src "clinix": one more study action today (a lesson, a station, a case, viva answers).
    mark: function (src, n) {
      if (src !== "clinix") return;
      var s = store(), t = today();
      s.cx[t] = (s.cx[t] || 0) + (n || 1);
      s.cx = trim(s.cx, t); save();
      try { RE.studied(); } catch (e) {}
    },
    // prep.js save(): mirror its days (answers per day) and freeze days. Cheap: only the day map is copied.
    prepSaved: function (p) {
      if (!p || !p.days) return;
      var s = store(), before = s.pn[today()] || 0;
      copyPrep(s, p); save();
      if (!before && s.pn[today()]) try { RE.studied(); } catch (e) {}
    },
    days: function (src) { var s = store(); return src === "prep" ? s.pn : s.cx; },
    count: function (src, d) { var m = STUDY.days(src); return m[d == null ? today() : d] || 0; },
    studied: function (d) { d = d == null ? today() : d; var s = store(); return !!(s.cx[d] || s.pn[d]); },
    streak: function (t) { var s = store(); return streakOf([s.cx, s.pn], s.pf, t == null ? today() : t); },
    // The last 7 days, oldest first: [{ d, cx, pn, on }].
    week: function (t) {
      var s = store(), out = []; t = t == null ? today() : t;
      for (var d = t - 6; d <= t; d++) out.push({ d: d, cx: s.cx[d] || 0, pn: s.pn[d] || 0, on: !!(s.cx[d] || s.pn[d]) });
      return out;
    },
    wipe: function () { mem = null; lsSet(STUDY_KEY, null); }
  };

  /* ---------- the topic map ---------- */
  var REV = null;
  function rev() {
    if (REV) return REV;
    REV = {};
    // A module listed FIRST by a topic belongs to that topic; otherwise the first topic that lists it at all.
    [0, 1].forEach(function (pass) {
      for (var id in TOPICS) {
        var ms = TOPICS[id][3];
        for (var i = 0; i < ms.length; i++) if ((pass === 0 ? i === 0 : true) && !REV[ms[i]]) REV[ms[i]] = id;
      }
    });
    return REV;
  }
  function topic(id) {
    var t = Object.prototype.hasOwnProperty.call(TOPICS, id) ? TOPICS[id] : null;
    if (!t) return null;
    return { id: id, title: t[0], system: t[1], minutes: t[2], modules: t[3].map(function (k) { var p = k.split("|"); return { subject: p[0], module: p[1] }; }) };
  }
  function forModule(s, m) { return (s && m && rev()[s + "|" + m]) || null; }

  /* ---------- CliniX hidden while PrepNucleus is up ---------- */
  var watch = null;
  function unhideWhenPrepCloses() {
    if (watch) { try { watch.disconnect(); } catch (e) {} watch = null; }
    var seen = false, started = Date.now();
    var check = function () {
      var p = null;
      try { p = G.document.getElementById("smdPrep"); } catch (e) {}
      if (p) { seen = true; return; }
      // PrepNucleus closed, or never managed to open (offline, load failed): bring CliniX back.
      if (seen || Date.now() - started > 9000) { stop(); try { if (G.CLINIX && G.CLINIX.away) G.CLINIX.away(false); } catch (e) {} }
    };
    var timer = G.setInterval(check, 1000);
    function stop() { G.clearInterval(timer); if (watch) { try { watch.disconnect(); } catch (e) {} watch = null; } }
    try { watch = new G.MutationObserver(check); watch.observe(G.document.body, { childList: true }); } catch (e) {}
  }
  function prepReady() { try { return !!(G.PREP && G.PREP.open && (!G.PREP_LOADER || G.PREP_LOADER.enabled())); } catch (e) { return false; } }

  // From CliniX: the topic's MCQs in PrepNucleus. Returns false when there is nothing to open.
  function openPrep(id) {
    var t = topic(id);
    if (!t || !t.modules.length || !prepReady()) return false;
    var m = t.modules[0], P = G.PREP;
    // CliniX was opened from PrepNucleus (it sits underneath): go back down to it, on this topic's module.
    if (P.isOpen && P.isOpen()) {
      try { if (P.goModule) P.goModule(m.subject, m.module); } catch (e) {}
      try { G.CLINIX.close(); } catch (e) {}
      return true;
    }
    try { if (G.CLINIX && G.CLINIX.away) G.CLINIX.away(true); } catch (e) {}
    unhideWhenPrepCloses();
    P.open({ subject: m.subject, module: m.module });
    return true;
  }
  // From PrepNucleus: the CliniX topic, over PrepNucleus. One Back returns to the question.
  function openTopic(id) {
    if (!bridgeOn() || !topic(id) || !G.CLINIX || !G.CLINIX.openTopic) return false;
    return G.CLINIX.openTopic(id, { closeOnBack: true });
  }

  var STETH = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3v6a4 4 0 0 0 8 0V3"/><path d="M10 13v2a5 5 0 0 0 10 0v-3"/><circle cx="20" cy="10" r="2"/></svg>';
  // The same glyph as the Learn more row's icon (prep.css masks --pn-lm-i in the accent colour).
  var STETH_MASK = "--pn-lm-i:url('data:image/svg+xml," + encodeURIComponent(STETH.replace(/currentColor/g, "black").replace(/ width="24" height="24"| aria-hidden="true"/g, "")).replace(/'/g, "%27") + "')";
  var BRIDGE = {
    TOPICS: TOPICS, topic: topic, forModule: forModule, on: bridgeOn, habitOn: habitOn,
    openPrep: openPrep, openTopic: openTopic,
    // The Learn more row under a PrepNucleus answer (prep.js lmGroup). it: the runner item (_s subject, _m module).
    prepRowHtml: function (it) {
      if (!bridgeOn() || !it) return "";
      var id = forModule(it._s, it._m), t = id && topic(id);
      if (!t) return "";
      return '<button type="button" class="pn-km-btn pn-cxb" data-act="cxb-topic" data-cx="' + esc(id) + '" style="' + STETH_MASK + '"><b>' + esc(t.title) + ' in CliniX</b><small>Clinical reasoning: history, examination and viva</small></button>';
    },
    // The CliniX row in PrepNucleus home's Practise group. row: prep.js row(act, icon, title, sub) (title and sub are HTML).
    prepHomeRow: function (row) {
      if (!bridgeOn() || typeof row !== "function") return "";
      var h = readJSON(HABIT_KEY), t = h && h.nx && topic(h.nx);
      return t ? row("cxb-open", STETH, "CliniX today: " + esc(t.title), "Learn it at the bedside, then practise")
        : row("cxb-open", STETH, "CliniX", "Clinical cases, OSCE and viva by system");
    },
    // prep.js onClick forwards cxb-* here. true when handled.
    act: function (a, el) {
      if (a === "cxb-topic") { var id = el && el.getAttribute("data-cx"); return !!(id && openTopic(id)); }
      if (a === "cxb-open") { if (!cxOn()) return false; try { if (G.CLINIX.away) G.CLINIX.away(false); G.CLINIX.open(); } catch (e) {} return true; }
      return false;
    },
    // PrepNucleus streak counts CliniX days through this (prep.js load() -> store.xdays).
    xdays: function () { return habitOn() ? store().cx : null; }
  };

  /* ---------- reminders ---------- */
  function native() { try { var C = G.Capacitor; return !!(C && (C.isNativePlatform ? C.isNativePlatform() : C.platform && C.platform !== "web")); } catch (e) { return false; } }
  function plug() { try { return native() && G.Capacitor.Plugins && G.Capacitor.Plugins.LocalNotifications || null; } catch (e) { return null; } }
  function call(p, m, a) { try { return Promise.resolve(p[m](a)); } catch (e) { return Promise.reject(e); } }
  function noop() {}
  function parseTime(s) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || "")); return m ? { h: Math.min(23, +m[1]), m: Math.min(59, +m[2]) } : null; }
  /* Pure: the notifications for the coming days. h: the habit store ({ rem: { on, t, eve }, txt: [[day, title, done]] }),
     streak: the shared streak, studied: studied today, now: ms. Returns [{ id, title, body, schedule: { at } , extra }]. */
  function plan(h, streak, studied, now) {
    var out = [], rem = h && h.rem, tm = rem && parseTime(rem.t);
    if (!rem || !rem.on || !tm) return out;
    var base = new Date(now), txt = {};
    (h.txt || []).forEach(function (e) { txt[e[0]] = e; });
    var t0 = dayNum(now, base.getTimezoneOffset());
    for (var i = 0; i < NOTIF_DAYS; i++) {
      var at = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i, tm.h, tm.m, 0, 0);
      if (at.getTime() <= now + 30000) continue;
      var e = txt[t0 + i];
      if (i === 0 && e && e[2]) continue;           // today's plan already done: no reminder for it
      var body = e && e[1] ? "Today in CliniX: " + e[1] + ", plus a quick review." : "Today in CliniX: one case, station or viva keeps your plan moving.";
      out.push({ id: NOTIF_BASE + i, title: "CliniX study plan", body: body, schedule: { at: at, allowWhileIdle: true }, extra: { route: "clinix" } });
    }
    if (rem.eve && streak > 0 && !studied) {
      var ev = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 21, 0, 0, 0);
      if (ev.getTime() > now + 30000) out.push({ id: NOTIF_EVE, title: "Your study streak", body: "You are on a " + streak + " day streak. Any lesson, station, viva or 10 MCQs today keeps it.", schedule: { at: ev, allowWhileIdle: true }, extra: { route: "clinix" } });
    }
    return out;
  }
  function allIds() { var ids = []; for (var i = 0; i < NOTIF_DAYS; i++) ids.push({ id: NOTIF_BASE + i }); ids.push({ id: NOTIF_EVE }); return ids; }
  var lastKey = "";
  var RE = {
    _plan: plan, IDS: allIds,
    available: function () { return !!plug(); },
    // Re-schedule from the stored habit state. Never asks for permission.
    sync: function (force) {
      var LN = plug(); if (!LN) return Promise.resolve(false);
      var h = readJSON(HABIT_KEY), list = habitOn() ? plan(h, STUDY.streak(), STUDY.studied(), Date.now()) : [];
      var key = JSON.stringify(list.map(function (n) { return [n.id, n.body, n.schedule.at.getTime()]; }));
      if (key === lastKey && !force) return Promise.resolve(true);
      return call(LN, "cancel", { notifications: allIds() }).catch(noop).then(function () {
        if (!list.length) { lastKey = key; return true; }
        return call(LN, "checkPermissions").then(function (r) {
          if (!r || r.display !== "granted") return false;
          return call(LN, "schedule", { notifications: list }).then(function () { lastKey = key; return true; });
        });
      }).catch(function () { return false; });
    },
    // The switch: asks for permission here, in context, and only here. Resolves "granted" | "denied" | "unavailable".
    ask: function () {
      var LN = plug(); if (!LN) return Promise.resolve("unavailable");
      return call(LN, "checkPermissions").then(function (r) {
        var d = r && r.display;
        return d === "granted" || d === "denied" ? d : call(LN, "requestPermissions").then(function (q) { return (q && q.display) || "denied"; });
      }).catch(function () { return "denied"; });
    },
    permission: function () { var LN = plug(); if (!LN) return Promise.resolve("unavailable"); return call(LN, "checkPermissions").then(function (r) { return (r && r.display) || "prompt"; }, function () { return "prompt"; }); },
    // Studied today: today's evening streak reminder is no longer needed.
    studied: function () { G.setTimeout(function () { RE.sync(); }, 0); }
  };
  BRIDGE.reminders = RE;

  /* Sign-out: the day log is per person, like the CliniX progress keys. */
  if (G.addEventListener) ["smd:signout", "smd-signout", "signout", "smd:logout"].forEach(function (ev) {
    try { G.addEventListener(ev, function () { STUDY.wipe(); try { var LN = plug(); if (LN) call(LN, "cancel", { notifications: allIds() }).catch(noop); } catch (e) {} }); } catch (e) {}
  });
  // At launch (after the first paint): roll the reminder window forward.
  try { if (G.setTimeout && G.document) G.setTimeout(function () { if (habitOn()) RE.sync(); }, 5000); } catch (e) {}

  G.SMD_STUDY = STUDY;
  G.SMD_CX_BRIDGE = BRIDGE;
  if (typeof module !== "undefined" && module.exports) module.exports = { STUDY: STUDY, BRIDGE: BRIDGE };
})(typeof window !== "undefined" ? window : globalThis);
