/* clinix-habit.js - CliniX daily habit: the Today card, the study plan, spaced review, reminders and the
 * shared streak (owner 2026-12-16: "make CliniX interactive ... get notification, able to make a plan and complete").
 * Lazy: loads with the other CliniX scripts on the first open, after clinix-store.js and before clinix-screens.js.
 *
 * HONEST BY DESIGN (owner rule, 2026-11-27 engagement plan): no fake urgency, no false scarcity, no guilt copy.
 * Every tick comes from something the student actually did; the pace line is plain arithmetic on their own exam
 * date; reminders say what is on today's plan and stop when the plan is done.
 *
 *   Today card (CliniX home): Learn the current plan topic, Practise it (OSCE, case or viva), Review a topic due
 *   for spaced review (1, 3, 7, 14, 30 days after it was learnt), and 10 MCQs on it in PrepNucleus (the bridge).
 *   The ticks set themselves from note(), which clinix-screens.js calls when a lesson, station, case, viva (3
 *   answers), spotter round or ward round finishes; the MCQ tick reads today's PrepNucleus answer count.
 *   Study plan: goal, optional exam date, minutes a day, which systems, reminders. A queue of topics, never fixed
 *   dates, so a missed day moves the plan, it does not pile up. A topic counts as learnt after an assessment in it
 *   (station, case or 3 viva answers) or when the student marks it learnt.
 *
 * Store: localStorage smd_clinix_habit_v1 (per person: wiped on sign-out with the other CliniX keys).
 * Flag: smd_clinix_habit (clinix-flags.js). Off: todayHtml/diseaseHtml return "" and note() does nothing.
 * Day numbers are the PrepNucleus ones (specialty-core.js dayNum), via clinix-bridge.js SMD_STUDY.
 */
