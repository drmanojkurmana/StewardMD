/* functions/_maik_interactions.js — drug-class expansion + interaction-rule sources (Job Q point 4).
 *
 * Loads the app's own interaction ruleset (interaction-rules.js at the repo
 * root: drugClasses map + pair/combination rules) the same way monograph
 * shards load — ASSETS fetch in Workers, disk in Node, cached per isolate.
 *
 * When a question or answer names a drug CLASS (SSRI, PPI, statin, ACE
 * inhibitor, beta blocker, DOAC, SGLT2 inhibitor), the monographs loaded are
 * those of class members the question/answer actually NAMES — never a member
 * nobody named. And when a named pair fires one of our interaction rules, the
 * rule comes back as its own cited source.
 */

const CLASS_ALIASES = [
  { key: "ssri", label: "SSRI", re: /\bssris?\b/i },
  { key: "ppi", label: "PPI", re: /\bppis?\b|proton pump inhibitors?\b/i },
  { key: "statin", label: "statin", re: /\bstatins?\b/i },
  { key: "ace_inhibitor", label: "ACE inhibitor", re: /\bace inhibitors?\b/i },
  { key: "beta_blocker", label: "beta blocker", re: /\bbeta[-\s]?blockers?\b/i },
  { key: "doac", label: "DOAC", re: /\bdoacs?\b/i },
  { key: "sglt2_inhibitor", label: "SGLT2 inhibitor", re: /\bsglt2 inhibitors?\b/i }
];

/* Extract the JSON object assigned to window.INTERACTION_RULES (balanced
 * braces, string-aware). Returns null when the shape is not what we expect. */
export function parseInteractionRules(text) {
  const s = String(text || "");
  const at = s.indexOf("INTERACTION_RULES =");
  if (at < 0) return null;
  const start = s.indexOf("{", at);
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false, end = -1;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) { end = i; break; } }
  }
  if (end < 0) return null;
  try {
    const obj = JSON.parse(s.slice(start, end + 1));
    if (!obj || typeof obj !== "object" || !obj.drugClasses || !Array.isArray(obj.rules)) return null;
    return obj;
  } catch (e) { return null; }
}

let _mem = { key: undefined, value: null, promise: null };

export async function loadInteractionRules(env, opts) {
  opts = opts || {};
  if (opts.rules) return opts.rules;
  const src = (env && env.ASSETS) || null;
  if (_mem.key === src) {
    if (_mem.value) return _mem.value;
    if (_mem.promise) return _mem.promise;
  }
  _mem = { key: src, value: null, promise: null };
  const p = (async () => {
    try {
      if (env && env.ASSETS && typeof env.ASSETS.fetch === "function") {
        const res = await env.ASSETS.fetch(new Request("https://stewardmd.in/interaction-rules.js", { method: "GET" }));
        if (!res || !res.ok) return null;
        return parseInteractionRules(await res.text());
      }
      if (typeof process !== "undefined" && process.versions && process.versions.node) {
        const fs = await import("node:fs/promises");
        const raw = await fs.readFile(new URL("../interaction-rules.js", import.meta.url), "utf8");
        return parseInteractionRules(raw);
      }
    } catch (e) { return null; }
    return null;
  })();
  _mem.promise = p;
  const v = await p;
  if (v) { _mem.value = v; _mem.promise = null; return v; }
  _mem = { key: undefined, value: null, promise: null };
  return null;
}

/* Classes the text names (Job Q point 4 list only). */
export function mentionedClasses(text) {
  const t = String(text || "");
  return CLASS_ALIASES.filter((c) => c.re.test(t)).map((c) => ({ key: c.key, label: c.label }));
}

function normGeneric(g) {
  return String(g || "").trim().toLowerCase();
}

/* { classKey: [generic, ...] } inverted from the ruleset drugClasses map. */
export function classMembersMap(rules) {
  const out = new Map();
  const dc = (rules && rules.drugClasses) || {};
  Object.keys(dc).forEach((generic) => {
    const classes = Array.isArray(dc[generic]) ? dc[generic] : [];
    classes.forEach((cls) => {
      const key = String(cls || "");
      if (!out.has(key)) out.set(key, []);
      out.get(key).push(normGeneric(generic));
    });
  });
  return out;
}

