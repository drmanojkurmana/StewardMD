/* functions/_maik_cite.js — fact-level citation veto & strict matching for MaiK.
 *
 * Pure ES module, zero I/O. Reuses kb/ai/maik-freecheck.js and kb/ai/maik-grounding.js
 * without copying their drug or unit tables.
 */
import FreeCheck from "../kb/ai/maik-freecheck.js";
import FreeCheckData from "../kb/ai/maik-freecheck-data.js";
import MaiKGround from "../kb/ai/maik-grounding.js";

if (FreeCheck && FreeCheck.setDefaultData && FreeCheckData) FreeCheck.setDefaultData(FreeCheckData);
const APP_INDEX = (FreeCheck && FreeCheck.buildAppIndex) ? FreeCheck.buildAppIndex(FreeCheckData) : { lex: null };

const CITE_RE = /\[\s*\d+(?:\s*[,;&]\s*\d+)*\s*\]/g;
const FOLLOWUP_LINE_RE = /@@\s*FOLLOWUP:\s*([\s\S]*?)(?:@@|$)/gi;
const CLOSING_LINE_NORM = "this is an evidence summary, not a substitute for clinical judgment.";
const ABBR_END_RE = /\b(?:e\.g|i\.e|vs|etc|approx|dr|mr|mrs|no|ca|fig|st|prof|al|sp|spp|dept|ref)$/i;
const MAX_SOURCES = 3;
const ROUTE_WINDOW = 110;
const EPS = 1e-6;

const LEX_STOP = new Set([
  "about", "above", "after", "again", "against", "also", "among", "another", "before", "being",
  "below", "between", "both", "could", "during", "each", "either", "every", "first", "found",
  "from", "further", "given", "have", "having", "here", "however", "include", "includes",
  "including", "into", "itself", "large", "likely", "many", "might", "more", "most", "much",
  "must", "neither", "never", "next", "none", "only", "other", "others", "over", "patient",
  "patients", "adult", "adults", "same", "several", "should", "since", "some", "such", "than",
  "that", "their", "them", "then", "there", "these", "they", "this", "those", "through",
  "thus", "under", "until", "used", "using", "usually", "very", "well", "were", "what", "when",
  "where", "which", "while", "with", "within", "without", "would", "your", "dose", "doses",
  "daily", "days", "week", "weeks", "month", "months", "year", "years", "clinical", "consider",
  "considered", "recommended", "recommend", "treatment", "therapy", "management"
]);

const ROUTE_PATTERNS = [
  ["intrathecal", /\bintrathecal(?:ly)?\b/gi],
  ["intraosseous", /\bintraosseous(?:ly)?\b/gi],
  ["intranasal", /\bintranasal(?:ly)?\b/gi],
  ["iv", /\b(?:i\.v\.?|intravenous(?:ly)?|iv)\b/gi],
  ["im", /\b(?:i\.m\.?|intramuscular(?:ly)?|im)\b/gi],
  ["po", /\b(?:p\.o\.?|by\s+mouth|orally|oral|po)\b/gi],
  ["sc", /\b(?:s\.c\.?|subcut(?:aneous(?:ly)?)?|sq|sc)\b/gi],
  ["sl", /\b(?:s\.l\.?|sublingual(?:ly)?|sl)\b/gi],
  ["pr", /\b(?:p\.r\.?|per\s+rectum|rectal(?:ly)?|pr)\b/gi],
  ["inh", /\b(?:inhalation|inhaled?|nebulis(?:ed|e|er)|nebuliz(?:ed|e|er))\b/gi],
  ["topical", /\b(?:topical(?:ly)?|dermal)\b/gi],
  ["pv", /\b(?:per\s+vaginam|vaginal(?:ly)?|pv)\b/gi],
  ["ng", /\b(?:nasogastric|ng\s+tube|enteral(?:ly)?)\b/gi]
];

const FREQ_HOURS = {
  oncedaily: 24,
  twicedaily: 12,
  thricedaily: 8,
  fourtimesdaily: 6,
  sixtimesdaily: 4
};

const FREQ_CANON = [
  ["oncedaily", /\boncedaily\b/g],
  ["twicedaily", /\btwicedaily\b/g],
  ["thricedaily", /\bthricedaily\b/g],
  ["fourtimesdaily", /\bfourtimesdaily\b/g],
  ["sixtimesdaily", /\bsixtimesdaily\b/g],
  ["onceweekly", /\b(?:once\s+weekly|weekly|every\s+week|qwk)\b/gi],
  ["singledose", /\b(?:single\s+dose|single\s+loading\s+dose|loading\s+dose|one[-\s]time\s+dose|stat|once\s+only)\b/gi]
];

// Single source for monovalent (1 mEq/L == 1 mmol/L), non-monovalent, condition measures, and action nouns.
const MEASURES = [
  ["k", /\b(?:serum\s+)?(?:potassium|hypokalaem(?:ia|ic)|hypokalem(?:ia|ic)|hyperkalaem(?:ia|ic)|hyperkalem(?:ia|ic))\b|\bk\+(?![a-z0-9])|\bk\b(?!\+)/gi, true, true],
  ["na", /\b(?:serum\s+)?(?:sodium|hyponatraem(?:ia|ic)|hyponatrem(?:ia|ic)|hypernatraem(?:ia|ic)|hypernatrem(?:ia|ic))\b|\bna\+(?![a-z0-9])|\bna\b(?!\+)/gi, true, true],
  ["cl", /\b(?:serum\s+)?(?:chloride|hypochloraem(?:ia|ic)|hypochlorem(?:ia|ic)|hyperchloraem(?:ia|ic)|hyperchlorem(?:ia|ic))\b|\bcl-(?![a-z0-9])|\bcl\b(?!-)/gi, true, false],
  ["hco3", /\b(?:serum\s+)?(?:bicarbonate|hco3)\b|\bhco3-(?![a-z0-9])/gi, true, true],
  ["ca", /\b(?:corrected\s+|serum\s+|ionised\s+|ionized\s+)?(?:calcium|hypocalcaem(?:ia|ic)|hypocalcem(?:ia|ic)|hypercalcaem(?:ia|ic)|hypercalcem(?:ia|ic))\b|\bca2\+(?![a-z0-9])|\bca\b/gi, false, true],
  ["mg", /\b(?:serum\s+)?(?:magnesium|magnesium\s+sulfate|hypomagnesaem(?:ia|ic)|hypomagnesem(?:ia|ic))\b|\bmg2\+(?![a-z0-9])/gi, false, true],
  ["po4", /\b(?:phosphate|phosphorus|po4)\b/gi, false, false],
  ["glucose", /\b(?:blood\s+|serum\s+)?(?:glucose|dextrose|glycaem\w*|glycem\w*)\b/gi, false, true],
  ["lactate", /\blactate\b/gi, false, false],
  ["crcl", /\bcrcl\b|\bcreatinine\s+clearance\b/gi, null, false],
  ["creatinine", /\b(?:serum\s+)?(?:creatinine|scr)\b/gi, false, false],
  ["egfr", /\begfr\b/gi, null, false],
  ["inr", /\binr\b/gi, null, false],
  ["platelets", /\bplatelet(?:\s+count)?s?\b|\bplt\b/gi, null, false],
  ["map", /\bmap\b/gi, null, false],
  ["sbp", /\bsbp\b|\bsystolic\b/gi, null, false],
  ["ph", /\bph\b/gi, null, false],
  ["ef", /\bl?vef\b|\bejection\s+fraction\b/gi, null, false],
  ["gestation", /\b(?:weeks?\s+(?:of\s+)?gestation|gestational\s+age|gestation)\b/gi, null, false],
  ["hba1c", /\bhba1c\b/gi, null, false],
  ["hb", /\bhb\b|\bhaemoglobin\b|\bhemoglobin\b/gi, null, false],
  ["age", /\b(?:age|aged)\b/gi, null, false],
  ["weight", /\b(?:body\s+)?weight\b|\bweigh(?:s|ing|ed)?\b|(?<!\/)\bkg\b/gi, null, false]
];

const EXTRA_ACTION_TARGETS = [
  ["saline", /\b(?:saline|sodium\s+chloride|crystalloid|fluids?|bolus)\b/i],
  ["nsaid", /\bnsaids?\b/i],
  ["antibiotic", /\b(?:antibiotics?|antimicrobials?)\b/i],
  ["anticoagulant", /\banticoagul(?:ation|ants?)\b/i],
  ["diuretic", /\bdiuretics?\b/i],
  ["steroid", /\b(?:steroids?|corticosteroids?)\b/i]
];

