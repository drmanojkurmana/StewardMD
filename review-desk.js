/* StewardMD - Clinical review desk (window.SMD_REVIEW).
 *
 * Everything clinical in the app that was compiled with AI assistance (Knowledge Library protocols,
 * specialty kits, consent templates) carries review.status "ai_drafted" and says "pending clinical
 * review" until a named clinician reviews it. This desk is where a reviewer does that: list, read,
 * decide (approve, approve with minor edits, needs changes), comment, then export the decisions as one
 * signed-by-name JSON file through the share sheet. The owner applies an export with
 *   node scripts/apply-reviews.mjs <file.json>
 * which sets review.status "reviewed" and the reviewer on each approved item and writes "needs
 * changes" feedback to vault/handoff/review-feedback.md. Nothing is uploaded from here (wave 2 syncs it).
 * Decisions are kept on this phone (content ids and comments only, never patient data).
 * Flag: smd_review_desk (default ON, reachable from Home > Add Tool > Review content). Buildless ES5.
 * The Tokós tab lists the CTG trainer's pending approvals: one item per case in tokos/decks/ctg.json (the
 * suggested labels a doctor confirms) and one per teaching text block (rationale, checklist wording, caliper
 * verdicts). "Read it" opens a case straight in Tokós (TOKOS.openCase, which loads Tokós first) and shows a text block here.
 * Tokós 2.0 adds one item per Learn unit, question-bank topic (its key flags), drill, the labour simulator, calculator,
 * explorer and ultrasound clinic (teaching points); their state comes from tokos/reviews.json (apply-reviews.mjs writes
 * it). Units holding lessons with review.verify (numbers written without the source open) are listed first.
 * A fifth tab, "Clinical updates", appears only for registered bulletin signers and owners; it is drawn by
 * bulletins-desk.js (SMD_BULLETINS_DESK) and, unlike the tabs above, talks to the server.
 */
