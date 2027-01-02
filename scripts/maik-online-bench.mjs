#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  RESEARCH_PUBTYPE_FILTER,
  researchKeywords,
  researchTermFor,
  researchTopic,
  sourceOnTopic,
} from "../functions/_research.js";
import { fetchEvidencePapers, resolveEvidenceQuery, buildEvidenceQuery } from "../functions/_maik_evidence.js";
import { ncbiFetch, parsePubmedXml } from "../functions/_pubmed.js";
import { stripIdentifiers } from "../functions/_deid.js";
import { RUNWARE_DEFAULT_MODEL } from "../functions/_runware.js";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
const UA = "StewardMD-Bench/1.0 (+https://stewardmd.in)";
const DEFAULT_EMAIL = "support@stewardmd.in";

export const DEFAULT_DATASET = "~/medgemma-train/chatrl/set_dev.jsonl";
export const DEFAULT_SCORER = "~/medgemma-train/chatrl/reward.py";
export const DEFAULT_LIMIT = 6;
export const DEFAULT_SPLIT_SEED = 42;
export const EVPROOF_PROMPT_ABSTRACT_CHARS = 6 * 3000;

// USD per 1M tokens. Converted from repo INR/1k rates (Rs 96/USD) and source comments:
// - openai:gpt@6-luna: functions/_runware.js line 8 and functions/_ai_usage.js line 115
// - deepseek:v4.1@flash-1214: functions/_runware.js line 27 and functions/_ai_usage.js line 120
// - deepseek:v4.1@flash-1017: functions/_ai_usage.js line 118
// - deepseek:v4@flash: functions/_maik_tiers.js line 30 and functions/_ai_usage.js line 122
// - google:gemini@3.1-flash-lite / gemini-3.1-flash-lite: functions/_runware.js line 11 and functions/_ai_usage.js line 101
// - gemini-2.5-flash / gemini-3.5-flash-lite: functions/_ai_usage.js lines 96, 100
// - gemini-3.6-flash / gemini-3.8-flash (intro rate through 2026-12-31): functions/_ai_usage.js lines 104, 109
export const PRICE_PER_1M_USD = {
  "openai:gpt@6-luna": { inPer1M: 0.10, outPer1M: 0.50 },
  "deepseek:v4.1@flash-1214": { inPer1M: 0.15, outPer1M: 0.60 },
  "deepseek:v4.1@flash-1017": { inPer1M: 0.15, outPer1M: 0.60 },
  "deepseek:v4@flash": { inPer1M: 0.076, outPer1M: 0.153 },
  "google:gemini@3.1-flash-lite": { inPer1M: 0.25, outPer1M: 1.50 },
  "gemini-3.1-flash-lite": { inPer1M: 0.25, outPer1M: 1.50 },
  "gemini-2.5-flash": { inPer1M: 0.30, outPer1M: 2.50 },
  "gemini-3.5-flash-lite": { inPer1M: 0.30, outPer1M: 2.50 },
  "gemini-3.6-flash": { inPer1M: 0.75, outPer1M: 3.75 },
  "gemini-3.8-flash": { inPer1M: 0.75, outPer1M: 3.75 },
};

const STOP_WORDS = new Set(
  "a an the and or of to in on for with at by from as is are be been being was were if then than this that these those it its into over under per not no do does did can may might should would will shall must only also any all each both either more most less very such same other which who whom whose what when where why how there their them they he she his her him you your we our us patient patients give given use used using start started orally oral daily day days".split(/\s+/)
);

const HINGLISH_RE = /\b(?:kya|hai|hain|karu|karun|karau|kare|karen|karna|karo|nahi|nhi|bheju|bhejein|dena|dein|lena|baad|pehle|kab|kitna|kitni|kitne|kaun|kaha|kaisa|kaisi|batao|bata|sakta|sakti|chahiye|wala|wali|wale|abhi|bahut|thoda|zyada|raha|rahi|rahe|dawa|dard|bukhar|khansi|saans|khoon|peshab|goli|aur|lekin|agar|toh|matlab|bhi|hota|hoti|hoga|hogi|badh|gaya|gayi|chalu|shuru|theek|thik|kharab|jaruri|zaruri|dunga|dungi|khaya|rakhne|samajh|turant|wapas|lao|diye|diya|liye|phir|kal|roz|mahine|saal|bina|sirf|ya\s+nahi|de\s+du|de\s+dun|kar\s+du|du\s+kya|kya\s+du|kya\s+karu|ke\s+baad|ke\s+liye|me\s+kya|ho\s+gaya)\b/i;

const PY_BATCH_SCORER = [
  "import importlib.util, json, sys",
  "spec = importlib.util.spec_from_file_location('reward', sys.argv[1])",
  "mod = importlib.util.module_from_spec(spec)",
  "spec.loader.exec_module(mod)",
  "items = json.loads(sys.stdin.read())",
  "out = [mod.score(it.get('answer', ''), it.get('row', {})) for it in items]",
  "sys.stdout.write(json.dumps(out))",
].join("\n");