const POS_VERBS_RE = /\b(?:start(?:s|ed|ing)?|begin(?:s|ning)?|began|initiat(?:e|es|ed|ing)|giv(?:e|es|en|ing)|gave|administer(?:s|ed|ing)?|infus(?:e|es|ed|ing)|prescrib(?:e|es|ed|ing)|us(?:e|es|ed|ing)|offer(?:s|ed|ing)?|continu(?:e|es|ed|ing)|maintain(?:s|ed|ing)?|keep(?:s|ing)?|kept|add(?:s|ed|ing)?|replac(?:e|es|ed|ing)|treat(?:s|ed|ing)?|load(?:s|ed|ing)?|dos(?:e|es|ed|ing)|run(?:s|ning)?|resum(?:e|es|ed|ing)|restart(?:s|ed|ing)?|reintroduc(?:e|es|ed|ing)|nebulis(?:e|es|ed|ing)|nebuliz(?:e|es|ed|ing)|commenc(?:e|es|ed|ing)|perform(?:s|ed|ing)?|advis(?:e|es|ed|ing)|provid(?:e|es|ed|ing)|order(?:s|ed|ing)?|monitor(?:s|ed|ing)?|refer(?:s|red|ring)?|recommend(?:s|ed|ing)?|prefer(?:s|red|ring)?|indicat(?:e|es|ed|ing)|safe|appropriate|acceptable|first[-\s]line)\b/gi;
const NEG_VERBS_RE = /\b(?:stop(?:s|ped|ping)?|discontinu(?:e|es|ed|ing)|withhold(?:s|ing)?|withheld|hold(?:s|ing)?|held|avoid(?:s|ed|ing)?|omit(?:s|ted|ting)?|defer(?:s|red|ring)?|delay(?:s|ed|ing)?|suspend(?:s|ed|ing)?|paus(?:e|es|ed|ing)|ceas(?:e|es|ed|ing)|halt(?:s|ed|ing)?|contraindicat(?:ed|ion|ions)|prohibit(?:s|ed|ing)?|forbid(?:s|den|ding)?|restrict(?:s|ed|ing)?|refrain(?:s|ed|ing)?|discourag(?:e|es|ed|ing)|unsafe|inappropriate|abandon(?:s|ed|ing)?)\b/gi;
const REDUCE_VERBS_RE = /\b(?:reduc(?:e|es|ed|ing)|lower(?:s|ed|ing)?|decreas(?:e|es|ed|ing)|halv(?:e|es|ed|ing)|extend(?:s|ed|ing)?|adjust(?:s|ed|ing)?|titrat(?:e|es|ed|ing))\b/gi;

