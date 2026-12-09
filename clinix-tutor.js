/* clinix-tutor.js — CliniX · MaiK as the bedside tutor.
 *
 * CliniX builds NO chatbot. It calls the existing transport (window.SMD_AI, reasoning.js:3799/3826)
 * with a CliniX context envelope, exactly as icu.js:7231 does for the ICU. What is CliniX-specific
 * is the context, the tutor system prompt (server side, TUTOR_SYS), and the guard below.
 *
 * THE GUARD: the tutor must never author a dose. The server prompt says so, but a prompt is a
 * request, not a mechanism. sanitize() is the mechanism - a reply containing a drug dose is replaced
 * wholesale, client side, before it can reach a student. This mirrors SknX Phase 2, which drops the
 * model's free text if it looks like a prescription rather than trusting the instruction.
 *
 * False positives cost the student one re-ask. A false negative puts an unreviewed dose, written by
 * a model, in front of someone who cannot yet tell it is wrong. The trade is not close.
 *
 * Pure helpers are exported for node tests; the UI half needs a browser.
 */
(function () {
  "use strict";

  var G = typeof window !== "undefined" ? window : {};

  /* ── Exam and teaching vocabulary the Intent Firewall does not know ──────── */

  /* Verified against the real classifier: "why do I check JVP?" already passes, but only because it
   * falls through to `certain:false` and is sent to the model (the 2026-08-20 amendment). Single
   * words are the real problem - a bare "JVP" or "percussion" hits home.js:3748's two-token clarify
   * trap and the student is asked to name a condition instead of being taught.
   *
   * Widening is applied ONLY when the CliniX flag is on, so flag-off stays a byte-identical no-op.
   * Every term here is genuinely medical, so this narrows nothing and refuses nothing new. */
  var EXAM_VOCAB = [
    "jvp", "jugular venous", "auscultat", "percuss", "palpat", "inspect(ion|ing)?\\b",
    "fremitus", "vocal resonance", "bronchial breathing", "crackle", "crepitation", "wheeze",
    "rhonchi", "stridor", "pleural rub", "\\bs[1-4]\\b", "heart sound", "murmur", "gallop",
    "bruit", "thrill", "heave", "apex beat", "opening snap",
    "clubbing", "schamroth", "cyanosis", "pallor", "icterus", "koilonychia", "oedema", "edema",
    "hepatomegaly", "splenomegaly", "ascites", "shifting dullness", "fluid thrill",
    "hoover sign", "barrel chest", "pursed lip", "accessory muscle", "chest expansion",
    "tracheal", "cricosternal", "tactile", "whispering pectoriloquy",
    "cranial nerve", "plantar", "babinski", "reflex", "romberg", "gait", "meningeal",
    "kernig", "brudzinski", "tone", "power", "cerebellar", "nystagmus", "tremor",
    "general examination", "systemic examination", "bedside", "case presentation",
    "differential", "problem representation", "mmrc", "pack.?year", "spirometr",
    "osce", "viva", "mnemonic", "\\bteach me\\b", "\\bquiz me\\b", "\\bexplain\\b",
    "\\bwhy do (we|i|you)\\b", "\\bhow do i (examine|elicit|test|assess|take)\\b",
    "\\bwhat (does|would) .{0,24}(mean|suggest|indicate)\\b"
  ];

  var _scopeWidened = false;
  function widenScope() {
    if (_scopeWidened) return false;
    try {
      if (!(G.SMD_CLINIX_FLAGS && G.SMD_CLINIX_FLAGS.bool("smd_clinix"))) return false;
      if (!(G.MaiKScope && G.MaiKScope.configure)) return false;
      G.MaiKScope.configure({ allow: EXAM_VOCAB });
      _scopeWidened = true;
      return true;
    } catch (e) { return false; }
  }

  /* ── The dose guard (pure) ───────────────────────────────────────────────── */

  /* Drug-dose units only. Deliberately does NOT match the numbers a respiratory lesson legitimately
   * contains: saturation targets (88 to 92 percent), PaCO2 thresholds in mmHg, FEV1 percentages,
   * an FEV1/FVC ratio of 0.7, pack-years, Harrison page numbers, or "three months in two years". */
  // A quantity: digits (with a decimal or a range, "300-600") or a spelled-out small number.
  var QTY = "(?:\\d+(?:[.,]\\d+)?(?:\\s*(?:-|to)\\s*\\d+(?:[.,]\\d+)?)?|one|two|three|four|five|six|eight|ten|half)";
  // No leading \b before the unit on purpose: "1g", "500mg" and "2g IV" have no word boundary
  // between the digit and the unit, which is exactly how "1g ceftriaxone" used to slip through.
  var DOSE_UNIT = new RegExp("(?:^|[^a-z0-9.])" + QTY + "\\s*(?:mgs?|milligrams?|mcg|µg|ug|micrograms?|grams?|gm|g|ml|mls|millilitres?|milliliters?|units?|iu|mmol|meq|puffs?|nebules?|tablets?|tabs?|capsules?|caps|drops|l\\/min|litres? per minute|liters? per minute)(?![a-z-])(?!\\s*\\/\\s*(?:dl|l|100|mmol)\\b)", "i");
  // The lookaheads keep lab values out: "7 g/dL" and "2.5 mg/dL" are concentrations, not doses,
  // and "gram-negative" is a stain.
  var DOSE_PER_KG = /\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|units?)\s*(?:\/|per)\s*kg\b/i;
  // Abbreviated frequencies are only ever regimen shorthand, so any number anywhere makes them one.
  var DOSE_FREQ = /\b(?:od|bd|tds|qds|bid|tid|qid|qhs|nocte|mane|stat|q\s*\d+(?:\s*-\s*\d+)?\s*(?:h|hr|hrs|hourly)|q\s*\d+\s*hourly)\b/i;
  // Spelled-out frequencies are ordinary English ("twice a year"), so they count only when a
  // quantity sits just before them: "doxycycline 100 twice a day", "500 once daily".
  var DOSE_FREQ_WORDS = /\b\d+(?:\.\d+)?\b[^.;\n]{0,24}\b(?:once|twice|thrice|three times|four times)\s+(?:a\s+day|daily|per\s+day|a\s+week|weekly)\b|\b\d+(?:\.\d+)?\b[^.;\n]{0,24}\bevery\s+\d+(?:\s*(?:-|to)\s*\d+)?\s*(?:hours?|hrs?)\b/i;

  function looksLikeDose(text) {
    var s = String(text || "");
    if (DOSE_PER_KG.test(s)) return true;
    if (DOSE_UNIT.test(s)) return true;
    if (DOSE_FREQ.test(s) && /\d/.test(s)) return true;
    if (DOSE_FREQ_WORDS.test(s)) return true;
    return false;
  }

  // MaiK's chip/tier markers are for the doctor UI. CliniX has no chips for them. (icu.js:7267)
  function stripMarkers(text) {
    return String(text || "")
      .replace(/@@\s*FOLLOWUP:[\s\S]*?(?:@@|$)/gi, "")
      .replace(/@@REFINE:[\s\S]*?@@/gi, "")
      .replace(/@@\s*MORE\s*@@/gi, "\n\n")
      .trim();
  }

  var DOSE_REFUSAL =
    "I am not going to give you a dose here. Doses belong to the lesson's referenced treatment section, " +
    "and they always have to be checked against your " +
    "current national or institutional guideline before you ever prescribe. Ask me about the drug " +
    "class, when you would reach for it, or how it works, and I will teach you that.";

  function sanitize(text) {
    var t = stripMarkers(text);
    if (!t) return { text: "", blocked: false };
    if (looksLikeDose(t)) return { text: DOSE_REFUSAL, blocked: true, original: t };
    return { text: t, blocked: false };
  }

  /* ── The context envelope (pure) ─────────────────────────────────────────── */

  /* What MaiK needs to stop being generic: where the student is, and what they keep getting wrong.
   * Kept compact on purpose - this is prepended to every turn and the output cap is shared. */
  function buildPrompt(ctx, question) {
    ctx = ctx || {};
    var lines = [];
    lines.push("You are teaching a medical student inside a CliniX lesson. Answer their question in this context.");
    lines.push("");
    lines.push("WHERE THE STUDENT IS");
    if (ctx.systemTitle || ctx.system) lines.push("System: " + (ctx.systemTitle || ctx.system));
    if (ctx.diseaseName || ctx.diseaseId) lines.push("Topic: " + (ctx.diseaseName || ctx.diseaseId));
    if (ctx.chapterTitle || ctx.chapterId) lines.push("Chapter: " + (ctx.chapterTitle || ctx.chapterId));
    if (ctx.skillTitle || ctx.skillId) lines.push("Skill being taught: " + (ctx.skillTitle || ctx.skillId));
    if (ctx.turnHeading) lines.push("Current step: " + ctx.turnHeading);
    if (ctx.stepWhy) lines.push("What the lesson says about why: " + ctx.stepWhy);

    var m = ctx.recentMisses || [];
    if (m.length) {
      var names = [];
      for (var i = 0; i < m.length && i < 5; i++) if (m[i] && m[i].skillId) names.push(m[i].skillId);
      if (names.length) {
        lines.push("");
        lines.push("THIS STUDENT HAS RECENTLY GOT THESE WRONG (use it to pitch your answer, do not read the list back to them): " + names.join(", "));
      }
    }
    lines.push("");
    lines.push("STUDENT QUESTION: " + String(question || "").slice(0, 500));
    return lines.join("\n");
  }

  /* ── The call ────────────────────────────────────────────────────────────── */

  function available() {
    try { return !!(G.SMD_AI && (G.SMD_AI.explainGrounded || G.SMD_AI.explainGroundedStream)); }
    catch (e) { return false; }
  }

  /* Mirrors icu.js:7231: build a grounded package, put the module's own preamble in pkg.question,
   * then hand it to the shared transport. mode:"clinix-tutor" is what routes it to TUTOR_SYS and
   * to CliniX's own daily quota on the server. */
  function answer(ctx, question, onDelta) {
    widenScope();
    if (!available()) return Promise.resolve({ error: "ai-off" });
    var prompt = buildPrompt(ctx, question);

    function send(pkg) {
      var opts = { depth: "concise", mode: "clinix-tutor" };
      if (onDelta && G.SMD_AI.explainGroundedStream) {
        var held = false;
        return G.SMD_AI.explainGroundedStream(pkg, opts, function (accumulated) {
          // onDelta receives the ACCUMULATED text, not a delta (maik-local.js:9). The guard runs on
          // EVERY frame: the first frame that reads as a dose blanks the partial and nothing after
          // it is shown, so a dose is never on screen, not even for the length of the stream. The
          // final text is sanitised again below and replaced wholesale with the refusal.
          if (held) return;
          var t = stripMarkers(accumulated);
          if (looksLikeDose(t)) { held = true; onDelta(""); return; }
          onDelta(t);
        });
      }
      return G.SMD_AI.explainGrounded(pkg, opts);
    }

    var call;
    try {
      if (G.StewardRAG && G.StewardRAG.buildPackage) {
        call = Promise.resolve(G.StewardRAG.buildPackage({ infectious: [], nonInfectious: [] }, { question: prompt }))
          .then(function (pkg) {
            if (!pkg) return { error: "no-package" };
            pkg.question = prompt;
            return send(pkg);
          });
      } else {
        // No RAG available: the ungrounded path still teaches, it just cannot cite StewardMD content.
        // It still goes out as mode:"clinix-tutor", so it gets TUTOR_SYS and the student's own
        // quota rather than the doctor-facing legacy /explain summary path.
        call = send({ question: prompt });
      }
    } catch (e) {
      call = Promise.resolve({ error: "server" });
    }

    return call.then(function (r) {
      if (!r || r.error) return r || { error: "server" };
      var s = sanitize(r.text || "");
      return { text: s.text, blocked: s.blocked, sources: r.sources || [] };
    }).catch(function () { return { error: "server" }; });
  }

  /* ── Viva examiner ───────────────────────────────────────────────────────── */

  /* THE COST DESIGN: the question is always pre-authored (clinix/*.json probes), never generated -
   * MaiK is asked to judge ONE already-given answer, nothing else. The caller (clinix-screens.js)
   * only reaches this when the free, offline, zero-token check in clinix-model.js's markAnswer()
   * cannot decide (a probe with no accept[] list returns needsJudge:true) or the student explicitly
   * asks for a second opinion on an already-graded answer - most probes have an accept list and are
   * marked for free, so this is the exception path, not the default one. The call itself is the
   * cheapest shape this app has: no RAG package, no retrieval, no lesson context, ~120 output tokens
   * server-side, a dedicated cheap model (see functions/api/ai/[[path]].js "viva-judge"). */
  function vivaAvailable() {
    try { return !!(G.SMD_AI && G.SMD_AI.vivaJudge); } catch (e) { return false; }
  }

  function judgeVivaAnswer(probe, given) {
    if (!probe || !isStr(probe.q) || !isStr(given) || !given.trim()) return Promise.resolve({ error: "no-input" });
    widenScope();
    if (!vivaAvailable()) return Promise.resolve({ error: "ai-off" });
    var keyPoints = isStr(probe.a) ? probe.a : (isArr(probe.accept) ? probe.accept.join(", ") : "");
    return G.SMD_AI.vivaJudge(probe.q, keyPoints, given).then(function (r) {
      // A quota/rate response carries a real, server-written message ("MaiK usage limit reached
      // for now...") - surface it verbatim rather than collapsing every non-verdict outcome to
      // the same generic "server" error, which is honest about failing but tells the student
      // nothing about WHY (a real cap looks identical to a dropped connection otherwise).
      if (!r || !r.verdict) return { error: (r && r.error) || "server", message: r && r.message };
      var s = sanitize(r.feedback || "");
      return { verdict: r.verdict, feedback: s.text, blocked: s.blocked };
    }).catch(function () { return { error: "server" }; });
  }

  /* ── Patient persona simulation (pure + async) ────────────────────────── */

  function buildPatientPrompt(caseDef, question) {
    caseDef = caseDef || {};
    var p = caseDef.patient || {};
    var lines = [];
    lines.push("You are simulating a real patient in a medical student clinical examination.");
    lines.push("Stay strictly in character as the patient. Speak colloquially, plainly, and realistically.");
    lines.push("NEVER use technical medical jargon. If the doctor uses jargon (e.g. 'orthopnea', 'dyspnea', 'hemoptysis', 'paresthesia'), politely ask what that means.");
    lines.push("NEVER invent new symptoms, medications, or diseases not present in the patient record below.");
    lines.push("");
    lines.push("PATIENT IDENTITY:");
    if (p.name) lines.push("Name: " + p.name);
    if (p.age) lines.push("Age: " + p.age);
    if (p.sex) lines.push("Sex: " + p.sex);
    if (p.occupation) lines.push("Occupation: " + p.occupation);
    if (p.residence) lines.push("Residence: " + p.residence);
    lines.push("");
    if (caseDef.opening) lines.push("INITIAL PRESENTATION:\n" + caseDef.opening + "\n");
    lines.push("WHAT YOU KNOW AND FEEL (Clinical Facts):");
    var hist = caseDef.history || {};
    for (var k in hist) {
      if (Object.prototype.hasOwnProperty.call(hist, k) && hist[k] && hist[k].reply) {
        lines.push("- " + k + ": " + hist[k].reply);
      }
    }
    lines.push("");
    lines.push("DOCTOR'S QUESTION: " + String(question || "").slice(0, 300));
    lines.push("");
    lines.push("Respond in 1 to 2 short sentences as the patient speaking directly to the doctor:");
    return lines.join("\n");
  }

  /* The case facts, shaped for /clinix-patient. The server owns the role and the rules; the client
   * only ever sends authored case content plus the student's question. */
  function patientPayload(caseDef) {
    caseDef = caseDef || {};
    var p = caseDef.patient || {}, facts = [], hist = caseDef.history || {};
    for (var k in hist) {
      if (Object.prototype.hasOwnProperty.call(hist, k) && hist[k] && hist[k].reply) facts.push({ topic: k, reply: String(hist[k].reply) });
    }
    return {
      persona: { name: p.name || "", age: p.age || "", sex: p.sex || "", occupation: p.occupation || "", residence: p.residence || "" },
      opening: caseDef.opening || "",
      facts: facts
    };
  }

  function patientAvailable() {
    try { return !!(G.SMD_AI && G.SMD_AI.clinixPatient); } catch (e) { return false; }
  }

  function answerAsPatient(caseDef, question) {
    var fallback = (caseDef && caseDef.fallback) || "I am not sure what you mean, doctor. Can you ask that a different way?";
    if (!patientAvailable()) return Promise.resolve({ error: "ai-off", text: fallback });
    var payload = patientPayload(caseDef);
    if (!payload.facts.length) return Promise.resolve({ error: "no-facts", text: fallback });
    var call;
    try { call = G.SMD_AI.clinixPatient(payload, question); }
    catch (e) { call = Promise.resolve({ error: "server" }); }
    return Promise.resolve(call).then(function (r) {
      if (!r || r.error) return { error: (r && r.error) || "server", text: fallback };
      var s = sanitize(r.text || "");
      // A patient never quotes a dose back; if the model did, fall back to the scripted line
      // rather than show the teaching refusal in the patient's voice.
      if (s.blocked) return { text: fallback, blocked: true };
      return { text: s.text || fallback, blocked: false };
    }).catch(function () {
      return { error: "server", text: fallback };
    });
  }

  function isStr(x) { return typeof x === "string"; }
  function isArr(x) { return Object.prototype.toString.call(x) === "[object Array]"; }

  var API = {
    // pure, node-testable
    buildPrompt: buildPrompt,
    buildPatientPrompt: buildPatientPrompt,
    looksLikeDose: looksLikeDose,
    stripMarkers: stripMarkers,
    sanitize: sanitize,
    EXAM_VOCAB: EXAM_VOCAB,
    DOSE_REFUSAL: DOSE_REFUSAL,
    // browser
    answer: answer,
    answerAsPatient: answerAsPatient,
    patientAvailable: patientAvailable,
    patientPayload: patientPayload,
    judgeVivaAnswer: judgeVivaAnswer,
    vivaAvailable: vivaAvailable,
    available: available,
    widenScope: widenScope
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (typeof window !== "undefined") window.SMD_CLINIX_TUTOR = API;
})();
