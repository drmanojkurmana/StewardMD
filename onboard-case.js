/* StewardMD onboarding case (onboard-case.js). window.SMD_CASE. ES5, no library.
   Spec: vault/plans/Onboarding-Conversion-v2.md, "Story" (owner 2026-12-04: particle opener + playable case, dark).

   After the particle opener (onboard-story.js track "ob2"), the doctor plays one night-call decision on an EXAMPLE
   patient, labelled as such on every screen. Four beats, each one a real feature doing real work:
     1 The call   tap the signs that count toward qSOFA; the score is computed, not given.
     2 The pick   choose an empiric antibiotic; the user's own antibiogram (ABG_STORE, real isolates) answers with
                  the local susceptibility of E. coli in urine for every option. Local data, never a verdict.
     3 The dose   drag the creatinine; Cockcroft-Gault CrCl and the renal band move live, and the verified dose table
                  (SMD_SAFETY.renalDoseFor, non-draft only) gives the adjusted dose for the drug they picked.
                  Students and interns see the CrCl and band only (role-features.js locks dosing for students).
     4 The note   a note types itself from their own choices. Nothing is saved; nothing leaves the phone.
   Honesty: no outcome is invented, no verdict on their pick beyond the published qSOFA criteria and one pharmacology fact
   (nitrofurantoin does not reach useful blood levels); every percentage is pooled real data with its isolate count.
   No em-dash in any string. Reduced motion: no transitions, values appear at once. Pure helpers load under node. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  /* ================================= pure ================================= */
  var PATIENT = { age: 68, sex: "female", wt: 60, scr: 2.1, temp: 39.2, sbp: 92, dbp: 58, hr: 112, rr: 24, alert: true, bed: "Ward 4, bed 14" };
  // qSOFA (Sepsis-3): RR 22 or more, systolic 100 or less, altered mentation. One point each.
  var SIGNS = [
    { id: "temp", label: "Temperature", value: "39.2", unit: "°C", q: false },
    { id: "hr", label: "Pulse", value: "112", unit: "/min", q: false },
    { id: "sbp", label: "Blood pressure", value: "92/58", unit: "mmHg", q: true },
    { id: "rr", label: "Resp. rate", value: "24", unit: "/min", q: true },
    { id: "ment", label: "Mentation", value: "Alert", unit: "", q: false }
  ];
  function qsofa(p) { p = p || PATIENT; return (p.rr >= 22 ? 1 : 0) + (p.sbp <= 100 ? 1 : 0) + (p.alert ? 0 : 1); }
  // Grade the taps: which picked signs count, which were missed, which were not qSOFA signs.
  function gradeSigns(picked) {
    var set = {}; (picked || []).forEach(function (x) { set[x] = 1; });
    var hit = [], miss = [], extra = [];
    SIGNS.forEach(function (s) { if (s.q && set[s.id]) hit.push(s.id); else if (s.q) miss.push(s.id); else if (set[s.id]) extra.push(s.id); });
    return { hit: hit, miss: miss, extra: extra, perfect: !miss.length && !extra.length };
  }
  // Cockcroft-Gault, mL/min, rounded. x0.85 for women. Null outside sane input.
  function crcl(age, wt, scr, female) {
    age = +age; wt = +wt; scr = +scr;
    if (!(age > 0 && wt > 0 && scr > 0)) return null;
    var v = (140 - age) * wt / (72 * scr) * (female ? 0.85 : 1);
    return Math.round(v);
  }
  function band(v) {
    if (v == null) return null;
    return v >= 90 ? "Normal" : v >= 60 ? "Mild impairment" : v >= 30 ? "Moderate impairment" : v >= 15 ? "Severe impairment" : "Kidney failure / ESRD";
  }
  // The four options. abg = antibiogram cell key; label = the name the dose tables match on.
  var DRUGS = [
    { id: "ceftriaxone", abg: "ceftriaxone", label: "Ceftriaxone", asp: "ceftriaxone" },
    { id: "piptaz", abg: "piptazo", label: "Piperacillin-Tazobactam", asp: "piperacillin-tazobactam" },
    { id: "meropenem", abg: "meropenem", label: "Meropenem", asp: "meropenem" },
    { id: "nitrofurantoin", abg: "nitrofurantoin", label: "Nitrofurantoin", asp: "nitrofurantoin" }
  ];
  function drugById(id) { for (var i = 0; i < DRUGS.length; i++) if (DRUGS[i].id === id) return DRUGS[i]; return null; }
  /* Local susceptibility of E. coli in urine for each option, same pooling as onboard-v2 sampleFor (one row per
     source, rules-engine-kept cells only, at least MIN_N isolates), falling back state -> region -> India.
     pool = function (rows, drugKey) -> {pct, n, sources} | null. */
  function bars(pool, rows, state, regionOf, regionName) {
    var r = rows || [], region = regionOf ? regionOf(state) : null;
    var scopes = [];
    if (state) scopes.push({ scope: "state", label: state, rows: r.filter(function (x) { return x.src && x.src.state === state; }) });
    if (region) scopes.push({ scope: "region", label: (regionName ? regionName(region) : region) + ", pooled", rows: r.filter(function (x) { return x.src && x.src.region === region; }) });
    scopes.push({ scope: "india", label: "All-India, pooled", rows: r });
    // One scope for all four bars, so the comparison is fair: the narrowest scope that has the most options.
    var best = null;
    scopes.forEach(function (sc) {
      var out = DRUGS.map(function (d) { var p = pool(sc.rows, d.abg); return { id: d.id, label: d.label, pct: p ? p.pct : null, n: p ? p.n : 0 }; });
      var have = out.filter(function (b) { return b.pct != null; }).length;
      if (have && (!best || have > best.have)) best = { scope: sc.scope, label: sc.label, bars: out, have: have };
    });
    return best || { scope: "none", label: "", bars: DRUGS.map(function (d) { return { id: d.id, label: d.label, pct: null, n: 0 }; }), have: 0 };
  }
  function tone(pct) { return pct == null ? "none" : pct >= 80 ? "hi" : pct >= 60 ? "mid" : "lo"; }
  // The note, from their own choices only.
  function noteText(o) {
    o = o || {};
    var d = drugById(o.drug), cc = o.crcl;
    var lines = [
      "68 F, " + PATIENT.bed.toLowerCase() + ". Example patient.",
      "Fever 39.2 °C, BP 92/58, pulse 112, RR 24. Alert.",
      "qSOFA " + qsofa() + ". Urine: nitrites and pus cells. Likely urosepsis.",
      "Blood cultures x2 and urine culture sent before the first dose. Lactate sent.",
      "Plan: " + (d ? d.label : "empiric antibiotic") + (o.trainee ? "." : " started.") + (o.pct != null ? " Local E. coli susceptibility " + o.pct + "%." : ""),
      cc != null ? "CrCl " + cc + " mL/min (Cockcroft-Gault), " + String(band(cc)).toLowerCase() + "." + (o.dose ? " Dose: " + o.dose + "." : "") : ""
    ];
    return lines.filter(Boolean).join("\n");
  }
  var PURE = { PATIENT: PATIENT, SIGNS: SIGNS, DRUGS: DRUGS, qsofa: qsofa, gradeSigns: gradeSigns, crcl: crcl, band: band, bars: bars, tone: tone, noteText: noteText, drugById: drugById };
  if (NODE) { module.exports = PURE; return; }

  /* ================================= browser ================================= */
  var D = G.document, S = null;
  function reduced() { try { return G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
  function hap(k) { try { var h = G.SMD_HAPTICS; if (h && h[k]) h[k](); else if (h && h.light) h.light(); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function ob() { return (G.SMD_OB2 && G.SMD_OB2._pure) || null; }

  var F = "-apple-system,BlinkMacSystemFont,'SF Pro Display','SF Pro Text',Roboto,'Segoe UI',sans-serif";
  var CSS =
    "#smdCase{--k-bg:#0a0a0a;--k-s1:#141414;--k-s2:#1d1d1d;--k-line:rgba(255,255,255,.09);--k-ink:#f2f2f0;--k-mut:rgba(242,242,240,.66);--k-dim:rgba(242,242,240,.46);" +
    "--k-acc:#f2f2f0;--k-acc-ink:#0d1b26;--k-warn:#f2b45c;--k-lo:#ef7d77;--k-ease:cubic-bezier(.23,1,.32,1);" +
    "body:not(.dark):not(.v3-dark) #smdCase{--k-bg:#f6f5f2;--k-s1:#ffffff;--k-s2:#efeee9;--k-line:rgba(0,0,0,.09);--k-ink:#141414;--k-mut:rgba(20,20,20,.66);--k-dim:rgba(20,20,20,.48);--k-acc:#141414;--k-acc-ink:#ffffff;--k-warn:#a8650a;--k-lo:#c2413b;color-scheme:light}" +
    "position:fixed;inset:0;z-index:2147482050;background:var(--k-bg);color:var(--k-ink);display:flex;flex-direction:column;font:400 1rem/1.45 " + F + ";-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}" +
    "#smdCase *{box-sizing:border-box}" +
    "#smdCase button{font-family:inherit;color:var(--k-ink)}" +
    "#smdCase :not(input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]):focus-visible{outline:2px solid var(--k-acc);outline-offset:2px}" +
    ".k-top{padding:calc(env(safe-area-inset-top,0px) + 10px) 16px 0;max-width:560px;width:100%;margin:0 auto}" +
    ".k-bars{display:flex;gap:4px}.k-bars i{flex:1;height:3px;border-radius:2px;background:rgba(255,255,255,.14);overflow:hidden}" +
    ".k-bars i b{display:block;height:100%;width:100%;background:var(--k-ink);transform-origin:left;transform:scaleX(0);transition:transform .45s var(--k-ease)}.k-bars i.on b{transform:scaleX(1)}" +
    ".k-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px;margin-top:6px}" +
    ".k-clock{font:600 .875rem/1 " + F + ";color:var(--k-mut);font-variant-numeric:tabular-nums;display:flex;align-items:center;gap:8px}" +
    ".k-clock i{width:6px;height:6px;border-radius:50%;background:var(--k-acc)}" +
    ".k-tbtn{min-height:44px;min-width:44px;padding:0 14px;border:0;border-radius:22px;background:rgba(255,255,255,.08);font-weight:600;font-size:.9375rem;cursor:pointer}" +
    ".k-tbtn:active{transform:scale(.96)}" +
    ".k-top .k-row{margin:0 0 8px;padding-right:112px}.k-lead{display:flex;align-items:center;gap:10px;min-height:44px}" +
    ".k-chev{width:44px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;margin-left:-4px}" +
    ".k-top{padding-top:calc(env(safe-area-inset-top,0px) + 8px)!important}" +
    // Owner 2026-12-05: the dose result is a plain dark block with bold white text; no tinted fill, no accent
    // border, no glow.
    ".k-dose .k-hl{margin:0 -4px;padding:14px 16px;border-radius:14px;background:rgba(0,0,0,.38)}" +
    ".k-dose .k-hl .k-say{font-size:1.125rem;color:#fff}.k-dose .k-hl .k-say b{font-weight:800;color:#fff}.k-dose .k-hl .k-red{color:#d12f2f}.k-dose .k-hl .k-mut{color:rgba(255,255,255,.72)}" +
    "html:not(.smd-ob-teal) body:not(.dark):not(.v3-dark) #smdCase .k-dose .k-hl{background:#141414}" +
    ".k-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:8px 16px 20px;max-width:560px;width:100%;margin:0 auto}" +
    ".k-chap{font:600 .8125rem/1.3 " + F + ";color:var(--k-mut);margin:10px 0 8px}" +
    ".k-h{font:700 clamp(1.625rem,7vw,2rem)/1.14 " + F + ";margin:0 0 10px;text-wrap:balance}" +
    ".k-p{color:var(--k-mut);margin:0 0 18px;text-wrap:pretty}" +
    ".k-ex{display:inline-flex;align-items:center;gap:6px;font:600 .75rem/1 " + F + ";color:var(--k-dim);border:1px solid var(--k-line);border-radius:999px;padding:6px 10px;margin-bottom:4px}" +
    ".k-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,9.5rem),1fr));gap:10px}" +
    ".k-sign{position:relative;min-height:96px;padding:12px 14px;border-radius:18px;border:1.5px solid var(--k-line);background:var(--k-s1);text-align:left;cursor:pointer;display:flex;flex-direction:column;justify-content:space-between;transition:transform .14s ease,border-color .18s ease,background-color .18s ease}" +
    ".k-sign:active{transform:scale(.97)}" +
    ".k-sign:last-child:nth-child(odd){grid-column:1/-1;min-height:72px}" +
    ".k-sign .l{font-size:.8125rem;font-weight:600;color:var(--k-mut)}" +
    ".k-sign .v{overflow-wrap:anywhere;font:600 2rem/1 " + F + ";font-variant-numeric:tabular-nums;margin-top:10px}.k-sign .v small{font-size:.875rem;font-weight:500;color:var(--k-dim);margin-left:4px}" +
    ".k-sign[aria-pressed=true]{border-color:var(--k-acc);background:var(--k-acc);color:var(--k-acc-ink)}.k-sign[aria-pressed=true] .l,.k-sign[aria-pressed=true] .v small{color:rgba(13,27,38,.7)}" +
    ".k-sign .ck{position:absolute;top:12px;right:12px;width:22px;height:22px;border-radius:50%;border:1.5px solid rgba(255,255,255,.22);display:flex;align-items:center;justify-content:center;transition:background-color .15s ease,border-color .15s ease}" +
    ".k-sign[aria-pressed=true] .ck{background:var(--k-acc-ink);border-color:var(--k-acc-ink);color:var(--k-acc)}" +
    ".k-sign .ck svg{width:12px;height:12px;opacity:0}.k-sign[aria-pressed=true] .ck svg{opacity:1}" +
    "#smdCase .k-sign[aria-pressed=true]{color:var(--k-acc-ink)}" +
    ".k-sign.ok{border-color:var(--k-ink)}.k-sign.miss{border-color:var(--k-warn);border-style:dashed}.k-sign.extra{opacity:.5}" +
    ".k-score{display:flex;align-items:baseline;gap:10px;margin:18px 0 4px}.k-score b{font:700 3.5rem/1 " + F + ";font-variant-numeric:tabular-nums}.k-score span{color:var(--k-mut);font-weight:600}" +
    ".k-card{background:var(--k-s1);border:1px solid var(--k-line);border-radius:20px;padding:16px;margin-top:14px}" +
    ".k-say{font-weight:600;margin:0;text-wrap:pretty}.k-say + .k-say{margin-top:8px}.k-mut{color:var(--k-mut);font-size:.875rem;text-wrap:pretty}" +
    ".k-opts{display:flex;flex-direction:column;gap:10px}" +
    ".k-opt{position:relative;overflow:hidden;min-height:64px;padding:12px 16px;border-radius:18px;border:1.5px solid var(--k-line);background:var(--k-s1);text-align:left;cursor:pointer;display:flex;flex-direction:column;justify-content:center;gap:8px;transition:transform .14s ease,border-color .18s ease}" +
    ".k-opt:active{transform:scale(.98)}.k-opt[disabled]{cursor:default}.k-opt[disabled]:active{transform:none}" +
    ".k-opt .t{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:4px 10px;font-weight:600;font-size:1.0625rem}" +
    ".k-opt .pct{font:700 1.25rem/1 " + F + ";font-variant-numeric:tabular-nums;opacity:0;transition:opacity .3s ease}" +
    ".k-opt .tr{display:block;height:6px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden;opacity:0;transition:opacity .3s ease}" +
    ".k-opt .fl{display:block;height:100%;width:100%;border-radius:3px;background:var(--k-ink);transform-origin:left;transform:scaleX(0);transition:transform .9s var(--k-ease)}" +
    ".k-opt .n{font-size:.75rem;color:var(--k-dim);font-variant-numeric:tabular-nums;opacity:0;transition:opacity .3s ease}" +
    ".k-opts.shown .pct,.k-opts.shown .tr,.k-opts.shown .n{opacity:1}" +
    ".k-opt.hi .fl{background:var(--k-acc)}.k-opt.mid .fl{background:var(--k-warn)}.k-opt.lo .fl{background:var(--k-lo)}" +
    ".k-opt.hi .pct{color:var(--k-acc)}.k-opt.mid .pct{color:var(--k-warn)}.k-opt.lo .pct{color:var(--k-lo)}" +
    ".k-opt.mine{border-color:var(--k-ink)}.k-opt .you{font:700 .6875rem/1 " + F + ";padding:3px 7px;border-radius:6px;background:var(--k-ink);color:var(--k-bg);margin-right:8px}.k-opt.mine .n{opacity:1}" +
    ".k-big{font:700 4rem/1 " + F + ";font-variant-numeric:tabular-nums;margin:6px 0 2px}.k-big small{font-size:1rem;font-weight:600;color:var(--k-mut);margin-left:6px}" +
    ".k-band{display:inline-block;font-weight:600;font-size:.875rem;padding:6px 10px;border-radius:999px;background:var(--k-s2);transition:background-color .2s ease,color .2s ease}" +
    ".k-band.b3{background:#3a2a10;color:var(--k-warn)}.k-band.b4,.k-band.b5{background:#3a1715;color:var(--k-lo)}.k-band.b1,.k-band.b2{background:var(--k-s2);color:var(--k-ink)}" +
    ".k-sl{margin:22px 0 6px}.k-sl label{display:flex;justify-content:space-between;font-weight:600;font-size:.9375rem}.k-sl label b{font-variant-numeric:tabular-nums}" +
    ".k-sl input{-webkit-appearance:none;appearance:none;width:100%;height:44px;background:transparent;margin:6px 0 0;touch-action:pan-y}" +
    ".k-sl input::-webkit-slider-runnable-track{height:6px;border-radius:3px;background:linear-gradient(to right,var(--k-ink) var(--p,40%),rgba(255,255,255,.14) var(--p,40%))}" +
    ".k-sl input::-webkit-slider-thumb{-webkit-appearance:none;width:28px;height:28px;border-radius:50%;background:var(--k-ink);margin-top:-11px;border:0}" +
    ".k-sl input::-moz-range-track{height:6px;border-radius:3px;background:rgba(255,255,255,.14)}.k-sl input::-moz-range-progress{height:6px;border-radius:3px;background:var(--k-ink)}" +
    ".k-sl input::-moz-range-thumb{width:28px;height:28px;border-radius:50%;background:var(--k-ink);border:0}" +
    ".k-sl .ends{display:flex;justify-content:space-between;font-size:.75rem;color:var(--k-dim);font-variant-numeric:tabular-nums}" +
    ".k-dose{margin-top:12px;padding-top:12px;border-top:1px solid var(--k-line)}" +
    ".k-note{background:#f2f2f0;color:#111;border-radius:16px;padding:16px 18px;margin-top:8px;font:500 .9375rem/1.55 ui-monospace,'SF Mono',Menlo,monospace;white-space:pre-wrap;min-height:190px;-webkit-user-select:none;user-select:none}" +
    ".k-note .cur{display:inline-block;width:2px;height:1.05em;background:#111;vertical-align:-2px;animation:k-blink 1s steps(1) infinite}@keyframes k-blink{50%{opacity:0}}" +
    ".k-sig{display:flex;justify-content:space-between;align-items:center;margin-top:12px;padding-top:12px;border-top:1px dashed rgba(0,0,0,.2);font-family:" + F + ";font-size:.8125rem;color:#555}" +
    ".k-foot{padding:10px 16px calc(env(safe-area-inset-bottom,0px) + 14px);max-width:560px;width:100%;margin:0 auto}" +
    ".k-btn{width:100%;min-height:56px;border:0;border-radius:18px;background:var(--k-ink);color:var(--k-bg);font-weight:700;font-size:1.0625rem;cursor:pointer;transition:transform .14s ease,opacity .2s ease}" +
    ".k-btn:active{transform:scale(.98)}.k-btn[disabled]{opacity:.35;cursor:default}.k-btn[disabled]:active{transform:none}" +
    "#smdCase .k-btn{color:var(--k-bg)}#smdCase .k-btn.acc{background:var(--k-acc);color:var(--k-acc-ink)}#smdCase .k-link{color:var(--k-mut)}" +
    ".k-link{display:block;width:100%;min-height:44px;margin-top:4px;border:0;background:none;font-weight:600;cursor:pointer}" +
    ".k-in>*{animation:k-up .5s var(--k-ease) both;animation-delay:calc(var(--d,0) * 60ms)}@keyframes k-up{from{opacity:0;transform:translateY(12px)}}" +
    ".k-out{animation:k-fade .18s ease both}@keyframes k-fade{to{opacity:0;transform:translateY(-6px)}}" +
    ".k-end{min-height:100%;display:flex;flex-direction:column;justify-content:center;padding-bottom:40px}" +
    ".k-end .k-h{font-size:clamp(2rem,9vw,2.625rem)}" +
    ".k-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}" +
    "@media (prefers-reduced-motion:reduce){#smdCase *,#smdCase *::before{animation:none !important;transition:none !important}}";

  var CHEV = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var CHECK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.2 2.2 4.8-4.9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var BEATS = ["call", "pick", "dose", "note", "end"];
  var CLOCK = { call: "3:12 AM", pick: "3:16 AM", dose: "3:19 AM", note: "3:24 AM", end: "3:25 AM" };

  function trainee() { return S && (S.role === "student" || S.role === "intern"); }
  function track(ev, d) { try { if (S && S.track) S.track(ev, d || {}); } catch (e) {} }

  function frame(beat, body, foot, opts) {
    opts = opts || {};
    var idx = BEATS.indexOf(beat);
    var bars = BEATS.slice(0, 4).map(function (b, i) { return '<i class="' + (i <= idx ? "on" : "") + '"><b></b></i>'; }).join("");
    S.el.innerHTML =
      // Owner 2026-12-05: a "<" chevron at the top left instead of "Back", and no "Skip case"; the right of
      // this row is left to the Sign in pill.
      '<div class="k-top"><div class="k-row"><span class="k-lead">' +
      (opts.back ? '<button type="button" class="k-tbtn k-chev" data-k="back" aria-label="Back">' + CHEV + '</button>' : "") +
      '<span class="k-clock" aria-label="Time in the story, ' + CLOCK[beat] + '"><i aria-hidden="true"></i>' + CLOCK[beat] + '</span></span></div>' +
      '<div class="k-bars" aria-hidden="true">' + bars + '</div></div>' +
      '<div class="k-body' + (S.reduced ? "" : " k-in") + '" id="kBody">' + body + '</div>' +
      '<div class="k-foot">' + foot + '</div>';
    var kids = S.el.querySelector("#kBody").children;
    for (var i = 0; i < kids.length; i++) kids[i].style.setProperty("--d", i);
    var h = S.el.querySelector(".k-h"); if (h) { h.setAttribute("tabindex", "-1"); try { h.focus({ preventScroll: true }); } catch (e) {} }
  }
  function go(beat) {
    var body = S.el.querySelector("#kBody");
    var run = function () { S.beat = beat; render(); };
    if (S.reduced || !body) return run();
    body.classList.add("k-out"); G.setTimeout(run, 160);
  }

  /* ---------------- beat 1: the call ---------------- */
  function beatCall() {
    var g = S.graded;
    var tiles = SIGNS.map(function (s) {
      var on = S.picked.indexOf(s.id) > -1, cls = "k-sign";
      if (g) cls += g.hit.indexOf(s.id) > -1 ? " ok" : g.miss.indexOf(s.id) > -1 ? " miss" : g.extra.indexOf(s.id) > -1 ? " extra" : "";
      return '<button type="button" class="' + cls + '" data-k="sign" data-v="' + s.id + '" aria-pressed="' + (on ? "true" : "false") + '"' + (g ? " disabled" : "") + '>' +
        '<span class="l">' + esc(s.label) + '</span><span class="v" data-to="' + esc(s.value) + '">' + esc(s.value) + (s.unit ? "<small>" + esc(s.unit) + "</small>" : "") + '</span>' +
        '<span class="ck" aria-hidden="true">' + CHECK + '</span></button>';
    }).join("");
    var b = '<span class="k-ex">Example patient, not a real person</span>' +
      '<div class="k-chap">1 of 4 · The call</div>' +
      '<h1 class="k-h">' + esc(PATIENT.bed) + '. 68, female. Fever and rigors since evening.</h1>' +
      '<p class="k-p">' + (g ? "qSOFA counts three things: respiratory rate 22 or more, systolic 100 or less, and altered mentation." : "Tap every sign that counts toward her qSOFA score.") + '</p>' +
      '<div class="k-grid" role="group" aria-label="Her signs">' + tiles + '</div>';
    if (g) {
      b += '<div class="k-score" role="status"><b>' + qsofa() + '</b><span>qSOFA, out of 3</span></div>' +
        '<div class="k-card"><p class="k-say">' + (g.perfect ? "Exactly right." : g.miss.length ? "Close. Missed: " + g.miss.map(function (id) { return labelOf(id).toLowerCase(); }).join(" and ") + "." : "Right signs, plus one that is not in qSOFA.") +
        '</p><p class="k-say" style="font-weight:500;color:var(--k-mut)">A score of 2 or more flags a higher risk of a poor outcome. She needs close watching. Scores like this are in Calculators.</p></div>';
    }
    frame("call", b, g ? '<button type="button" class="k-btn" data-k="next">Next: choose the antibiotic</button>' :
      '<button type="button" class="k-btn" data-k="grade"' + (S.picked.length ? "" : " disabled") + '>Check my score</button>');
  }
  function labelOf(id) { for (var i = 0; i < SIGNS.length; i++) if (SIGNS[i].id === id) return SIGNS[i].label; return id; }

  /* ---------------- beat 2: the pick ---------------- */
  function loadBars() {
    var P = ob(), st = G.ABG_STORE;
    if (!P || !st || typeof st.load !== "function") { S.bars = bars(function () { return null; }, [], null); return Promise.resolve(); }
    return Promise.resolve(st.load()).then(function () {
      var data = st.data && st.data();
      S.bars = bars(P.poolRows, (data && data.rows) || [], S.state,
        function (s) { return P.STATE_REGION[s] || null; }, function (r) { return P.REGION_NAME ? P.REGION_NAME[r] : r; });
    }, function () { S.bars = bars(function () { return null; }, [], null); });
  }
  function beatPick() {
    var shown = !!S.drug, B = S.bars;
    var by = {}; ((B && B.bars) || []).forEach(function (x) { by[x.id] = x; });
    var opts = DRUGS.map(function (d) {
      var x = by[d.id] || {}, t = tone(x.pct), mine = S.drug === d.id;
      return '<button type="button" class="k-opt ' + (shown ? t : "") + (mine ? " mine" : "") + '" data-k="drug" data-v="' + d.id + '"' + (shown ? " disabled" : "") + ' aria-pressed="' + (mine ? "true" : "false") + '">' +
        '<span class="t"><span>' + esc(d.label) + '</span><span class="pct">' + (x.pct == null ? "No data" : x.pct + "%") + '</span></span>' +
        '<span class="tr" aria-hidden="true"><span class="fl" style="transform:scaleX(' + (shown && x.pct != null ? (S.reduced ? x.pct / 100 : 0) : 0) + ')" data-w="' + (x.pct == null ? 0 : x.pct / 100) + '"></span></span>' +
        '<span class="n">' + (mine ? '<span class="you">Your pick</span>' : "") + (x.n ? fmt(x.n) + " isolates" : "Not enough isolates") + '</span></button>';
    }).join("");
    var b = '<span class="k-ex">Example patient, not a real person</span>' +
      '<div class="k-chap">2 of 4 · The pick</div>' +
      '<h1 class="k-h">' + (shown ? "Here is what your local data says." : "Urine shows nitrites and pus cells. What do you start?") + '</h1>' +
      '<p class="k-p">' + (shown ? "E. coli in urine, " + esc(B && B.label ? B.label : "local data") + ". Percent of isolates susceptible." :
        B === undefined ? "Loading your antibiogram." : "Pick the empiric antibiotic you would write.") + '</p>' +
      '<div class="k-opts' + (shown ? " shown" : "") + '" role="group" aria-label="Empiric antibiotic">' + opts + '</div>';
    if (shown) {
      var d = drugById(S.drug), mine = by[S.drug] || {};
      b += '<div class="k-card" role="status"><p class="k-say">' + (mine.pct == null ? "There is not enough local data for " + esc(d.label) + " here, so the app says so instead of guessing." :
        esc(d.label) + ": " + mine.pct + "% of " + fmt(mine.n) + " local isolates susceptible.") + '</p>' +
        (S.drug === "nitrofurantoin" ? '<p class="k-say" style="font-weight:500;color:var(--k-mut)">Nitrofurantoin does not reach useful blood levels, so it is not used once infection has reached the blood.</p>' : "") +
        '<p class="k-say" style="font-weight:500;color:var(--k-mut)">Local data, not a verdict. Your call stays yours. The antibiogram sits beside every empiric choice in the app.</p></div>';
    }
    frame("pick", b, shown ? '<button type="button" class="k-btn" data-k="next">' + (trainee() ? "Next: her kidneys" : "Next: the dose") + '</button>' :
      '<p class="k-mut" style="text-align:center;margin:0 0 6px">Tap one to see your region answer.</p>', { back: true });
    if (B === undefined) loadBars().then(function () { if (S && S.beat === "pick") beatPick(); });
    if (shown && !S.reduced && !S.barsAnimated) {
      S.barsAnimated = true;
      G.requestAnimationFrame(function () { G.requestAnimationFrame(function () {
        var fl = S && S.el.querySelectorAll(".k-opt .fl"); if (!fl) return;
        for (var i = 0; i < fl.length; i++) { fl[i].style.transitionDelay = (i * 70) + "ms"; fl[i].style.transform = "scaleX(" + fl[i].getAttribute("data-w") + ")"; }
      }); });
    } else if (shown) {
      var f2 = S.el.querySelectorAll(".k-opt .fl"); for (var j = 0; j < f2.length; j++) f2[j].style.transform = "scaleX(" + f2[j].getAttribute("data-w") + ")";
    }
  }
  function fmt(n) { var P = ob(); return P && P.fmtN ? P.fmtN(n) : String(n); }

  /* ---------------- beat 3: the dose ---------------- */
  function doseFor(drug, cc) {
    try {
      var sf = G.SMD_SAFETY; if (!sf || typeof sf.renalDoseFor !== "function") return null;
      var r = sf.renalDoseFor(drug.asp, drug.label, cc);
      if (!r || r.draft) return null;   // verified table only, never a draft dose in a story
      return r.noChange ? { noChange: true } : r.dose ? { dose: String(r.dose), note: String(r.note || "") } : null;
    } catch (e) { return null; }
  }
  function bandClass(bd) { return { "Normal": "b1", "Mild impairment": "b2", "Moderate impairment": "b3", "Severe impairment": "b4", "Kidney failure / ESRD": "b5" }[bd] || "b1"; }
  // Owner 2026-12-05: the amount and the interval in dark red, the rest bold white.
  function redDose(h) {
    return String(h).replace(/\d+(?:\.\d+)?\s*(?:mg\/kg|mcg|mg|g|units?|IU)\b/g, '<span class="k-red">$&</span>')
      .replace(/\d+(?:\s*(?:-|to)\s*\d+)?\s*(?:hours?|hrs?|h)\b/g, '<span class="k-red">$&</span>');
  }
  function doseHtml() {
    var d = drugById(S.drug) || DRUGS[1], cc = crcl(PATIENT.age, PATIENT.wt, S.scr, true);
    if (trainee()) return '<p class="k-say">Most antibiotics clear through the kidney. As CrCl falls, many need a smaller or less frequent dose.</p><p class="k-mut" style="margin:6px 0 0">Dose tools open once you are registered. The calculation is yours to learn now.</p>';
    var r = doseFor(d, cc);
    if (r && r.noChange) return '<div class="k-hl"><p class="k-say">' + esc(d.label) + ': <b>no renal adjustment at this CrCl.</b></p></div><p class="k-mut" style="margin:8px 0 0">From the verified dose table in the app.</p>';
    if (r && r.dose) return '<div class="k-hl"><p class="k-say">' + esc(d.label) + ': <b>' + redDose(esc(r.dose)) + '</b></p>' + (r.note ? '<p class="k-mut" style="margin:6px 0 0">' + esc(r.note) + '</p>' : "") + '</div><p class="k-mut" style="margin:8px 0 0">From the verified dose table in the app. Check before you write.</p>';
    return '<div class="k-hl"><p class="k-say">The dose tool shows ' + esc(d.label) + "'s renal guidance for this CrCl, with its reference.</p></div>";
  }
  function beatDose() {
    var cc = crcl(PATIENT.age, PATIENT.wt, S.scr, true), bd = band(cc), pct = Math.round((S.scr - 0.5) / (4.5 - 0.5) * 100);
    var b = '<span class="k-ex">Example patient, not a real person</span>' +
      '<div class="k-chap">3 of 4 · ' + (trainee() ? "Her kidneys" : "The dose") + '</div>' +
      '<h1 class="k-h">She is 68 and weighs 60 kg. Her creatinine just came back.</h1>' +
      '<p class="k-p">Drag the creatinine and watch her clearance move.</p>' +
      '<div class="k-card"><div class="k-mut">Creatinine clearance, Cockcroft-Gault</div>' +
      '<div class="k-big" id="kCc" aria-live="polite">' + (cc == null ? "?" : cc) + '<small>mL/min</small></div>' +
      '<span class="k-band ' + bandClass(bd) + '" id="kBand">' + esc(bd || "") + '</span>' +
      '<div class="k-sl"><label for="kScr"><span>Serum creatinine</span><b id="kScrV">' + S.scr.toFixed(1) + ' mg/dL</b></label>' +
      '<input type="range" id="kScr" min="0.5" max="4.5" step="0.1" value="' + S.scr + '" style="--p:' + pct + '%" aria-describedby="kCc">' +
      '<div class="ends" aria-hidden="true"><span>0.5</span><span>4.5</span></div></div>' +
      '<div class="k-dose" id="kDose">' + doseHtml() + '</div></div>';
    frame("dose", b, '<button type="button" class="k-btn" data-k="next">Next: write it up</button>', { back: true });
    var inp = S.el.querySelector("#kScr");
    if (inp) inp.oninput = function () {
      S.scr = Math.round(parseFloat(inp.value) * 10) / 10; S.moved = true;
      var c2 = crcl(PATIENT.age, PATIENT.wt, S.scr, true), b2 = band(c2);
      inp.style.setProperty("--p", Math.round((S.scr - 0.5) / 4 * 100) + "%");
      S.el.querySelector("#kCc").firstChild.nodeValue = String(c2);
      S.el.querySelector("#kScrV").textContent = S.scr.toFixed(1) + " mg/dL";
      var be = S.el.querySelector("#kBand");
      if (be.textContent !== b2) { be.textContent = b2; be.className = "k-band " + bandClass(b2); hap("medium"); S.el.querySelector("#kDose").innerHTML = doseHtml(); }
      else hap("selection");
    };
  }

  /* ---------------- beat 4: the note ---------------- */
  function beatNote() {
    var d = drugById(S.drug), cc = crcl(PATIENT.age, PATIENT.wt, S.scr, true), mine = null;
    ((S.bars && S.bars.bars) || []).forEach(function (x) { if (x.id === S.drug) mine = x; });
    var r = !trainee() && d ? doseFor(d, cc) : null;
    var text = noteText({ drug: S.drug, crcl: cc, pct: mine ? mine.pct : null, dose: r && r.dose ? r.dose : null, trainee: trainee() });
    var b = '<span class="k-ex">Example patient, not a real person</span>' +
      '<div class="k-chap">4 of 4 · The note</div>' +
      '<h1 class="k-h">' + (trainee() ? "Your case summary, ready for the viva." : "Your note, drafted from your choices.") + '</h1>' +
      '<p class="k-p">' + (trainee() ? "Every line comes from what you just did." : "In the app, MaiK Scribe drafts from your dictation. You edit and sign.") + '</p>' +
      '<div class="k-note" id="kNote" aria-label="Drafted note"><span id="kNoteT"></span><span class="cur" aria-hidden="true"></span>' +
      '<div class="k-sig" aria-hidden="true"><span>Draft · not saved</span><span>' + (trainee() ? "For practice" : "Awaiting your signature") + '</span></div></div>' +
      '<div class="k-sr" role="status">' + esc(text) + '</div>';
    frame("note", b, '<button type="button" class="k-btn" data-k="next" id="kNoteNext"' + (S.reduced ? "" : " disabled") + '>' + (trainee() ? "Done" : "Sign it") + '</button>', { back: true });
    typeNote(text);
  }
  function typeNote(text) {
    var out = S.el.querySelector("#kNoteT"), btn = S.el.querySelector("#kNoteNext"), my = ++S.gen;
    if (!out) return;
    if (S.reduced) { out.textContent = text; return; }
    var i = 0, ticks = 0;
    (function step() {
      if (!S || S.gen !== my) return;
      i = Math.min(text.length, i + 2 + (Math.random() < 0.3 ? 2 : 0));
      out.textContent = text.slice(0, i);
      if (text.charAt(i - 1) === "\n" || ++ticks % 18 === 0) hap("selection");
      if (i < text.length) S.tt = G.setTimeout(step, text.charAt(i - 1) === "\n" ? 180 : 18);
      else { if (btn) btn.disabled = false; hap("success"); }
    })();
  }

  /* ---------------- end ---------------- */
  function beatEnd() {
    var b = '<div class="k-end"><div class="k-chap">3:25 AM</div>' +
      '<h1 class="k-h">' + (trainee() ? "One night on call, in four taps." : "That was one night.") + '</h1>' +
      '<p class="k-p" style="font-size:1.125rem">' + (trainee() ? "Now set StewardMD up for where you are headed." : "A score, your local data, a dose and a note. Now set StewardMD up for your nights.") + '</p></div>';
    frame("end", b, '<button type="button" class="k-btn acc" data-k="done">Set up my workspace</button>');
  }

  function render() {
    if (!S) return;
    G.clearTimeout(S.tt); S.gen++;
    var b = S.beat;
    if (b === "call") beatCall(); else if (b === "pick") beatPick(); else if (b === "dose") beatDose(); else if (b === "note") beatNote(); else beatEnd();
  }
  function next() {
    var i = BEATS.indexOf(S.beat), n = BEATS[i + 1];
    track("ob2_case_beat", { step: String(i + 1) });
    go(n || "end");
  }
  function back() { var i = BEATS.indexOf(S.beat); if (i > 0) { hap("light"); go(BEATS[i - 1]); } }

  function onClick(e) {
    var t = e.target.closest ? e.target.closest("[data-k]") : null; if (!t || t.disabled) return;
    var k = t.getAttribute("data-k"), v = t.getAttribute("data-v");
    if (k === "skip") { track("ob2_case_skip", { step: String(BEATS.indexOf(S.beat) + 1) }); return end(true); }
    if (k === "done") { track("ob2_case_done", { drug: S.drug || undefined }); return end(false); }
    if (k === "back") return back();
    if (k === "next") { hap("medium"); return next(); }
    if (k === "sign") {
      var at = S.picked.indexOf(v); if (at > -1) S.picked.splice(at, 1); else S.picked.push(v);
      hap("selection");
      t.setAttribute("aria-pressed", at > -1 ? "false" : "true");
      var gb = S.el.querySelector('[data-k="grade"]'); if (gb) gb.disabled = !S.picked.length;
      return;
    }
    if (k === "grade") { S.graded = gradeSigns(S.picked); hap(S.graded.perfect ? "success" : "warning"); track("ob2_case_qsofa", { result: S.graded.perfect ? "right" : "partial" }); beatCall(); return; }
    if (k === "drug") {
      if (S.drug) return;
      S.drug = v; hap("heavy"); track("ob2_case_pick", { drug: v });
      if (S.bars === undefined) return loadBars().then(function () { if (S && S.beat === "pick") beatPick(); });
      return beatPick();
    }
  }
  function onKey(e) { if (e.key === "Escape" && S) { e.preventDefault(); track("ob2_case_skip", { step: String(BEATS.indexOf(S.beat) + 1) }); end(true); } }

  function end(skipped) {
    if (!S) return;
    var s = S; S = null;
    G.clearTimeout(s.tt);
    D.removeEventListener("keydown", onKey, true);
    var fin = function () { if (s.el.parentNode) s.el.parentNode.removeChild(s.el); };
    var F = G.SMD_FLOW, carried = false;
    try { if (F && F.on && F.on() && !s.reduced) { F.releaseEl(s.el); carried = true; } } catch (e) {}
    if (s.reduced) fin(); else if (carried) { s.el.style.transition = "opacity .12s ease"; s.el.style.opacity = "0"; G.setTimeout(fin, 130); } else { s.el.style.transition = "opacity .3s ease"; s.el.style.opacity = "0"; G.setTimeout(fin, 300); }
    s.resolve({ done: !skipped, skipped: !!skipped, drug: s.drug || null, qsofa: s.graded ? s.graded.perfect : null });
  }

  // The case's look (the k- classes) is shared with the persona demos (onboard-demos.js).
  function ensureCss() { if (!D.getElementById("smdCaseCss")) { var st = D.createElement("style"); st.id = "smdCaseCss"; st.textContent = CSS; D.head.appendChild(st); } }
  /* play({ role, state, track }) -> Promise<{ done, skipped, drug }> */
  function play(o) {
    o = o || {};
    if (S) return Promise.resolve({ done: false, skipped: true, busy: true });
    return new Promise(function (resolve) {
      ensureCss();
      var el = D.createElement("div"); el.id = "smdCase"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Example case");
      D.body.appendChild(el);
      S = { el: el, role: o.role || null, state: o.state || null, track: o.track || null, resolve: resolve, reduced: reduced(), beat: "call", picked: [], graded: null,
        drug: null, bars: undefined, scr: PATIENT.scr, gen: 0, tt: 0 };
      el.addEventListener("click", onClick);
      D.addEventListener("keydown", onKey, true);
      loadBars();
      render();
      try { if (G.SMD_FLOW) G.SMD_FLOW.land(el); } catch (e) {}   // the story's dots gather into this screen
    });
  }

  G.SMD_CASE = { css: ensureCss, abort: function () { if (S) end(true); }, play: play, playing: function () { return !!S; }, _pure: PURE, _s: function () { return S; } };
})(typeof window !== "undefined" ? window : this);
