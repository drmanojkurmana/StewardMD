#!/usr/bin/env node
/* Grounding check for authored drug monographs (worker/data/gold/*.json).
 * =============================================================================
 * An authored monograph that carries its regulatory label verbatim (`label`, one key per label
 * section) can be checked mechanically: every number-with-a-unit we wrote in the fields a doctor
 * acts on (doses, forms, screening, infusion steps, lab calendar, boxed lines) must appear in that
 * label text. An invented dose ("300 mg" where the label says 200 mg) cannot pass.
 *
 * A token that is not in the label must be listed, word for word, in `verify.unchecked`, which the
 * app shows and the owner reviews. That keeps an honest exception visible instead of silent.
 *
 * Usage:  node scripts/monograph-grounding.mjs worker/data/gold/Abrocitinib.json [...more]
 * Library: import { groundingReport } from "./monograph-grounding.mjs"
 * ========================================================================== */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const UNIT = "(?:mg\\/kg|mg\\/m2|mg\\/hr|mg\\/hour|mg\\/h|ml\\/hr|ml\\/hour|ml\\/h|mg\\/ml|mcg\\/kg|mcg|mg|ml|g|kg|%|weeks?|wks?|days?|hours?|hrs?|minutes?|mins?|months?|years?)";
const TOKEN_RE = new RegExp("(\\d+(?:[.,]\\d+)?)\\s*(?:-|to)?\\s*" + UNIT + "(?![a-z])", "gi");

/* Same spelling on both sides: lower case, one unit word per idea, no spaces between number and unit. */
function normUnit(u) {
  u = u.toLowerCase();
  if (/^(mg\/hr|mg\/hour|mg\/h)$/.test(u)) return "mg/h";
  if (/^(ml\/hr|ml\/hour|ml\/h)$/.test(u)) return "ml/h";
  if (/^(weeks?|wks?)$/.test(u)) return "week";
  if (/^days?$/.test(u)) return "day";
  if (/^(hours?|hrs?)$/.test(u)) return "hour";
  if (/^(minutes?|mins?)$/.test(u)) return "minute";
  if (/^months?$/.test(u)) return "month";
  if (/^years?$/.test(u)) return "year";
  return u;
}
export function tokensOf(text) {
  const out = new Set();
  String(text || "").replace(TOKEN_RE, (m, n, off, s) => { const u = m.replace(/^[\d.,\s]+(?:-|to)?\s*/i, ""); out.add(n.replace(",", ".") + " " + normUnit(u)); return m; });
  return out;
}
/* Label text also states time as "Week 4" / "week 16"; count those as "4 week". */
function labelTokens(text) {
  const t = tokensOf(text);
  String(text || "").replace(/\bweeks?\s+(\d+)\b/gi, (m, n) => { t.add(n + " week"); return m; });
  String(text || "").replace(/\bdays?\s+(\d+)\b/gi, (m, n) => { t.add(n + " day"); return m; });
  String(text || "").replace(/\bmonths?\s+(\d+)\b/gi, (m, n) => { t.add(n + " month"); return m; });
  return t;
}

/* The fields a doctor acts on. Prose such as summary, moa and pk is not checked: it repeats these. */
export function actedText(g) {
  const parts = [];
  (g.dosage || []).forEach((r) => parts.push(r.d, r.t, r.n));
  (g.boxed || []).forEach((x) => parts.push(x));
  (g.forms || []).forEach((p) => parts.push(Array.isArray(p) ? p.join(" ") : p));
  (g.screening || []).forEach((s) => parts.push(s.t, s.w));
  if (g.infusion) {
    parts.push(g.infusion.title, g.infusion.total);
    (g.infusion.steps || []).forEach((s) => parts.push(s.at, s.rate, s.act));
    (g.infusion.notes || []).forEach((x) => parts.push(x));
  }
  if (g.labcal) {
    (g.labcal.cols || []).forEach((x) => parts.push(x));
    (g.labcal.rows || []).forEach((r) => parts.push(r.note));
    parts.push(g.labcal.foot);
  }
  return parts.filter(Boolean).join("\n");
}

export function groundingReport(g) {
  const labelText = g.label && typeof g.label === "object" ? Object.values(g.label).join("\n") : "";
  const have = labelTokens(labelText);
  const unchecked = new Set(((g.verify && g.verify.unchecked) || []).map(String));
  const uncheckedText = [...unchecked].join("\n");
  const allowed = tokensOf(uncheckedText);
  const missing = [];
  for (const tok of tokensOf(actedText(g))) {
    if (have.has(tok) || allowed.has(tok)) continue;
    missing.push(tok);
  }
  return { hasLabel: !!labelText, missing };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let bad = 0;
  for (const f of process.argv.slice(2)) {
    const g = JSON.parse(readFileSync(f, "utf8"));
    const r = groundingReport(g);
    if (!r.hasLabel) { console.log(`SKIP ${f}: no verbatim label`); continue; }
    if (r.missing.length) { bad++; console.log(`FAIL ${f}: not in label: ${r.missing.join(", ")}`); }
    else console.log(`PASS ${f}`);
  }
  process.exit(bad ? 1 : 0);
}
