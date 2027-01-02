/* wardsynq/wardsynq-safety.js — WardSynQ: deterministic clinical safety engine.
 *
 * The control that hazards HAZ-MED-01 (lethal interaction), HAZ-MED-02 (allergy) and HAZ-MED-03
 * (overdose) are argued against in the safety case. Everything here is deterministic and pure: same
 * inputs, same verdict, every time, no network, no model, no clock-dependent behaviour. That is the
 * whole point. A control you cannot re-run and get the same answer from is not a control you can
 * put in a safety case.
 *
 * WHAT THIS FILE IS NOT:
 *  - It holds no drug data of its own. Rule packs are INJECTED (see compileRulePack). The clinical
 *    content lives in a pack that a hospital's pharmacy owns, versions and signs off; swapping the
 *    pack must not require touching this file, and this file must stay correct for a pack it has
 *    never seen. `wardsynq-rules-stewardmd.js` is one such adapter, not a dependency.
 *  - It does not decide what happens next. It returns a verdict. The eMAR
 *    (wardsynq-meds.js) decides whether a dose moves; the UI decides what a clinician sees.
 *
 * THE OVERRIDE BOUNDARY, which is the part most likely to be eroded by a later refactor:
 * verdicts separate `blocks` (Category 1, absolute, no user may bypass) from `overridables`
 * (Category 2, bypassable only through the audited justification handshake). A finding may only
 * ever move from blocks to overridables by a deliberate, reviewed change to a rule pack's
 * disposition, never by a code change here and never by a caller passing a flag.
 *
 * node --test test/wardsynq-safety.test.mjs
 */

/** How bad a finding is, clinically. Ordered worst first. */
const SEVERITY = Object.freeze({
  CONTRAINDICATED: "contraindicated",
  MAJOR: "major",
  MODERATE: "moderate",
  MONITOR: "monitor",
});

const SEVERITY_ORDER = Object.freeze([
  SEVERITY.CONTRAINDICATED, SEVERITY.MAJOR, SEVERITY.MODERATE, SEVERITY.MONITOR,
]);

/**
 * What the system does about a finding. This is the governance boundary from the safety case, and
 * it is deliberately a separate axis from severity: severity is a clinical judgement about the
 * hazard, disposition is a policy decision about who, if anyone, may proceed anyway.
 */
const DISPOSITION = Object.freeze({
  BLOCK: "block", // Category 1: absolute hard-stop. No override exists. The transaction refuses.
  OVERRIDABLE: "overridable", // Category 2: proceed only with reason code, rationale and authentication.
  WARN: "warn", // Informational. Does not gate anything.
});

/** Allergy reaction severities that can never be overridden, whatever the rule pack says. */
const NON_OVERRIDABLE_REACTIONS = Object.freeze(["anaphylaxis", "anaphylactic", "sjs", "stevens-johnson", "ten", "toxic epidermal necrolysis", "dress"]);

class SafetyEngineError extends Error {
  constructor(message) {
    super(message);
    this.name = "SafetyEngineError";
  }
}

/* ------------------------------------------------------------------ helpers */

const lower = (v) => (typeof v === "string" ? v.trim().toLowerCase() : "");

/** Drug identity for matching. Prefers a code, falls back to the generic name. */
function drugKey(drugLike) {
  if (!drugLike) return "";
  if (typeof drugLike === "string") return lower(drugLike);
  return lower(drugLike.drugCode || drugLike.generic || drugLike.drug || drugLike.substance || "");
}

/**
 * A generic name as written on an order is rarely the pack's key ("Paracetamol 500mg tablet" vs
 * "paracetamol"). Reduce the written text to a pack key.
 *
 * Tokenise and look up, rather than scanning every key in the pack. With a real pack of several
 * thousand generics, a scan-and-regex approach costs a regex compile per key per drug, which blew
 * the 10 ms budget by an order of magnitude once measured against the full StewardMD ruleset. Set
 * lookups over a handful of tokens are constant-ish and give the same answer.
 *
 * Deliberately conservative: exact token matching only, no fuzzy matching, no stemming, no
 * prefix guessing. A near-miss must fail to resolve and surface as `unresolvedDrug` rather than
 * silently match the wrong drug. Known vocabulary mismatches are handled by an explicit alias map
 * supplied by the pack (see the adapter), never by loosening the match here.
 *
 * @param {string} text as written on the order
 * @param {object|Set} pack a compiled pack, or a bare genericIndex Set
 */
function resolveGeneric(text, pack) {
  const t = lower(text);
  if (!t) return null;
  const index = pack instanceof Set ? pack : pack.genericIndex;
  const aliases = pack instanceof Set ? null : pack.aliases;
  const hit = (candidate) => {
    if (index.has(candidate)) return candidate;
    if (aliases && aliases.has(candidate)) return aliases.get(candidate);
    return null;
  };

  const direct = hit(t);
  if (direct) return direct;

  /* A class-level entry (a key that is one of its own class tags: bare "insulin") is the LAST resort.
   * "Insulin Actrapid 10 IU" is regular insulin, and reading it as "insulin" turned a second active order
   * of the same regular insulin from SAME_DRUG_ACTIVE into a mere hypoglycaemia-class warning (R1). */
  const classLevel = (g) => !(pack instanceof Set) && pack.drugClasses && pack.drugClasses.get(g) && pack.drugClasses.get(g).has(g);
  let fallback = null;
  // Drop strength/form noise: pure numbers, units and anything starting with a digit ("500mg").
  const tokens = t.split(/[^a-z0-9-]+/).filter((w) => w.length >= 4 && !/^\d/.test(w));
  // Longest spans first, so "penicillin g" wins over "penicillin" when both are present.
  for (let span = Math.min(3, tokens.length); span >= 1; span--) {
    for (let i = 0; i + span <= tokens.length; i++) {
      const run = tokens.slice(i, i + span);
      for (const g of [hit(run.join(" ")), hit(run.join("-"))]) {
        if (g && !classLevel(g)) return g;
        if (g && !fallback) fallback = g;
      }
    }
  }
  return fallback;
}

/* ------------------------------------------------------------------ rule pack */

/**
 * Compiles a raw rule pack into indexed form.
 *
 * Done once at load, not per check, because the p95 budget for a full safety evaluation is 10 ms
 * with a hundred concurrent drugs (section 3 of the spec). Scanning every rule against every drug
 * pair on each keystroke does not fit in that budget; a class-indexed lookup does.
 *
 * Raw pack shape (all sections optional, so a site can ship only what it has):
 *   {
 *     version, generatedAt,
 *     drugClasses: { <generic>: [classTag, ...] },
 *     interactions: [ {id, subjects:[{kind:'class'|'generic', value}], severity, disposition?,
 *                      type?, mechanism?, effect?, action?, monitoring?} ],
 *     allergyClasses: { <classTag>: [member generic, ...] },
 *     crossReactivity: [ {id, groups:[classTag, classTag], likelihood, note, disposition?} ],
 *     doseLimits: { <generic>: {maxSingle:{value,unit}, maxDaily:{value,unit},
 *                               mgPerKgSingle?, mgPerKgUpToKg?, absoluteCeilingSingle?,
 *                               absoluteCeilingDaily?} },
 *     renalAdjustments: { <generic>: { <band>: {dose, note} } }, or a table's own eGFR columns:
 *                       { <generic>: { source?, method?, gfrBands: [{band, gt?, gte?, lt?, lte?, dose, capd?, hd?}] } },
 *     pregnancyLactation: { <generic>: { pregnancy?: {level, text}, lactation?: {level, text} } }
 *   }
 * A pregnancyLactation level is one of SEVERITY; its findings are always OVERRIDABLE (checkPregnancyLactation).
 */
