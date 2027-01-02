/* MaiK references name the real source recorded for a page, never "StewardMD Knowledge Base"
 * (owner, 2026-12-27). The app bundle carries only a generic textbook line (scripts/sanitize-sources.mjs),
 * so the names are looked up here by page id. No edition, chapter or page number is ever shown
 * (owner, 2026-09-24). Map: node scripts/build-maik-source-names.mjs */
import { NAMES, PAGE, CARE } from "./_maik_source_map.js";

const BOOKS = [
  [/^harrison(?:'?s)?(?:\s+principles.*)?$/i, "Harrison's Principles of Internal Medicine"],
  [/^nelson(?:\s+textbook.*)?$/i, "Nelson Textbook of Pediatrics"]
];
const INTERNAL = /topic map|rewritten|verbatim|aligned|^stewardmd|^rev\.|^user[- ]supplied|^our own|\breferences?\b.*\btexts?\b|\breference texts?\b|^standard\b/i;
const VAGUE = /^(?:[A-Z]?[a-z&,\s-]+\s+)?(?:[Rr]eferences?|guidelines?|sources?|literature|texts?|textbooks?)$/;   // case matters: "NCS ... guideline" is a real name

function cleanPart(raw) {
  let s = String(raw || "").replace(/\([^()]*(?:topic map|rewritten|verbatim|\bpp?\.)[^()]*\)?/gi, " ").replace(/\(\s*\d{1,3}(?:[-\u2013,\s]+\d+)*\s*\)/g, " ");
  s = s.replace(/,?\s*\b(?:pp?\.|pages?|ch(?:ap(?:ter)?)?s?\.?)\s*\d+[\d\s,\u2013-]*/gi, " ")
    .replace(/,?\s*\bvol(?:ume)?s?\.?\s*\d[\d+\s&]*/gi, " ")
    .replace(/,?\s*\b\d{1,2}(?:st|nd|rd|th)?\s*(?:e|ed\.?|edn\.?|edition)\b\.?/gi, " ")
    .replace(/^((?:harrison|nelson|rook|robbins|braunwald)[^:]*):.*$/i, "$1")
    .replace(/\s+/g, " ").replace(/^[\s,;:.\u00b7-]+|[\s,;:.\u00b7-]+$/g, "").trim();
  if (s.length < 3 || INTERNAL.test(s) || VAGUE.test(s)) return "";
  for (const [re, name] of BOOKS) if (re.test(s)) return name;
  return s;
}

/* "Harrison 22e · NCS status epilepticus guideline" -> both names. "" when nothing real is named. */
export function cleanSourceName(raw) {
  const out = [];
  String(raw || "").replace(/^standard textbooks:.*$/i, "").split(/\s*(?:\u00b7|;|\s\/\s|\s[-\u2013\u2014]\s)\s*/).forEach((p) => {
    const c = cleanPart(p);
    if (c && !out.some((o) => o.toLowerCase() === c.toLowerCase())) out.push(c);
  });
  return out.slice(0, 3).join("; ").slice(0, 180);
}

const at = (map, id) => (Object.prototype.hasOwnProperty.call(map, id) ? NAMES[map[id]] || "" : "");

/* The recorded source for one passage. StewardMD's own treatment text (ref "StewardMD ...") uses the
 * treatment record's source; text from the disease page itself uses the page's source. */
export function recordedSource(id, section, ref) {
  const k = String(id || "");
  return /^management/.test(String(section || "")) && /^(?:$|stewardmd)/i.test(String(ref || "").trim()) ? at(CARE, k) : at(PAGE, k);
}

/* Put the recorded name on every passage of a package the phone sent. A page with nothing usable on
 * record is named as itself, and says so: a source is never made up. */
export function nameSources(pkg) {
  if (!pkg || typeof pkg !== "object") return pkg;
  const put = (c, id, title) => {
    if (!c || typeof c !== "object" || !id) return;
    const src = c.source && typeof c.source === "object" ? c.source : {};
    c.source = Object.assign({}, src, { name: recordedSource(id, c.section, src.ref) || cleanSourceName(src.ref) ||
      "StewardMD page: " + String(title || String(id).replace(/_/g, " ")).slice(0, 90) + " (no outside reference recorded)" });
  };
  (Array.isArray(pkg.grounding) ? pkg.grounding : []).forEach((g) => { if (g) (Array.isArray(g.knowledge) ? g.knowledge : []).forEach((k) => put(k, g.diseaseId, g.name)); });
  (Array.isArray(pkg.retrieved) ? pkg.retrieved : []).forEach((c) => { if (c) put(c, c.diseaseId, c.diseaseName); });
  if (pkg.treatment && typeof pkg.treatment === "object") pkg.treatment.sourceName = recordedSource(pkg.treatment.diseaseId, "management", "");
  return pkg;
}
