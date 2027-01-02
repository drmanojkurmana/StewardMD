/* StewardMD onboarding story (onboard-story.js, owner 2026-11-28). window.SMD_STORY. ES5, no library.
   A short particle story before setup, in the spirit of Regain's onboarding and in StewardMD's voice: competence, not
   fear. One canvas of points morphs from shape to shape (a ward, clusters of decisions, a phone of scattered lookups,
   the StewardMD mark, a pill, a bug, a waveform). Haptics through SMD_HAPTICS mark each beat. Two tracks:
     "clinician"  after the welcome role picker (onboarding.js), then the guided tour.
     "prep"       on the first PrepNucleus open (prep.js), over the plan onboarding (prep-plan.js).
   Every number on screen is the user's own answer, arithmetic on it, or a sourced figure with its source shown
   (NEET-PG 2025: 2,30,114 appeared, NBEMS result notice, 19 Aug 2025; 52,244 PG seats for 2025 counselling after the
   NMC added 2,337, as reported by Careers360 on 20 Nov 2025). No timers, no offers, Skip after 3 s.
   Flag smd_onboard_story, default OFF: localStorage "1" or ?story=1 turns it on; "0" or ?story=0 off. Each track plays
   once per device (smd_story_seen_<track>); ?story=1 replays. Reduced motion: each scene is a still, crossfaded.
   First win (owner 2026-11-28: yes): after the clinician story (not after Skip) demoDose() opens the real renal dose
   tool (renal-dose.js) for piperacillin-tazobactam filled with that tool's own placeholder example (70 years, 60 kg,
   creatinine 2.0 mg/dL, male), under a banner that says it is an example and not a patient. Nothing is saved; the
   next open starts empty. Closing it resolves, and onboarding.js starts the tour.
   API: SMD_STORY.enabled(), seen(track), play(track) -> Promise<{ done, skipped, answers }>, demoDose() -> Promise.
   Pure helpers under node. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  /* ================= pure ================= */
  // Indian digit grouping: 230114 -> "2,30,114".
  function fmtIN(n) {
    n = Math.round(Number(n) || 0);
    var s = String(Math.abs(n)), last = s.slice(-3), rest = s.slice(0, -3);
    if (rest) last = "," + last;
    return (n < 0 ? "-" : "") + rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + last;
  }
  // Hours a day on the phone -> whole months a year (365 days, 30.4 days a month).
  function monthsFrom(hours) { return Math.round((Number(hours) || 0) * 365 / 24 / 30.4 * 10) / 10; }
  // A rate limiter for haptic ticks: returns true at most once per ms window.
  function limiter(ms) { var last = -1e9; return function (t) { if (t - last >= ms) { last = t; return true; } return false; }; }
  function rng(seed) { var x = (seed >>> 0) || 1; return function () { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
  // Pick n target points from an alpha mask (Uint8 alpha per pixel, width w, height h), sampling every step px.
  // Fewer filled pixels than n: points repeat (with a small jitter added by the caller). -> [[x, y], ...]
  function sampleMask(alpha, w, h, step, n, seed) {
    var cand = [], r = rng(seed || 7);
    for (var y = 0; y < h; y += step) for (var x = 0; x < w; x += step) if (alpha[y * w + x] > 128) cand.push([x, y]);
    if (!cand.length) return [];
    for (var i = cand.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = cand[i]; cand[i] = cand[j]; cand[j] = t; }
    var out = [];
    for (var k = 0; k < n; k++) out.push(cand[k % cand.length]);
    return out;
  }
  // The scene list of a track. answers: { patients, hours }. Each scene: { id, lines, shape, pal, hap (a haptic pattern
  // name, see PATTERNS), fx (the transition into it: "wave" default, "burst", "swirl", "rain"), ask?, hold?, cta?, src? }.
  var STATS = { prepAppeared: 230114, prepSeats: 52244, src: "NBEMS result notice (Aug 2025) and NMC seat matrix (Nov 2025)" };
  function tales() { try { return (G && G.SMD_TALES) || (NODE ? require("./onboard-tales.js") : null); } catch (e) { return null; } }
  function scenes(track, a) {
    a = a || {};
    if (/^[sf]_/.test(track || "")) { var T = tales(), tl = T && T.scenesFor(track); return tl || []; }
    if (track === "prep") {
      var h = a.hours || 3, mo = monthsFrom(h);
      return [
        { id: "crowd", lines: ["<em>" + fmtIN(STATS.prepAppeared) + "</em>\u00a0doctors sat NEET-PG 2025."], count: STATS.prepAppeared, shape: "crowd", pal: "night", hap: "land", fx: "rain", hold: 3400, src: "Reference: NBEMS result notice, Aug 2025" },
        { id: "seats", lines: ["<em>" + fmtIN(STATS.prepSeats) + "</em>\u00a0PG seats.", "Roughly one for every four or five."], shape: "seats", pal: "night", hap: "fall", hold: 3600, src: "Reference: NMC seat matrix for 2025 counselling" },
        { id: "phone", lines: ["How many hours a day does your phone take?"], shape: "phone", pal: "night", fx: "swirl", mascot: true, ask: { key: "hours", opts: [[1, "1 hour"], [3, "3 hours"], [5, "5 hours"], [7, "7 or more"]] } },
        { id: "months", lines: ["<em>" + h + (h === 1 ? " hour" : " hours") + "</em> a day is <em>" + mo + " months</em> a year.", "Time you can take back."], shape: "calendar", months: mo, pal: "amber", hap: "warn", hold: 3800 },
        { id: "turn", lines: ["PrepNucleus turns that time into practice."], shape: "logo-prep", pal: "prussian", hap: "bloom", fx: "burst", hold: 3000 },
        { id: "learn", lines: ["Lessons, questions and mocks for your exam."], shape: "book", pal: "prussian", hap: "tap", hold: 2500 },
        { id: "adapt", lines: ["Questions that adapt to what you miss."], shape: "target", pal: "prussian", hap: "tap", fx: "swirl", hold: 2500 },
        { id: "focus", lines: ["A focus timer that keeps distractions out."], shape: "lock", pal: "prussian", hap: "lock", hold: 2500 },
        { id: "plan", lines: ["A plan that counts down to your exam."], shape: "check", pal: "prussian", hap: "done", hold: 2500 },
        { id: "go", lines: ["Let's build your plan."], shape: "logo-prep", pal: "prussian", hap: "bloom", fx: "burst", cta: "Build my plan" }
      ];
    }
    if (track === "ob2") {
      // Onboarding v2 opener (owner 2026-12-04): a night call, then the role, then the playable case (onboard-case.js).
      return [
        { id: "t0312", lines: ["<em>3:12 AM.</em>", "Your phone lights up."], shape: "phone", pal: "ink", fx: "rain", hap: "scatter", hold: 2600 },
        { id: "call", lines: ["Ward 4, bed 14.", "Fever 39.2, BP 92/58, pulse 112."], shape: "wave", pal: "ink", hap: "heartbeat", hold: 3200 },
        { id: "bug", lines: ["Probably the urine.", "Which antibiotic, and how much?"], shape: "bug", pal: "ink", hap: "land", fx: "swirl", hold: 2800 },
        { id: "who", lines: ["First, who is taking the call?"], shape: "logo-smd", pal: "ink", fx: "burst",
          ask: { key: "role", opts: [["student", "MBBS student"], ["intern", "Intern"], ["resident", "PG resident"], ["consultant", "Consultant"], ["clinic", "Own clinic or OPD"]] } },
        { id: "go", lines: ["An example patient, not a real one.", "Four decisions. About a minute."], shape: "logo-smd", pal: "ink", hap: "bloom", cta: "Take the case" }
      ];
    }
    // Persona tracks (owner 2026-12-04: "first ask who they are, then onboard accordingly"). The role and specialty are
    // asked first (onboard-v2.js, onboard-persona.js), so each track is short: the persona's own moment, then its demo.
    var P_CASE = [
      { id: "t0312", lines: ["<em>3:12 AM.</em>", "Your phone lights up."], shape: "phone", pal: "ink", fx: "rain", hap: "scatter", hold: 2600 },
      { id: "call", lines: ["Ward 4, bed 14.", "Fever 39.2, BP 92/58, pulse 112."], shape: "wave", pal: "ink", hap: "heartbeat", hold: 3000 },
      { id: "bug", lines: ["Probably the urine.", "Which antibiotic, and how much?"], shape: "bug", pal: "ink", hap: "land", fx: "swirl", hold: 2800 },
      { id: "go", lines: ["An example patient, not a real one.", "Four decisions. About a minute."], shape: "logo-smd", pal: "ink", hap: "bloom", fx: "burst", cta: "Take the case" }
    ];
    var PT = {
      p_case: P_CASE,
      p_intern: [
        { id: "both", lines: ["NEET-PG by day.", "Night duty by night."], shape: "book", pal: "ink", fx: "rain", hap: "land", hold: 2600 },
        { id: "t0312", lines: ["<em>3:12 AM.</em> Ward 4, bed 14.", "Fever 39.2, BP 92/58."], shape: "wave", pal: "ink", hap: "heartbeat", hold: 2800 },
        { id: "first", lines: ["Your senior is ten minutes away.", "What you do now matters."], shape: "clipboard", pal: "ink", hap: "land", fx: "swirl", hold: 2800 },
        { id: "go", lines: ["An example patient, not a real one.", "Spot it, act, hand over. About a minute."], shape: "logo-smd", pal: "ink", hap: "bloom", fx: "burst", cta: "Take the call" }
      ],
      p_student: [
        { id: "crowd", lines: ["<em>" + fmtIN(STATS.prepAppeared) + "</em>\u00a0doctors sat NEET-PG 2025."], count: STATS.prepAppeared, shape: "crowd", pal: "ink", hap: "land", fx: "rain", hold: 3200, src: "Reference: NBEMS result notice, Aug 2025" },
        { id: "miss", lines: ["The marks are in the questions", "you keep getting wrong."], shape: "target", pal: "ink", hap: "tap", fx: "swirl", hold: 2800 },
        { id: "do", lines: ["Learn it by doing.", "Not by reading it twice."], shape: "cap", pal: "ink", hap: "bloom", hold: 2600 },
        { id: "go", lines: ["One question and one clinical skill.", "About a minute."], shape: "logo-smd", pal: "ink", hap: "bloom", fx: "burst", cta: "Start" }
      ],
      p_mo: [
        { id: "cas", lines: ["<em>Sunday, 11 PM.</em> Casualty.", "Five patients on the triage bench."], shape: "ward", wardN: 5, pal: "ink", fx: "rain", hap: "land", hold: 1 },
        { id: "mix", lines: ["A road accident. A snakebite.", "A fever with low BP."], shape: "target", pal: "ink", hap: "tap", fx: "swirl", hold: 1 },
        { id: "do", lines: ["An MLC to write, an antibiotic to choose,", "a referral to make. You are the only doctor."], shape: "clipboard", pal: "ink", hap: "tap", hold: 1 },
        { id: "go", lines: ["An example patient, not a real one.", "The fever first. About a minute."], shape: "logo-smd", pal: "ink", hap: "bloom", fx: "burst", cta: "Take the case" }
      ],
      p_surgery: [
        { id: "ot", lines: ["<em>10:40 AM.</em> OT 2.", "Laparoscopic appendicectomy."], shape: "scalpel", pal: "ink", fx: "rain", hap: "land", hold: 2800 },
        { id: "steps", lines: ["The time-out. The antibiotic.", "The note, after a long list."], shape: "clipboard", pal: "ink", hap: "tap", fx: "swirl", hold: 3000 },
        { id: "maik", lines: ["SURGx keeps the checklist.", "MaiK writes the note you speak."], shape: "bubble", pal: "ink", hap: "tap", hold: 2800 },
        { id: "go", lines: ["An example case, not a real one.", "Three steps. About a minute."], shape: "logo-smd", pal: "ink", hap: "bloom", fx: "burst", cta: "Scrub in" }
      ],
      p_eye: [
        { id: "fundus", lines: ["A fundus photo from the OPD.", "What do you see?"], shape: "eye", pal: "ink", fx: "rain", hap: "land", hold: 2800 },
        { id: "grade", lines: ["Every lesion has a name.", "Together they make a grade."], shape: "target", pal: "ink", hap: "tap", fx: "swirl", hold: 2800 },
        { id: "go", lines: ["A real photo, published for teaching.", "Two decisions. About a minute."], shape: "logo-smd", pal: "ink", hap: "bloom", fx: "burst", cta: "Read the fundus" }
      ],
      p_anaes: [
        { id: "ot", lines: ["<em>9:40 AM.</em> OT 3.", "Spinal for an emergency caesarean."], shape: "baby", pal: "ink", fx: "rain", hap: "land", hold: 2800 },
        { id: "icu", lines: ["<em>2:10 PM.</em> ICU, bed 3.", "ARDS. Intubated an hour ago."], shape: "lungs", pal: "ink", hap: "heartbeat", fx: "swirl", hold: 2800 },
        { id: "go", lines: ["Example patients, not real ones.", "The OT, then the ventilator. About a minute."], shape: "logo-smd", pal: "ink", hap: "bloom", fx: "burst", cta: "Start" }
      ],
      p_obg: [
        { id: "lr", lines: ["<em>1:05 AM.</em> Labour room.", "The CTG has changed."], shape: "ctg", pal: "ink", fx: "rain", hap: "heartbeat", hold: 2800 },
        { id: "baby", lines: ["Is this baby coping?", "The trace has the answer."], shape: "baby", pal: "ink", hap: "tap", fx: "swirl", hold: 2800 },
        { id: "go", lines: ["An example trace, drawn for teaching.", "Three reads and one bleed. About a minute."], shape: "logo-smd", pal: "ink", hap: "bloom", fx: "burst", cta: "Read the CTG" }
      ],
      p_paeds: [
        { id: "kid", lines: ["A 14 kg child with fever.", "Paracetamol, by weight."], shape: "baby", pal: "ink", fx: "rain", hap: "land", hold: 2800 },
        { id: "two", lines: ["One dose.", "Two syrups on the shelf."], shape: "pill", pal: "ink", hap: "tap", fx: "swirl", hold: 2600 },
        { id: "go", lines: ["An example child, not a real one.", "Three steps. About a minute."], shape: "logo-smd", pal: "ink", hap: "bloom", fx: "burst", cta: "Get the dose right" }
      ],
      p_clinic: [
        { id: "opd", lines: ["<em>9:00 AM.</em>", "Forty patients in the waiting room."], shape: "ward", wardN: 40, pal: "ink", fx: "rain", hap: "land", hold: 2800 },
        { id: "rx", lines: ["Each needs a prescription,", "and a reason to come back."], shape: "clipboard", pal: "ink", hap: "tap", fx: "swirl", hold: 2800 },
        { id: "go", lines: ["Example patients, not real ones.", "Three steps. About a minute."], shape: "logo-smd", pal: "ink", hap: "bloom", fx: "burst", cta: "Open the OPD" }
      ]
    };
    if (PT[track]) return PT[track];
    var n = a.patients || 25, d = n * 4;
    return [
      { id: "ward", lines: ["Every shift starts with patients.", "How many do you see on a typical day?"], shape: "ward", wardN: 40, pal: "night", fx: "rain", ask: { key: "patients", opts: [[10, "About 10"], [25, "About 25"], [50, "About 50"], [100, "100 or more"]] } },
      { id: "ward2", lines: ["<em>" + n + "</em> patients today."], shape: "ward", wardN: n, pal: "night", hap: "land", hold: 2400 },
      { id: "decide", lines: ["At four decisions each, that is <em>" + fmtIN(d) + "</em>.", "Doses, interactions, antibiotics, renal adjustments, scores."], count: d, shape: "clusters", wardN: n, pal: "night", hap: "land", hold: 3800 },
      { id: "hunt", lines: ["Most of them get looked up.", "Across apps, books and memory."], shape: "phone", pal: "grey", hap: "scatter", fx: "burst", hold: 3200 },
      { id: "turn", lines: ["One place for all of them."], shape: "logo-smd", pal: "teal", hap: "bloom", fx: "swirl", hold: 2800 },
      { id: "dose", lines: ["Doses, adjusted for the kidney."], shape: "pill", pal: "teal", hap: "tap", hold: 2400 },
      { id: "abx", lines: ["Antibiotics, from your hospital's own antibiogram."], shape: "bug", pal: "teal", hap: "tap", hold: 2500 },
      { id: "icu", lines: ["ICU, Code Blue and the ward, on one screen."], shape: "wave", pal: "teal", hap: "heartbeat", hold: 2800 },
      { id: "maik", lines: ["Stuck on a case? Ask MaiK, the clinical assistant."], shape: "bubble", pal: "teal", hap: "tap", hold: 2600 },
      { id: "go", lines: ["Try one now, on an example patient."], shape: "logo-smd", pal: "teal", hap: "bloom", fx: "burst", cta: "Try a renal dose" }
    ];
  }
  // Haptic patterns: [[SMD_HAPTICS kind, ms after the shape lands], ...]. Short, few, never a continuous buzz.
  var SWARM_HOLD = 140, SWARM_SPREAD = 520;   /* owner: 30-40% slower than the first cut, not slower */   // ms the cloud buzzes before dots start landing; the landing wave's length
  var PATTERNS = {
    tap: [["medium", 0]], land: [["heavy", 0]], warn: [["warning", 0]], done: [["success", 0]],
    lock: [["medium", 0], ["heavy", 120]],
    bloom: [["heavy", 0], ["light", 120], ["success", 300]],
    heartbeat: [["heavy", 0], ["light", 150], ["heavy", 950], ["light", 1100]],
    scatter: [["medium", 0], ["medium", 60], ["medium", 130], ["heavy", 210], ["warning", 320]],
    fall: [["medium", 0], ["medium", 110], ["medium", 240], ["heavy", 400], ["heavy", 600]],
    // The swarm forming (owner 2026-12-05: "strong haptics as per swarm formation"): a buzz that tightens and strengthens
    // as the dots converge on the shape, ending on a hard lock as it lands. Timed to retarget's centre-out wave.
    swarm: [["medium", 0], ["medium", 110], ["medium", 210], ["heavy", 300], ["medium", 380], ["heavy", 450], ["heavy", 510], ["heavy", 565],
      ["heavy", 615], ["heavy", 665], ["heavy", 720], ["heavy", 800], ["heavy", 950]]
  };
  // The count-up tick interval: slow at first, faster as it nears the number (a crescendo), in ms.
  function tickGap(f) { return Math.round(150 - 100 * Math.max(0, Math.min(1, f))); }
  function isTrack(t) { return t === "prep" || t === "ob2" || t === "clinician" || (/^[sf]_[a-z_]+$/.test(t || "") && scenes(t).length > 0) || (/^p_[a-z]+$/.test(t || "") && scenes(t).length > 0 && scenes(t)[0].id !== "ward"); }
  var PURE = { isTrack: isTrack, PATTERNS: PATTERNS, tickGap: tickGap, fmtIN: fmtIN, monthsFrom: monthsFrom, limiter: limiter, sampleMask: sampleMask, scenes: scenes, STATS: STATS };
  if (NODE) { module.exports = PURE; return; }

  /* ================= app ================= */
  /* Craft notes (owner 2026-11-28: "more graphics, more motion, more premium with haptics, best practices"):
     - Layers, back to front: the background colour (crossfades per scene), a soft glow in the scene's accent that
       breathes, the particle canvas (motion trails, a halo on accent points), the text, the controls.
     - Motion: every morph is a spring with a staggered start (a wave from the centre), and some scenes enter with a
       burst, a swirl or a rain of points. Points breathe a little at rest. Numbers count up and land with a pop.
       Words rise in one by one, from a blur to sharp.
     - Touch: the points flow away from a finger (a light tick as you sweep), and nothing advances by itself: each scene
       waits for its Next button (owner, 2026-12-04: "remove auto timer, let the user click"); arrow keys still work. Buttons are 44 px or more.
     - Haptics: one short pattern per scene (PATTERNS), timed to the shape landing; a crescendo of ticks under a count.
       All through SMD_HAPTICS, so the user's haptics setting applies.
     - Budget: device pixel ratio capped at 2; the point count halves when frames run slow; drawing and timers stop
       while the app is in the background. Reduced motion: still frames, no trails, no burst, text without blur. */
  var D = G.document;
  function enabled() {
    try {
      var q = (G.location.search.match(/[?&]story=([^&]+)/) || [])[1];
      if (q != null) return q === "1" || q === "on" || q === "true";
      return G.localStorage.getItem("smd_onboard_story") === "1";
    } catch (e) { return false; }
  }
  function forced() { try { return /[?&]story=1\b/.test(G.location.search); } catch (e) { return false; } }
  function seen(track) { if (forced()) return false; try { return G.localStorage.getItem("smd_story_seen_" + track) === "1"; } catch (e) { return false; } }
  function markSeen(track) { try { G.localStorage.setItem("smd_story_seen_" + track, "1"); } catch (e) {} }
  function reduced() { try { return G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
  function hap(k) { try { var h = G.SMD_HAPTICS; if (h && h[k]) h[k](); } catch (e) {} }

  // Palettes: background, glow, point colours [main, accent, dim].
  var PAL = {
    night: { bg: "#0b1016", glow: "rgba(120,150,190,.20)", c: ["#e9eef3", "#efc07b", "#3a4552"] },
    grey: { bg: "#0f1317", glow: "rgba(120,130,140,.12)", c: ["#7b8794", "#9aa5b1", "#2b333c"] },
    amber: { bg: "#17120a", glow: "rgba(239,192,123,.24)", c: ["#efc07b", "#f6d7a6", "#4a3d2c"] },
    teal: { bg: "#06231f", glow: "rgba(79,209,191,.26)", c: ["#e6f4f1", "#4fd1bf", "#1d4a44"] },
    prussian: { bg: "#0f2240", glow: "rgba(239,192,123,.20)", c: ["#f5f3ee", "#efc07b", "#2a3d63"] },
    ink: { bg: "#0a0a0a", glow: "rgba(0,0,0,0)", c: ["#f2f2f0", "#1f9e8a", "#2a2a2a"] },
    // The same look on a light phone (owner, 2026-12-04: "old version without colors but light and dark backgrounds").
    paper: { bg: "#f6f5f2", glow: "rgba(0,0,0,0)", c: ["#141414", "#075c50", "#d6d3cc"] }
  };
  function palOf(name) { return (S && S.light && name === "ink") ? PAL.paper : (PAL[name] || PAL.night); }

  var F = "-apple-system,BlinkMacSystemFont,'SF Pro Display','Segoe UI',Roboto,sans-serif";
  var CSS = "#smdStory{position:fixed;inset:0;z-index:2147482000;display:flex;flex-direction:column;color:#f5f3ee;background:#0b1016;transition:background-color .9s ease;font-family:" + F + ";-webkit-user-select:none;user-select:none;touch-action:none;-webkit-tap-highlight-color:transparent;overflow:hidden}" +
    "#smdStory .ss-glow{position:absolute;left:50%;top:53%;width:140vmin;height:140vmin;margin:-70vmin 0 0 -70vmin;border-radius:50%;background:radial-gradient(closest-side,var(--ss-glow,rgba(120,150,190,.2)),transparent 70%);transition:background .9s ease,transform 1.2s cubic-bezier(.23,1,.32,1);animation:ss-breathe 6s ease-in-out infinite;pointer-events:none}" +
    "#smdStory .ss-glow.kick{transform:scale(1.18)}" +
    "@keyframes ss-breathe{50%{opacity:.72}}" +
    "#smdStory canvas{position:absolute;inset:0;width:100%;height:100%}" +
    "#smdStory .ss-top{position:relative;display:flex;flex-direction:column;gap:10px;padding:calc(env(safe-area-inset-top,0px) + 10px) 14px 0}" +
    "#smdStory .ss-bars{display:flex;gap:4px}#smdStory .ss-bars i{flex:1 1 0;height:3px;border-radius:2px;background:rgba(255,255,255,.22);overflow:hidden}" +
    "#smdStory .ss-bars b{display:block;height:100%;width:0;background:rgba(255,255,255,.92);border-radius:2px}#smdStory .ss-bars i.past b{width:100%}" +
    "#smdStory .ss-bars i.now b{animation:ss-fill var(--ss-d,3s) linear forwards}#smdStory .ss-bars i.now.wait b{animation:none;width:100%;opacity:.55}" +
    "#smdStory.paused .ss-bars i.now b{animation-play-state:paused}" +
    "@keyframes ss-fill{from{width:0}to{width:100%}}" +
    "#smdStory .ss-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px}" +
    "#smdStory .ss-skip{min-height:44px;padding:0 16px;border:0;border-radius:22px;background:rgba(255,255,255,.1);color:inherit;font:600 15px/1 " + F + ";opacity:0;pointer-events:none;transition:opacity .4s ease}" +
    "#smdStory .ss-skip.on{opacity:1;pointer-events:auto}" +
    "#smdStory .ss-text{position:relative;padding:6px 28px 0;text-align:center;min-height:124px;pointer-events:none}" +
    "#smdStory .ss-l{margin:0 auto 8px;max-width:30ch;font:700 clamp(22px,6.2vw,28px)/1.26 " + F + ";letter-spacing:-.018em}" +
    "#smdStory .ss-l + .ss-l{font-weight:500;font-size:clamp(16px,4.4vw,19px);letter-spacing:-.005em;color:rgba(245,243,238,.72)}" +
    "#smdStory .ss-w{display:inline-block;opacity:0;transform:translateY(10px);filter:blur(6px);transition:opacity .5s ease,transform .7s cubic-bezier(.23,1,.32,1),filter .6s ease;transition-delay:calc(var(--i,0) * 45ms + var(--l,0ms))}" +
    "#smdStory .ss-in .ss-w{opacity:1;transform:none;filter:none}" +
    "#smdStory .ss-l em{font-style:normal;color:var(--ss-acc,#efc07b);font-variant-numeric:tabular-nums;display:inline-block}" +
    "#smdStory .ss-l em.pop{animation:ss-pop .5s cubic-bezier(.34,1.56,.64,1)}@keyframes ss-pop{40%{transform:scale(1.14)}}" +
    "#smdStory .ss-fill{flex:1 1 auto}" +
    "#smdStory .ss-bot{position:relative;display:flex;flex-direction:column;gap:12px;padding:0 20px calc(env(safe-area-inset-bottom,0px) + 22px)}" +
    "#smdStory .ss-src{margin:0;text-align:center;font-size:12px;color:rgba(245,243,238,.55);pointer-events:none}" +
    "#smdStory .ss-mascot{position:relative;height:112px;display:flex;justify-content:center;pointer-events:none}" +
    "#smdStory .ss-mascot .pnm{position:relative !important;inset:auto !important;right:auto !important;bottom:auto !important;transform:scale(1.15)}" +
    "#smdStory .ss-mascot .pnm-tab{display:none}" +
    "#smdStory .ss-opts{display:grid;grid-template-columns:1fr 1fr;gap:10px}" +
    "#smdStory .ss-opt{min-height:54px;border-radius:16px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);color:inherit;font:600 16px/1.2 " + F + ";opacity:0;transform:translateY(14px);transition:opacity .45s ease,transform .6s cubic-bezier(.23,1,.32,1),background-color .2s ease}" +
    "#smdStory .ss-in .ss-opt{opacity:1;transform:none}" +
    "#smdStory .ss-opt:active{transform:scale(.96)}#smdStory .ss-opt.on{background:#f5f3ee;color:#0b1016;border-color:#f5f3ee}" +
    "#smdStory .ss-cta{position:relative;overflow:hidden;min-height:58px;border:0;border-radius:18px;background:#f5f3ee;color:#0b1016;font:700 17px/1 " + F + ";opacity:0;transform:translateY(14px) scale(.98);transition:opacity .5s ease .5s,transform .7s cubic-bezier(.23,1,.32,1) .5s}" +
    "#smdStory .ss-in .ss-cta{opacity:1;transform:none}#smdStory .ss-cta:active{transform:scale(.97)}" +
    "#smdStory .ss-cta::after{content:'';position:absolute;top:0;bottom:0;width:40%;left:-60%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.65),transparent);animation:ss-sheen 2.8s ease-in-out 1.4s infinite}" +
    "@keyframes ss-sheen{0%{left:-60%}45%,100%{left:130%}}" +
    "#smdStory :not(input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]):focus-visible{outline:2px solid #efc07b;outline-offset:2px}#smdStory .ss-l:focus{outline:none}" +
    "#smdStory .ss-hint{margin:0;font-size:12px;color:rgba(245,243,238,.45);pointer-events:none;transition:opacity .6s ease}" +
    // The onboarding opener: owner palette, no glow, no sheen, no frosted glass; the fifth option spans the row.
    "#smdStory.ss-ob2 .ss-glow,#smdStory.ss-ob2 .ss-cta::after{display:none}#smdStory.ss-ob2 .ss-opt{-webkit-backdrop-filter:none;backdrop-filter:none;background:#141414;border-color:rgba(255,255,255,.12)}" +
    "#smdStory.ss-ob2 .ss-opt:last-child:nth-child(odd){grid-column:1/-1}#smdStory.ss-ob2 .ss-opt.on{background:#f2f2f0;color:#0a0a0a}#smdStory.ss-ob2 :not(input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]):focus-visible{outline-color:#1f9e8a}" +
    "#smdStory.ss-pairmode .ss-skip{display:none}" +
    // Light phone: the same black-and-white look, inverted.
    "#smdStory.ss-light{color:#141414}#smdStory.ss-light .ss-bars i{background:rgba(0,0,0,.14)}#smdStory.ss-light .ss-bars b{background:#141414}" +
    "#smdStory.ss-light .ss-l + .ss-l{color:rgba(20,20,20,.66)}#smdStory.ss-light .ss-l em{color:#075c50}#smdStory.ss-light .ss-src,#smdStory.ss-light .ss-hint{color:rgba(20,20,20,.5)}" +
    "#smdStory.ss-light .ss-skip{background:rgba(0,0,0,.06)}" +
    "#smdStory.ss-light .ss-cta{background:#141414;color:#f6f5f2}#smdStory.ss-light :not(input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]):focus-visible{outline-color:#075c50}" +
    "@media (prefers-reduced-motion:reduce){#smdStory,#smdStory .ss-w,#smdStory .ss-opt,#smdStory .ss-cta,#smdStory .ss-glow{transition:none;animation:none}#smdStory .ss-w{filter:none;transform:none}#smdStory .ss-cta::after{display:none}}";

  var S = null; // the running story

  /* ---------- shapes: draw on an offscreen canvas, sample the alpha ---------- */
  var IMG = {};
  function loadImg(src) {
    if (IMG[src]) return IMG[src];
    IMG[src] = new Promise(function (res) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = function () { res(null); }; i.src = src; });
    return IMG[src];
  }
  // Region the shape lives in (CSS px): between the text and the buttons.
  function region(W, H) { var top = H * 0.30, bot = H * 0.76, size = Math.min(W * 0.84, bot - top); return { cx: W / 2, cy: (top + bot) / 2, s: size }; }
  function roundRect(x, l, t, w, h, r) { x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath(); }

  /* More shapes, one or two per specialty and tool story (owner, 2026-12-04: "the surgery knife from dots ... do the
     same with every story, create a related one"). Each draws white on the offscreen canvas; points sample it. */
  var PI2 = Math.PI * 2;
  function poly(x, pts, close) { x.beginPath(); x.moveTo(pts[0][0], pts[0][1]); for (var k = 1; k < pts.length; k++) x.lineTo(pts[k][0], pts[k][1]); if (close) x.closePath(); }
  var EXTRA = {
    flame: function (x, cx, cy, s) {
      x.beginPath(); x.moveTo(cx, cy - s * .46);
      x.bezierCurveTo(cx + s * .12, cy - s * .26, cx + s * .36, cy - s * .12, cx + s * .3, cy + s * .16);
      x.bezierCurveTo(cx + s * .26, cy + s * .38, cx + s * .1, cy + s * .46, cx, cy + s * .46);
      x.bezierCurveTo(cx - s * .1, cy + s * .46, cx - s * .3, cy + s * .38, cx - s * .32, cy + s * .14);
      x.bezierCurveTo(cx - s * .34, cy - s * .04, cx - s * .2, cy - s * .12, cx - s * .14, cy - s * .26);
      x.bezierCurveTo(cx - s * .08, cy - s * .1, cx - s * .04, cy - s * .2, cx, cy - s * .46); x.fill();
      // the inner tongue, cut out so the flame reads in points
      x.save(); x.globalCompositeOperation = "destination-out"; x.beginPath(); x.moveTo(cx, cy - s * .02);
      x.bezierCurveTo(cx + s * .14, cy + s * .1, cx + s * .14, cy + s * .3, cx, cy + s * .34);
      x.bezierCurveTo(cx - s * .14, cy + s * .3, cx - s * .12, cy + s * .14, cx, cy - s * .02); x.fill(); x.restore();
    },
    thermo: function (x, cx, cy, s, dot) {
      x.lineWidth = 8; roundRect(x, cx - s * .075, cy - s * .44, s * .15, s * .66, s * .075); x.stroke();
      dot(cx, cy + s * .3, s * .14); x.fillRect(cx - s * .035, cy - s * .12, s * .07, s * .4);
      x.lineWidth = 5; for (var k = 0; k < 5; k++) { var ty = cy - s * .36 + k * s * .1; x.beginPath(); x.moveTo(cx + s * .12, ty); x.lineTo(cx + s * (k % 2 ? .18 : .22), ty); x.stroke(); }
    },
    syringe: function (x, cx, cy, s) {
      x.save(); x.translate(cx, cy); x.rotate(-0.75); x.lineWidth = 8;
      roundRect(x, -s * .3, -s * .09, s * .5, s * .18, 10); x.stroke(); x.fillRect(-s * .3, -s * .09, s * .26, s * .18);
      x.fillRect(-s * .46, -s * .025, s * .17, s * .05); x.fillRect(-s * .48, -s * .11, s * .04, s * .22);
      x.fillRect(s * .2, -s * .04, s * .06, s * .08); x.lineWidth = 4; x.beginPath(); x.moveTo(s * .26, 0); x.lineTo(s * .48, 0); x.stroke();
      x.lineWidth = 4; for (var k = 1; k < 5; k++) { x.beginPath(); x.moveTo(-s * .3 + k * s * .1, -s * .09); x.lineTo(-s * .3 + k * s * .1, -s * .02); x.stroke(); }
      x.restore();
    },
    monitor: function (x, cx, cy, s) {
      x.lineWidth = 8; roundRect(x, cx - s * .44, cy - s * .32, s * .88, s * .56, 22); x.stroke();
      x.lineWidth = 7; var L = cx - s * .36; poly(x, [[L, cy], [L + s * .18, cy], [L + s * .24, cy - s * .06], [L + s * .3, cy], [L + s * .34, cy + s * .05], [L + s * .4, cy - s * .22], [L + s * .46, cy + s * .14], [L + s * .5, cy], [L + s * .72, cy]]); x.stroke();
      x.fillRect(cx - s * .04, cy + s * .24, s * .08, s * .1); roundRect(x, cx - s * .2, cy + s * .33, s * .4, s * .06, 8); x.fill();
    },
    microscope: function (x, cx, cy, s) {
      x.lineWidth = 10; roundRect(x, cx - s * .3, cy + s * .34, s * .6, s * .08, 8); x.fill();
      x.beginPath(); x.arc(cx + s * .06, cy + s * .02, s * .28, -Math.PI * .45, Math.PI * .5); x.stroke();
      x.save(); x.translate(cx - s * .06, cy - s * .18); x.rotate(-0.5); roundRect(x, -s * .07, -s * .26, s * .14, s * .42, 10); x.fill(); x.restore();
      x.fillRect(cx - s * .28, cy + s * .08, s * .36, s * .05); x.fillRect(cx + s * .04, cy + s * .26, s * .06, s * .1);
    },
    petri: function (x, cx, cy, s, dot) {
      x.lineWidth = 9; x.beginPath(); x.arc(cx, cy, s * .4, 0, PI2); x.stroke(); x.lineWidth = 4; x.beginPath(); x.arc(cx, cy, s * .34, 0, PI2); x.stroke();
      var r = rng(29); for (var k = 0; k < 26; k++) { var a = r() * PI2, d = Math.sqrt(r()) * s * .28; dot(cx + Math.cos(a) * d, cy + Math.sin(a) * d, s * (.015 + r() * .035)); }
    },
    venn: function (x, cx, cy, s) {
      x.lineWidth = 9; x.beginPath(); x.arc(cx - s * .14, cy, s * .27, 0, PI2); x.stroke(); x.beginPath(); x.arc(cx + s * .14, cy, s * .27, 0, PI2); x.stroke();
      x.save(); x.beginPath(); x.arc(cx - s * .14, cy, s * .27, 0, PI2); x.clip(); x.beginPath(); x.arc(cx + s * .14, cy, s * .27, 0, PI2); x.fill(); x.restore();
    },
    strip: function (x, cx, cy, s, dot) {
      x.save(); x.translate(cx, cy); x.rotate(-0.25); x.lineWidth = 8; roundRect(x, -s * .42, -s * .24, s * .84, s * .48, 24); x.stroke();
      for (var k = 0; k < 8; k++) { var bx = -s * .3 + (k % 4) * s * .2, by = k < 4 ? -s * .1 : s * .1; if (k === 5) { x.lineWidth = 4; x.beginPath(); x.arc(bx, by, s * .065, 0, PI2); x.stroke(); } else dot(bx, by, s * .065); }
      x.restore();
    },
    spine: function (x, cx, cy, s) {
      for (var k = 0; k < 7; k++) { var t = k / 6, vy = cy - s * .42 + k * s * .135, vx = cx + Math.sin(t * Math.PI * 1.4) * s * .06, w = s * (.16 + t * .1); roundRect(x, vx - w / 2, vy, w, s * .1, 10); x.fill(); x.fillRect(vx - w / 2 - s * .07, vy + s * .035, s * .07, s * .03); x.fillRect(vx + w / 2, vy + s * .035, s * .07, s * .03); }
    },
    dna: function (x, cx, cy, s) {
      x.lineWidth = 8; for (var ph = 0; ph < 2; ph++) { x.beginPath(); for (var k = 0; k <= 60; k++) { var t = k / 60, yy = cy - s * .44 + t * s * .88, xx = cx + Math.sin(t * Math.PI * 3 + ph * Math.PI) * s * .2; if (k) x.lineTo(xx, yy); else x.moveTo(xx, yy); } x.stroke(); }
      x.lineWidth = 5; for (k = 1; k < 12; k++) { var t2 = k / 12, y2 = cy - s * .44 + t2 * s * .88, a1 = Math.sin(t2 * Math.PI * 3) * s * .2; x.beginPath(); x.moveTo(cx + a1, y2); x.lineTo(cx - a1, y2); x.stroke(); }
    },
    scales: function (x, cx, cy, s) {
      x.lineWidth = 8; x.beginPath(); x.moveTo(cx, cy - s * .38); x.lineTo(cx, cy + s * .34); x.moveTo(cx - s * .38, cy - s * .26); x.lineTo(cx + s * .38, cy - s * .26); x.stroke();
      roundRect(x, cx - s * .18, cy + s * .32, s * .36, s * .07, 8); x.fill();
      for (var sd = -1; sd <= 1; sd += 2) { var px = cx + sd * s * .34; x.lineWidth = 4; x.beginPath(); x.moveTo(px, cy - s * .26); x.lineTo(px - s * .11, cy + s * .02); x.moveTo(px, cy - s * .26); x.lineTo(px + s * .11, cy + s * .02); x.stroke(); x.beginPath(); x.arc(px, cy + s * .02, s * .13, 0, Math.PI); x.fill(); }
      x.beginPath(); x.arc(cx, cy - s * .4, s * .04, 0, PI2); x.fill();
    },
    cert: function (x, cx, cy, s, dot) {
      x.lineWidth = 8; roundRect(x, cx - s * .32, cy - s * .4, s * .64, s * .8, 16); x.stroke();
      x.lineWidth = 6; for (var k = 0; k < 4; k++) { x.beginPath(); x.moveTo(cx - s * .2, cy - s * .24 + k * s * .1); x.lineTo(cx + s * (k === 3 ? .02 : .2), cy - s * .24 + k * s * .1); x.stroke(); }
      dot(cx + s * .12, cy + s * .2, s * .1); poly(x, [[cx + s * .06, cy + s * .26], [cx + s * .03, cy + s * .42], [cx + s * .1, cy + s * .37], [cx + s * .12, cy + s * .3]], true); x.fill();
    },
    house: function (x, cx, cy, s) {
      x.lineWidth = 9; poly(x, [[cx - s * .44, cy - s * .02], [cx, cy - s * .4], [cx + s * .44, cy - s * .02]]); x.stroke();
      x.beginPath(); x.moveTo(cx - s * .32, cy - s * .1); x.lineTo(cx - s * .32, cy + s * .36); x.lineTo(cx + s * .32, cy + s * .36); x.lineTo(cx + s * .32, cy - s * .1); x.stroke();
      roundRect(x, cx - s * .08, cy + s * .1, s * .16, s * .26, 6); x.fill(); x.fillRect(cx - s * .035, cy - s * .06, s * .07, s * .07 * 3); x.fillRect(cx - s * .1, cy - s * .005 - s * .07, s * .2, s * .07);
    },
    hand: function (x, cx, cy, s) {
      roundRect(x, cx - s * .2, cy - s * .06, s * .4, s * .42, s * .14); x.fill();
      for (var k = 0; k < 4; k++) { var fx = cx - s * .18 + k * s * .12, fh = s * [.28, .34, .32, .25][k]; roundRect(x, fx - s * .045, cy - s * .06 - fh, s * .09, fh + s * .06, s * .045); x.fill(); }
      x.save(); x.translate(cx - s * .22, cy + s * .12); x.rotate(-0.8); roundRect(x, -s * .045, -s * .24, s * .09, s * .26, s * .045); x.fill(); x.restore();
    },
    ear: function (x, cx, cy, s) {
      x.lineWidth = s * .07; x.beginPath(); x.moveTo(cx - s * .16, cy - s * .12); x.bezierCurveTo(cx - s * .16, cy - s * .48, cx + s * .3, cy - s * .48, cx + s * .26, cy - s * .08); x.bezierCurveTo(cx + s * .24, cy + s * .14, cx + s * .04, cy + s * .12, cx + s * .02, cy + s * .32); x.bezierCurveTo(cx, cy + s * .44, cx - s * .16, cy + s * .44, cx - s * .18, cy + s * .32); x.stroke();
      x.lineWidth = s * .045; x.beginPath(); x.moveTo(cx - s * .04, cy - s * .08); x.bezierCurveTo(cx - s * .02, cy - s * .26, cx + s * .16, cy - s * .24, cx + s * .12, cy - s * .06); x.bezierCurveTo(cx + s * .1, cy + s * .04, cx, cy, cx + s * .02, cy + s * .1); x.stroke();
    },
    sound: function (x, cx, cy, s, dot) {
      dot(cx - s * .3, cy, s * .07); x.lineWidth = 8; for (var k = 1; k <= 4; k++) { x.beginPath(); x.arc(cx - s * .3, cy, s * .17 * k, -0.7, 0.7); x.stroke(); }
    },
    inhaler: function (x, cx, cy, s) {
      x.save(); x.translate(cx, cy); x.rotate(0.12); roundRect(x, -s * .11, -s * .44, s * .22, s * .5, 18); x.fill();
      x.lineWidth = 9; roundRect(x, -s * .16, -s * .06, s * .32, s * .4, 20); x.stroke(); roundRect(x, -s * .38, s * .16, s * .3, s * .18, 12); x.stroke(); x.restore();
    },
    hourglass: function (x, cx, cy, s, dot) {
      x.lineWidth = 8; poly(x, [[cx - s * .26, cy - s * .38], [cx + s * .26, cy - s * .38], [cx + s * .03, cy], [cx + s * .26, cy + s * .38], [cx - s * .26, cy + s * .38], [cx - s * .03, cy]], true); x.stroke();
      x.fillRect(cx - s * .34, cy - s * .44, s * .68, s * .06); x.fillRect(cx - s * .34, cy + s * .38, s * .68, s * .06);
      poly(x, [[cx - s * .15, cy - s * .2], [cx + s * .15, cy - s * .2], [cx, cy - s * .03]], true); x.fill(); poly(x, [[cx - s * .22, cy + s * .35], [cx + s * .22, cy + s * .35], [cx, cy + s * .16]], true); x.fill();
      for (var k = 0; k < 4; k++) dot(cx, cy + s * .02 + k * s * .035, 3);
    },
    hospital: function (x, cx, cy, s) {
      x.lineWidth = 8; x.strokeRect(cx - s * .38, cy - s * .2, s * .76, s * .58); x.strokeRect(cx - s * .16, cy - s * .4, s * .32, s * .2);
      x.fillRect(cx - s * .03, cy - s * .37, s * .06, s * .15); x.fillRect(cx - s * .075, cy - s * .325, s * .15, s * .06);
      for (var k = 0; k < 6; k++) x.fillRect(cx - s * .3 + (k % 3) * s * .22, cy - s * .1 + Math.floor(k / 3) * s * .16, s * .14, s * .09);
      x.fillRect(cx - s * .07, cy + s * .24, s * .14, s * .14);
    },
    atom: function (x, cx, cy, s, dot) {
      x.lineWidth = 6; for (var k = 0; k < 3; k++) { x.beginPath(); x.ellipse(cx, cy, s * .44, s * .16, k * Math.PI / 3, 0, PI2); x.stroke(); }
      dot(cx, cy, s * .08); for (k = 0; k < 3; k++) { var a = k * Math.PI / 3; dot(cx + Math.cos(a) * s * .44, cy + Math.sin(a) * s * .44, s * .035); }
    },
    trefoil: function (x, cx, cy, s, dot) {
      dot(cx, cy, s * .08); for (var k = 0; k < 3; k++) { var a = -Math.PI / 2 + k * PI2 / 3; x.beginPath(); x.moveTo(cx + Math.cos(a - .5) * s * .13, cy + Math.sin(a - .5) * s * .13); x.arc(cx, cy, s * .42, a - .5, a + .5); x.arc(cx, cy, s * .13, a + .5, a - .5, true); x.fill(); }
      x.lineWidth = 6; x.beginPath(); x.arc(cx, cy, s * .47, 0, PI2); x.stroke();
    },
    bag: function (x, cx, cy, s) {
      x.lineWidth = 8; roundRect(x, cx - s * .24, cy - s * .38, s * .48, s * .58, 26); x.stroke(); roundRect(x, cx - s * .24, cy - s * .08, s * .48, s * .28, 20); x.fill();
      x.fillRect(cx - s * .06, cy - s * .44, s * .12, s * .07); x.lineWidth = 6; x.beginPath(); x.moveTo(cx, cy + s * .2); x.quadraticCurveTo(cx, cy + s * .34, cx + s * .2, cy + s * .4); x.stroke();
    },
    joint: function (x, cx, cy, s, dot) {
      roundRect(x, cx - s * .07, cy - s * .46, s * .14, s * .32, 10); x.fill(); dot(cx - s * .08, cy - s * .12, s * .09); dot(cx + s * .08, cy - s * .12, s * .09);
      roundRect(x, cx - s * .07, cy + s * .12, s * .14, s * .34, 10); x.fill(); roundRect(x, cx - s * .16, cy + s * .04, s * .32, s * .1, 12); x.fill(); dot(cx + s * .16, cy - s * .02, s * .05);
    },
    clock: function (x, cx, cy, s, dot) {
      x.lineWidth = 9; x.beginPath(); x.arc(cx, cy, s * .4, 0, PI2); x.stroke();
      for (var k = 0; k < 12; k++) { var a = k * Math.PI / 6; dot(cx + Math.cos(a) * s * .32, cy + Math.sin(a) * s * .32, k % 3 ? 3 : 6); }
      x.lineWidth = 9; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx, cy - s * .24); x.moveTo(cx, cy); x.lineTo(cx + s * .17, cy + s * .08); x.stroke(); dot(cx, cy, s * .035);
    },
    colon: function (x, cx, cy, s, dot) {
      x.lineWidth = s * .1; x.beginPath(); x.moveTo(cx - s * .3, cy + s * .38); x.lineTo(cx - s * .3, cy - s * .28); x.quadraticCurveTo(cx - s * .3, cy - s * .36, cx - s * .2, cy - s * .36); x.lineTo(cx + s * .2, cy - s * .36); x.quadraticCurveTo(cx + s * .3, cy - s * .36, cx + s * .3, cy - s * .28); x.lineTo(cx + s * .3, cy + s * .22); x.quadraticCurveTo(cx + s * .3, cy + s * .36, cx + s * .1, cy + s * .34); x.stroke();
      x.globalCompositeOperation = "destination-out"; x.lineWidth = 3; for (var k = 0; k < 6; k++) { x.beginPath(); x.moveTo(cx - s * .36, cy - s * .2 + k * s * .1); x.lineTo(cx - s * .24, cy - s * .2 + k * s * .1); x.stroke(); x.beginPath(); x.moveTo(cx - s * .16 + k * s * .07, cy - s * .42); x.lineTo(cx - s * .16 + k * s * .07, cy - s * .3); x.stroke(); } x.globalCompositeOperation = "source-over";
    },
    liver: function (x, cx, cy, s) {
      x.beginPath(); x.moveTo(cx - s * .44, cy - s * .12); x.quadraticCurveTo(cx - s * .3, cy - s * .36, cx + s * .1, cy - s * .3); x.quadraticCurveTo(cx + s * .4, cy - s * .28, cx + s * .44, cy - s * .16); x.quadraticCurveTo(cx + s * .2, cy + s * .02, cx - s * .04, cy + s * .26); x.quadraticCurveTo(cx - s * .3, cy + s * .2, cx - s * .44, cy - s * .12); x.fill();
      x.globalCompositeOperation = "destination-out"; x.lineWidth = 5; x.beginPath(); x.moveTo(cx - s * .02, cy - s * .3); x.quadraticCurveTo(cx - s * .08, cy - s * .02, cx - s * .06, cy + s * .2); x.stroke(); x.globalCompositeOperation = "source-over";
    },
    cell: function (x, cx, cy, s) {
      var c3 = [[-.16, -.12, .2], [.18, -.04, .17], [-.02, .22, .15]];
      for (var k = 0; k < 3; k++) { var c = c3[k]; x.lineWidth = s * c[2] * .55; x.beginPath(); x.arc(cx + c[0] * s, cy + c[1] * s, s * c[2] * .72, 0, PI2); x.stroke(); }
    },
    shield: function (x, cx, cy, s) {
      x.lineWidth = 9; x.beginPath(); x.moveTo(cx, cy - s * .42); x.quadraticCurveTo(cx + s * .2, cy - s * .32, cx + s * .36, cy - s * .32); x.quadraticCurveTo(cx + s * .38, cy + s * .2, cx, cy + s * .44); x.quadraticCurveTo(cx - s * .38, cy + s * .2, cx - s * .36, cy - s * .32); x.quadraticCurveTo(cx - s * .2, cy - s * .32, cx, cy - s * .42); x.stroke();
      x.fillRect(cx - s * .05, cy - s * .18, s * .1, s * .32); x.fillRect(cx - s * .16, cy - s * .07, s * .32, s * .1);
    },
    virus: function (x, cx, cy, s, dot) {
      dot(cx, cy, s * .22); x.lineWidth = 6; for (var k = 0; k < 12; k++) { var a = k * PI2 / 12; x.beginPath(); x.moveTo(cx + Math.cos(a) * s * .22, cy + Math.sin(a) * s * .22); x.lineTo(cx + Math.cos(a) * s * .36, cy + Math.sin(a) * s * .36); x.stroke(); dot(cx + Math.cos(a) * s * .38, cy + Math.sin(a) * s * .38, s * .04); }
      x.globalCompositeOperation = "destination-out"; dot(cx - s * .07, cy - s * .05, s * .045); dot(cx + s * .08, cy + s * .06, s * .035); x.globalCompositeOperation = "source-over";
    },
    foot: function (x, cx, cy, s, dot) {
      x.save(); x.translate(cx, cy + s * .08); x.rotate(0.15); x.beginPath(); x.ellipse(0, 0, s * .17, s * .3, 0, 0, PI2); x.fill(); x.restore();
      var t = [[-.13, -.32, .07], [-.02, -.38, .06], [.08, -.37, .05], [.16, -.31, .045], [.22, -.23, .04]]; for (var k = 0; k < 5; k++) dot(cx + t[k][0] * s, cy + t[k][1] * s - s * .02, t[k][2] * s);
    },
    butterfly: function (x, cx, cy, s) {
      for (var sd = -1; sd <= 1; sd += 2) { x.save(); x.translate(cx + sd * s * .17, cy); x.rotate(sd * 0.25); x.beginPath(); x.ellipse(0, 0, s * .13, s * .3, 0, 0, PI2); x.fill(); x.restore(); }
      roundRect(x, cx - s * .12, cy + s * .04, s * .24, s * .1, 10); x.fill(); x.lineWidth = 7; x.beginPath(); x.moveTo(cx, cy - s * .42); x.lineTo(cx, cy - s * .2); x.stroke();
    },
    tooth: function (x, cx, cy, s) {
      x.beginPath(); x.moveTo(cx - s * .3, cy - s * .2); x.quadraticCurveTo(cx - s * .32, cy - s * .42, cx - s * .14, cy - s * .4); x.quadraticCurveTo(cx, cy - s * .34, cx + s * .14, cy - s * .4); x.quadraticCurveTo(cx + s * .32, cy - s * .42, cx + s * .3, cy - s * .2); x.quadraticCurveTo(cx + s * .28, cy + s * .06, cx + s * .2, cy + s * .14); x.lineTo(cx + s * .14, cy + s * .42); x.quadraticCurveTo(cx + s * .06, cy + s * .44, cx + s * .03, cy + s * .2); x.lineTo(cx - s * .03, cy + s * .2); x.quadraticCurveTo(cx - s * .06, cy + s * .44, cx - s * .14, cy + s * .42); x.lineTo(cx - s * .2, cy + s * .14); x.quadraticCurveTo(cx - s * .28, cy + s * .06, cx - s * .3, cy - s * .2); x.fill();
    },
    wheelchair: function (x, cx, cy, s, dot) {
      x.lineWidth = 9; x.beginPath(); x.arc(cx - s * .04, cy + s * .14, s * .26, 0, PI2); x.stroke(); dot(cx - s * .04, cy + s * .14, s * .04);
      x.beginPath(); x.moveTo(cx - s * .18, cy - s * .36); x.lineTo(cx - s * .1, cy - s * .02); x.lineTo(cx + s * .22, cy - s * .02); x.lineTo(cx + s * .3, cy + s * .32); x.stroke(); dot(cx + s * .34, cy + s * .34, s * .05); dot(cx - s * .2, cy - s * .42, s * .06);
    },
    cross: function (x, cx, cy, s) {
      roundRect(x, cx - s * .12, cy - s * .38, s * .24, s * .76, 18); x.fill(); roundRect(x, cx - s * .38, cy - s * .12, s * .76, s * .24, 18); x.fill();
      x.lineWidth = 6; x.beginPath(); x.arc(cx, cy, s * .47, 0, PI2); x.stroke();
    }
  };
  function drawShape(name, sc, W, H, img) {
    var c = D.createElement("canvas"); c.width = Math.ceil(W); c.height = Math.ceil(H);
    var x = c.getContext("2d"), R = region(W, H), s = R.s, cx = R.cx, cy = R.cy, i, j;
    x.fillStyle = "#fff"; x.strokeStyle = "#fff"; x.lineCap = "round"; x.lineJoin = "round";
    function dot(px, py, r) { x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill(); }
    if (EXTRA[name]) EXTRA[name](x, cx, cy, s, dot);
    else if (name === "ward" || name === "clusters") {
      var n = Math.max(1, Math.min(sc.wardN || 25, 100)), cols = Math.ceil(Math.sqrt(n * 1.3)), rows = Math.ceil(n / cols), g = s / Math.max(cols, rows);
      for (i = 0; i < n; i++) {
        var gx = cx - (cols - 1) * g / 2 + (i % cols) * g, gy = cy - (rows - 1) * g / 2 + Math.floor(i / cols) * g;
        if (name === "ward") { dot(gx, gy - g * .1, g * 0.14); x.beginPath(); x.ellipse(gx, gy + g * .2, g * .22, g * .14, 0, Math.PI, 0); x.fill(); }
        else for (j = 0; j < 4; j++) dot(gx + Math.cos(j * Math.PI / 2 + .6) * g * .2, gy + Math.sin(j * Math.PI / 2 + .6) * g * .2, g * 0.11);
      }
    } else if (name === "crowd" || name === "seats") {
      for (i = 0; i < 1600; i++) { var a = i * 2.39996, rr = Math.sqrt(i / 1600) * s * 0.5; dot(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.92, 2.2); }
    } else if (name === "phone") {
      var pw = s * 0.42, ph = s * 0.78; x.lineWidth = 5; roundRect(x, cx - pw / 2, cy - ph / 2, pw, ph, 26); x.stroke();
      x.lineWidth = 4; x.beginPath(); x.moveTo(cx - pw * .15, cy - ph / 2 + 14); x.lineTo(cx + pw * .15, cy - ph / 2 + 14); x.stroke();
      var r2 = rng(11);
      for (i = 0; i < 16; i++) { var ix = cx + (r2() - .5) * s * 0.98, iy = cy + (r2() - .5) * s * 0.98; if (Math.abs(ix - cx) < pw / 2 + 14 && Math.abs(iy - cy) < ph / 2 + 14) continue; roundRect(x, ix - 13, iy - 13, 26, 26, 7); x.fill(); }
    } else if (name === "calendar") {
      var cw = s / 4, chh = s / 3.4;
      for (i = 0; i < 12; i++) { var mx = cx - 1.5 * cw + (i % 4) * cw, my = cy - chh + Math.floor(i / 4) * chh; for (j = 0; j < 30; j++) dot(mx - cw * .34 + (j % 6) * cw * .136, my - chh * .3 + Math.floor(j / 6) * chh * .15, 2.4); }
    } else if (name === "pill") {
      x.save(); x.translate(cx, cy); x.rotate(-0.6); roundRect(x, -s * .36, -s * .14, s * .72, s * .28, s * .14); x.fill(); x.globalCompositeOperation = "destination-out"; x.fillRect(-3, -s * .15, 6, s * .3); x.restore();
    } else if (name === "bug") {
      x.beginPath(); x.ellipse(cx, cy, s * .2, s * .3, 0, 0, Math.PI * 2); x.fill(); x.lineWidth = 6;
      for (i = -1; i <= 1; i++) { x.beginPath(); x.moveTo(cx - s * .18, cy + i * s * .14); x.lineTo(cx - s * .38, cy + i * s * .2); x.moveTo(cx + s * .18, cy + i * s * .14); x.lineTo(cx + s * .38, cy + i * s * .2); x.stroke(); }
    } else if (name === "wave") {
      x.lineWidth = 9; x.beginPath(); var L = cx - s * .48;
      x.moveTo(L, cy); x.lineTo(L + s * .3, cy); x.lineTo(L + s * .36, cy - s * .08); x.lineTo(L + s * .42, cy); x.lineTo(L + s * .48, cy + s * .05); x.lineTo(L + s * .54, cy - s * .38); x.lineTo(L + s * .61, cy + s * .2); x.lineTo(L + s * .67, cy); x.lineTo(L + s * .96, cy); x.stroke();
    } else if (name === "bubble") {
      roundRect(x, cx - s * .38, cy - s * .26, s * .76, s * .44, s * .1); x.fill();
      x.beginPath(); x.moveTo(cx - s * .2, cy + s * .17); x.lineTo(cx - s * .28, cy + s * .34); x.lineTo(cx - s * .04, cy + s * .17); x.fill();
      x.globalCompositeOperation = "destination-out"; for (i = -1; i <= 1; i++) dot(cx + i * s * .14, cy - s * .04, s * .045); x.globalCompositeOperation = "source-over";
    } else if (name === "book") {
      x.lineWidth = 7;
      for (var side = -1; side <= 1; side += 2) { x.beginPath(); x.moveTo(cx, cy - s * .22); x.quadraticCurveTo(cx + side * s * .2, cy - s * .3, cx + side * s * .4, cy - s * .24); x.lineTo(cx + side * s * .4, cy + s * .24); x.quadraticCurveTo(cx + side * s * .2, cy + s * .18, cx, cy + s * .26); x.stroke(); for (j = 0; j < 4; j++) { x.beginPath(); x.moveTo(cx + side * s * .08, cy - s * .12 + j * s * .09); x.lineTo(cx + side * s * .32, cy - s * .14 + j * s * .09); x.stroke(); } }
      x.beginPath(); x.moveTo(cx, cy - s * .22); x.lineTo(cx, cy + s * .26); x.stroke();
    } else if (name === "target") {
      x.lineWidth = 7; for (i = 1; i <= 3; i++) { x.beginPath(); x.arc(cx, cy, s * .14 * i, 0, Math.PI * 2); x.stroke(); } dot(cx, cy, s * .05);
    } else if (name === "lock") {
      roundRect(x, cx - s * .26, cy - s * .04, s * .52, s * .4, 18); x.fill(); x.lineWidth = s * .07; x.beginPath(); x.arc(cx, cy - s * .04, s * .17, Math.PI, 0); x.stroke();
      x.globalCompositeOperation = "destination-out"; dot(cx, cy + s * .13, s * .05); x.fillRect(cx - s * .018, cy + s * .14, s * .036, s * .1); x.globalCompositeOperation = "source-over";
    } else if (name === "check") {
      x.lineWidth = 8; x.beginPath(); x.arc(cx, cy, s * .38, 0, Math.PI * 2); x.stroke(); x.lineWidth = 14; x.beginPath(); x.moveTo(cx - s * .17, cy); x.lineTo(cx - s * .04, cy + s * .14); x.lineTo(cx + s * .2, cy - s * .13); x.stroke();
    } else if (name === "eye") {
      x.lineWidth = 9; x.beginPath(); x.moveTo(cx - s * .46, cy); x.quadraticCurveTo(cx, cy - s * .5, cx + s * .46, cy); x.quadraticCurveTo(cx, cy + s * .5, cx - s * .46, cy); x.stroke();
      x.lineWidth = 7; x.beginPath(); x.arc(cx, cy, s * .17, 0, Math.PI * 2); x.stroke(); dot(cx, cy, s * .08);
      x.globalCompositeOperation = "destination-out"; dot(cx + s * .04, cy - s * .04, s * .025); x.globalCompositeOperation = "source-over";
    } else if (name === "scalpel") {
      x.save(); x.translate(cx, cy); x.rotate(-0.7);
      roundRect(x, -s * .46, -s * .045, s * .5, s * .09, s * .045); x.fill();
      x.beginPath(); x.moveTo(s * .06, -s * .045); x.lineTo(s * .26, -s * .07); x.quadraticCurveTo(s * .46, -s * .06, s * .48, s * .045); x.lineTo(s * .06, s * .045); x.closePath(); x.fill();
      x.globalCompositeOperation = "destination-out"; x.fillRect(s * .03, -s * .06, s * .02, s * .12); x.globalCompositeOperation = "source-over"; x.restore();
    } else if (name === "clipboard") {
      x.lineWidth = 7; roundRect(x, cx - s * .3, cy - s * .36, s * .6, s * .76, 22); x.stroke();
      roundRect(x, cx - s * .12, cy - s * .42, s * .24, s * .11, 10); x.fill();
      for (i = 0; i < 3; i++) { var ly = cy - s * .14 + i * s * .17; x.lineWidth = 7; x.beginPath(); x.moveTo(cx - s * .19, ly); x.lineTo(cx - s * .14, ly + s * .05); x.lineTo(cx - s * .06, ly - s * .04); x.stroke(); x.lineWidth = 6; x.beginPath(); x.moveTo(cx + s * .0, ly); x.lineTo(cx + s * .2, ly); x.stroke(); }
    } else if (name === "lungs") {
      x.lineWidth = 9; x.beginPath(); x.moveTo(cx, cy - s * .4); x.lineTo(cx, cy - s * .1); x.moveTo(cx, cy - s * .1); x.lineTo(cx - s * .09, cy - s * .02); x.moveTo(cx, cy - s * .1); x.lineTo(cx + s * .09, cy - s * .02); x.stroke();
      for (var sd = -1; sd <= 1; sd += 2) { x.beginPath(); x.ellipse(cx + sd * s * .21, cy + s * .08, s * .15, s * .3, sd * 0.12, 0, Math.PI * 2); x.fill(); }
      x.globalCompositeOperation = "destination-out"; x.lineWidth = 5; for (sd = -1; sd <= 1; sd += 2) { x.beginPath(); x.moveTo(cx + sd * s * .1, cy); x.lineTo(cx + sd * s * .2, cy + s * .12); x.moveTo(cx + sd * s * .15, cy + s * .06); x.lineTo(cx + sd * s * .26, cy + s * .02); x.stroke(); } x.globalCompositeOperation = "source-over";
    } else if (name === "ctg") {
      var L0 = cx - s * .48, Wd = s * .96, uy = cy - s * .14, ty = cy + s * .3; x.lineWidth = 6; x.beginPath();
      for (i = 0; i <= 120; i++) { var fx = i / 120, dip = 0; for (j = 0; j < 3; j++) { var c0 = 0.2 + j * 0.3 + 0.06, dd = (fx - c0) / 0.045; dip += Math.exp(-dd * dd) * s * .14; } var yy = uy + Math.sin(i * 1.7) * s * .012 + dip; if (i) x.lineTo(L0 + fx * Wd, yy); else x.moveTo(L0, yy); } x.stroke();
      x.lineWidth = 5; x.beginPath();
      for (i = 0; i <= 120; i++) { var gx2 = i / 120, up = 0; for (j = 0; j < 3; j++) { var c1 = 0.2 + j * 0.3, e2 = (gx2 - c1) / 0.05; up += Math.exp(-e2 * e2) * s * .16; } if (i) x.lineTo(L0 + gx2 * Wd, ty - up); else x.moveTo(L0, ty - up); } x.stroke();
    } else if (name === "baby") {
      dot(cx, cy - s * .18, s * .17);
      x.beginPath(); x.ellipse(cx, cy + s * .2, s * .22, s * .2, 0, 0, Math.PI * 2); x.fill();
      x.globalCompositeOperation = "destination-out"; dot(cx - s * .06, cy - s * .18, s * .022); dot(cx + s * .06, cy - s * .18, s * .022); x.lineWidth = 6; x.beginPath(); x.arc(cx, cy - s * .13, s * .05, 0.2, Math.PI - 0.2); x.stroke(); x.beginPath(); x.moveTo(cx - s * .22, cy + s * .14); x.quadraticCurveTo(cx, cy + s * .26, cx + s * .22, cy + s * .1); x.stroke(); x.globalCompositeOperation = "source-over";
    } else if (name === "cap") {
      x.beginPath(); x.moveTo(cx, cy - s * .26); x.lineTo(cx + s * .46, cy - s * .08); x.lineTo(cx, cy + s * .1); x.lineTo(cx - s * .46, cy - s * .08); x.closePath(); x.fill();
      x.beginPath(); x.moveTo(cx - s * .26, cy); x.lineTo(cx - s * .26, cy + s * .2); x.quadraticCurveTo(cx, cy + s * .34, cx + s * .26, cy + s * .2); x.lineTo(cx + s * .26, cy); x.lineTo(cx, cy + s * .1); x.closePath(); x.fill();
      x.lineWidth = 6; x.beginPath(); x.moveTo(cx + s * .38, cy - s * .05); x.lineTo(cx + s * .38, cy + s * .22); x.stroke(); dot(cx + s * .38, cy + s * .25, s * .035);
    } else if (name === "heart") {
      x.beginPath(); for (i = 0; i <= 120; i++) { var th = i / 120 * Math.PI * 2, hx = 16 * Math.pow(Math.sin(th), 3), hy = -(13 * Math.cos(th) - 5 * Math.cos(2 * th) - 2 * Math.cos(3 * th) - Math.cos(4 * th)); if (i) x.lineTo(cx + hx * s * .027, cy + hy * s * .027); else x.moveTo(cx + hx * s * .027, cy + hy * s * .027); } x.fill();
      x.globalCompositeOperation = "destination-out"; x.lineWidth = 7; x.beginPath(); x.moveTo(cx - s * .44, cy); x.lineTo(cx - s * .12, cy); x.lineTo(cx - s * .05, cy - s * .16); x.lineTo(cx + s * .03, cy + s * .14); x.lineTo(cx + s * .09, cy); x.lineTo(cx + s * .44, cy); x.stroke(); x.globalCompositeOperation = "source-over";
    } else if (name === "brain") {
      for (var sb = -1; sb <= 1; sb += 2) { x.beginPath(); x.ellipse(cx + sb * s * .17, cy, s * .2, s * .3, 0, 0, Math.PI * 2); x.fill(); }
      x.globalCompositeOperation = "destination-out"; x.lineWidth = 5; x.beginPath(); x.moveTo(cx, cy - s * .32); x.lineTo(cx, cy + s * .32); x.stroke();
      for (i = 0; i < 4; i++) for (sb = -1; sb <= 1; sb += 2) { x.beginPath(); x.arc(cx + sb * s * .17, cy - s * .2 + i * s * .13, s * .07, sb > 0 ? Math.PI * .6 : -Math.PI * .4, sb > 0 ? Math.PI * 1.6 : Math.PI * .6); x.stroke(); }
      x.globalCompositeOperation = "source-over";
    } else if (name === "bone") {
      x.save(); x.translate(cx, cy); x.rotate(-0.7); x.fillRect(-s * .32, -s * .055, s * .64, s * .11);
      for (var e = -1; e <= 1; e += 2) { dot(e * s * .34, -s * .07, s * .085); dot(e * s * .34, s * .07, s * .085); } x.restore();
    } else if (name === "kidney") {
      for (var sk = -1; sk <= 1; sk += 2) { x.beginPath(); x.ellipse(cx + sk * s * .2, cy, s * .14, s * .24, sk * -0.15, 0, Math.PI * 2); x.fill(); x.globalCompositeOperation = "destination-out"; dot(cx + sk * s * .08, cy, s * .07); x.globalCompositeOperation = "source-over"; }
      x.lineWidth = 6; x.beginPath(); x.moveTo(cx - s * .12, cy + s * .04); x.quadraticCurveTo(cx - s * .04, cy + s * .2, cx - s * .03, cy + s * .42); x.moveTo(cx + s * .12, cy + s * .04); x.quadraticCurveTo(cx + s * .04, cy + s * .2, cx + s * .03, cy + s * .42); x.stroke();
    } else if (name === "drop") {
      x.beginPath(); x.moveTo(cx, cy - s * .4); x.bezierCurveTo(cx + s * .1, cy - s * .2, cx + s * .3, cy, cx + s * .3, cy + s * .12); x.arc(cx, cy + s * .12, s * .3, 0, Math.PI); x.bezierCurveTo(cx - s * .3, cy, cx - s * .1, cy - s * .2, cx, cy - s * .4); x.fill();
    } else if (name === "flask") {
      x.beginPath(); x.moveTo(cx - s * .08, cy - s * .4); x.lineTo(cx + s * .08, cy - s * .4); x.lineTo(cx + s * .08, cy - s * .1); x.lineTo(cx + s * .32, cy + s * .34); x.lineTo(cx - s * .32, cy + s * .34); x.lineTo(cx - s * .08, cy - s * .1); x.closePath(); x.lineWidth = 7; x.stroke();
      x.beginPath(); x.moveTo(cx - s * .2, cy + s * .12); x.lineTo(cx + s * .2, cy + s * .12); x.lineTo(cx + s * .32, cy + s * .34); x.lineTo(cx - s * .32, cy + s * .34); x.closePath(); x.fill();
    } else if (name === "ribs") {
      x.lineWidth = 6; roundRect(x, cx - s * .4, cy - s * .42, s * .8, s * .84, 16); x.stroke(); x.lineWidth = 7; x.beginPath(); x.moveTo(cx, cy - s * .36); x.lineTo(cx, cy + s * .3); x.stroke();
      for (i = 0; i < 6; i++) for (var sr = -1; sr <= 1; sr += 2) { x.lineWidth = 5; x.beginPath(); x.moveTo(cx, cy - s * .28 + i * s * .1); x.quadraticCurveTo(cx + sr * s * .3, cy - s * .32 + i * s * .1, cx + sr * s * .3, cy - s * .2 + i * s * .1); x.stroke(); }
    } else if (name === "mic") {
      roundRect(x, cx - s * .1, cy - s * .38, s * .2, s * .42, s * .1); x.fill(); x.lineWidth = 8; x.beginPath(); x.arc(cx, cy - s * .08, s * .2, 0.1, Math.PI - 0.1); x.stroke();
      x.beginPath(); x.moveTo(cx, cy + s * .12); x.lineTo(cx, cy + s * .3); x.moveTo(cx - s * .12, cy + s * .3); x.lineTo(cx + s * .12, cy + s * .3); x.stroke();
    } else if (img) {
      var k = s * 0.8; x.drawImage(img, cx - k / 2, cy - k / 2, k, k);
    }
    var d = x.getImageData(0, 0, c.width, c.height).data, al = new Uint8Array(c.width * c.height);
    for (i = 0; i < al.length; i++) al[i] = d[i * 4 + 3];
    return { alpha: al, w: c.width, h: c.height };
  }
  // Point targets and colour index per point for a scene.
  function targetsFor(sc, W, H) {
    var name = sc.shape, src = name === "logo-smd" ? "/mark-white.png" : name === "logo-prep" ? "/prepnucleus-logo.png" : null;
    return Promise.resolve(src ? loadImg(src) : null).then(function (img) {
      var m = drawShape(name, sc, W, H, img), N = S.N, step = name === "crowd" || name === "seats" || name === "calendar" ? 2 : 3;
      var pts = sampleMask(m.alpha, m.w, m.h, step, N, 1 + sc.id.length), col = new Array(N), R = region(W, H), i;
      if (!pts.length) for (var z = 0; z < N; z++) pts.push([R.cx, R.cy]);
      for (i = 0; i < N; i++) col[i] = 0;
      if (name === "seats") {          // about 23% of the crowd stays bright (seats / appeared), the rest dims
        var keep = STATS.prepSeats / STATS.prepAppeared;
        for (i = 0; i < N; i++) col[i] = (i / N) < keep ? 0 : 2;
      } else if (name === "calendar") { // highlighted months, left to right, top to bottom, a partial month in part
        var mo = Math.min(12, sc.months || 0), cw = R.s / 4, chh = R.s / 3.4;
        for (i = 0; i < N; i++) { var p = pts[i], ci = Math.max(0, Math.min(3, Math.round((p[0] - (R.cx - 1.5 * cw)) / cw))), ri = Math.max(0, Math.min(2, Math.round((p[1] - (R.cy - chh)) / chh))); var mi = ri * 4 + ci, part = (p[0] - (R.cx - 1.5 * cw - cw * .4)) / (cw * .8); col[i] = mi < Math.floor(mo) || (mi === Math.floor(mo) && part < mo - Math.floor(mo)) ? 1 : 2; }
      } else if (name === "phone") {
        for (i = 0; i < N; i++) col[i] = i % 5 === 0 ? 2 : 0;
      } else if (name === "logo-smd" || name === "logo-prep" || name === "check") {
        for (i = 0; i < N; i++) col[i] = i % 7 === 0 ? 1 : 0;   // a few accent sparks in the mark
      }
      if (name === "crowd" || name === "seats") { var you = Math.floor(N * 0.11); col[you] = 1; S.you = you; } else S.you = -1;
      // The mistake (owner, 2026-12-04: "show mistakes first ... then solving it"): the shape cracks along a slanted
      // line, the halves drift apart and tilt, and a share of points falls away as dim debris. The fix scene that
      // follows re-forms the same shape whole, with a few accent sparks.
      if (sc.broken) {
        var ang = -0.35, ux = Math.cos(ang), uy = Math.sin(ang), rb = rng(7 + sc.id.length), gap = R.s * 0.1;
        for (i = 0; i < N; i++) {
          var q = pts[i], dx = q[0] - R.cx, dy = q[1] - R.cy, side = (dx * uy - dy * ux) > 0 ? 1 : -1, rot = side * 0.12;
          var nx = R.cx + dx * Math.cos(rot) - dy * Math.sin(rot) + side * uy * gap, ny = R.cy + dx * Math.sin(rot) + dy * Math.cos(rot) - side * ux * gap + side * gap * 0.3;
          if (rb() < 0.16) { nx = q[0] + (rb() - .5) * R.s * 0.5; ny = R.cy + R.s * (0.3 + rb() * 0.22); col[i] = 2; }
          pts[i] = [nx, ny];
        }
      } else if (sc.spark) for (i = 0; i < N; i++) if (i % 9 === 0) col[i] = 1;
      return { pts: pts, col: col, R: R };
    });
  }

  /* ---------- the particle field ---------- */
  function initPoints(W, H) {
    var r = rng(99), P = [];
    for (var i = 0; i < S.N; i++) P.push({ x: r() * W, y: r() * H, vx: 0, vy: 0, tx: r() * W, ty: r() * H, c: 2, j: r() * 6.28, at: 0 });
    return P;
  }
  // The transition into a scene: a staggered wave from the centre, plus an impulse for burst, swirl and rain.
  function retarget(tg, sc, now) {
    var R = tg.R, P = S.P, r = rng(5 + S.i), maxD = R.s * 0.75, fx = sc.fx || "wave";
    S.R = R; S.swarmT0 = now;
    for (var q = 0; q < P.length; q++) {
      var p = P[q], t = tg.pts[q % tg.pts.length];
      p.tx = t[0] + (r() - .5) * 3.2; p.ty = t[1] + (r() - .5) * 3.2; p.c = tg.col[q] == null ? 0 : tg.col[q];   /* a swarm, not a stencil: dots crowd around each target */
      if (S.reduced) { p.x = p.tx; p.y = p.ty; p.vx = p.vy = 0; p.at = 0; continue; }
      var dx = p.x - R.cx, dy = p.y - R.cy, dd = Math.sqrt(dx * dx + dy * dy) || 1;
      // Owner 2026-12-05: "before one enjoys the show of the swarm it ends in a second". The dots first mill about as a
      // buzzing cloud, then peel off into the shape from the centre out over about two seconds.
      p.at = now + SWARM_HOLD + Math.min(1, Math.hypot(p.tx - R.cx, p.ty - R.cy) / maxD) * SWARM_SPREAD + r() * 100;
      if (fx === "burst") { var k = 6 + r() * 10; p.vx += dx / dd * k; p.vy += dy / dd * k; p.at += 140; }
      else if (fx === "swirl") { var w = 5 + r() * 5; p.vx += -dy / dd * w; p.vy += dx / dd * w; }
      else if (fx === "rain") { p.y = -10 - r() * S.H * 1.2; p.x = p.tx + (r() - .5) * 60; p.vx = 0; p.vy = 1.5 + r() * 2.5; p.at = now + 120 + r() * 650; }
    }
    if (!S.reduced) pattern("swarm");
    if (!S.reduced) { var g = S.el.querySelector(".ss-glow"); if (g) { g.classList.add("kick"); G.setTimeout(function () { g.classList.remove("kick"); }, 420); } }
  }
  function frame(t) {
    if (!S || S.hidden) return;
    S.raf = G.requestAnimationFrame(frame);
    var raw = t - (S.lt || t), dt = Math.min(2.5, raw / 16.67); S.lt = t;
    // Adaptive budget: after a second of frames, a slow device draws half the points.
    if (raw > 0 && S.fc < 90) { S.fc++; S.fsum += raw; if (S.fc === 90 && S.fsum / 90 > 24 && S.P.length > 700) { S.P.length = Math.floor(S.P.length / 2); S.lite = true; } }
    var ctx = S.ctx, W = S.W, H = S.H, P = S.P, pal = palOf(S.pal), k = 0.044 * dt, damp = Math.pow(0.82, dt), mo = S.reduced, slow = S.paused ? 0.25 : 1;
    if (mo) ctx.clearRect(0, 0, W, H);
    else { ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = "rgba(0,0,0," + (S.lite ? 0.6 : 0.36) + ")"; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over"; }
    var buckets = [[], [], []], ptr = S.ptr, pr = 76;
    for (var i = 0; i < P.length; i++) {
      var p = P[i];
      if (!mo) {
        if (t >= p.at) { p.vx = (p.vx + (p.tx - p.x) * k * slow) * damp; p.vy = (p.vy + (p.ty - p.y) * k * slow) * damp; }
        else if (S.fx === "rain") { p.vx = p.vx * 0.97 + Math.sin(t / 300 + p.j * 5) * 0.03 * dt; p.vy = p.vy * 0.975 + 0.18 * dt; }
        else if (S.R) {    // the cloud: each dot loops around the swarm's drifting centre, a little off its own way
          var Rr = S.R, sw = (t - S.swarmT0) / 1000, ccx = Rr.cx + Math.sin(sw * 1.3) * Rr.s * 0.12, ccy = Rr.cy + Math.cos(sw * 1.7) * Rr.s * 0.08;
          var ox = p.x - ccx, oy = p.y - ccy, od = Math.sqrt(ox * ox + oy * oy) || 1, ring = Rr.s * (0.22 + 0.18 * ((p.j * 7) % 1));
          var pull = (od - ring) * 0.0016, spin = 0.11 * (p.j > 3.14 ? 1 : -1);
          p.vx += (-ox / od * pull * 60 - oy / od * spin * 6 + Math.sin(t / 230 + p.j * 5) * 0.35) * dt * 0.1;
          p.vy += (-oy / od * pull * 60 + ox / od * spin * 6 + Math.cos(t / 260 + p.j * 4) * 0.35) * dt * 0.1;
          p.vx *= Math.pow(0.96, dt); p.vy *= Math.pow(0.96, dt);
        } else { p.vx *= 0.97; p.vy *= 0.97; }
        if (ptr && ptr.on) { var ex = p.x - ptr.x, ey = p.y - ptr.y, e2 = ex * ex + ey * ey; if (e2 < pr * pr && e2 > 1) { var ed = Math.sqrt(e2), f = (1 - ed / pr) * 3.2; p.vx += ex / ed * f; p.vy += ey / ed * f; } }
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      buckets[p.c].push(p);
    }
    var breathe = mo ? 0 : 1.5;   // every dot hovers in place, like a bee in a swarm
    for (var b = 0; b < 3; b++) {
      var bk = buckets[b], sz = b === 1 ? 2.6 : b === 2 ? 1.8 : 2.1;
      if (b === 1 && !S.lite && !mo) {     // a soft halo on accent points
        ctx.globalAlpha = 0.16; ctx.fillStyle = pal.c[1]; ctx.beginPath();
        for (var h = 0; h < bk.length; h++) ctx.rect(bk[h].x - 4, bk[h].y - 4, 8, 8);
        ctx.fill(); ctx.globalAlpha = 1;
      }
      ctx.fillStyle = pal.c[b]; ctx.beginPath();
      for (var q = 0; q < bk.length; q++) { var o = bk[q], wx = breathe * Math.sin(t / 170 + o.j), wy = breathe * Math.cos(t / 205 + o.j * 1.7); ctx.rect(o.x + wx - sz / 2, o.y + wy - sz / 2, sz, sz); }
      ctx.fill();
    }
    if (S.you >= 0 && P[S.you]) {
      var y = P[S.you], pulse = mo ? 0 : (Math.sin(t / 260) + 1) * 3;
      ctx.fillStyle = pal.c[1]; ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(y.x, y.y, 9 + pulse, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.arc(y.x, y.y, 5, 0, 6.283); ctx.fill();
      ctx.font = "600 13px " + F; ctx.textAlign = "center"; ctx.fillText("You", y.x, y.y - 14);
    }
    // Count-up: a crescendo of ticks while the number climbs, a pop and a thud when it lands.
    if (S.count && !S.paused) {
      var c = S.count, fr = Math.min(1, (t - c.t0) / c.ms), v = Math.round(c.to * (1 - Math.pow(1 - fr, 3)));
      if (c.el) c.el.textContent = (c.dec ? (c.to * (1 - Math.pow(1 - fr, 3))).toFixed(c.dec) : fmtIN(v)) + (c.unit || "");
      if (fr < 1) { if (t - (S.lastTick || 0) >= tickGap(fr)) { S.lastTick = t; hap("selection"); } }
      else { S.count = null; if (c.el) { c.el.classList.remove("pop"); void c.el.offsetWidth; c.el.classList.add("pop"); } pattern(S.sc && S.sc.hap || "land"); }
    }
  }

  /* ---------- haptic patterns ---------- */
  function pattern(name) {
    var seq = PATTERNS[name] || PATTERNS.tap;
    seq.forEach(function (st) { S.pt.push(G.setTimeout(function () { if (S && !S.hidden) hap(st[0]); }, st[1])); });
  }
  function clearPattern() { (S.pt || []).forEach(function (x) { G.clearTimeout(x); }); S.pt = []; }

  /* ---------- text: words rise in one by one ---------- */
  function wrapWords(p, lineDelay) {
    p.style.setProperty("--l", lineDelay + "ms");
    var n = 0, walk = function (node) {
      [].slice.call(node.childNodes).forEach(function (ch) {
        if (ch.nodeType === 3) {
          var parts = ch.textContent.split(/(\s+)/), frag = D.createDocumentFragment();
          parts.forEach(function (w) { if (!w) return; if (/^\s+$/.test(w)) { frag.appendChild(D.createTextNode(w)); return; } var sp = D.createElement("span"); sp.className = "ss-w"; sp.style.setProperty("--i", n++); sp.textContent = w; frag.appendChild(sp); });
          node.replaceChild(frag, ch);
        } else if (ch.nodeType === 1 && ch.tagName === "EM") { var wr = D.createElement("span"); wr.className = "ss-w"; wr.style.setProperty("--i", n++); node.replaceChild(wr, ch); wr.appendChild(ch); }
        else if (ch.nodeType === 1) walk(ch);
      });
    };
    walk(p);
    return n;
  }

  /* ---------- scenes ---------- */
  function holdPause() { if (S.hold && S.holdLeft != null) { G.clearTimeout(S.hold); S.hold = 0; S.holdLeft = Math.max(0, S.holdLeft - (G.performance.now() - S.holdAt)); } }
  function holdResume() { if (!S.hold && S.holdLeft != null && S.sc && S.sc.hold) { S.holdAt = G.performance.now(); S.hold = G.setTimeout(next, S.holdLeft); } }
  function show(i) {
    if (!S) return;
    G.clearTimeout(S.hold); S.hold = 0; S.holdLeft = null; clearPattern(); S.count = null;
    if (S.mascot) { try { S.mascot.destroy(); } catch (e) {} S.mascot = null; }
    var list = scenes(S.track, S.answers), sc = list[i];
    if (!sc) return end(false);
    S.i = i; S.sc = sc; S.pal = sc.pal; S.fx = sc.fx || "wave";
    var pal = palOf(sc.pal);
    S.el.style.backgroundColor = pal.bg;
    S.el.style.setProperty("--ss-acc", pal.c[1]); S.el.style.setProperty("--ss-glow", pal.glow);
    // Progress bars: past full, the current one fills over the hold (a question or the last screen waits).
    var bars = S.el.querySelector(".ss-bars");
    bars.innerHTML = list.map(function (x, j) { return '<i class="' + (j <= i ? "past" : "") + '"><b></b></i>'; }).join("");
    // Text.
    var tx = S.el.querySelector(".ss-text");
    tx.classList.remove("ss-in");
    tx.innerHTML = sc.lines.map(function (l) { return '<p class="ss-l">' + l + "</p>"; }).join("");
    var ls = tx.querySelectorAll(".ss-l"), delay = 0;
    for (var k = 0; k < ls.length; k++) { var nw = wrapWords(ls[k], delay); delay += nw * 45 + 260; }
    G.requestAnimationFrame(function () { G.requestAnimationFrame(function () { if (S && S.i === i) tx.classList.add("ss-in"); }); });
    try { ls[0].setAttribute("tabindex", "-1"); ls[0].focus({ preventScroll: true }); } catch (e) {}
    // Bottom: source, mascot, answers or the call to action.
    var bot = S.el.querySelector(".ss-bot"), html = "";
    if (sc.src) html += '<p class="ss-src">' + sc.src + "</p>";
    if (sc.mascot && G.PREP_MASCOT && G.PREP_MASCOT.mount) html += '<div class="ss-mascot" aria-hidden="true"></div>';
    if (sc.ask) html += '<div class="ss-opts" role="group" aria-label="' + sc.lines[sc.lines.length - 1].replace(/<[^>]+>/g, "") + '">' + sc.ask.opts.map(function (o, j) { return '<button type="button" class="ss-opt" style="transition-delay:' + (delay + j * 60) + 'ms" data-ss="ans" data-v="' + o[0] + '">' + o[1] + "</button>"; }).join("") + "</div>";
    if (sc.cta) html += '<button type="button" class="ss-cta" data-ss="done">' + sc.cta + "</button>";
    bot.classList.remove("ss-in"); bot.innerHTML = html;
    G.requestAnimationFrame(function () { G.requestAnimationFrame(function () { if (S && S.i === i) bot.classList.add("ss-in"); }); });
    var ms = bot.querySelector(".ss-mascot");
    if (ms) { try { S.mascot = G.PREP_MASCOT.mount(ms, { reduceMotion: S.reduced, hideKey: "smd_story_nucleo_off" }); } catch (e) { S.mascot = null; } }
    var hint = S.el.querySelector(".ss-hint"); if (hint && i > 1) hint.style.opacity = "0";
    // Shape.
    var my = ++S.gen;
    targetsFor(sc, S.W, S.H).then(function (tg) {
      if (!S || S.gen !== my) return;
      var now = G.performance.now();
      retarget(tg, sc, now);
      if (sc.count) { var em = tx.querySelector("em"); S.count = { to: sc.count, dec: sc.dec || 0, unit: sc.unit || "", t0: now + 200, ms: S.reduced ? 1 : 1700, el: em }; }
      else if (sc.hap) S.pt.push(G.setTimeout(function () { if (S && S.gen === my) pattern(sc.hap); }, S.reduced ? 0 : SWARM_HOLD + SWARM_SPREAD + 400));   // the scene's own beat once the swarm has landed
    });
  }
  function next() { if (S && S.sc && !S.sc.ask && !S.sc.cta) show(S.i + 1); }
  function prev() { if (S && S.i > 0) { hap("light"); show(S.i - 1); } }

  /* ---------- input: buttons, tap zones, hold to pause, the finger in the field ---------- */
  function onClick(e) {
    var b = e.target.closest && e.target.closest("[data-ss]");
    if (!b) return;
    var a = b.getAttribute("data-ss");
    if (a === "skip") return end(true);
    if (a === "signin") { var f = S.signin; hap("light"); end(true); try { f(); } catch (x) {} return; }
    if (a === "done") return end(false);
    if (a === "next") { hap("light"); return next(); }
    if (a === "ans") {
      var raw = b.getAttribute("data-v"), v = /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw; S.answers[S.sc.ask.key] = v;
      var all = S.el.querySelectorAll(".ss-opt"); for (var i = 0; i < all.length; i++) all[i].classList.remove("on");
      b.classList.add("on"); hap("medium");
      if (S.mascot) try { S.mascot.cue("quiz", { kind: "right", n: 1 }); } catch (x) {}
      G.setTimeout(function () { if (S) show(S.i + 1); }, S.mascot ? 650 : 360);
    }
  }
  function onDown(e) {
    if (e.target.closest && e.target.closest("button")) return;
    S.down = { x: e.clientX, y: e.clientY, t: G.performance.now(), moved: 0 };
    S.ptr = { x: e.clientX, y: e.clientY, on: true, lx: e.clientX, ly: e.clientY };
    S.holdT = G.setTimeout(function () { if (S && S.down && S.down.moved < 12) { S.paused = true; S.el.classList.add("paused"); holdPause(); hap("light"); } }, 320);
  }
  function onMove(e) {
    if (!S || !S.ptr || !S.ptr.on) return;
    var dx = e.clientX - S.ptr.lx, dy = e.clientY - S.ptr.ly;
    S.ptr.x = e.clientX; S.ptr.y = e.clientY;
    if (S.down) S.down.moved += Math.abs(dx) + Math.abs(dy);
    // A light tick as the finger sweeps through the field, at most every 110 ms and every 28 px.
    if (Math.abs(e.clientX - S.ptr.lx) + Math.abs(e.clientY - S.ptr.ly) > 28) { S.ptr.lx = e.clientX; S.ptr.ly = e.clientY; var t = G.performance.now(); if (t - (S.sweep || 0) > 110) { S.sweep = t; hap("selection"); } }
  }
  function onUp(e) {
    if (!S) return;
    G.clearTimeout(S.holdT);
    var d = S.down; S.down = null; if (S.ptr) S.ptr.on = false;
    if (S.paused) { S.paused = false; S.el.classList.remove("paused"); holdResume(); return; }
    if (!d || d.moved > 14 || G.performance.now() - d.t > 600) return;
    if (e.target.closest && e.target.closest("button")) return;
    // Owner, 2026-12-05: no Next button; a tap anywhere moves on (never on its own). Questions wait for an answer.
    hap("light"); next();
  }
  function onKey(e) {
    if (!S) return;
    if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); next(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); prev(); }
    else if (e.key === "Escape") end(true);
  }
  function onVis() {
    if (!S) return;
    if (D.hidden) { S.hidden = true; G.cancelAnimationFrame(S.raf); holdPause(); clearPattern(); }
    else if (S.hidden) { S.hidden = false; S.lt = 0; holdResume(); S.raf = G.requestAnimationFrame(frame); }
  }
  function onResize() { if (!S) return; size(); show(S.i); }
  function size() {
    var dpr = Math.min(2, G.devicePixelRatio || 1);
    S.W = G.innerWidth; S.H = G.innerHeight;
    S.cv.width = Math.round(S.W * dpr); S.cv.height = Math.round(S.H * dpr);
    S.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function end(skipped) {
    if (!S) return;
    var s = S; S = null;
    G.cancelAnimationFrame(s.raf); G.clearTimeout(s.hold); G.clearTimeout(s.skipT); G.clearTimeout(s.holdT);
    (s.pt || []).forEach(function (x) { G.clearTimeout(x); });
    if (s.mascot) try { s.mascot.destroy(); } catch (e) {}
    G.removeEventListener("resize", onResize); D.removeEventListener("visibilitychange", onVis); D.removeEventListener("keydown", onKey, true);
    markSeen(s.track);
    s.el.classList.remove("ss-pairmode"); s.el.style.pointerEvents = "none";
    if (!skipped) hap("success");
    // The story crumbles to dust (onboard-flow.js) over whatever comes next, so the overlay can go quickly.
    var F = G.SMD_FLOW, carried = false;
    try { if (F && F.on && F.on() && !s.reduced) { if (F.releaseEl) F.releaseEl(s.el); var pc = (s.light && s.pal === "ink") ? PAL.paper : (PAL[s.pal] || PAL.night); F.release(s.P.map(function (p) { return [p.x, p.y, pc.c[p.c === 1 ? 1 : 0]]; }), pc.c[0]); carried = true; } } catch (e) {}
    if (carried) { s.el.style.transition = "opacity .18s ease"; s.el.style.opacity = "0"; G.setTimeout(function () { if (s.el.parentNode) s.el.parentNode.removeChild(s.el); }, 200); s.resolve({ done: !skipped, skipped: !!skipped, answers: s.answers, at: s.i }); return; }
    s.el.style.transition = "opacity .5s ease, transform .6s cubic-bezier(.23,1,.32,1)"; s.el.style.opacity = "0"; if (!s.reduced) s.el.style.transform = "scale(1.04)";
    G.setTimeout(function () { if (s.el.parentNode) s.el.parentNode.removeChild(s.el); }, s.reduced ? 0 : 520);
    s.resolve({ done: !skipped, skipped: !!skipped, answers: s.answers, at: s.i });
  }

  /* play(track, { signin }) : signin, before sign-in only, puts Skip and "Sign up or sign in" under every scene. */
  function play(track, opts) {
    opts = opts || {};
    track = isTrack(track) ? track : "clinician";
    if (S) return Promise.resolve({ done: false, skipped: true, busy: true, answers: {} });
    return new Promise(function (resolve) {
      if (!D.getElementById("smdStoryCss")) { var st = D.createElement("style"); st.id = "smdStoryCss"; st.textContent = CSS; D.head.appendChild(st); }
      var el = D.createElement("div"); el.id = "smdStory"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", track === "prep" ? "PrepNucleus introduction" : "StewardMD introduction"); el.className = "ss-" + track + (/^[psf]_/.test(track) ? " ss-ob2" : "");
      el.innerHTML = '<div class="ss-glow" aria-hidden="true"></div><canvas aria-hidden="true"></canvas>' +
        '<div class="ss-top"><div class="ss-bars" aria-hidden="true"></div><div class="ss-row"><p class="ss-hint" aria-hidden="true">Tap anywhere to continue</p><button type="button" class="ss-skip" data-ss="skip">Skip</button></div></div>' +
        '<div class="ss-text" aria-live="polite"></div><div class="ss-fill"></div><div class="ss-bot"></div>';
      D.body.appendChild(el);
      var small = Math.min(G.innerWidth, G.innerHeight) < 360;
      var ob = /^[psf]_/.test(track), bd = D.body && D.body.classList;
      if (ob && bd && !bd.contains("dark") && !bd.contains("v3-dark") && !D.documentElement.classList.contains("smd-ob-teal")) el.className += " ss-light";   // teal onboarding: always the dark ink
      if (typeof opts.signin === "function") el.className += " ss-pairmode";
      S = { signin: typeof opts.signin === "function" ? opts.signin : null, light: el.className.indexOf("ss-light") > -1, track: track, el: el, cv: el.querySelector("canvas"), answers: {}, i: 0, gen: 0, N: small ? 1800 : Math.min(G.innerWidth, G.innerHeight) >= 700 ? 4800 : 3200, reduced: reduced(), resolve: resolve, you: -1, pt: [], fc: 0, fsum: 0 };
      S.ctx = S.cv.getContext("2d");
      size(); S.P = initPoints(S.W, S.H);
      // The screen before this one left as dots (onboard-flow.js): they become this story's first particles.
      try { var seed = G.SMD_FLOW && G.SMD_FLOW.take ? G.SMD_FLOW.take(S.N) : []; for (var q = 0; q < seed.length; q++) { S.P[q].x = seed[q][0]; S.P[q].y = seed[q][1]; } } catch (e) {}
      el.addEventListener("click", onClick);
      el.addEventListener("pointerdown", onDown); el.addEventListener("pointermove", onMove); el.addEventListener("pointerup", onUp); el.addEventListener("pointercancel", onUp);
      G.addEventListener("resize", onResize); D.addEventListener("visibilitychange", onVis); D.addEventListener("keydown", onKey, true);
      S.skipT = G.setTimeout(function () { var k = el.querySelector(".ss-skip"); if (k) k.classList.add("on"); }, 3000);
      S.raf = G.requestAnimationFrame(frame);
      show(0);
    });
  }

  /* ---------- first win: a renal dose on an example ---------- */
  var DEMO = { drug: "Piperacillin-Tazobactam", age: 70, wt: 60, scr: 2.0 };
  function demoDose() {
    return new Promise(function (resolve) {
      var R = G.SMD_RENAL_DOSE;
      if (!R || !R.open) return resolve(false);
      try { R.open(DEMO.drug); } catch (e) { return resolve(false); }
      var el = D.querySelector(".rd-scrim");
      if (!el) return resolve(false);
      var sheet = el.querySelector(".rd-sheet");
      var ban = D.createElement("div"); ban.className = "rd-demo"; ban.setAttribute("role", "note");
      ban.innerHTML = "<b>Example patient, not a real person.</b> 70 years, 60 kg, creatinine 2.0 mg/dL. See how the dose changes, then close this to continue.";
      ban.style.cssText = "margin:0 0 10px;padding:10px 12px;border-radius:10px;background:#fdf2de;color:#6b4a07;border:1px solid #f0d49b;font-size:13.5px;line-height:1.45";
      var hd = sheet && sheet.querySelector(".rd-h");
      if (hd && hd.parentNode) hd.parentNode.insertBefore(ban, hd.nextSibling); else if (sheet) sheet.insertBefore(ban, sheet.firstChild);
      // The values type in one after another, with a tick each, so the doctor sees what changed.
      var steps = [["rdAge", DEMO.age], ["rdWt", DEMO.wt], ["rdScr", DEMO.scr]], red = reduced();
      steps.forEach(function (st, k) {
        G.setTimeout(function () {
          var inp = el.querySelector("#" + st[0]); if (!inp) return;
          inp.value = String(st[1]); try { inp.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {}
          hap(k === steps.length - 1 ? "success" : "selection");
        }, red ? 0 : 450 + k * 380);
      });
      var mo = new MutationObserver(function () { if (!el.isConnected) { mo.disconnect(); resolve(true); } });
      mo.observe(D.body, { childList: true });
    });
  }

  G.SMD_STORY = { abort: function () { if (S) end(true); }, enabled: enabled, seen: seen, play: play, demoDose: demoDose, playing: function () { return !!S; }, _pure: PURE, _s: function () { return S; } };
})(typeof window !== "undefined" ? window : this);