function compileRulePack(raw) {
  if (!raw || typeof raw !== "object") throw new SafetyEngineError("a rule pack object is required");

  const drugClasses = new Map();
  for (const [generic, tags] of Object.entries(raw.drugClasses || {})) {
    drugClasses.set(lower(generic), new Set((tags || []).map(lower)));
  }

  // The index is every generic the pack knows about, from any section. A pack may list a generic
  // it has no class tags for; that drug still has to resolve, or its dose ceiling silently stops
  // being checked.
  const genericIndex = new Set(drugClasses.keys());
  for (const g of raw.generics || []) genericIndex.add(lower(g));
  for (const g of Object.keys(raw.doseLimits || {})) genericIndex.add(lower(g));
  for (const g of Object.keys(raw.renalAdjustments || {})) genericIndex.add(lower(g));
  for (const g of Object.keys(raw.pregnancyLactation || {})) genericIndex.add(lower(g));

  // Vocabulary reconciliation. Real drug data does not agree with itself: StewardMD's interaction
  // set spells amoxicillin "amoxicillin anhydrous", so an allergy list saying "amoxicillin" would
  // never match it and the shield would fail open. Aliases are supplied by the adapter that knows
  // both vocabularies; the engine only applies them.
  const aliases = new Map();
  for (const [from, to] of Object.entries(raw.aliases || {})) {
    const target = lower(to);
    if (genericIndex.has(target)) aliases.set(lower(from), target);
  }

  /* Combination products, brand -> EVERY molecule in it. An alias is 1:1 and so cannot say that
   * Bactrim is both trimethoprim and sulfamethoxazole; collapsing it to either one silently drops
   * the other, which for a sulfa-allergic patient is the allergy you most needed to catch. Only
   * molecules the pack actually knows are kept - an unknown component contributes nothing to check. */
  const combinations = new Map();
  for (const [brand, molecules] of Object.entries(raw.combinations || {})) {
    if (!Array.isArray(molecules)) continue;
    const known = [];
    for (const m of molecules) {
      const k = lower(m);
      const target = genericIndex.has(k) ? k : aliases.get(k);
      if (target && !known.includes(target)) known.push(target);
    }
    if (known.length) combinations.set(lower(brand), known);
  }

  // Index interaction rules by every subject token they mention, so a check only has to look at
  // rules that could possibly involve the drugs actually present.
  const byToken = new Map();
  const interactions = [];
  for (const rule of raw.interactions || []) {
    if (!rule || !Array.isArray(rule.subjects) || rule.subjects.length < 1) continue;
    const compiled = {
      id: rule.id || `rule-${interactions.length}`,
      type: rule.type || "pair",
      severity: SEVERITY_ORDER.includes(rule.severity) ? rule.severity : SEVERITY.MONITOR,
      disposition: rule.disposition || null, // resolved later against the policy default
      // `except`: generics that never fill this class slot (aspirin is not the NSAID of the bleeding triad).
      subjects: rule.subjects.map((s) => ({ kind: s.kind === "generic" ? "generic" : "class", value: lower(s.value),
        ...(Array.isArray(s.except) && s.except.length ? { except: s.except.map(lower) } : {}) })),
      mechanism: rule.mechanism || "",
      effect: rule.effect || "",
      action: rule.action || "",
      monitoring: rule.monitoring || "",
    };
    interactions.push(compiled);
    for (const s of compiled.subjects) {
      if (!byToken.has(s.value)) byToken.set(s.value, []);
      byToken.get(s.value).push(compiled);
    }
  }

  // Allergy class membership, indexed both ways: a substance needs its classes, and a class needs
  // its members, because an allergy may be recorded either as a specific drug or as a whole class.
  const allergyClassOf = new Map();
  const allergyMembers = new Map();
  for (const [cls, members] of Object.entries(raw.allergyClasses || {})) {
    const c = lower(cls);
    const set = new Set();
    for (const raw of (members || [])) {
      const m = lower(raw);
      if (!m) continue;
      set.add(m);
      // Index membership under BOTH vocabularies. An allergy list is written the way clinicians
      // write ("amoxicillin") while the interaction data may only know a qualified form
      // ("amoxicillin anhydrous"). An order resolves to the canonical form, so if membership were
      // indexed only under the clinician's form the class lookup would miss and the shield would
      // fail open. This is the same mismatch the aliases exist for, applied to the other side.
      const canonical = aliases.get(m);
      if (canonical) set.add(canonical);
    }
    allergyMembers.set(c, set);
    for (const m of set) {
      if (!allergyClassOf.has(m)) allergyClassOf.set(m, new Set());
      allergyClassOf.get(m).add(c);
    }
  }

  const crossReactivity = (raw.crossReactivity || []).map((x, i) => ({
    id: x.id || `xr-${i}`,
    groups: (x.groups || []).map(lower),
    likelihood: x.likelihood || "unknown",
    note: x.note || "",
    disposition: x.disposition || null,
  }));

  const doseLimits = new Map();
  for (const [generic, limits] of Object.entries(raw.doseLimits || {})) {
    doseLimits.set(lower(generic), limits);
  }

  const renalAdjustments = new Map();
  for (const [generic, bands] of Object.entries(raw.renalAdjustments || {})) {
    renalAdjustments.set(lower(generic), bands);
  }

  // Only a side with a text and a known level is a rule: a malformed entry must not read as guidance.
  const pregnancyLactation = new Map();
  const plSide = (s) => (s && typeof s.text === "string" && s.text.trim() && SEVERITY_ORDER.includes(s.level) ? { level: s.level, text: s.text.trim() } : null);
  for (const [generic, rule] of Object.entries(raw.pregnancyLactation || {})) {
    const pregnancy = plSide(rule && rule.pregnancy), lactation = plSide(rule && rule.lactation);
    if (pregnancy || lactation) pregnancyLactation.set(lower(generic), { pregnancy, lactation });
  }

  return Object.freeze({
    version: raw.version || "unversioned",
    generatedAt: raw.generatedAt || null,
    drugClasses, genericIndex, aliases, combinations, interactions, byToken,
    allergyClassOf, allergyMembers, crossReactivity,
    doseLimits, renalAdjustments, pregnancyLactation,
  });
}

/** An empty pack. Useful for tests and as an explicit "this site has no rules loaded" state. */
function emptyRulePack() {
  return compileRulePack({ version: "empty" });
}

/* ------------------------------------------------------------------ findings */

function finding(code, disposition, severity, message, extra) {
  return { code, disposition, severity, message, ...(extra || {}) };
}

/**
 * Default policy: which disposition a severity earns when a rule pack does not state one.
 * Contraindicated is an absolute stop; major needs a witnessed override; the rest inform.
 * A pack may override this per rule, which is how a site relaxes or tightens its own policy
 * without editing the engine.
 */
function defaultDisposition(severity) {
  if (severity === SEVERITY.CONTRAINDICATED) return DISPOSITION.BLOCK;
  if (severity === SEVERITY.MAJOR) return DISPOSITION.OVERRIDABLE;
  return DISPOSITION.WARN;
}

/**
 * PURE. Every molecule in what was ordered, not just the one that happened to match first.
 *
 * resolveGeneric() returns a single generic, and for a combination product that is not merely
 * incomplete - it can be WRONG. Measured 2026-09-07 against the real pack: the drug database reports
 * co-amoxiclav as "Amoxycillin + Clavulanic Acid", and because resolveGeneric tries longest token
 * spans first it matched the two-word "clavulanic acid" and never tried the one-word "amoxycillin".
 * Clavulanic acid is in no allergy class, so the penicillin shield stayed silent for the most
 * prescribed antibiotic in the country, and reported a clean check while doing it.
 *
 * Three sources, in order:
 *   1. a known combination BRAND ("Bactrim DS" -> trimethoprim + sulfamethoxazole), including the
 *      leading-word form a prescriber actually writes;
 *   2. an explicit "A + B" composition string, each part resolved on its own;
 *   3. otherwise exactly what resolveGeneric would have returned, so single-molecule drugs behave
 *      identically to before.
 *
 * Returns [] when nothing resolves, which callers report as unchecked rather than as clean.
 */
