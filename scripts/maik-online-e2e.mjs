/* MaiK online e2e: replay the REAL app packages saved in test/maik-eval/packages/
 * against the local server handler (functions/api/ai/[[path]].js), cite2 on.
 * Adapted from the lead's diagnostic script; guardrails added:
 *   - refuses to run without --yes-spend --max-usd <usd> (no calls made)
 *   - reads RUNWARE_API_KEY only from the environment (never a file)
 *   - runs 4 questions at a time; stops launching when estimated spend passes the cap
 *   - cost is an ESTIMATE (chars/4 tokens x functions/_ai_usage.js rates, INR/96 = USD)
 * Prints per question: statements, sourced, partial, conflict, warn, papers,
 * write ms, check ms, cost. Full results to test/maik-eval/e2e-results.json.
 *
 * USAGE: RUNWARE_API_KEY=... node scripts/maik-online-e2e.mjs --yes-spend --max-usd 2
 *        [--only dka,asthma] [--out path]
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const args = process.argv.slice(2);
const flagVal = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const maxUsd = Number(flagVal("--max-usd"));
if (!args.includes("--yes-spend") || !(maxUsd > 0)) {
  console.log("Refusing to spend: pass --yes-spend --max-usd <usd> (e.g. --max-usd 2). No AI calls made.");
  process.exit(2);
}
const apiKey = process.env.RUNWARE_API_KEY || "";
if (!apiKey) {
  console.log("Refusing: RUNWARE_API_KEY is not set in the environment. No AI calls made.");
  process.exit(2);
}
const only = (flagVal("--only") || "").split(",").map((s) => s.trim()).filter(Boolean);
const outPath = flagVal("--out") || join(root, "test/maik-eval/e2e-results.json");

const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url).href);
const { estCostInr } = await import(new URL("../functions/_ai_usage.js", import.meta.url).href);
const env = { AI_PROVIDER: "runware", RUNWARE_API_KEY: apiKey, APPCHECK_EMERGENCY_OFF: "1" };
const JUDGE_MODEL = "openai:gpt@6-luna";
const EXPLAIN_MODEL = process.env.MAIK_E2E_MODEL || JUDGE_MODEL;
const estTok = (s) => Math.ceil(String(s || "").length / 4);
const toUsd = (inr) => inr / 96;

const pkgDir = join(root, "test/maik-eval/packages");
let files = readdirSync(pkgDir).filter((f) => /^\d+-/.test(f)).sort();
if (only.length) files = files.filter((f) => only.some((o) => f.includes(o)));
if (!files.length) { console.log("No saved packages found in test/maik-eval/packages/. Capture first: node test/capture-maik-cite2-packages.mjs"); process.exit(1); }
console.log(`Replaying ${files.length} packages, cap $${maxUsd}, concurrency 4 (key from environment).`);

async function post(path, body) {
  const t = Date.now();
  const r = await onRequest({
    request: new Request("https://stewardmd.in/api/ai/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    env, params: { path: [path] }, waitUntil: () => {}
  });
  let j;
  try { j = await r.json(); } catch { j = { bad: r.status }; }
  return { j, ms: Date.now() - t, st: r.status };
}

async function runOne(file) {
  const saved = JSON.parse(readFileSync(join(pkgDir, file), "utf8"));
  const pkg = saved.package || saved;
  const q = String(pkg.question || file);
  // Replay like the lead run: full single-call answer (no lazy tier), cite2 on.
  const explainBody = { package: pkg, depth: "concise", cite2: 1 };
  const a = await post("explain", explainBody);
  if (!a.j.text) return { file, q, err: "explain " + a.st + " " + JSON.stringify(a.j).slice(0, 160) };
  const g0 = Array.isArray(pkg.grounding) ? pkg.grounding[0] : null;
  const c = await post("cite", { answer: a.j.text, question: q, topic: g0 ? String(g0.name || g0.diseaseId || q) : q, package: pkg });
  const sents = (c.j && c.j.sentences) || [];
  const proofSources = (c.j && c.j.proofSources) || [];
  const costInr =
    estCostInr(env, EXPLAIN_MODEL, estTok(JSON.stringify(explainBody)), estTok(a.j.text)) +
    estCostInr(env, JUDGE_MODEL, estTok(a.j.text) + estTok(JSON.stringify(pkg)), estTok(sents.map((s) => s.text).join(" ")) + 200 * Math.max(1, Math.ceil(sents.length / 8)));
  return {
    file, q,
    diseaseId: g0 ? g0.diseaseId : null,
    statements: sents.length,
    sourced: sents.filter((s) => s.supported).length,
    partial: sents.filter((s) => s.status === "partial").length,
    conflict: sents.filter((s) => s.status === "conflict").length,
    warn: sents.filter((s) => s.warn).length,
    papers: proofSources.filter((s) => s.pmid).length,
    refs: proofSources.length,
    writeMs: a.ms, checkMs: c.ms,
    costUsd: Math.round(toUsd(costInr) * 10000) / 10000,
    citeOk: !!(c.j && c.j.ok),
    text: a.j.text,
    sentences: sents,
    proofSources
  };
}

let spentUsd = 0, cursor = 0;
const results = new Array(files.length).fill(null);
async function worker(id) {
  while (true) {
    if (spentUsd >= maxUsd) return;
    const i = cursor++;
    if (i >= files.length) return;
    const r = await runOne(files[i]);
    results[i] = r;
    if (r.costUsd) spentUsd += r.costUsd;
    if (r.err) console.log(`\n## ${r.q} | ERR ${r.err}`);
    else console.log(`\n## ${r.q} | ${r.diseaseId || "no-match"} | ${r.statements} statements: sourced ${r.sourced} (partial ${r.partial}) conflict ${r.conflict} warn ${r.warn} | papers ${r.papers} refs ${r.refs} | write ${r.writeMs}ms check ${r.checkMs}ms | est $${r.costUsd} (running $${spentUsd.toFixed(4)} / cap $${maxUsd})`);
  }
}
await Promise.all([0, 1, 2, 3].map(worker));
const done = results.filter(Boolean);
const skipped = files.filter((f, i) => !results[i]);
console.log(`\nDone: ${done.length} run, ${skipped.length} not launched (cap). Estimated spend $${spentUsd.toFixed(4)} USD.`);
if (skipped.length) console.log("Not launched:", skipped.join(", "));
writeFileSync(outPath, JSON.stringify(done, null, 1));
console.log("Wrote", outPath);
