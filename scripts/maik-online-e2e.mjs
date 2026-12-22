/* MaiK online e2e: replay the REAL app packages saved in test/maik-eval/packages/
 * against the local server handler (functions/api/ai/[[path]].js), cite2 on.
 * Adapted from the lead's diagnostic script; guardrails added:
 *   - refuses to run without --yes-spend --max-usd <usd> (no calls made)
 *   - reads RUNWARE_API_KEY only from the environment (never a file)
 *   - runs 4 questions at a time; stops launching when estimated spend passes the cap
 *   - cost is an ESTIMATE (chars/4 tokens x functions/_ai_usage.js rates, INR/96 = USD)
 * Prints per question: statements, sourced, partial, conflict, warn, papers,
 * timings per stage (first word, full answer, sources, papers, doseMono,
 * firstCheck, secondCheck, check), cost. The cite check runs as two calls
 * (Job N): stage "first" paints the first numbers, stage "second" adds papers
 * and still-unsourced lines; firstNumbersMs is the time to the first numbers.
 * Full results to test/maik-eval/e2e-results.json.
 *
 * USAGE: RUNWARE_API_KEY=... node scripts/maik-online-e2e.mjs --yes-spend --max-usd 2
 *        [--only dka,asthma] [--out path] [--repeat 5] [--set unseen]
 * --set unseen replays test/maik-eval/packages-unseen/ (Job P) instead of the
 * default set, writing e2e-results-unseen.json unless --out is given. Totals
 * report "general" lines apart from the sourced total, plus the overall %.
 * --repeat N re-checks the SAME answer N times and prints the sourced-count
 * spread (Job M point 4: one answer must not score 2, 5 and 7 of 13).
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
const REPEAT = Math.max(1, Math.min(10, Math.floor(Number(flagVal("--repeat"))) || 1));
const only = (flagVal("--only") || "").split(",").map((s) => s.trim()).filter(Boolean);
const SET = flagVal("--set") === "unseen" ? "unseen" : "default";
const outPath = flagVal("--out") || join(root, SET === "unseen" ? "test/maik-eval/e2e-results-unseen.json" : "test/maik-eval/e2e-results.json");

const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url).href);
const { estCostInr } = await import(new URL("../functions/_ai_usage.js", import.meta.url).href);
const env = { AI_PROVIDER: "runware", RUNWARE_API_KEY: apiKey, APPCHECK_EMERGENCY_OFF: "1" };
const JUDGE_MODEL = "openai:gpt@6-luna";
const EXPLAIN_MODEL = process.env.MAIK_E2E_MODEL || JUDGE_MODEL;
const estTok = (s) => Math.ceil(String(s || "").length / 4);
const toUsd = (inr) => inr / 96;

const pkgDir = join(root, SET === "unseen" ? "test/maik-eval/packages-unseen" : "test/maik-eval/packages");
let files = readdirSync(pkgDir).filter((f) => /^\d+-/.test(f)).sort();
if (only.length) files = files.filter((f) => only.some((o) => f.includes(o)));
if (!files.length) { console.log("No saved packages found in " + (SET === "unseen" ? "test/maik-eval/packages-unseen/" : "test/maik-eval/packages/") + ". Capture first: node test/capture-maik-cite2-packages.mjs" + (SET === "unseen" ? " --set unseen" : "")); process.exit(1); }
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

// Streamed explain with per-stage timings: firstWordMs = time to the first delta
// chunk, fullAnswerMs = time to the last chunk. Falls back to the JSON post timing
// when the response carries no readable stream body.
async function postStreamExplain(body) {
  const t0 = Date.now();
  const r = await onRequest({
    request: new Request("https://stewardmd.in/api/ai/explain?stream=1", { method: "POST", headers: { "Content-Type": "application/json", "Accept": "text/event-stream" }, body: JSON.stringify(body) }),
    env, params: { path: ["explain"] }, waitUntil: () => {}
  });
  if (!r.body || typeof r.body.getReader !== "function") {
    let j;
    try { j = await r.json(); } catch { j = { bad: r.status }; }
    const ms = Date.now() - t0;
    return { text: j && j.text ? String(j.text) : "", firstWordMs: ms, fullAnswerMs: ms, st: r.status, pickedProtocols: j && Array.isArray(j.pickedProtocols) ? j.pickedProtocols : undefined };
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "", text = "", firstWordMs = null, doneTimings = null, lastDeltaAt = null, donePickedProtocols = undefined;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      let ev;
      try { ev = JSON.parse(line.slice(5).trim()); } catch { continue; }
      if (ev && typeof ev.delta === "string" && ev.delta) {
        if (firstWordMs == null) firstWordMs = Date.now() - t0;
        lastDeltaAt = Date.now();
        text += ev.delta;
      }
      if (ev && ev.done && ev.timings && typeof ev.timings === "object") doneTimings = ev.timings;
      if (ev && ev.done && Array.isArray(ev.pickedProtocols)) donePickedProtocols = ev.pickedProtocols;
    }
  }
  const fullAnswerMs = Date.now() - t0;
  return { text, firstWordMs: firstWordMs == null ? fullAnswerMs : firstWordMs, fullAnswerMs, st: r.status, doneTimings, lastDeltaAt: lastDeltaAt ? lastDeltaAt - t0 : null, pickedProtocols: donePickedProtocols };
}

async function runOne(file) {
  const saved = JSON.parse(readFileSync(join(pkgDir, file), "utf8"));
  const pkg = saved.package || saved;
  const q = String(pkg.question || file);
  // Replay like the lead run: full single-call answer (no lazy tier), cite2 on.
  const explainBody = { package: pkg, depth: "concise", cite2: 1 };
  const a = await postStreamExplain(explainBody);
  if (!a.text) return { file, q, err: "explain " + a.st + " (no text streamed)" };
  const g0 = Array.isArray(pkg.grounding) ? pkg.grounding[0] : null;
  // --repeat: check the SAME answer REPEAT times; the sourced-count spread is
  // the determinism signal (Job M point 4). Default 1 keeps the old behaviour.
  const citeBody = { answer: a.text, question: q, topic: g0 ? String(g0.name || g0.diseaseId || q) : q, package: pkg, cite2: 1, pickedProtocols: a.pickedProtocols };
  let c = null;
  let firstNumbersMs = null;
  const repeatSourced = [];
  let judgeCostInr = 0;
  for (let r = 0; r < REPEAT; r++) {
    // Job N two-call check: first numbers paint from stage "first", the final
    // payload comes from stage "second" (skipped when the first was complete).
    const tCite = Date.now();
    const first = await post("cite", Object.assign({}, citeBody, { stage: "first" }));
    if (!firstNumbersMs) firstNumbersMs = Date.now() - tCite;
    const cr = (first.j && first.j.partial === true && first.j.citeState)
      ? await post("cite", Object.assign({}, citeBody, { stage: "second", citeState: first.j.citeState }))
      : first;
    if (!c) c = cr;
    const rs = ((cr.j && cr.j.sentences) || []).filter((s) => s.supported).length;
    repeatSourced.push(rs);
    const rSents = (cr.j && cr.j.sentences) || [];
    judgeCostInr += estCostInr(env, JUDGE_MODEL, estTok(a.text) + estTok(JSON.stringify(pkg)), estTok(rSents.map((s) => s.text).join(" ")) + 200 * Math.max(1, Math.ceil(rSents.length / 8)));
  }
  const sents = (c.j && c.j.sentences) || [];
  const proofSources = (c.j && c.j.proofSources) || [];
  const costInr =
    estCostInr(env, EXPLAIN_MODEL, estTok(JSON.stringify(explainBody)), estTok(a.text)) + judgeCostInr;
  const timings = (c.j && c.j.timings) || {};
  return {
    file, q,
    diseaseId: g0 ? g0.diseaseId : null,
    statements: sents.length,
    sourced: sents.filter((s) => s.supported).length,
    repeats: repeatSourced,
    repeatSpread: repeatSourced.length ? Math.max(...repeatSourced) - Math.min(...repeatSourced) : 0,
    partial: sents.filter((s) => s.status === "partial").length,
    general: sents.filter((s) => s.status === "general").length,
    conflict: sents.filter((s) => s.status === "conflict").length,
    warn: sents.filter((s) => s.warn).length,
    papers: proofSources.filter((s) => s.pmid).length,
    refs: proofSources.length,
    firstWordMs: a.firstWordMs, fullAnswerMs: a.fullAnswerMs,
    numbersAfterLastWordMs: a.doneTimings && typeof a.doneTimings.lastWordToNumbersMs === "number" ? a.doneTimings.lastWordToNumbersMs : null,
    firstNumbersMs,
    sourcesMs: typeof timings.sourcesMs === "number" ? timings.sourcesMs : null,
    doseMonoMs: typeof timings.doseMonoMs === "number" ? timings.doseMonoMs : null,
    firstCheckMs: typeof timings.firstCheckMs === "number" ? timings.firstCheckMs : null,
    secondCheckMs: typeof timings.secondCheckMs === "number" ? timings.secondCheckMs : null,
    papersMs: typeof timings.papersMs === "number" ? timings.papersMs : null,
    judgeMs: typeof timings.judgeMs === "number" ? timings.judgeMs : null,
    writeMs: a.fullAnswerMs, checkMs: typeof timings.totalMs === "number" ? timings.totalMs : c.ms,
    conflicts: (c.j && c.j.conflicts) || [],
    costUsd: Math.round(toUsd(costInr) * 10000) / 10000,
    citeOk: !!(c.j && c.j.ok),
    text: a.text,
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
    else console.log(`\n## ${r.q} | ${r.diseaseId || "no-match"} | ${r.statements} statements: sourced ${r.sourced} (partial ${r.partial}) general ${r.general || 0} conflict ${r.conflict} warn ${r.warn}${REPEAT > 1 ? ` | repeat sourced [${(r.repeats || []).join(", ")}] spread ${r.repeatSpread}` : ""} | papers ${r.papers} refs ${r.refs} | firstWord ${r.firstWordMs}ms fullAnswer ${r.fullAnswerMs}ms firstNumbers ${r.firstNumbersMs == null ? "?" : r.firstNumbersMs + "ms"} (bar 3000) sources ${r.sourcesMs == null ? "?" : r.sourcesMs + "ms"} papers ${r.papersMs == null ? "?" : r.papersMs + "ms"} doseMono ${r.doseMonoMs == null ? "?" : r.doseMonoMs + "ms"} firstCheck ${r.firstCheckMs == null ? "?" : r.firstCheckMs + "ms"} secondCheck ${r.secondCheckMs == null ? "?" : r.secondCheckMs + "ms"} check ${r.checkMs}ms (judge ${r.judgeMs == null ? "?" : r.judgeMs + "ms"})${r.numbersAfterLastWordMs != null ? ` numbersAfterLastWord ${r.numbersAfterLastWordMs}ms (bar 3000)` : ""}${r.conflicts && r.conflicts.length ? " | CONTRADICTION: " + r.conflicts.map((x) => x.message).join(" ") : ""} | est $${r.costUsd} (running $${spentUsd.toFixed(4)} / cap $${maxUsd})`);
  }
}
await Promise.all([0, 1, 2, 3].map(worker));
const done = results.filter(Boolean);
const skipped = files.filter((f, i) => !results[i]);
const _tot = done.filter((r) => !r.err).reduce((acc, r) => ({ statements: acc.statements + r.statements, sourced: acc.sourced + r.sourced, general: acc.general + (r.general || 0), warn: acc.warn + r.warn, conflict: acc.conflict + r.conflict }), { statements: 0, sourced: 0, general: 0, warn: 0, conflict: 0 });
// "General" lines (the deliberate Not-in-our-sources section) report apart
// from the sourced total; the overall percent covers every statement, and
// the excluding-general percent shows the sourced rate on checked lines.
if (_tot.statements) console.log(`Totals: ${_tot.sourced}/${_tot.statements} statements sourced (${Math.round((_tot.sourced / _tot.statements) * 100)}% overall${_tot.general ? `; ${_tot.statements - _tot.general ? Math.round((_tot.sourced / (_tot.statements - _tot.general)) * 100) : 0}% excluding general lines` : ""}), general ${_tot.general} apart, warn ${_tot.warn}, conflict ${_tot.conflict}. Bar: 95% sourced, no wrong citation, no contradiction.`);
console.log(`\nDone: ${done.length} run, ${skipped.length} not launched (cap). Estimated spend $${spentUsd.toFixed(4)} USD.`);
if (skipped.length) console.log("Not launched:", skipped.join(", "));
writeFileSync(outPath, JSON.stringify(done, null, 1));
console.log("Wrote", outPath);