function resolveComponents(text, pack) {
  const t = String(text == null ? "" : text).trim();
  if (!t) return [];
  const combos = pack instanceof Set ? null : pack.combinations;
  if (combos) {
    const whole = combos.get(lower(t));
    if (whole) return whole.slice();
    // Leading word as written: "Pan-D 40" and "Pan D 40" are the brand "pan-d", not "pan"
    // (pantoprazole alone, dropping the domperidone); then the bare first word ("Bactrim DS").
    const w = lower(t).split(/\s+/);
    for (const k of [w[0], w[0] + "-" + (w[1] || ""), w[0].split(/[/,()+-]+/)[0]]) {
      const byFirst = k && combos.get(k);
      if (byFirst) return byFirst.slice();
    }
  }

  const parts = t.split("+").map((p) => p.replace(/\([^)]*\)/g, "").trim()).filter(Boolean);
  if (parts.length > 1) {
    const out = [];
    for (const p of parts) {
      const g = resolveGeneric(p, pack);
      if (g && !out.includes(g)) out.push(g);
    }
    if (out.length) return out;
  }
  const one = resolveGeneric(t, pack);
  return one ? [one] : [];
}

/* ------------------------------------------------------------------ checks */

/**
 * Allergy shield. HAZ-MED-02.
 *
 * Three ways a drug can conflict with a recorded allergy, in descending confidence:
 *  1. the substance itself,
 *  2. a class the substance belongs to (recorded allergy to "penicillins", ordered amoxicillin),
 *  3. a documented cross-reactivity between two classes (penicillin recorded, cephalosporin ordered).
 *
 * A verified severe reaction is a hard-stop at every level, and that is not negotiable by rule
 * pack: an unverified or mild allergy is overridable, but "documented anaphylaxis to this exact
 * substance" is the canonical Category 1 hard-stop in the safety case. Cross-reactivity is treated
 * as weaker evidence than a direct match and is overridable unless the pack says otherwise, because
 * over-blocking on presumed cross-reactivity drives clinically harmful antibiotic substitution.
 */
function checkAllergies(pack, order, allergies) {
  const out = [];
  // EVERY molecule in the product, not just the first one that matched - see resolveComponents().
  const components = resolveComponents(order.drugCode || order.drug, pack);
  const ordered0 = components.length ? null : drugKey(order);
  const orderedList = components.length ? components : (ordered0 ? [ordered0] : []);
  if (!orderedList.length) return out;

  // One finding per (kind of match, allergy), however many components of a combination trip it:
  // the messages name the product, so a second copy would say the same thing twice.
  const seen = new Set();
  const push = (f) => { const k = f.code + "|" + (f.allergyId || ""); if (seen.has(k)) return; seen.add(k); out.push(f); };

  for (const ordered of orderedList) {
  const orderedClasses = pack.allergyClassOf.get(ordered) || new Set();

  for (const allergy of allergies || []) {
    const substance = lower(allergy.substance);
    if (!substance) continue;
    const severe = isSevereReaction(allergy);
    const verified = !!allergy.verifiedBy;

    // 1. direct substance match
    if (substance === ordered) {
      push(finding(
        "ALLERGY_DIRECT",
        severe && verified ? DISPOSITION.BLOCK : DISPOSITION.OVERRIDABLE,
        SEVERITY.CONTRAINDICATED,
        `Patient has a documented ${allergy.reaction || allergy.severity || "allergy"} to ${allergy.substance}.`,
        { allergyId: allergy.id, substance: allergy.substance, matchedOn: "substance", verified },
      ));
      continue;
    }

    // 2. class membership: the allergy names a class the ordered drug belongs to, or names a
    //    substance that shares a class with it.
    const allergyClasses = pack.allergyMembers.has(substance)
      ? new Set([substance])
      : (pack.allergyClassOf.get(substance) || new Set());
    const shared = [...allergyClasses].filter((c) => orderedClasses.has(c) || (pack.allergyMembers.get(c) || new Set()).has(ordered));
    if (shared.length) {
      push(finding(
        "ALLERGY_CLASS",
        severe && verified ? DISPOSITION.BLOCK : DISPOSITION.OVERRIDABLE,
        SEVERITY.CONTRAINDICATED,
        `${order.drug} belongs to ${shared.join(", ")}, which the patient is documented allergic to (${allergy.substance}).`,
        { allergyId: allergy.id, substance: allergy.substance, matchedOn: "class", classes: shared, verified },
      ));
      continue;
    }

    // 3. cross-reactivity between the allergy's class and the ordered drug's class
    for (const xr of pack.crossReactivity) {
      const [a, b] = xr.groups;
      const allergyIn = allergyClasses.has(a) || allergyClasses.has(b) || (pack.allergyMembers.get(a) || new Set()).has(substance) || (pack.allergyMembers.get(b) || new Set()).has(substance);
      const orderIn = orderedClasses.has(a) || orderedClasses.has(b);
      if (!allergyIn || !orderIn) continue;
      // Only a real crossing counts: both on the same side is just class membership, handled above.
      const sameSide = (orderedClasses.has(a) && (allergyClasses.has(a) || (pack.allergyMembers.get(a) || new Set()).has(substance)))
        || (orderedClasses.has(b) && (allergyClasses.has(b) || (pack.allergyMembers.get(b) || new Set()).has(substance)));
      if (sameSide) continue;
      push(finding(
        "ALLERGY_CROSS_REACTIVITY",
        xr.disposition || (severe && verified ? DISPOSITION.BLOCK : DISPOSITION.OVERRIDABLE),
        severe ? SEVERITY.CONTRAINDICATED : SEVERITY.MAJOR,
        `Possible cross-reactivity (${xr.likelihood}) between documented ${allergy.substance} allergy and ${order.drug}. ${xr.note}`.trim(),
        { allergyId: allergy.id, substance: allergy.substance, matchedOn: "cross-reactivity", crossReactivityId: xr.id, likelihood: xr.likelihood, verified },
      ));
      break;
    }
  }
  }
  return out;
}

/** True when a recorded reaction is of a kind that must never be overridden. */
function isSevereReaction(allergy) {
  const reaction = lower(allergy.reaction);
  if (NON_OVERRIDABLE_REACTIONS.some((r) => reaction.includes(r))) return true;
  return lower(allergy.severity) === "severe" || lower(allergy.criticality) === "high";
}

/**
 * Drug-drug interactions. HAZ-MED-01.
 *
 * Evaluates the ordered drug against the patient's active medication list. Rules may be expressed
 * over generics or over classes; a rule fires when every one of its subjects is satisfied by a
 * DIFFERENT drug in the combined list, and at least one of them is the drug being ordered (a rule
 * that fires only among drugs the patient is already on is not caused by this order, and is
 * reported as pre-existing rather than blocking a new dose).
 */
