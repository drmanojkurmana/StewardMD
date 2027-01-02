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
   with its source named where it is a rule (WHO checklist, ICMR 2019, ICDR, ARDSNet, FIGO 2015, IAP, WHO PPH 2017).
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

  var IDS = ["intern", "surgeon", "eye", "anaes", "obg", "paeds", "student", "clinic"];
  /* Intern (owner, 2026-12-04: "intern ... here to assist not decide antibiotics"): spot the sick patient, do the
     first steps an intern is expected to do, and hand over to the senior in SBAR. The antibiotic is not theirs. */
  var INT_TASKS = [["cx", "Blood cultures, two sets, before any antibiotic", 1], ["line", "IV line; send lactate, CBC, creatinine", 1],
    ["abx", "Pick an antibiotic and start it yourself", 0], ["fl", "IV fluids as your unit's sepsis protocol says", 1],
    ["wait", "Note it and wait for the morning round", 0]];
  var INT_RIGHT = INT_TASKS.filter(function (t) { return t[2]; }).map(function (t) { return t[0]; });
  var SBAR = [["S", "Bed 14, 68-year-old woman: BP 92/58, RR 24, qSOFA 2."], ["B", "Day 2, admitted for uncontrolled diabetes. Urine had pus cells."],
    ["A", "I think this is urosepsis, and she is getting worse."], ["R", "Please see her now. Cultures sent, line in, fluids running."]];
  var SBAR_SHOW = [2, 0, 3, 1];
  var PURE = { IDS: IDS, INT_TASKS: INT_TASKS, INT_RIGHT: INT_RIGHT, SBAR: SBAR, pbw: pbw, VENT: VENT, vent: vent, paraDose: paraDose, syrupMl: syrupMl, dayMax: dayMax, vancLoad: vancLoad, vancHours: vancHours, CTG: CTG, ctgAt: ctgAt,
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
    "--k-acc:#f2f2f0;--k-acc-ink:#0d1b26;--k-warn:#f2b45c;--k-lo:#ef7d77;--k-ease:cubic-bezier(.23,1,.32,1);" +
    // Light phone: the same look, light background (owner, 2026-12-04).
    "body:not(.dark):not(.v3-dark) #smdDemo{--k-bg:#f6f5f2;--k-s1:#ffffff;--k-s2:#efeee9;--k-line:rgba(0,0,0,.09);--k-ink:#141414;--k-mut:rgba(20,20,20,.66);--k-dim:rgba(20,20,20,.48);--k-acc:#141414;--k-acc-ink:#ffffff;--k-warn:#a8650a;--k-lo:#c2413b;color-scheme:light}" +
    "html:not(.smd-ob-teal) body:not(.dark):not(.v3-dark) #smdDemo .d-row .ck{border-color:rgba(0,0,0,.25)}html:not(.smd-ob-teal) body:not(.dark):not(.v3-dark) #smdDemo .d-row[aria-pressed=true]{background:var(--k-acc)}html:not(.smd-ob-teal) body:not(.dark):not(.v3-dark) #smdDemo .d-tk.now{background:var(--k-acc)}html:not(.smd-ob-teal) body:not(.dark):not(.v3-dark) #smdDemo .d-meter .bg{stroke:rgba(0,0,0,.1)}html:not(.smd-ob-teal) body:not(.dark):not(.v3-dark) #smdDemo .d-sms{background:#efeee9;color:#141414}html:not(.smd-ob-teal) body:not(.dark):not(.v3-dark) #smdDemo .d-sms small{color:rgba(20,20,20,.6)}html:not(.smd-ob-teal) body:not(.dark):not(.v3-dark) #smdDemo .d-doc,html:not(.smd-ob-teal) body:not(.dark):not(.v3-dark) #smdDemo .d-rx{border:1px solid rgba(0,0,0,.08)}" +
    "position:fixed;inset:0;z-index:2147482050;background:var(--k-bg);color:var(--k-ink);display:flex;flex-direction:column;font:400 1rem/1.45 " + F + ";-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}" +
    "#smdDemo *{box-sizing:border-box}#smdDemo button{font-family:inherit;color:var(--k-ink)}#smdDemo :not(input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]):focus-visible{outline:2px solid var(--k-acc);outline-offset:2px}" +
    "#smdDemo .k-btn{color:var(--k-bg)}#smdDemo .k-btn.acc{background:var(--k-acc);color:var(--k-acc-ink)}#smdDemo .k-link{color:var(--k-mut)}" +
    // Choices: one tap answers; the right one turns teal, a wrong pick amber, the rest step back.
    ".d-opts{display:flex;flex-direction:column;gap:10px}" +
    ".d-opt{position:relative;min-height:60px;padding:12px 16px 12px 50px;border-radius:18px;border:1.5px solid var(--k-line);background:var(--k-s1);text-align:left;cursor:pointer;font-weight:600;font-size:1rem;line-height:1.3;transition:transform .14s ease,border-color .2s ease,background-color .2s ease,opacity .25s ease}" +
    ".d-opt:active{transform:scale(.98)}.d-opt[disabled]{cursor:default}.d-opt[disabled]:active{transform:none}" +
    ".d-opt .m{position:absolute;left:14px;top:50%;margin-top:-12px;width:24px;height:24px;border-radius:50%;border:1.5px solid rgba(255,255,255,.22);display:flex;align-items:center;justify-content:center;font:700 .75rem/1 " + F + ";color:var(--k-mut)}" +
    ".d-opt small{display:block;font-weight:500;color:var(--k-mut);font-size:.8125rem;margin-top:3px}" +
    ".d-opt.right{border-color:var(--k-acc);background:var(--k-acc);color:var(--k-acc-ink)}.d-opt.right small{color:rgba(13,27,38,.7)}.d-opt.right .m{background:var(--k-acc-ink);border-color:var(--k-acc-ink);color:var(--k-acc)}" +
    ".d-opt.wrong{border-color:var(--k-warn);background:#241b0c}.d-opt.wrong .m{border-color:var(--k-warn);color:var(--k-warn)}.d-opt.dim{opacity:.45}" +
    ".d-chips{display:flex;flex-wrap:wrap;gap:8px}" +
    ".d-chip{min-height:44px;padding:0 14px;border-radius:999px;border:1.5px solid var(--k-line);background:var(--k-s1);font-weight:600;font-size:.9375rem;cursor:pointer;transition:transform .14s ease,border-color .2s ease,background-color .2s ease}" +
    ".d-chip:active{transform:scale(.96)}.d-chip[aria-pressed=true]{border-color:var(--k-ink);background:var(--k-s2)}" +
    ".d-chip.ok{border-color:var(--k-acc);background:var(--k-acc);color:var(--k-acc-ink)}.d-chip.miss{border-color:var(--k-warn);border-style:dashed}.d-chip.extra{opacity:.45;text-decoration:line-through}" +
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
    ".d-row[aria-pressed=true]{border-color:var(--k-acc);background:var(--k-acc);color:var(--k-acc-ink)}.d-row[aria-pressed=true] small,.d-row[aria-pressed=true] span:not(.ck){color:rgba(13,27,38,.7)}.d-row[aria-pressed=true] .ck{background:var(--k-acc-ink);border-color:var(--k-acc-ink);color:var(--k-acc)}.d-row[aria-pressed=true] .ck svg{opacity:1;transform:none}" +
    ".d-row.wrong,.d-row.wrong[aria-pressed=true]{border-color:var(--k-lo);background:rgba(255,107,107,.08)}.d-row.wrong .ck{background:var(--k-lo) !important;border-color:var(--k-lo) !important}" +
    ".d-row.miss{border-style:dashed;border-color:var(--k-ink)}.d-row:disabled{cursor:default;opacity:1}" +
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
    ".d-micb{width:88px;height:88px;border-radius:50%;border:0;background:var(--k-acc);color:var(--k-acc-ink);display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 0 0 0 rgba(242,242,240,.45);transition:transform .14s ease}" +
    ".d-micb:active{transform:scale(.95)}.d-micb.on{animation:d-ring 1.4s ease-out infinite}@keyframes d-ring{to{box-shadow:0 0 0 22px rgba(242,242,240,0)}}" +
    ".d-micb svg{width:34px;height:34px}" +
    ".d-bars{display:flex;align-items:center;gap:4px;height:36px}.d-bars i{width:4px;border-radius:2px;background:var(--k-acc);height:6px;transform-origin:center}" +
    ".d-bars.on i{animation:d-eq .9s ease-in-out infinite}" + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (i) { return ".d-bars.on i:nth-child(" + (i + 1) + "){animation-delay:" + (i * 70 % 500) + "ms}"; }).join("") +
    "@keyframes d-eq{50%{transform:scaleY(5)}}" +
    ".d-heard{font:500 1rem/1.5 " + F + ";color:var(--k-mut);min-height:72px;text-wrap:pretty}" +
    ".d-doc{background:#f2f2f0;color:#111;border-radius:16px;padding:14px 16px;margin-top:12px;font:500 .875rem/1.5 " + F + ";-webkit-user-select:none;user-select:none}" +
    ".d-doc h4{margin:10px 0 2px;font:700 .6875rem/1.2 " + F + ";color:#0d5850;letter-spacing:.02em}.d-doc h4:first-child{margin-top:0}.d-doc p{margin:0}" +
    ".d-doc .rv{opacity:0;transform:translateY(6px);animation:d-rv .45s var(--k-ease) forwards;animation-delay:calc(var(--i,0) * 220ms)}@keyframes d-rv{to{opacity:1;transform:none}}" +
    ".d-sig{display:flex;justify-content:space-between;margin-top:12px;padding-top:10px;border-top:1px dashed rgba(0,0,0,.2);font-size:.75rem;color:#555}" +
    // Clinic: the queue and the reminder.
    ".d-q{display:flex;flex-direction:column;gap:8px;margin-bottom:14px}" +
    ".d-vid{border-radius:20px;overflow:hidden;background:#000;aspect-ratio:9/16;max-height:52vh;margin:0 auto}.d-vid video{display:block;width:100%;height:100%;object-fit:cover}" +
    ".d-tk{display:flex;align-items:center;gap:12px;min-height:58px;padding:10px 14px;border-radius:16px;background:var(--k-s1);border:1px solid var(--k-line);transition:transform .45s var(--k-ease),opacity .35s ease}" +
    ".d-tk b{font:700 1.25rem/1 " + F + ";font-variant-numeric:tabular-nums;width:44px}.d-tk span{color:var(--k-mut);font-size:.875rem}" +
    // Selected and right answers: white with dark ink (owner 2026-12-05, no light green). ID-scoped so they beat "#smdDemo button".
    "#smdDemo .d-opt.right,#smdDemo .d-chip.ok,#smdDemo .d-row[aria-pressed=true],#smdDemo .d-tk.now,#smdDemo .k-sign[aria-pressed=true]{color:var(--k-acc-ink)}#smdDemo .k-sign[aria-pressed=true] .l{color:rgba(13,27,38,.7)}" +
    ".d-tk.now{border-color:var(--k-acc);background:var(--k-acc);color:var(--k-acc-ink)}.d-tk.now span{color:rgba(13,27,38,.7);font-weight:600}.d-tk.gone{transform:translateX(-110%);opacity:0}" +
    ".d-rx{background:#f2f2f0;color:#111;border-radius:16px;padding:14px 16px;min-height:120px;font-size:.9375rem}" +
    ".d-rx .h{display:flex;justify-content:space-between;font:700 1.25rem/1 Georgia,serif;color:#0d5850;margin-bottom:8px}.d-rx .h span{font:500 .75rem/1.6 " + F + ";color:#555}" +
    ".d-rx .li{padding:8px 0;border-top:1px solid rgba(0,0,0,.08);animation:d-rv .4s var(--k-ease) both}.d-rx .li b{display:block}.d-rx .li span{font-size:.8125rem;color:#555}" +
    ".d-rx .em{color:#777;font-size:.875rem;padding-top:6px}" +
    ".d-sms{margin-top:14px;align-self:flex-start;max-width:86%;background:#1f3a35;color:#e6f4f1;border-radius:18px 18px 18px 6px;padding:12px 14px;font-size:.9375rem;text-wrap:pretty;animation:d-rv .45s var(--k-ease) both}" +
    ".d-sms small{display:block;font-size:.6875rem;color:rgba(230,244,241,.6);margin-bottom:4px}" +
    ".d-toast{margin-top:12px;font-weight:600;color:var(--k-ink);display:flex;align-items:center;gap:8px;animation:d-rv .4s var(--k-ease) both}" +
    // Tool demos: a plain dark result block (bold white, figures in dark red), pairs, the code log.
    ".d-res{margin-top:12px;padding:14px 16px;border-radius:14px;background:#141414;color:#fff}.d-res .k-say{color:#fff;font-weight:700;font-size:1.0625rem}.d-res .s{margin:8px 0 0;color:rgba(255,255,255,.72);font-size:.875rem;text-wrap:pretty}" +
    "#smdDemo .d-red{color:#d12f2f;font-weight:800}" +
    ".d-gen{display:block;margin-top:3px;font-size:.8125rem;font-weight:700;color:var(--k-mut);letter-spacing:.01em}" +
    ".d-pairs{display:flex;flex-direction:column;gap:8px}.d-pair{padding:12px 14px;border-radius:16px;background:var(--k-s1);border:1px solid var(--k-line)}" +
    ".d-pair b{display:block}.d-pair .lv{display:block;font-size:.8125rem;color:var(--k-mut);margin-top:2px}.d-pair p{margin:8px 0 0;color:rgba(255,255,255,.78);font-size:.875rem;text-wrap:pretty}" +
    ".d-pair.bad{background:#141414;border-color:#141414}.d-pair.bad .lv{color:#d12f2f;font-weight:800}" +
    ".d-log{display:flex;flex-direction:column;gap:6px;margin-top:14px}.d-log div{display:flex;gap:12px;padding:10px 12px;border-radius:12px;background:var(--k-s1)}.d-log b{font-variant-numeric:tabular-nums;min-width:48px}.d-log span{color:var(--k-mut)}" +
    // The end: what they just used.
    ".d-used{display:flex;flex-direction:column;gap:8px;margin-top:18px}" +
    ".d-used div{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;background:var(--k-s1);border:1px solid var(--k-line)}" +
    ".d-used i{flex:none;width:8px;height:8px;border-radius:50%;background:var(--k-acc)}.d-used span{color:var(--k-mut);font-size:.875rem;display:block}" +
    "@media (prefers-reduced-motion:reduce){#smdDemo *{animation:none !important;transition:none !important}.d-draw{stroke-dashoffset:0}.d-doc .rv,.d-rx .li,.d-sms{opacity:1;transform:none}}";

  var TICK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.2 2.2 4.8-4.9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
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

  /* ---------------- intern ---------------- */
  DEF.intern = {
    clock: ["Ward 4, 3:12 AM", "Ward 4, 3:14 AM", "Ward 4, 3:20 AM"], chaps: ["Spot it", "First steps", "Call your senior"],
    beats: [
      function () {
        var a = S.d.qs, v = [["Temp", "39.2", "°C"], ["Pulse", "112", "/min"], ["BP", "92/58", ""], ["RR", "24", "/min"], ["SpO2", "95", "%"], ["GCS", "15", ""]];
        return { h: "The nurse calls you to bed 14. What is her qSOFA?",
          body: '<div class="d-nums">' + v.map(function (x) { var hot = a && (x[0] === "BP" || x[0] === "RR"); return '<div class="d-num' + (hot ? " bad" : "") + '"><span>' + x[0] + '</span><b>' + x[1] + (x[2] ? "<small>" + x[2] + "</small>" : "") + '</b></div>'; }).join("") + '</div>' +
            choice("qs", [{ id: "0", t: "0" }, { id: "1", t: "1" }, { id: "2", t: "2" }, { id: "3", t: "3" }], "2") +
            (a ? said(a === "2" ? "Right. qSOFA 2." : "qSOFA is 2.", ["Breathing 22 or faster, and systolic 100 or less. She is alert, so not 3. Two points: she could have sepsis and needs a doctor at the bedside now.", "The calculators in the app score qSOFA and NEWS2 for you."], "Sepsis-3, 2016") : ""),
          foot: nextBtn("Next: what you do first", !!a) };
      },
      function () {
        var on = S.d.it || [], chk = S.d.itc, g = chk ? grade(on, INT_RIGHT) : null;
        return { h: "Your senior is on the way. What do you do now?",
          body: '<p class="k-p">Tap everything an intern should do before the senior arrives.</p><div class="d-list" role="group" aria-label="First steps">' + INT_TASKS.map(function (t) {
            var p = on.indexOf(t[0]) > -1, cls = "d-row" + (chk && !t[2] && p ? " wrong" : chk && t[2] && !p ? " miss" : "");
            return '<button type="button" class="' + cls + '" data-d="it" data-v="' + t[0] + '" aria-pressed="' + p + '"' + (chk ? " disabled" : "") + '><span class="ck" aria-hidden="true">' + TICK + '</span>' + esc(t[1]) + '</button>';
          }).join("") + '</div>' +
            (chk ? said(g.perfect ? "Exactly what a good intern does." : "Close. Here is the bundle.", ["Cultures before the first dose, a line with lactate and bloods, fluids as the protocol says. Those are yours.", "Which antibiotic, and the dose, is your senior's decision. Waiting till morning is the one thing that harms her."], "Surviving Sepsis Campaign, hour-1 bundle") : ""),
          foot: chk ? nextBtn("Next: call your senior") : '<button type="button" class="k-btn acc" data-d="itc"' + (on.length ? "" : " disabled") + '>Check</button>' };
      },
      function () {
        var taps = S.d.sb || [], done = taps.length === 4;
        return { h: "Call your senior. Tap the handover in SBAR order.",
          body: '<div class="d-list" role="group" aria-label="Handover">' + SBAR_SHOW.map(function (i) {
            var at = taps.indexOf(i);
            return '<button type="button" class="d-row" data-d="sb" data-v="' + i + '" aria-pressed="' + (at > -1) + '"' + (at > -1 ? " disabled" : "") + '>' +
              (at > -1 ? '<span class="n">' + SBAR[i][0] + '</span>' : '<span class="ck" aria-hidden="true"></span>') + esc(SBAR[i][1]) + '</button>';
          }).join("") + '</div>' +
            (done ? said("Situation, background, assessment, request.", ["Thirty seconds, and your senior knows what you saw, what you did and what you need. They choose the antibiotic, with your hospital's antibiogram on the same app."]) : ""),
          foot: nextBtn("Finish", done) };
      }
    ],
    on: function (k, v, el) {
      if (k === "it") { var on = S.d.it = S.d.it || [], at = on.indexOf(v); if (at > -1) on.splice(at, 1); else on.push(v); hap("selection"); render(true); return true; }
      if (k === "itc") { S.d.itc = 1; var g = grade(S.d.it || [], INT_RIGHT); hap(g.perfect ? "success" : "warning"); track("ob2_demo_answer", { demo: "intern", result: g.perfect ? "right" : "partial" }); render(true); return true; }
      if (k === "sb") {
        var taps = S.d.sb = S.d.sb || [], i = +v;
        if (i !== taps.length) { hap("warning"); el.classList.remove("bad"); void el.offsetWidth; el.classList.add("bad"); return true; }
        taps.push(i); hap(taps.length === 4 ? "success" : "selection"); render(true); return true;
      }
    },
    end: { h: "Spot it, start the bundle, call it in clearly.", used: [["Calculators", "qSOFA, NEWS2 and the scores you are asked for"], ["Ward tools", "Doses and drug checks for night duty"], ["PrepNucleus", "NEET-PG practice between calls"]] }
  };

  /* ---------------- surgeon ---------------- */
  var TIMEOUT = [
    "Patient, site and procedure confirmed",
    "Antibiotic prophylaxis given in the last 60 minutes",
    "Anticipated critical events reviewed",
    "Essential imaging displayed"
  ];
  var HEARD = "lap appendix done under GA three ports umbilical suprapubic and left iliac fossa inflamed appendix no perforation base healthy two endoloops at the base specimen in a bag ports closed with vicryl skin with staples start orals in six hours";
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
        var a = S.d.abx, right = "one";
        return { h: "Uncomplicated appendicitis. How should prophylaxis be given?",
          body: '<p class="k-p">Adult, 70 kg, no allergy, normal kidneys.</p>' + choice("abx", [
            { id: "one", t: "One IV dose within 60 minutes before the incision", sub: "Nothing after the wound is closed" },
            { id: "post", t: "Ceftriaxone for 5 days after surgery" },
            { id: "drain", t: "Continue until the drain comes out" },
            { id: "none", t: "No antibiotic needed" }], right) +
            (a ? said(a === right ? "Right. One dose, before the knife." : "One dose, within 60 minutes before the incision.",
              [a === "post" ? "Prophylaxis after closure adds resistance and C. difficile, not protection. ICMR: no longer than 24 hours." : a === "drain" ? "A drain is not a reason to continue. ICMR: no longer than 24 hours, and a single dose works as well as many." : a === "none" ? "Appendicectomy is clean-contaminated surgery, so prophylaxis is advised." : "A single dose is as effective as multiple doses, and none is needed after the wound is closed. Re-dose only for long surgery or heavy blood loss.",
                "The drug: ICMR 2019 lists piperacillin-tazobactam or cefoperazone-sulbactam for appendicectomy; international guidance uses cefazolin plus metronidazole. Follow your hospital's antibiotic policy, which sits beside this in the app."],
              "ICMR Treatment Guidelines for Antimicrobial Use, 2019, section 10.3 and Table 10.2") : ""),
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
          ["ACCESS", "Three ports: umbilical, suprapubic and left iliac fossa."],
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
    end: { h: "Checklist, prophylaxis, note. Done before the next case.", used: [["SURGx", "Checklists and OT notes for every case"], ["Antibiogram and guidelines", "The antibiotic, with its reference"], ["Dictate with MaiK", "Speak, get a structured note"]] }
  };

  /* ---------------- eye ---------------- */
  /* A real fundus photograph (left eye, disc on the left) already shipped with Ophthalmos Learn and credited in
     ophthalmos/learn/media/credits.json: Hao S et al., PLoS One 2022;17(10):e0275983, CC BY 4.0, via Wikimedia
     Commons. Markers sit only on lesions visible in the photo (pixel coordinates of the 1009 x 857 file). */
  var PHOTO = { src: "/ophthalmos/learn/media/photos/dr-fundus-signs.webp", w: 1009, h: 857, credit: "Hao et al., PLoS One 2022, CC BY 4.0" };
  var LES = {
    red: [[752, 205, 20]],
    ex: [[618, 205, 62, 48], [836, 126, 30, 36], [640, 300, 34, 44], [750, 282, 24, 36]]
  };
  function fundusSvg(show) {
    return '<svg viewBox="0 0 ' + PHOTO.w + ' ' + PHOTO.h + '" role="img" aria-label="Fundus photograph of a left eye with diabetic retinopathy">' +
      '<image href="' + PHOTO.src + '" x="0" y="0" width="' + PHOTO.w + '" height="' + PHOTO.h + '"/>' +
      '<g class="d-ring">' +
      (show.red ? LES.red.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + p[2] + '" fill="none" stroke="#f2b45c" stroke-width="5"/>'; }).join("") : "") +
      (show.ex ? LES.ex.map(function (p) { return '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="' + p[2] + '" ry="' + p[3] + '" fill="none" stroke="#f2f2f0" stroke-width="5" stroke-dasharray="14 9"/>'; }).join("") : "") +
      '</g></svg>';
  }
  var EYE_SIGNS = [["red", "Red dots and haemorrhages"], ["ex", "Hard exudates"], ["nv", "New vessels"], ["vb", "Venous beading"], ["disc", "Swollen optic disc"]];
  DEF.eye = {
    clock: ["OPD, 11:05 AM", "OPD, 11:07 AM"], chaps: ["The lesions", "The grade"],
    beats: [
      function () {
        var pk = S.d.eyePick || [], g = S.d.eyeG;
        var chips = EYE_SIGNS.map(function (x) {
          var cls = "d-chip"; if (g) cls += g.hit.indexOf(x[0]) > -1 ? " ok" : g.miss.indexOf(x[0]) > -1 ? " miss" : g.extra.indexOf(x[0]) > -1 ? " extra" : "";
          return '<button type="button" class="' + cls + '" data-d="eye" data-v="' + x[0] + '" aria-pressed="' + (pk.indexOf(x[0]) > -1 ? "true" : "false") + '"' + (g ? " disabled" : "") + '>' + x[1] + '</button>';
        }).join("");
        return { ex: "Published teaching photo, not our patient", h: "Diabetic for 12 years. What is on this fundus?",
          body: '<div class="d-art' + (g ? " d-show" : "") + '">' + fundusSvg({ red: 1, ex: 1 }) + '<span class="d-cap">Left eye. ' + esc(PHOTO.credit) + '</span></div>' +
            '<p class="k-p" style="margin-bottom:10px">Tap every finding you can see.</p><div class="d-chips" role="group" aria-label="Findings">' + chips + '</div>' +
            (g ? said(g.perfect ? "Exactly right." : "Here is what is there.", ["Waxy yellow hard exudates above and beside the macula (teal), and small red dots with a blot haemorrhage (amber).", "No new vessels, no venous beading, and the disc is not swollen."]) : ""),
          foot: g ? nextBtn("Next: grade it") : '<button type="button" class="k-btn" data-d="eyecheck"' + (pk.length ? "" : " disabled") + '>Check</button>' };
      },
      function () {
        var a = S.d.dr, right = "mod";
        return { ex: "Published teaching photo, not our patient", h: "So which grade?",
          body: '<p class="k-p">Red dots, a blot haemorrhage and hard exudates. Not in every quadrant. No new vessels.</p>' + choice("dr", [
            { id: "mild", t: "Mild non-proliferative", sub: "Microaneurysms only" }, { id: "mod", t: "Moderate non-proliferative" },
            { id: "sev", t: "Severe non-proliferative", sub: "The 4-2-1 rule" }, { id: "pdr", t: "Proliferative" }], right) +
            (a ? said(a === right ? "Right. Moderate NPDR." : "On these findings, moderate NPDR.", ["More than microaneurysms, but none of the 4-2-1 signs of severe disease: haemorrhages in all 4 quadrants, venous beading in 2, or IRMA in 1. No new vessels, so not proliferative.", "Exudates this close to the centre mean checking for macular oedema next. Ophthalmós teaches every grade on images like this, and FundX AI gives a second read on real fundus photos."], "International Clinical Diabetic Retinopathy scale. Photo: " + PHOTO.credit) : ""),
          foot: nextBtn("Finish", !!a) };
      }
    ],
    on: function (k, v) {
      if (k === "eye") { var p = S.d.eyePick = S.d.eyePick || [], at = p.indexOf(v); if (at > -1) p.splice(at, 1); else p.push(v); hap("selection"); render(true); return true; }
      if (k === "eyecheck") { S.d.eyeG = grade(S.d.eyePick, ["red", "ex"]); hap(S.d.eyeG.perfect ? "success" : "warning"); track("ob2_demo_answer", { demo: "eye", result: S.d.eyeG.perfect ? "right" : "partial" }); render(true); return true; }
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
      '<path d="' + d + '" fill="none" stroke="' + (v.safe ? "#f2f2f0" : "#f2b45c") + '" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<rect class="d-sweep" x="8" y="6" width="2" height="158" rx="1" fill="#f2f2f0" opacity=".55"/></svg>';
  }
  DEF.anaes = {
    clock: ["OT 3, 9:40 AM", "ICU, 2:10 PM", "ICU, 2:14 PM"], chaps: ["The spinal", "The volume", "The lung"],
    beats: [
      /* Most anaesthesia in India is in the OT, and the commonest is a spinal for caesarean (owner audit, 2026-12-04). */
      function () {
        var a = S.d.spin, right = "phe";
        return { h: "Spinal for an emergency caesarean. Two minutes later, BP 82/48, pulse 96. First drug?",
          body: '<div class="d-nums"><div class="d-num"><span>Before</span><b>124/78</b></div><div class="d-num bad"><span>Now</span><b>82/48</b></div><div class="d-num"><span>Pulse</span><b>96</b></div></div>' +
            choice("spin", [{ id: "phe", t: "Phenylephrine 50 to 100 micrograms IV", sub: "Left uterine tilt, fluids running" }, { id: "eph", t: "Ephedrine 30 mg IV" }, { id: "atr", t: "Atropine 0.6 mg IV" }, { id: "wait", t: "Lay her flat and wait five minutes" }], right) +
            (a ? said(a === right ? "Right. Phenylephrine." : "Phenylephrine first.", ["With a normal or fast pulse, phenylephrine is the first choice: it restores the BP with less fetal acidosis than ephedrine. Keep the uterus tilted to the left and the fluid co-load running. Treat a systolic below 90, or a fall of more than 20 percent.", a === "atr" ? "Atropine is for a slow pulse, and this pulse is 96." : a === "wait" ? "Every minute of low BP reduces blood flow to the placenta. Treat it now." : "Anaesthetica has the doses and the drips."], "International consensus on hypotension at spinal for caesarean, Anaesthesia 2018") : ""),
          foot: nextBtn("Next: the ICU", !!a) };
      },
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
    end: { h: "The spinal, then the ventilator. Both by the numbers.", used: [["Anaesthetica", "Ventilation, drugs and blocks, learned by doing"], ["ICU", "Ventilator settings and drips at the bedside"]] }
  };

  /* ---------------- obstetrics ---------------- */
  function ctgSvg(show) {
    var W = 320, xs = function (t) { return 10 + t / 10 * (W - 20); }, yf = function (b) { return 10 + (190 - b) / 110 * 100; }, yt = function (u) { return 178 - u * 52; };
    var f = "", u = "";
    for (var i = 0; i <= 200; i++) { var t = i / 20, p = ctgAt(t); f += (i ? "L" : "M") + xs(t).toFixed(1) + " " + yf(p.fhr).toFixed(1); u += (i ? "L" : "M") + xs(t).toFixed(1) + " " + yt(p.toco).toFixed(1); }
    var grid = ""; for (var m = 0; m <= 10; m++) grid += '<line x1="' + xs(m) + '" x2="' + xs(m) + '" y1="6" y2="182" stroke="rgba(13,88,80,' + (m % 1 ? ".1" : ".18") + ')"/>';
    [80, 110, 160, 190].forEach(function (b) { grid += '<line x1="10" x2="310" y1="' + yf(b) + '" y2="' + yf(b) + '" stroke="rgba(13,88,80,.18)"/><text x="13" y="' + (yf(b) - 2) + '" font-size="7" fill="#567">' + b + '</text>'; });
    return '<svg viewBox="0 0 320 186" role="img" aria-label="Drawn CTG, ten minutes">' +
      '<rect width="320" height="186" fill="#f6f1e7"/><rect x="10" y="' + yf(160) + '" width="300" height="' + (yf(110) - yf(160)) + '" fill="rgba(20,20,20,.07)"/>' + grid +
      '<line x1="10" x2="310" y1="124" y2="124" stroke="rgba(13,88,80,.3)"/>' +
      '<path class="d-draw" style="--len:1400" d="' + f + '" fill="none" stroke="#1b2a33" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path class="d-draw" style="--len:900" d="' + u + '" fill="none" stroke="#7a5a1b" stroke-width="1.4"/>' +
      '<g class="d-ring">' + (show.base ? '<line x1="10" x2="310" y1="' + yf(CTG.baseline) + '" y2="' + yf(CTG.baseline) + '" stroke="#0d5850" stroke-width="1.4" stroke-dasharray="5 3"/>' : "") +
      (show.dec ? CTG.contractions.map(function (c) { return '<line x1="' + xs(c) + '" x2="' + xs(c + CTG.lag) + '" y1="' + yt(1) + '" y2="' + yf(CTG.baseline - CTG.depth) + '" stroke="#c0392b" stroke-width="1.3" stroke-dasharray="3 2"/><circle cx="' + xs(c + CTG.lag) + '" cy="' + yf(CTG.baseline - CTG.depth + 2) + '" r="7" fill="none" stroke="#c0392b" stroke-width="1.4"/>'; }).join("") : "") +
      '</g><text x="307" y="120" font-size="7" fill="#567" text-anchor="end">10 min</text></svg>';
  }
  DEF.obg = {
    clock: ["1:05 AM", "1:06 AM", "1:08 AM", "1:52 AM"], chaps: ["Baseline", "Decelerations", "The category", "After the birth"],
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
          foot: nextBtn("Next: after the birth", !!a) };
      },
      /* PPH is the commonest cause of maternal death in India (owner audit, 2026-12-04). */
      function () {
        var a = S.d.pph, right = "oxy";
        return { h: "Delivered by caesarean. In recovery: 900 mL blood loss, soft uterus, BP 98/60. First drugs?",
          body: '<p class="k-p">Uterine massage has started. Her BP before labour was normal.</p>' + choice("pph", [
            { id: "oxy", t: "Oxytocin 10 units, and tranexamic acid 1 g IV", sub: "Tranexamic acid within 3 hours of birth" },
            { id: "mis", t: "Misoprostol 800 micrograms alone, nothing IV" },
            { id: "wait", t: "Watch for 30 minutes, then recheck" }], right) +
            (a ? said(a === right ? "Right." : "Oxytocin first, and tranexamic acid early.", ["Oxytocin is the first uterotonic. Tranexamic acid 1 g IV given within 3 hours of birth reduces death from bleeding, and works less the later it is given. Call for help, two large IV lines, crossmatch, and keep counting the loss.", "Methylergometrine is next if she is not hypertensive; carboprost if asthma is not an issue."], "WHO recommendations on postpartum haemorrhage, 2012, and tranexamic acid, 2017") : ""),
          foot: nextBtn("Finish", !!a) };
      }
    ],
    end: { h: "Read the trace, then stop the bleed.", used: [["Tokós", "CTG and O&G, learned on real patterns"], ["Dose calculator", "The doses you check in the labour room"]] }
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
    clock: ["Ward, 7:20 PM", "Ward, 7:22 PM", "Ward, 7:24 PM"], chaps: ["The dose", "The volume", "The daily limit"],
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
        return { h: "Every 4 to 6 hours if needed. What is the most in 24 hours?",
          body: choice("freq", [{ id: "q6", t: "840 mg", sub: "4 doses" }, { id: "q4", t: "1260 mg", sub: "6 doses, one every 4 hours" }, { id: "q12", t: "420 mg", sub: "2 doses" }], "q6") +
            (a ? said(a === "q6" ? "Right. 840 mg." : "840 mg, which is 4 doses.", ["60 mg/kg a day for 14 kg is 840 mg. Every 4 hours round the clock would be 1260 mg, over the limit.", "Treat the child's discomfort, not the number on the thermometer. Tell the parents which syrup and how many mL."], "IAP and WHO paediatric dosing: 15 mg/kg a dose, at most 60 mg/kg a day") : ""),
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
  var MEDS = [["tel", "TELMISARTAN 40 mg", "Once daily, morning"], ["met", "METFORMIN 500 mg", "Twice daily, after meals"]];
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
            '<div class="d-rx"><div class="h">Rx<span>Dr Example, Reg. No. on file</span></div><div class="em" style="padding:0 0 6px">Example patient, 54 M. Dx: hypertension, type 2 diabetes. Creatinine and urine albumin noted.</div>' + (rx.length ? MEDS.filter(function (m) { return rx.indexOf(m[0]) > -1; }).map(function (m) { return '<div class="li"><b>' + m[1] + '</b><span>' + m[2] + '</span></div>'; }).join("") : '<div class="em">Tap a medicine to add it.</div>') + '</div>',
          foot: nextBtn("Next: the follow-up", rx.length === 2) };
      },
      function () {
        var d = S.d.fu, sent = S.d.sent;
        return { ex: "Example patient. Nothing is sent.", h: "Bring them back on time.",
          body: '<p class="k-p">FollowCare reminds the patient before the review, so the plan does not stop at the door.</p><div class="d-chips" role="group" aria-label="Review in">' +
            [7, 14, 30].map(function (n) { return '<button type="button" class="d-chip" data-d="fu" data-v="' + n + '" aria-pressed="' + (d === n ? "true" : "false") + '">' + n + ' days</button>'; }).join("") + '</div>' +
            (d ? '<div style="display:flex;flex-direction:column"><div class="d-sms"><small>Reminder preview</small>Your review visit at the clinic is due on ' + followDate(d) + '. Please bring your BP and sugar readings.</div></div>' : "") +
            (sent ? '<div class="d-toast" role="status">' + '<span style="width:22px;height:22px;border-radius:50%;background:var(--k-acc);color:var(--k-acc-ink);display:inline-flex;align-items:center;justify-content:center">' + TICK + '</span>Reminder set (example, nothing sent)</div>' : ""),
          foot: sent ? nextBtn("Finish") : '<button type="button" class="k-btn acc" data-d="send"' + (d ? "" : " disabled") + '>Set reminder</button>' };
      }
    ],
    on: function (k, v) {
      if (k === "call") { S.d.called = 1; hap("medium"); render(true); return true; }
      if (k === "rx") { var r = S.d.rx = S.d.rx || [], at = r.indexOf(v); if (at > -1) r.splice(at, 1); else r.push(v); hap(r.length === 2 ? "success" : "selection"); render(true); return true; }
      if (k === "fu") { S.d.fu = +v; hap("selection"); render(true); return true; }
      if (k === "send") { S.d.sent = 1; hap("success"); render(true); return true; }
    },
    end: { h: "Queue, prescription, follow-up. One phone.", used: [["OPD Queue", "Tokens and the waiting room screen"], ["Prescription pad", "Generic names in capitals, your registration number, printable"], ["FollowCare", "Reminders that bring patients back"]] }
  };

  /* ================================ tool demos ================================ */
  /* Owner 2026-12-05: "Every storyboard should have a wow example ... order of storys should be in order of wow
     factor". Each tool story on the toolkit is followed by a short playable example of that tool, built on the same
     engine as the persona demos ("t_<tool act>"). Antibiogram plays the 3 AM case itself (onboard-v2.js). Clinical
     figures are standard guideline values, each with its source line; brands are real Indian brands of the generic. */
  var TOOL_IDS = ["t_interactions", "t_codeblue", "t_dictate", "t_electrolytes", "t_insulin", "t_dosecalc", "t_calculators", "t_drugmenu", "t_pglog", "t_icdsearch", "t_followcare"];
  function slider(id, label, val, min, max, step, unit) {
    var p = ((val - min) / (max - min) * 100).toFixed(1);
    return '<div class="k-sl"><label for="' + id + '"><span>' + esc(label) + '</span><b>' + val + ' ' + esc(unit) + '</b></label>' +
      '<input type="range" id="' + id + '" data-d="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" style="--p:' + p + '%">' +
      '<div class="ends"><span>' + min + '</span><span>' + max + '</span></div></div>';
  }
  // A slider moved: refresh the figures, the slider's label and the button in place. A full render would replace
  // the range input under the finger and end the drag.
  function patch() {
    var b = DEF[S.id].beats[S.i](), tmp = D.createElement("div"); tmp.innerHTML = b.body;
    [".d-res", ".k-sl label"].forEach(function (q) { var a = S.el.querySelector(q), n = tmp.querySelector(q); if (a && n) a.innerHTML = n.innerHTML; });
    var ni = tmp.querySelector(".k-sl input"), ai = S.el.querySelector(".k-sl input"); if (ni && ai) ai.style.setProperty("--p", ni.style.getPropertyValue("--p"));
    var f = S.el.querySelector(".k-foot"); if (f && f.innerHTML !== b.foot) f.innerHTML = b.foot;
  }
  function res(lines, sub) { return '<div class="d-res" aria-live="polite">' + lines + (sub ? '<p class="s">' + sub + '</p>' : "") + '</div>'; }
  function red(t) { return '<span class="d-red">' + esc(t) + '</span>'; }
  function now() { return Date.now(); }
  function mmss(ms) { var s = Math.max(0, Math.floor(ms / 1000)); return (s < 600 ? "0" : "") + Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60); }

  /* ---- Scan Meds: three strips, every pair checked ---- */
  var STRIPS = [["w", "Warf 5", "WARFARIN 5 mg"], ["m", "Flagyl 400", "METRONIDAZOLE 400 mg"], ["a", "Amlong 5", "AMLODIPINE 5 mg"]];
  DEF.t_interactions = {
    clock: ["OPD, 11:20 AM", "OPD, 11:21 AM"], chaps: ["The strips", "The check"],
    beats: [
      function () {
        var sc = S.d.sc || [];
        return { ex: "Example patient, not a real person", h: "Three strips from three doctors.",
          body: '<p class="k-p">62, on warfarin for atrial fibrillation. A new prescription for loose stools. Tap each strip to scan it.</p>' +
            '<div class="d-list" role="group" aria-label="Strips">' + STRIPS.map(function (s) {
              var on = sc.indexOf(s[0]) > -1;
              return '<button type="button" class="d-row" data-d="scan" data-v="' + s[0] + '" aria-pressed="' + on + '"><span class="ck" aria-hidden="true">' + TICK + '</span><span>' + esc(s[1]) + (on ? '<small class="d-gen">' + esc(s[2]) + '</small>' : "") + '</span></button>';
            }).join("") + '</div>',
          foot: nextBtn("Check every pair", sc.length === 3) };
      },
      function () {
        return { ex: "Example patient, not a real person", h: "One pair can make her bleed.",
          body: '<div class="d-pairs">' +
            '<div class="d-pair bad"><b>Warfarin + Metronidazole</b><span class="lv">Major</span><p>Metronidazole slows warfarin breakdown. The INR rises and bleeding follows within days. Avoid the pair, or reduce warfarin and check the INR in 3 to 5 days.</p></div>' +
            '<div class="d-pair"><b>Warfarin + Amlodipine</b><span class="lv">No significant interaction</span></div>' +
            '<div class="d-pair"><b>Metronidazole + Amlodipine</b><span class="lv">No significant interaction</span></div></div>' +
            '<p class="k-mut" style="margin-top:12px">Example check. In the app every flagged pair shows its reference.</p>',
          foot: nextBtn("Finish") };
      }
    ],
    on: function (k, v) {
      if (k === "scan") { var sc = S.d.sc = S.d.sc || []; if (sc.indexOf(v) < 0) sc.push(v); hap(sc.length === 3 ? "success" : "medium"); render(true); return true; }
    },
    end: { h: "Three strips, one check, the bleed caught first.", used: [["Scan Meds", "Photograph strips, every pair checked"], ["Drugs", "Brands sold in India, mapped to the generic"]] }
  };

  /* ---- Code Blue: the clock and the drugs, logged as you go ---- */
  function cbClock() {
    if (!S || !S.d.t0) return;
    var el = S.el.querySelector("#dCbClock"); if (el) el.textContent = mmss(now() - S.d.t0);
    var nx = S.el.querySelector("#dCbNext");
    if (nx && S.d.adr) { var due = S.d.adr + 180000 - now(); nx.textContent = due > 0 ? "Next adrenaline window opens in " + mmss(due) : "Adrenaline due now (every 3 to 5 minutes)"; }
    later(cbClock, 500);
  }
  DEF.t_codeblue = {
    clock: ["Ward 6, 2:04 AM", "Ward 6, 2:20 AM", "Ward 6, 2:21 AM"], chaps: ["The arrest", "The record", "The watch"],
    beats: [
      function () {
        var on = !!S.d.t0, log = S.d.log || [];
        return { ex: "Example patient, not a real person", h: on ? "CPR running. The app keeps time." : "Bed 9. No pulse. Asystole on the monitor.",
          body: on ? '<div class="d-big" id="dCbClock" aria-live="off">' + mmss(now() - S.d.t0) + '</div><p class="k-mut" style="margin:0 0 12px">CPR 30:2. Rhythm check every 2 minutes. Non-shockable: adrenaline 1 mg IV as soon as there is access, then every 3 to 5 minutes.</p>' +
            '<div class="d-chips"><button type="button" class="d-chip" data-d="adr">Adrenaline 1 mg given</button><button type="button" class="d-chip" data-d="rc">Rhythm checked</button></div>' +
            (S.d.adr ? '<p class="k-mut" id="dCbNext" style="margin:12px 0 0;font-weight:600"></p>' : "") +
            (log.length ? '<div class="d-log">' + log.map(function (l) { return '<div><b>' + l[0] + '</b><span>' + esc(l[1]) + '</span></div>'; }).join("") + '</div>' : "")
            : '<p class="k-p">You are first to the bed. Start the clock and the app runs the arrest with you: cycles, drugs, and the record.</p>',
          foot: on ? nextBtn("Next: the record", !!S.d.adr) : '<button type="button" class="k-btn acc" data-d="cbgo">Start Code Blue</button>',
          after: on ? function () { later(cbClock, 300); } : null };
      },
      function () {
        var log = S.d.log || [];
        return { ex: "Example patient, not a real person", h: "The record is already written.",
          body: '<div class="d-doc" aria-label="Code record">' + [["ARREST", "Asystole, CPR started at 00:00."]].concat(log.map(function (l) { return [l[0], l[1] + "."]; })).map(function (r, i) {
            return '<div class="rv" style="--i:' + i + '"><h4>' + r[0] + '</h4><p>' + esc(r[1]) + '</p></div>'; }).join("") +
            '<div class="d-sig rv" style="--i:' + (log.length + 1) + '"><span>Times from the Code Blue clock. Example.</span><span>Sign</span></div></div>' +
            '<span class="d-src">Resuscitation Council UK and AHA adult advanced life support guidelines</span>',
          foot: nextBtn("Next: on your wrist") };
      },
      // Owner 2026-12-05: the Apple Watch compression assist, in their own film (assets/codeblue/, about 1.5 MB).
      function () {
        return { h: "Your Apple Watch counts the compressions.",
          body: '<div class="d-vid"><video playsinline webkit-playsinline muted autoplay preload="auto" poster="assets/codeblue/watch-cpr.webp" src="assets/codeblue/watch-cpr.mp4" aria-label="Apple Watch counting chest compressions during CPR"></video></div>' +
            '<p class="k-mut" style="margin:12px 0 0">Wrist motion becomes a live rate on the watch: faster, slower, on target. The count goes into the same record.</p>' +
            '<span class="d-src">Motion-based estimate. Not a measure of CPR depth or quality.</span>',
          foot: nextBtn("Finish"),
          after: function () { var v = S.el.querySelector(".d-vid video"); if (v) { v.muted = true; try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {} } } };
      }
    ],
    on: function (k) {
      if (k === "cbgo") { S.d.t0 = now(); S.d.log = []; hap("heavy"); render(true); return true; }
      if (k === "adr" || k === "rc") {
        var t = mmss(now() - S.d.t0); S.d.log.push([t, k === "adr" ? "Adrenaline 1 mg IV" : "Rhythm check, asystole, CPR resumed"]);
        if (k === "adr") S.d.adr = now();
        hap(k === "adr" ? "heavy" : "medium"); render(true); return true;
      }
    },
    end: { h: "Every minute and every dose, on the record.", used: [["Code Blue", "The arrest clock, drug timing and the record"], ["Apple Watch", "Compression rate from your wrist"]] }
  };

  /* ---- Dictate: a ward-round note, spoken, then structured ---- */
  var HEARD_WR = "day three of pneumonia afebrile since yesterday saturating ninety six on room air eating well crepitations at the right base less than yesterday plan switch to oral antibiotics and discharge tomorrow if stable";
  DEF.t_dictate = {
    clock: ["Ward round, 9:15 AM"], chaps: ["The note"],
    beats: [
      function () {
        var st = S.d.dict || 0, bars = ""; for (var i = 0; i < 12; i++) bars += "<i></i>";
        var b = '<p class="k-p">' + (st === 2 ? "MaiK drafts. You check and sign." : "Bed 7. Speak the note the way you would tell a colleague. Tap the mic.") + '</p>';
        if (st < 2) b += '<div class="d-mic"><button type="button" class="d-micb' + (st === 1 ? " on" : "") + '" data-d="wrmic" aria-label="' + (st === 1 ? "Listening" : "Start dictating") + '"' + (st === 1 ? " disabled" : "") + '>' + MIC + '</button>' +
          '<div class="d-bars' + (st === 1 ? " on" : "") + '" aria-hidden="true">' + bars + '</div></div><div class="d-heard" id="dHeard" aria-live="polite"></div>';
        else b += '<div class="d-doc" aria-label="Structured ward round note">' + [
          ["SUBJECTIVE", "Day 3 of community-acquired pneumonia. Eating well."],
          ["OBJECTIVE", "Afebrile since yesterday. SpO2 96% on room air. Right basal crepitations, less than yesterday."],
          ["ASSESSMENT", "Improving."],
          ["PLAN", "Switch to oral antibiotics. Discharge tomorrow if stable."]].map(function (r, i) { return '<div class="rv" style="--i:' + i + '"><h4>' + r[0] + '</h4><p>' + esc(r[1]) + '</p></div>'; }).join("") +
          '<div class="d-sig rv" style="--i:4"><span>Draft by MaiK. Example case.</span><span>Sign</span></div></div>';
        return { ex: "Example patient, not a real person", h: st === 2 ? "Your note, structured." : "Dictate the ward round note.", body: b, foot: nextBtn("Finish", st === 2) };
      }
    ],
    on: function (k) {
      if (k !== "wrmic") return;
      S.d.dict = 1; hap("medium"); render(true);
      var words = HEARD_WR.split(" "), n = 0;
      var tick = function () {
        if (!S || S.d.dict !== 1) return;
        n += 2; var h = S.el.querySelector("#dHeard"); if (h) h.textContent = words.slice(0, n).join(" ");
        if (n < words.length) later(tick, 120); else later(function () { S.d.dict = 2; hap("success"); render(true); }, 500);
      };
      later(tick, 300); return true;
    },
    end: { h: "Spoken in 20 seconds. Written for you.", used: [["Dictate with MaiK", "Speak, get a structured note"]] }
  };

  /* ---- Electrolytes: the sodium correction limit ---- */
  function naBand(rise) { return rise <= 8 ? "ok" : rise <= 10 ? "mid" : "bad"; }
  DEF.t_electrolytes = {
    clock: ["Medicine ward, 4:10 PM"], chaps: ["The limit"],
    beats: [
      function () {
        var tgt = S.d.na || 124, rise = tgt - 118, b = naBand(rise);
        return { ex: "Example patient, not a real person", h: "Sodium 118. Confused since morning.",
          body: '<p class="k-p">71, on a thiazide, low over several days. Set where her sodium should be in 24 hours.</p>' +
            slider("dNa", "Sodium at 24 hours", tgt, 118, 134, 1, "mmol/L") +
            res('<p class="k-say">Rise in 24 hours: ' + red(rise + " mmol/L") + '</p>',
              b === "ok" ? "Within the limit. Recheck sodium every 4 to 6 hours while correcting." :
              b === "mid" ? "At the upper limit. Keep to 8 if she is high risk: alcohol, malnutrition, low potassium or liver disease." :
              "Too fast. Risk of osmotic demyelination. Stop the rise, and get senior help to re-lower if needed.") +
            '<span class="d-src">European clinical practice guideline on hyponatraemia (2014); US expert panel (2013)</span>',
          foot: nextBtn("Finish", !!S.d.moved) };
      }
    ],
    input: function (k, v) {
      if (k !== "dNa") return;
      var before = naBand((S.d.na || 124) - 118);
      S.d.na = +v; S.d.moved = 1;
      var after = naBand(S.d.na - 118); if (after !== before) hap(after === "bad" ? "warning" : "selection");
      patch();
    },
    end: { h: "Fast enough to help. Slow enough to be safe.", used: [["Electrolytes", "Correction rates, limits and the next check"]] }
  };

  /* ---- Insulin: DKA fixed-rate infusion ---- */
  DEF.t_insulin = {
    clock: ["Emergency, 11:40 PM", "Emergency, 3:10 AM"], chaps: ["The rate", "The next step"],
    beats: [
      function () {
        var w = S.d.w || 60, u = Math.round(w * 0.1 * 10) / 10;
        return { ex: "Example patient, not a real person", h: "DKA. Glucose 420 mg/dL, ketones high.",
          body: '<p class="k-p">19, type 1 diabetes. Set her weight.</p>' + slider("dW", "Weight", w, 35, 110, 1, "kg") +
            res('<p class="k-say">Insulin ' + red(u + " units/hour") + '</p><p class="k-say" style="margin-top:6px">50 units in 50 mL saline: ' + red(u + " mL/hour") + '</p>',
              "Fixed rate, 0.1 units/kg/hour. Fluids and potassium run alongside.") +
            '<span class="d-src">JBDS-IP management of DKA in adults (2023); ADA hyperglycaemic crises consensus (2024)</span>',
          foot: nextBtn("Next: three hours later") };
      },
      function () {
        var a = S.d.dka, right = "glu";
        return { ex: "Example patient, not a real person", h: "Glucose now 230 mg/dL. Ketones still high.",
          body: choice("dka", [
            { id: "stop", t: "Stop the insulin" },
            { id: "glu", t: "Add glucose, keep the insulin running" },
            { id: "sc", t: "Switch to subcutaneous insulin now" }], right) +
            (a ? said(a === right ? "Right. Insulin clears the ketones." : "Keep the insulin. Add glucose.",
              ["The sugar is falling faster than the ketones. Glucose keeps the sugar safe while insulin keeps clearing the ketones. Switch to subcutaneous only when DKA has resolved and she is eating."],
              "JBDS-IP 2023: add 10% glucose below 14 mmol/L (250 mg/dL); ADA 2024: add dextrose below 250 mg/dL") : ""),
          foot: nextBtn("Finish", !!a) };
      }
    ],
    input: function (k, v) { if (k !== "dW") return; S.d.w = +v; patch(); },
    end: { h: "The rate in seconds. The next step before you need it.", used: [["Insulin", "Infusion rates and the switch to subcutaneous"]] }
  };

  /* ---- Dose calculator: vancomycin loading dose ---- */
  function vancLoad(w) { return Math.min(3000, Math.round(w * 25 / 250) * 250); }
  // FDA label: 10 mg/min or less (600 mg/hour) and at least 60 minutes. Rounded up to the half hour, so never faster.
  function vancHours(mg) { return Math.max(1, Math.ceil(mg / 600 * 2) / 2); }
  DEF.t_dosecalc = {
    clock: ["ICU, 1:30 PM"], chaps: ["The dose"],
    beats: [
      function () {
        var w = S.d.vw || 70, d = vancLoad(w), hrs = vancHours(d);
        return { ex: "Example patient, not a real person", h: "MRSA bacteraemia. Vancomycin, first dose.",
          body: '<p class="k-p">Set the actual body weight.</p>' + slider("dVw", "Weight", w, 40, 140, 1, "kg") +
            res('<p class="k-say">First dose ' + red(d + " mg") + ' IV, as a loading dose</p><p class="k-say" style="margin-top:6px">Over at least ' + red(hrs + (hrs === 1 ? " hour" : " hours")) + '</p>',
              "25 mg/kg actual body weight, rounded to 250 mg, no more than 3 g. Maintenance follows levels and kidney function.") +
            '<span class="d-src">ASHP, IDSA, PIDS and SIDP vancomycin consensus (2020): loading 20 to 35 mg/kg, maximum 3 g. Infusion time: FDA label, 10 mg/min or less, at least 60 minutes</span>',
          foot: nextBtn("Finish", !!S.d.vmoved) };
      }
    ],
    input: function (k, v) { if (k !== "dVw") return; S.d.vw = +v; S.d.vmoved = 1; patch(); },
    end: { h: "Weight in, dose out, with the working shown.", used: [["Dose calculator", "Weight and kidney based doses, with the reference"]] }
  };

  /* ---- Calculators: CURB-65 ---- */
  var CURB = [["c", "Confusion", "Alert, oriented", false], ["u", "Urea", "56 mg/dL", true], ["r", "Resp. rate", "24 /min", false], ["b", "Blood pressure", "96/58 mmHg", true], ["a", "Age", "72 years", true]];
  DEF.t_calculators = {
    clock: ["Emergency, 7:50 PM"], chaps: ["The score"],
    beats: [
      function () {
        var on = S.d.cu || [], g = S.d.cug;
        var right = CURB.filter(function (c) { return c[3]; }).map(function (c) { return c[0]; });
        return { ex: "Example patient, not a real person", h: "Pneumonia. Admit, or home?",
          body: '<p class="k-p">Tap each finding that scores a point on CURB-65.</p><div class="k-grid">' + CURB.map(function (c) {
              var p = on.indexOf(c[0]) > -1, cls = "k-sign" + (g ? (c[3] && p ? " ok" : c[3] ? " miss" : p ? " extra" : "") : "");
              return '<button type="button" class="' + cls + '" data-d="cu" data-v="' + c[0] + '" aria-pressed="' + p + '"' + (g ? " disabled" : "") + '><span class="l">' + esc(c[1]) + '</span><span class="v" style="font-size:1.25rem">' + esc(c[2]) + '</span><span class="ck" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M2.5 6.2l2.2 2.2 4.8-4.9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span></button>';
            }).join("") + '</div>' +
            (g ? res('<p class="k-say">CURB-65 ' + red("3 of 5") + ': severe</p>', "Urea over 42 mg/dL (7 mmol/L), diastolic 60 or less, age 65 or more. Admit, and assess for ICU." + (right.every(function (x) { return on.indexOf(x) > -1; }) && on.length === 3 ? " You scored it right." : "")) +
              '<span class="d-src">British Thoracic Society CAP guideline; Lim et al., Thorax 2003</span>' : ""),
          foot: g ? nextBtn("Finish") : '<button type="button" class="k-btn" data-d="cugo"' + (on.length ? "" : " disabled") + '>Score it</button>' };
      }
    ],
    on: function (k, v) {
      if (k === "cu") { var on = S.d.cu = S.d.cu || [], at = on.indexOf(v); if (at > -1) on.splice(at, 1); else on.push(v); hap("selection"); render(true); return true; }
      if (k === "cugo") { S.d.cug = 1; hap("success"); render(true); return true; }
    },
    end: { h: "The score, the reason and the next step.", used: [["Calculators", "Bedside scores with what they mean"]] }
  };

  /* ---- Drugs: brand to generic ---- */
  var BRANDS = [["dolo", "Dolo 650", "PARACETAMOL 650 mg"], ["pan", "Pan 40", "PANTOPRAZOLE 40 mg"], ["aug", "Augmentin 625", "AMOXICILLIN 500 mg + CLAVULANIC ACID 125 mg"], ["eco", "Ecosprin 75", "ASPIRIN 75 mg"]];
  DEF.t_drugmenu = {
    clock: ["OPD, 10:05 AM"], chaps: ["The brands"],
    beats: [
      function () {
        var on = S.d.br || [];
        return { ex: "Example prescription", h: "An old prescription, brand names only.",
          body: '<p class="k-p">Tap each brand to see what is in it.</p><div class="d-list">' + BRANDS.map(function (b) {
            var p = on.indexOf(b[0]) > -1;
            return '<button type="button" class="d-row" data-d="br" data-v="' + b[0] + '" aria-pressed="' + p + '"><span class="ck" aria-hidden="true">' + TICK + '</span><span>' + esc(b[1]) + (p ? '<small class="d-gen">' + esc(b[2]) + '</small>' : "") + '</span></button>';
          }).join("") + '</div>',
          foot: nextBtn("Finish", on.length === BRANDS.length) };
      }
    ],
    on: function (k, v) { if (k !== "br") return; var on = S.d.br = S.d.br || []; if (on.indexOf(v) < 0) on.push(v); hap(on.length === BRANDS.length ? "success" : "selection"); render(true); return true; },
    end: { h: "Every brand, back to the generic.", used: [["Drugs", "Brands sold in India, the generic and the dose"]] }
  };

  /* ---- eLOGBook: log a procedure in two taps ---- */
  DEF.t_pglog = {
    clock: ["ICU, 6:20 PM"], chaps: ["The log"],
    beats: [
      function () {
        var pr = S.d.pr, ro = S.d.ro, sv = S.d.sv;
        return { ex: "Example entry", h: sv ? "Logged. Sent to your guide." : "You just put in a central line.",
          body: '<p class="k-p">Procedure</p><div class="d-chips">' + [["cvc", "Central line"], ["abg", "Arterial line"], ["ic", "Chest drain"]].map(function (x) { return '<button type="button" class="d-chip" data-d="pr" data-v="' + x[0] + '" aria-pressed="' + (pr === x[0]) + '"' + (sv ? " disabled" : "") + '>' + x[1] + '</button>'; }).join("") + '</div>' +
            '<p class="k-p" style="margin-top:16px">Your role</p><div class="d-chips">' + [["p", "Performed"], ["s", "Under supervision"], ["a", "Assisted"]].map(function (x) { return '<button type="button" class="d-chip" data-d="ro" data-v="' + x[0] + '" aria-pressed="' + (ro === x[0]) + '"' + (sv ? " disabled" : "") + '>' + x[1] + '</button>'; }).join("") + '</div>' +
            (sv ? '<div class="d-toast" role="status"><span style="width:22px;height:22px;border-radius:50%;background:var(--k-acc);color:var(--k-acc-ink);display:inline-flex;align-items:center;justify-content:center">' + TICK + '</span>Saved with date, place and role. Awaiting sign-off.</div>' : ""),
          foot: sv ? nextBtn("Finish") : '<button type="button" class="k-btn acc" data-d="pgsave"' + (pr && ro ? "" : " disabled") + '>Save to logbook</button>' };
      }
    ],
    on: function (k, v) {
      if (k === "pr" || k === "ro") { S.d[k] = v; hap("selection"); render(true); return true; }
      if (k === "pgsave") { S.d.sv = 1; hap("success"); render(true); return true; }
    },
    end: { h: "Logged at the bedside, not from memory months later.", used: [["NMC eLOGBook", "Procedures, cases and sign-off"]] }
  };

  /* ---- Search ICD: words to codes ---- */
  var ICD = [["t2", "Type 2 diabetes", "E11", "Type 2 diabetes mellitus"], ["ht", "Essential hypertension", "I10", "Essential (primary) hypertension"], ["cap", "Pneumonia, organism not known", "J18.9", "Pneumonia, unspecified organism"]];
  DEF.t_icdsearch = {
    clock: ["Discharge desk, 5:30 PM"], chaps: ["The codes"],
    beats: [
      function () {
        var on = S.d.icd || [];
        return { ex: "Example discharge", h: "The insurer wants ICD codes.",
          body: '<p class="k-p">Tap each diagnosis.</p><div class="d-list">' + ICD.map(function (c) {
            var p = on.indexOf(c[0]) > -1;
            return '<button type="button" class="d-row" data-d="icd" data-v="' + c[0] + '" aria-pressed="' + p + '"><span class="ck" aria-hidden="true">' + TICK + '</span><span>' + esc(c[1]) + (p ? '<small class="d-gen"><b>' + esc(c[2]) + '</b> ' + esc(c[3]) + '</small>' : "") + '</span></button>';
          }).join("") + '</div><span class="d-src">WHO ICD-10</span>',
          foot: nextBtn("Finish", on.length === ICD.length) };
      }
    ],
    on: function (k, v) { if (k !== "icd") return; var on = S.d.icd = S.d.icd || []; if (on.indexOf(v) < 0) on.push(v); hap(on.length === ICD.length ? "success" : "selection"); render(true); return true; },
    end: { h: "Plain words in, the right code out.", used: [["Search ICD", "ICD-10 codes from plain words"]] }
  };

  /* ---- FollowCare: the clinic's reminder beat on its own ---- */
  DEF.t_followcare = {
    clock: ["OPD, 9:08 AM"], chaps: ["The follow-up"],
    beats: [function () { return DEF.clinic.beats[2](); }],
    on: function (k, v, t) { return DEF.clinic.on(k, v, t); },
    end: { h: "Patients come back on time.", used: [["FollowCare", "Reminders that bring patients back"]] }
  };

  /* ================================= engine ================================= */
  function frame(o) {
    var def = DEF[S.id], n = def.beats.length, idx = S.i, end = idx >= n;
    var bars = ""; for (var i = 0; i < n; i++) bars += '<i class="' + (i <= idx ? "on" : "") + '"><b></b></i>';
    var clock = end ? def.clock[n - 1] : def.clock[idx];
    S.el.innerHTML =
      // Same top row as the 3 AM case: "<" at the top left, no Skip, the right left to the Sign in pill.
      '<div class="k-top"><div class="k-row"><span class="k-lead">' +
      (idx > 0 && !end ? '<button type="button" class="k-tbtn k-chev" data-d="back" aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' : "") +
      '<span class="k-clock"><i aria-hidden="true"></i>' + esc(clock) + '</span></span></div>' +
      '<div class="k-bars" aria-hidden="true">' + bars + '</div></div>' +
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
    var F = G.SMD_FLOW, carried = false;
    try { if (F && F.on && F.on() && !s.reduced) { F.releaseEl(s.el); carried = true; } } catch (e) {}
    if (s.reduced) fin(); else if (carried) { s.el.style.transition = "opacity .12s ease"; s.el.style.opacity = "0"; G.setTimeout(fin, 130); } else { s.el.style.transition = "opacity .3s ease"; s.el.style.opacity = "0"; G.setTimeout(fin, 300); }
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
      el.addEventListener("input", function (e) { var t = e.target; if (!S || !t || !t.getAttribute) return; var def = DEF[S.id]; if (def.input) def.input(t.getAttribute("data-d"), t.value, t); });
      D.addEventListener("keydown", onKey, true);
      track("ob2_demo_view", { demo: id });
      render();
      try { if (G.SMD_FLOW) G.SMD_FLOW.land(el); } catch (e) {}   // the story's dots gather into this screen
    });
  }

  G.SMD_DEMOS = { play: play, abort: function () { if (S) end(true); }, playing: function () { return !!S; }, ids: IDS.slice(), tools: TOOL_IDS.slice(), has: function (id) { return !!DEF[id]; }, _pure: PURE, _s: function () { return S; } };
})(typeof window !== "undefined" ? window : this);
