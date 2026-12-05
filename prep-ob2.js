/* PrepNucleus first open, v2 (prep-ob2.js, owner 2026-12-05, from the "StewardMD_Onboarding" prototype). window.PREP_OB2. ES5.
   Runs the first time anyone opens PrepNucleus inside StewardMD (not the app's intro storyboard). Nine screens, one ask each:
     0 welcome (PrepNucleus logo)  1 who are you (MBBS student, intern, PG resident, post-PG)  2 specialty (leaning towards, or
     the PG degree)  3 exam group (NEET-PG, INI-CET, FMGE, international; or NEET-SS, INI-SS, MRCP/MRCS, staying updated) with
     the super-specialty target for PGs  4 what trips you up (multi)  5 minutes a day  6 your plan (saved here)  7 reminder time
     8 LAST: one real bank question from the subject that matches the specialty and grade picked, then "Day 1 done".
   Nothing is invented: the plan lists what PrepNucleus really does for each pain; the question comes from the bank (no image,
   four options, easy or medium where possible); offline it says so and finishes.
   Flag smd_prep_ob2: default ON; "0" (or ?prepob2=0) brings back the old four-step plan onboarding in prep-plan.js.
   Shown while the store has no pl.ob2 and no answers yet (a first open); an older plan's exam is kept as the starting pick.
   prep-plan.js forwards data-act "p-o2-*" here and asks back() first. Pure helpers under node. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  /* ================= pure ================= */
  var STREAMS = [
    { id: "mbbs", label: "MBBS student", sub: "Pre-final or final year, building concepts for PG", pg: false },
    { id: "intern", label: "Intern", sub: "On duty, short on time, aiming for PG", pg: false },
    { id: "pg", label: "PG resident", sub: "MD, MS or DNB, aiming for a super-specialty", pg: true },
    { id: "post", label: "Post-PG or practising", sub: "Finished PG: super-specialty, MRCP or staying current", pg: true }
  ];
  /* Specialty -> the MBBS subject it leans on, and for PGs the NEET-SS group of that degree (prep/ss-groups.json) and the
     degree's own general SS subject. pgOnly rows are degrees an MBBS student does not lean towards by name. */
  var SPECS = [
    { id: "medicine", label: "General Medicine", mbbs: "medicine", group: "medical", ss: "ss-general-medicine" },
    { id: "surgery", label: "General Surgery", mbbs: "surgery", group: "surgical", ss: "ss-general-surgery" },
    { id: "paediatrics", label: "Paediatrics", mbbs: "paediatrics", group: "paediatric" },
    { id: "obg", label: "Obstetrics and Gynaecology", mbbs: "obstetrics-gynaecology", group: "obs-gynae" },
    { id: "orthopaedics", label: "Orthopaedics", mbbs: "orthopaedics", group: "orthopaedics" },
    { id: "radiology", label: "Radiology", mbbs: "radiology", group: "radio-diagnosis", ss: "ss-radiology" },
    { id: "anaesthesia", label: "Anaesthesia", mbbs: "anaesthesia", group: "anaesthesiology" },
    { id: "psychiatry", label: "Psychiatry", mbbs: "psychiatry", group: "psychiatry" },
    { id: "ent", label: "ENT", mbbs: "ent", group: "ent" },
    { id: "respiratory", label: "Respiratory Medicine", mbbs: "medicine", group: "respiratory", pgOnly: true },
    { id: "pathology", label: "Pathology", mbbs: "pathology", group: "pathology" },
    { id: "microbiology", label: "Microbiology", mbbs: "microbiology", group: "microbiology" },
    { id: "pharmacology", label: "Pharmacology", mbbs: "pharmacology", group: "pharmacology" },
    { id: "ophthalmology", label: "Ophthalmology", mbbs: "ophthalmology", ugOnly: true },
    { id: "dermatology", label: "Dermatology", mbbs: "dermatology", ugOnly: true },
    { id: "community", label: "Community Medicine", mbbs: "community-medicine", ugOnly: true },
    { id: "explore", label: "Still exploring", mbbs: null, ugOnly: true }
  ];
  // Exam groups by stream. id = prep-plan.js EXAM_CHOICES id; intl opens a second row of chips.
  var UG_EXAMS = [
    { id: "neet-pg", label: "NEET-PG", sub: "MD, MS and DNB entrance, 19 MBBS subjects" },
    { id: "ini-cet", label: "INI-CET", sub: "AIIMS, JIPMER, PGIMER and NIMHANS entrance" },
    { id: "fmge", label: "FMGE", sub: "Screening test for foreign medical graduates" },
    { id: "intl", label: "International", sub: "USMLE, PLAB, AMC or MCCQE" }
  ];
  var UG_INTL = [["usmle-step1", "USMLE Step 1"], ["usmle-step2-ck", "USMLE Step 2 CK"], ["plab-1", "PLAB 1"], ["amc-mcq", "AMC MCQ"], ["mccqe-1", "MCCQE Part I"]];
  var PG_EXAMS = [
    { id: "neet-ss", label: "NEET-SS", sub: "DM, MCh and DrNB entrance, one group paper" },
    { id: "ini-ss", label: "INI-SS", sub: "AIIMS, JIPMER and PGIMER, one course" },
    { id: "intl", label: "MRCP or MRCS", sub: "UK membership exams" },
    { id: "upd", label: "Staying current", sub: "Your super-specialty subjects, no exam date" }
  ];
  var PG_INTL = [["mrcp-part1", "MRCP Part 1"], ["mrcp-part2-written", "MRCP Part 2 Written"], ["mrcs-part-a", "MRCS Part A"]];
  // What trips you up -> what PrepNucleus already does about it (shown on the plan screen; nothing promised beyond this).
  var PAINS = [
    { id: "forget", label: "I forget what I read", fix: "Spaced reviews bring each question back just before you forget it." },
    { id: "time", label: "No time between duties", fix: "Today's plan fits your minutes: reviews first, then new questions." },
    { id: "stick", label: "Concepts don't stick", fix: "Every answer explains why, and Learn has short lessons per module." },
    { id: "pyq", label: "PYQs feel random", fix: "Previous papers sit in Tests, and mocks follow your exam's pattern." },
    { id: "scope", label: "Too many subjects", fix: "Only the subjects on your paper, weighted to where you are weakest." },
    { id: "plan", label: "No structured plan", fix: "One plan a day, ticked as you go, with a readiness score out of 100." }
  ];
  var MINS = [15, 30, 60];
  var TIMES = [["07:00", "Before rounds", "7:00 AM"], ["13:30", "After OPD", "1:30 PM"], ["21:00", "After dinner", "9:00 PM"], ["23:00", "Night owl", "11:00 PM"]];
  var N = 9;

  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function streamOf(id) { return find(STREAMS, id); }
  function isPg(c) { var s = streamOf(c && c.stream); return !!(s && s.pg); }
  function specsFor(c) { var pg = isPg(c); return SPECS.filter(function (s) { return pg ? !s.ugOnly : !s.pgOnly; }); }
  function examsFor(c) { return isPg(c) ? PG_EXAMS : UG_EXAMS; }
  function intlFor(c) { return isPg(c) ? PG_INTL : UG_INTL; }
  /* The plan exam id the choices resolve to, or null while incomplete. "upd" (staying current) studies the NEET-SS group. */
  function examId(c) {
    if (!c || !c.group) return null;
    if (c.group === "intl") return c.intl || null;
    if (c.group === "upd") return "neet-ss";
    return c.group;
  }
  // The NEET-SS group of a PG specialty (medical when unknown).
  function ssGroup(c) { var s = find(SPECS, c && c.spec); return (s && s.group) || "medical"; }
  /* Super-specialty targets for a PG on NEET-SS or INI-SS: the group's own subjects (Biostatistics and the degree's general
     subject left out, they are on every paper of the group). groups: prep-ss-groups.js groups. */
  function targetsFor(c, groups) {
    var gid = ssGroup(c), g = null, s = find(SPECS, c && c.spec), seen = {}, out = [];
    (groups || []).forEach(function (x) { if (x.id === gid) g = x; });
    if (!g) return out;
    g.subjects.forEach(function (sid) {
      if (seen[sid] || sid === "ss-biostatistics" || (s && s.ss === sid && g.subjects.length > 2)) return;
      seen[sid] = 1; out.push(sid);
    });
    return out;
  }
  // Can the screen's Continue go on?
  function canNext(step, c, groups) {
    if (step === 1) return !!c.stream;
    if (step === 2) return !!c.spec;
    if (step === 3) {
      var ex = examId(c); if (!ex) return false;
      if (ex === "ini-ss") return !!c.target && targetsFor(c, groups).indexOf(c.target) >= 0;
      return true;
    }
    if (step === 4) return !!(c.pain && c.pain.length);
    return true;
  }
  /* The subjects the LAST question is drawn from, best first: it must match the specialty and the grade (stream + exam).
     MBBS-level exams: the MBBS subject of the specialty ("Still exploring": Medicine). NEET-SS / INI-SS / staying current:
     the target, else the degree's general SS subject, else the group's first subject. MRCP: Medicine; MRCS: Surgery. */
  function questionSubjects(c, groups) {
    var ex = examId(c), s = find(SPECS, c.spec) || {}, out = [];
    var add = function (x) { if (x && out.indexOf(x) < 0) out.push(x); };
    if (ex === "neet-ss" || ex === "ini-ss") {
      add(c.target); add(s.ss);
      var g = null; (groups || []).forEach(function (x) { if (x.id === ssGroup(c)) g = x; });
      if (g) g.subjects.forEach(function (sid) { if (sid !== "ss-biostatistics") add(sid); });
      return out;
    }
    if (ex && ex.indexOf("mrcp") === 0) { add("medicine"); return out; }
    if (ex === "mrcs-part-a") { add("surgery"); add(s.mbbs); return out; }
    add(s.mbbs); add("medicine");
    return out;
  }
  // A winnable first question: bank items with an id, 4 options, no figure; easier first (d 1 or 2), stable for a seed.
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
  // Rough day: questions at about a minute each, reviews 30 s.
  function perDay(min) { return min <= 15 ? "about 12 questions" : min <= 30 ? "about 25 questions" : "about 50 questions or a mini mock"; }
  function needs(store) {
    if (!store) return true;
    if (store.pl && store.pl.ob2) return false;
    var answered = store.mod && Object.keys(store.mod).some(function (k) { return (store.mod[k] && store.mod[k].t) > 0; });
    return !answered;
  }
  // Settings for prep-plan.js apply(): exam, NEET-SS group, INI-SS subject, minutes, reminder.
  function planOf(c) {
    var ex = examId(c), out = { exam: ex, date: null, min: c.min || 30, rem: c.rem || null };
    if (ex === "neet-ss") out.group = ssGroup(c);
    if (ex === "ini-ss") out.subject = c.target;
    return out;
  }
  var PURE = { STREAMS: STREAMS, SPECS: SPECS, PAINS: PAINS, MINS: MINS, TIMES: TIMES, isPg: isPg, specsFor: specsFor, examsFor: examsFor, intlFor: intlFor,
    examId: examId, ssGroup: ssGroup, targetsFor: targetsFor, canNext: canNext, questionSubjects: questionSubjects, pickQuestion: pickQuestion, perDay: perDay, needs: needs, planOf: planOf };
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
  function check() { return '<span class="pl-dot" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>'; }
  function opt(act, v, on, title, sub) {
    return '<button type="button" class="pl-opt' + (on ? " on" : "") + '" role="radio" aria-checked="' + on + '" data-act="' + act + '" data-v="' + esc(v) + '"><span class="pn-rb"><b>' + esc(title) + "</b>" + (sub ? "<small>" + esc(sub) + "</small>" : "") + "</span>" + (on ? check() : '<span class="pl-dot" aria-hidden="true"></span>') + "</button>";
  }
  function chip(act, v, on, label, multi) { return '<button type="button" class="pn-chip' + (on ? " on" : "") + '" ' + (multi ? 'aria-pressed="' + on + '"' : 'role="radio" aria-checked="' + on + '"') + ' data-act="' + act + '" data-v="' + esc(v) + '">' + esc(label) + "</button>"; }
  function subjName(sid) { try { var sb = H.subjectById(sid); if (sb) return H.tx(sb.name); } catch (e) {} return sid; }
  function examLabel(c) {
    var ex = examId(c); if (!ex) return "";
    if (c.group === "upd") return "Staying current";
    var all = UG_EXAMS.concat(PG_EXAMS), x = find(all, ex); if (x) return x.label;
    var i = UG_INTL.concat(PG_INTL).filter(function (p) { return p[0] === ex; })[0]; return i ? i[1] : ex;
  }
  function route(c) {
    var s = streamOf(c.stream), sp = find(SPECS, c.spec), parts = [];
    if (s) parts.push(s.label); if (sp) parts.push(sp.label); if (examId(c)) parts.push(examLabel(c)); if (c.target) parts.push(subjName(c.target));
    return parts.join(" · ");
  }
  function prog() { return '<div class="pn-lsn-prog o2-prog" aria-hidden="true">' + Array.apply(null, Array(N - 1)).map(function (x, i) { return "<i" + (i < O.i ? ' class="on"' : "") + "></i>"; }).join("") + "</div>"; }
  function nav(label, enabled, act) {
    return '<div class="pn-navrow pl-obnav o2-nav">' + (O.i > 0 ? '<button type="button" class="pn-btn" data-act="p-o2-back">Back</button>' : "") +
      '<button type="button" class="pn-btn pri" data-act="' + (act || "p-o2-next") + '"' + (enabled ? "" : " disabled") + ">" + esc(label) + "</button></div>";
  }
  function page(body, focus) {
    H.paint('<div class="pn-sky" aria-hidden="true"></div>' + H.bar("PrepNucleus", O.i > 0 && O.i < N ? "Step " + O.i + " of " + (N - 1) : "", "close") + (O.i > 0 ? prog() : "") +
      '<div class="pn-body pl-ob o2-body o2-s' + O.i + '">' + body + "</div>", focus || "#o2Q");
  }
  function head(kick, title, sub) { return (kick ? '<p class="o2-kick">' + esc(kick) + "</p>" : "") + '<h2 class="pl-q" id="o2Q" tabindex="-1">' + title + "</h2>" + (sub ? '<p class="pn-mut">' + sub + "</p>" : ""); }

  function render() {
    var c = O.c, i = O.i, gs = groups();
    if (i === 0) return page(
      '<div class="o2-hero"><img class="o2-logo o2-lg-l" src="/prep/art/logo-ob-light-240.webp" alt="" width="120" height="120" decoding="async"><img class="o2-logo o2-lg-d" src="/prep/art/logo-ob-dark-240.webp" alt="" width="120" height="120" decoding="async">' +
      '<p class="o2-brand">PrepNucleus</p><p class="o2-tag">NEET-PG · NEET-SS · USMLE · PLAB · MRCP</p></div>' +
      head("", "Your exam,<br><em>a little every day.</em>", "Tell us who you are first. Then we build the plan for <b>your</b> specialty and <b>your</b> exam, and end with one question from it.") +
      nav("Build my plan", true) + '<p class="o2-micro">About a minute · Tap only · Change anything later in Settings</p>');
    if (i === 1) return page(head("Who are you?", "First, <em>who are you?</em>", "This routes everything after it: no MBBS plan for a PG, no PG plan for an intern.") +
      '<div class="pl-opts" role="radiogroup" aria-label="Who are you">' + STREAMS.map(function (s) { return opt("p-o2-stream", s.id, c.stream === s.id, s.label, s.sub); }).join("") + "</div>" + nav("Continue", canNext(1, c, gs)));
    if (i === 2) {
      var pg = isPg(c);
      return page(head("Your specialty", pg ? "Your <em>PG specialty?</em>" : "Which specialty are you <em>leaning towards?</em>",
        pg ? "Your super-specialty paper and your first question follow it." : "No commitment. It weights your subjects and picks your first question.") +
        '<div class="pn-wrap o2-chips" role="radiogroup" aria-label="Specialty">' + specsFor(c).map(function (s) { return chip("p-o2-spec", s.id, c.spec === s.id, s.label); }).join("") + "</div>" + nav("Continue", canNext(2, c, gs)));
    }
    if (i === 3) {
      var ex = examsFor(c), showT = isPg(c) && (c.group === "neet-ss" || c.group === "ini-ss" || c.group === "upd"), ts = showT ? targetsFor(c, gs).filter(function (sid) { try { return !!H.subjectById(sid); } catch (e) { return false; } }) : [];
      var intl = c.group === "intl" ? '<div class="pn-wrap o2-chips o2-sub" role="radiogroup" aria-label="Which exam">' + intlFor(c).map(function (p) { return chip("p-o2-intl", p[0], c.intl === p[0], p[1]); }).join("") + "</div>" : "";
      var tgt = showT && ts.length ? '<p class="o2-ask"><b>Your super-specialty?</b> ' + (c.group === "ini-ss" ? "INI-SS is set per course." : "Optional: it picks your first question.") + "</p>" +
        '<div class="pn-wrap o2-chips o2-sub" role="radiogroup" aria-label="Super-specialty">' + ts.map(function (sid) { return chip("p-o2-target", sid, c.target === sid, subjName(sid)); }).join("") + "</div>" : "";
      return page(head("Your exam", "Now, <em>which exam?</em>", isPg(c) ? "NEET-SS papers go by your degree's group; INI-SS by the course." : "The pattern changes the plan: subjects, mocks and marking.") +
        '<div class="pl-opts" role="radiogroup" aria-label="Exam">' + ex.map(function (e) { return opt("p-o2-group", e.id, c.group === e.id, e.label, e.sub); }).join("") + "</div>" + intl + tgt +
        nav("Continue", canNext(3, c, gs)) + (examId(c) ? '<p class="o2-micro">' + esc(route(c)) + "</p>" : ""));
    }
    if (i === 4) {
      var pk = c.pain || [], first = find(PAINS, pk[0]);
      return page(head("Honest moment", "What trips you up <em>the most?</em>", "Tap all that apply. Your plan screen shows what PrepNucleus does about each.") +
        '<div class="pn-wrap o2-chips">' + PAINS.map(function (p) { return chip("p-o2-pain", p.id, pk.indexOf(p.id) >= 0, p.label, true); }).join("") + "</div>" +
        '<p class="o2-note">' + (first ? "<b>Heard.</b> " + esc(first.fix) : "Most people pick two or three.") + "</p>" + nav("That's me", canNext(4, c, gs)));
    }
    if (i === 5) return page(head("Keep it doable", "How much can you <em>really do daily?</em>", "Honest beats heroic. A plan you finish daily beats one you drop by Thursday.") +
      '<div class="o2-time" role="radiogroup" aria-label="Minutes a day">' + MINS.map(function (m) {
        var on = c.min === m;
        return '<button type="button" class="o2-tc' + (on ? " on" : "") + '" role="radio" aria-checked="' + on + '" data-act="p-o2-min" data-v="' + m + '"><b>' + m + "</b><span>min a day</span>" + (m === 30 ? '<em class="o2-tag2">Recommended</em>' : "") + "</button>";
      }).join("") + "</div>" + '<p class="o2-note">At <b>' + c.min + " minutes</b> that is " + perDay(c.min) + " a day.</p>" + nav("Lock " + c.min + " minutes", true));
    if (i === 6) {
      var fixes = (c.pain || []).map(function (id) { return find(PAINS, id); }).filter(Boolean);
      var days = ["M", "T", "W", "T", "F", "S", "S"], wd = (new Date().getDay() + 6) % 7;
      return page(head("Your plan", esc(examLabel(c)) + " plan, <em>ready.</em>", esc(route(c)) + " · " + c.min + " min a day.") +
        '<section class="o2-plan"><h3>What happens every day</h3><ul>' + fixes.map(function (f) { return "<li><b>" + esc(f.label) + ".</b> " + esc(f.fix) + "</li>"; }).join("") + "</ul>" +
        '<div class="o2-week" aria-hidden="true">' + days.map(function (d, k) { return '<span class="' + (k === wd ? "td" : "") + '">' + d + "</span>"; }).join("") + "</div>" +
        '<p class="o2-pl-f">Day 1 is today. Two steps left: a reminder time, then your first question.</p></section>' + nav("Set my reminder", true));
    }
    if (i === 7) return page(head("Make it a habit", "When will your <em>" + c.min + " minutes</em> happen?", "Tie it to a moment you already have. One reminder a day at that time, nothing else.") +
      '<div class="pl-opts" role="radiogroup" aria-label="Reminder time">' + TIMES.map(function (t) { return opt("p-o2-rem", t[0], c.rem === t[0], t[1], t[2]); }).join("") + opt("p-o2-rem", "none", c.rem === null && O.remPicked, "No reminder", "") + "</div>" +
      nav("My first question", !!(c.rem || O.remPicked)));
    if (i === 8) return question();
  }

  /* ---------- the last screen: one real question from their specialty and exam ---------- */
  function question() {
    var c = O.c, Q = O.q;
    if (!Q || Q.loading) return page(head("Your first question", "Finding a question from <em>" + esc(Q && Q.subjName || "your subjects") + "</em>…", "") + '<p class="pn-load" role="status">Loading…</p>' + nav("Loading…", false));
    if (!Q.it) return page(head("Day 1", "Your plan is <em>saved.</em>", "Your first question needs a connection. It will be waiting in Today's plan.") + nav("Open PrepNucleus", true, "p-o2-done"));
    var it = Q.it, ans = Q.ans, done = ans != null;
    var opts = it.o.map(function (o, k) {
      var cls = done ? (k === it.a ? " ok" : k === ans ? " bad" : "") : "";
      return '<li><button type="button" class="o2-qo' + cls + '" data-act="p-o2-ans" data-v="' + k + '"' + (done ? ' aria-disabled="true"' : "") + '><span class="o2-ql">' + "ABCD".charAt(k) + "</span><span>" + esc(o) + "</span></button></li>";
    }).join("");
    var exp = String(it.exp || "").replace(/<[^>]+>/g, " ").replace(/\[\[|\]\]/g, "").replace(/\s+/g, " ").trim();
    if (exp.length > 520) exp = exp.slice(0, 520).replace(/\s+\S*$/, "") + "…";
    var fb = done ? '<div class="o2-fb ' + (ans === it.a ? "ok" : "no") + '" role="status"><b>' + (ans === it.a ? "Correct." : "Not this time. The answer is " + "ABCD".charAt(it.a) + ".") + "</b> " + esc(exp) + "</div>" +
      '<div class="o2-day1"><b class="o2-flame" aria-hidden="true">1</b><div><b>Day 1 done.</b><span>' + (c.rem ? "See you at " + esc((find(TIMES.map(function (t) { return { id: t[0], l: t[2] }; }), c.rem) || {}).l || c.rem) + " tomorrow." : "Come back tomorrow to keep it going.") + "</span></div></div>" : "";
    page('<p class="o2-kick">Your first question · ' + esc(Q.subjName) + " · " + esc(examLabel(c)) + "</p>" +
      '<h2 class="pl-q o2-qq" id="o2Q" tabindex="-1">' + esc(it.q) + '</h2><ol class="o2-qos" type="A">' + opts + "</ol>" + fb +
      (done ? nav("Open PrepNucleus", true, "p-o2-done") : '<p class="o2-micro">Pick one. It counts towards your readiness score.</p>'), done ? ".o2-fb" : "#o2Q");
  }
  function loadQuestion() {
    var c = O.c, subs = questionSubjects(c, groups()).filter(function (sid) { try { return !!H.subjectById(sid); } catch (e) { return false; } });
    var ex = examId(c), seed = Math.floor(Math.random() * 1e9), hid = {}; try { hid = H.hidden(); } catch (e) {}
    try { ex = H.exam().id; } catch (e) {} // the exam tab (neet-pg for INI-CET) is what bank counts and pools go by
    O.q = { loading: true, subjName: subs[0] ? subjName(subs[0]) : "" };
    if (!subs.length) { O.q = { it: null, ans: null, subjName: "" }; return render(); }
    render();
    var tryAt = function (k) {
      if (k >= subs.length || k >= 3) return Promise.resolve(null);
      var sid = subs[k];
      return H.loadIndex(sid).then(function (ix) {
        var mods = ((ix || {}).topics || []).filter(function (t) { var n = 0; try { n = H.countFor(t, ex); } catch (e) { n = t.count || 0; } return t.group !== "mixed" && n > 0; });
        if (!mods.length) return tryAt(k + 1);
        var m = mods[seed % mods.length];
        return H.loadModule(sid, m.id).then(function (items) {
          var pool = items || []; try { pool = H.poolFor(pool, ex, hid); } catch (e) {}
          var it = pickQuestion(pool, seed);
          if (!it) return tryAt(k + 1);
          if (!it._s) it._s = sid; if (!it._m) it._m = m.id;
          return { it: it, sid: sid };
        });
      }, function () { return tryAt(k + 1); }).then(null, function () { return tryAt(k + 1); });
    };
    tryAt(0).then(function (r) {
      if (!O || O.i !== 8) return;
      O.q = { it: r ? r.it : null, ans: null, subjName: r ? subjName(r.sid) : "" };
      render();
    });
  }

  /* ---------- state, save, events ---------- */
  function start(h) {
    H = h;
    var s = {}; try { s = H.store() || {}; } catch (e) {}
    var pl = s.pl || {}, c = { stream: null, spec: null, group: null, intl: null, target: null, pain: [], min: 30, rem: null };
    // An older plan (or the app's own onboarding) already chose an exam: start from it.
    if (pl.exam) {
      if (pl.exam === "neet-ss" || pl.exam === "ini-ss") { c.stream = "pg"; c.group = pl.exam; if (pl.subject) c.target = pl.subject; }
      else if (find(UG_EXAMS, pl.exam)) { c.group = pl.exam; }
      else if (UG_INTL.some(function (p) { return p[0] === pl.exam; })) { c.group = "intl"; c.intl = pl.exam; }
      else if (PG_INTL.some(function (p) { return p[0] === pl.exam; })) { c.stream = "pg"; c.group = "intl"; c.intl = pl.exam; }
      if (MINS.indexOf(pl.min) >= 0) c.min = pl.min;
      if (pl.rem) c.rem = pl.rem;
    }
    O = { i: 0, c: c, q: null, remPicked: !!pl.rem };
  }
  function open(h) { if (!O) start(h); else H = h; render(); return true; }
  function save() {
    var c = O.c;
    if (G.PREP_PLAN && G.PREP_PLAN.applyPlan) G.PREP_PLAN.applyPlan(planOf(c));
    var s = H.store(); s.pl = s.pl || {};
    s.pl.ob = 1; s.pl.ob2 = 1; s.pl.stream = c.stream; s.pl.spec = c.spec; s.pl.pain = (c.pain || []).slice(0, 6);
    if (c.target) s.pl.target = c.target; else delete s.pl.target;
    if (c.group === "upd") s.pl.upd = 1; else delete s.pl.upd;
    H.save();
  }
  function go(n) { O.i = n; if (H.nav) H.nav(1); render(); if (n === 8 && !O.q) loadQuestion(); }
  function finish() {
    O = null;
    var stk = H.stack(); stk.length = 0; stk.push(H.home); H.home();
  }
  function act(a, b, h) {
    H = h || H;
    if (!O) return false;
    var v = b && b.getAttribute("data-v"), c = O.c, gs = groups();
    if (a === "p-o2-stream") { if (c.stream !== v) { var wasPg = isPg(c); c.stream = v; if (isPg(c) !== wasPg) { c.spec = null; c.group = null; c.intl = null; c.target = null; } } }
    else if (a === "p-o2-spec") { if (c.spec !== v) { c.spec = v; c.target = null; } }
    else if (a === "p-o2-group") { c.group = v; if (v !== "intl") c.intl = null; if (targetsFor(c, gs).indexOf(c.target) < 0) c.target = null; }
    else if (a === "p-o2-intl") c.intl = v;
    else if (a === "p-o2-target") c.target = c.target === v && c.group !== "ini-ss" ? null : v;
    else if (a === "p-o2-pain") { var k = c.pain.indexOf(v); if (k >= 0) c.pain.splice(k, 1); else c.pain.push(v); }
    else if (a === "p-o2-min") c.min = Number(v) || 30;
    else if (a === "p-o2-rem") { c.rem = v === "none" ? null : v; O.remPicked = true; }
    else if (a === "p-o2-next") {
      if (!canNext(O.i, c, gs)) return true;
      try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e) {}
      if (O.i === 7) { save(); return go(8), true; }
      return go(O.i + 1), true;
    }
    else if (a === "p-o2-back") return back(), true;
    else if (a === "p-o2-ans") {
      var Q = O.q; if (!Q || !Q.it || Q.ans != null) return true;
      Q.ans = Number(v);
      try { H.record(Q.it, Q.ans); H.save(); } catch (e) {}
      try { if (G.SMD_HAPTICS) (Q.ans === Q.it.a ? G.SMD_HAPTICS.success || G.SMD_HAPTICS.medium : G.SMD_HAPTICS.light)(); } catch (e) {}
      render(); return true;
    }
    else if (a === "p-o2-done") { finish(); return true; }
    else return false;
    var y = 0, sc = H.root && H.root(); try { y = sc ? (sc.querySelector(".pn-body") || {}).scrollTop || 0 : 0; } catch (e) {}
    render();
    try { var bd = H.root().querySelector(".pn-body"); if (bd) bd.scrollTop = y; var f = H.root().querySelector('[data-act="' + a + '"][data-v="' + v + '"]'); if (f) f.focus(); } catch (e) {}
    return true;
  }
  // Back inside the flow; false on the first screen (prep.js then closes PrepNucleus). The question screen goes back to the
  // reminder; the plan stays saved.
  function back() {
    if (!O || O.i === 0) return false;
    O.i--; if (O.i < 8) O.q = null; if (H.nav) H.nav(-1); render(); return true;
  }
  function active() { return !!O; }
  function leave() { O = null; }
  G.PREP_OB2 = { on: on, needs: needs, open: open, act: act, back: back, active: active, leave: leave, _pure: PURE, _o: function () { return O; } };
})(typeof window !== "undefined" ? window : this);