function checkInteractions(pack, order, activeMeds, opts) {
  const out = [];
  // Every molecule in the ordered product counts as ordered: a combination interacts through each
  // of its components, and the rule candidate set is a Set, so no rule can fire twice for this.
  const orderedGenerics = resolveComponents(order.drugCode || order.drug, pack);
  if (!orderedGenerics.length) return out;

  const list = orderedGenerics.map((g) => ({ generic: g, isOrdered: true, label: order.drug }));
  // Every molecule of an active combination too: warfarin ordered on top of an active Combiflam is
  // warfarin + ibuprofen, whichever of the two happened to be prescribed first.
  for (const med of activeMeds || []) {
    for (const g of resolveComponents(med.drugCode || med.drug, pack)) list.push({ generic: g, isOrdered: false, label: med.drug || g });
  }
  if (list.length < 2) return out;

  const tokensOf = (entry) => new Set([entry.generic, ...(pack.drugClasses.get(entry.generic) || [])]);
  const enriched = list.map((e) => ({ ...e, tokens: tokensOf(e) }));

  // Only rules mentioning a token actually present can fire.
  const present = new Set();
  for (const e of enriched) for (const t of e.tokens) present.add(t);
  const candidates = new Set();
  for (const t of present) for (const rule of pack.byToken.get(t) || []) candidates.add(rule);

  for (const rule of candidates) {
    const assignment = isDuplicationRule(rule)
      ? satisfyDuplicationRule(rule, enriched, opts && opts.sameDrugChecked)
      : satisfyRule(rule, enriched);
    if (!assignment) continue;
    if (!assignment.some((e) => e.isOrdered)) continue; // pre-existing, not caused by this order
    const disposition = rule.disposition || defaultDisposition(rule.severity);
    out.push(finding(
      `INTERACTION_${rule.severity.toUpperCase()}`,
      disposition,
      rule.severity,
      `${rule.effect || "Interaction"}${rule.action ? " " + rule.action : ""}`.trim(),
      {
        ruleId: rule.id,
        ruleType: rule.type,
        drugs: assignment.map((e) => e.label),
        // Kept separately as well as combined in `message`, so an interface can present the risk
        // and the recommended action as distinct facts rather than one paragraph.
        effect: rule.effect || "",
        action: rule.action || "",
        mechanism: rule.mechanism,
        monitoring: rule.monitoring,
      },
    ));
  }
  return collapseDuplicateFindings(out);
}

/**
 * Collapses findings that say the same clinical thing about the same drugs.
 *
 * Real class data tags a drug many times over: amoxicillin and clarithromycin share
 * "Anti-infective", "Antibacterial", "Antimicrobial", "Chemical Structure", "Established
 * Pharmacologic Classes" and "Penicillin-class Antibacterial", so a naive one-finding-per-rule
 * pass reports the SAME duplicate-therapy fact six times, several of them under class names that
 * mean nothing at the bedside. Six alerts for one fact is how alert fatigue is manufactured, and a
 * clinician who learns to dismiss this panel will dismiss the hard-stop sitting above it too.
 *
 * Findings are therefore grouped by what a clinician would consider one issue: the same rule type
 * and severity about the same set of drugs. The surviving finding keeps every contributing rule id
 * in `mergedRuleIds` so an audit can still see exactly which rules fired, and counts them in
 * `mergedCount`. Nothing is discarded from the record, only from the reading.
 *
 * Deliberately NOT collapsed: findings of different severity, or about different drugs. Those are
 * different clinical facts even when their wording is similar.
 */
function collapseDuplicateFindings(findings) {
  const groups = new Map();
  for (const f of findings) {
    const key = `${f.ruleType}|${f.severity}|${(f.drugs || []).slice().sort().join("+")}`;
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, { ...f, mergedRuleIds: [f.ruleId], mergedCount: 1 });
      continue;
    }
    existing.mergedRuleIds.push(f.ruleId);
    existing.mergedCount += 1;
  }

  // Second pass: absorb a finding whose drugs are a strict SUBSET of another finding that says the
  // same thing at the same severity. Real class data produces exactly this: one duplicate-therapy
  // rule fires on two of the patient's drugs and another on three including both, so the clinician
  // is told the same fact twice with a different drug list. The superset is kept because it names
  // every drug actually involved.
  const kept = [...groups.values()];
  const absorbed = new Set();
  for (const a of kept) {
    for (const b of kept) {
      if (a === b || absorbed.has(a) || absorbed.has(b)) continue;
      if (a.severity !== b.severity || a.ruleType !== b.ruleType) continue;
      if ((a.message || "") !== (b.message || "")) continue;
      const sa = new Set(a.drugs || []);
      const sb = new Set(b.drugs || []);
      if (sa.size >= sb.size) continue;
      if (![...sa].every((d) => sb.has(d))) continue;
      absorbed.add(a);
      b.mergedRuleIds = [...new Set([...(b.mergedRuleIds || []), ...(a.mergedRuleIds || [])])];
      b.mergedCount = (b.mergedCount || 1) + (a.mergedCount || 1);
    }
  }
  return kept.filter((f) => !absorbed.has(f));
}

/**
 * A duplicate-therapy rule names ONE class and means "two or more drugs in this class is
 * duplication". It does not mean "one drug in this class is a problem".
 *
 * This distinction is not cosmetic and it is easy to get wrong, because such a rule looks
 * structurally identical to a single-subject pair rule. Read literally by a generic matcher, all
 * 270 of these in the StewardMD pack fire on a SINGLE drug: ordering warfarin for a patient on no
 * other anticoagulant raises a major "two systemic anticoagulants" alert, which this engine maps to
 * an override requirement. A clinician would be asked to justify a duplication that does not exist,
 * on the majority of ordinary orders. Found by driving the workstation, not by a unit test.
 */
function isDuplicationRule(rule) {
  return rule.type === "duplicate_class" && rule.subjects.length === 1;
}

/**
 * Satisfies a duplicate-therapy rule: collect EVERY distinct drug matching the class, and fire only
 * when at least two do. Returns all of them, so the finding can name the drugs that actually
 * overlap rather than just the one being ordered.
 */
function satisfyDuplicationRule(rule, entries, distinctOnly) {
  const subject = rule.subjects[0];
  const matches = entries.filter((e) => (subject.kind === "generic" ? e.generic === subject.value : e.tokens.has(subject.value)));
  /* When the same-drug check runs, the same molecule twice is ITS finding (SAME_DRUG_ACTIVE); a class rule
   * saying "stacking CNS depressants" about two paracetamol orders would be the same fact twice, worded wrong. */
  if (distinctOnly && new Set(matches.map((e) => e.generic)).size < 2) return null;
  return matches.length >= 2 ? matches : null;
}

/**
 * Finds a set of distinct drugs satisfying every subject of a rule, or null.
 * Rules have at most a handful of subjects, so a simple backtracking assignment is both fast enough
 * and far easier to audit than anything cleverer.
 */
function satisfyRule(rule, entries) {
  const used = new Set();
  const chosen = [];
  const matches = (subject, entry) => (subject.kind === "generic" ? entry.generic === subject.value
    : entry.tokens.has(subject.value) && !(subject.except && subject.except.includes(entry.generic)));
  const walk = (i) => {
    if (i === rule.subjects.length) return true;
    for (let j = 0; j < entries.length; j++) {
      if (used.has(j)) continue;
      if (!matches(rule.subjects[i], entries[j])) continue;
      used.add(j); chosen.push(entries[j]);
      if (walk(i + 1)) return true;
      used.delete(j); chosen.pop();
    }
    return false;
  };
  return walk(0) ? chosen.slice() : null;
}

/**
 * Dose ceilings. HAZ-MED-03.
 *
 * Two different questions, deliberately answered separately:
 *  - is this above the recommended maximum (overridable, a clinician may have a reason), and
 *  - is this above the absolute physiological ceiling (never overridable; the spec lists exceeding
 *    the maximum lethal dose as a Category 1 hard-stop).
 *
 * Weight-based checks REFUSE to guess. If a pack defines an mg/kg limit and the patient has no
 * recorded weight, that is itself a finding, not a silent pass: an unweighed child is exactly the
 * situation the hazard describes.
 *
 * `clinical` carries weightKg, deliberately NOT read off the Patient record. Weight is an
 * Observation with a time on it, and dosing a child on a weight from six months ago is its own
 * hazard. Making the caller pass the current value forces it to have fetched one.
 */