const NEGATION_PREFIX_RE = /\b(?:do\s+not|don't|does\s+not|doesn't|should\s+not|shouldn't|must\s+not|mustn't|ought\s+not|cannot|can't|never|not|no\s+longer|without)\s+(?:\w+\s+){0,3}$/i;
const AMBIG_NEG_RE = /\b(?:not\s+(?:in)?appropriate\s+unless|do\s+not\s+avoid|not\s+uncommon\s+to\s+avoid|never\s+(?:fail|avoid)\s+to|cannot\s+avoid\s+not|unless\s+not\b|until\s+not\b)\b/i;

// Imperative/directive verbs marking a sentence as telling the clinician to act (for kind veto).
const SENT_DIRECTIVE_RE = /(?:^|[:;,.]\s*|\band\s+|\bthen\s+|\bor\s+)(?:use|give|administer|infuse|start|begin|initiate|commence|prescribe|treat|offer|refer|monitor|order|check|measure|repeat|obtain|perform|run|load|dose|replace|add|continue|keep|maintain|switch|stop|discontinue|withhold|hold|avoid|omit|defer|delay|suspend|pause|titrate|adjust|reduce|lower|extend|advise|counsel|reassure|educate|screen|test|biopsy|admit|discharge|resuscitate|intubate|ventilate|recheck|reassess|send|arrange)\b|\b(?:should|must|ought\s+to|recommended?|first[-\s]line|preferred|contraindicated|do\s+not|don't|never|needs?\s+to|is\s+indicated|are\s+indicated|can\s+be\s+used|may\s+be\s+used|can\s+be\s+given|may\s+be\s+given)\b/i;
const PASS_DIRECTIVE_RE = /\b(?:use[sd]?|give[ns]?|administer(?:s|ed|ing)?|infus(?:e|es|ed|ing)|start(?:s|ed|ing)?|begin(?:s|ning)?|initiat(?:e|es|ed|ing)|commenc(?:e|es|ed|ing)|prescrib(?:e|es|ed|ing)|treat(?:s|ed|ing)?|offer(?:s|ed|ing)?|refer(?:s|red|ring)?|monitor(?:s|ed|ing)?|order(?:s|ed|ing)?|check(?:s|ed|ing)?|measur(?:e|es|ed|ing)|repeat(?:s|ed|ing)?|recheck(?:s|ed|ing)?|reassess(?:es|ed|ing)?|perform(?:s|ed|ing)?|run(?:s|ning)?|load(?:s|ed|ing)?|dos(?:e|es|ed|ing|age)|replac(?:e|es|ed|ing)|add(?:s|ed|ing)?|continu(?:e|es|ed|ing)|maintain(?:s|ed|ing)?|switch(?:es|ed|ing)?|stop(?:s|ped|ping)?|discontinu(?:e|es|ed|ing)|withhold(?:s|ing)?|withheld|hold(?:s|ing)?|held|avoid(?:s|ed|ing)?|omit(?:s|ted|ting)?|defer(?:s|red|ring)?|delay(?:s|ed|ing)?|suspend(?:s|ed|ing)?|titrat(?:e|es|ed|ing)|adjust(?:s|ed|ing)?|reduc(?:e|es|ed|ing)|extend(?:s|ed|ing)?|advis(?:e|es|ed|ing)|recommend(?:s|ed|ing)?|prefer(?:s|red|ring)?|first[-\s]line|contraindicat(?:ed|ion)|indicated|should|must|ought\s+to|may\s+be|can\s+be|may\s+start|may\s+give|regimen|strategy|warrants?|requires?|protocol|prophylaxis|safe|do\s+not|never)\b/i;

const LAB_UREA_CONTEXT_RE = /\b(?:urea\s+(?:and\s+electrolytes|nitrogen|creatinine|level|ratio)|(?:blood|serum|plasma)\s+urea)\b/i;
const CONTINUATION_RE = /\b(?:reduce(?:d)?\s+to|step(?:ping)?\s+down\s+to|decrease(?:d)?\s+to|titrate(?:d)?\s+to|followed\s+by|then|maintenance)\b/i;
const PHRASE_STOP = new Set([
  "a", "an", "the", "to", "of", "in", "on", "for", "with", "at", "by", "as", "is", "are", "was",
  "were", "be", "been", "being", "should", "must", "may", "can", "not", "do", "does", "never",
  "or", "and", "all", "any", "if", "when", "once", "while", "during", "after", "before", "from",
  "into", "over", "under", "about", "patients", "patient", "adults", "adult", "children", "child",
  "cases", "cure", "routine", "routinely", "perform", "performed", "offer", "offered", "advise",
  "advised", "recommend", "recommended", "avoid", "avoided", "use", "used", "give", "given",
  "start", "started", "initiate", "initiated", "stop", "stopped", "very", "more", "most", "less",
  "first", "line", "therapy", "treatment", "strategy", "such", "than", "their", "this", "that",
  "these", "those", "it", "its", "will", "would", "could", "also", "still", "only", "within"
]);

const GUIDELINE_ACRONYMS = /\b(?:WHO|NICE|IDSA|ATS|KDIGO|KDOQI|ADA|AHA|ACC|ESC|GOLD|GINA|AASLD|NCS|ACR|EULAR|ICMR|AMRSN|CDC|ECIL|NCCN|USPSTF|RCOG|ACOG|AAP|BTS|SIGN|ISCCM|API|FOGSI|IAP|NTEP|RNTCP|NACO|MOHFW|NVBDCP|ERC|ILCOR|SCCM|ESICM|ESH|ISH|EASD|AACE|CHEST|ASH|ISTH|ASCO|ESMO|EASL|AGA|ACG|BHS|BHIVA|EACS|DHHS|IAS)\b/;
const GUIDELINE_PHRASE_RE = /\b(?:surviving sepsis|world health organization|practice guideline|clinical practice guideline|consensus guideline|guidelines?\s+for|pocket book of hospital care|baveno\s+(?:vi|vii|viii|\d)|sanford guide)\b/i;

const TYPE_RANK = {
  "Guideline": 1, "Meta-analysis": 2, "Systematic review": 3, "Randomised trial": 4,
  "Observational study": 5, "Review": 6, "Case report": 7, "StewardMD Knowledge Base": 99
};

function stripInlineMarkdown(s) {
  return String(s || "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/(^|\s)_([^_]+)_(\s|[.,;:!?]|$)/g, "$1$2$3")
    .trim();
}

function extractCiteIds(raw) {
  const seen = new Set();
  const out = [];
  CITE_RE.lastIndex = 0;
  let m;
  while ((m = CITE_RE.exec(String(raw || ""))) !== null) {
    const nums = m[0].match(/\d+/g) || [];
    for (let i = 0; i < nums.length; i++) {
      const n = parseInt(nums[i], 10);
      if (n > 0 && !seen.has(n)) { seen.add(n); out.push(n); }
    }
  }
  return out;
}

function isClosingLine(plain) {
  const norm = String(plain || "").toLowerCase().replace(/\s+/g, " ").trim();
  return norm === CLOSING_LINE_NORM || norm + "." === CLOSING_LINE_NORM;
}

function splitTableCells(line) {
  return String(line || "").trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

function isTableSeparator(cells) {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function formatTableRow(headers, cells) {
  const cites = [];
  const seen = new Set();
  const parts = [];
  for (let i = 0; i < cells.length; i++) {
    const ids = extractCiteIds(cells[i]);
    for (let j = 0; j < ids.length; j++) {
      if (!seen.has(ids[j])) { seen.add(ids[j]); cites.push(ids[j]); }
    }
    const cleanVal = stripInlineMarkdown(cells[i].replace(CITE_RE, " ").replace(/\s+/g, " ").trim());
    if (!cleanVal) continue;
    const h = headers && headers[i] ? stripInlineMarkdown(headers[i].replace(CITE_RE, " ").trim()) : "";
    parts.push(h ? (h + ": " + cleanVal) : cleanVal);
  }
  return { text: parts.join("; "), cites };
}

export function splitCited(md) {
  const cleaned = String(md == null ? "" : md)
    .replace(/\r/g, "")
    .replace(FOLLOWUP_LINE_RE, "")
    .replace(/@@REFINE:[\s\S]*$/i, "")
    .replace(/@@\s*MORE\s*@@/gi, "\n");
  const lines = cleaned.split("\n");
  const out = [];
  let inFence = false;
  let tableHeaders = null;

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) { inFence = !inFence; tableHeaders = null; continue; }
    if (inFence) continue;
    if (!trimmed) { tableHeaders = null; continue; }

    if (/^\s*\|.*\|\s*$/.test(line)) {
      const cells = splitTableCells(line);
      if (isTableSeparator(cells)) continue;
      if (!tableHeaders) {
        const nextLine = (li + 1 < lines.length) ? lines[li + 1] : "";
        if (/^\s*\|.*\|\s*$/.test(nextLine) && isTableSeparator(splitTableCells(nextLine))) {
          tableHeaders = cells;
          continue;
        }
      }
      const row = formatTableRow(tableHeaders, cells);
      if (row.text && /[a-z0-9]{2,}/i.test(row.text) && !isClosingLine(row.text)) {
        out.push({ text: row.text, cites: row.cites, kind: "row" });
      }
      continue;
    }
    tableHeaders = null;
    if (/^#{1,6}\s+/.test(trimmed) || /^(?:\*\*|__)?Assumed:(?:\*\*|__)?\s/i.test(trimmed) || /^[-*_]{3,}$/.test(trimmed)) continue;

    const mBullet = /^(\s*(?:[-*•]|\d+[.)])\s+)/.exec(line);
    const body = (mBullet ? line.slice(mBullet[1].length) : line).replace(/^#+\s*/, "").trim();
    if (!body) continue;

    const parts = [];
    let start = 0;
    for (let i = 1; i < body.length - 1; i++) {
      const decimalGap = body[i] === "." && /\d/.test(body[i - 1]) && body[i + 1] === " " && /\d/.test(body[i + 2] || "");
      if (!/[.!?]/.test(body[i]) || decimalGap) continue;
      if (ABBR_END_RE.test(body.slice(Math.max(0, i - 8), i))) continue;
      let j = i + 1;
      while (j < body.length) {
        const m = /^(\s*\[\s*\d+(?:\s*[,;&]\s*\d+)*\s*\])+/.exec(body.slice(j));
        if (m) j += m[0].length;
        else break;
      }
      if (j >= body.length || !/\s/.test(body[j])) continue;
      let k = j;
      while (k < body.length && /\s/.test(body[k])) k++;
      if (k < body.length && /[A-Z0-9"(]/.test(body[k])) {
        parts.push(body.slice(start, j));
        start = k;
        i = k - 1;
      }
    }
    parts.push(body.slice(start));

    for (let p = 0; p < parts.length; p++) {
      const s = parts[p].trim();
      if (!s) continue;
      const cites = extractCiteIds(s);
      const noCites = s.replace(CITE_RE, " ").replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
      const plain = stripInlineMarkdown(noCites);
      if (!plain || !/[a-z0-9]{2,}/i.test(plain) || isClosingLine(plain)) continue;
      out.push({ text: plain, cites, kind: "sentence" });
    }
  }
  return out;
}

// Collapse forms FreeCheck leaves unnormalised (U&E, hourly ranges, spelled-out rate units).
function preNormalize(text) {
  return String(text || "")
    .replace(/μ/g, "µ")
    .replace(/[–—]/g, "-")
    .replace(/\bu\s*&\s*e\b/gi, "electrolytes")
    .replace(/\b(\d+)\s*(?:-|to)\s*(\d+)\s*[-\s]?hourly\b/gi, "every $1-$2 hours")
    .replace(/(?<![\d-])\b(\d+)\s*[-\s]?hourly\b/gi, "every $1 hours")
    .replace(/\bevery\s+(\d+)\s+to\s+(\d+)\s+(hours?|hrs?|h|minutes?|mins?|days?|weeks?)\b/gi, "every $1-$2 $3")
    .replace(/(?<![\d-])\bhourly\b/gi, "every 1 hour")
    .replace(/\bevery\s+hour\b/gi, "every 1 hour")
    .replace(/\b(?:first|initial)\s+(hour|hr|h|day|d|week|wk|month|year)\b/gi, "1 $1")
    .replace(/\b(\d+(?:\.\d+)?)-(month|week|day|hour|hr|minute|min|year|yr)s?\b(?!-?old\b)/gi, "$1 $2")
    .replace(/\b(units?|iu|u|mcg|µg|ug|mg|g|gm|ml|l)\s*\/\s*kg\s*\/\s*(hours?|hrs?|h)\b/gi, (_, u) => (u.toLowerCase().startsWith("unit") ? "u" : u) + "/kg/h")
    .replace(/\b(units?|iu|u|mcg|µg|ug|mg|g|gm|ml|l)\s*\/\s*kg\s*\/\s*(minutes?|mins?|min)\b/gi, (_, u) => (u.toLowerCase().startsWith("unit") ? "u" : u) + "/kg/min")
    .replace(/\b(units?|iu|u|mcg|µg|ug|mg|g|gm|ml|l)\s*\/\s*kg\s*\/\s*(days?|d)\b/gi, (_, u) => (u.toLowerCase().startsWith("unit") ? "u" : u) + "/kg/day")
    .replace(/\b(units?|iu|u|mcg|µg|ug|mg|g|gm|ml|l)\s*\/\s*(hours?|hrs?|h)\b/gi, (_, u) => (u.toLowerCase().startsWith("unit") ? "u" : u) + "/h")
    .replace(/\b(units?|iu|u|mcg|µg|ug|mg|g|gm|ml|l)\s*\/\s*(minutes?|mins?|min)\b/gi, (_, u) => (u.toLowerCase().startsWith("unit") ? "u" : u) + "/min")
    .replace(/\b(units?|iu|u|mcg|µg|ug|mg|g|gm|ml|l)\s*\/\s*(days?|d)\b/gi, (_, u) => (u.toLowerCase().startsWith("unit") ? "u" : u) + "/day")
    .replace(/\bunits?\s*\/\s*kg\b/gi, "u/kg")
    .replace(/\/hours?\b/gi, "/h")
    .replace(/\/hrs?\b/gi, "/h")
    .replace(/\/minutes?\b/gi, "/min")
    .replace(/\/mins?\b/gi, "/min")
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*([a-zµ%/]+)/gi, "$1-$2 $3");
}

function addDrugForms(set, canon) {
  if (!canon) return;
  set.add(canon);
  if (canon.indexOf(" + ") >= 0) canon.split(" + ").forEach((p) => { if (p) set.add(p); });
  if (canon.indexOf("-") >= 0) canon.split("-").forEach((p) => { if (p.length >= 4) set.add(p); });
}

function fcFamMatch(a, b) {
  if (a === b) return true;
  if ((a === "mass/kg/dose" && b === "mass/kg") || (a === "mass/kg" && b === "mass/kg/dose")) return true;
  if ((a === "iu/kg/dose" && b === "iu/kg") || (a === "iu/kg" && b === "iu/kg/dose")) return true;
  return false;
}

function closestMeasure(text, pos, filterFn) {
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < MEASURES.length; i++) {
    const [key, re, isMono] = MEASURES[i];
    if (filterFn && !filterFn(isMono)) continue;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
      const d = m.index <= pos ? (pos - (m.index + m[0].length)) : (m.index - pos + 10);
      if (d < bestDist && d <= 70) { bestDist = d; best = { key, dist: d, isMono }; }
    }
  }
  return best;
}

function tagElectrolyteFamilies(normText, items) {
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.fam !== "meq/l" && it.fam !== "mmol/l") continue;
    const hit = closestMeasure(normText, it.pos, (isMono) => isMono !== null);
    if (!hit) continue;
    it.analyte = hit.key;
    if (hit.isMono === true) { it.origFam = it.fam; it.fam = "mono:" + hit.key; }
  }
}

