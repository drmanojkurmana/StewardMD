/* PrepNucleus first open, v2 (prep-ob2.js, owner 2026-12-05). window.PREP_OB2. ES5.
   The owner's mobile prototype (prepnucleus-onboarding-mobile.html/.js), screen for screen: its header (back, progress
   track, "n / 9", Skip), copy, choices and order:
     0 hook + who are you  1 specialty  2 group (+ SS target)  3 what trips you up  4 minutes (5/10/20)  5 why PrepNucleus
     (owner addition: what it offers that other PG / MCQ apps do not)  6 plan (18%)  7 first question  8 habit time
     9 finish (Start Day 1, confetti, Restart).
   Owner changes on top of it: PrepNucleus theme colours instead of the prototype's green (prep-ob2.css); the PrepNucleus logo with "NEET PG · NEET SS · USMLE · PLAB · MRCP" under it; the first
   question is a real bank question from the subject matching the specialty and grade picked (not one fixed oncology
   question for every PG). The prototype's em-dashes are written as ":" or "·" (house rule: no em-dash in app text).
   Runs the first time anyone opens PrepNucleus (store without pl.ob2 and with no answers). Flag smd_prep_ob2: default ON;
   "0" (or ?prepob2=0) brings back the old four-step plan onboarding in prep-plan.js. prep-plan.js forwards data-act
   "p-o2-*" here and asks back() first. Pure helpers under node. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  /* ================= pure ================= */
  var N = 10;
  var STREAMS = [
    { id: "mbbs", v: "MBBS Student", ic: "🎓", label: "MBBS Student", sub: "Prof / Final year / Earlier · Building concepts + PG prep", pg: false },
    { id: "intern", v: "Intern", ic: "🏥", label: "Intern", sub: "On duty, short on time · NEET PG / INI-CET focused", pg: false },
    { id: "pg", v: "PG Resident", ic: "🩺", label: "PG Resident: MD / MS / DNB", sub: "In residency · Aiming for SS / FNB next", pg: true },
    { id: "post", v: "Post-PG / Practising", ic: "👨‍⚕️", label: "Post-PG / Practising Doctor", sub: "Finished PG · SS, fellowship or staying updated", pg: true }
  ];
  // The twelve specialties (+ Still exploring before PG). mbbs: the MBBS subject; group: the NEET-SS group of the PG
  // degree (prep/ss-groups.json); ss: the degree's own general SS subject.
  var SPECS = [
    { id: "medicine", label: "General Medicine", mbbs: "medicine", group: "medical", ss: "ss-general-medicine" },
    { id: "surgery", label: "General Surgery", mbbs: "surgery", group: "surgical", ss: "ss-general-surgery" },
    { id: "paediatrics", label: "Paediatrics", mbbs: "paediatrics", group: "paediatric" },
    { id: "obg", label: "Obstetrics & Gynaecology", mbbs: "obstetrics-gynaecology", group: "obs-gynae" },
    { id: "orthopaedics", label: "Orthopaedics", mbbs: "orthopaedics", group: "orthopaedics" },
    { id: "radiology", label: "Radiology", mbbs: "radiology", group: "radio-diagnosis", ss: "ss-radiology" },
    { id: "anaesthesia", label: "Anaesthesia", mbbs: "anaesthesia", group: "anaesthesiology" },
    { id: "ophthalmology", label: "Ophthalmology", mbbs: "ophthalmology" },
    { id: "psychiatry", label: "Psychiatry", mbbs: "psychiatry", group: "psychiatry" },
    { id: "dermatology", label: "Dermatology", mbbs: "dermatology" },
    { id: "ent", label: "ENT", mbbs: "ent", group: "ent" },
    { id: "emergency", label: "Emergency Medicine", mbbs: "medicine", group: "critical-care" },
    { id: "explore", label: "Still exploring", mbbs: null, ugOnly: true }
  ];
  // v: the group as the route line and plan title name it. exam: the plan exam (prep-plan.js EXAM_CHOICES id).
  var PG_GROUPS = [
    { id: "neet-ss", v: "NEET SS", ic: "🎯", label: "NEET SS", sub: "DM / MCh · PYQ-weighted, your SS group", exam: "neet-ss" },
    { id: "ini-ss", v: "INI-SS", ic: "🏥", label: "INI-SS", sub: "AIIMS / INI pattern · Concept-heavy", exam: "ini-ss" },
    { id: "both-ss", v: "Both: NEET SS + INI-SS", ic: "⚖️", label: "Both: NEET SS + INI-SS", sub: "Dual pattern · NEET PYQs + INI concepts", exam: "neet-ss" },
    { id: "drnb", v: "DrNB / FNB", ic: "📜", label: "DrNB / FNB", sub: "Post-MD super-specialty / fellowship route", exam: "neet-ss" },
    { id: "upd", v: "Just staying updated", ic: "📚", label: "Just staying updated", sub: "Latest guidelines, no exam pressure", exam: "neet-ss" }
  ];
  var UG_GROUPS = [
    { id: "neet-pg", v: "NEET PG", ic: "🎯", label: "NEET PG", sub: "All-India PG entrance · 19 subjects, PYQ-weighted", exam: "neet-pg" },
    { id: "ini-cet", v: "INI-CET", ic: "🏥", label: "INI-CET", sub: "AIIMS / PGI / JIPMER · Concept & image-heavy", exam: "ini-cet" },
    { id: "both-pg", v: "Both: NEET PG + INI-CET", ic: "⚖️", label: "Both: NEET PG + INI-CET", sub: "Dual pattern · One plan, both exams", exam: "neet-pg" },
    { id: "intl", v: "International", ic: "🌍", label: "International: USMLE / PLAB / AMC", sub: "USMLE Step 1 / 2 CK · PLAB · AMC pathways", exam: "usmle-step1" }
  ];
  // The SS targets per specialty, with the bank subject each maps to (null: no bank subject yet).
  var TARGET_ID = {
    "Medical Oncology": "ss-medical-oncology", "Cardiology": "ss-cardiology", "Gastroenterology": "ss-gastroenterology", "Nephrology": "ss-nephrology",
    "Neurology": "ss-neurology", "Endocrinology": "ss-endocrinology", "Clinical Haematology": "ss-haematology", "Rheumatology": "ss-rheumatology-immunology",
    "Surgical Oncology": "ss-surgical-oncology", "GI Surgery": "ss-surgical-gastroenterology", "Urology": "ss-urology", "Neurosurgery": "ss-neurosurgery",
    "CTVS": "ss-ctvs", "Plastic Surgery": "ss-plastic-surgery", "Paediatric Surgery": "ss-paediatric-surgery", "Neonatology": "ss-neonatology",
    "Paediatric Cardiology": "ss-paediatric-cardiology", "Paediatric Neurology": "ss-paediatric-neurology", "Paediatric Critical Care": "ss-paediatric-critical-care",
    "Gynaecologic Oncology": "ss-gynaecological-oncology", "Reproductive Medicine": "ss-reproductive-medicine", "Fetal Medicine": null, "Medical Genetics": "ss-medical-genetics", "Head and Neck Oncology": "ss-head-neck-oncology",
    "HPB Surgery": "ss-hpb-surgery", "Thoracic Surgery": "ss-thoracic-surgery", "Paediatric CTVS": "ss-paediatric-ctvs", "Endocrine Surgery": "ss-endocrine-surgery", "Paediatric Hemato Oncology": "ss-paediatric-hemato-oncology"
  };
  function ssTargets(spec) {
    if (spec === "medicine") return ["Medical Oncology", "Cardiology", "Gastroenterology", "Nephrology", "Neurology", "Endocrinology", "Clinical Haematology", "Rheumatology", "Medical Genetics"];
    if (spec === "surgery") return ["Surgical Oncology", "GI Surgery", "Urology", "Neurosurgery", "CTVS", "Plastic Surgery", "Paediatric Surgery", "HPB Surgery", "Thoracic Surgery", "Endocrine Surgery", "Head and Neck Oncology", "Paediatric CTVS"];
    if (spec === "paediatrics") return ["Neonatology", "Paediatric Cardiology", "Paediatric Neurology", "Paediatric Critical Care", "Paediatric Hemato Oncology", "Medical Genetics"];
    if (spec === "ent") return ["Head and Neck Oncology"];
    if (spec === "obg") return ["Gynaecologic Oncology", "Reproductive Medicine", "Fetal Medicine"];
    return ["Medical Oncology", "Surgical Oncology", "Cardiology", "Neurosurgery", "Urology", "Neonatology"];
  }
  var PG_PAINS = ["Guidelines keep changing", "I forget what I read", "No time between duties", "PYQs feel random", "No structured plan"];
  var UG_PAINS = ["Concepts don't stick", "I forget what I read", "No time with classes / duty", "PYQs feel random", "No structured plan"];
  var MINS = [5, 10, 20];
  // The "why PrepNucleus" screen (owner 2026-12-05): only what the app does today (each row names its module). [emoji, title, line, icon]
  var WHY = [
    ["\uD83D\uDD2C", "Nucleus360", "One topic, A to Z, as MCQs in chapter order. A coverage meter and a one-page revision list at the end.", "hub"], // prep-nucleus360.js
    ["\uD83E\uDDE0", "IQoach", "Tap how sure you were. See what you really know and what you were only guessing.", "brain"], // prep-coach.js
    ["\uD83D\uDD12", "Focus timer that locks apps", "Timer or Pomodoro that blocks distracting apps until your session ends.", "lock"], // prep-focus.js + SmdFocus
    ["\u2694\uFE0F", "Boss battles", "20 hard questions, 3 lives, one boss for every subject in your plan.", "bolt"], // prep-play.js
    ["\uD83D\uDD14", "We remind you", "Nudges worked out from your own progress: revision due, weak topics, your streak. Never spam.", "bell"], // prep-nudges.js
    ["\uD83D\uDDD3\uFE0F", "ReWise", "A revision timetable that tells you what to read and practise each day, with grand tests.", "clock"], // prep-timetable.js
    ["\uD83D\uDCDC", "Previous year papers", "PYQs in your exam's pattern, tagged by topic.", "note"], // prep-pyq.js
    ["\uD83C\uDCCF", "Spaced flashcards", "Cards that come back just before you would forget them.", "copy"], // prep-cards.js (FSRS)
    ["\uD83C\uDFA7", "Lessons that read aloud", "Short chapter lessons, one visual, 3 quick questions. Listen offline.", "play"], // prep-lessons.js + prep-voice.js
    ["\uD83D\uDCAC", "Ask MaiK", "\u201CWhy is B wrong?\u201D on every answer, even offline with MaiK on your phone.", "ai"], // prep-ask.js + prep-teacher.js
    ["\uD83D\uDCF1", "PrepReels", "Swipe through questions, pearls and images when you have two minutes.", "device"], // prep-medigram.js
    ["\uD83C\uDFC6", "Arena", "Challenge friends, climb your college board, study in groups.", "award"], // prep-arena.js + prep-social.js
    ["\uD83E\uDE7B", "Spot diagnosis of the day", "One image, 10 seconds, the same for everyone.", "xray"] // prep-play.js
  ];
  // [reminder HH:MM, label, the time as "See you X tomorrow" says it]
  var TIMES = [["07:00", "🌅 Before rounds · 7 AM", "7 AM"], ["13:00", "☕ After OPD · 1 PM", "1 PM"], ["21:00", "🌙 After dinner · 9 PM", "9 PM"], ["23:00", "🌃 Night owl · 11 PM", "11 PM"]];

  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function streamOf(id) { return find(STREAMS, id); }
  function isPg(c) { var s = streamOf(c && c.stream); return !!(s && s.pg); }
  function specsFor(c) { var pg = isPg(c); return SPECS.filter(function (s) { return !(pg && s.ugOnly); }); }
  function groupsFor(c) { return isPg(c) ? PG_GROUPS : UG_GROUPS; }
  function groupOf(c) { return find(groupsFor(c), c && c.group); }
  // The SS target is asked for a PG on a group with "SS" in it (NEET SS, INI-SS, both).
  function showTarget(c) { var g = groupOf(c); return isPg(c) && !!(g && g.v.indexOf("SS") >= 0); }
  function painsFor(c) { return isPg(c) ? PG_PAINS : UG_PAINS; }
  function timeOf(c) { for (var i = 0; i < TIMES.length; i++) if (TIMES[i][1] === (c && c.time)) return TIMES[i]; return null; }
  // The plan exam id. International: USMLE Step 2 CK for interns, Step 1 otherwise. Skipped: NEET-SS for PGs, NEET-PG.
  function examId(c) {
    var g = groupOf(c);
    if (!g) return isPg(c) ? "neet-ss" : "neet-pg";
    if (g.id === "intl" && c.stream === "intern") return "usmle-step2-ck";
    return g.exam;
  }
  function targetId(c) { return c && c.target && TARGET_ID.hasOwnProperty(c.target) ? TARGET_ID[c.target] : null; }
  // The NEET-SS group: the one holding the target's subject, else the specialty's, else medical.
  function ssGroup(c, groups) {
    var tid = targetId(c), hit = null;
    if (tid) (groups || []).forEach(function (g) { if (!hit && (g.subjects || []).indexOf(tid) >= 0) hit = g.id; });
    if (hit) return hit;
    var s = find(SPECS, c && c.spec); return (s && s.group) || "medical";
  }
  // Continue is enabled (Skip always moves on).
  function canNext(step, c) {
    if (step === 0) return !!c.stream;
    if (step === 1) return !!c.spec;
    if (step === 2) return !!(c.group && (!showTarget(c) || c.target));
    if (step === 3) return !!(c.pain && c.pain.length);
    if (step === 7) return c.answered != null;
    if (step === 8) return !!c.time;
    return true;
  }
  /* The subjects the first question is drawn from, best first, by specialty and grade. MBBS-level exams: the specialty's
     MBBS subject, then Medicine. Super-specialty exams: the SS target, the degree's general SS subject, the group's
     subjects, then the MBBS subject. */
  function questionSubjects(c, groups) {
    var ex = examId(c), s = find(SPECS, c.spec) || {}, out = [];
    var add = function (x) { if (x && out.indexOf(x) < 0) out.push(x); };
    if (ex === "neet-ss" || ex === "ini-ss") {
      add(targetId(c)); add(s.ss);
      var gid = ssGroup(c, groups);
      (groups || []).forEach(function (g) { if (g.id === gid) (g.subjects || []).forEach(function (sid) { if (sid !== "ss-biostatistics") add(sid); }); });
      add(s.mbbs); add("medicine");
      return out;
    }
    add(s.mbbs); add("medicine");
    return out;
  }
  // A winnable first question: id, 4 options, no figure; easier first (d 1 or 2); stable for a seed.
  function pickQuestion(items, seed) {
    var ok = (items || []).filter(function (it) {
      return it && it.id && it.o && it.o.length === 4 && typeof it.a === "number" && !(it.img && it.img.length) && !it._py &&
        String(it.q || "").length < 420 && !/\b(image|shown|figure|photograph|picture|x-?ray below|graph|ecg below|table below)\b/i.test(it.q || "");
    });
    if (!ok.length) return null;
    var easy = ok.filter(function (it) { return it.d === 1 || it.d === 2 || it.d == null; });
    var pool = easy.length ? easy : ok;
    pool.sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    return pool[(seed >>> 0) % pool.length];
  }
  function perDay(m) { return m === 5 ? "4 questions + 1 story" : m === 10 ? "8 questions + 1 story" : "16 questions + 2 stories"; }
  function routeLabel(c) {
    var s = streamOf(c.stream), sp = find(SPECS, c.spec), g = groupOf(c), out = s ? s.v : "";
    if (sp) out += " · " + sp.label; if (g) out += " · " + g.v; if (c.target) out += " · " + c.target;
    return out;
  }
  // The Week 1 line. The oncology line only for an oncology target (owner: not oncology for all).
  function planContent(c) {
    var sp = find(SPECS, c.spec), tg = c.target ? c.target + " " : "";
    if (!isPg(c)) return "19-subject foundations in your group's pattern, high-yield PYQs, clinical vignettes and image-based questions: starting with " + (sp && sp.id !== "explore" ? sp.label + "-weighted topics" : "your weakest subjects") + ".";
    if (c.spec === "surgery") return "Surgical oncology & GI surgery pathways, operative decision-making, " + tg + "SS PYQs and guideline updates: in your group's pattern.";
    if (/Oncology/.test(c.target || "")) return "Thymoma & NSCLC updates (NCCN v1.2027), " + tg + "story-first revision, high-yield SS PYQs: in your group's pattern.";
    return (sp ? sp.label + " guideline updates" : "Guideline updates") + ", " + tg + "story-first revision, high-yield SS PYQs: in your group's pattern.";
  }
  function planTitle(c) { var g = groupOf(c); return g ? g.v.split(":")[0].split("+")[0].trim() : "Your"; }
  function needs(store) {
    if (!store) return true;
    if (store.pl && store.pl.ob2) return false;
    return !(store.mod && Object.keys(store.mod).some(function (k) { return (store.mod[k] && store.mod[k].t) > 0; }));
  }
  // Settings for prep-plan.js apply().
  function planOf(c, groups) {
    var ex = examId(c), t = timeOf(c);
    var out = { exam: ex, date: null, min: MINS.indexOf(c.mins) >= 0 ? c.mins : 10, rem: t ? t[0] : null };
    if (ex === "neet-ss") out.group = ssGroup(c, groups);
    if (ex === "ini-ss") { var s = find(SPECS, c.spec) || {}; out.subject = targetId(c) || s.ss || null; }
    return out;
  }
  // A line icon from the app's set (owner 2026-12-05, iPad: three rows showed an empty tile); the emoji only if the set is missing.
  function whyIcon(w) { try { var I = typeof window !== "undefined" && window.ICONS; if (I && I.has && I.has(w[3])) return I.get(w[3]); } catch (e) {} return w[0]; }
  var PURE = { N: N, WHY: WHY, STREAMS: STREAMS, SPECS: SPECS, PG_GROUPS: PG_GROUPS, UG_GROUPS: UG_GROUPS, TARGET_ID: TARGET_ID, MINS: MINS, TIMES: TIMES,
    PG_PAINS: PG_PAINS, UG_PAINS: UG_PAINS, ssTargets: ssTargets, isPg: isPg, specsFor: specsFor, groupsFor: groupsFor, painsFor: painsFor,
    showTarget: showTarget, examId: examId, targetId: targetId, ssGroup: ssGroup, canNext: canNext, questionSubjects: questionSubjects,
    pickQuestion: pickQuestion, perDay: perDay, routeLabel: routeLabel, planContent: planContent, planTitle: planTitle, needs: needs, planOf: planOf };
  if (NODE) { module.exports = PURE; return; }

  /* ================= app ================= */
  function on() {
    try {
      var q = (G.location.search.match(/[?&]prepob2=([^&]+)/) || [])[1];
      if (q != null) return !(q === "0" || q === "off" || q === "false");
      return G.localStorage.getItem("smd_prep_ob2") !== "0";
    } catch (e) { return true; }
  }
  var H = null, O = null;
  function groups() { return (G.PREP_SS_GROUPS && G.PREP_SS_GROUPS.groups) || []; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function subjName(sid) { try { var sb = H.subjectById(sid); if (sb) return H.tx(sb.name); } catch (e) {} return sid; }
  function choice(act, v, sel, ic, t, s) {
    return '<button type="button" class="choice' + (sel ? " sel" : "") + '" role="radio" aria-checked="' + sel + '" data-act="' + act + '" data-v="' + esc(v) + '">' +
      (ic ? '<span class="ic" aria-hidden="true">' + ic + "</span>" : "") + '<span class="o2-ct"><b' + (ic ? "" : ' class="o2-tb"') + ">" + esc(t) + "</b>" + (s ? '<span class="o2-cs">' + esc(s) + "</span>" : "") +
      '</span><span class="check" aria-hidden="true">' + (sel ? "✓" : "") + "</span></button>";
  }
  function chip(act, v, sel, label, multi) { return '<button type="button" class="chip' + (sel ? " sel" : "") + '" ' + (multi ? 'aria-pressed="' + sel + '"' : 'role="radio" aria-checked="' + sel + '"') + ' data-act="' + act + '" data-v="' + esc(v) + '">' + esc(label) + "</button>"; }
  function btn(label, enabled, act, id) { return '<button type="button" class="btn"' + (id ? ' id="' + id + '"' : "") + ' data-act="' + (act || "p-o2-next") + '"' + (enabled ? "" : " disabled") + ">" + label + "</button>"; }
  function page(body, focus) {
    var i = O.i;
    H.paint('<div class="o2-head progress-head"><button type="button" class="back" data-act="p-o2-back" aria-label="Back"' + (i === 0 ? ' style="opacity:.35"' : "") + '>‹</button>' +
      '<div class="track" role="progressbar" aria-valuemin="1" aria-valuemax="' + N + '" aria-valuenow="' + (i + 1) + '" aria-label="Setup progress"><div class="fill" style="width:' + ((i + 1) / N * 100) + '%"></div></div><div class="stepcount">' + (i + 1) + " / " + N + "</div>" +
      '<button type="button" class="skip" data-act="p-o2-skip"' + (i === N - 1 ? ' style="visibility:hidden"' : "") + ">Skip</button></div>" +
      '<div class="pn-body o2-app"><div class="screen-body o2-s' + i + '">' + body + "</div></div>" +
      '<div class="confetti" id="o2Confetti" aria-hidden="true"></div>', focus || "#o2Q");
  }
  function h2(html, cls) { return '<h2 id="o2Q" tabindex="-1"' + (cls ? ' class="' + cls + '"' : "") + ">" + html + "</h2>"; }

  function render() {
    var c = O.c, i = O.i, st = streamOf(c.stream);
    if (i === 0) return page(
      '<div class="app-lockup"><img class="o2-lg o2-lg-l" src="/prep/art/logo-ob-light-240.webp" alt="" width="38" height="38"><img class="o2-lg o2-lg-d" src="/prep/art/logo-ob-dark-240.webp" alt="" width="38" height="38"><div><b>PrepNucleus</b><span>NEET PG · NEET SS · USMLE · PLAB · MRCP</span></div></div>' +
      h2("Your seat,<br><em>in 10 min a day.</em>") +
      '<p class="sub">MBBS, Intern or PG: PrepNucleus has a stream for each of you. Tell us who you are first, and we\'ll build the plan for <b>your</b> specialty and <b>your</b> group. Not a generic one.</p>' +
      '<img class="mascot" src="/prep/art/ob-mascot-336.webp" alt="PrepNucleus mascot: a friendly young doctor waving with a textbook" width="160" height="160">' +
      '<div class="social"><blockquote>“Ten focused minutes a day, planned for your stream and your specialty.”<br><b>StewardMD AI</b></blockquote></div>' +
      '<p class="sub" style="margin-top:16px"><b>First: who are you?</b></p>' +
      '<div class="choices" role="radiogroup" aria-label="Who are you">' + STREAMS.map(function (s) { return choice("p-o2-stream", s.id, c.stream === s.id, s.ic, s.label, s.sub); }).join("") + "</div>" +
      '<div class="cta" data-key="o2-cta">' + btn("Continue →", canNext(0, c)) + '<p class="micro">' + (st ? "You're in the " + esc(st.v) + " stream. Next: your specialty." : "Pick one: you can change it later") + "</p></div>");
    if (i === 1) {
      var early = !isPg(c), sp = find(SPECS, c.spec);
      return page('<span class="kicker">Step 2 · Your specialty</span>' + h2(early ? "Which specialty are you<br><em>leaning towards?</em>" : "What's your<br><em>PG specialty?</em>") +
        '<p class="sub">' + (early ? "No commitment: this just weights your subjects and stories. Not sure yet is a valid answer." : "We'll tune every question, story and guideline update to this specialty.") + "</p>" +
        '<div class="chips" role="radiogroup" aria-label="Specialty">' + specsFor(c).map(function (s) { return chip("p-o2-spec", s.id, c.spec === s.id, s.label); }).join("") + "</div>" +
        (sp ? '<div class="note"><b>' + esc(sp.label) + ".</b> " + (early ? "Weighted in from Week 1: change it anytime." : "Locked as your stream's specialty. Next: your exam group.") + "</div>" : "") +
        '<div class="cta" data-key="o2-cta">' + btn("Continue →", canNext(1, c)) + '<p class="micro">One specialty = a sharper plan</p></div>');
    }
    if (i === 2) {
      var tg = showTarget(c);
      return page('<span class="kicker">Step 3 · Your group</span>' + h2("Now,<br><em>which group?</em>") +
        '<p class="sub">' + (isPg(c) ? "SS, INI-SS, both, FNB: whatever yours is. Pattern changes the plan: INI rewards concepts, NEET rewards PYQs." : "PG, INI-CET, both, or international: whatever yours is. Pattern changes the plan, not just the label.") + "</p>" +
        '<div class="choices" role="radiogroup" aria-label="Exam group">' + groupsFor(c).map(function (g) { return choice("p-o2-group", g.id, c.group === g.id, g.ic, g.label, g.sub); }).join("") + "</div>" +
        (tg ? '<p class="sub" style="margin-top:16px"><b>Your SS target?</b> Tap one: this is your DM / MCh aim.</p><div class="chips" style="margin-top:10px" role="radiogroup" aria-label="SS target">' +
          ssTargets(c.spec).map(function (t) { return chip("p-o2-target", t, c.target === t, t); }).join("") + "</div>" : "") +
        '<div class="cta" data-key="o2-cta">' + btn("Continue →", canNext(2, c)) + '<p class="micro">' + (c.group ? esc(routeLabel(c)) : "Pick your group: SS, INI, whatever it is") + "</p></div>");
    }
    if (i === 3) return page('<span class="kicker">Step 4 · Honest moment</span>' + h2("What trips you up<br><em>the most?</em>") +
      '<p class="sub">Tap all that apply. Your plan will attack these first: not generic chapters.</p>' +
      '<div class="chips">' + painsFor(c).map(function (p) { return chip("p-o2-pain", p, c.pain.indexOf(p) >= 0, p, true); }).join("") + "</div>" +
      '<div class="note">' + (c.pain.length ? "<b>Heard.</b> Your Week 1 will start with " + esc(c.pain[0].toLowerCase()) + ": fixed first." : "Most learners pick 2–3. It helps us prioritise Week 1.") + "</div>" +
      '<div class="cta" data-key="o2-cta">' + btn("That's me: continue →", canNext(3, c)) + "</div>");
    if (i === 5) return page('<span class="kicker">Step 6 · Why PrepNucleus</span>' + h2("Not another<br><em>MCQ bank.</em>") +
      '<p class="sub">Most prep apps hand you questions. PrepNucleus plans your day, coaches how you think, keeps your phone out of the way and brings you back tomorrow.</p>' +
      '<ul class="o2-why">' + WHY.map(function (w) { return '<li><span class="ic" aria-hidden="true">' + whyIcon(w) + "</span><span><b>" + esc(w[1]) + "</b><span>" + esc(w[2]) + "</span></span></li>"; }).join("") + "</ul>" +
      '<div class="cta" data-key="o2-cta">' + btn("See my plan \u2192", true) + '<p class="micro">All in one app, built for doctors on duty</p></div>');
    if (i === 4) return page('<span class="kicker">Step 5 · Keep it doable</span>' + h2("How much can you<br><em>really do daily?</em>") +
      '<p class="sub">Be honest, not heroic. A plan you finish daily beats a plan you quit on Day 3.</p>' +
      '<div class="timegrid" role="radiogroup" aria-label="Minutes a day">' + MINS.map(function (m) {
        return '<button type="button" class="timecard' + (c.mins === m ? " sel" : "") + '" role="radio" aria-checked="' + (c.mins === m) + '" data-act="p-o2-min" data-v="' + m + '"><b>' + m + "</b><span>min / day</span>" + (m === 10 ? '<span class="tag">Most popular</span>' : "") + "</button>";
      }).join("") + "</div>" +
      '<p class="note-line">At <b>' + c.mins + " min/day</b> that's about <b>" + perDay(c.mins) + "</b>, and roughly <b>" + (c.mins * 30) + " minutes</b> this month.</p>" +
      '<div class="cta" data-key="o2-cta">' + btn("Lock my " + c.mins + "-minute goal →", true) + '<p class="micro">You can change this anytime in Settings</p></div>');
    if (i === 6) return page('<span class="kicker">Step 7 · Your plan</span>' + h2(esc(planTitle(c)) + " plan,<br><em>ready.</em>") +
      '<p class="sub">' + esc(routeLabel(c)) + " · " + c.mins + " min/day. Built from your stream, specialty and group: not a template.</p>" +
      '<div class="plan"><h4>Week 1: Foundations that score</h4><p>' + (c.pain[0] ? "Starting with: " + esc(c.pain[0]) + " · " : "") + esc(planContent(c)) + '</p><div class="planbar"><i></i></div><p class="plan-done">18% already done: you just built this plan ✓</p></div>' +
      '<div class="week" aria-hidden="true">' + ["M", "T", "W", "T", "F", "S", "S"].map(function (d, k) { return '<div class="day' + (k === 0 ? " today" : "") + '"><i>' + (k === 0 ? "1" : "") + "</i>" + d + "</div>"; }).join("") + "</div>" +
      '<div class="cta" data-key="o2-cta">' + btn("Try my first question →", true) + '<p class="micro">30 seconds · From your group · See how PrepNucleus teaches</p></div>');
    if (i === 7) return question();
    if (i === 8) return page('<span class="kicker">Final step · Make it a habit</span>' + h2("When will your<br><em>" + c.mins + " minutes happen?</em>") +
      '<p class="sub">Anchor it to a moment you already have. We\'ll nudge you only then: never spam.</p>' +
      '<div class="choices" role="radiogroup" aria-label="Reminder time">' + TIMES.map(function (x) { return choice("p-o2-time", x[1], c.time === x[1], "", x[1], ""); }).join("") + "</div>" +
      '<div class="cta" data-key="o2-cta">' + btn(c.time ? "See my Day 1 →" : "Pick a time to finish", canNext(8, c)) + '<p class="micro">Notification is optional: Skip anytime</p></div>');
    var t = timeOf(c);
    return page('<span class="kicker">You\'re in</span>' + h2("Day 1 done.<br><em>See you tomorrow.</em>") +
      '<p class="sub">Your plan, streak and first win are saved.</p>' +
      '<div class="streak"><b>🔥 1</b><div><b class="o2-sb">Day 1 done. See you ' + (t ? esc(t[2]) : "tomorrow") + '.</b><div class="streak-sub">' + esc(routeLabel(c)) + " · " + c.mins + " min/day" + (c.answered ? " · First question correct ✓" : "") + "</div></div></div>" +
      '<div class="note"><b>Your plan:</b> ' + esc(planContent(c)) + "</div>" +
      '<div class="cta" data-key="o2-cta">' + btn(O.done ? "You're in ✓: see you tomorrow" : "Start Day 1: I'm in ✓", !O.done, "p-o2-start", "o2Finish") +
      '<button type="button" class="btn secondary" data-act="p-o2-restart">↺ Restart: try another stream</button><p class="micro">PrepNucleus · Stream → Specialty → Group</p></div>');
  }

  /* ---------- the first question: a real one from their specialty and grade ---------- */
  function question() {
    var c = O.c, Q = O.q, g = groupOf(c);
    var kick = '<span class="kicker">Step 8 · Your first win · ' + esc(g ? g.v : "Your group") + "</span>";
    if (!Q || Q.loading) return page(kick + h2("Finding a question from <em>" + esc((Q && Q.subjName) || "your subjects") + "</em>…", "q-head") + '<p class="sub" role="status">Loading…</p><div class="cta">' + btn("Answer to continue", false) + "</div>");
    if (!Q.it) return page(kick + h2("Your first question <em>needs a connection.</em>", "q-head") + '<p class="sub">It will be waiting in Today\'s plan. Your plan is saved.</p><div class="cta">' + btn("Finish setup →", true) + "</div>");
    var it = Q.it, done = c.answered != null;
    var opts = it.o.map(function (o, k) {
      var ok = done && k === it.a;
      return '<button type="button" class="qopt' + (ok ? " correct" : "") + '" data-act="p-o2-ans" data-v="' + k + '"' + (done ? ' aria-disabled="true"' : "") + ">" + "ABCD".charAt(k) + ". " + esc(o) + (ok ? " ✓" : "") + "</button>";
    }).join("");
    var exp = String(it.exp || "").replace(/<[^>]+>/g, " ").replace(/\[\[|\]\]/g, "").replace(/\u2014/g, ":").replace(/\s+/g, " ").trim();
    if (exp.length > 520) exp = exp.slice(0, 520).replace(/\s+\S*$/, "") + "…";
    page(kick + h2(esc(it.q), "q-head") + '<div class="qopts" data-key="o2-qopts">' + opts + "</div>" +
      '<div data-key="o2-explain" class="explain' + (done ? " show" : "") + '" role="status">' + (done ? "<b>" + (c.answered ? "🎉 Correct: " : "Not quite: ") + "it's " + "ABCD".charAt(it.a) + ".</b> " + esc(exp) + ' <span class="o2-from">From ' + esc(Q.subjName) + "</span>" : "") + "</div>" +
      (done ? '<div class="streak" data-key="o2-streak"><b>🔥 1</b><div><b class="o2-sb">Day 1 streak started</b><div class="streak-sub">One question down, from your own group. That feeling? That\'s the whole app.</div></div></div>' : "") +
      '<div class="cta" data-key="o2-cta">' + btn(done ? "Finish setup →" : "Answer to continue", done) + "</div>", done ? ".explain" : "#o2Q");
  }
  function loadQuestion() {
    var c = O.c, subs = questionSubjects(c, groups()).filter(function (sid) { try { return !!H.subjectById(sid); } catch (e) { return false; } });
    var ex = "", seed = Math.floor(Math.random() * 1e9), hid = {};
    try { hid = H.hidden(); } catch (e) {}
    try { ex = H.exam().id; } catch (e) {} // the exam tab: what bank counts and pools go by
    if (!subs.length) { O.q = { it: null, subjName: "" }; return render(); }
    O.q = { loading: true, subjName: subjName(subs[0]) };
    render();
    var tryAt = function (k) {
      if (k >= subs.length || k >= 4) return Promise.resolve(null);
      var sid = subs[k];
      return H.loadIndex(sid).then(function (ix) {
        var topics = ((ix || {}).topics || []).filter(function (t) { return t.group !== "mixed" && (t.count || 0) > 0; });
        var mine = topics.filter(function (t) { try { return H.countFor(t, ex) > 0; } catch (e) { return true; } });
        var mods = mine.length ? mine : topics;
        if (!mods.length) return tryAt(k + 1);
        var m = mods[seed % mods.length];
        return H.loadModule(sid, m.id).then(function (items) {
          var pool = items || [], p2 = pool;
          try { p2 = H.poolFor(pool, ex, hid); } catch (e) {}
          if (!p2 || !p2.length) { try { p2 = H.pool(pool); } catch (e) { p2 = pool; } }
          var it = pickQuestion(p2, seed);
          if (!it) return tryAt(k + 1);
          if (!it._s) it._s = sid; if (!it._m) it._m = m.id;
          // First question shuffles like every other render (phase 2); record unmaps for stats.
          try { if (G.PREP_SHUFFLE && G.PREP_SHUFFLE.enabled()) it = G.PREP_SHUFFLE.shuffleItem(it, "ob2:" + seed); } catch (e) {}
          return { it: it, sid: sid };
        });
      }, function () { return tryAt(k + 1); }).then(null, function () { return tryAt(k + 1); });
    };
    tryAt(0).then(function (r) {
      if (!O || O.i !== 7) return;
      O.q = { it: r ? r.it : null, ans: null, subjName: r ? subjName(r.sid) : "" };
      render();
    });
  }

  /* ---------- state, save, events ---------- */
  function fresh() { return { stream: "", spec: "", group: "", target: "", pain: [], mins: 10, answered: null, time: "" }; }
  function start(h) { H = h; O = { i: 0, c: fresh(), q: null, done: false }; }
  function open(h) { if (!O) start(h); else H = h; render(); return true; }
  function save() {
    var c = O.c;
    if (G.PREP_PLAN && G.PREP_PLAN.applyPlan) G.PREP_PLAN.applyPlan(planOf(c, groups()));
    var s = H.store(); s.pl = s.pl || {};
    s.pl.ob = 1; s.pl.ob2 = 1;
    ["stream", "spec", "group", "target"].forEach(function (k) { if (c[k]) s.pl[k === "group" ? "grp" : k] = c[k]; else delete s.pl[k === "group" ? "grp" : k]; });
    s.pl.pain = c.pain.slice(0, 6);
    H.save();
  }
  function go(n) {
    O.i = n; if (H.nav) H.nav(1);
    if (n === 7 && !O.q) { save(); return loadQuestion(); }
    render();
  }
  function finish() { O = null; var stk = H.stack(); stk.length = 0; stk.push(H.home); H.home(); }
  function confetti() {
    var c = H.root && H.root().querySelector("#o2Confetti"); if (!c) return;
    try { if (G.matchMedia("(prefers-reduced-motion: reduce)").matches) return; } catch (e) {}
    var cols = ["#0f3460", "#efc07b", "#f6d7a6", "#29375e", "#e2a957"]; /* PrepNucleus prussian and amber */ c.innerHTML = ""; c.className = "confetti show";
    for (var i = 0; i < 36; i++) { var s = G.document.createElement("i"); s.style.left = (Math.random() * 100) + "%"; s.style.background = cols[i % cols.length]; s.style.animationDelay = (Math.random() * 0.4) + "s"; c.appendChild(s); }
  }
  function act(a, b, h) {
    H = h || H;
    if (!O) return false;
    var v = b && b.getAttribute("data-v"), c = O.c;
    if (a === "p-o2-stream") { c.stream = v; c.group = ""; c.target = ""; if (isPg(c) && c.spec === "explore") c.spec = ""; }
    else if (a === "p-o2-spec") { c.spec = v; if (ssTargets(v).indexOf(c.target) < 0) c.target = ""; }
    else if (a === "p-o2-group") { c.group = v; if (!showTarget(c)) c.target = ""; }
    else if (a === "p-o2-target") c.target = v;
    else if (a === "p-o2-pain") { var k = c.pain.indexOf(v); if (k >= 0) c.pain.splice(k, 1); else c.pain.push(v); }
    else if (a === "p-o2-min") c.mins = Number(v) || 10;
    else if (a === "p-o2-time") c.time = v;
    else if (a === "p-o2-next" || a === "p-o2-skip") {
      if (O.i >= N - 1 || (a === "p-o2-next" && !canNext(O.i, c))) return true;
      try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e) {}
      go(O.i + 1); return true;
    }
    else if (a === "p-o2-back") { if (!back()) { try { G.PREP.close(); } catch (e) {} } return true; }
    else if (a === "p-o2-ans") {
      var Q = O.q; if (!Q || !Q.it || c.answered != null) return true;
      Q.ans = Number(v); c.answered = Q.ans === Q.it.a;
      try { H.record(Q.it, Q.ans); H.save(); } catch (e) {}
      try { if (G.SMD_HAPTICS) (c.answered ? (G.SMD_HAPTICS.success || G.SMD_HAPTICS.medium) : G.SMD_HAPTICS.light)(); } catch (e) {}
      render(); return true;
    }
    else if (a === "p-o2-start") {
      if (O.done) return true;
      O.done = true; save(); render(); confetti();
      try { G.SMD_HAPTICS && (G.SMD_HAPTICS.success || G.SMD_HAPTICS.medium)(); } catch (e) {}
      G.setTimeout(function () { if (O && O.done) finish(); }, 1600);
      return true;
    }
    else if (a === "p-o2-restart") { O.c = fresh(); O.q = null; O.i = 0; O.done = false; if (H.nav) H.nav(-1); render(); return true; }
    else return false;
    render(); // patched in place: the tapped control stays the same node and keeps focus
    return true;
  }
  // Back inside the flow; false on the first screen (PrepNucleus then closes). Leaving the question drops it.
  function back() {
    if (!O || O.i === 0) return false;
    if (O.done) return true;
    O.i--; if (O.i < 7) { O.q = null; O.c.answered = null; } if (H.nav) H.nav(-1); render(); return true;
  }
  function active() { return !!O; }
  function leave() { O = null; }
  G.PREP_OB2 = { on: on, needs: needs, open: open, act: act, back: back, active: active, leave: leave, _pure: PURE, _o: function () { return O; } };
})(typeof window !== "undefined" ? window : this);