function checkDose(pack, order, clinical) {
  clinical = clinical || {};
  const out = [];
  const generic = resolveGeneric(order.drugCode || order.drug, pack);
  const limits = generic ? pack.doseLimits.get(generic) : null;
  if (!limits) {
    // A combination's dose is the product's, not one molecule's, so no single ceiling applies. Say
    // which ceilings went unchecked rather than return nothing, which reads as a clean pass.
    const all = generic ? [] : resolveComponents(order.drugCode || order.drug, pack);
    const parts = all.filter((g) => pack.doseLimits.get(g));
    if (parts.length) {
      const ceilOf = (g) => (pack.doseLimits.get(g) || {}).absoluteCeilingSingle;
      const ceil = (g) => { const c = ceilOf(g); return c ? `${g} ${c.value} ${c.unit}` : g; };
      const d = order.dose, numeric = d && typeof d.value === "number" && Number.isFinite(d.value);
      const inUnit = (c) => c && numeric && lower(c.unit) === lower(d.unit);
      const over = numeric && parts.some((g) => inUnit(ceilOf(g)) && d.value > ceilOf(g).value);
      /* Above the SUM of every ingredient's ceiling (Combiflam: ibuprofen 800 + paracetamol 1000 mg) no
       * split of the dose keeps every ingredient within its limit: the same Category 1 hard stop as a
       * single molecule over its ceiling. Only when EVERY ingredient has a ceiling in this unit. Between
       * an ingredient's ceiling and the sum it needs a reason; below, it informs, so a routine Combiflam
       * is not an override. No numeric dose needs a reason, as DOSE_UNPARSEABLE does. */
      const sum = all.every((g) => inUnit(ceilOf(g))) ? all.reduce((t, g) => t + ceilOf(g).value, 0) : null;
      const block = sum !== null && d.value > sum;
      const gate = !numeric || over;
      out.push(finding(block ? "DOSE_COMBINATION_CEILING" : "DOSE_COMBINATION_UNCHECKED",
        block ? DISPOSITION.BLOCK : gate ? DISPOSITION.OVERRIDABLE : DISPOSITION.WARN,
        block ? SEVERITY.CONTRAINDICATED : gate ? SEVERITY.MAJOR : SEVERITY.MONITOR,
        block ? `${d.value} ${d.unit} of ${order.drug} is above the combined single-dose ceilings of its ingredients (${parts.map(ceil).join(" + ")} = ${sum} ${d.unit}).`
          : `${order.drug} is a combination product; per-ingredient dose ceilings (${parts.map(ceil).join(", ")} per dose) were not checked`
            + (!numeric ? " and the order has no numeric dose." : over ? `, and ${d.value} ${d.unit} is above one of them.` : "."),
        { generics: parts }));
    }
    return out;
  }

  const dose = order.dose;
  if (!dose || typeof dose.value !== "number" || !Number.isFinite(dose.value)) {
    out.push(finding("DOSE_UNPARSEABLE", DISPOSITION.OVERRIDABLE, SEVERITY.MAJOR,
      `No numeric dose on this order for ${order.drug}; ceiling checks could not run.`, { generic }));
    return out;
  }

  /* CLIN-01: the ceilings used to compare only when the order's unit was the limit's literal unit, so
   * digoxin 2.5 mg against a limit in mcg, or paracetamol 1.5 g against one in mg, passed with no
   * finding. Both sides now go through inBase() into mg (mass) or mL (volume) first. A limit this order
   * cannot be compared with (a tab, a unit the table does not know) is a finding the prescriber sees,
   * never a silent pass. */
  const uncheckable = new Set();
  const over = (q, limit) => {
    if (!limit) return false;
    const a = inBase(q.value, q.unit), b = inBase(limit.value, limit.unit);
    if (!a || !b || a.dim !== b.dim) { uncheckable.add(`${limit.value} ${limit.unit}`); return false; }
    return a.value > b.value;
  };

  if (over(dose, limits.absoluteCeilingSingle)) {
    out.push(finding("DOSE_ABSOLUTE_CEILING", DISPOSITION.BLOCK, SEVERITY.CONTRAINDICATED,
      `${dose.value} ${dose.unit} exceeds the absolute single-dose ceiling for ${order.drug} (${limits.absoluteCeilingSingle.value} ${limits.absoluteCeilingSingle.unit}).`,
      { generic, limit: limits.absoluteCeilingSingle, given: dose }));
  } else if (over(dose, limits.maxSingle)) {
    out.push(finding("DOSE_ABOVE_MAX_SINGLE", DISPOSITION.OVERRIDABLE, SEVERITY.MAJOR,
      `${dose.value} ${dose.unit} exceeds the recommended maximum single dose for ${order.drug} (${limits.maxSingle.value} ${limits.maxSingle.unit}).`,
      { generic, limit: limits.maxSingle, given: dose }));
  }

  /* LT-10 (live test 2026-09-15): paracetamol 1 g for a 62 kg adult was a hard stop, "15 mg/kg x 62 kg
   * = 930 mg". 15 mg/kg is the CHILD's dose; above 50 kg the adult dose applies. A limit that is only
   * weight-based up to some weight says so with mgPerKgUpToKg, and a patient heavier than that is held
   * to the adult limits above instead. A limit without it (gentamicin) is weight-based at every weight. */
  const perKg = limits.mgPerKgSingle;
  const weight = typeof clinical.weightKg === "number" ? clinical.weightKg : null;
  const upToKg = typeof limits.mgPerKgUpToKg === "number" ? limits.mgPerKgUpToKg : null;
  const doseMg = inMg(dose.value, dose.unit);
  if (perKg && !(upToKg !== null && weight !== null && weight > upToKg)) {
    if (weight === null && upToKg !== null && typeof clinical.ageYears === "number" && clinical.ageYears >= 18) {
      // A known adult with no weight: the adult limits above still ran, and the small-adult mg/kg dose
      // is said rather than turned into a stop on every adult order.
      out.push(finding("DOSE_WEIGHT_MISSING", DISPOSITION.WARN, SEVERITY.MODERATE,
        `No weight is recorded for this adult. Up to ${upToKg} kg ${order.drug} is dosed at ${perKg} mg/kg; record a weight to check it.`,
        { generic, mgPerKgSingle: perKg, mgPerKgUpToKg: upToKg }));
    } else if (weight === null) {
      out.push(finding("DOSE_WEIGHT_MISSING", DISPOSITION.BLOCK, SEVERITY.CONTRAINDICATED,
        `${order.drug} is dosed by weight and this patient has no recorded weight, so the mg/kg ceiling cannot be checked.`,
        { generic, mgPerKgSingle: perKg }));
    } else if (doseMg === null) {
      uncheckable.add(`${perKg} mg/kg`);
    } else {
      const ceiling = perKg * weight;
      // A paediatric weight-based dose is additionally capped at the adult maximum: mg/kg alone
      // lets a heavy adolescent exceed an adult dose, which is the classic paediatric overdose.
      const capMg = limits.absoluteCeilingSingle ? inMg(limits.absoluteCeilingSingle.value, limits.absoluteCeilingSingle.unit) : null;
      const adultCap = capMg === null ? Infinity : capMg;
      const effective = Math.min(ceiling, adultCap);
      if (doseMg > effective) {
        out.push(finding("DOSE_ABOVE_MG_PER_KG", DISPOSITION.BLOCK, SEVERITY.CONTRAINDICATED,
          `${dose.value} ${dose.unit} exceeds the weight-based ceiling for ${order.drug} (${perKg} mg/kg x ${weight} kg = ${ceiling} mg${effective === adultCap ? `, capped at the adult maximum ${adultCap} mg` : ""}).`,
          { generic, mgPerKgSingle: perKg, weightKg: weight, ceiling: effective, given: dose }));
      }
    }
  }

  /* The day's total, when the order's frequency gives a count. 1 g four times a day is the adult
   * paracetamol maximum; 1 g every four hours is 6 g a day, and no single dose on that order looks
   * wrong. PRN or no frequency: nothing to multiply, so no daily finding. */
  const perDay = dosesPerDay(order.frequency);
  if (perDay) {
    const daily = { value: dose.value * perDay, unit: dose.unit };
    if (over(daily, limits.absoluteCeilingDaily)) {
      out.push(finding("DOSE_ABSOLUTE_CEILING_DAILY", DISPOSITION.BLOCK, SEVERITY.CONTRAINDICATED,
        `${dose.value} ${dose.unit} ${order.frequency} is ${daily.value} ${dose.unit} a day, above the daily ceiling for ${order.drug} (${limits.absoluteCeilingDaily.value} ${limits.absoluteCeilingDaily.unit}).`,
        { generic, limit: limits.absoluteCeilingDaily, given: daily, dosesPerDay: perDay }));
    } else if (over(daily, limits.maxDaily)) {
      out.push(finding("DOSE_ABOVE_MAX_DAILY", DISPOSITION.OVERRIDABLE, SEVERITY.MAJOR,
        `${dose.value} ${dose.unit} ${order.frequency} is ${daily.value} ${dose.unit} a day, above the recommended daily maximum for ${order.drug} (${limits.maxDaily.value} ${limits.maxDaily.unit}).`,
        { generic, limit: limits.maxDaily, given: daily, dosesPerDay: perDay }));
    }
  }
  if (uncheckable.size) {
    out.push(finding("DOSE_UNIT_UNCHECKED", DISPOSITION.OVERRIDABLE, SEVERITY.MAJOR,
      `The dose unit "${dose.unit || "(none)"}" cannot be compared with the ceiling for ${order.drug} (${[...uncheckable].join(", ")}), so that check did not run. Write the dose in mg, g or mcg to check it.`,
      { generic, given: dose, limits: [...uncheckable] }));
  }
  return out;
}