// Preserve trailing "/min" or "/h" denominators that FreeCheck's UNIT_MAP omits (e.g. u/kg/min).
function fixTruncatedRates(normText, items) {
  const low = normText.toLowerCase();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it.raw || it.kind !== "single") continue;
    const tail = low.slice(it.pos + it.raw.length, it.pos + it.raw.length + 8);
    const m = /^\/(min|h|day)\b/.exec(tail);
    if (m && it.fam.indexOf("/" + m[1]) < 0) it.fam += "/" + m[1];
  }
}

function nearestDrugForSpan(text, drugs, pos, end) {
  if (!drugs.length) return null;
  let best = null;
  let bestScore = ROUTE_WINDOW + 1;
  for (let i = 0; i < drugs.length; i++) {
    const d = drugs[i];
    let gap = Math.max(0, d.pos <= pos ? (pos - d.end) : (d.pos - end));
    if (gap > ROUTE_WINDOW) continue;
    let score = gap;
    const between = d.pos <= pos ? text.slice(d.end, pos) : text.slice(end, d.pos);
    if (/\.(?!\d)|[;\n]/.test(between)) score += 600;
    else if (d.pos > pos && (/,|\b(?:and|or|plus|versus|vs)\b/.test(between))) score += 400;
    else if (d.pos <= pos && (/,|\b(?:and|or|plus|versus|vs|while|whereas)\b/.test(between))) score += 60;
    else if (d.pos > pos) score += 20;
    if (score < bestScore) { bestScore = score; best = d.canon; }
  }
  return bestScore <= ROUTE_WINDOW ? best : null;
}

function groupByDrug(list, valueKey) {
  const map = new Map();
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    if (!row.drug) continue;
    if (!map.has(row.drug)) map.set(row.drug, new Set());
    map.get(row.drug).add(row[valueKey]);
  }
  return map;
}

function extractRoutes(normText, drugs) {
  const found = [];
  for (let i = 0; i < ROUTE_PATTERNS.length; i++) {
    const [route, re] = ROUTE_PATTERNS[i];
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(normText)) !== null) {
      const pos = m.index;
      const before = normText.slice(Math.max(0, pos - 12), pos);
      if (route === "iv" && /\b(?:stage|type|class|group|phase|grade|factor|cranial|nerve)\s*$/i.test(before)) continue;
      if (route === "po" && /\b(?:s\/p|p\.?o\.?\s+box)\s*$/i.test(before)) continue;
      const end = pos + m[0].length;
      if (found.some((r) => pos >= r.pos && end <= r.end)) continue;
      found.push({ route, pos, end, drug: nearestDrugForSpan(normText, drugs, pos, end) });
    }
  }
  return found;
}

function extractFreqs(normText) {
  const fcText = FreeCheck.normalizeText(normText);
  const fcDrugs = FreeCheck.extractFacts(normText, APP_INDEX.lex).drugs;
  const out = [];
  for (let i = 0; i < FREQ_CANON.length; i++) {
    const [freq, re] = FREQ_CANON[i];
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(fcText)) !== null) {
      out.push({ freq, hours: FREQ_HOURS[freq] || null, drug: nearestDrugForSpan(fcText, fcDrugs, m.index, m.index + m[0].length), pos: m.index });
    }
  }
  if (!out.length && /\bstat\b/i.test(normText)) {
    const m = /\bstat\b/i.exec(normText);
    out.push({ freq: "singledose", hours: null, drug: nearestDrugForSpan(normText, fcDrugs, m.index, m.index + m[0].length), pos: m.index });
  }
  return out;
}

function canonMeasure(s) {
  const low = String(s || "").toLowerCase().trim();
  for (let i = 0; i < MEASURES.length; i++) {
    const [key, re] = MEASURES[i];
    re.lastIndex = 0;
    if (re.test(low)) return key;
  }
  return null;
}

function extractExtraNums(rawText) {
  const items = [];
  const t = String(rawText || "").replace(/[–—]/g, "-");
  const ratioRe = /\b(\d+(?:\.\d+)?)\s*:\s*(\d+(?:,\d{3})*(?:\.\d+)?)\b/g;
  let m;
  while ((m = ratioRe.exec(t)) !== null) {
    const a = parseFloat(m[1]);
    const b = parseFloat(m[2].replace(/,/g, ""));
    if (isFinite(a) && isFinite(b) && b !== 0) {
      items.push({ raw: m[0], kind: "ratio", fam: "ratio", a, b, isDose: true, drug: null, pos: m.index });
    }
  }

  const measureToken = "(?:inr|egfr|crcl|platelet(?:\\s+count)?s?|plt|map|sbp|ph|l?vef|hba1c|potassium|sodium|chloride|bicarbonate|calcium|creatinine|glucose|hb|k\\+|na\\+|cl-|hco3-?)";
  const unitTailRe = /^\s*(?:mg|mcg|µg|ug|g|gm|ml|l|u|iu|units?|%|mmhg|mmol|meq|ng|pg|hours?|hrs?|h|days?|d|weeks?|wks?|months?|mo|years?|yrs?|minutes?|mins?|min)\b/i;
  const rangeRe = new RegExp("\\b" + measureToken + "(?![a-z0-9])(?:\\s+(?:is|of|level|count|between|target(?:ing)?|range|from|remains?|stays?)){0,3}\\s+(?:between\\s+)?(\\d+(?:\\.\\d+)?)\\s*(?:-|to|and)\\s*(\\d+(?:\\.\\d+)?)", "gi");
  while ((m = rangeRe.exec(t)) !== null) {
    const meas = canonMeasure(m[0]);
    const a = parseFloat(m[1]);
    const b = parseFloat(m[2]);
    if (!meas || !isFinite(a) || !isFinite(b) || (a >= 1900 && a <= 2100)) continue;
    if (unitTailRe.test(t.slice(m.index + m[0].length, m.index + m[0].length + 14))) continue;
    items.push({ raw: m[0], kind: "range", fam: "meas:" + meas, lo: Math.min(a, b), hi: Math.max(a, b), isDose: false, drug: null, pos: m.index });
  }

  const singleRe = new RegExp("\\b" + measureToken + "(?![a-z0-9])(?:\\s+(?:is|of|level|count|at|above|below|under|over|exceeds?|falls?\\s+below|drops?\\s+below|rises?\\s+above|target(?:ing)?|>=|<=|>|<|≥|≤|=)){0,3}\\s*(\\d+(?:\\.\\d+)?)(?!\\s*(?:-|to|and)\\s*\\d)", "gi");
  while ((m = singleRe.exec(t)) !== null) {
    const meas = canonMeasure(m[0]);
    const v = parseFloat(m[1]);
    if (!meas || !isFinite(v) || (v >= 1900 && v <= 2100)) continue;
    if (unitTailRe.test(t.slice(m.index + m[0].length, m.index + m[0].length + 14))) continue;
    if (items.some((x) => x.fam === "meas:" + meas && Math.abs(m.index - x.pos) < 5)) continue;
    items.push({ raw: m[0], kind: "single", fam: "meas:" + meas, v, isDose: false, drug: null, pos: m.index });
  }
  return items;
}

function findMeasureInContext(before, after) {
  let best = null;
  let bestPos = -1;
  for (let i = 0; i < MEASURES.length; i++) {
    const [key, re] = MEASURES[i];
    const clean = new RegExp(re.source, re.flags.replace("g", ""));
    const m = clean.exec(before);
    if (m && m.index > bestPos) { bestPos = m.index; best = key; }
  }
  if (best) return best;
  for (let i = 0; i < MEASURES.length; i++) {
    const [key, re] = MEASURES[i];
    const clean = new RegExp(re.source, re.flags.replace("g", ""));
    if (clean.test(after)) return key;
  }
  return null;
}

function findConditionConj(before) {
  const m = /\b(until|unless|even\s+if|despite|if|when|once|while)\b(?!.*\b(?:until|unless|even\s+if|despite|if|when|once|while)\b)/i.exec(before);
  return m ? m[1].toLowerCase().replace(/\s+/g, "_") : null;
}