const ENV_ALLOWLIST = [
  "AI_PROVIDER",
  "RUNWARE_API_KEY",
  "RUNWARE_MODEL",
  "RUNWARE_NATIVE_MODEL",
  "RUNWARE_REASONING",
  "VERTEX_API_KEY",
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "GCP_PROJECT",
  "GCP_LOCATION",
  "GCP_SA_EMAIL",
  "GCP_WIF_PRIVATE_KEY",
  "GCP_WIF_AUDIENCE",
  "GCP_WIF_KID",
  "GCP_WIF_ISSUER",
  "GCP_WIF_SUBJECT",
  "GCP_SA_PRIVATE_KEY",
  "NCBI_EMAIL",
  "NCBI_API_KEY",
  "MAIK_EVPROOF",
  "MAIK_EVIDENCE_MAX_OUTPUT",
  "MAIK_AI_TIMEOUT_MS",
  "MAIK_AI_DEADLINE_MS",
];

export function expandHome(p) {
  if (!p) return p;
  if (p === "~") return os.homedir();
  if (p.startsWith("~/")) return path.join(os.homedir(), p.slice(2));
  return p;
}

export function parseArgs(argv) {
  const opts = {
    mode: "retrieval",
    search: "new",
    split: "all",
    budgetMs: 6000,
    n: null,
    seed: null,
    limit: DEFAULT_LIMIT,
    evproof: false,
    yesSpend: false,
    maxUsd: null,
    out: null,
    data: DEFAULT_DATASET,
    scorer: DEFAULT_SCORER,
  };

  function needVal(flag, i) {
    if (i + 1 >= argv.length) throw new Error(`Missing value for ${flag}`);
    return argv[i + 1];
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--mode") {
      const v = needVal(arg, i++);
      if (v !== "retrieval" && v !== "answer") {
        throw new Error(`Invalid --mode "${v}" (expected "retrieval" or "answer")`);
      }
      opts.mode = v;
    } else if (arg === "--search") {
      const v = needVal(arg, i++);
      if (v !== "new" && v !== "old") {
        throw new Error(`Invalid --search "${v}" (expected "new" or "old")`);
      }
      opts.search = v;
    } else if (arg === "--split") {
      const v = needVal(arg, i++);
      if (v !== "dev" && v !== "held" && v !== "all") {
        throw new Error(`Invalid --split "${v}" (expected "dev", "held", or "all")`);
      }
      opts.split = v;
    } else if (arg === "--budget-ms") {
      const raw = needVal(arg, i++);
      const v = Number(raw);
      if (!Number.isInteger(v) || v <= 0) throw new Error(`Invalid --budget-ms "${raw}" (expected positive integer)`);
      opts.budgetMs = v;
    } else if (arg === "--n") {
      const raw = needVal(arg, i++);
      const v = Number(raw);
      if (!Number.isInteger(v) || v <= 0) throw new Error(`Invalid --n "${raw}" (expected positive integer)`);
      opts.n = v;
    } else if (arg === "--seed") {
      const raw = needVal(arg, i++);
      const v = Number(raw);
      if (!Number.isFinite(v)) throw new Error(`Invalid --seed "${raw}" (expected finite number)`);
      opts.seed = Math.floor(v);
    } else if (arg === "--limit") {
      const raw = needVal(arg, i++);
      const v = Number(raw);
      if (!Number.isInteger(v) || v <= 0) throw new Error(`Invalid --limit "${raw}" (expected positive integer)`);
      opts.limit = v;
    } else if (arg === "--evproof") {
      opts.evproof = true;
    } else if (arg === "--yes-spend") {
      opts.yesSpend = true;
    } else if (arg === "--max-usd") {
      const raw = needVal(arg, i++);
      const v = Number(raw);
      if (!Number.isFinite(v) || v <= 0) throw new Error(`Invalid --max-usd "${raw}" (expected positive number)`);
      opts.maxUsd = v;
    } else if (arg === "--out") {
      opts.out = needVal(arg, i++);
    } else if (arg === "--data") {
      opts.data = needVal(arg, i++);
    } else if (arg === "--scorer") {
      opts.scorer = needVal(arg, i++);
    } else if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else {
      throw new Error(`Unknown argument "${arg}"`);
    }
  }
  return opts;
}