/**
 * PURE. What in this order has no dose limit in the pack, in the words the prescriber reads. The pack holds limits for a
 * handful of drugs, and checkDose returns nothing for the rest, insulin and morphine among them, which looks the same as
 * a dose found within limits. [] only when every ingredient has one. Not a finding: no rule fired.
 */
function doseLimitsNotHeld(pack, order) {
  const text = String(order.drugCode || order.drug || ""), drug = order.drug || text;
  const parts = resolveComponents(text, pack);
  const without = parts.filter((g) => !pack.doseLimits.get(g));
  // "Something + paracetamol" with only the paracetamol recognised: the rest was not checked either.
  const unread = parts.length > 0 && text.split("+").filter((p) => p.trim()).length > parts.length;
  if (parts.length && !without.length && !unread) return [];
  const partly = without.length < parts.length;
  return [{ code: "DOSE_LIMIT_NOT_HELD", generics: without,
    message: !partly ? `No dose limit held for ${drug}: dose not checked.`
      : `No dose limit held for ${without.length ? without.join(", ") : "every ingredient"} in ${drug}: that part of the dose was not checked.` }];
}

/* Doses a day from the frequency as written, or null when it gives no count (PRN, blank, or not
 * understood). The same reading as parseFrequency() in functions/_wardsynq/mar-schedule.js, which
 * schedules the round; this file runs in the browser and cannot import that one, so
 * test/wardsynq-safety.test.mjs pins the two together. */
const DOSES_PER_DAY = Object.freeze({
  OD: 1, QD: 1, DAILY: 1, ONCEDAILY: 1, ONCEADAY: 1, "1ID": 1, OM: 1, MANE: 1, MORNING: 1,
  HS: 1, ON: 1, NOCTE: 1, ATNIGHT: 1, BEDTIME: 1, ATBEDTIME: 1, STAT: 1, ONCE: 1, ONCEONLY: 1, IMMEDIATELY: 1,
  BD: 2, BID: 2, TWICEDAILY: 2, TWICEADAY: 2,
  TDS: 3, TID: 3, THRICEDAILY: 3, THREETIMESADAY: 3,
  QID: 4, QDS: 4, FOURTIMESADAY: 4,
});
function dosesPerDay(freq) {
  const norm = String(freq == null ? "" : freq).toUpperCase().replace(/[\s.–—]/g, "");
  if (!norm) return null;
  if (/^\d(-\d){2,3}$/.test(norm)) return norm.split("-").filter((n) => Number(n) > 0).length || null;
  const q = /^Q(\d{1,2})H$/.exec(norm);
  if (q) { const h = Number(q[1]); return h && h <= 24 ? 24 / h : null; }
  return Object.prototype.hasOwnProperty.call(DOSES_PER_DAY, norm) ? DOSES_PER_DAY[norm] : null;
}

/* Units a dose or a ceiling may be written in, as { dim, factor } into mg (mass) or mL (volume). A second
 * order written in g must not drop out of a sum in mg, and a dose in g must not skip a ceiling in mg. */
const UNIT_BASE = Object.freeze({
  ng: ["mass", 1e-6], nanogram: ["mass", 1e-6], nanograms: ["mass", 1e-6],
  mcg: ["mass", 0.001], ug: ["mass", 0.001], "\u00b5g": ["mass", 0.001], "\u03bcg": ["mass", 0.001], microgram: ["mass", 0.001], micrograms: ["mass", 0.001],
  mg: ["mass", 1], milligram: ["mass", 1], milligrams: ["mass", 1],
  g: ["mass", 1000], gm: ["mass", 1000], gms: ["mass", 1000], gram: ["mass", 1000], grams: ["mass", 1000],
  ml: ["volume", 1], millilitre: ["volume", 1], milliliter: ["volume", 1], millilitres: ["volume", 1], milliliters: ["volume", 1], cc: ["volume", 1],
  l: ["volume", 1000], litre: ["volume", 1000], liter: ["volume", 1000], litres: ["volume", 1000], liters: ["volume", 1000],
});
function inBase(value, unit) {
  const u = lower(unit).replace(/\.$/, "");
  if (typeof value !== "number" || !Number.isFinite(value) || !Object.prototype.hasOwnProperty.call(UNIT_BASE, u)) return null;
  return { dim: UNIT_BASE[u][0], value: value * UNIT_BASE[u][1] };
}
const inMg = (value, unit) => { const b = inBase(value, unit); return b && b.dim === "mass" ? b.value : null; };

/**
 * The same drug twice. HAZ-MED-03, across orders (retest 2026-09-16: a second paracetamol 1 g QDS on top of
 * an active one came back with no finding, 8 g a day). checkDose() sees one order; this sees the patient's
 * OTHER active orders of the same molecule, so it needs their dose and frequency (`activeMeds[].dose`,
 * `.frequency`). The caller excludes the order being replaced: prescribing the same order again is a new
 * version of it, not a second one.
 *  - SAME_DRUG_ACTIVE, overridable: the molecule is already active (PRN with regular is a real reason).
 *  - DOSE_ABSOLUTE_CEILING_CUMULATIVE, block: this order's day plus the other single-molecule orders' days
 *    is above the daily ceiling. A combination product's dose is not one molecule's, and a PRN or unread
 *    frequency has no day, so neither is summed; the SAME_DRUG_ACTIVE message says what was left out.
 * Opt-in (checks: "same-drug"): only order entry passes active orders with doses.
 */