function extractConditions(text) {
  const conds = [];
  const t = String(text || "").replace(/[–—]/g, "-");
  const addCond = (c) => {
    if (c.val >= 1900 && c.val <= 2100) return;
    if (!conds.some((x) => x.measure === c.measure && Math.abs(x.pos - c.pos) < 12 && x.dir === c.dir)) conds.push(c);
  };

  // Post-positioned comparators: "age 80 or over", "weight 60 kg or less", "creatinine 1.5 mg/dL or more".
  const postRe = /\b(age|weight|creatinine|crcl|egfr|potassium|sodium|chloride|bicarbonate|calcium|inr|platelets?|hb|glucose)\b[^.;,\n]{0,22}?(\d+(?:\.\d+)?)\s*(?:years?|yrs?|kg|mg\/dl|ml\/min(?:\/1\.73\s*m2)?|mmol\/l|meq\/l|g\/dl|%|mmhg)?\s+or\s+(over|more|higher|greater|above|less|fewer|lower|below|under)\b/gi;
  let m;
  while ((m = postRe.exec(t)) !== null) {
    const measure = canonMeasure(m[1]);
    const val = parseFloat(m[2]);
    if (!measure || !isFinite(val)) continue;
    const isAbove = /^(?:over|more|higher|greater|above)$/i.test(m[3]);
    addCond({ measure, dir: isAbove ? "above" : "below", inclusive: true, val, pos: m.index, conj: findConditionConj(t.slice(Math.max(0, m.index - 45), m.index)) });
  }

  // Pre-positioned comparators: "below 3.3", ">= 80", "falls below 200".
  const dirRe = /\b(above|over|more\s+than|greater\s+than|higher\s+than|exceeds?|exceeding|rises?\s+above|at\s+least|after|below|under|less\s+than|lower\s+than|falls?\s+below|drops?\s+below|fewer\s+than|at\s+most|>=|<=|≥|≤|>|<)\s*(\d+(?:\.\d+)?)/gi;
  while ((m = dirRe.exec(t)) !== null) {
    const rawDir = m[1].toLowerCase().replace(/\s+/g, " ");
    const val = parseFloat(m[2]);
    if (!isFinite(val) || (val >= 1900 && val <= 2100)) continue;
    const isAbove = /^(?:above|over|more than|greater than|higher than|exceeds?|exceeding|rises? above|at least|after|>=|≥|>)$/.test(rawDir);
    const inclusive = /^(?:at least|at most|>=|<=|≥|≤)$/.test(rawDir);
    const before = t.slice(Math.max(0, m.index - 55), m.index);
    const after = t.slice(m.index + m[0].length, Math.min(t.length, m.index + m[0].length + 30));
    const measure = findMeasureInContext(before, after);
    if (!measure) continue;
    if (measure === "gestation" && !/weeks?|gestation/i.test(after)) continue;
    if (/^\s*(?:minutes?|mins?|hours?|hrs?|days?)\b/i.test(after) && measure !== "gestation") continue;
    addCond({ measure, dir: isAbove ? "above" : "below", inclusive, val, pos: m.index, conj: findConditionConj(before) });
  }

  // Concrete equality values: "K is 2.8 mmol/L", "creatinine of 1.8 mg/dL", "weighs 55 kg", "patient is 82".
  const eqRe = /\b(potassium|k\+|sodium|na\+|chloride|cl-|bicarbonate|hco3-?|calcium|egfr|crcl|creatinine|inr|platelets?|platelet\s+count|map|sbp|ph|l?vef|hb|glucose|age|aged|weight|weigh(?:s|ing|ed)?)\b[^.;,\n]{0,20}?(?:\b(?:is|of|at|has\s+a\s+\w+\s+of|=)\s*|(?<=\baged|\bweighs|\bweighing|\bweighed)\s+)(\d+(?:\.\d+)?)/gi;
  while ((m = eqRe.exec(t)) !== null) {
    const measure = canonMeasure(m[1]);
    const val = parseFloat(m[2]);
    if (!measure || !isFinite(val)) continue;
    if (conds.some((c) => c.measure === measure && Math.abs(c.pos - m.index) < 18)) continue;
    addCond({ measure, dir: "eq", inclusive: true, val, pos: m.index, conj: findConditionConj(t.slice(Math.max(0, m.index - 35), m.index)) });
  }

  const bareAgeRe = /\b(?:patient|man|woman|he|she|adult|person|individual)\s+(?:who\s+)?is\s+(\d{1,3})\b(?!\s*(?:kg|mg|mcg|g|ml|l|%|mmol|meq|mmhg|hours?|hrs?|days?|weeks?|months?)\b)/gi;
  while ((m = bareAgeRe.exec(t)) !== null) {
    const val = parseFloat(m[1]);
    if (val >= 1 && val <= 125) addCond({ measure: "age", dir: "eq", inclusive: true, val, pos: m.index, conj: findConditionConj(t.slice(Math.max(0, m.index - 35), m.index)) });
  }

  const bareWtRe = /(?<!\/)\b(\d+(?:\.\d+)?)\s*kg\b(?!\/)/gi;
  while ((m = bareWtRe.exec(t)) !== null) {
    const val = parseFloat(m[1]);
    if (val >= 1 && val <= 400 && !conds.some((c) => c.measure === "weight" && Math.abs(c.pos - m.index) < 18)) {
      addCond({ measure: "weight", dir: "eq", inclusive: true, val, pos: m.index, conj: findConditionConj(t.slice(Math.max(0, m.index - 35), m.index)) });
    }
  }

  const gestRe = /\b(?:at|of)\s+(\d+(?:\.\d+)?)\s+weeks?\s+(?:of\s+)?gestation\b/gi;
  while ((m = gestRe.exec(t)) !== null) {
    const val = parseFloat(m[1]);
    if (isFinite(val)) addCond({ measure: "gestation", dir: "eq", inclusive: true, val, pos: m.index, conj: "when" });
  }
  return conds;
}

// Parse "if (two|2|three|3) of: ..." groups so partial criteria checks are accurate.
function extractLimitGroups(text, conds) {
  const groups = [];
  const re = /\bif\s+(?:at\s+least\s+)?(two|2|three|3|one|1)\s+of\s*:\s*([^.;]+)/gi;
  const wordNum = { one: 1, two: 2, three: 3 };
  let m;
  while ((m = re.exec(text)) !== null) {
    const req = wordNum[m[1].toLowerCase()] || parseInt(m[1], 10);
    const start = m.index;
    const end = m.index + m[0].length;
    const memberConds = conds.filter((c) => c.pos >= start && c.pos < end && (c.dir === "above" || c.dir === "below"));
    if (memberConds.length) groups.push({ required: req, conds: memberConds });
  }
  return groups;
}

function stemToken(w) {
  return w.replace(/ies$/, "y").replace(/(?:ing|ed|es|s|ly|tion|ation|ment)$/i, "");
}

function phraseTerms(text) {
  const words = String(text || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/[\s-]+/);
  const out = new Set();
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.length < 3 || PHRASE_STOP.has(w)) continue;
    const st = stemToken(w);
    if (st.length >= 3 && !PHRASE_STOP.has(st)) out.add(st);
  }
  return out;
}

function extractTargetsInSpan(text, drugs, start, end) {
  const targets = new Set();
  for (let i = 0; i < drugs.length; i++) {
    if (drugs[i].pos >= start && drugs[i].pos < end) addDrugForms(targets, drugs[i].canon);
  }
  const sub = text.slice(start, end);
  for (let i = 0; i < MEASURES.length; i++) {
    const [key, re, , isAct] = MEASURES[i];
    if (!isAct) continue;
    const clean = new RegExp(re.source, re.flags.replace("g", ""));
    if (clean.test(sub)) targets.add("act:" + key);
  }
  for (let i = 0; i < EXTRA_ACTION_TARGETS.length; i++) {
    if (EXTRA_ACTION_TARGETS[i][1].test(sub)) targets.add("act:" + EXTRA_ACTION_TARGETS[i][0]);
  }
  return targets;
}

function extractActionsInClause(normText, drugs, start, end) {
  const seg = normText.slice(start, end);
  const verbs = [];
  let m;

  const scan = (re, basePol, isReduce) => {
    re.lastIndex = 0;
    while ((m = re.exec(seg)) !== null) {
      const pre = seg.slice(Math.max(0, m.index - 36), m.index);
      // "used as first-line" or "avoid X as first-line": modifier inherits the preceding verb's polarity.
      if (/^first[-\s]line$/i.test(m[0]) && /\b(?:as|for)\s+(?:a\s+|the\s+)?$/i.test(pre)) continue;
      const neg = NEGATION_PREFIX_RE.test(pre);
      verbs.push({
        pos: start + m.index,
        end: start + m.index + m[0].length,
        pol: neg ? -basePol : basePol,
        reduce: isReduce && !neg
      });
    }
  };
  scan(POS_VERBS_RE, 1, false);
  scan(NEG_VERBS_RE, -1, false);
  scan(REDUCE_VERBS_RE, 1, true);
  if (!verbs.length) return [];

  verbs.sort((a, b) => a.pos - b.pos);
  const targets = extractTargetsInSpan(normText, drugs, start, end);
  const out = [];

  if (targets.size) {
    targets.forEach((target) => {
      let chosen = verbs[0];
      if (verbs.length > 1) {
        const tIdx = seg.toLowerCase().indexOf(target.replace(/^act:/, ""));
        const tPos = tIdx >= 0 ? start + tIdx : start;
        let bestDist = Infinity;
        for (let vi = 0; vi < verbs.length; vi++) {
          const d = Math.abs(verbs[vi].pos - tPos);
          if (d < bestDist) { bestDist = d; chosen = verbs[vi]; }
        }
      }
      out.push({ target, pol: chosen.pol, reduce: chosen.reduce, npTerms: null });
    });
    return out;
  }

  // Non-drug treatment/procedure rule: capture the subject (passive) or object (active) noun phrase.
  const v = verbs[0];
  const beforeVerb = normText.slice(start, v.pos).trim();
  const afterVerb = normText.slice(v.end, end).trim();
  const isOutcomeReduce = v.reduce && !/\bdose|mg|mcg|g|ml|iu|units?\b/i.test(seg);
  if (isOutcomeReduce) return [];
  const rawNp = beforeVerb.replace(/\b(?:should|must|ought|may|can|is|are|be|not|do|does|never|to|that|which|when|if|while)\b[\s\S]*$/i, "").trim();
  const npTerms = rawNp.length >= 3 ? phraseTerms(rawNp) : phraseTerms(afterVerb.replace(/\b(?:to|for|in|during|after|before|when|if|with|as\s+a)\b[\s\S]*$/i, ""));
  if (npTerms.size) {
    out.push({ target: null, pol: v.pol, reduce: v.reduce, npTerms });
  }
  return out;
}