(function (G) {
  "use strict";

  var KEY = "smd_clinix_habit_v1";
  var REVIEW_GAPS = [1, 3, 7, 14, 30];
  var MINS = [15, 30, 45, 60, 90];
  var MCQ_TARGET = 10, VIVA_COUNTS = 3, KEEP_LOG = 21, MILESTONES = [3, 7, 14, 30, 50, 100];
  var GOALS = [
    ["mbbs", "MBBS final exam", "Long and short cases, OSCE and viva"],
    ["pg", "PG entrance and residency", "Clinical reasoning for NEET-PG and the wards"],
    ["daily", "Daily clinical practice", "A little every day, no exam date"]
  ];

  /* ---------- pure helpers (exported for test/clinix-habit.test.mjs) ---------- */

  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }

  // Topics of a catalog system, in manifest order: the system module (its examination chapter) first, then diseases.
  function systemTopics(sys) {
    var out = [];
    if (!sys) return out;
    if (sys.module && sys.module.id) out.push(sys.module.id);
    (sys.diseases || []).forEach(function (d) { if (d && d.id) out.push(d.id); });
    return out;
  }
  // The plan queue: the topics of the chosen systems, in catalog order. isLocked(system) drops Pro systems for a free account.
  function buildQueue(cat, sysIds, isLocked) {
    var out = [], pick = {};
    (sysIds || []).forEach(function (id) { pick[id] = 1; });
    ((cat && cat.systems) || []).forEach(function (s) {
      if (!pick[s.id] || (isLocked && isLocked(s))) return;
      out = out.concat(systemTopics(s));
    });
    return out;
  }
  function topicMinutes(cat, id) {
    var sys = (cat && cat.systems) || [];
    for (var i = 0; i < sys.length; i++) {
      var s = sys[i];
      if (s.module && s.module.id === id) return s.module.estMinutes || 60;
      for (var j = 0; j < (s.diseases || []).length; j++) if (s.diseases[j].id === id) return s.diseases[j].estMinutes || 60;
    }
    return 60;
  }
  function topicEntry(cat, id) {
    var sys = (cat && cat.systems) || [];
    for (var i = 0; i < sys.length; i++) {
      var s = sys[i];
      if (s.module && s.module.id === id) return { id: id, title: s.module.title, system: s, minutes: s.module.estMinutes || 60 };
      for (var j = 0; j < (s.diseases || []).length; j++) if (s.diseases[j].id === id) return { id: id, title: s.diseases[j].title, system: s, minutes: s.diseases[j].estMinutes || 60 };
    }
    return null;
  }
  /* When each unlearnt topic of the queue is likely to come up, from the minutes a day: [{ id, day }] (day = day number).
     A topic is about its estimated minutes of study; the day's minutes fill in order, and a topic that starts on a day
     belongs to that day. learnt: { id: day }. */
  function project(queue, learnt, minutesOf, minsPerDay, t) {
    var out = [], used = 0, per = Math.max(5, minsPerDay || 30);
    (queue || []).forEach(function (id) {
      if (own(learnt, id)) return;
      out.push({ id: id, day: t + Math.floor(used / per) });
      used += Math.max(5, minutesOf(id) || 60);
    });
    return out;
  }
  /* The pace line: plain arithmetic, never a scare. remaining: minutes of unlearnt topics. exam: day number or null.
     -> { daysLeft, need (minutes a day to finish a week before the exam), onTrack, finishDay } */
  function pace(remaining, t, exam, mins) {
    var per = Math.max(5, mins || 30), finishDay = t + Math.ceil(remaining / per) - (remaining ? 1 : 0);
    if (exam == null || !isFinite(exam)) return { daysLeft: null, need: null, onTrack: null, finishDay: finishDay };
    var daysLeft = exam - t, studyDays = Math.max(1, daysLeft - 7);
    var need = remaining ? Math.ceil(remaining / studyDays / 5) * 5 : 0;
    return { daysLeft: daysLeft, need: need, onTrack: need <= per, finishDay: finishDay };
  }
  // Topics due for spaced review today, most overdue first. rev: { id: [stage, dueDay] }.
  function dueReviews(rev, t) {
    var out = [];
    for (var id in rev) if (own(rev, id) && rev[id] && rev[id][1] <= t && rev[id][0] < REVIEW_GAPS.length) out.push(id);
    out.sort(function (a, b) { return rev[a][1] - rev[b][1] || (a < b ? -1 : 1); });
    return out;
  }
  // A review done today: the next gap, or finished after the last.
  function advance(rev, id, t) {
    var r = rev[id]; if (!r) return;
    var stage = r[0] + 1;
    rev[id] = [stage, stage >= REVIEW_GAPS.length ? t : t + REVIEW_GAPS[stage]];
  }
  function emptyStore() { return { v: 1, plan: null, learnt: {}, started: {}, rev: {}, log: {}, rem: { on: 0, t: "19:00", eve: 1 }, nx: null, txt: [] }; }

  /* ---------- store ---------- */
  var mem = null;
  function load() {
    if (mem) return mem;
    var s = null;
    try { s = JSON.parse(G.localStorage.getItem(KEY) || "null"); } catch (e) { s = null; }
    var e = emptyStore();
    if (!s || s.v !== 1) s = e;
    for (var k in e) if (own(e, k) && !own(s, k)) s[k] = e[k];
    return (mem = s);
  }
  function save() {
    var s = load(), t = today();
    for (var d in s.log) if (own(s.log, d) && +d < t - KEEP_LOG) delete s.log[d];
    try { G.localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }
  function wipe() { mem = null; try { G.localStorage.removeItem(KEY); } catch (e) {} }

  function ST() { return G.SMD_STUDY || null; }
  function BR() { return G.SMD_CX_BRIDGE || null; }
  function today() { var S = ST(); return S ? S.today() : Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5); }
  function on() { try { return !!(G.SMD_CLINIX_FLAGS && G.SMD_CLINIX_FLAGS.bool("smd_clinix") && G.SMD_CLINIX_FLAGS.bool("smd_clinix_habit")); } catch (e) { return false; } }
  function bridgeOn() { var B = BR(); return !!(B && B.on && B.on()); }
  function logOf(t) { var s = load(); t = t == null ? today() : t; if (!s.log[t]) s.log[t] = { l: 0, p: 0, r: [], t: [] }; return s.log[t]; }
  function peekLog(t) { var s = load(); return s.log[t == null ? today() : t] || { l: 0, p: 0, r: [], t: [] }; }

  /* ---------- the day ---------- */
  // The queue in force: the saved plan's, or (no plan yet) every system this account can open.
  function queueOf(ctx) {
    var s = load(), cat = ctx && ctx.catalog;
    if (s.plan && s.plan.q && s.plan.q.length) {
      // A system that became locked (Pro ended) drops out; topics no longer in the catalog drop out.
      return s.plan.q.filter(function (id) { var e = topicEntry(cat, id); return !!e && !(ctx.locked && ctx.locked(e.system)); });
    }
    return buildQueue(cat, ((cat && cat.systems) || []).map(function (x) { return x.id; }), ctx && ctx.locked);
  }
  // The topic in focus today: the one the student is in the middle of (resume position, unlearnt), else the next unlearnt.
  function current(ctx, q) {
    var s = load(), pos = null;
    try { pos = ctx.P && ctx.P() && ctx.P().position(); } catch (e) {}
    var lg = peekLog();
    // Already moved on today (learnt the topic today): today's focus stays the topic learnt today, so the ticks hold.
    for (var i = 0; i < lg.t.length; i++) if (q.indexOf(lg.t[i]) >= 0 && s.learnt[lg.t[i]] === today()) return lg.t[i];
    if (pos && pos.diseaseId && q.indexOf(pos.diseaseId) >= 0 && !own(s.learnt, pos.diseaseId)) return pos.diseaseId;
    for (var j = 0; j < q.length; j++) if (!own(s.learnt, q[j])) return q[j];
    return null;
  }
  /* Today's items: [{ k, label, title, sub, done, id }]. k: learn | practise | review | mcq. */
  function items(ctx) {
    var s = load(), t = today(), cat = ctx.catalog, q = queueOf(ctx), cur = current(ctx, q), lg = peekLog(t), out = [];
    var ce = cur && topicEntry(cat, cur);
    if (ce) {
      out.push({ k: "learn", id: cur, label: "Learn", title: ce.title, sub: lg.l ? "Lesson done today" : "Finish one lesson in it today", done: lg.l > 0 });
      out.push({ k: "practise", id: cur, label: "Practise", title: "OSCE, case or viva on " + ce.title, sub: lg.p ? "Done today" : "Answer it the way an examiner would ask", done: lg.p > 0 });
    } else {
      out.push({ k: "practise", id: null, label: "Practise", title: "A viva, station or spotter round", sub: lg.p ? "Done today" : "Every topic in your plan is learnt: keep it fresh", done: lg.p > 0 });
    }
    var due = dueReviews(s.rev, t), rv = lg.r.length ? lg.r[0] : due[0];
    var re = rv && topicEntry(cat, rv);
    if (re) {
      var ago = s.learnt[rv] != null ? t - s.learnt[rv] : null;
      out.push({ k: "review", id: rv, label: "Review", title: re.title, sub: lg.r.length ? "Reviewed today" : (ago != null ? "Learnt " + (ago === 1 ? "yesterday" : ago + " days ago") + ": a quick viva brings it back" : "A quick viva brings it back"), done: lg.r.length > 0 });
    }
    var B = BR(), mt = ce && B && B.topic(cur);
    if (bridgeOn() && mt && mt.modules.length) {
      var n = ST() ? ST().count("prep", t) : 0;
      out.push({ k: "mcq", id: cur, label: "MCQs", title: MCQ_TARGET + " MCQs on " + ce.title + " in PrepNucleus", sub: n >= MCQ_TARGET ? n + " answered today" : n ? n + " of " + MCQ_TARGET + " answered today" : "Test the theory behind the bedside", done: n >= MCQ_TARGET });
    }
    return out;
  }

  /* After every change: the topic the PrepNucleus home row names, the reminder texts for the coming week, the reminders. */
  function refresh(ctx) {
    var s = load(), cat = ctx && ctx.catalog;
    if (!cat) return;
    var q = queueOf(ctx), cur = current(ctx, q), t = today();
    s.nx = cur;
    var mins = (s.plan && s.plan.mins) || 30, proj = project(q, s.learnt, function (id) { return topicMinutes(cat, id); }, mins, t), txt = [], seen = {};
    var its = items(ctx), allDone = its.length && its.every(function (x) { return x.done; });
    if (cur) { var ce = topicEntry(cat, cur); txt.push([t, ce ? ce.title : "", allDone ? 1 : 0]); seen[t] = 1; }
    proj.forEach(function (p) { if (!seen[p.day] && p.day < t + 7) { var e = topicEntry(cat, p.id); txt.push([p.day, e ? e.title : "", 0]); seen[p.day] = 1; } });
    s.txt = txt;
    save();
    try { var B = BR(); if (B && B.reminders) B.reminders.sync(); } catch (e) {}
  }

  /* clinix-screens.js calls this when the student finishes something. kind: lesson | station | case | viva | spotter | chief.
     topic: the CliniX topic it was in, or null. Returns what changed (for tests). */
  var lastCtx = null;
  function note(kind, topic) {
    if (!on()) return null;
    var s = load(), t = today(), lg = logOf(t), res = { learnt: false, reviewed: false };
    if (kind === "lesson") lg.l++; else lg.p++;
    if (topic) {
      if (lg.t.indexOf(topic) < 0) lg.t.push(topic);
      if (kind === "lesson") { if (!own(s.started, topic)) s.started[topic] = t; }
      else if (kind === "station" || kind === "case" || kind === "viva") {
        if (s.rev[topic] && s.rev[topic][1] <= t && s.learnt[topic] !== t && lg.r.indexOf(topic) < 0) {
          advance(s.rev, topic, t); lg.r.push(topic); res.reviewed = true;
        }
        if (!own(s.learnt, topic)) { s.learnt[topic] = t; s.rev[topic] = [0, t + REVIEW_GAPS[0]]; res.learnt = true; }
      }
    }
    save();
    try { if (ST()) ST().mark("clinix"); } catch (e) {}
    if (lastCtx) { try { refresh(lastCtx); cheer(lastCtx, res); } catch (e) {} }
    return res;
  }
  // The student's own progress moments: a topic learnt, the whole day done, a streak milestone. Each fires once.
  function cheer(ctx, res) {
    if (!ctx || !ctx.celebrate) return;
    var t = today(), its = items(ctx);
    if (its.length && its.every(function (x) { return x.done; })) ctx.celebrate("Today's plan done", "Every item ticked. See you tomorrow.", "cxh-day:" + t);
    var sk = ST() ? ST().streak() : 0;
    if (MILESTONES.indexOf(sk) >= 0) ctx.celebrate(sk + " day streak", "CliniX and PrepNucleus days both count.", "cxh-streak:" + sk + ":" + (t - sk + 1));
  }

  /* ---------- views ---------- */
  var WD = ["S", "M", "T", "W", "T", "F", "S"];
  function weekHtml(ctx) {
    var S = ST(); if (!S) return "";
    var w = S.week(), t = today();
    return '<div class="cxh-week" aria-label="Last 7 days">' + w.map(function (d) {
      var dt = new Date((d.d * 864e5) + new Date().getTimezoneOffset() * 60000 + 12 * 36e5);
      var lab = WD[dt.getDay()], tip = d.on ? "studied" : "not studied";
      return '<span class="cxh-wd' + (d.on ? " cxh-wd--on" : "") + (d.d === t ? " cxh-wd--today" : "") + '" aria-label="' + (d.d === t ? "Today" : lab) + ", " + tip + '"><i>' + (d.on ? ctx.ic("check") : "") + "</i><b>" + lab + "</b></span>";
    }).join("") + "</div>";
  }
  function itemHtml(ctx, it, n) {
    var act = it.k === "mcq" ? "cx-h-mcq" : it.k === "learn" ? "cx-h-learn" : it.k === "review" ? "cx-h-review" : "cx-h-practise";
    return '<button type="button" class="cxh-item' + (it.done ? " cxh-item--done" : "") + '" data-act="' + act + '"' + (it.id ? ' data-id="' + ctx.esc(it.id) + '"' : "") + ' aria-label="' + ctx.esc(it.label + ": " + it.title + (it.done ? ", done" : "")) + '">' +
      '<span class="cxh-tick" aria-hidden="true">' + (it.done ? ctx.ic("check") : String(n)) + "</span>" +
      '<span class="cxh-txt"><span class="cxh-k">' + ctx.esc(it.label) + '</span><span class="cxh-t">' + ctx.esc(it.title) + '</span><span class="cxh-s">' + ctx.esc(it.sub) + "</span></span>" +
      ctx.ic("chevron_right") + "</button>";
  }
  // The Today card for CliniX home. "" when the flag is off or the catalog is not in yet.
  function todayHtml(ctx) {
    if (!on() || !ctx || !ctx.catalog) return "";
    css();
    lastCtx = ctx;
    var s = load(), its = items(ctx), done = its.filter(function (x) { return x.done; }).length, sk = ST() ? ST().streak() : 0;
    var q = queueOf(ctx), learnt = q.filter(function (id) { return own(s.learnt, id); }).length;
    // The wrap is the .cx-scroll child: on iPad (>= 700px) clinix.css centres every .cx-scroll child with margin auto, which
    // would wipe a margin set on the card itself and run it to the screen edges. The wrap takes that rule; the card keeps its inset.
    var h = '<div class="cxh-wrap"><section class="cxh-today" aria-label="Today in CliniX">' +
      '<div class="cxh-top"><div class="cxh-streak' + (sk ? " cxh-streak--on" : "") + '">' + ctx.ic("local_fire_department") +
      (sk ? "<span><b>" + sk + "</b> day streak</span></div>" : "<span>Start a streak today</span></div>") + weekHtml(ctx) + "</div>" +
      '<div class="cxh-head"><span class="cxh-h">Today</span><span class="cxh-count">' + done + " of " + its.length + " done</span></div>" +
      '<div class="cxh-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + its.length + '" aria-valuenow="' + done + '"><i style="width:' + (its.length ? Math.round(done / its.length * 100) : 0) + '%"></i></div>' +
      '<div class="cxh-items">' + its.map(function (it, i) { return itemHtml(ctx, it, i + 1); }).join("") + "</div>" +
      '<button type="button" class="cxh-plan" data-act="cx-h-plan">' + ctx.ic(s.plan ? "event_note" : "add_task") +
      '<span class="cxh-plan-t">' + (s.plan ? "Your plan: " + learnt + " of " + q.length + " topics learnt" : "Make your study plan") + "</span>" +
      '<span class="cxh-plan-s">' + (s.plan ? planLine(ctx, s, q) : "Pick your exam, minutes a day and systems. Get a daily reminder.") + "</span>" + ctx.ic("chevron_right") + "</button>" +
      "</section></div>";
    G.setTimeout(function () { refresh(ctx); }, 0);
    return h;
  }
  function remainingMinutes(ctx, s, q) { var m = 0; q.forEach(function (id) { if (!own(s.learnt, id)) m += topicMinutes(ctx.catalog, id); }); return m; }
  function fmtDay(d) { try { return new Date(d * 864e5 + new Date().getTimezoneOffset() * 60000 + 12 * 36e5).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }); } catch (e) { return ""; } }
  function planLine(ctx, s, q) {
    var t = today(), rem = remainingMinutes(ctx, s, q), mins = s.plan.mins || 30, p = pace(rem, t, s.plan.exam, mins);
    if (!rem) return "Every topic learnt. Reviews keep them fresh.";
    if (p.daysLeft == null) return mins + " minutes a day: about " + fmtDay(p.finishDay) + " to finish";
    if (p.daysLeft < 0) return "Exam date has passed. Edit the plan to set a new one.";
    return p.onTrack ? "On track: " + mins + " minutes a day finishes before the exam" : "To finish a week before the exam, about " + p.need + " minutes a day";
  }

  // The bridge row on a CliniX topic screen: its PrepNucleus MCQs, and mark-as-learnt.
  function diseaseHtml(id, ctx) {
    var out = "", B = BR(), t = B && B.topic(id), s = on() ? load() : null;
    if (bridgeOn() && t && t.modules.length) out += ctx.row("cx-h-mcq", "quiz", "Practise MCQs in PrepNucleus", "Questions on " + t.title + ", with explanations");
    if (s) {
      var lt = own(s.learnt, id);
      out += '<button type="button" class="cx-row" data-act="cx-h-learnt" data-id="' + ctx.esc(id) + '">' +
        '<span class="cx-row-ic">' + ctx.ic(lt ? "task_alt" : "check_circle") + "</span>" +
        '<span class="cx-row-txt"><span class="cx-row-t">' + (lt ? "Learnt " + ctx.esc(fmtDay(s.learnt[id])) : "Mark as learnt") + "</span>" +
        '<span class="cx-row-s">' + (lt ? "Spaced reviews bring it back at 1, 3, 7, 14 and 30 days" : "Moves your plan on and schedules spaced review") + "</span></span>" + ctx.ic("chevron_right") + "</button>";
    }
    return out ? '<section class="cx-sec"><div class="cx-sec-h">Keep going</div><div class="cx-rows">' + out + "</div></section>" : "";
  }

  /* ---------- plan setup ---------- */
  var draft = null;
  function dateStr(d) { if (d == null) return ""; var x = new Date(d * 864e5); return x.toISOString().slice(0, 10); }
  function strDay(v) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || "")); return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5) : null; }
  function newDraft(ctx) {
    var s = load(), p = s.plan, cat = ctx.catalog, sys = ((cat && cat.systems) || []).filter(function (x) { return !ctx.locked(x) && systemTopics(x).length; }).map(function (x) { return x.id; });
    var mode = null; try { mode = G.localStorage.getItem("smd_clinix_mode"); } catch (e) {}
    return { goal: p ? p.goal : (mode === "pg" ? "pg" : "mbbs"), exam: p ? p.exam : null, mins: p ? p.mins : 30, sys: p ? p.sys.slice() : sys, rem: !!s.rem.on, t: s.rem.t || "19:00", eve: s.rem.eve !== 0, msg: "" };
  }
  function chip(act, v, label, onx, extra) {
    return '<button type="button" class="cxh-chip' + (onx ? " cxh-chip--on" : "") + '" role="checkbox" aria-checked="' + !!onx + '" data-act="' + act + '" data-id="' + v + '"' + (extra || "") + ">" + label + "</button>";
  }
  function sw(act, onx, label, sub, dis) {
    return '<button type="button" class="cxh-sw" role="switch" aria-checked="' + !!onx + '" data-act="' + act + '"' + (dis ? " disabled" : "") + '><span class="cxh-sw-txt"><b>' + label + "</b>" + (sub ? "<small>" + sub + "</small>" : "") + '</span><span class="cxh-sw-track" aria-hidden="true"><i></i></span></button>';
  }
  function renderSetup(host, ctx) {
    css();
    lastCtx = ctx;
    if (!draft) draft = newDraft(ctx);
    var d = draft, cat = ctx.catalog || { systems: [] }, esc = ctx.esc, RE = BR() && BR().reminders, canRemind = !!(RE && RE.available());
    var h = ctx.header("Your study plan", "Set it once, change it any time") + '<div class="cxh-form">';
    h += '<div class="cxh-q">What are you preparing for?</div><div class="cx-rows">' + GOALS.map(function (g) {
      var onx = d.goal === g[0];
      return '<button type="button" class="cx-row cxh-opt' + (onx ? " cxh-opt--on" : "") + '" role="radio" aria-checked="' + onx + '" data-act="cx-h-goal" data-id="' + g[0] + '">' +
        '<span class="cx-row-ic">' + ctx.ic(onx ? "radio_button_checked" : "radio_button_unchecked") + '</span><span class="cx-row-txt"><span class="cx-row-t">' + esc(g[1]) + '</span><span class="cx-row-s">' + esc(g[2]) + "</span></span></button>";
    }).join("") + "</div>";
    if (d.goal !== "daily") {
      h += '<label class="cxh-q" for="cxhExam">Exam date (optional)</label><input class="cxh-in" type="date" id="cxhExam" value="' + esc(dateStr(d.exam)) + '" min="' + esc(dateStr(today())) + '">' +
        '<div class="cxh-help">Used only to show how many minutes a day finishes the plan in time.</div>';
    }
    h += '<div class="cxh-q">Minutes a day</div><div class="cxh-chips" role="group" aria-label="Minutes a day">' + MINS.map(function (m) { return chip("cx-h-mins", m, m + " min", d.mins === m).replace('role="checkbox"', 'role="radio"'); }).join("") + "</div>";
    h += '<div class="cxh-q">Systems</div><div class="cxh-chips" role="group" aria-label="Systems">' + (cat.systems || []).filter(function (x) { return systemTopics(x).length; }).map(function (x) {
      var lk = ctx.locked(x);
      return chip("cx-h-sys", esc(x.id), (lk ? ctx.ic("lock") : "") + esc(x.title), !lk && d.sys.indexOf(x.id) >= 0, lk ? ' aria-disabled="true"' : "");
    }).join("") + "</div>";
    h += '<div class="cxh-q">Reminders</div><div class="cxh-rem">';
    if (canRemind) {
      h += sw("cx-h-rem", d.rem, "Daily study reminder", d.rem ? "Every day at the time below, with that day's topic" : "Off. Nothing is sent.") +
        (d.rem ? '<label class="cxh-sub" for="cxhTime">Time</label><input class="cxh-in" type="time" id="cxhTime" value="' + esc(d.t) + '">' +
          sw("cx-h-eve", d.eve, "Evening streak reminder", "At 9 pm, only on a day you have not studied yet") : "");
    } else h += '<div class="cxh-help">Reminders arrive in the StewardMD app on your phone.</div>';
    if (d.msg) h += '<div class="cxh-warn" role="status">' + esc(d.msg) + "</div>";
    h += "</div>" +
      '<button type="button" class="cx-btn cx-btn--primary cxh-save" data-act="cx-h-save"' + (d.sys.length ? "" : " disabled") + ">Save my plan</button>" +
      (d.sys.length ? "" : '<div class="cxh-help">Pick at least one system.</div>') + "</div>";
    host.innerHTML = h;
  }
  function readInputs() {
    if (!draft) return;
    var ex = G.document.getElementById("cxhExam"), tm = G.document.getElementById("cxhTime");
    if (ex) draft.exam = strDay(ex.value);
    if (tm && /^\d{2}:\d{2}$/.test(tm.value)) draft.t = tm.value;
  }
  function savePlan(ctx) {
    readInputs();
    var s = load(), d = draft, t = today();
    var q = buildQueue(ctx.catalog, d.sys, ctx.locked);
    s.plan = { goal: d.goal, exam: d.goal === "daily" ? null : d.exam, mins: d.mins, sys: d.sys.slice(), q: q, at: (s.plan && s.plan.at) || t };
    s.rem = { on: d.rem ? 1 : 0, t: d.t, eve: d.eve ? 1 : 0 };
    save();
    draft = null;
    refresh(ctx);
  }

  /* ---------- the plan ---------- */
  function renderPlan(host, ctx) {
    css();
    lastCtx = ctx;
    var s = load(), cat = ctx.catalog, esc = ctx.esc, t = today();
    if (!s.plan) { renderSetup(host, ctx); return; }
    var q = queueOf(ctx), learnt = q.filter(function (id) { return own(s.learnt, id); }).length;
    var proj = project(q, s.learnt, function (id) { return topicMinutes(cat, id); }, s.plan.mins, t), when = {};
    proj.forEach(function (p) { when[p.id] = p.day; });
    var cur = current(ctx, q);
    var goal = GOALS.filter(function (g) { return g[0] === s.plan.goal; })[0];
    var h = ctx.header("Your study plan", goal ? goal[1] : "") +
      '<div class="cxh-sum">' + ctx.progressBar(q.length ? Math.round(learnt / q.length * 100) : 0, learnt + " of " + q.length + " topics learnt") +
      '<div class="cxh-pace">' + esc(planLine(ctx, s, q)) + "</div>" +
      (s.plan.exam != null && s.plan.exam >= t ? '<div class="cxh-help">Exam on ' + esc(fmtDay(s.plan.exam)) + ", " + (s.plan.exam - t) + " days from today.</div>" : "") +
      '<div class="cxh-btns"><button type="button" class="cx-btn cx-btn--ghost" data-act="cx-h-edit">Edit plan</button></div></div>';
    var due = dueReviews(s.rev, t);
    if (due.length) {
      h += '<section class="cx-sec"><div class="cx-sec-h">Due for review</div><div class="cx-rows">' + due.slice(0, 6).map(function (id) {
        var e = topicEntry(cat, id);
        return e ? '<button type="button" class="cx-row" data-act="cx-h-review" data-id="' + esc(id) + '"><span class="cx-row-ic">' + ctx.ic("history") + '</span><span class="cx-row-txt"><span class="cx-row-t">' + esc(e.title) + '</span><span class="cx-row-s">Learnt ' + esc(fmtDay(s.learnt[id])) + ": a short viva</span></span>" + ctx.ic("chevron_right") + "</button>" : "";
      }).join("") + "</div></section>";
    }
    var lastSys = null;
    h += '<section class="cx-sec"><div class="cx-sec-h">Topics in order</div><div class="cx-rows cxh-list">';
    q.forEach(function (id) {
      var e = topicEntry(cat, id); if (!e) return;
      var lt = own(s.learnt, id), isCur = id === cur, wd = when[id];
      var lab = lt ? "Learnt " + fmtDay(s.learnt[id]) : isCur ? "Today" : wd === t + 1 ? "Tomorrow" : wd != null ? fmtDay(wd) : "";
      if (e.system.id !== lastSys) { lastSys = e.system.id; h += '<div class="cxh-grp">' + esc(e.system.title) + "</div>"; }
      h += '<button type="button" class="cx-row cxh-trow' + (lt ? " cxh-trow--done" : "") + (isCur ? " cxh-trow--cur" : "") + '" data-act="cx-h-open" data-id="' + esc(id) + '">' +
        '<span class="cx-row-ic">' + ctx.ic(lt ? "check" : isCur ? "play_arrow" : "radio_button_unchecked") + "</span>" +
        '<span class="cx-row-txt"><span class="cx-row-t">' + esc(e.title) + '</span><span class="cx-row-s">' + esc(lab + (lab ? " · " : "") + "about " + e.minutes + " min") + "</span></span>" + ctx.ic("chevron_right") + "</button>";
    });
    h += "</div></section>";
    host.innerHTML = h;
  }

  /* ---------- actions (clinix-screens.js forwards cx-h-*) ---------- */
  function act(a, el, ctx) {
    lastCtx = ctx;
    var id = el && el.getAttribute("data-id");
    switch (a) {
      case "cx-h-learn": case "cx-h-open": if (id) { ctx.haptic("tap"); ctx.openDisease(id); } return true;
      case "cx-h-practise": ctx.haptic("tap"); if (id) ctx.openDisease(id, { assess: true }); else { ctx.state.practiceMode = "viva"; ctx.go("practice"); } return true;
      case "cx-h-review": if (id) { ctx.haptic("tap"); ctx.openDisease(id, { assess: true }); } return true;
      case "cx-h-mcq": {
        var tid = id || (ctx.state && ctx.state.diseaseId), B = BR();
        ctx.haptic("tap");
        if (!B || !B.openPrep(tid)) ctx.toast("PrepNucleus is not available on this device");
        return true;
      }
      case "cx-h-plan": ctx.haptic("tap"); draft = null; ctx.go(load().plan ? "hplan" : "hsetup"); return true;
      case "cx-h-edit": ctx.haptic("tap"); draft = null; ctx.go("hsetup"); return true;
      case "cx-h-goal": readInputs(); draft.goal = id; ctx.repaint(); return true;
      case "cx-h-mins": readInputs(); draft.mins = +id || 30; ctx.repaint(); return true;
      case "cx-h-sys": {
        readInputs();
        if (el.getAttribute("aria-disabled") === "true") { ctx.toast("This system needs Pro"); return true; }
        var i = draft.sys.indexOf(id);
        if (i >= 0) draft.sys.splice(i, 1); else draft.sys.push(id);
        ctx.repaint(); return true;
      }
      case "cx-h-eve": readInputs(); draft.eve = !draft.eve; ctx.repaint(); return true;
      case "cx-h-rem": {
        readInputs();
        if (draft.rem) { draft.rem = false; draft.msg = ""; ctx.repaint(); return true; }
        var RE = BR() && BR().reminders;
        if (!RE) return true;
        RE.ask().then(function (p) {
          if (!draft) return;
          if (p === "granted") { draft.rem = true; draft.msg = ""; }
          else draft.msg = "Notifications are off for StewardMD in your phone's Settings. Turn them on there, then here.";
          ctx.repaint();
        });
        return true;
      }
      case "cx-h-save":
        ctx.haptic("success"); savePlan(ctx);
        ctx.toast("Plan saved");
        ctx.back();
        if (ctx.state.stack[ctx.state.stack.length - 1] !== "hplan") ctx.go("hplan");
        return true;
      case "cx-h-learnt": {
        if (!id) return true;
        var s = load(), t = today();
        if (own(s.learnt, id)) { ctx.toast("Already learnt. Reviews keep it fresh."); return true; }
        s.learnt[id] = t; s.rev[id] = [0, t + REVIEW_GAPS[0]];
        var lg = logOf(t); if (lg.t.indexOf(id) < 0) lg.t.push(id);
        save(); refresh(ctx); ctx.haptic("success"); ctx.toast("Marked learnt. First review tomorrow.");
        ctx.repaint(); return true;
      }
    }
    return false;
  }

  /* ---------- styles (scoped to #clinixRoot, injected once; clinix.css stays untouched) ---------- */
  var cssDone = false;
  function css() {
    if (cssDone || !G.document || !G.document.head) return;
    cssDone = true;
    if (G.document.querySelector('link[href^="/clinix-habit.css"]')) return;
    var l = G.document.createElement("link");
    l.rel = "stylesheet"; l.href = "/clinix-habit.css?v=cxh3";
    G.document.head.appendChild(l);
  }

  var API = {
    on: on, note: note, items: items, todayHtml: todayHtml, diseaseHtml: diseaseHtml, renderPlan: renderPlan, renderSetup: renderSetup,
    act: act, refresh: refresh, wipe: wipe, store: load, KEY: KEY,
    _pure: { systemTopics: systemTopics, buildQueue: buildQueue, project: project, pace: pace, dueReviews: dueReviews, advance: advance, topicEntry: topicEntry, strDay: strDay, dateStr: dateStr, REVIEW_GAPS: REVIEW_GAPS },
    _reset: function () { mem = null; draft = null; lastCtx = null; }
  };
  G.SMD_CLINIX_HABIT = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