function checkSameDrug(pack, order, activeMeds) {
  const out = [];
  const ordered = resolveComponents(order.drugCode || order.drug, pack);
  if (!ordered.length) return out;
  for (const generic of ordered) {
    const same = (activeMeds || []).filter((m) => m && resolveComponents(m.drugCode || m.drug, pack).includes(generic));
    if (!same.length) continue;
    const limits = pack.doseLimits.get(generic) || {};
    const ceiling = limits.absoluteCeilingDaily ? inMg(limits.absoluteCeilingDaily.value, limits.absoluteCeilingDaily.unit) : null;
    const dayOf = (o) => {
      const d = o && o.dose, perDay = dosesPerDay(o && o.frequency);
      if (!d || typeof d.value !== "number" || !perDay || resolveComponents(o.drugCode || o.drug, pack).length !== 1) return null;
      const mg = inMg(d.value, d.unit);
      return mg === null ? null : mg * perDay;
    };
    const sig = (m) => [m.drug, m.dose && typeof m.dose.value === "number" ? `${m.dose.value} ${m.dose.unit || ""}`.trim() : "", m.frequency].filter(Boolean).join(" ");
    const uncounted = same.filter((m) => dayOf(m) === null);
    out.push(finding("SAME_DRUG_ACTIVE", DISPOSITION.OVERRIDABLE, SEVERITY.MAJOR,
      `${generic.charAt(0).toUpperCase() + generic.slice(1)} is already active for this patient (${same.map(sig).join("; ")}). This order would be given as well as ${same.length === 1 ? "that one" : "those"}.`
        + (ceiling !== null && uncounted.length ? ` Not in the daily total: ${uncounted.map(sig).join("; ")} (no daily count).` : ""),
      { generic, drugs: same.map((m) => m.drug) }));
    const mine = dayOf(order);
    if (ceiling === null || mine === null) continue;
    const others = same.map(dayOf).filter((v) => v !== null);
    if (!others.length) continue;
    const total = mine + others.reduce((a, b) => a + b, 0);
    if (total > ceiling) {
      out.push(finding("DOSE_ABSOLUTE_CEILING_CUMULATIVE", DISPOSITION.BLOCK, SEVERITY.CONTRAINDICATED,
        `With the ${generic} already active, this order makes ${total} mg a day, above the daily ceiling for ${generic} (${limits.absoluteCeilingDaily.value} ${limits.absoluteCeilingDaily.unit}).`,
        { generic, limit: limits.absoluteCeilingDaily, given: { value: total, unit: "mg" } }));
    }
  }
  return out;
}

/** Renal band from eGFR or CrCl. Bands match the ones already used across StewardMD. */
function renalBand(egfr) {
  if (typeof egfr !== "number" || !Number.isFinite(egfr)) return null;
  if (egfr >= 90) return "normal";
  if (egfr >= 60) return "mild";
  if (egfr >= 30) return "moderate";
  if (egfr >= 15) return "severe";
  return "esrd";
}

/**
 * Renal dose adjustment. Always overridable: the safety case lists "overriding a renal dose
 * reduction recommendation" as an explicit Category 2 example, so this must never become a block.
 */
function checkRenal(pack, order, clinical) {
  clinical = clinical || {};
  const out = [];
  const generic = resolveGeneric(order.drugCode || order.drug, pack);
  const bands = generic ? pack.renalAdjustments.get(generic) : null;
  if (!bands) return out;
  const band = renalBand(clinical.egfr);
  if (!band || band === "normal") return out;
  /* A table with its OWN eGFR columns (the NFI renal table: >50, 10-50, <10 ml/min) is read by those columns, never by
   * this engine's bands, which cut elsewhere (90/60/30/15). The cell is the source's own words; nothing is computed. */
  if (Array.isArray(bands.gfrBands)) {
    const e = clinical.egfr;
    const col = bands.gfrBands.find((b) => b && (b.gt == null || e > b.gt) && (b.gte == null || e >= b.gte) && (b.lt == null || e < b.lt) && (b.lte == null || e <= b.lte));
    if (!col) return out;
    const dialysis = col.capd || col.hd ? ` On CAPD: ${col.capd || "not stated"}. On haemodialysis: ${col.hd || "not stated"}.` : "";
    out.push(finding("RENAL_ADJUSTMENT_RECOMMENDED", DISPOSITION.OVERRIDABLE, SEVERITY.MODERATE,
      `eGFR ${e} is in the ${col.band} column of the renal table: ${order.drug} ${col.dose}${bands.method ? ` (dose method ${bands.method}: D is the percentage of the normal dose, I the dose interval)` : ""}.${dialysis}${bands.source ? ` Source: ${bands.source}.` : ""}`,
      { generic, band: col.band, egfr: e, advice: col }));
    return out;
  }
  const advice = bands[band];
  if (!advice) return out;
  out.push(finding("RENAL_ADJUSTMENT_RECOMMENDED", DISPOSITION.OVERRIDABLE, SEVERITY.MODERATE,
    `Renal function is ${band} (eGFR ${clinical.egfr}); ${order.drug} recommends ${advice.dose || advice}.`,
    { generic, band, egfr: clinical.egfr, advice }));
  return out;
}

/**
 * Pregnancy and lactation. Data-driven per generic (pack.pregnancyLactation), and ALWAYS OVERRIDABLE: whether
 * a medicine is used in pregnancy or breastfeeding is a prescriber's judgement with the patient, never a hard
 * stop, whatever level the rule states.
 *
 * `status` is the patient's recorded state, read by the caller from the record: { pregnant, lactating }, each
 * true, false or null. null is NOT RECORDED, and it never reads as cleared: a drug with a rule for a side whose
 * status is unknown gets a WARN finding saying the guidance was not applied, unless a rule already fired for it.
 * Opt-in (checks: "pregnancy"): only order entry reads the maternity record.
 */
function checkPregnancyLactation(pack, order, status) {
  const out = [];
  const rules = pack.pregnancyLactation;
  if (!rules || !rules.size) return out;
  const s = status || {};
  for (const generic of resolveComponents(order.drugCode || order.drug, pack)) {
    const rule = rules.get(generic);
    if (!rule) continue;
    let fired = false;
    if (rule.pregnancy && s.pregnant === true) {
      out.push(finding("PREGNANCY_RISK", DISPOSITION.OVERRIDABLE, rule.pregnancy.level,
        `The patient is recorded as pregnant. ${order.drug}: ${rule.pregnancy.text}`, { ruleId: `pregnancy:${generic}`, generic }));
      fired = true;
    }
    if (rule.lactation && s.lactating === true) {
      out.push(finding("LACTATION_RISK", DISPOSITION.OVERRIDABLE, rule.lactation.level,
        `The patient is recorded as breastfeeding or within the hospital's postpartum lactation window. ${order.drug}: ${rule.lactation.text}`, { ruleId: `lactation:${generic}`, generic }));
      fired = true;
    }
    const unknown = (rule.pregnancy && s.pregnant !== true && s.pregnant !== false) || (rule.lactation && s.lactating !== true && s.lactating !== false);
    if (unknown && !fired) {
      out.push(finding("PREGNANCY_STATUS_UNKNOWN", DISPOSITION.WARN, SEVERITY.MODERATE,
        `Pregnancy or breastfeeding status is not recorded for this patient, so the pregnancy and lactation guidance for ${order.drug} was not applied.`, { generic }));
    }
  }
  return out;
}

/* ------------------------------------------------------------------ engine */

/**
 * Deterministic clinical safety engine.
 *
 * Usage:
 *   const engine = new SafetyEngine({ rulePack: compileRulePack(raw) });
 *   const verdict = engine.evaluate({ order, patient, allergies, activeMeds, overrides });
 *   const emar = new MedicationAdministrationRecord({ safetyCheck: engine.hook() });
 */
class SafetyEngine {
  /**
   * @param {{rulePack: object, checks?: string[]}} deps
   *   checks lets a caller run a subset (e.g. only allergy at order entry). Omitted means all.
   */
  constructor(deps) {
    deps = deps || {};
    if (!deps.rulePack) throw new SafetyEngineError("SafetyEngine requires a compiled rulePack");
    this.rulePack = deps.rulePack;
    this.checks = deps.checks || ["allergy", "interaction", "dose", "renal"];
  }