function extractPolarityRules(normText, drugs, conds) {
  const rules = [];
  const clauses = [];
  const splitRe = /[;.]|,(?!\d)|\b(?:and|but|then|while|whereas|if|when|once|until|unless|even\s+if|despite|because|over(?=\s+[a-z]))\b/gi;
  let last = 0;
  let m;
  while ((m = splitRe.exec(normText)) !== null) {
    if (m.index > last) clauses.push({ start: last, end: m.index });
    last = m.index;
  }
  if (last < normText.length) clauses.push({ start: last, end: normText.length });

  let pendingConds = [];
  for (let ci = 0; ci < clauses.length; ci++) {
    const cl = clauses[ci];
    const clConds = conds.filter((c) => c.pos >= cl.start && c.pos < cl.end);
    const actions = extractActionsInClause(normText, drugs, cl.start, cl.end);
    if (clConds.length && !actions.length) { pendingConds = clConds; continue; }
    const useConds = clConds.length ? clConds : pendingConds;
    if (!actions.length) continue;
    for (let ai = 0; ai < actions.length; ai++) {
      const act = actions[ai];
      const ruleConds = useConds.length ? useConds : [null];
      for (let ki = 0; ki < ruleConds.length; ki++) {
        const c = ruleConds[ki];
        if (c && (c.conj === "until" || c.conj === "unless") && (c.dir === "above" || c.dir === "below")) {
          // "Do not start insulin until K > 3.3" => (-1 when K <= 3.3) and (+1 when K > 3.3).
          rules.push({ ...act, cond: { measure: c.measure, dir: c.dir === "above" ? "below" : "above", val: c.val } });
          if (act.pol !== 0) rules.push({ ...act, pol: -act.pol, reduce: false, cond: { measure: c.measure, dir: c.dir, val: c.val } });
        } else {
          rules.push({ ...act, cond: c });
        }
      }
    }
    if (clConds.length) pendingConds = [];
  }

  if (!rules.some((r) => r.cond) && conds.length) {
    const fc = conds[0];
    if ((fc.conj === "until" || fc.conj === "unless") && (fc.dir === "above" || fc.dir === "below")) {
      const base = rules.slice();
      for (let i = 0; i < base.length; i++) {
        rules.push({ ...base[i], cond: { measure: fc.measure, dir: fc.dir === "above" ? "below" : "above", val: fc.val } });
        if (base[i].pol !== 0) rules.push({ ...base[i], pol: -base[i].pol, reduce: false, cond: { measure: fc.measure, dir: fc.dir, val: fc.val } });
      }
    } else {
      for (let i = 0; i < rules.length; i++) if (!rules[i].cond) rules[i].cond = fc;
    }
  }
  return rules;
}

// Inherit the preceding drug across a semicolon continuation (e.g. "Apixaban 5 mg; reduce to 2.5 mg").
function inheritContinuationDrugs(normText, items, fcDrugs) {
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.drug || !it.isDose) continue;
    const before = normText.slice(0, it.pos);
    const prevDrug = fcDrugs.filter((d) => d.pos < it.pos).pop();
    if (!prevDrug) continue;
    const between = before.slice(prevDrug.end);
    if (/\.(?!\d)/.test(between)) continue;
    if (CONTINUATION_RE.test(between)) it.drug = prevDrug.canon;
  }
}

function compile(text) {
  const raw = String(text || "");
  const norm = preNormalize(raw);
  const fc = FreeCheck.extractFacts(norm, APP_INDEX.lex);
  // Filter topical "urea" false positive when it appears in a lab-panel context.
  if (LAB_UREA_CONTEXT_RE.test(norm)) {
    fc.drugs = fc.drugs.filter((d) => d.canon !== "urea");
    fc.items.forEach((it) => { if (it.drug === "urea") it.drug = null; });
  }
  fixTruncatedRates(norm, fc.items);
  tagElectrolyteFamilies(norm, fc.items);
  inheritContinuationDrugs(norm, fc.items, fc.drugs);

  const items = fc.items.concat(extractExtraNums(norm));
  const drugs = new Set();
  const byDrug = new Map();
  const unattached = [];
  for (let i = 0; i < fc.drugs.length; i++) addDrugForms(drugs, fc.drugs[i].canon);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.drug) {
      if (!byDrug.has(it.drug)) byDrug.set(it.drug, []);
      byDrug.get(it.drug).push(it);
    } else {
      unattached.push(it);
    }
  }
  const routes = extractRoutes(norm, fc.drugs);
  const freqs = extractFreqs(norm);
  const conds = extractConditions(norm);
  const limitGroups = extractLimitGroups(norm, conds);
  const rules = extractPolarityRules(norm, fc.drugs, conds);
  const gf = MaiKGround.facts(norm);
  const hasDosing = fc.drugs.length > 0 && (items.some((it) => it.isDose) || routes.length > 0 || freqs.length > 0);

  return {
    raw, norm, items, drugs, byDrug, unattached, routes, freqs, conds, limitGroups, rules,
    terms: gf.terms,
    isInstruction: SENT_DIRECTIVE_RE.test(norm) || rules.some((r) => r.pol !== 0),
    isSentDirective: SENT_DIRECTIVE_RE.test(norm),
    isPassDirective: PASS_DIRECTIVE_RE.test(norm) || hasDosing,
    ambigNeg: AMBIG_NEG_RE.test(norm)
  };
}

function itemMatches(item, pool) {
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (item.kind === "ratio") {
      if (p.kind === "ratio" && Math.abs(item.a / item.b - p.a / p.b) <= EPS) return true;
      continue;
    }
    if (item.kind === "single") {
      if (p.kind === "single" && fcFamMatch(item.fam, p.fam) && Math.abs(item.v - p.v) <= EPS) return true;
      if (p.kind === "range" && fcFamMatch(item.fam, p.fam) && item.v >= p.lo - EPS && item.v <= p.hi + EPS) return true;
      if (item.daily && p.daily && fcFamMatch(item.daily.fam, p.daily.fam) && Math.abs(item.daily.v - p.daily.v) <= EPS) return true;
      if (item.daily && p.kind === "single" && fcFamMatch(item.daily.fam, p.fam) && Math.abs(item.daily.v - p.v) <= EPS) return true;
      if (p.daily && fcFamMatch(item.fam, p.daily.fam) && Math.abs(item.v - p.daily.v) <= EPS) return true;
      continue;
    }
    if (item.kind === "range") {
      if (p.kind === "range" && fcFamMatch(item.fam, p.fam) && item.lo >= p.lo - EPS && item.hi <= p.hi + EPS) return true;
      if (item.daily && p.daily && fcFamMatch(item.daily.fam, p.daily.fam) && item.daily.lo >= p.daily.lo - EPS && item.daily.hi <= p.daily.hi + EPS) return true;
      continue;
    }
    if (item.kind === "combo") {
      if (p.kind === "combo" && fcFamMatch(item.fam, p.fam) && Math.abs(item.c1 - p.c1) <= EPS && Math.abs(item.c2 - p.c2) <= EPS) return true;
    }
  }
  return false;
}

function drugSupported(canon, passDrugs) {
  if (passDrugs.has(canon)) return true;
  if (canon.indexOf(" + ") >= 0) return canon.split(" + ").every((p) => passDrugs.has(p));
  if (canon.indexOf("-") >= 0) {
    const parts = canon.split("-").filter((p) => p.length >= 4);
    if (parts.length > 1 && parts.every((p) => passDrugs.has(p))) return true;
  }
  return false;
}

function valSatisfies(val, cond) {
  if (cond.dir === "above") return cond.inclusive ? val >= cond.val - EPS : val > cond.val + EPS;
  if (cond.dir === "below") return cond.inclusive ? val <= cond.val + EPS : val < cond.val - EPS;
  return Math.abs(val - cond.val) <= EPS;
}