export function checkSpendGuard(opts) {
  if (opts.mode !== "answer") return;
  if (!opts.yesSpend) {
    throw new Error("Refusing paid --mode answer without --yes-spend.");
  }
  if (!Number.isFinite(opts.maxUsd) || opts.maxUsd <= 0) {
    throw new Error("Refusing paid --mode answer without a positive --max-usd X cap.");
  }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function splitDataset(rows, split = "all", seed = DEFAULT_SPLIT_SEED) {
  if (!split || split === "all") return rows.slice();
  const shuffled = selectQuestions(rows, { seed });
  const half = Math.floor(shuffled.length / 2);
  return split === "dev" ? shuffled.slice(0, half) : shuffled.slice(half);
}

export function selectQuestions(rows, { n = null, seed = null } = {}) {
  const list = rows.slice();
  if (seed !== null && seed !== undefined) {
    const rng = mulberry32(seed);
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
  }
  return n !== null && n !== undefined ? list.slice(0, n) : list;
}

export function isHinglish(q) {
  return HINGLISH_RE.test(String(q || ""));
}

export function loadDataset(filePath) {
  const resolved = expandHome(filePath);
  const raw = fs.readFileSync(resolved, "utf8");
  return raw
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
}

function normText(t) {
  return String(t || "")
    .toLowerCase()
    .replace(/µ/g, "u")
    .replace(/[–‑‐—]/g, "-")
    .replace(/(\d),(\d{3})/g, "$1$2")
    .replace(/[^a-z0-9.%/+ -]+/g, " ");
}

function keyTokens(text) {
  const words = normText(text).match(/\d+(?:\.\d+)?|[a-z][a-z0-9-]{2,}/g) || [];
  return words.filter((w) => !STOP_WORDS.has(w));
}

// Mirrors reward.py present() so abstract lexical coverage uses the same match rules.
export function abstractMatchesMust(abstractText, item) {
  const absN = normText(abstractText);
  if (!absN.trim()) return false;
  const alts = (item && item.alts) || [];
  for (const alt of alts) {
    const a = normText(alt).trim();
    if (a && absN.includes(a)) return true;
  }
  const keys = keyTokens(item && item.text);
  if (!keys.length) return false;
  const wordSet = new Set(absN.match(/\d+(?:\.\d+)?|[a-z][a-z0-9-]{2,}/g) || []);
  for (const k of keys) {
    if (k[0] >= "0" && k[0] <= "9" && !wordSet.has(k)) return false;
  }
  let head = "";
  for (const k of keys) {
    if (!(k[0] >= "0" && k[0] <= "9") && k.length > head.length) head = k;
  }
  if (head && !wordSet.has(head)) return false;
  let hits = 0;
  for (const k of keys) {
    if (wordSet.has(k)) hits++;
  }
  return hits / keys.length >= 0.6;
}

export function abstractHasMust(abstracts, item) {
  for (const abs of abstracts || []) {
    if (abstractMatchesMust(abs, item)) return true;
  }
  return false;
}

function normUkUsBench(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/haemorrhag/g, "hemorrhag")
    .replace(/haemoglobin/g, "hemoglobin")
    .replace(/hypokalaem/g, "hypokalem")
    .replace(/hyperkalaem/g, "hyperkalem")
    .replace(/phosphataem/g, "phosphatem")
    .replace(/candidaem/g, "candidem")
    .replace(/anaem/g, "anem")
    .replace(/oedema/g, "edema")
    .replace(/oesophag/g, "esophag")
    .replace(/diarrhoe/g, "diarrhe")
    .replace(/paediatr/g, "pediatr")
    .replace(/aemia\b/g, "emia")
    .replace(/haem/g, "hem")
    .replace(/[-_]+/g, " ")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const PAGE_NOISE = new Set(["and", "or", "of", "in", "the", "with", "adult", "adults", "india", "international", "disease", "syndrome"]);

// Derive simple synonyms/tokens from the ground-truth `page` slug for scoring ONLY.
// Never pass `page` into the search.
export function pageConditionTokens(page) {
  const clean = normUkUsBench(page);
  if (!clean) return [];
  const words = clean.split(" ").filter((w) => w.length >= 3 && !PAGE_NOISE.has(w));
  const out = new Set(words);
  if (clean.includes("pre eclampsia")) out.add("preeclampsia");
  if (clean.includes("hepatitis b")) out.add("hbv");
  if (clean.includes("hepatitis c")) out.add("hcv");
  if (clean.includes("postpartum hemorrhage")) out.add("pph");
  if (clean.includes("immune thrombocytopenia")) out.add("itp");
  if (clean.includes("pneumocystis pneumonia")) out.add("pcp");
  if (clean.includes("rapid sequence intubation")) out.add("rsi");
  if (clean.includes("calcium blocker")) out.add("calcium channel blocker");
  if (clean.includes("beta blocker")) out.add("betablocker");
  return Array.from(out);
}

export function abstractNamesPageCondition(abstractText, page) {
  const normAbs = normUkUsBench(abstractText);
  if (!normAbs) return false;
  const tokens = pageConditionTokens(page);
  if (!tokens.length) return false;
  const absWords = new Set(normAbs.split(" "));
  for (const tok of tokens) {
    if (tok.includes(" ")) {
      if (normAbs.includes(tok)) return true;
    } else if (tok.length <= 4) {
      if (absWords.has(tok)) return true;
    } else if (normAbs.includes(tok) || (tok.length >= 7 && normAbs.includes(tok.slice(0, tok.length - 2)))) {
      return true;
    }
  }
  return false;
}

export function percentile(values, p) {
  if (!values || !values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(sorted.length - 1, idx))];
}