  /**
   * @param {{order: object, patient?: object, allergies?: object[], activeMeds?: object[],
   *   overrides?: {code: string, reasonCode: string, rationale: string, actorId: string,
   *   witnessId?: string}[]}} ctx
   * @returns {{allowed: boolean, blocks: object[], overridables: object[], warnings: object[],
   *   findings: object[], unresolvedDrug: boolean, rulePackVersion: string, elapsedMs: number}}
   */
  evaluate(ctx) {
    const started = performance.now();
    ctx = ctx || {};
    const { order, patient, allergies, activeMeds } = ctx;
    if (!order || !order.drug) throw new SafetyEngineError("evaluate() requires an order with a drug");

    // Weight and renal function are measurements, not demographics, so they are read from the
    // context first. The fall-back to a denormalized copy on the patient record is a convenience
    // for callers that cache them; a caller with a fresh Observation should pass it here.
    const clinical = {
      weightKg: typeof ctx.weightKg === "number" ? ctx.weightKg : (patient && patient.weightKg),
      egfr: typeof ctx.egfr === "number" ? ctx.egfr : (patient && patient.egfr),
      ageYears: typeof ctx.ageYears === "number" ? ctx.ageYears : (patient && patient.ageYears),
    };

    let findings = [];
    if (this.checks.includes("allergy")) findings = findings.concat(checkAllergies(this.rulePack, order, allergies || []));
    if (this.checks.includes("interaction")) findings = findings.concat(checkInteractions(this.rulePack, order, activeMeds || [], { sameDrugChecked: this.checks.includes("same-drug") }));
    if (this.checks.includes("dose")) findings = findings.concat(checkDose(this.rulePack, order, clinical));
    if (this.checks.includes("renal")) findings = findings.concat(checkRenal(this.rulePack, order, clinical));
    if (this.checks.includes("same-drug")) findings = findings.concat(checkSameDrug(this.rulePack, order, activeMeds || []));
    if (this.checks.includes("pregnancy")) findings = findings.concat(checkPregnancyLactation(this.rulePack, order, ctx.pregnancyStatus));

    // An override clears exactly one overridable finding, matched by code and, where the finding
    // names one, its rule/allergy id. It can never clear a block: that is what Category 1 means.
    const overrides = ctx.overrides || [];
    const isCleared = (f) => f.disposition === DISPOSITION.OVERRIDABLE && overrides.some((o) => {
      if (o.code !== f.code) return false;
      if (o.targetId && (o.targetId !== f.ruleId && o.targetId !== f.allergyId)) return false;
      return !!o.reasonCode && !!o.rationale && !!o.actorId;
    });

    const blocks = findings.filter((f) => f.disposition === DISPOSITION.BLOCK);
    const overridables = findings.filter((f) => f.disposition === DISPOSITION.OVERRIDABLE && !isCleared(f));
    const cleared = findings.filter(isCleared);
    const warnings = findings.filter((f) => f.disposition === DISPOSITION.WARN).concat(cleared.map((f) => ({ ...f, disposition: DISPOSITION.WARN, overridden: true })));

    // A drug the pack does not recognise is reported, not silently treated as safe. Whether that
    // should stop an order is a site policy decision, so it is a flag rather than a block here.
    const unresolvedDrug = resolveComponents(order.drugCode || order.drug, this.rulePack).length === 0;

    /* The SAME honesty, owed for the other half of the pair. checkInteractions() drops any active
     * medication it cannot resolve (it has to - an unknown token matches no rule), and until now it
     * dropped it SILENTLY: the verdict came back with no interaction findings and unresolvedDrug
     * false, which reads as "checked, clean". Measured 2026-09-07 against the real pack: a patient
     * on warfarin prescribed ibuprofen gets INTERACTION_MAJOR when the warfarin order carries a
     * generic, and NOTHING AT ALL when it carries a GHIS material id instead - the same patient, the
     * same order, one silently missing major bleeding-risk interaction. Which of the patient's own
     * medicines could not be checked is therefore reported alongside. */
    const unresolvedActiveMeds = (activeMeds || [])
      .filter((m) => m && !resolveComponents(m.drugCode || m.drug, this.rulePack).length)
      .map((m) => String(m.drug || m.drugCode || "unknown"));

    return {
      allowed: blocks.length === 0 && overridables.length === 0,
      blocks, overridables, warnings, findings,
      unresolvedDrug,
      unresolvedActiveMeds,
      rulePackVersion: this.rulePack.version,
      elapsedMs: performance.now() - started,
    };
  }

  /**
   * Adapts this engine to the hook shape wardsynq-meds.js expects. The eMAR only understands
   * allowed/blocks/warnings, so an un-actioned overridable is surfaced to it as a block: at the
   * bedside, a dose with an outstanding override requirement must not be given, and the handshake
   * belongs at order entry, not at the moment of administration.
   */
  hook(resolve) {
    return (hookCtx) => {
      const ctx = resolve ? resolve(hookCtx) : hookCtx;
      const verdict = this.evaluate({
        order: ctx.order,
        patient: ctx.patient,
        allergies: ctx.allergies || (ctx.patient && ctx.patient.allergies) || [],
        activeMeds: ctx.activeMeds || [],
        overrides: ctx.overrides || [],
      });
      /* "Not checked" must not reach the bedside looking like "checked, clean". For a drug the pack
       * cannot resolve, every check returns [] - so allowed is true, warnings is empty, and
       * MedicationAdministrationRecord.scan() records the dose as given against a clean verdict.
       * Measured 2026-09-07: hook() for "Augmentin 625" on a penicillin-allergic patient returned
       * {allowed:true, blocks:[], warnings:[]}. It carries the flags out as warnings instead.
       *
       * These are WARNINGS, not blocks, deliberately. This content is unapproved seed data that must
       * never hard-stop a real dose (the file header, and vault/modules/WardSynQ.md's STATUS line);
       * inventing a new refusal at the moment of administration is a bigger clinical risk than the
       * gap it would cover. The nurse is told, and decides. */
      const notChecked = [];
      if (verdict.unresolvedDrug) {
        notChecked.push({
          code: "NOT_CHECKED_DRUG", severity: SEVERITY.MAJOR, disposition: DISPOSITION.WARN,
          message: `"${ctx.order && ctx.order.drug}" is not recognised by the decision-support content, so no allergy, interaction or dose check ran for it.`,
        });
      }
      if (verdict.unresolvedActiveMeds && verdict.unresolvedActiveMeds.length) {
        notChecked.push({
          code: "NOT_CHECKED_ACTIVE_MED", severity: SEVERITY.MAJOR, disposition: DISPOSITION.WARN,
          message: `Not interaction-checked against: ${verdict.unresolvedActiveMeds.join(", ")} (not recognised by the decision-support content).`,
        });
      }
      return {
        allowed: verdict.allowed,
        blocks: verdict.blocks.concat(verdict.overridables.map((f) => ({ ...f, requiresOverride: true }))),
        warnings: verdict.warnings.concat(notChecked),
      };
    };
  }
}

export {
  SEVERITY, SEVERITY_ORDER, DISPOSITION, NON_OVERRIDABLE_REACTIONS,
  SafetyEngine, SafetyEngineError,
  compileRulePack, emptyRulePack, defaultDisposition,
  checkAllergies, checkInteractions, checkDose, doseLimitsNotHeld, checkRenal, checkSameDrug, checkPregnancyLactation, collapseDuplicateFindings, dosesPerDay,
  resolveGeneric, resolveComponents, renalBand, isSevereReaction, satisfyRule, satisfyDuplicationRule, isDuplicationRule,
};