function condsCompatible(sCond, pCond) {
  if (!sCond || !pCond || sCond.measure !== pCond.measure) return null;
  if (sCond.dir === "above" && pCond.dir === "below") return false;
  if (sCond.dir === "below" && pCond.dir === "above") return false;
  if (sCond.dir === "eq" && (pCond.dir === "below" || pCond.dir === "above")) return !valSatisfies(sCond.val, pCond);
  if (sCond.dir === pCond.dir && Math.abs(sCond.val - pCond.val) <= EPS) return true;
  return null;
}

function npTermsOverlap(a, b) {
  if (!a || !b || !a.size || !b.size) return false;
  let shared = 0;
  a.forEach((t) => { if (b.has(t)) shared++; });
  const minSize = Math.min(a.size, b.size);
  return shared >= 2 && (shared / minSize) >= 0.5;
}

function checkPolarityVeto(S, P) {
  if (S.isInstruction && S.ambigNeg) return { veto: true, certain: false };

  for (let si = 0; si < S.rules.length; si++) {
    const sr = S.rules[si];
    const pMatches = P.rules.filter((pr) =>
      sr.target ? (pr.target === sr.target) : (!pr.target && npTermsOverlap(sr.npTerms, pr.npTerms))
    );
    if (!pMatches.length) continue;

    if (sr.cond) {
      let sawAgree = false;
      let sawConflict = false;
      for (let pi = 0; pi < pMatches.length; pi++) {
        const pr = pMatches[pi];
        if (!pr.cond || pr.cond.measure !== sr.cond.measure) continue;
        const compat = condsCompatible(sr.cond, pr.cond);
        if (compat === true) {
          if (sr.pol !== 0 && pr.pol !== 0 && sr.pol !== pr.pol) sawConflict = true;
          else sawAgree = true;
        } else if (compat === false) {
          if (sr.cond.dir === "eq") {
            if (sr.pol !== 0 && pr.pol !== 0 && sr.pol !== pr.pol) sawConflict = true;
          } else {
            if (sr.pol !== 0 && pr.pol !== 0 && sr.pol === pr.pol) sawConflict = true;
            if (sr.reduce && pr.reduce) sawConflict = true;
          }
        } else if (sr.cond.dir === "eq" && valSatisfies(sr.cond.val, pr.cond) && sr.pol !== pr.pol) {
          sawConflict = true;
        }
      }
      if (sawConflict && !sawAgree) return { veto: true, certain: true };
    } else {
      const hasSamePol = pMatches.some((pr) => pr.pol === sr.pol);
      const hasOpp = pMatches.some((pr) => pr.pol !== 0 && sr.pol !== 0 && pr.pol === -sr.pol);
      if (hasOpp && !hasSamePol) return { veto: true, certain: true };
    }
  }

  for (let i = 0; i < S.conds.length; i++) {
    const sc = S.conds[i];
    if (sc.conj === "until" || sc.conj === "unless") continue;
    for (let j = 0; j < P.conds.length; j++) {
      const pc = P.conds[j];
      if (pc.conj === "until" || pc.conj === "unless" || sc.measure !== pc.measure) continue;
      if ((sc.dir === "above" && pc.dir === "below") || (sc.dir === "below" && pc.dir === "above")) {
        const resolved = S.rules.some((sr) => sr.cond && sr.cond.measure === sc.measure &&
          P.rules.some((pr) => pr.target === sr.target && pr.cond && pr.cond.measure === sc.measure &&
            condsCompatible(sr.cond, pr.cond) === true && sr.pol === pr.pol));
        if (!resolved) return { veto: true, certain: true };
      }
    }
  }

  if (S.isInstruction) {
    for (const r of P.rules) {
      if (r.pol === -1 && r.target && !r.target.startsWith("act:") && S.drugs.has(r.target) &&
          !S.rules.some((sr) => sr.target === r.target && sr.pol !== 0)) {
        return { veto: true, certain: false };
      }
    }
  }
  return { veto: false, certain: false };
}

function checkRouteVeto(S, P) {
  if (!S.routes.length || !P.routes.length) return false;
  const sByDrug = groupByDrug(S.routes, "route");
  const pByDrug = groupByDrug(P.routes, "route");
  const sUnatt = new Set(S.routes.filter((r) => !r.drug).map((r) => r.route));
  const pUnatt = new Set(P.routes.filter((r) => !r.drug).map((r) => r.route));

  for (const [drug, sSet] of sByDrug.entries()) {
    const pSet = pByDrug.get(drug);
    const cmp = (pSet && pSet.size) ? pSet : (pUnatt.size && P.drugs.size <= 1 ? pUnatt : null);
    if (cmp && ![...sSet].some((rt) => cmp.has(rt))) return true;
  }
  if (sUnatt.size && pUnatt.size && S.drugs.size <= 1 && P.drugs.size <= 1) {
    if (![...sUnatt].some((rt) => pUnatt.has(rt))) return true;
  }
  return false;
}

function itemCoveredByThreshold(it, S, P) {
  if (it.isDose && /^(?:mass|iu)/.test(it.fam)) return false;
  for (let i = 0; i < S.conds.length; i++) {
    const sc = S.conds[i];
    if (sc.dir !== "eq" || it.kind !== "single" || Math.abs(it.v - sc.val) > EPS) continue;
    for (let j = 0; j < P.conds.length; j++) {
      const pc = P.conds[j];
      if (pc.measure === sc.measure && (pc.dir === "below" || pc.dir === "above") && valSatisfies(sc.val, pc)) {
        return true;
      }
    }
  }
  return false;
}

function hasOppositeRulePolarity(S, P) {
  for (const sr of S.rules) {
    for (const pr of P.rules) {
      const sameTarget = sr.target ? (sr.target === pr.target) : (!pr.target && npTermsOverlap(sr.npTerms, pr.npTerms));
      if (sameTarget && sr.pol !== 0 && pr.pol !== 0 && sr.pol === -pr.pol) return true;
    }
  }
  return false;
}

function checkPatientValueVeto(S, P) {
  const sEq = S.conds.filter((c) => c.dir === "eq");
  if (!sEq.length) return { veto: false, certain: false };
  // Opposite polarity ("start when K=4.0" vs "withhold below 3.3") intentionally uses values outside the limit.
  if (hasOppositeRulePolarity(S, P)) return { veto: false, certain: false };

  // Grouped "if two of: ..." thresholds.
  for (let gi = 0; gi < P.limitGroups.length; gi++) {
    const g = P.limitGroups[gi];
    let pass = 0;
    let fail = 0;
    for (let ci = 0; ci < g.conds.length; ci++) {
      const pc = g.conds[ci];
      const sc = sEq.find((x) => x.measure === pc.measure);
      if (!sc) continue;
      if (valSatisfies(sc.val, pc)) pass++;
      else fail++;
    }
    if (pass + fail > 0 && pass < g.required && (pass + fail >= g.required || fail > 0)) {
      return { veto: true, certain: true };
    }
  }

  // Standalone "if <measure> >=/<= X" thresholds when sentence gives a patient value that fails it.
  const groupedSet = new Set();
  P.limitGroups.forEach((g) => g.conds.forEach((c) => groupedSet.add(c)));
  for (let i = 0; i < sEq.length; i++) {
    const sc = sEq[i];
    const pLimits = P.conds.filter((pc) => !groupedSet.has(pc) && pc.measure === sc.measure && (pc.dir === "above" || pc.dir === "below") && (pc.conj === "if" || pc.conj === "when" || pc.conj === "once"));
    if (!pLimits.length) continue;
    if (!pLimits.some((pc) => valSatisfies(sc.val, pc))) {
      return { veto: true, certain: true };
    }
  }
  return { veto: false, certain: false };
}

function checkNumberVeto(S, P) {
  const pv = checkPatientValueVeto(S, P);
  if (pv.veto) return pv;

  for (let i = 0; i < S.items.length; i++) {
    const it = S.items[i];
    let pool = P.items;
    if (it.drug) {
      pool = [];
      const direct = P.byDrug.get(it.drug);
      if (direct) pool.push(...direct);
      if (it.drug.indexOf(" + ") >= 0) {
        it.drug.split(" + ").forEach((part) => { const sub = P.byDrug.get(part); if (sub) pool.push(...sub); });
      }
      if (P.unattached.length && (!it.isDose || P.drugs.size <= 1)) pool.push(...P.unattached);
      if (!it.isDose && !pool.length) pool.push(...P.items);
    }
    if (itemMatches(it, pool)) continue;
    if (it.drug && !it.isDose && itemMatches(it, P.items)) continue;
    if (itemCoveredByThreshold(it, S, P)) continue;
    // Certain conflict only when the passage carries a competing item of the same unit family.
    const hasSameFam = pool.some((p) => fcFamMatch(it.fam, p.fam)) || P.items.some((p) => fcFamMatch(it.fam, p.fam));
    return { veto: true, certain: hasSameFam };
  }

  // Frequency disagreement on the same drug (e.g. bd vs once daily).
  const sFreqByDrug = groupByDrug(S.freqs, "freq");
  const pFreqByDrug = groupByDrug(P.freqs, "freq");
  for (const [drug, sSet] of sFreqByDrug.entries()) {
    const pSet = pFreqByDrug.get(drug);
    if (pSet && pSet.size && ![...sSet].some((fq) => pSet.has(fq))) return { veto: true, certain: true };
  }

  // Check frequency-collapsed intervals (e.g. "12 hourly" -> twicedaily) against passage time intervals ("every 2-4 hours").
  const pTimeRanges = P.items.filter((p) => p.fam === "time");
  if (pTimeRanges.length) {
    for (let i = 0; i < S.freqs.length; i++) {
      const f = S.freqs[i];
      if (!f.hours) continue;
      if (P.freqs.some((pf) => pf.freq === f.freq)) continue;
      const secs = f.hours * 3600;
      const hitsRange = pTimeRanges.some((r) =>
        (r.kind === "range" && secs >= r.lo - EPS && secs <= r.hi + EPS) ||
        (r.kind === "single" && Math.abs(secs - r.v) <= EPS)
      );
      if (!hitsRange) return { veto: true, certain: true };
    }
  }
  return { veto: false, certain: false };
}