(function (root) {
  "use strict";
  var G = root, D = root.document;
  var LS_KEY = "smd_review_decisions";
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function ms(n) { return '<span class="material-symbols-outlined kit-ic" aria-hidden="true">' + n + "</span>"; }
  function toast(m) { try { (G.toast || G.SMD_toast) && (G.toast || G.SMD_toast)(m); } catch (e) {} }
  var DECISIONS = [["approve", "Approve as it is"], ["approve-minor", "Approve after the minor edits I describe"], ["changes", "Needs changes before use"]];
  var KINDS = [["protocol", "Protocols"], ["kit", "Specialty kits"], ["consent", "Consent templates"], ["tokos", "Tokós"], ["narke", "Anaesthetica"], ["otos", "Otós"], ["neuron", "Neûron"], ["psyche", "Psychē"], ["osteon", "Ostéon"]];
  // Specialty-engine hosts with a Review Desk tab: display name, data base, models global, loader global.
  var SPEC = { tokos: { name: "Tokós", base: "SMD_TOKOS_BASE", dir: "/tokos/", models: "TOKOS_MODELS", loader: "TOKOS_LOADER" },
    narke: { name: "Anaesthetica", base: "SMD_NARKE_BASE", dir: "/narke/", models: "NARKE_MODELS", loader: "NARKE_LOADER" },
    otos: { name: "Otós", base: "SMD_OTOS_BASE", dir: "/otos/", models: "OTOS_MODELS", loader: "OTOS_LOADER" },
    neuron: { name: "Neûron", base: "SMD_NEURON_BASE", dir: "/neuron/", models: "NEURON_MODELS", loader: "NEURON_LOADER" },
    psyche: { name: "Psychē", base: "SMD_PSYCHE_BASE", dir: "/psyche/", models: "PSYCHE_MODELS", loader: "PSYCHE_LOADER" },
    osteon: { name: "Ostéon", base: "SMD_OSTEON_BASE", dir: "/osteon/", models: "OSTEON_MODELS", loader: "OSTEON_LOADER" } };
  function specBase(h) { return G[SPEC[h].base] || SPEC[h].dir; }

  function loadDecisions() { try { var o = JSON.parse((G.localStorage && G.localStorage.getItem(LS_KEY)) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
  function saveDecisions(o) { try { G.localStorage.setItem(LS_KEY, JSON.stringify(o)); } catch (e) {} }
  /** Pure: the export file for a set of decisions. */
  function buildExport(dec, reviewer, now) {
    var list = Object.keys(dec).sort().map(function (k) { var d = dec[k], p = k.split(":"); return { kind: p[0], id: p.slice(1).join(":"), decision: d.decision, comment: d.comment || "", at: d.at }; });
    return { schema: 1, app: "StewardMD review desk", exportedAt: now || new Date().toISOString(), reviewer: { name: reviewer.name || "", regNo: reviewer.regNo || "", speciality: reviewer.speciality || "", verified: !!reviewer.verified }, decisions: list };
  }

  var S = { deskOn: false, kind: "protocol", sel: "", showText: false, items: { protocol: null, kit: null, consent: null, tokos: null, narke: null, otos: null, neuron: null, psyche: null, osteon: null }, specBank: { tokos: {}, narke: {}, otos: {}, neuron: {}, psyche: {}, osteon: {} }, specLearn: {}, reviewer: { name: "", regNo: "", speciality: "", verified: false }, q: "" };

  /* ---------- Tokós (CTG trainer) ---------- */
  var TOK_TEXT = [["rationale", "review", "Tokós teaching points", "The Why notes on the answer screen, English and Hindi"],
    ["checklist", "reviewChecklist", "Tokós checklist wording", "Answer options and the three FIGO next steps, English and Hindi"],
    ["calipers", "reviewCalipers", "Tokós caliper verdicts", "What the calipers say about a range or a span, English and Hindi"]];
  /** Pure: one item per CTG case (reviewed when review.complete === true) and per text block (rationale.json review state).
   * With `more` ({learn, bank, models, ledger}): the Tokós 2.0 items too, verify-first units at the top. */
  function tokosItems(deck, rat, more) {
    var cases = ((deck && deck.cases) || []).map(function (c) {
      return { id: "case-" + c.id, title: "Tokós CTG case " + c.id, sub: "Suggested FIGO category: " + c.figo + ((c.features && c.features.decels || []).length ? ", " + c.features.decels.length + " decelerations" : ""), status: c.review && c.review.complete === true ? "reviewed" : "ai_drafted", c: c };
    });
    var ctg = cases.concat(TOK_TEXT.map(function (t) { return { id: t[0], title: t[2], sub: t[3], status: ((rat && rat[t[1]]) || {}).status || "ai_drafted" }; }));
    if (!more) return ctg;
    var rest = tokosMore(more);
    return rest.filter(function (x) { return x.verify; }).concat(ctg, rest.filter(function (x) { return !x.verify; }));
  }
  var LEVEL = { mbbs: "MBBS", resident: "Resident" };
  /** Pure: a specialty host's items (host "tokos" by default, or "narke"). learn = learn/index.json,
   * bank = decks/mcq/index.json, models = the host's models global,
   * ledger = reviews.json items. Order: units (syllabus order), bank topics, drills, labour room, calculators, explorers, clinics. */
  function tokosMore(x, host) {
    host = host || "tokos";
    var L = x.learn || { units: [], lessons: {} }, M = x.models || {}, led = x.ledger || {}, out = [], N = SPEC[host].name;
    function add(id, title, sub, extra) {
      var it = { id: id, title: title, sub: sub, status: (led[id] && led[id].status) || "ai_drafted" };
      for (var k in extra || {}) it[k] = extra[k];
      out.push(it);
    }
    (L.units || []).forEach(function (u) {
      var v = 0;
      u.lessons.forEach(function (l) { v += ((L.lessons[l] || {}).verify || []).length; });
      add("unit-" + u.id, N + " lessons: " + u.title.en, u.lessons.length + " lessons, " + (LEVEL[u.level] || u.level) + (v ? "; " + v + " claim" + (v === 1 ? "" : "s") + " to verify first" : ""), v ? { verify: v } : null);
    });
    ((x.bank && x.bank.topics) || []).forEach(function (t) { add("bank-" + t.id, N + " questions: " + t.title.en, t.count + " questions (MedMCQA); confirm the flagged answer keys"); });
    function kind(k) { return Object.keys(M).map(function (id) { return M[id]; }).filter(function (m) { return m && m.kind === k; }).sort(function (a, b) { return a.id < b.id ? -1 : 1; }); }
    kind("drill").forEach(function (m) {
      if (m.stages) add("drill-" + m.id, N + " drill: " + m.title.en, "Emergency drill, " + m.stages.length + " steps, " + (LEVEL[m.level] || m.level));
      else if (m.init) add("sim-labour", N + " labour room: " + m.title.en, "Simulator settings: progress curves, oxytocin steps, scenarios");
    });
    kind("tool").forEach(function (m) { add("tool-" + m.id, N + " calculator: " + m.title.en, (m.sources || []).length + " reference" + ((m.sources || []).length === 1 ? "" : "s") + ", " + (m.examples || []).length + " worked examples"); });
    kind("explorer").forEach(function (m) { add("explorer-" + m.id, N + " explorer: " + m.title.en, (m.sources || []).length + " references, rules and teaching text"); });
    if (host === "narke") {
      if (M.signals) { add("clinic-capno", "Anaesthetica clinic: capnography", "Teaching points per pattern, synthetic signals"); add("clinic-monitor", "Anaesthetica clinic: monitor reading", "Teaching points per crisis scenario, synthetic signals"); }
      return out;
    }
    if (host === "otos") { // the four labs: rules, cases and findings in each lab's content file (S.otosLabs)
      [["hearing", "Hearing Lab"], ["vertigo", "Vertigo Lab"], ["ear", "Ear Lab"], ["scope", "Scope Lab"]].forEach(function (l) { if (M[l[0]]) add("lab-" + l[0], "Otós: " + l[1], "Cases, findings and teaching text, English and Hindi"); });
      return out;
    }
    if (host === "neuron") { // the check table (signs of every lesion) and the patients
      [["lesion", "Lesion Lab", "Signs of each lesion, patients and teaching text"], ["stroke", "Stroke Lab", "20 patients: NIHSS, CT reports, decisions and doses"], ["eeg", "EEG Lab", "24 records and teaching text"], ["nerve", "Nerve Lab", "16 studies, normal limits and teaching text"]].forEach(function (l) { if (M[l[0]]) add("lab-" + l[0], "Neûron: " + l[1], l[2] + ", English and Hindi"); });
      return out;
    }
    if (host === "psyche") { // the content files as they stand: doses, blood test schedules, the Act, tests and cases
      [["duty", "On duty", "Agitated patient, observation limits, the Act's deadlines, ward calls and the safety plan"], ["clinic", "Clinic", "Blood test schedules, late injections, switching and side effects"], ["tests", "Tests", "Personality statements, word lists and the guide to licensed tests"], ["mse", "Mental state cases", "22 cases, English and Hindi"]].forEach(function (l) { add("lab-" + l[0], "Psychē: " + l[1], l[2]); });
      return out;
    }
    if (host === "osteon") { // the content files as they stand: every line, limit and date a doctor reads
      [["duty", "Duty", "Limb in danger steps, clock deadlines and 18 ward calls"], ["fractures", "Fractures", "49 cards: checks, limits, plaster, surgery and follow-up"], ["clinic", "Clinic", "Follow-up dates, clot prevention, joint fluid, injections, clubfoot, hip scans, curves, examination"], ["tools", "Tools", "Scores, screw sizes, approaches, traction, tourniquet and patient sheets"], ["films", "X-ray trainer", "27 films, English and Hindi"]].forEach(function (l) { add("lab-" + l[0], "Ostéon: " + l[1], l[2]); });
      return out;
    }
    if (host !== "tokos") return out;
    add("clinic-fetal-planes", "Tokós clinic: fetal ultrasound planes", "Teaching points per plane (ISUOG), English and Hindi");
    add("clinic-hc-biometry", "Tokós clinic: fetal head circumference", "Teaching points, HC scoring bands and GA from HC");
    var K = x.clinic;
    if (K) { // the Clinic tab's bedside cards (tokos/clinic.json): each emergency and reference card, the visits, the problem list
      var chk = K.checked ? "values checked " + K.checked : "values checked against the named guidelines";
      (K.emergencies || []).forEach(function (e) { add("clinic-em-" + e.id, "Tokós Clinic emergency: " + e.title, (e.steps || []).length + " steps, " + (e.drugs || []).length + " drug doses; " + chk); });
      (K.quick || []).forEach(function (q) { add("clinic-ref-" + q.id, "Tokós Clinic reference: " + q.title, (q.rows || []).length + " rows; " + chk); });
      (K.trees || []).forEach(function (t) { add("clinic-tree-" + t.id, "Tokós Clinic decision tree: " + t.title, Object.keys(t.nodes || {}).length + " questions and outcomes; " + chk); });
      if (K.antenatal) add("clinic-antenatal", "Tokós Clinic: antenatal visits", (K.antenatal.visits || []).length + " visits and the every-visit checklist; " + chk);
      if (K.navigator) add("clinic-nav", "Tokós Clinic: by problem", K.navigator.length + " problems and where each one leads");
    }
    return out;
  }
  function words(s) { var w = String(s || "").replace(/_/g, " ").replace(/\./g, ": "); return w.charAt(0).toUpperCase() + w.slice(1); }
  function tokosCaseHtml(c) {
    var TD = G.TOKOS_CTG, sug = TD && TD.suggestedReview ? TD.suggestedReview(c) : { figo: c.figo, acidosis: c.acidosis };
    var opts = (TD && TD.L10N && TD.L10N.en.opts) || {}, f = c.features || {}, o = c.outcome || {};
    // "Present, under 3 min" when the checklist label already names the class, else "Normal (110 to 160)"
    function opt(q, v) { var o = opts[q] && opts[q][v], w = words(v); return !o ? w : o.toLowerCase().indexOf(w.toLowerCase()) === 0 ? o : w + " (" + o + ")"; }
    var types = {}, maxD = 0;
    (f.decels || []).forEach(function (d) { types[d.subtypeSuggested] = (types[d.subtypeSuggested] || 0) + 1; if (d.durationSec > maxD) maxD = d.durationSec; });
    var typeLine = Object.keys(types).map(function (k) { return types[k] + " " + k; }).join(", ");
    var rows = [
      ["FIGO category", words(sug.figo)],
      ["Baseline", sug.baselineClass ? opt("baseline", sug.baselineClass) + (f.baseline != null ? ", " + f.baseline + " bpm" : "") : ""],
      ["Variability", sug.variability ? opt("variability", sug.variability) : ""],
      ["Decelerations", sug.decels ? opt("decels", sug.decels) + (maxD ? ", longest " + Math.round(maxD) + " s" : "") : ""],
      ["Deceleration types (suggested)", typeLine ? typeLine + (sug.decelType ? "; Resident graded as " + sug.decelType : "; mixed, so not graded") : "none"],
      ["Contractions", sug.uc ? opt("uc", sug.uc) + (f.contractions && f.contractions.per10 != null ? ", " + f.contractions.per10 + " per 10 min" : "") : ""],
      ["Acidosis class", words(sug.acidosis) + (o.pH != null ? ", pH " + o.pH : "") + (o.BDecf != null ? ", BDecf " + o.BDecf : "")]
    ].filter(function (r) { return r[1]; });
    return '<section class="kit-card rv-tok" aria-label="Labels to confirm"><h3>' + ms("monitor_heart") + "Labels to confirm</h3>" +
      '<dl class="rv-kv">' + rows.map(function (r) { return "<div><dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd></div>"; }).join("") + "</dl>" +
      (c.qualityNote ? '<p class="kit-muted"><b>Signal quality:</b> ' + esc(c.qualityNote) + "</p>" : "") +
      '<p class="kit-muted">Rule-based suggestions. Approve confirms them as this case’s answer key. If any is wrong, choose Needs changes and give the right label.</p></section>';
  }
  function tokosTextHtml(id) {
    var R = S.tokosRat || {}, rows = [];
    if (id === "rationale") Object.keys(R).filter(function (k) { return k !== "v" && !/^review/.test(k); }).forEach(function (k) { rows.push([words(k), R[k].en, R[k].hi]); });
    else if (id === "checklist") { var L = G.TOKOS_CTG && G.TOKOS_CTG.L10N; if (L) Object.keys(L.en.opts).forEach(function (q) { Object.keys(L.en.opts[q]).forEach(function (v) { rows.push([words(q) + ": " + words(v), L.en.opts[q][v], (L.hi.opts[q] || {})[v]]); }); }); }
    else if (id === "calipers") { var W = G.TOKOS_CALIPERS && G.TOKOS_CALIPERS.WORDS; if (W) ["reduced", "normal", "increased", "short", "decel", "prolonged", "over5"].forEach(function (k) { rows.push([words(k), W.en[k], W.hi[k]]); }); }
    else rows = tokosMoreRows(id, S.kind);
    if (rows === null) return '<p class="kit-muted">Loading…</p>';
    if (!rows.length) return '<p class="kit-muted">This text could not be loaded here. Open ' + esc((SPEC[S.kind] || SPEC.tokos).name) + " once, then try again.</p>";
    return '<ol class="rv-text">' + rows.map(function (r) { return '<li><span class="rv-s">' + esc(r[0]) + "</span><p>" + esc(r[1]) + '</p><p lang="hi">' + esc(r[2] || "") + "</p></li>"; }).join("") + "</ol>";
  }
  // Rows [label, English, Hindi] for a Tokós 2.0 item; null while a bank topic file loads (it repaints when done).
  function tokosMoreRows(id, host) {
    host = host || "tokos";
    var M = G[SPEC[host].models] || {}, m, rows = [], L = S.specLearn[host], bank = S.specBank[host];
    function tt(o) { return o && typeof o === "object" ? o : { en: o == null ? "" : String(o), hi: "" }; }
    function srcs(list) { (list || []).forEach(function (x) { rows.push(["Reference", x.label || x.url || String(x), ""]); }); }
    function bilingual(o, path, depth, out) { // every {en, hi} under o as [path, en, hi]; functions skipped, depth capped
      if (!o || typeof o !== "object" || depth > 6) return;
      if (typeof o.en === "string" && typeof o.hi === "string") { out.push([path, o.en, o.hi]); return; }
      Object.keys(o).forEach(function (k) {
        if (typeof o[k] === "function" || (!depth && (k === "sources" || k === "subtitle"))) return;
        bilingual(o[k], path ? path + "." + k : k, depth + 1, out);
      });
    }
    if (/^unit-/.test(id) && L) {
      var u = (L.units || []).filter(function (x) { return "unit-" + x.id === id; })[0];
      if (u) u.lessons.forEach(function (lid) {
        var l = L.lessons[lid] || {};
        (l.verify || []).forEach(function (v) { rows.push(["Verify first: " + (l.title || {}).en, v, ""]); });
      });
      if (u) u.lessons.forEach(function (lid) { var l = L.lessons[lid] || {}; rows.push([lid, tt(l.title).en + ". " + tt(l.idea).en, tt(l.title).hi + (tt(l.idea).hi ? "। " + tt(l.idea).hi : "")]); });
    } else if (/^bank-/.test(id)) {
      var tid = id.slice(5), f = bank[tid];
      if (f === undefined) {
        bank[tid] = null;
        G.fetch(specBase(host) + "decks/mcq/" + tid + ".json").then(function (r) { return r.ok ? r.json() : { items: [] }; }).then(function (d) { bank[tid] = d.items || []; render(); }, function () { bank[tid] = []; render(); });
        return null;
      }
      if (f === null) return null;
      f.filter(function (q) { return q.flags && q.flags.length; }).forEach(function (q) { rows.push(["Flags: " + q.flags.join(", "), q.q + " Key: " + (q.o || [])[q.a], q.exp ? "Explanation: " + String(q.exp).slice(0, 300) : ""]); });
      if (!rows.length && f.length) rows.push(["No flagged keys", f.length + " questions; none carries a key flag. Sample a few in " + SPEC[host].name + ".", ""]);
    } else if (/^drill-/.test(id) && (m = M[id.slice(6)]) && m.stages) {
      m.stages.forEach(function (st) {
        var ok = (st.options || []).filter(function (o) { return o.correct; })[0];
        rows.push([st.id, tt(st.prompt).en + (ok ? " Answer: " + tt(ok.text).en + " " + tt(ok.feedback).en : ""), tt(st.prompt).hi + (ok ? " " + tt(ok.text).hi : "")]);
      });
      srcs(m.sources);
    } else if (id === "sim-labour" && (m = M.labour)) {
      Object.keys(m.SCENARIOS || {}).forEach(function (k) { var sc = m.SCENARIOS[k]; rows.push(["Scenario " + k + " (" + sc.level + ")", tt(sc.brief).en, tt(sc.brief).hi]); });
      rows.push(["Oxytocin steps", JSON.stringify(m.OXY_STEPS), ""]);
      rows.push(["Labour progress (Zhang 2010)", JSON.stringify(m.ZHANG), ""]);
      srcs(m.sources);
    } else if (/^(tool|explorer)-/.test(id) && (m = M[id.replace(/^(tool|explorer)-/, "")])) {
      (m.examples || []).forEach(function (e) { rows.push(["Worked example", JSON.stringify(e.values) + " gives " + JSON.stringify(e.expect), ""]); });
      if (m.subtitle) rows.push(["What it shows", tt(m.subtitle).en, tt(m.subtitle).hi]);
      if (host === "narke" && /^explorer-/.test(id)) bilingual(m, "", 0, rows); // Narkē explorers carry no examples: list every {en, hi} they show
      srcs(m.sources);
    } else if ((host === "psyche" || host === "osteon") && /^lab-/.test(id)) { // most lines are English only, so every line is listed with where it sits
      (function walk(v, at) {
        if (typeof v === "string") { if (/\s/.test(v)) rows.push([at, v, ""]); } else if (v && typeof v === "object") { if (typeof v.en === "string") rows.push([at, v.en, v.hi || ""]); else Object.keys(v).forEach(function (k) { walk(v[k], at ? at + " " + k : k); }); }
      })(((host === "osteon" ? S.osteonLabs : S.psycheLabs) || {})[id.slice(4)], "");
    } else if ((host === "otos" || host === "neuron") && /^lab-/.test(id)) {
      (((host === "neuron" ? S.neuronLabs : S.otosLabs) || {})[id.slice(4)] || []).forEach(function (d) { bilingual(d, "", 0, rows); });
    } else if (host === "narke" && /^clinic-(capno|monitor)$/.test(id) && (m = M.signals)) {
      var T = id === "clinic-capno" ? m.CAPNO : m.MONITOR;
      Object.keys(T || {}).forEach(function (k) {
        var c = T[k], h = tt(c.title).en;
        if (c.scene) rows.push([h + ": scene", tt(c.scene).en, tt(c.scene).hi]);
        if (c.describe) rows.push([h + ": trace", tt(c.describe).en, tt(c.describe).hi]);
        (c.points || []).forEach(function (pt) { rows.push([h, pt.en, pt.hi]); });
      });
      Object.keys(m.SOURCES || {}).forEach(function (k) { rows.push(["Reference", m.SOURCES[k].label, ""]); });
    } else if (host === "tokos" && /^clinic-(em-|ref-|tree-|antenatal$|nav$)/.test(id)) {
      var K = S.tokosClinic, refs = (K && K.refs) || {};
      function refRows(list) { (list || []).forEach(function (k) { if (refs[k]) rows.push(["Reference", refs[k].label + " " + refs[k].url, ""]); }); }
      if (!K) return rows;
      var e = /^clinic-em-/.test(id) && (K.emergencies || []).filter(function (x) { return "clinic-em-" + x.id === id; })[0];
      var q = /^clinic-ref-/.test(id) && (K.quick || []).filter(function (x) { return "clinic-ref-" + x.id === id; })[0];
      var seen = [];
      function keep(list) { (list || []).forEach(function (k) { if (seen.indexOf(k) < 0) seen.push(k); }); }
      if (e) {
        rows.push(["Recognise", e.recognise, ""]); keep(e.recogniseRefs);
        (e.steps || []).forEach(function (x, i) { rows.push(["Step " + (i + 1), x.t, ""]); keep(x.refs); });
        (e.drugs || []).forEach(function (x) { rows.push(["Dose: " + x.name, x.dose + (x.caution ? " Caution: " + x.caution : ""), ""]); keep(x.refs); });
      } else if (q) {
        (q.rows || []).forEach(function (r) { rows.push([r[0], r[1], ""]); }); keep(q.refs);
      } else if (id === "clinic-antenatal" && K.antenatal) {
        (K.antenatal.visits || []).forEach(function (v) { (v.items || []).forEach(function (x) { rows.push([v.title + " (" + v.when + ")", x.t, ""]); keep(x.refs); }); });
        (K.antenatal.every || []).forEach(function (x) { rows.push(["Every visit", x.t, ""]); keep(x.refs); });
        if (K.antenatal.note) { rows.push(["Note", K.antenatal.note, ""]); keep(K.antenatal.noteRefs); }
      } else if (/^clinic-tree-/.test(id)) {
        var tr = (K.trees || []).filter(function (x) { return "clinic-tree-" + x.id === id; })[0];
        if (tr) {
          keep(tr.refs);
          Object.keys(tr.nodes || {}).forEach(function (k) {
            var nd = tr.nodes[k];
            if (nd.opts) rows.push(["Question " + k, nd.q + " " + nd.opts.map(function (o) { return o[0] + " leads to " + o[1]; }).join("; "), ""]);
            else { rows.push(["Outcome " + k, nd.out, ""]); keep(nd.refs); }
          });
        }
      } else if (id === "clinic-nav") {
        (K.navigator || []).forEach(function (n) { rows.push([n.group + ": " + n.title, n.links.map(function (l) { return l.title || (l.kind + " " + l.id); }).join("; "), ""]); });
      }
      refRows(seen);
    } else if (host === "tokos" && /^clinic-/.test(id) && G.TOKOS_US) {
      var U = G.TOKOS_US;
      if (id === "clinic-fetal-planes") Object.keys(U.PLANES).forEach(function (k) { U.PLANES[k].points.forEach(function (pt) { rows.push([words(k), pt.en, pt.hi]); }); });
      else { U.HC_POINTS.points.forEach(function (pt) { rows.push(["Head circumference", pt.en, pt.hi]); }); U.HC_BANDS.forEach(function (b) { rows.push(["Scoring band " + b.id, "Error up to " + b.maxPct + "% of the sonographer's HC (Tokós choice, not a guideline)", ""]); }); }
      Object.keys(U.SOURCES).forEach(function (k) { rows.push(["Reference", U.SOURCES[k].label, ""]); });
    }
    return rows;
  }
  // Tokós loads lazily (tokos-loader.js): its code (checklist words, suggested labels, caliper words) loads with the tab.
  function loadTokos() {
    var base = G.SMD_TOKOS_BASE || "/tokos/", L = G.TOKOS_LOADER;
    function j(p) { return G.fetch(base + p).then(function (r) { if (!r.ok) throw new Error(p + " " + r.status); return r.json(); }); }
    // Tokós switched off (smd_tokos "0" / ?tokos=0): list its content from the data files only, never load its code.
    var code = L && L.load && (!L.enabled || L.enabled()) ? L.load().then(null, function () {}) : Promise.resolve();
    function soft(p) { return j(p).then(null, function () { return null; }); } // Tokós 2.0 files: a missing one lists nothing
    return Promise.all([j("decks/ctg.json"), j("rationale.json"), code, soft("learn/index.json"), soft("decks/mcq/index.json"), soft("reviews.json"), soft("clinic.json")]).then(function (res) {
      S.tokosRat = res[1]; S.specLearn.tokos = res[3]; S.tokosClinic = res[6];
      return tokosItems(res[0], res[1], { learn: res[3], bank: res[4], models: G.TOKOS_MODELS, ledger: res[5] && res[5].items, clinic: res[6] });
    });
  }
  // Narkē: learn, bank and reviews from its data files; its code (models) loads only when it is switched on.
  function loadNarke() { return loadSpec("narke"); }
  function loadSpec(host) {
    var base = specBase(host), L = G[SPEC[host].loader];
    function soft(p) { return G.fetch(base + p).then(function (r) { return r.ok ? r.json() : null; }).then(null, function () { return null; }); }
    var code = L && L.load && (!L.enabled || L.enabled()) ? L.load().then(null, function () {}) : Promise.resolve();
    var labs = host === "otos" ? ["hearing/cases.json", "vertigo/cases.json", "vertigo/manoeuvres.json", "ear/findings.json", "scope/content.json"].map(soft) : host === "neuron" ? ["lesion/cases.json", "stroke/cases.json", "eeg/cases.json", "nerve/cases.json", "nerve/norms.json"].map(soft) : host === "psyche" ? ["duty.json", "clinic.json", "tests.json", "mse/cases.json"].map(soft) : host === "osteon" ? ["duty.json", "fractures.json", "clinic.json", "tools.json", "films/cases.json"].map(soft) : [];
    return Promise.all([code, soft("learn/index.json"), soft("decks/mcq/index.json"), soft("reviews.json")].concat(labs)).then(function (res) {
      S.specLearn[host] = res[1];
      if (host === "neuron") S.neuronLabs = { lesion: [res[4]], stroke: [res[5]], eeg: [res[6]], nerve: [res[7], res[8]] };
      else if (host === "psyche") S.psycheLabs = { duty: res[4], clinic: res[5], tests: res[6], mse: res[7] };
      else if (host === "osteon") S.osteonLabs = { duty: res[4], fractures: res[5], clinic: res[6], tools: res[7], films: res[8] };
      else if (labs.length) S.otosLabs = { hearing: [res[4]], vertigo: [res[5], res[6]], ear: [res[7]], scope: [res[8]] };
      return tokosMore({ learn: res[1], bank: res[2] && res[2].source === "prepnucleus" ? null : res[2], // PrepNucleus questions are reviewed there
        models: G[SPEC[host].models], ledger: res[3] && res[3].items }, host);
    });
  }
  function loadItems(kind) {
    if (S.items[kind]) return Promise.resolve(S.items[kind]);
    var p = kind === "protocol" ? (G.SMD_KBPROTO && G.SMD_KBPROTO.loadIndex ? G.SMD_KBPROTO.loadIndex().then(function (idx) { return (idx.protocols || []).map(function (x) { return { id: x.id, title: x.title, sub: (G.SMD_KBPROTO.subjectLabel ? G.SMD_KBPROTO.subjectLabel(x.subject) : x.subject), status: x.status }; }); }) : Promise.resolve([]))
      : kind === "tokos" ? (G.fetch ? loadTokos() : Promise.resolve([]))
      : kind === "narke" ? (G.fetch ? loadNarke() : Promise.resolve([]))
      : kind === "otos" || kind === "neuron" || kind === "psyche" || kind === "osteon" ? (G.fetch ? loadSpec(kind) : Promise.resolve([]))
      : kind === "kit" ? (G.SMD_KITS && G.SMD_KITS.loadKits ? G.SMD_KITS.loadKits().then(function (b) { return (b.kits || []).map(function (k) { return { id: k.id, title: k.label, sub: (k.sections || []).length + " sections, " + (k.tools || []).length + " tools", status: (k.review || {}).status }; }); }) : Promise.resolve([]))
      : (G.SMD_DOCS && G.SMD_DOCS.load ? G.SMD_DOCS.load().then(function (b) { return (b.consent || []).map(function (c) { return { id: c.id, title: c.title.en, sub: "English, Telugu, Hindi", status: (c.review || {}).status }; }); }) : Promise.resolve([]));
    return p.then(function (list) { S.items[kind] = list; return list; }, function () { return []; });
  }
  function reviewer() {
    var r = S.reviewer;
    if (!r.name) { try { var p = G.SMD_ACCOUNT && G.SMD_ACCOUNT.profile && G.SMD_ACCOUNT.profile(); r.name = (p && (p.name || p.displayName)) || ""; } catch (e) {} }
    return r;
  }
  function statusPill(st) { return st === "reviewed" || st === "approved" ? '<span class="rv-pill ok">' + (st === "approved" ? "Approved" : "Reviewed") + "</span>" : '<span class="rv-pill">Pending review</span>'; }
  function decPill(d) { if (!d) return ""; var lab = { approve: "You approved", "approve-minor": "You approved with edits", changes: "You asked for changes" }[d.decision]; return '<span class="rv-pill mine">' + esc(lab) + "</span>"; }

  function rowsHtml(shown, dec) {
    return shown.map(function (x) {
      return '<button type="button" class="rv-row' + (S.sel && x.id === S.sel ? ' on" aria-current="true' : "") + '" data-rv-act="sel:' + esc(x.id) + '"><span class="rv-t">' + esc(x.title) + '</span><span class="rv-s">' + esc(x.sub || "") + "</span><span>" + statusPill(x.status) + decPill(dec[S.kind + ":" + x.id]) + "</span></button>";
    }).join("");
  }
  function render() {
    var el = D && D.getElementById("smdReview"); if (!el) return;
    var body = el.querySelector(".kit-sheet-body"), top = body.scrollTop, dec = loadDecisions(), n = Object.keys(dec).length, html;
    var pend = (S.deskOn && G.SMD_BULLETINS_DESK && G.SMD_BULLETINS_DESK.pendingTotal) ? G.SMD_BULLETINS_DESK.pendingTotal() : 0;
    var kinds = KINDS.concat(S.deskOn ? [["bulletin", "Clinical updates" + (pend ? " (" + pend + ")" : "")], ["prep", "PrepNucleus reports"]] : []);
    var tabs = '<div class="kit-row" role="tablist">' + kinds.map(function (k) { return '<button type="button" role="tab" class="kit-seg' + (S.kind === k[0] ? " on" : "") + '" data-rv-act="kind:' + k[0] + '" aria-selected="' + (S.kind === k[0]) + '">' + k[1] + "</button>"; }).join("") + "</div>";
    if (S.kind === "bulletin") {
      body.innerHTML = '<div class="kit dl">' + (G.SMD_BULLETINS_DESK ? G.SMD_BULLETINS_DESK.html(tabs) : tabs) + "</div>"; body.scrollTop = top;
      return;
    }
    if (S.kind === "prep") { body.innerHTML = '<div class="kit dl">' + prepHtml(tabs) + "</div>"; body.scrollTop = top; return; }
    var list = S.items[S.kind], split = !!list && splitOn(), listTop = 0, detail = "", olist;
    if (split && (olist = body.querySelector(".rv-split-list"))) listTop = olist.scrollTop;
    if (!list) { loadItems(S.kind).then(render); html = tabs + '<p class="kit-muted">Loading…</p>'; }
    if (list && S.sel) {
      var it = list.filter(function (x) { return x.id === S.sel; })[0] || { id: S.sel, title: S.sel }, d = dec[S.kind + ":" + S.sel] || {}, r = reviewer();
      var tokText = (S.kind === "tokos" || S.kind === "narke" || S.kind === "otos" || S.kind === "neuron" || S.kind === "psyche" || S.kind === "osteon") && !it.c;
      detail = (split ? "" : '<button type="button" class="kit-link" data-rv-act="back">' + ms("arrow_back") + "Back to the list</button>") + "<h2 class=\"dl-h\">" + esc(it.title) + "</h2>" + statusPill(it.status) +
        (it.c ? tokosCaseHtml(it.c) : "") +
        '<div class="kit-row"><button type="button" class="kit-pill" data-rv-act="read"' + (tokText ? ' aria-expanded="' + S.showText + '"' : "") + ">" + ms("menu_book") + (tokText && S.showText ? "Hide the text" : "Read it") + "</button></div>" +
        (tokText && S.showText ? tokosTextHtml(it.id) : "") +
        '<div class="kit-grid"><label class="kit-field wide" for="rv_dec"><span class="kit-fl">Your decision</span><select id="rv_dec" class="kit-inp"><option value=""></option>' +
        DECISIONS.map(function (x) { return '<option value="' + x[0] + '"' + (d.decision === x[0] ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select></label>" +
        '<label class="kit-field wide" for="rv_comment"><span class="kit-fl">Comments (which section, what to change, with your reference)</span><textarea id="rv_comment" rows="5" class="kit-inp">' + esc(d.comment || "") + "</textarea></label>" +
        '<label class="kit-field" for="rv_name"><span class="kit-fl">Reviewer name</span><input id="rv_name" class="kit-inp" value="' + esc(r.name) + '"></label>' +
        '<label class="kit-field" for="rv_reg"><span class="kit-fl">Registration number' + (r.verified ? " (verified)" : "") + '</span><input id="rv_reg" class="kit-inp" value="' + esc(r.regNo) + '"' + (r.verified ? " readonly" : "") + "></label></div>" +
        '<div class="kit-row"><button type="button" class="kit-add" data-rv-act="save">' + ms("task_alt") + "Save decision</button>" + (d.decision ? '<button type="button" class="kit-clear" data-rv-act="undo">Remove my decision</button>' : "") + "</div>";
    }
    if (list && (!S.sel || split)) {
      var q = S.q.toLowerCase(), shown = list.filter(function (x) { return !q || (x.title + " " + x.id).toLowerCase().indexOf(q) >= 0; });
      html = '<p class="kit-muted">Read each item, then approve it or say what needs to change. Your decisions stay on this phone until you export them.</p>' +
        '<div class="kit-row"><button type="button" class="kit-add" data-rv-act="export"' + (n ? "" : " disabled") + ">" + ms("ios_share") + "Export " + n + " decision" + (n === 1 ? "" : "s") + "</button>" +
        (G.SMD_SHARE && G.SMD_SHARE.on && G.SMD_SHARE.on() ? '<button type="button" class="kit-pill" data-rv-act="sync"' + (n ? "" : " disabled") + ">" + ms("cloud_upload") + "Send to StewardMD</button>" : "") + "</div>" + tabs +
        '<label class="kit-field wide" for="rv_q"><span class="kit-fl">Search</span><input id="rv_q" type="search" class="kit-inp" value="' + esc(S.q) + '" autocomplete="off"></label>' +
        '<p class="kit-muted" id="rv_cnt">' + shown.length + " of " + list.length + '</p><div class="rv-list" id="rv_list">' + rowsHtml(shown, dec) + "</div>";
    }
    if (list && split) html = '<div class="rv-split"><div class="rv-split-list">' + html + '</div><div class="rv-split-detail" aria-live="polite">' +
      (detail || '<p class="kit-muted rv-split-empty">Choose an item to read it and record your decision.</p>') + "</div></div>";
    else if (list && S.sel) html = detail;
    body.innerHTML = '<div class="kit dl">' + html + "</div>"; body.scrollTop = top;
    if (split && (olist = body.querySelector(".rv-split-list"))) olist.scrollTop = listTop;
  }
  /* iPad, landscape regular width (vault/plans/iPad-Standards.md rule 2): the list stays on the left and the chosen
   * item opens beside it. Phones and Split View keep the full-screen list, then item, flow. */
  function splitOn() { try { return !!(D && D.documentElement.classList.contains("smd-tablet") && G.innerWidth >= 1000); } catch (e) { return false; } }
  // PrepNucleus student reports (functions/api/prep/flag.js), owners only, read-only apart from Restore: an item that
  // three separate students reported is hidden from everyone until an owner restores it here.
  var PREP_REASON = { "wrong-key": "wrong key", unclear: "unclear", outdated: "outdated", typo: "typo", other: "other" };
  function prepToken() { try { var u = G.SMD_AUTH && G.SMD_AUTH.currentUser; return (u && u.getIdToken) ? u.getIdToken() : Promise.resolve(null); } catch (e) { return Promise.resolve(null); } }
  function prepCall(method, body) {
    return prepToken().then(function (t) {
      var h = { "Content-Type": "application/json" }; if (t) h.Authorization = "Bearer " + t;
      return G.fetch("/api/prep/flag" + (method === "GET" ? "?top=1" : ""), { method: method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    }).then(function (r) { return r.json().then(function (d) { return { status: r.status, data: d || {} }; }, function () { return { status: r.status, data: {} }; }); }, function () { return { status: 0, data: {} }; });
  }
  function loadPrep() {
    S.prep = { loading: true };
    // Owners and registered signers may also correct the reported text (review-prepfix.js).
    if (G.SMD_PREPFIX && G.SMD_PREPFIX.me) G.SMD_PREPFIX.me().then(function (m) { S.fxMe = !!(m && m.editor); if (S.kind === "prep") render(); });
    prepCall("GET").then(function (r) { S.prep = r.status === 200 ? { items: r.data.items || [] } : { err: r.status === 403 ? "Only owners and registered signers can see student reports." : r.status === 0 ? "No connection. Try again." : "The reports did not load." }; render(); });
  }
  function prepHtml(tabs) {
    if (G.SMD_PREPFIX && G.SMD_PREPFIX.active()) return G.SMD_PREPFIX.html();
    var P = S.prep;
    if (!P) { loadPrep(); P = S.prep; }
    var intro = '<p class="kit-muted">Questions students reported in PrepNucleus, most reported first. Three separate reports hide a question from everyone; Restore brings it back after you have checked it.' + (S.fxMe ? " Tap Edit to correct the wording, explanation, key point or image; the fix goes live for every student." : "") + "</p>";
    if (P.loading) return tabs + intro + '<p class="kit-muted">Loading…</p>';
    if (P.err) return tabs + intro + '<p class="kit-muted">' + esc(P.err) + '</p><div class="kit-row"><button type="button" class="kit-pill" data-rv-act="prepreload">Try again</button></div>';
    var byId = S.fxMe ? '<div class="kit-field wide pf-byid"><label for="pf_idq" class="kit-fl">Edit any question or lesson by its ID</label><div class="kit-row"><input id="pf_idq" class="kit-inp" placeholder="Q-K92-1RY-GTV" autocomplete="off" autocapitalize="characters" spellcheck="false"><button type="button" class="kit-add" data-rv-act="pfid">' + ms("edit") + 'Open</button></div><p class="kit-muted" id="pf_idmsg" role="status"></p></div>' : "";
    if (!P.items.length) return tabs + intro + byId + '<p class="kit-muted">No reports yet.</p>';
    return tabs + intro + byId + '<div class="rv-list">' + P.items.map(function (x) {
      var why = Object.keys(x.reasons || {}).map(function (k) { return (PREP_REASON[k] || k) + " " + x.reasons[k]; }).join(", ");
      return '<div class="rv-row"><span class="rv-t">' + esc(x.module || "") + " · " + esc(x.itemId) + '</span><span class="rv-s">' + esc(x.subject || "") + " · " + x.n + " report" + (x.n === 1 ? "" : "s") + (why ? ": " + esc(why) : "") + "</span>" +
        "<span>" + (x.hidden ? '<span class="rv-pill">Hidden</span><button type="button" class="kit-pill" data-rv-act="prepun:' + esc(x.itemId) + '">Restore</button>' : "") +
        (S.fxMe ? '<button type="button" class="kit-pill" data-rv-act="prepedit:' + esc(x.itemId) + '">' + ms("edit") + (x.itemType === "lesson" ? "Edit lesson" : "Edit question") + "</button>" : "") + "</span></div>";
    }).join("") + "</div>";
  }
  function flagOn() {
    try { var q = (G.location.search.match(/[?&]review=([^&]+)/) || [])[1]; if (q === "1" || q === "true") return true; if (q === "0" || q === "false") return false; return G.localStorage.getItem("smd_review_desk") !== "0"; } catch (e) { return true; }
  }
  function open() {
    if (!D || !flagOn()) return;
    var el = D.getElementById("smdReview");
    if (!el) {
      el = D.createElement("div"); el.id = "smdReview"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Clinical review");
      el.innerHTML = '<div class="kit-sheet"><header class="kit-sheet-top"><button type="button" class="kit-x" data-rv-act="close" aria-label="Close review desk">' + ms("close") + '</button><h1>Clinical review</h1><span></span></header><div class="kit-sheet-body"></div></div>';
      D.body.appendChild(el);
    }
    el.classList.add("on"); D.documentElement.classList.add("kit-lock");
    if (G.SMD_RX && G.SMD_RX.verifiedInfo) G.SMD_RX.verifiedInfo().then(function (v) { if (v && v.verified && v.regNo) { S.reviewer.regNo = v.regNo; S.reviewer.verified = true; } }, function () {});
    if (G.SMD_BULLETINS_DESK && !S.deskOn) G.SMD_BULLETINS_DESK.probe().then(function (on) {
      if (!on) { S.wantBulletin = false; return; }
      S.deskOn = true;
      if (S.wantBulletin) { S.wantBulletin = false; S.kind = "bulletin"; S.sel = ""; G.SMD_BULLETINS_DESK.reset(); }
      render();
    }, function () {});
    else if (S.deskOn && S.wantBulletin) { S.wantBulletin = false; S.kind = "bulletin"; S.sel = ""; G.SMD_BULLETINS_DESK.reset(); }
    render();
  }
  function close() { var el = D && D.getElementById("smdReview"); if (el) el.classList.remove("on"); if (!(D.getElementById("smdKit") || {}).classList || !D.getElementById("smdKit").classList.contains("on")) D.documentElement.classList.remove("kit-lock"); }
  function share(text, name) {
    var C = G.Capacitor, P = (C && C.Plugins) || {}, native = false;
    try { native = !!(C && (C.isNativePlatform ? C.isNativePlatform() : C.isNative)); } catch (e) {}
    if (native && P.Filesystem && P.Share) {
      P.Filesystem.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" }).then(function (r) { try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e0) {} return P.Share.share({ title: "StewardMD review", url: r.uri, dialogTitle: "Send your review" }); }).catch(function () { toast("Could not open the share sheet."); });
      return;
    }
    try { G.navigator.clipboard.writeText(text).then(function () { try { G.SMD_HAPTICS && G.SMD_HAPTICS.success(); } catch (e0) {} toast("Review copied. Paste it into an email to the StewardMD team."); }, function () { toast("Copy is blocked here."); }); } catch (e) { toast("Copy is blocked here."); }
  }
  function onClick(e) {
    var b = e.target && e.target.closest && e.target.closest("[data-rv-act]"); if (!b || !b.closest("#smdReview")) return;
    var act = b.getAttribute("data-rv-act"), i = act.indexOf(":"), cmd = i < 0 ? act : act.slice(0, i), arg = i < 0 ? "" : act.slice(i + 1);
    if (cmd === "close") { close(); return; }
    if (cmd === "pfid" && G.SMD_PREPFIX) {
      var idm = D.getElementById("pf_idmsg"), idq = D.getElementById("pf_idq");
      if (idm) idm.textContent = "Looking it up…";
      G.SMD_PREPFIX.openById(idq ? idq.value : "").then(function (m) { var e = D.getElementById("pf_idmsg"); if (e && m) e.textContent = m; });
      return;
    }
    if (/^pf/.test(cmd) && G.SMD_PREPFIX && G.SMD_PREPFIX.act(cmd, arg)) return;
    if (cmd === "prepedit") { var px = ((S.prep && S.prep.items) || []).filter(function (x) { return x.itemId === arg; })[0]; if (px && G.SMD_PREPFIX) G.SMD_PREPFIX.open(px); return; }
    if (cmd === "prepreload") { S.prep = null; render(); return; }
    if (cmd === "prepun") { prepCall("DELETE", { itemId: arg }).then(function (r) { toast(r.status === 200 ? "Restored. Students see it again within a few hours." : "Restore failed."); S.prep = null; render(); }); return; }
    if (cmd === "kind") { S.kind = arg; S.sel = ""; if (arg === "prep") S.prep = null; if (arg === "bulletin" && G.SMD_BULLETINS_DESK) G.SMD_BULLETINS_DESK.reset(); render(); return; }
    if (cmd === "sel") { S.sel = arg; S.showText = false; render(); D.querySelector("#smdReview .kit-sheet-body").scrollTop = 0; return; }
    if (cmd === "back") { S.sel = ""; render(); return; }
    if (cmd === "read") {
      D.documentElement.classList.add("kit-lock");   // closing a kit drops it; the Library needs it to sit on top
      if (S.kind === "protocol" && G.SMD_KBPROTO) G.SMD_KBPROTO.open({ id: S.sel });
      else if (S.kind === "kit" && G.SMD_KITS) G.SMD_KITS.open({ kit: S.sel });
      else if (S.kind === "consent" && G.SMD_DOCS) G.SMD_DOCS.open({ type: "consent", consentId: S.sel });
      else if (S.kind === "tokos") {
        if (/^case-/.test(S.sel)) { if (G.TOKOS && G.TOKOS.openCase) { if (G.TOKOS.openCase(S.sel.slice(5)) === false) toast("Tokós is switched off on this phone."); } else toast("Tokós is loading. Try again in a moment."); }
        else { S.showText = !S.showText; render(); }
      }
      else if (S.kind === "narke" || S.kind === "otos" || S.kind === "neuron" || S.kind === "psyche" || S.kind === "osteon") { S.showText = !S.showText; render(); }
      return;
    }
    if (cmd === "save") {
      var dv = D.getElementById("rv_dec").value, cm = D.getElementById("rv_comment").value.trim();
      S.reviewer.name = D.getElementById("rv_name").value.trim(); if (!S.reviewer.verified) S.reviewer.regNo = D.getElementById("rv_reg").value.trim();
      if (!dv) { toast("Choose a decision."); return; }
      if (dv !== "approve" && !cm) { toast("Say what needs to change."); return; }
      if (!S.reviewer.name) { toast("Add your name as the reviewer."); return; }
      var dec = loadDecisions(); dec[S.kind + ":" + S.sel] = { decision: dv, comment: cm, at: new Date().toISOString() }; saveDecisions(dec);
      toast("Decision saved on this phone."); S.sel = ""; render(); return;
    }
    if (cmd === "undo") { var d2 = loadDecisions(); delete d2[S.kind + ":" + S.sel]; saveDecisions(d2); render(); return; }
    if (cmd === "sync" && G.SMD_SHARE) {
      var sx = buildExport(loadDecisions(), reviewer());
      G.SMD_SHARE.sendReviews(sx.decisions).then(function (r) { toast(r.status === 200 ? "Sent " + r.body.count + " decision" + (r.body.count === 1 ? "" : "s") + " to StewardMD." : G.SMD_SHARE.errText(r.body.error)); });
      return;
    }
    if (cmd === "export") {
      var ex = buildExport(loadDecisions(), reviewer());
      if (!ex.reviewer.name) { toast("Open an item and add your name first."); return; }
      share(JSON.stringify(ex, null, 2), "stewardmd-review-" + ex.exportedAt.slice(0, 10) + ".json");
    }
  }
  // Typing in Search only replaces the list under it: replacing the input itself closes the phone keyboard after one letter.
  function onInput(e) {
    var el = e.target; if (!el || el.id !== "rv_q") return;
    S.q = el.value;
    var list = S.items[S.kind], box = D.getElementById("rv_list"), cnt = D.getElementById("rv_cnt");
    if (!list || !box) return render();
    var q = S.q.toLowerCase(), shown = list.filter(function (x) { return !q || (x.title + " " + x.id).toLowerCase().indexOf(q) >= 0; });
    box.innerHTML = rowsHtml(shown, loadDecisions());
    if (cnt) cnt.textContent = shown.length + " of " + list.length;
  }
  if (D && D.addEventListener && !G.__smdReviewWired) { G.__smdReviewWired = true; D.addEventListener("click", onClick, false); D.addEventListener("input", onInput, false); }

  // Weekly review push (/?rvtab=bulletins) lands here: open the desk on the Clinical updates tab.
  function openBulletins() { S.wantBulletin = true; open(); }
  var API = { open: open, openBulletins: openBulletins, close: close, _render: render, afterEdit: function (reload) { if (reload) S.prep = null; }, _buildExport: buildExport, _tokosItems: tokosItems, _tokosMore: tokosMore, _tokosMoreRows: tokosMoreRows, DECISIONS: DECISIONS };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  G.SMD_REVIEW = API;
})(typeof window !== "undefined" ? window : globalThis);