export function median(values) {
  if (!values || !values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function round(val, digits = 4) {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  const m = 10 ** digits;
  return Math.round(val * m) / m;
}

function share(num, den) {
  return den > 0 ? round(num / den, 4) : null;
}

function pct(val) {
  return val === null || val === undefined ? "n/a" : `${(val * 100).toFixed(1)}%`;
}

function numFmt(val, digits = 3) {
  return val === null || val === undefined ? "n/a" : Number(val).toFixed(digits);
}

function msFmt(val) {
  return val === null || val === undefined ? "n/a" : `${Math.round(val)} ms`;
}

function bucketRetrieval(rows) {
  const succeeded = rows.filter((r) => !r.failed);
  const failed = rows.filter((r) => r.failed);
  const times = succeeded.map((r) => r.ms).filter((v) => Number.isFinite(v));

  let zeroPapers = 0;
  let atLeast3WithAbstract = 0;
  let pageHit1 = 0;
  let pageHit3 = 0;
  let withPage = 0;
  let mustTotal = 0;
  let mustHit = 0;

  let rawZeroPapers = 0;
  let rawAtLeast3WithAbstract = 0;
  let rawMustHit = 0;

  for (const r of succeeded) {
    if (r.paperCount === 0) zeroPapers++;
    if (r.abstractCount >= 3) atLeast3WithAbstract++;
    if (r.page) {
      withPage++;
      if ((r.pageMatchCount || 0) >= 1) pageHit1++;
      if ((r.pageMatchCount || 0) >= 3) pageHit3++;
    }
    mustTotal += r.mustTotal || 0;
    mustHit += r.mustHit || 0;

    if (r.rawPaperCount === 0) rawZeroPapers++;
    if (r.rawAbstractCount >= 3) rawAtLeast3WithAbstract++;
    rawMustHit += r.rawMustHit || 0;
  }

  return {
    totalQuestions: rows.length,
    succeededQuestions: succeeded.length,
    failedQuestions: failed.length,
    zeroPapers,
    zeroPaperShare: share(zeroPapers, succeeded.length),
    atLeast3WithAbstract,
    atLeast3WithAbstractShare: share(atLeast3WithAbstract, succeeded.length),
    withPage,
    pageHit1,
    pageHit1Share: share(pageHit1, withPage),
    pageHit3,
    pageHit3Share: share(pageHit3, withPage),
    mustTotal,
    mustHit,
    mustInAbstractShare: share(mustHit, mustTotal),
    medianMs: round(median(times), 1),
    p90Ms: round(percentile(times, 90), 1),
    rawZeroPaperShare: share(rawZeroPapers, succeeded.length),
    rawAtLeast3WithAbstractShare: share(rawAtLeast3WithAbstract, succeeded.length),
    rawMustInAbstractShare: share(rawMustHit, mustTotal),
  };
}

export function summarizeRetrieval(rows) {
  const english = rows.filter((r) => !r.hinglish);
  const hinglish = rows.filter((r) => r.hinglish);
  return {
    overall: bucketRetrieval(rows),
    english: bucketRetrieval(english),
    hinglish: bucketRetrieval(hinglish),
  };
}

export function formatRetrievalSummary(summary, meta = {}) {
  const lines = [];
  const o = summary.overall;
  lines.push("MaiK retrieval benchmark summary");
  if (meta.search) lines.push(`Search mode: ${meta.search}`);
  if (meta.split) lines.push(`Split: ${meta.split}`);
  if (meta.limit != null) lines.push(`Papers requested per question: ${meta.limit}`);
  lines.push(
    `Questions: ${o.totalQuestions} total, ${o.succeededQuestions} succeeded, ${o.failedQuestions} failed`
  );
  lines.push(
    `After server filter (shares over ${o.succeededQuestions} succeeded):`
  );
  lines.push(`  0 papers: ${o.zeroPapers}/${o.succeededQuestions} (${pct(o.zeroPaperShare)})`);
  lines.push(
    `  >=3 papers with abstract: ${o.atLeast3WithAbstract}/${o.succeededQuestions} (${pct(o.atLeast3WithAbstractShare)})`
  );
  if (o.withPage > 0) {
    lines.push(
      `  page condition in >=1 abstract: ${o.pageHit1}/${o.withPage} (${pct(o.pageHit1Share)})`
    );
    lines.push(
      `  page condition in >=3 abstracts: ${o.pageHit3}/${o.withPage} (${pct(o.pageHit3Share)})`
    );
  }
  lines.push(`  must items in >=1 abstract: ${o.mustHit}/${o.mustTotal} (${pct(o.mustInAbstractShare)})`);
  lines.push(`  time: median ${msFmt(o.medianMs)}, p90 ${msFmt(o.p90Ms)}`);
  lines.push(
    `Before sourceOnTopic filter: 0 papers ${pct(o.rawZeroPaperShare)}, >=3 with abstract ${pct(o.rawAtLeast3WithAbstractShare)}, must in abstract ${pct(o.rawMustInAbstractShare)}`
  );
  for (const [label, key] of [
    ["English", "english"],
    ["Hinglish", "hinglish"],
  ]) {
    const b = summary[key];
    lines.push(
      `${label} (${b.succeededQuestions}/${b.totalQuestions} ok, ${b.failedQuestions} failed): 0 papers ${pct(b.zeroPaperShare)}, >=3 w/ abstract ${pct(b.atLeast3WithAbstractShare)}, must ${b.mustHit}/${b.mustTotal} (${pct(b.mustInAbstractShare)}), median ${msFmt(b.medianMs)}, p90 ${msFmt(b.p90Ms)}`
    );
  }
  return lines.join("\n");
}

function bucketAnswers(rows) {
  const succeeded = rows.filter((r) => !r.failed && !r.skippedByCap);
  const failed = rows.filter((r) => r.failed);
  const scores = succeeded.map((r) => r.score).filter((v) => Number.isFinite(v));
  const times = succeeded.map((r) => r.ms).filter((v) => Number.isFinite(v));

  let withSentences = 0;
  let totalSentences = 0;
  let supportedSentences = 0;
  const perQuestionSupport = [];
  for (const r of succeeded) {
    if (Array.isArray(r.sentences) && r.sentences.length) {
      withSentences++;
      const sup = r.sentences.filter((s) => s && s.supported).length;
      totalSentences += r.sentences.length;
      supportedSentences += sup;
      perQuestionSupport.push(sup / r.sentences.length);
    }
  }

  const meanScore = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const meanSentShare = perQuestionSupport.length
    ? perQuestionSupport.reduce((a, b) => a + b, 0) / perQuestionSupport.length
    : null;

  return {
    totalQuestions: rows.length,
    succeededQuestions: succeeded.length,
    failedQuestions: failed.length,
    scoredQuestions: scores.length,
    meanScore: round(meanScore, 4),
    medianScore: round(median(scores), 4),
    questionsWithSentences: withSentences,
    totalSentences,
    supportedSentences,
    sentenceSupportShare: share(supportedSentences, totalSentences),
    meanQuestionSentenceSupportShare: round(meanSentShare, 4),
    medianMs: round(median(times), 1),
    p90Ms: round(percentile(times, 90), 1),
  };
}

export function summarizeAnswers(rows, extra = {}) {
  const english = rows.filter((r) => !r.hinglish);
  const hinglish = rows.filter((r) => r.hinglish);
  const spentUsd = rows.reduce((sum, r) => sum + (Number.isFinite(r.estCostUsd) ? r.estCostUsd : 0), 0);
  return {
    overall: bucketAnswers(rows),
    english: bucketAnswers(english),
    hinglish: bucketAnswers(hinglish),
    estSpentUsd: round(spentUsd, 6),
    stoppedByCap: !!extra.stoppedByCap,
    notRunCount: extra.notRunCount || 0,
    model: extra.model || null,
    evproof: !!extra.evproof,
  };
}

export function formatAnswerSummary(summary) {
  const lines = [];
  const o = summary.overall;
  lines.push("MaiK answer benchmark summary");
  if (summary.model) lines.push(`Model used for cost estimate: ${summary.model} (evproof: ${summary.evproof ? "on" : "off"})`);
  lines.push(
    `Questions: ${o.totalQuestions} attempted, ${o.succeededQuestions} succeeded, ${o.failedQuestions} failed, ${summary.notRunCount} not run${summary.stoppedByCap ? " (stopped at --max-usd cap)" : ""}`
  );
  lines.push(`reward.py score (over ${o.scoredQuestions} scored): mean ${numFmt(o.meanScore)}, median ${numFmt(o.medianScore)}`);
  if (o.questionsWithSentences > 0) {
    lines.push(
      `Supported sentences (${o.questionsWithSentences} responses): ${o.supportedSentences}/${o.totalSentences} (${pct(o.sentenceSupportShare)}), mean per question ${pct(o.meanQuestionSentenceSupportShare)}`
    );
  } else {
    lines.push("Supported sentences: n/a (no responses carried a sentences array)");
  }
  lines.push(`Time: median ${msFmt(o.medianMs)}, p90 ${msFmt(o.p90Ms)}`);
  lines.push(`Estimated spend: $${Number(summary.estSpentUsd || 0).toFixed(4)}`);
  for (const [label, key] of [
    ["English", "english"],
    ["Hinglish", "hinglish"],
  ]) {
    const b = summary[key];
    lines.push(
      `${label} (${b.succeededQuestions}/${b.totalQuestions} ok, ${b.failedQuestions} failed): mean ${numFmt(b.meanScore)}, median ${numFmt(b.medianScore)}, supported ${pct(b.sentenceSupportShare)}, median ${msFmt(b.medianMs)}`
    );
  }
  return lines.join("\n");
}

export function estimateTokens(chars) {
  return Math.ceil(Math.max(0, Number(chars) || 0) / 4);
}

export function resolveAnswerModel(env = {}) {
  const provider = String(env.AI_PROVIDER || "").toLowerCase();
  if (provider === "runware" || (!provider && env.RUNWARE_API_KEY)) {
    return String(env.RUNWARE_MODEL || "").trim() || RUNWARE_DEFAULT_MODEL;
  }
  return String(env.GEMINI_MODEL || "").trim() || "gemini-3.1-flash-lite";
}

export function estimateCostUsd(inTokens, outTokens, model) {
  const price = PRICE_PER_1M_USD[model] || PRICE_PER_1M_USD["gemini-3.1-flash-lite"];
  return (Math.max(0, inTokens) / 1e6) * price.inPer1M + (Math.max(0, outTokens) / 1e6) * price.outPer1M;
}

export function estimatePlannedCostUsd(rows, { evproof = false, model = RUNWARE_DEFAULT_MODEL, sysChars = 2400 } = {}) {
  // With evproof on, abstracts sit in the prompt (up to 6 x 3,000 chars) even though they are not in the reply.
  const srcChars = evproof ? EVPROOF_PROMPT_ABSTRACT_CHARS + 1200 : 1200;
  const estOutTok = 700;
  let total = 0;
  for (const row of rows) {
    const qChars = String((row && row.q) || "").length;
    const inTok = estimateTokens(sysChars + qChars + srcChars);
    total += estimateCostUsd(inTok, estOutTok, model);
  }
  return round(total, 6);
}

export function buildAnswerEnv(procEnv = process.env) {
  const env = {
    // Calling onRequest directly in Node has no Firebase App Check token or KV binding.
    APPCHECK_EMERGENCY_OFF: "1",
  };
  for (const key of ENV_ALLOWLIST) {
    if (procEnv[key] !== undefined && procEnv[key] !== "") {
      env[key] = procEnv[key];
    }
  }
  if (!env.AI_PROVIDER && env.RUNWARE_API_KEY) env.AI_PROVIDER = "runware";
  return env;
}

function resolveTopic(question) {
  const searchQ = stripIdentifiers(String(question || "").slice(0, 1000));
  const topic = stripIdentifiers(researchTopic(searchQ, []));
  return topic || researchTermFor(searchQ);
}

async function fetchPubmedWithAbstracts(topicStr, limit, env) {
  // Omit NCBI_API_KEY so ncbiFetch enforces 360ms spacing (under 3 req/s).
  const safeEnv = { NCBI_EMAIL: (env && env.NCBI_EMAIL) || DEFAULT_EMAIL };
  const cred = "&tool=stewardmd&email=" + encodeURIComponent(safeEnv.NCBI_EMAIL);
  const term = encodeURIComponent(
    topicStr + " AND " + RESEARCH_PUBTYPE_FILTER + ' AND English[lang] AND ("2013"[dp] : "3000"[dp])'
  );
  const esRes = await ncbiFetch(
    EUTILS + "esearch.fcgi?db=pubmed&retmode=json&retmax=" + limit + "&sort=relevance" + cred + "&term=" + term,
    { headers: { "User-Agent": UA, Accept: "application/json" } },
    safeEnv
  );
  if (!esRes.ok) throw new Error(`esearch HTTP ${esRes.status}`);
  const esData = await esRes.json();
  if (esData && esData.esearchresult && esData.esearchresult.ERROR) {
    throw new Error(`esearch error: ${esData.esearchresult.ERROR}`);
  }
  const ids = ((esData && esData.esearchresult && esData.esearchresult.idlist) || []).slice(0, limit);
  if (!ids.length) return [];

  const efRes = await ncbiFetch(
    EUTILS + "efetch.fcgi?db=pubmed&retmode=xml&rettype=abstract&id=" + ids.join(",") + cred,
    { headers: { "User-Agent": UA, Accept: "application/xml" } },
    safeEnv
  );
  if (!efRes.ok) throw new Error(`efetch HTTP ${efRes.status}`);
  const xml = await efRes.text();
  const byId = new Map();
  for (const rec of parsePubmedXml(xml)) {
    if (rec && rec.pmid && rec.title) byId.set(rec.pmid, rec);
  }
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

export async function runRetrievalBench(rows, opts = {}) {
  const limit = opts.limit || DEFAULT_LIMIT;
  const searchMode = opts.search || "new";
  const env = opts.env || { NCBI_EMAIL: process.env.NCBI_EMAIL || DEFAULT_EMAIL };
  const safeEnv = { NCBI_EMAIL: (env && env.NCBI_EMAIL) || DEFAULT_EMAIL };
  const results = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const hinglish = isHinglish(row.q);
    const cleanQ = stripIdentifiers(String(row.q || "").slice(0, 1000));
    const topic = resolveTopic(row.q);
    const kw = researchKeywords(topic);
    const mustItems = Array.isArray(row.must) ? row.must : [];
    const steps = searchMode === "new"
      ? await resolveEvidenceQuery(safeEnv, topic, { question: cleanQ }).then((r) => {
          const q = buildEvidenceQuery(r, RESEARCH_PUBTYPE_FILTER);
          return r.focus ? [q.pubmed] : [q.pubmedNoFocus];
        }).catch(() => (topic ? [topic] : []))
      : (topic ? [topic] : []);
    const t0 = Date.now();
    try {
      let rawPapers = [];
      let onTopicPapers = [];
      if (searchMode === "new") {
        // Never pass row.page or row.must into fetchEvidencePapers.
        const papers = await fetchEvidencePapers(safeEnv, topic, {
          question: cleanQ,
          limit,
          ptypeFilter: RESEARCH_PUBTYPE_FILTER,
          budgetMs: opts.budgetMs || 6000,
        });
        rawPapers = papers;
        onTopicPapers = papers;
      } else {
        rawPapers = topic ? await fetchPubmedWithAbstracts(topic, limit, safeEnv) : [];
        onTopicPapers = rawPapers.filter((p) => sourceOnTopic(p.title, kw));
      }
      const ms = Date.now() - t0;
      const rawAbstracts = rawPapers.map((p) => String(p.abstract || "").trim()).filter(Boolean);
      const abstracts = onTopicPapers.map((p) => String(p.abstract || "").trim()).filter(Boolean);

      let pageMatchCount = 0;
      if (row.page) {
        for (const abs of abstracts) {
          if (abstractNamesPageCondition(abs, row.page)) pageMatchCount++;
        }
      }

      let mustHit = 0;
      let rawMustHit = 0;
      for (const m of mustItems) {
        if (abstractHasMust(abstracts, m)) mustHit++;
        if (abstractHasMust(rawAbstracts, m)) rawMustHit++;
      }

      results.push({
        qid: row.qid,
        page: row.page || "",
        type: row.type,
        hinglish,
        topic,
        searchMode,
        searchSteps: steps,
        failed: false,
        ms,
        paperCount: onTopicPapers.length,
        abstractCount: abstracts.length,
        pageMatchCount,
        rawPaperCount: rawPapers.length,
        rawAbstractCount: rawAbstracts.length,
        mustTotal: mustItems.length,
        mustHit,
        rawMustHit,
        pmids: onTopicPapers.map((p) => p.pmid),
        topTitles: onTopicPapers.slice(0, 3).map((p) => p.title),
      });
    } catch (err) {
      results.push({
        qid: row.qid,
        page: row.page || "",
        type: row.type,
        hinglish,
        topic,
        searchMode,
        searchSteps: steps,
        failed: true,
        error: String((err && err.message) || err).slice(0, 200),
        ms: Date.now() - t0,
        paperCount: 0,
        abstractCount: 0,
        pageMatchCount: 0,
        rawPaperCount: 0,
        rawAbstractCount: 0,
        mustTotal: mustItems.length,
        mustHit: 0,
        rawMustHit: 0,
        pmids: [],
        topTitles: [],
      });
    }
    if (opts.onProgress) opts.onProgress(i + 1, rows.length, results[results.length - 1]);
  }

  return { rows: results, summary: summarizeRetrieval(results) };
}

export function scoreWithRewardPy(pairs, scorerPath = DEFAULT_SCORER) {
  if (!pairs.length) return [];
  const resolved = expandHome(scorerPath);
  const out = execFileSync("python3", ["-I", "-c", PY_BATCH_SCORER, resolved], {
    input: JSON.stringify(pairs),
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
  const parsed = JSON.parse(out);
  if (!Array.isArray(parsed) || parsed.length !== pairs.length) {
    throw new Error("reward.py returned unexpected score count");
  }
  return parsed;
}

export async function runAnswerBench(rows, opts = {}) {
  checkSpendGuard(opts);
  const env = opts.env || buildAnswerEnv(process.env);
  const evproof = !!opts.evproof;
  const maxUsd = opts.maxUsd;
  const model = opts.model || resolveAnswerModel(env);
  const scorerPath = opts.scorer || DEFAULT_SCORER;
  const log = opts.log || ((msg) => console.log(msg));

  let onRequestFn = opts.onRequest;
  let sysChars = opts.sysChars;
  if (!onRequestFn || sysChars == null) {
    const aiMod = await import("../functions/api/ai/[[path]].js");
    if (!onRequestFn) onRequestFn = aiMod.onRequest;
    if (sysChars == null) sysChars = String(aiMod.EVIDENCE_REVIEW_SYS || "").length;
  }

  const estPlanned = estimatePlannedCostUsd(rows, { evproof, model, sysChars });
  log(
    `Paid mode: ${rows.length} question(s), model ${model}, estimated total cost $${estPlanned.toFixed(4)}, cap $${maxUsd.toFixed(4)}`
  );

  const results = [];
  let spentUsd = 0;
  let stoppedByCap = false;
  let notRunCount = 0;

  for (let i = 0; i < rows.length; i++) {
    if (spentUsd >= maxUsd) {
      stoppedByCap = true;
      notRunCount = rows.length - i;
      log(`Stopping at question ${i + 1}/${rows.length}: running estimate $${spentUsd.toFixed(4)} reached cap $${maxUsd.toFixed(4)}.`);
      break;
    }

    const row = rows[i];
    const hinglish = isHinglish(row.q);
    const body = { question: row.q, mode: "evidence-review" };
    if (evproof) body.evproof = 1;

    const t0 = Date.now();
    let estCostUsd = 0;
    try {
      const request = new Request("https://stewardmd.in/api/ai/research", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://stewardmd.in",
        },
        body: JSON.stringify(body),
      });
      const res = await onRequestFn({
        request,
        env,
        params: { path: ["research"] },
        waitUntil: () => {},
      });
      const ms = Date.now() - t0;
      let data = null;
      try {
        data = await res.json();
      } catch (_e) {
        data = null;
      }

      const srcChars = (Array.isArray(data && data.sources)
        ? data.sources.reduce((sum, s) => sum + JSON.stringify(s || "").length, 0)
        : 0) + (evproof ? EVPROOF_PROMPT_ABSTRACT_CHARS : 0);
      const outChars = data && typeof data.text === "string" ? data.text.length : 0;
      const inTok = estimateTokens(sysChars + String(row.q || "").length + srcChars);
      const outTok = estimateTokens(outChars);
      estCostUsd = estimateCostUsd(inTok, outTok, model);
      spentUsd += estCostUsd;

      if (!res.ok || !data || data.error || data.over || data.blocked || !String(data.text || "").trim()) {
        const reason = !res.ok
          ? `HTTP ${res.status}`
          : (data && (data.error || (data.over ? "over-cap" : data.blocked ? "blocked" : "empty-answer"))) || "bad-response";
        results.push({
          qid: row.qid,
          type: row.type,
          hinglish,
          failed: true,
          error: String(reason),
          ms,
          estCostUsd: round(estCostUsd, 6),
          sourceCount: Array.isArray(data && data.sources) ? data.sources.length : 0,
          score: null,
        });
      } else {
        results.push({
          qid: row.qid,
          type: row.type,
          hinglish,
          failed: false,
          ms,
          estCostUsd: round(estCostUsd, 6),
          text: data.text,
          sourceCount: Array.isArray(data.sources) ? data.sources.length : 0,
          sentences: Array.isArray(data.sentences) ? data.sentences : undefined,
          score: null,
          _row: row,
        });
      }
    } catch (err) {
      const inTok = estimateTokens(sysChars + String(row.q || "").length);
      estCostUsd = estimateCostUsd(inTok, 0, model);
      spentUsd += estCostUsd;
      results.push({
        qid: row.qid,
        type: row.type,
        hinglish,
        failed: true,
        error: String((err && err.message) || err).slice(0, 200),
        ms: Date.now() - t0,
        estCostUsd: round(estCostUsd, 6),
        sourceCount: 0,
        score: null,
      });
    }
  }

  const toScore = results.filter((r) => !r.failed && typeof r.text === "string");
  if (toScore.length) {
    const scoreFn = opts.scoreFn || ((pairs) => scoreWithRewardPy(pairs, scorerPath));
    const scores = scoreFn(toScore.map((r) => ({ answer: r.text, row: r._row })));
    for (let i = 0; i < toScore.length; i++) {
      toScore[i].score = round(scores[i], 4);
    }
  }
  for (const r of results) {
    delete r._row;
  }

  return {
    rows: results,
    summary: summarizeAnswers(results, { stoppedByCap, notRunCount, model, evproof }),
  };
}

function writeOut(outPath, payload) {
  const dir = path.dirname(outPath);
  if (dir && dir !== ".") fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
}

function usage() {
  return [
    "Usage: node scripts/maik-online-bench.mjs [options]",
    "  --mode retrieval|answer   Benchmark mode (default: retrieval)",
    "  --search new|old          Retrieval query strategy (default: new)",
    "  --split dev|held|all      Dataset split by seeded shuffle (default: all)",
    "  --n N                     Run first N questions after sampling",
    "  --seed S                  Repeatable shuffle seed",
    "  --limit N                 Papers per question in retrieval mode (default: 6)",
    "  --evproof                 Send evproof: 1 in answer mode",
    "  --yes-spend               Required to run paid answer mode",
    "  --max-usd X               Required cost cap in USD for paid answer mode",
    "  --out file.json           Write per-question rows and summary JSON",
    `  --data file.jsonl         Dataset path (default: ${DEFAULT_DATASET})`,
    `  --scorer file.py          Scorer path (default: ${DEFAULT_SCORER})`,
  ].join("\n");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(usage());
    return;
  }
  checkSpendGuard(opts);

  const allRows = loadDataset(opts.data);
  const splitRows = splitDataset(allRows, opts.split, DEFAULT_SPLIT_SEED);
  const rows = selectQuestions(splitRows, { n: opts.n, seed: opts.seed });

  if (opts.mode === "retrieval") {
    const res = await runRetrievalBench(rows, { limit: opts.limit, search: opts.search, budgetMs: opts.budgetMs });
    if (opts.out) {
      writeOut(opts.out, {
        mode: "retrieval",
        config: {
          search: opts.search,
          split: opts.split,
          splitSeed: DEFAULT_SPLIT_SEED,
          n: opts.n,
          seed: opts.seed,
          limit: opts.limit,
          totalLoaded: allRows.length,
          splitCount: splitRows.length,
        },
        summary: res.summary,
        rows: res.rows,
      });
    }
    console.log(formatRetrievalSummary(res.summary, { limit: opts.limit, search: opts.search, split: opts.split }));
  } else {
    const res = await runAnswerBench(rows, {
      evproof: opts.evproof,
      yesSpend: opts.yesSpend,
      maxUsd: opts.maxUsd,
      scorer: opts.scorer,
    });
    if (opts.out) {
      writeOut(opts.out, {
        mode: "answer",
        config: {
          n: opts.n,
          seed: opts.seed,
          evproof: opts.evproof,
          maxUsd: opts.maxUsd,
          model: res.summary.model,
          totalLoaded: allRows.length,
        },
        summary: res.summary,
        rows: res.rows,
      });
    }
    console.log(formatAnswerSummary(res.summary));
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error("Error:", (err && err.message) || err);
    process.exit(1);
  });
}