function vetoDetail(S, P) {
  for (const d of S.drugs) {
    if (!drugSupported(d, P.drugs)) return { reason: "drug", certain: false };
  }
  if (checkRouteVeto(S, P)) return { reason: "route", certain: true };
  const pol = checkPolarityVeto(S, P);
  if (pol.veto) return { reason: "polarity", certain: pol.certain };
  const num = checkNumberVeto(S, P);
  if (num.veto) return { reason: "number", certain: num.certain };
  if (S.isSentDirective && !P.isPassDirective) return { reason: "kind", certain: false };
  return { reason: null, certain: false };
}

export function vetoReason(sentence, passageText) {
  return vetoDetail(compile(sentence), compile(passageText)).reason;
}

function matchScore(S, P) {
  let factHits = 0;
  S.drugs.forEach((d) => { if (drugSupported(d, P.drugs)) factHits++; });
  for (let i = 0; i < S.items.length; i++) {
    const it = S.items[i];
    const pool = (it.drug && P.byDrug.has(it.drug)) ? P.byDrug.get(it.drug) : P.items;
    if (itemMatches(it, pool)) factHits++;
  }
  const sTerms = Object.keys(S.terms).filter((t) => !LEX_STOP.has(t));
  let termHits = 0;
  for (let i = 0; i < sTerms.length; i++) if (P.terms[sTerms[i]]) termHits++;
  return { factHits, termHits, termTotal: sTerms.length, termCov: sTerms.length ? (termHits / sTerms.length) : 0, score: factHits * 3 + termHits };
}

function strictMatchCompiled(S, P) {
  if (vetoDetail(S, P).reason !== null) return false;
  const sc = matchScore(S, P);
  return sc.factHits >= 1 && (sc.termTotal === 0 || sc.termCov >= 0.5);
}

export function strictMatch(sentence, passageText) {
  return strictMatchCompiled(compile(sentence), compile(passageText));
}

function needsWarn(S) {
  return S.items.length > 0 || (S.drugs.size > 0 && S.isInstruction);
}

function sourcePassages(src) {
  if (!src || !Array.isArray(src.passages)) return [];
  const out = [];
  for (let i = 0; i < src.passages.length; i++) {
    const p = src.passages[i];
    const clean = String(typeof p === "string" ? p : (p && p.text) || "").trim();
    if (clean) out.push(compile(clean));
  }
  return out;
}

export function checkCitations(md, sources) {
  const outSources = (Array.isArray(sources) ? sources : []).map((s) => Object.assign({}, s));
  const byId = new Map();
  for (let i = 0; i < outSources.length; i++) {
    const s = outSources[i];
    if (!s) continue;
    const id = s.id != null ? s.id : (s.n != null ? s.n : (i + 1));
    const passages = sourcePassages(s);
    if (passages.length) byId.set(id, { id, passages });
  }

  const sentences = splitCited(md).map((u) => {
    const S = compile(u.text);
    if (u.cites.length) {
      const surviving = [];
      const vetoes = [];
      let knownCount = 0;
      for (let i = 0; i < u.cites.length; i++) {
        const rec = byId.get(u.cites[i]);
        if (!rec) continue;
        knownCount++;
        let bestScore = -1;
        for (let pi = 0; pi < rec.passages.length; pi++) {
          const vd = vetoDetail(S, rec.passages[pi]);
          if (vd.reason === null) {
            const sc = matchScore(S, rec.passages[pi]).score;
            if (sc > bestScore) bestScore = sc;
          } else {
            vetoes.push(vd);
          }
        }
        if (bestScore >= 0) surviving.push({ id: rec.id, score: bestScore });
      }
      if (surviving.length) {
        surviving.sort((a, b) => (b.score - a.score) || (a.id - b.id));
        return { text: u.text, sources: surviving.slice(0, MAX_SOURCES).map((x) => x.id), supported: true, status: "cited", warn: false };
      }
      if (knownCount > 0 && vetoes.length > 0 && vetoes.every((v) => v.certain && (v.reason === "number" || v.reason === "route" || v.reason === "polarity"))) {
        return { text: u.text, sources: [], supported: false, status: "conflict", warn: true };
      }
    }

    const matched = [];
    byId.forEach((rec) => {
      let bestScore = -1;
      for (let pi = 0; pi < rec.passages.length; pi++) {
        if (!strictMatchCompiled(S, rec.passages[pi])) continue;
        const sc = matchScore(S, rec.passages[pi]).score;
        if (sc > bestScore) bestScore = sc;
      }
      if (bestScore >= 0) matched.push({ id: rec.id, score: bestScore });
    });
    if (matched.length) {
      matched.sort((a, b) => (b.score - a.score) || (a.id - b.id));
      return { text: u.text, sources: matched.slice(0, MAX_SOURCES).map((x) => x.id), supported: true, status: "matched", warn: false };
    }
    return { text: u.text, sources: [], supported: false, status: "uncited", warn: needsWarn(S) };
  });

  return { sentences, sources: outSources };
}

export function evidenceStrength(source) {
  if (!source || typeof source !== "object") return null;
  const title = String(source.title || "");
  if (/\bstewardmd\b/i.test(title)) return { level: null, label: "StewardMD Knowledge Base" };
  const ptList = []
    .concat(Array.isArray(source.pubTypes) ? source.pubTypes : (source.pubTypes ? [source.pubTypes] : []))
    .concat(Array.isArray(source.pubtype) ? source.pubtype : (source.pubtype ? [source.pubtype] : []));
  const ptJoined = ptList.map((x) => String(x || "").trim()).filter(Boolean).join(" | ");
  if (ptJoined) {
    if (/\b(?:practice guideline|guideline)\b/i.test(ptJoined)) return { level: 1, label: "Guideline" };
    if (/\bmeta-analysis\b/i.test(ptJoined)) return { level: 1, label: "Meta-analysis" };
    if (/\bsystematic review\b/i.test(ptJoined)) return { level: 1, label: "Systematic review" };
    if (/\b(?:randomi[sz]ed controlled trial|controlled clinical trial|pragmatic clinical trial|equivalence trial|clinical trial)\b/i.test(ptJoined)) return { level: 2, label: "Randomised trial" };
    if (/\b(?:observational study|cohort stud(?:y|ies)|case-control stud(?:y|ies)|cross-sectional stud(?:y|ies)|multicenter study|comparative study)\b/i.test(ptJoined)) return { level: 3, label: "Observational study" };
    if (/\bcase reports?\b/i.test(ptJoined)) return { level: 5, label: "Case report" };
  }
  if (GUIDELINE_ACRONYMS.test(title) || GUIDELINE_PHRASE_RE.test(title)) return { level: 1, label: "Guideline" };
  if (/\breview\b/i.test(ptJoined)) return { level: 4, label: "Review" };
  return null;
}

export function answerStrength(result) {
  if (!result || !Array.isArray(result.sentences) || !Array.isArray(result.sources)) return null;
  const byId = new Map();
  for (let i = 0; i < result.sources.length; i++) {
    const s = result.sources[i];
    if (s) byId.set(s.id != null ? s.id : (s.n != null ? s.n : (i + 1)), s);
  }
  const supportingIds = new Set();
  for (let i = 0; i < result.sentences.length; i++) {
    const sent = result.sentences[i];
    if (sent && sent.supported && Array.isArray(sent.sources)) sent.sources.forEach((id) => supportingIds.add(id));
  }
  if (!supportingIds.size) return null;
  const counts = {};
  let bestLabel = null;
  let bestRank = Infinity;
  supportingIds.forEach((id) => {
    const st = evidenceStrength(byId.get(id));
    if (!st) return;
    counts[st.label] = (counts[st.label] || 0) + 1;
    const rank = TYPE_RANK[st.label] != null ? TYPE_RANK[st.label] : 50;
    if (rank < bestRank) { bestRank = rank; bestLabel = st.label; }
  });
  return bestLabel ? { label: bestLabel, counts } : null;
}
