/* StewardMD persona demos (onboard-demos.js). window.SMD_DEMOS. ES5, no library.
   Owner, 2026-12-04: a playable demo per persona family, after the role question and the persona's particle story
   (onboard-story.js "p_<family>", onboard-persona.js). Medicine, ICU and interns play the night-call case
   (onboard-case.js); these are the other seven:
     surgeon  WHO time-out, antibiotic prophylaxis with its guideline, a spoken OT note that MaiK structures
     eye      name the lesions on a drawn fundus, grade the retinopathy (ICDR)
     anaes    predicted body weight, then tidal volume against plateau and driving pressure, live
     obg      read a drawn CTG: baseline, decelerations, then the FIGO category
     paeds    a weight-based paracetamol dose, the volume for the syrup on the shelf, and how often
     student  one NEET-PG style question, then one clinical skill put in order (CliniX)
     clinic   the OPD queue, a prescription, then a FollowCare reminder
   Honesty: every patient, photo and trace is an EXAMPLE, labelled on every screen. Every fact is standard teaching
   with its source named where it is a rule (WHO checklist, ASHP/IDSA/SIS/SHEA 2013, ICDR, ARDSNet, FIGO 2015).
   Nothing is saved and nothing leaves the phone. No em-dash in any string. Reduced motion: no transitions, values
   appear at once. Shares the case's look (onboard-case.js k- classes). Pure helpers load under node. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  /* ================================= pure ================================= */
  // Anaesthesia: predicted body weight (ARDSNet), kg, one decimal. Height in cm.
  function pbw(heightCm, male) { var v = (male ? 50 : 45.5) + 0.91 * (heightCm - 152.4); return Math.round(v * 10) / 10; }
  // A teaching lung: plateau = PEEP + Vt / compliance; driving pressure = plateau - PEEP. cmH2O, one decimal.
  var VENT = { height: 175, male: true, peep: 10, compliance: 30 };
  function vent(vt, o) {
    o = o || VENT;
    var w = pbw(o.height, o.male), dp = Math.round(vt / o.compliance * 10) / 10, pl = Math.round((o.peep + vt / o.compliance) * 10) / 10;
    return { pbw: w, perKg: Math.round(vt / w * 10) / 10, plateau: pl, driving: dp, safe: pl <= 30 && dp <= 15 && vt / w <= 8 };
  }
  // Paediatrics: paracetamol 15 mg/kg a dose, at most 4 doses (60 mg/kg) a day; syrup volume in mL, one decimal.
  function paraDose(kg) { return Math.round(kg * 15); }
  function syrupMl(mg, mgPer5) { return Math.round(mg / mgPer5 * 5 * 100) / 100; }
  function dayMax(kg) { return kg * 60; }
  // Obstetrics: the drawn CTG. FHR (bpm) and uterine activity (0..1) at minute t of a 10 minute strip.
  var CTG = { baseline: 150, contractions: [2, 5, 8], lag: 0.75, depth: 28, wiggle: 2 };
  function ctgAt(t) {
    var f = CTG.baseline + Math.sin(t * 19) * CTG.wiggle * 0.6 + Math.sin(t * 7.3) * CTG.wiggle * 0.4, u = 0;
    CTG.contractions.forEach(function (c) {
      var a = (t - c) / 0.42; u += Math.exp(-a * a);
      var b = (t - c - CTG.lag) / 0.5; f -= CTG.depth * Math.exp(-b * b);
    });
    return { fhr: Math.round(f * 10) / 10, toco: Math.min(1, u) };
  }
  // Grade a multi-select against the right set (same shape as onboard-case.js gradeSigns).
  function grade(picked, right) {
    var set = {}; (picked || []).forEach(function (x) { set[x] = 1; });
    var hit = right.filter(function (r) { return set[r]; }), miss = right.filter(function (r) { return !set[r]; });
    var extra = (picked || []).filter(function (p) { return right.indexOf(p) < 0; });
    return { hit: hit, miss: miss, extra: extra, perfect: !miss.length && !extra.length };
  }
  // Student: put the steps in order; returns how many of the taps so far are in the right place.
  function inOrder(taps, order) { for (var i = 0; i < taps.length; i++) if (taps[i] !== order[i]) return i; return taps.length; }
  // Clinic: the follow-up date, "18 Dec", in India time.
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function followDate(days, now) { var d = new Date((now || Date.now()) + days * 864e5 + 330 * 60000); return d.getUTCDate() + " " + MON[d.getUTCMonth()]; }

  var IDS = ["surgeon", "eye", "anaes", "obg", "paeds", "student", "clinic"];
  var PURE = { IDS: IDS, pbw: pbw, VENT: VENT, vent: vent, paraDose: paraDose, syrupMl: syrupMl, dayMax: dayMax, CTG: CTG, ctgAt: ctgAt,
    grade: grade, inOrder: inOrder, followDate: followDate };
  if (NODE) { module.exports = PURE; return; }

  /* ================================= browser ================================= */
  var D = G.document, S = null;
  function reduced() { try { return G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
  function hap(k) { try { var h = G.SMD_HAPTICS; if (h && h[k]) h[k](); else if (h && h.light) h.light(); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function track(ev, d) { try { if (S && S.track) S.track(ev, d || {}); } catch (e) {} }

  var F = "-apple-system,BlinkMacSystemFont,'SF Pro Display','SF Pro Text',Roboto,'Segoe UI',sans-serif";
  var CSS =
    "#smdDemo{--k-bg:#0a0a0a;--k-s1:#141414;--k-s2:#1d1d1d;--k-line:rgba(255,255,255,.09);--k-ink:#f2f2f0;--k-mut:rgba(242,242,240,.66);--k-dim:rgba(242,242,240,.46);" +
    "--k-acc:#42cdb5;--k-acc-ink:#04211c;--k-warn:#f2b45c;--k-lo:#ef7d77;--k-ease:cubic-bezier(.23,1,.32,1);" +
    "position:fixed;inset:0;z-index:2147482050;background:var(--k-bg);color:var(--k-ink);display:flex;flex-direction:column;font:400 1rem/1.45 " + F + ";-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}" +
    "#smdDemo *{box-sizing:border-box}#smdDemo button{font-family:inherit;color:var(--k-ink)}#smdDemo :focus-visible{outline:2px solid var(--k-acc);outline-offset:2px}" +
    "#smdDemo .k-btn{color:var(--k-bg)}#smdDemo .k-btn.acc{background:var(--k-acc);color:var(--k-acc-ink)}#smdDemo .k-link{color:var(--k-mut)}" +
    "html.smd-ob2pre #smdDemo .k-top{padding-top:calc(env(safe-area-inset-top,0px) + 60px)}" +
    // Choices: one tap answers; the right one turns teal, a wrong pick amber, the rest step back.
    ".d-opts{display:flex;flex-direction:column;gap:10px}" +
    ".d-opt{position:relative;min-height:60px;padding:12px 16px 12px 50px;border-radius:18px;border:1.5px solid var(--k-line);background:var(--k-s1);text-align:left;cursor:pointer;font-weight:600;font-size:1rem;line-height:1.3;transition:transform .14s ease,border-color .2s ease,background-color .2s ease,opacity .25s ease}" +
    ".d-opt:active{transform:scale(.98)}.d-opt[disabled]{cursor:default}.d-opt[disabled]:active{transform:none}" +
    ".d-opt .m{position:absolute;left:14px;top:50%;margin-top:-12px;width:24px;height:24px;border-radius:50%;border:1.5px solid rgba(255,255,255,.22);display:flex;align-items:center;justify-content:center;font:700 .75rem/1 " + F + ";color:var(--k-mut)}" +
    ".d-opt small{display:block;font-weight:500;color:var(--k-mut);font-size:.8125rem;margin-top:3px}" +
    ".d-opt.right{border-color:var(--k-acc);background:#0f2622}.d-opt.right .m{background:var(--k-acc);border-color:var(--k-acc);color:var(--k-acc-ink)}" +
    ".d-opt.wrong{border-color:var(--k-warn);background:#241b0c}.d-opt.wrong .m{border-color:var(--k-warn);color:var(--k-warn)}.d-opt.dim{opacity:.45}" +
    ".d-chips{display:flex;flex-wrap:wrap;gap:8px}" +
    ".d-chip{min-height:44px;padding:0 14px;border-radius:999px;border:1.5px solid var(--k-line);background:var(--k-s1);font-weight:600;font-size:.9375rem;cursor:pointer;transition:transform .14s ease,border-color .2s ease,background-color .2s ease}" +
    ".d-chip:active{transform:scale(.96)}.d-chip[aria-pressed=true]{border-color:var(--k-ink);background:var(--k-s2)}" +
    ".d-chip.ok{border-color:var(--k-acc);background:#0f2622}.d-chip.miss{border-color:var(--k-warn);border-style:dashed}.d-chip.extra{opacity:.45;text-decoration:line-through}" +
    ".d-say{background:var(--k-s1);border:1px solid var(--k-line);border-radius:20px;padding:16px;margin-top:14px}" +
    ".d-say b{display:block;margin-bottom:4px}.d-say p{margin:0;color:var(--k-mut);text-wrap:pretty}.d-say p + p{margin-top:8px}" +
    ".d-src{display:block;margin-top:10px;font-size:.75rem;color:var(--k-dim)}" +
    ".d-art{position:relative;border-radius:22px;overflow:hidden;background:#000;border:1px solid var(--k-line);margin:4px 0 14px}" +
    ".d-art svg{display:block;width:100%;height:auto}" +
    ".d-cap{position:absolute;left:10px;bottom:10px;font:600 .6875rem/1 " + F + ";color:rgba(255,255,255,.7);background:rgba(0,0,0,.55);padding:5px 8px;border-radius:999px}" +
    ".d-ring{opacity:0;transition:opacity .4s ease}.d-show .d-ring{opacity:1}" +
    ".d-draw{stroke-dasharray:var(--len);stroke-dashoffset:var(--len);animation:d-draw 2.4s var(--k-ease) .2s forwards}@keyframes d-draw{to{stroke-dashoffset:0}}" +
    ".d-pulse{animation:d-pulse 1.6s ease-in-out infinite;transform-origin:center;transform-box:fill-box}@keyframes d-pulse{50%{transform:scale(1.5);opacity:.5}}" +
    // Checklist rows (surgeon): tap to confirm, the ring fills.
    ".d-list{display:flex;flex-direction:column;gap:8px}" +
    ".d-row{display:flex;align-items:center;gap:12px;min-height:60px;padding:10px 14px;border-radius:16px;border:1.5px solid var(--k-line);background:var(--k-s1);text-align:left;font-weight:600;cursor:pointer;transition:transform .14s ease,border-color .2s ease,background-color .2s ease}" +
    ".d-row:active{transform:scale(.98)}.d-row .ck{flex:none;width:26px;height:26px;border-radius:8px;border:1.5px solid rgba(255,255,255,.25);display:flex;align-items:center;justify-content:center;transition:background-color .15s ease,border-color .15s ease}" +
    ".d-row .ck svg{width:14px;height:14px;opacity:0;transform:scale(.6);transition:opacity .15s ease,transform .25s cubic-bezier(.34,1.56,.64,1)}" +
    ".d-row[aria-pressed=true]{border-color:var(--k-acc);background:#0f2622}.d-row[aria-pressed=true] .ck{background:var(--k-acc);border-color:var(--k-acc)}.d-row[aria-pressed=true] .ck svg{opacity:1;transform:none}" +
    ".d-row.bad{animation:d-shake .35s ease}@keyframes d-shake{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}" +
    ".d-row .n{flex:none;width:26px;height:26px;border-radius:50%;background:var(--k-acc);color:var(--k-acc-ink);font:700 .8125rem/26px " + F + ";text-align:center}" +
    ".d-meter{display:flex;align-items:center;gap:14px;margin:0 0 14px}" +
    ".d-meter svg{flex:none;width:56px;height:56px;transform:rotate(-90deg)}.d-meter circle{fill:none;stroke-width:6}" +
    ".d-meter .bg{stroke:rgba(255,255,255,.1)}.d-meter .fg{stroke:var(--k-acc);stroke-linecap:round;transition:stroke-dashoffset .5s var(--k-ease)}" +
    ".d-meter b{font:700 1.375rem/1 " + F + ";font-variant-numeric:tabular-nums}.d-meter span{display:block;color:var(--k-mut);font-size:.8125rem;margin-top:2px}" +
    // Numbers (anaesthesia, paeds): big tabular figures.
    ".d-nums{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0 4px}" +
    ".d-num{background:var(--k-s1);border:1px solid var(--k-line);border-radius:16px;padding:12px;transition:border-color .2s ease,background-color .2s ease}" +
    ".d-num span{display:block;font-size:.75rem;font-weight:600;color:var(--k-mut)}.d-num b{display:block;font:700 1.5rem/1.1 " + F + ";font-variant-numeric:tabular-nums;margin-top:6px}.d-num b small{font-size:.75rem;color:var(--k-dim);margin-left:3px;font-weight:600}" +
    ".d-num.ok{border-color:var(--k-acc)}.d-num.ok b{color:var(--k-acc)}.d-num.bad{border-color:var(--k-lo)}.d-num.bad b{color:var(--k-lo)}" +
    ".d-big{font:700 3.25rem/1 " + F + ";font-variant-numeric:tabular-nums;margin:8px 0 4px}.d-big small{font-size:1rem;color:var(--k-mut);margin-left:6px;font-weight:600}" +
    ".d-eq{font:500 1rem/1.4 " + F + ";color:var(--k-mut);font-variant-numeric:tabular-nums}" +
    ".d-sweep{animation:d-sweep 3s linear infinite}@keyframes d-sweep{from{transform:translateX(0)}to{transform:translateX(304px)}}" +
    // Dictation (surgeon): a live waveform, the words, then MaiK's structured note.
    ".d-mic{display:flex;flex-direction:column;align-items:center;gap:12px;margin:8px 0 16px}" +
    ".d-micb{width:88px;height:88px;border-radius:50%;border:0;background:var(--k-acc);color:var(--k-acc-ink);display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 0 0 0 rgba(66,205,181,.5);transition:transform .14s ease}" +
    ".d-micb:active{transform:scale(.95)}.d-micb.on{animation:d-ring 1.4s ease-out infinite}@keyframes d-ring{to{box-shadow:0 0 0 22px rgba(66,205,181,0)}}" +
    ".d-micb svg{width:34px;height:34px}" +
    ".d-bars{display:flex;align-items:center;gap:4px;height:36px}.d-bars i{width:4px;border-radius:2px;background:var(--k-acc);height:6px;transform-origin:center}" +
    ".d-bars.on i{animation:d-eq .9s ease-in-out infinite}" + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (i) { return ".d-bars.on i:nth-child(" + (i + 1) + "){animation-delay:" + (i * 70 % 500) + "ms}"; }).join("") +
    "@keyframes d-eq{50%{transform:scaleY(5)}}" +
    ".d-heard{font:500 1rem/1.5 " + F + ";color:var(--k-mut);min-height:72px;text-wrap:pretty}" +
    ".d-doc{background:#f2f2f0;color:#111;border-radius:16px;padding:14px 16px;margin-top:12px;font:500 .875rem/1.5 " + F + ";-webkit-user-select:text;user-select:text}" +
    ".d-doc h4{margin:10px 0 2px;font:700 .6875rem/1.2 " + F + ";color:#0d5850;letter-spacing:.02em}.d-doc h4:first-child{margin-top:0}.d-doc p{margin:0}" +
    ".d-doc .rv{opacity:0;transform:translateY(6px);animation:d-rv .45s var(--k-ease) forwards;animation-delay:calc(var(--i,0) * 220ms)}@keyframes d-rv{to{opacity:1;transform:none}}" +
    ".d-sig{display:flex;justify-content:space-between;margin-top:12px;padding-top:10px;border-top:1px dashed rgba(0,0,0,.2);font-size:.75rem;color:#555}" +
    // Clinic: the queue and the reminder.
    ".d-q{display:flex;flex-direction:column;gap:8px;margin-bottom:14px}" +
    ".d-tk{display:flex;align-items:center;gap:12px;min-height:58px;padding:10px 14px;border-radius:16px;background:var(--k-s1);border:1px solid var(--k-line);transition:transform .45s var(--k-ease),opacity .35s ease}" +
    ".d-tk b{font:700 1.25rem/1 " + F + ";font-variant-numeric:tabular-nums;width:44px}.d-tk span{color:var(--k-mut);font-size:.875rem}" +
    ".d-tk.now{border-color:var(--k-acc);background:#0f2622}.d-tk.now span{color:var(--k-acc);font-weight:600}.d-tk.gone{transform:translateX(-110%);opacity:0}" +
    ".d-rx{background:#f2f2f0;color:#111;border-radius:16px;padding:14px 16px;min-height:120px;font-size:.9375rem}" +
    ".d-rx .h{display:flex;justify-content:space-between;font:700 1.25rem/1 Georgia,serif;color:#0d5850;margin-bottom:8px}.d-rx .h span{font:500 .75rem/1.6 " + F + ";color:#555}" +
    ".d-rx .li{padding:8px 0;border-top:1px solid rgba(0,0,0,.08);animation:d-rv .4s var(--k-ease) both}.d-rx .li b{display:block}.d-rx .li span{font-size:.8125rem;color:#555}" +
    ".d-rx .em{color:#777;font-size:.875rem;padding-top:6px}" +
    ".d-sms{margin-top:14px;align-self:flex-start;max-width:86%;background:#1f3a35;color:#e6f4f1;border-radius:18px 18px 18px 6px;padding:12px 14px;font-size:.9375rem;text-wrap:pretty;animation:d-rv .45s var(--k-ease) both}" +
    ".d-sms small{display:block;font-size:.6875rem;color:rgba(230,244,241,.6);margin-bottom:4px}" +
    ".d-toast{margin-top:12px;font-weight:600;color:var(--k-acc);display:flex;align-items:center;gap:8px;animation:d-rv .4s var(--k-ease) both}" +
    // The end: what they just used.
    ".d-used{display:flex;flex-direction:column;gap:8px;margin-top:18px}" +
    ".d-used div{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;background:var(--k-s1);border:1px solid var(--k-line)}" +
    ".d-used i{flex:none;width:8px;height:8px;border-radius:50%;background:var(--k-acc)}.d-used span{color:var(--k-mut);font-size:.875rem;display:block}" +
    "@media (prefers-reduced-motion:reduce){#smdDemo *{animation:none !important;transition:none !important}.d-draw{stroke-dashoffset:0}.d-doc .rv,.d-rx .li,.d-sms{opacity:1;transform:none}}";

  var TICK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.2 2.2 4.8-4.9" fill="none" stroke="#04211c" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var MIC = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';
  var LETTER = ["A", "B", "C", "D", "E"];

  /* A one-tap question. opts: [{id, t, sub?}], right: id. Answered: shows right/wrong and locks. */
  function choice(key, opts, right) {
    var mine = S.d[key];
    return '<div class="d-opts" role="group">' + opts.map(function (o, i) {
      var cls = "d-opt";
      if (mine) cls += o.id === right ? " right" : o.id === mine ? " wrong" : " dim";
      return '<button type="button" class="' + cls + '" data-d="pick" data-key="' + key + '" data-v="' + esc(o.id) + '"' + (mine ? " disabled" : "") + '>' +
        '<span class="m" aria-hidden="true">' + (mine && o.id === right ? "✓" : LETTER[i]) + '</span>' + esc(o.t) + (o.sub ? "<small>" + esc(o.sub) + "</small>" : "") + '</button>';
    }).join("") + '</div>';
  }
  function said(title, lines, src) {
    return '<div class="d-say" role="status"><b>' + esc(title) + '</b>' + lines.map(function (l) { return "<p>" + esc(l) + "</p>"; }).join("") + (src ? '<span class="d-src">' + esc(src) + '</span>' : "") + '</div>';
  }
  var EX = function (t) { return '<span class="k-ex">' + esc(t || "Example patient, not a real person") + '</span>'; };
  function nextBtn(label, on) { return '<button type="button" class="k-btn" data-d="next"' + (on === false ? " disabled" : "") + '>' + esc(label) + '</button>'; }
  function countUp(el, to, ms, dec) {
    if (!el) return;
    if (S.reduced) { el.textContent = dec ? to.toFixed(dec) : String(to); return; }
    var t0 = null, gen = S.gen;
    (function step(t) { if (!S || S.gen !== gen) return; if (t0 == null) t0 = t; var f = Math.min(1, (t - t0) / ms), v = to * (1 - Math.pow(1 - f, 3)); el.textContent = dec ? v.toFixed(dec) : String(Math.round(v)); if (f < 1) G.requestAnimationFrame(step); })(G.performance.now());
  }
  function later(fn, ms) { var gen = S.gen; S.tt.push(G.setTimeout(function () { if (S && S.gen === gen) fn(); }, S.reduced ? 0 : ms)); }

  /* ================================= the demos ================================= */
  /* Each: clock (the story's time), beats (render functions -> {chap, h, body, foot}), on(key, value, el) for its own taps,
     end {h, p, used: [[name, what]]}. */
  var DEF = {};

  /* ---------------- surgeon ---------------- */
  var TIMEOUT = [
    "Patient, site and procedure confirmed",
    "Antibiotic prophylaxis given in the last 60 minutes",
    "Anticipated critical events reviewed",
    "Essential imaging displayed"
  ];
  var HEARD = "lap appendix done under GA three ports umbilical and two left iliac fossa inflamed appendix no perforation base healthy two endoloops at the base specimen in a bag ports closed with vicryl skin with staples start orals in six hours";
  DEF.surgeon = {
    clock: ["10:40 AM", "10:42 AM", "11:35 AM"], chaps: ["Time-out", "Prophylaxis", "The note"],
    beats: [
      function () {
        var on = S.d.to || [], n = on.length, C = 2 * Math.PI * 24;
        return { h: "Laparoscopic appendicectomy. Before the incision, the time-out.",
          body: '<p class="k-p">Tap each item as the team confirms it. SURGx keeps this list for every case.</p>' +
            '<div class="d-meter"><svg viewBox="0 0 56 56" aria-hidden="true"><circle class="bg" cx="28" cy="28" r="24"/><circle class="fg" cx="28" cy="28" r="24" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + (C * (1 - n / 4)).toFixed(1) + '"/></svg>' +
            '<div><b>' + n + ' of 4</b><span>' + (n === 4 ? "Time-out complete" : "WHO Surgical Safety Checklist") + '</span></div></div>' +
            '<div class="d-list" role="group" aria-label="Time-out">' + TIMEOUT.map(function (t, i) {
              return '<button type="button" class="d-row" data-d="to" data-v="' + i + '" aria-pressed="' + (on.indexOf(i) > -1 ? "true" : "false") + '"><span class="ck" aria-hidden="true">' + TICK + '</span>' + esc(t) + '</button>';
            }).join("") + '</div>',
          foot: nextBtn("Next: the antibiotic", n === 4) };
      },
      function () {
        var a = S.d.abx, right = "cefmet";
        return { h: "Uncomplicated appendicitis. Which prophylaxis?",
          body: '<p class="k-p">Adult, 70 kg, no allergy. One dose, before the knife.</p>' + choice("abx", [
            { id: "cefmet", t: "Cefazolin 2 g IV plus metronidazole 500 mg IV", sub: "Within 60 minutes before incision" },
            { id: "mero", t: "Meropenem 1 g IV", sub: "At induction" },
            { id: "post", t: "Ceftriaxone for 5 days after surgery" },
            { id: "none", t: "No antibiotic needed" }], right) +
            (a ? said(a === right ? "Right." : "The guideline choice is cefazolin plus metronidazole.",
              ["For an uncomplicated appendicectomy: cefoxitin, cefotetan, or cefazolin plus metronidazole, as one dose within 60 minutes before the incision. Cefazolin 3 g if 120 kg or more.",
                a === "mero" ? "A carbapenem is kept for resistant infection, not routine prophylaxis." : a === "post" ? "Prophylaxis ends when the wound is closed. Longer courses add resistance, not protection." : a === "none" ? "Appendicectomy is a clean-contaminated case, so prophylaxis is advised." : "Your hospital's antibiogram sits beside this in the app."],
              "ASHP, IDSA, SIS and SHEA guideline on surgical prophylaxis, 2013") : ""),
          foot: nextBtn("Next: the OT note", !!a) };
      },
      function () {
        var st = S.d.dict || 0;   // 0 idle, 1 listening, 2 structured
        var bars = ""; for (var i = 0; i < 12; i++) bars += "<i></i>";
        var b = '<p class="k-p">' + (st === 2 ? "MaiK drafts. You check and sign." : "Speak the note the way you would tell a colleague. Tap the mic.") + '</p>';
        if (st < 2) b += '<div class="d-mic"><button type="button" class="d-micb' + (st === 1 ? " on" : "") + '" data-d="mic" aria-label="' + (st === 1 ? "Listening" : "Start dictating") + '"' + (st === 1 ? " disabled" : "") + '>' + MIC + '</button>' +
          '<div class="d-bars' + (st === 1 ? " on" : "") + '" aria-hidden="true">' + bars + '</div></div><div class="d-heard" id="dHeard" aria-live="polite"></div>';
        else b += '<div class="d-doc" aria-label="Structured OT note">' + [
          ["PROCEDURE", "Laparoscopic appendicectomy under general anaesthesia."],
          ["ACCESS", "Three ports: umbilical, two in the left iliac fossa."],
          ["FINDINGS", "Inflamed appendix, not perforated. Healthy base."],
          ["STEPS", "Base secured with two endoloops. Specimen retrieved in a bag."],
          ["CLOSURE", "Port sites closed with Vicryl, skin with staples."],
          ["PLAN", "Oral fluids after 6 hours."]].map(function (r, i) { return '<div class="rv" style="--i:' + i + '"><h4>' + r[0] + '</h4><p>' + esc(r[1]) + '</p></div>'; }).join("") +
          '<div class="d-sig rv" style="--i:6"><span>Draft by MaiK. Example case.</span><span>Sign</span></div></div>';
        return { h: st === 2 ? "Your note, structured." : "Dictate the OT note.", body: b, foot: nextBtn("Finish", st === 2) };
      }
    ],
    on: function (k, v, el) {
      if (k === "to") {
        var on = S.d.to = S.d.to || [], i = +v, at = on.indexOf(i);
        if (at > -1) on.splice(at, 1); else on.push(i);
        hap(on.length === 4 ? "success" : "selection"); render(true); return true;
      }
      if (k === "mic") {
        S.d.dict = 1; hap("medium"); render(true); track("ob2_demo_beat", { demo: "surgeon", step: "3" });
        var words = HEARD.split(" "), n = 0, box = function () { return S && S.el.querySelector("#dHeard"); };
        var tick = function () {
          if (!S || S.d.dict !== 1) return;
          n += 2; var h = box(); if (h) h.textContent = words.slice(0, n).join(" ");
          if (n < words.length) later(tick, 120); else later(function () { S.d.dict = 2; hap("success"); render(true); }, 500);
        };
        later(tick, 300);
        return true;
      }
    },
    end: { h: "Checklist, prophylaxis, note. Done before the next case.", used: [["SURGx", "Checklists and OT notes for every case"], ["Antibiogram and guidelines", "The antibiotic, with its source"], ["Dictate with MaiK", "Speak, get a structured note"]] }
  };

  /* ---------------- eye ---------------- */
  // A drawn fundus, not a photograph: disc on the right (a right eye), macula centre, lesions placed for teaching.
  var LES = {
    ma: [[118, 120], [131, 176], [96, 160], [150, 133], [108, 192], [142, 105], [84, 136]],
    h: [[100, 112, 5], [146, 188, 6], [78, 174, 4.5], [166, 150, 5]],
    ex: [[124, 140], [128, 145], [121, 147], [133, 141], [112, 168], [117, 171], [109, 172], [136, 160]]
  };
  function fundusSvg(show) {
    var g = function (pts, fn) { return pts.map(fn).join(""); };
    var vessels = [
      "M215 150 C180 120 150 80 100 60", "M215 150 C185 110 170 70 160 30", "M215 150 C180 180 150 225 100 245", "M215 150 C190 190 175 230 165 270",
      "M215 150 C200 130 230 90 240 60", "M215 150 C200 170 230 210 245 240", "M100 60 C80 70 60 90 45 115", "M100 245 C80 235 60 215 48 190"];
    return '<svg viewBox="0 0 300 300" role="img" aria-label="Drawn fundus of a right eye, for teaching">' +
      '<defs><radialGradient id="dFg" cx="45%" cy="50%" r="55%"><stop offset="0" stop-color="#d8562f"/><stop offset=".62" stop-color="#b23c1d"/><stop offset="1" stop-color="#5a1408"/></radialGradient>' +
      '<radialGradient id="dMac" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#6e1a0b" stop-opacity=".85"/><stop offset="1" stop-color="#6e1a0b" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="dDisc" cx="45%" cy="45%" r="55%"><stop offset="0" stop-color="#fff1c4"/><stop offset=".55" stop-color="#f3c67a"/><stop offset="1" stop-color="#d98d48"/></radialGradient></defs>' +
      '<rect width="300" height="300" fill="#000"/><circle cx="150" cy="150" r="142" fill="url(#dFg)"/>' +
      '<circle cx="122" cy="152" r="30" fill="url(#dMac)"/>' +
      vessels.map(function (d, i) { return '<path d="' + d + '" fill="none" stroke="' + (i % 2 ? "#7a1a0c" : "#8e2412") + '" stroke-width="' + (i < 6 ? 3.6 : 2.2) + '" stroke-linecap="round" opacity=".9"/>'; }).join("") +
      '<circle cx="215" cy="150" r="22" fill="url(#dDisc)"/><circle cx="218" cy="148" r="8" fill="#fff6dc" opacity=".8"/>' +
      g(LES.ex, function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="2.6" fill="#f7e48a"/>'; }) +
      g(LES.h, function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + p[2] + '" fill="#4a0703"/>'; }) +
      g(LES.ma, function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="1.9" fill="#3a0402"/>'; }) +
      '<g class="d-ring">' +
      (show.ma ? g(LES.ma, function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="6" fill="none" stroke="#42cdb5" stroke-width="1.5"/>'; }) : "") +
      (show.h ? g(LES.h, function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (p[2] + 5) + '" fill="none" stroke="#f2b45c" stroke-width="1.6"/>'; }) : "") +
      (show.ex ? '<ellipse cx="124" cy="156" rx="20" ry="22" fill="none" stroke="#f2f2f0" stroke-width="1.6" stroke-dasharray="4 3"/>' : "") + '</g></svg>';
  }
  var EYE_SIGNS = [["ma", "Microaneurysms"], ["h", "Dot-blot haemorrhages"], ["ex", "Hard exudates"], ["nv", "New vessels"], ["cws", "Cotton wool spots"], ["vb", "Venous beading"]];
  DEF.eye = {
    clock: ["OPD, 11:05 AM", "OPD, 11:07 AM"], chaps: ["The lesions", "The grade"],
    beats: [
      function () {
        var pk = S.d.eyePick || [], g = S.d.eyeG;
        var chips = EYE_SIGNS.map(function (x) {
          var cls = "d-chip"; if (g) cls += g.hit.indexOf(x[0]) > -1 ? " ok" : g.miss.indexOf(x[0]) > -1 ? " miss" : g.extra.indexOf(x[0]) > -1 ? " extra" : "";
          return '<button type="button" class="' + cls + '" data-d="eye" data-v="' + x[0] + '" aria-pressed="' + (pk.indexOf(x[0]) > -1 ? "true" : "false") + '"' + (g ? " disabled" : "") + '>' + x[1] + '</button>';
        }).join("");
        return { ex: "Example image, drawn for teaching", h: "Diabetic for 12 years. What is on this fundus?",
          body: '<div class="d-art' + (g ? " d-show" : "") + '">' + fundusSvg({ ma: 1, h: 1, ex: 1 }) + '<span class="d-cap">Right eye, drawn</span></div>' +
            '<p class="k-p" style="margin-bottom:10px">Tap every finding you can see.</p><div class="d-chips" role="group" aria-label="Findings">' + chips + '</div>' +
            (g ? said(g.perfect ? "Exactly right." : "Here is what is there.", ["Microaneurysms (teal rings), dot-blot haemorrhages (amber) and hard exudates near the macula (dashed).", "No new vessels, no venous beading, no cotton wool spots."]) : ""),
          foot: g ? nextBtn("Next: grade it") : '<button type="button" class="k-btn" data-d="eyecheck"' + (pk.length ? "" : " disabled") + '>Check</button>' };
      },
      function () {
        var a = S.d.dr, right = "mod";
        return { ex: "Example image, drawn for teaching", h: "So which grade?",
          body: '<p class="k-p">More than microaneurysms alone. A few haemorrhages, not in every quadrant. No new vessels.</p>' + choice("dr", [
            { id: "mild", t: "Mild non-proliferative", sub: "Microaneurysms only" }, { id: "mod", t: "Moderate non-proliferative" },
            { id: "sev", t: "Severe non-proliferative", sub: "The 4-2-1 rule" }, { id: "pdr", t: "Proliferative" }], right) +
            (a ? said(a === right ? "Right. Moderate NPDR." : "This is moderate NPDR.", ["More than microaneurysms, but none of the 4-2-1 signs of severe disease: haemorrhages in all 4 quadrants, venous beading in 2, or IRMA in 1. No new vessels, so not proliferative.", "Exudates this close to the centre mean checking for macular oedema next. Ophthalmós teaches every grade on images like this, and FundX AI gives a second read on real fundus photos."], "International Clinical Diabetic Retinopathy scale") : ""),
          foot: nextBtn("Finish", !!a) };
      }
    ],
    on: function (k, v) {
      if (k === "eye") { var p = S.d.eyePick = S.d.eyePick || [], at = p.indexOf(v); if (at > -1) p.splice(at, 1); else p.push(v); hap("selection"); render(true); return true; }
      if (k === "eyecheck") { S.d.eyeG = grade(S.d.eyePick, ["ma", "h", "ex"]); hap(S.d.eyeG.perfect ? "success" : "warning"); track("ob2_demo_answer", { demo: "eye", result: S.d.eyeG.perfect ? "right" : "partial" }); render(true); return true; }
    },
    end: { h: "Lesions named. Retinopathy graded.", used: [["Ophthalmós", "Every eye scan and image, taught"], ["FundX AI", "A second read on fundus photos"]] }
  };

  /* ---------------- anaesthesia ---------------- */
  function ventSvg(vt) {
    var v = vent(vt), base = 160, top = 8, sc = 3.6, peak = v.plateau + 4, pts = [];
    var y = function (p) { return base - p * sc; };
    for (var b = 0; b < 3; b++) {
      var x0 = 10 + b * 100;
      pts.push([x0, y(VENT.peep)], [x0 + 6, y(peak)], [x0 + 26, y(v.plateau)], [x0 + 32, y(v.plateau)], [x0 + 40, y(VENT.peep + 1)], [x0 + 100, y(VENT.peep)]);
    }
    var d = pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + Math.max(top, p[1]).toFixed(1); }).join(" ");
    return '<svg viewBox="0 0 320 170" role="img" aria-label="Airway pressure, three breaths">' +
      '<rect width="320" height="170" fill="#050505"/>' +
      [10, 20, 30, 40].map(function (p) { return '<line x1="0" x2="320" y1="' + y(p) + '" y2="' + y(p) + '" stroke="rgba(255,255,255,' + (p === 30 ? ".35" : ".08") + ')"' + (p === 30 ? ' stroke-dasharray="5 4"' : "") + '/><text x="314" y="' + (y(p) - 4) + '" fill="rgba(255,255,255,.45)" font-size="9" text-anchor="end">' + p + '</text>'; }).join("") +
      '<text x="6" y="' + (y(30) - 4) + '" fill="rgba(255,255,255,.6)" font-size="9">Plateau limit 30</text>' +
      '<path d="' + d + '" fill="none" stroke="' + (v.safe ? "#42cdb5" : "#f2b45c") + '" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<rect class="d-sweep" x="8" y="6" width="2" height="158" rx="1" fill="#f2f2f0" opacity=".55"/></svg>';
  }
  DEF.anaes = {
    clock: ["ICU, 2:10 PM", "ICU, 2:14 PM"], chaps: ["The volume", "The lung"],
    beats: [
      function () {
        var w = pbw(VENT.height, true), a = S.d.vt0, right = "420";
        return { h: "Male, 175 cm, 92 kg. ARDS. Set the tidal volume.",
          body: '<p class="k-p">Lung-protective volumes come from predicted body weight, not actual weight.</p>' +
            '<div class="d-say" style="margin:0 0 14px"><span class="d-eq">50 + 0.91 × (175 − 152.4)</span><div class="d-big"><span id="dPbw">' + (S.d.pbwShown ? w.toFixed(1) : "0") + '</span><small>kg PBW</small></div></div>' +
            choice("vt0", [{ id: "420", t: "420 mL", sub: "6 mL/kg PBW" }, { id: "560", t: "560 mL", sub: "8 mL/kg PBW" }, { id: "640", t: "640 mL", sub: "7 mL/kg actual weight" }], right) +
            (a ? said(a === right ? "Right. 6 mL/kg PBW." : "Start at 6 mL/kg of predicted body weight.", ["ARDSNet starts at 6 mL/kg PBW, about 420 mL for him, and accepts up to 8 if needed. Actual weight overstates the lungs of a heavy patient.", "Next, see what each volume does to the pressure in his lungs."], "ARDSNet low tidal volume protocol") : ""),
          foot: nextBtn("Next: watch the pressures", !!a), after: function () { if (!S.d.pbwShown) { S.d.pbwShown = 1; countUp(S.el.querySelector("#dPbw"), w, 900, 1); } } };
      },
      function () {
        var vt = S.d.vt || 700, v = vent(vt);
        var num = function (l, val, unit, ok) { return '<div class="d-num ' + (ok ? "ok" : "bad") + '"><span>' + l + '</span><b>' + val + '<small>' + unit + '</small></b></div>'; };
        return { h: v.safe ? "Inside the safe zone." : "Bring the pressures down.",
          body: '<p class="k-p">PEEP 10. This lung stretches 30 mL for every cmH2O. Drag the volume.</p>' +
            '<div class="d-art" id="dVent">' + ventSvg(vt) + '</div>' +
            '<div class="k-sl"><label for="dVt"><span>Tidal volume</span><b id="dVtL">' + vt + ' mL</b></label><input type="range" id="dVt" min="300" max="800" step="10" value="' + vt + '" style="--p:' + ((vt - 300) / 5) + '%"><div class="ends"><span>300</span><span>800</span></div></div>' +
            '<div class="d-nums" id="dNums">' + num("Plateau", v.plateau.toFixed(0), "cmH2O", v.plateau <= 30) + num("Driving", v.driving.toFixed(0), "cmH2O", v.driving <= 15) + num("Volume", v.perKg.toFixed(1), "mL/kg", v.perKg <= 8) + '</div>' +
            '<p class="k-mut" style="margin-top:8px">Targets: plateau 30 or less, driving pressure 15 or less. A teaching model, not a ventilator.</p>',
          foot: nextBtn(v.safe ? "Finish" : "Reach the safe zone", v.safe),
          after: function () {
            var inp = S.el.querySelector("#dVt"); if (!inp) return;
            var lastSafe = v.safe;
            inp.oninput = function () {
              var x = +inp.value, w2 = vent(x); S.d.vt = x; inp.style.setProperty("--p", ((x - 300) / 5) + "%");
              S.el.querySelector("#dVtL").textContent = x + " mL";
              S.el.querySelector("#dVent").innerHTML = ventSvg(x);
              S.el.querySelector("#dNums").innerHTML = num("Plateau", w2.plateau.toFixed(0), "cmH2O", w2.plateau <= 30) + num("Driving", w2.driving.toFixed(0), "cmH2O", w2.driving <= 15) + num("Volume", w2.perKg.toFixed(1), "mL/kg", w2.perKg <= 8);
              var h = S.el.querySelector(".k-h"); if (h) h.textContent = w2.safe ? "Inside the safe zone." : "Bring the pressures down.";
              var b = S.el.querySelector('[data-d="next"]'); if (b) { b.disabled = !w2.safe; b.textContent = w2.safe ? "Finish" : "Reach the safe zone"; }
              if (w2.safe !== lastSafe) { hap(w2.safe ? "success" : "warning"); lastSafe = w2.safe; } else hap("selection");
            };
          } };
      }
    ],
    end: { h: "Volume from height. Pressures in range.", used: [["Anaesthetica", "Ventilation, drugs and blocks, learned by doing"], ["ICU", "Ventilator settings and drips at the bedside"]] }
  };

  /* ---------------- obstetrics ---------------- */
  function ctgSvg(show) {
    var W = 320, xs = function (t) { return 10 + t / 10 * (W - 20); }, yf = function (b) { return 10 + (190 - b) / 110 * 100; }, yt = function (u) { return 178 - u * 52; };
    var f = "", u = "";
    for (var i = 0; i <= 200; i++) { var t = i / 20, p = ctgAt(t); f += (i ? "L" : "M") + xs(t).toFixed(1) + " " + yf(p.fhr).toFixed(1); u += (i ? "L" : "M") + xs(t).toFixed(1) + " " + yt(p.toco).toFixed(1); }
    var grid = ""; for (var m = 0; m <= 10; m++) grid += '<line x1="' + xs(m) + '" x2="' + xs(m) + '" y1="6" y2="182" stroke="rgba(13,88,80,' + (m % 1 ? ".1" : ".18") + ')"/>';
    [80, 110, 160, 190].forEach(function (b) { grid += '<line x1="10" x2="310" y1="' + yf(b) + '" y2="' + yf(b) + '" stroke="rgba(13,88,80,.18)"/><text x="13" y="' + (yf(b) - 2) + '" font-size="7" fill="#567">' + b + '</text>'; });
    return '<svg viewBox="0 0 320 186" role="img" aria-label="Drawn CTG, ten minutes">' +
      '<rect width="320" height="186" fill="#f6f1e7"/><rect x="10" y="' + yf(160) + '" width="300" height="' + (yf(110) - yf(160)) + '" fill="rgba(66,205,181,.12)"/>' + grid +
      '<line x1="10" x2="310" y1="124" y2="124" stroke="rgba(13,88,80,.3)"/>' +
      '<path class="d-draw" style="--len:1400" d="' + f + '" fill="none" stroke="#1b2a33" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path class="d-draw" style="--len:900" d="' + u + '" fill="none" stroke="#7a5a1b" stroke-width="1.4"/>' +
      '<g class="d-ring">' + (show.base ? '<line x1="10" x2="310" y1="' + yf(CTG.baseline) + '" y2="' + yf(CTG.baseline) + '" stroke="#0d5850" stroke-width="1.4" stroke-dasharray="5 3"/>' : "") +
      (show.dec ? CTG.contractions.map(function (c) { return '<line x1="' + xs(c) + '" x2="' + xs(c + CTG.lag) + '" y1="' + yt(1) + '" y2="' + yf(CTG.baseline - CTG.depth) + '" stroke="#c0392b" stroke-width="1.3" stroke-dasharray="3 2"/><circle cx="' + xs(c + CTG.lag) + '" cy="' + yf(CTG.baseline - CTG.depth + 2) + '" r="7" fill="none" stroke="#c0392b" stroke-width="1.4"/>'; }).join("") : "") +
      '</g><text x="307" y="120" font-size="7" fill="#567" text-anchor="end">10 min</text></svg>';
  }
  DEF.obg = {
    clock: ["1:05 AM", "1:06 AM", "1:08 AM"], chaps: ["Baseline", "Decelerations", "The category"],
    beats: [
      function () {
        var a = S.d.base;
        return { ex: "Example trace, drawn for teaching", h: "Term labour, 6 cm. What is the baseline?",
          body: '<div class="d-art' + (a ? " d-show" : "") + '">' + ctgSvg({ base: 1 }) + '</div>' + choice("base", [{ id: "lo", t: "Below 110 bpm" }, { id: "ok", t: "110 to 160 bpm" }, { id: "hi", t: "Above 160 bpm" }], "ok") +
            (a ? said(a === "ok" ? "Right. About 150, a normal baseline." : "About 150, inside 110 to 160.", ["But look at the line between the dips: it barely moves. Variability under 5 bpm is reduced."]) : ""),
          foot: nextBtn("Next: the dips", !!a) };
      },
      function () {
        var a = S.d.dec;
        return { ex: "Example trace, drawn for teaching", h: "Every contraction has a dip. Which kind?",
          body: '<div class="d-art' + (a ? " d-show" : "") + '">' + ctgSvg({ base: 1, dec: 1 }) + '</div>' + choice("dec", [{ id: "early", t: "Early", sub: "Mirrors the contraction" }, { id: "late", t: "Late", sub: "Lowest point after the contraction peak" }, { id: "var", t: "Variable", sub: "Sharp V or U, varying shape" }], "late") +
            (a ? said(a === "late" ? "Right. Late decelerations." : "These are late decelerations.", ["Each dip starts after the contraction begins and bottoms out after its peak (the red lines). With every contraction, they are recurrent."]) : ""),
          foot: nextBtn("Next: classify the trace", !!a) };
      },
      function () {
        var a = S.d.cls;
        return { ex: "Example trace, drawn for teaching", h: "Reduced variability and recurrent late decelerations for 40 minutes. The CTG is:",
          body: choice("cls", [{ id: "n", t: "Normal" }, { id: "s", t: "Suspicious" }, { id: "p", t: "Pathological" }], "p") +
            (a ? said(a === "p" ? "Right. Pathological." : "This trace is pathological.", ["Repetitive late decelerations for more than 30 minutes with reduced variability. Act now: correct reversible causes, assess the baby further, and expedite delivery if it does not resolve.", "Tokós teaches CTG reading on traces like this one."], "FIGO intrapartum fetal monitoring guideline, 2015") : ""),
          foot: nextBtn("Finish", !!a) };
      }
    ],
    end: { h: "Baseline, decelerations, category. Read in a minute.", used: [["Tokós", "CTG and O&G, learned on real patterns"], ["Dose calculator", "The doses you check in the labour room"]] }
  };

  /* ---------------- paediatrics ---------------- */
  function syringeSvg(ml) {
    var f = Math.max(0, Math.min(1, ml / 5)), x0 = 40, len = 220;
    var ticks = ""; for (var i = 0; i <= 10; i++) ticks += '<line x1="' + (x0 + i * len / 10) + '" x2="' + (x0 + i * len / 10) + '" y1="34" y2="' + (i % 2 ? 40 : 44) + '" stroke="#9aa" stroke-width="1"/>' + (i % 2 ? "" : '<text x="' + (x0 + i * len / 10) + '" y="26" font-size="9" fill="#9aa" text-anchor="middle">' + i / 2 + '</text>');
    return '<svg viewBox="0 0 300 90" role="img" aria-label="Oral syringe, ' + ml + ' mL">' +
      '<rect width="300" height="90" fill="#0b0b0b"/>' +
      '<rect x="' + x0 + '" y="34" width="' + len + '" height="26" rx="5" fill="rgba(255,255,255,.06)" stroke="rgba(255,255,255,.35)"/>' +
      '<rect x="' + x0 + '" y="35" width="' + (len * f) + '" height="24" rx="4" fill="#f2b45c" opacity=".85" style="transition:width .9s cubic-bezier(.23,1,.32,1)"/>' +
      '<rect x="' + (x0 + len * f) + '" y="30" width="6" height="34" rx="2" fill="#f2f2f0" style="transition:x .9s cubic-bezier(.23,1,.32,1)"/>' +
      '<rect x="' + (x0 + len * f + 6) + '" y="44" width="' + (len * (1 - f) + 24) + '" height="6" fill="#f2f2f0" opacity=".7" style="transition:x .9s cubic-bezier(.23,1,.32,1)"/>' +
      '<path d="M' + x0 + ' 42 L' + (x0 - 16) + ' 45 L' + (x0 - 16) + ' 49 L' + x0 + ' 52 Z" fill="rgba(255,255,255,.35)"/>' + ticks +
      '<text x="150" y="82" font-size="11" fill="#f2f2f0" text-anchor="middle" font-weight="700">' + ml + ' mL</text></svg>';
  }
  DEF.paeds = {
    clock: ["Ward, 7:20 PM", "Ward, 7:22 PM", "Ward, 7:24 PM"], chaps: ["The dose", "The volume", "How often"],
    beats: [
      function () {
        var mg = paraDose(14);
        return { h: "14 kg, fever 39.4. Paracetamol by weight.",
          body: '<p class="k-p">15 mg for every kg, for each dose.</p><div class="d-say" style="margin:0"><span class="d-eq">14 kg × 15 mg/kg</span><div class="d-big"><span id="dMg">' + (S.d.mgShown ? mg : 0) + '</span><small>mg a dose</small></div></div>' +
            '<p class="k-mut" style="margin-top:12px">The dose calculator does this for every drug, with the maximum beside it.</p>',
          foot: nextBtn("Next: the syrup"), after: function () { if (!S.d.mgShown) { S.d.mgShown = 1; countUp(S.el.querySelector("#dMg"), mg, 900); later(function () { hap("success"); }, 900); } } };
      },
      function () {
        var a = S.d.ml, mg = paraDose(14), right = String(syrupMl(mg, 250));
        return { h: "The shelf has 250 mg in 5 mL. How much do you draw up?",
          body: '<div class="d-art">' + syringeSvg(a ? syrupMl(mg, 250) : 0) + '</div>' + choice("ml", [
            { id: right, t: right + " mL" }, { id: String(syrupMl(mg, 120)), t: syrupMl(mg, 120) + " mL" }, { id: String(syrupMl(mg, 500)), t: syrupMl(mg, 500) + " mL" }], right) +
            (a ? said(a === right ? "Right. 4.2 mL." : "4.2 mL of the 250 mg in 5 mL syrup.", ["210 mg ÷ 250 mg × 5 mL = 4.2 mL. 8.75 mL is the volume for the 120 mg in 5 mL syrup: the same dose, another bottle. Mixing up strengths is one of the commonest dosing errors in children."]) : ""),
          foot: nextBtn("Next: how often", !!a) };
      },
      function () {
        var a = S.d.freq;
        return { h: "How often can it be given?",
          body: choice("freq", [{ id: "q4", t: "Every 4 hours, whenever there is fever" }, { id: "q6", t: "Every 6 hours, at most 4 doses in 24 hours" }, { id: "q12", t: "Every 12 hours" }], "q6") +
            (a ? said(a === "q6" ? "Right." : "Every 6 hours, at most 4 doses a day.", ["4 doses of 210 mg is 840 mg, which is the daily limit of 60 mg/kg for 14 kg. A fifth dose crosses it."], "Standard paediatric dosing, as in the BNF for Children") : ""),
          foot: nextBtn("Finish", !!a) };
      }
    ],
    end: { h: "Dose, volume and limit. Checked before the syringe.", used: [["Dose calculator", "Weight-based doses with their limits"], ["Neonatal", "Newborn and NICU care"]] }
  };

  /* ---------------- student ---------------- */
  var JVP = ["Patient reclined at 45 degrees", "Head turned slightly to the left", "Look between the heads of sternocleidomastoid", "Measure the height above the sternal angle"];
  var JVP_SHOW = [2, 0, 3, 1];   // the order the cards appear in
  DEF.student = {
    clock: ["PrepNucleus", "CliniX"], chaps: ["One question", "One skill"],
    beats: [
      function () {
        var a = S.d.mcq;
        return { ex: "NEET-PG style practice question", h: "CSF in acute bacterial meningitis typically shows:",
          body: choice("mcq", [
            { id: "a", t: "Neutrophils, low glucose, high protein" }, { id: "b", t: "Lymphocytes, normal glucose, mildly raised protein" },
            { id: "c", t: "Lymphocytes, low glucose, very high protein, a cobweb clot" }, { id: "d", t: "Normal cells, normal glucose, normal protein" }], "a") +
            (a ? said(a === "a" ? "Right." : "The answer is A.", ["Bacteria consume glucose and draw in neutrophils. B is the usual viral picture, C is tuberculous meningitis.", "PrepNucleus brings back the questions you miss until you stop missing them."]) : ""),
          foot: nextBtn("Next: a clinical skill", !!a) };
      },
      function () {
        var taps = S.d.jvp || [], done = taps.length === 4;
        return { h: "Examine the JVP. Tap the steps in order.",
          body: '<p class="k-p">' + (done ? "That is the order examiners look for." : "CliniX teaches each exam skill step by step, the way it is marked.") + '</p>' +
            '<div class="d-list" role="group" aria-label="Steps">' + JVP_SHOW.map(function (i) {
              var at = taps.indexOf(i);
              return '<button type="button" class="d-row" data-d="jvp" data-v="' + i + '" aria-pressed="' + (at > -1 ? "true" : "false") + '"' + (at > -1 ? " disabled" : "") + '>' +
                (at > -1 ? '<span class="n">' + (at + 1) + '</span>' : '<span class="ck" aria-hidden="true"></span>') + esc(JVP[i]) + '</button>';
            }).join("") + '</div>' +
            (done ? said("All four, in order.", ["Normal is up to 3 cm above the sternal angle, about 8 cm above the right atrium."]) : ""),
          foot: nextBtn("Finish", done) };
      }
    ],
    on: function (k, v, el) {
      if (k !== "jvp") return;
      var taps = S.d.jvp = S.d.jvp || [], i = +v;
      if (i !== taps.length) { hap("warning"); el.classList.remove("bad"); void el.offsetWidth; el.classList.add("bad"); return true; }
      taps.push(i); hap(taps.length === 4 ? "success" : "selection");
      if (taps.length === 4) track("ob2_demo_answer", { demo: "student", result: "right" });
      render(true); return true;
    },
    end: { h: "One question, one skill. That is how the marks add up.", used: [["PrepNucleus", "NEET-PG and exam questions that adapt"], ["CliniX", "Clinical exam skills, step by step"]] }
  };

  /* ---------------- clinic ---------------- */
  var MEDS = [["aml", "Amlodipine 5 mg", "Once daily, morning"], ["met", "Metformin 500 mg", "Twice daily, after meals"]];
  DEF.clinic = {
    clock: ["OPD, 9:00 AM", "OPD, 9:06 AM", "OPD, 9:08 AM"], chaps: ["The queue", "The prescription", "The follow-up"],
    beats: [
      function () {
        var c = S.d.called || 0, toks = [12, 13, 14, 15, 16];
        return { ex: "Example patients, not real people", h: c ? "Token 13 is with you." : "38 waiting. Token 12 just left.",
          body: '<div class="d-q" aria-live="polite">' + toks.map(function (t, i) {
            var cls = "d-tk" + (i === 0 && c ? " gone" : "") + (i === c ? " now" : "");
            return '<div class="' + cls + '"><b>' + t + '</b><span>' + (i === c ? (c ? "Now seeing" : "Next") : i < c ? "Seen" : "Waiting, " + (i * 4) + " min") + '</span></div>';
          }).join("") + '</div><p class="k-mut">The queue shows on the waiting room screen and on each patient\'s phone.</p>',
          foot: c ? nextBtn("Next: write the prescription") : '<button type="button" class="k-btn acc" data-d="call">Call next</button>' };
      },
      function () {
        var rx = S.d.rx || [];
        return { ex: "Example patient, not a real person", h: "54, hypertension and type 2 diabetes. Add the medicines.",
          body: '<div class="d-chips" role="group" aria-label="Suggested medicines" style="margin-bottom:12px">' + MEDS.map(function (m) { return '<button type="button" class="d-chip" data-d="rx" data-v="' + m[0] + '" aria-pressed="' + (rx.indexOf(m[0]) > -1 ? "true" : "false") + '">+ ' + m[1] + '</button>'; }).join("") + '</div>' +
            '<div class="d-rx"><div class="h">Rx<span>Example clinic</span></div>' + (rx.length ? MEDS.filter(function (m) { return rx.indexOf(m[0]) > -1; }).map(function (m) { return '<div class="li"><b>' + m[1] + '</b><span>' + m[2] + '</span></div>'; }).join("") : '<div class="em">Tap a medicine to add it.</div>') + '</div>',
          foot: nextBtn("Next: the follow-up", rx.length === 2) };
      },
      function () {
        var d = S.d.fu, sent = S.d.sent;
        return { ex: "Example patient. Nothing is sent.", h: "Bring them back on time.",
          body: '<p class="k-p">FollowCare reminds the patient before the review, so the plan does not stop at the door.</p><div class="d-chips" role="group" aria-label="Review in">' +
            [7, 14, 30].map(function (n) { return '<button type="button" class="d-chip" data-d="fu" data-v="' + n + '" aria-pressed="' + (d === n ? "true" : "false") + '">' + n + ' days</button>'; }).join("") + '</div>' +
            (d ? '<div style="display:flex;flex-direction:column"><div class="d-sms"><small>Reminder preview</small>Your review visit at the clinic is due on ' + followDate(d) + '. Please bring your BP and sugar readings.</div></div>' : "") +
            (sent ? '<div class="d-toast" role="status">' + '<span style="width:22px;height:22px;border-radius:50%;background:var(--k-acc);display:inline-flex;align-items:center;justify-content:center">' + TICK + '</span>Reminder set (example, nothing sent)</div>' : ""),
          foot: sent ? nextBtn("Finish") : '<button type="button" class="k-btn acc" data-d="send"' + (d ? "" : " disabled") + '>Set reminder</button>' };
      }
    ],
    on: function (k, v) {
      if (k === "call") { S.d.called = 1; hap("medium"); render(true); return true; }
      if (k === "rx") { var r = S.d.rx = S.d.rx || [], at = r.indexOf(v); if (at > -1) r.splice(at, 1); else r.push(v); hap(r.length === 2 ? "success" : "selection"); render(true); return true; }
      if (k === "fu") { S.d.fu = +v; hap("selection"); render(true); return true; }
      if (k === "send") { S.d.sent = 1; hap("success"); render(true); return true; }
    },
    end: { h: "Queue, prescription, follow-up. One phone.", used: [["OPD Queue", "Tokens and the waiting room screen"], ["Prescription pad", "Your prescriptions, clean and printable"], ["FollowCare", "Reminders that bring patients back"]] }
  };

  /* ================================= engine ================================= */
  function frame(o) {
    var def = DEF[S.id], n = def.beats.length, idx = S.i, end = idx >= n;
    var bars = ""; for (var i = 0; i < n; i++) bars += '<i class="' + (i <= idx ? "on" : "") + '"><b></b></i>';
    var clock = end ? def.clock[n - 1] : def.clock[idx];
    S.el.innerHTML =
      '<div class="k-top"><div class="k-bars" aria-hidden="true">' + bars + '</div><div class="k-row">' +
      '<span class="k-clock"><i aria-hidden="true"></i>' + esc(clock) + '</span>' +
      '<span>' + (idx > 0 && !end ? '<button type="button" class="k-tbtn" data-d="back" aria-label="Back">Back</button> ' : "") +
      (!end ? '<button type="button" class="k-tbtn" data-d="skip">Skip</button>' : "") + '</span></div></div>' +
      '<div class="k-body' + (S.reduced || o.still ? "" : " k-in") + '" id="dBody">' + o.body + '</div>' +
      '<div class="k-foot">' + o.foot + '</div>';
    var kids = S.el.querySelector("#dBody").children;
    for (var k = 0; k < kids.length; k++) kids[k].style.setProperty("--d", k);
    if (!o.still) { var h = S.el.querySelector(".k-h"); if (h) { h.setAttribute("tabindex", "-1"); try { h.focus({ preventScroll: true }); } catch (e) {} } }
  }
  /* render(still): still = a re-render inside the same beat (a tap), so nothing re-enters or steals focus. */
  function render(still) {
    S.gen++;
    var def = DEF[S.id], n = def.beats.length;
    if (S.i >= n) {
      frame({ body: '<div class="k-end"><div class="k-chap">Done</div><h1 class="k-h">' + esc(def.end.h) + '</h1>' +
        '<p class="k-p">What you just used:</p><div class="d-used">' + def.end.used.map(function (u) { return '<div><i aria-hidden="true"></i><div><b>' + esc(u[0]) + '</b><span>' + esc(u[1]) + '</span></div></div>'; }).join("") + '</div></div>',
        foot: '<button type="button" class="k-btn acc" data-d="done">See your toolkit</button>' });
      return;
    }
    var b = def.beats[S.i]();
    var body = (b.ex !== false ? EX(b.ex) : "") + '<div class="k-chap">' + (S.i + 1) + " of " + n + " · " + esc(def.chaps[S.i]) + '</div><h1 class="k-h">' + esc(b.h) + '</h1>' + b.body;
    frame({ body: body, foot: b.foot, still: still });
    if (b.after) b.after();
  }
  function go(i) {
    var body = S.el.querySelector("#dBody"), run = function () { if (!S) return; S.i = i; render(); if (i < DEF[S.id].beats.length) track("ob2_demo_beat", { demo: S.id, step: String(i + 1) }); };
    if (S.reduced || !body) return run();
    body.classList.add("k-out"); G.setTimeout(run, 160);
  }
  function onClick(e) {
    var t = e.target.closest && e.target.closest("[data-d]");
    if (!t || !S || t.disabled) return;
    var k = t.getAttribute("data-d"), v = t.getAttribute("data-v");
    if (k === "skip") { track("ob2_demo_skip", { demo: S.id, step: String(S.i + 1) }); return end(true); }
    if (k === "done") { track("ob2_demo_done", { demo: S.id }); return end(false); }
    if (k === "back") { hap("light"); return go(Math.max(0, S.i - 1)); }
    if (k === "next") { hap("medium"); return go(S.i + 1); }
    if (k === "pick") {
      var key = t.getAttribute("data-key"); if (S.d[key]) return;
      S.d[key] = v;
      render(true);
      var ok = !!S.el.querySelector('.d-opt.right[data-v="' + v + '"]');
      hap(ok ? "success" : "warning"); track("ob2_demo_answer", { demo: S.id, result: ok ? "right" : "partial" });
      var say = S.el.querySelector(".d-say[role=status]"); if (say && say.scrollIntoView && !S.reduced) try { say.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (x) {}
      return;
    }
    var def = DEF[S.id]; if (def.on) def.on(k, v, t);
  }
  function onKey(e) { if (e.key === "Escape" && S) { e.preventDefault(); end(true); } }
  function css() {
    try { if (G.SMD_CASE && G.SMD_CASE.css) G.SMD_CASE.css(); } catch (e) {}
    if (!D.getElementById("smdDemoCss")) { var st = D.createElement("style"); st.id = "smdDemoCss"; st.textContent = CSS; D.head.appendChild(st); }
  }
  function end(skipped) {
    if (!S) return;
    var s = S; S = null;
    s.tt.forEach(function (x) { G.clearTimeout(x); });
    D.removeEventListener("keydown", onKey, true);
    var fin = function () { if (s.el.parentNode) s.el.parentNode.removeChild(s.el); };
    if (s.reduced) fin(); else { s.el.style.transition = "opacity .3s ease"; s.el.style.opacity = "0"; G.setTimeout(fin, 300); }
    if (!skipped) hap("success");
    s.resolve({ done: !skipped, skipped: !!skipped, demo: s.id, at: s.i });
  }
  /* play(id, { role, track }) -> Promise<{ done, skipped, demo }> */
  function play(id, o) {
    o = o || {};
    if (!DEF[id]) return Promise.resolve({ done: false, skipped: true, unknown: true });
    if (S) return Promise.resolve({ done: false, skipped: true, busy: true });
    return new Promise(function (resolve) {
      css();
      var el = D.createElement("div"); el.id = "smdDemo"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Example case"); el.setAttribute("data-demo", id);
      D.body.appendChild(el);
      S = { id: id, el: el, role: o.role || null, track: o.track || null, resolve: resolve, reduced: reduced(), i: 0, d: {}, gen: 0, tt: [] };
      el.addEventListener("click", onClick);
      D.addEventListener("keydown", onKey, true);
      track("ob2_demo_view", { demo: id });
      render();
    });
  }

  G.SMD_DEMOS = { play: play, abort: function () { if (S) end(true); }, playing: function () { return !!S; }, ids: IDS.slice(), _pure: PURE, _s: function () { return S; } };
})(typeof window !== "undefined" ? window : this);
