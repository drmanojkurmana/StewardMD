/* Audit captured MaiK packages (test/maik-eval/packages/*.json) against what the
 * repo holds. Prints per question: matched record, sections sent, treatment /
 * protocol / stewardship / drug-ref lines sent, and holdings NOT sent
 * (enrichment management fields, DX_MGMT briefs, KB_RAG dosing, clinical
 * protocols, collectSources checker view). Read-only. No network.
 * USAGE: node test/maik-eval/audit-packages.mjs
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const dir = join(repo, "test/maik-eval/packages");
const files = readdirSync(dir).filter((f) => /^\d+-/.test(f)).sort();

globalThis.window = globalThis;
(0, eval)(readFileSync(join(repo, "kb/dist/kb.enrichment.js"), "utf8"));
(0, eval)(readFileSync(join(repo, "kb/dist/kb.enrichment.2.js"), "utf8"));
(0, eval)(readFileSync(join(repo, "kb/dist/kb.rag.js"), "utf8"));
(0, eval)(readFileSync(join(repo, "dxmgmt.js"), "utf8"));
const EN = window.KB_ENRICHMENT.byId || {};
const RAG = window.KB_RAG.treatments || {};
const DM = window.DX_MGMT || {};
const protos = JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/index.json"), "utf8"));
const protoList = Array.isArray(protos) ? protos : protos.protocols || [];
const { collectSources } = await import(new URL("../../functions/_maik_proof.js", import.meta.url));

const doseRe = /\d+(?:\.\d+)?\s*(?:mg|mcg|µg|ug|g|ml|l|units?|iu|mmol|meq|%|bpm|mmhg)\b/i;
function doseHits(texts) { return texts.filter((t) => doseRe.test(String(t || ""))).length; }

for (const f of files) {
  const body = JSON.parse(readFileSync(join(dir, f), "utf8"));
  const pkg = body.package || {};
  const g = (pkg.grounding || [])[0] || null;
  const id = g ? g.diseaseId : null;
  console.log(`\n## ${f} | Q: ${pkg.question}`);
  console.log(`   matched: ${id ? id + " (" + g.name + ")" : "NONE"} | topicMatch: ${JSON.stringify(pkg.topicMatch)}`);
  const know = g ? g.knowledge || [] : [];
  const mgmt = know.filter((k) => /^management/.test(k.section));
  console.log(`   sent knowledge: ${know.length} chunks, management*: ${mgmt.length} (dose-bearing ${doseHits(mgmt.map((k) => k.text))})`);
  mgmt.slice(0, 3).forEach((k) => console.log(`     [${k.section}] ${String(k.text).slice(0, 180)}`));
  console.log(`   treatment sent: ${!!pkg.treatment}` + (pkg.treatment && pkg.treatment.default
    ? ` default.dosing=${(pkg.treatment.default.dosing || []).length} steps=${(pkg.treatment.default.steps || []).length} line="${String(pkg.treatment.default.line || "").slice(0, 90)}"` : ""));
  console.log(`   protocol sent: ${pkg.protocol ? pkg.protocol.title : "NO"}`);
  const stw = (pkg.refs && pkg.refs.stewardship) || [];
  console.log(`   refs.drug sent (${((pkg.refs && pkg.refs.drug) || []).length}): ${((pkg.refs && pkg.refs.drug) || []).slice(0, 8).join(", ")} | stewardship sent: ${stw.length}`);
  // Checker view via collectSources (what /cite extracts from grounding+treatment+protocol).
  const cs = collectSources(pkg);
  const csPassages = cs.flatMap((s) => s.passages.map((p) => p.text));
  console.log(`   checker collectSources: ${cs.length} sources, ${csPassages.length} passages (dose-bearing ${doseHits(csPassages)}) titles: ${cs.map((s) => s.title + "(" + s.passages.length + ")").join(", ")}`);
  // Holdings NOT sent.
  if (id) {
    const en = EN[id] || {};
    const enKeys = Object.keys(en).filter((k) => /manag|treat|therap|protocol/i.test(k));
    const enMgmt = en.management || (en.harrison && en.harrison.management) || null;
    console.log(`   repo enrichment[${id}]: keys=${Object.keys(en).join(",")}`);
    if (enMgmt) console.log(`     enrichment.management (${Array.isArray(enMgmt) ? enMgmt.length + " items" : typeof enMgmt}): ${String(Array.isArray(enMgmt) ? enMgmt.join(" ") : JSON.stringify(enMgmt)).slice(0, 220)}`);
    const dm = DM[id];
    console.log(`   repo DX_MGMT[${id}]: ${dm ? "tx=" + ((dm.tx || []).length) + " items; " + String((dm.tx || []).join(" ")).slice(0, 180) : "absent"}`);
    const rag = RAG[id];
    if (rag) {
      const recs = rag.recommendations || [];
      const dosingCount = recs.reduce((a, r) => a + ((r.dosing || []).length), 0);
      console.log(`   repo KB_RAG[${id}]: ${recs.length} recommendations, ${dosingCount} dosing lines, stewardship=${!!rag.stewardship}`);
      recs.slice(0, 2).forEach((r) => console.log(`     RAG line="${String(r.line || "").slice(0, 80)}" dosing=${JSON.stringify((r.dosing || []).slice(0, 3)).slice(0, 220)}`));
    } else console.log(`   repo KB_RAG[${id}]: absent`);
    const nameWords = String(g.name || id).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length >= 4);
    const cand = protoList.filter((p) => {
      const hay = ((p.id || "") + " " + (p.title || "")).toLowerCase();
      return nameWords.some((w) => hay.includes(w)) || String(p.id || "").toLowerCase() === String(id).toLowerCase();
    });
    cand.slice(0, 4).forEach((p) => console.log(`   repo protocol candidate: ${p.id} | ${p.title} | hasSummary=${!!p.summary} dose=${doseRe.test(p.summary || "")} | sent=${!!(pkg.protocol && pkg.protocol.title === p.title)}`));
  }
}