/* Named drugs (lowercase generics) that belong to a class the texts mention.
 * A member nobody named is never returned. */
export function namedMembersOfMentionedClasses(rules, namedLower, texts) {
  const named = new Set((namedLower || []).map(normGeneric).filter(Boolean));
  if (!named.size || !rules) return [];
  const joined = (Array.isArray(texts) ? texts : [texts]).join("\n");
  const classes = mentionedClasses(joined);
  if (!classes.length) return [];
  const inv = classMembersMap(rules);
  const out = new Set();
  classes.forEach((c) => {
    (inv.get(c.key) || []).forEach((g) => { if (named.has(g)) out.add(g); });
  });
  return [...out].sort();
}

function subjectSatisfiedBy(subject, generic, classesOf) {
  if (!subject) return false;
  if (subject.kind === "generic") return normGeneric(subject.value) === generic;
  if (subject.kind === "class") return (classesOf[generic] || []).indexOf(String(subject.value)) >= 0;
  return false; // context subjects never fire server-side
}

function ruleFiresForPair(rule, a, b, classesOf) {
  const subs = Array.isArray(rule.subjects) ? rule.subjects : [];
  if (rule.type === "pair" && subs.length >= 2) {
    return (subjectSatisfiedBy(subs[0], a, classesOf) && subjectSatisfiedBy(subs[1], b, classesOf)) ||
      (subjectSatisfiedBy(subs[0], b, classesOf) && subjectSatisfiedBy(subs[1], a, classesOf));
  }
  if (rule.type === "duplicate_class" && subs.length >= 1) {
    const cls = String((subs[0] && subs[0].value) || "");
    return (classesOf[a] || []).indexOf(cls) >= 0 && (classesOf[b] || []).indexOf(cls) >= 0;
  }
  if (rule.type === "combination" && subs.length === 2) {
    // Both subjects, satisfied by DIFFERENT drugs (a×b in some order).
    return (subjectSatisfiedBy(subs[0], a, classesOf) && subjectSatisfiedBy(subs[1], b, classesOf)) ||
      (subjectSatisfiedBy(subs[0], b, classesOf) && subjectSatisfiedBy(subs[1], a, classesOf));
  }
  return false;
}

/* One cited source (its own title) carrying every fired pair rule for drugs
 * the question/answer NAMES, where at least one drug belongs to a class the
 * texts mention. Empty when no class is mentioned or no rule fires. */
export function interactionSourcesFor(rules, namedLower, texts) {
  if (!rules) return [];
  const named = [...new Set((namedLower || []).map(normGeneric).filter(Boolean))].sort();
  if (named.length < 2) return [];
  const members = new Set(namedMembersOfMentionedClasses(rules, named, texts));
  if (!members.size) return [];
  const dc = rules.drugClasses || {};
  const classesOf = {};
  named.forEach((g) => { classesOf[g] = Array.isArray(dc[g]) ? dc[g].map(String) : []; });
  const lines = [];
  for (let i = 0; i < named.length; i++) {
    for (let j = i + 1; j < named.length; j++) {
      const a = named[i], b = named[j];
      if (!members.has(a) && !members.has(b)) continue;
      let fired = 0;
      for (let r = 0; r < rules.rules.length && fired < 2; r++) {
        const rule = rules.rules[r];
        if (!ruleFiresForPair(rule, a, b, classesOf)) continue;
        const body = String(rule.effect || rule.mechanism || "").trim();
        if (!body) continue;
        const action = String(rule.action || "").trim();
        lines.push(a + " with " + b + ": " + body + (action ? " " + action : ""));
        fired++;
      }
    }
  }
  if (!lines.length) return [];
  return [{
    title: "StewardMD interaction rules",
    url: "", pmid: "", site: "", year: "", pubtype: "", pubTypes: [],
    kind: "interaction",
    refs: [],
    text: lines.join(" ").slice(0, 3000)
  }];
}
