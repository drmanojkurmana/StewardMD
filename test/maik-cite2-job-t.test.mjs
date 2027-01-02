/* test/maik-cite2-job-t.test.mjs — Job T (cite2 only): a listed mistake must
 * never become advice. Pitfall/mistake section items are labelled
 * "MISTAKE TO AVOID: <item verbatim>", caution headings "<title>: <item>", on
 * every cite2 path (protocol parts, carried lines, grounding notes, KB
 * tables, dose corpus, closest passages, patient-fit lines); the judge prompt
 * and a code gate in readJudge refuse to let a MISTAKE passage support a
 * recommending sentence. No paid calls: judge replies are mocked JSON. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const pick = await import(new URL("../functions/_maik_protocol_pick.js", import.meta.url));
const judge = await import(new URL("../functions/_maik_judge.js", import.meta.url));
const fit = await import(new URL("../functions/_maik_patient_fit.js", import.meta.url));
const handler = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const kbTables = await import(new URL("../functions/_maik_kb_tables.js", import.meta.url));

const protoJson = (id) => JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/" + id + ".json"), "utf8"));
const HIET_ITEM = "Stopping dextrose infusion immediately when stopping HIET (high-dose insulin persists for hours and causes severe delayed hypoglycaemia, keep checking glucose q1h for 12 to 24 h after stopping HIET!).";
const HIET_QUOTE = "Stopping dextrose infusion immediately when stopping HIET";

/* ---------- point 1: the classifier, doubtful titles classed ---------- */
test("T1: sectionKind classes pure mistakes, mixed titles, cautions and plain sections", () => {
  const cases = [
    ["Pitfalls", "mistake"],
    ["Mistakes to avoid", "mistake"],
    ["harrison.pitfall", "mistake"],
    ["Complications and pitfalls", "caution"], // mixed: title-prefix form
    ["Pitfalls and complications", "caution"],
    ["Pitfalls and interactions", "caution"],
    ["Not recommended and pitfalls", "caution"],
    ["Do not offer", "caution"],
    ["Cautions and contraindications", "caution"],
    ["Indications and contraindications", "caution"],
    ["Combined hormonal contraception: category 4 (do not use)", "caution"],
    ["Drugs to avoid or use with caution (MGFA 2020)", "caution"],
    ["Vaccine schedules: never vaccinated", "caution"],
    ["Drug cautions", "caution"],
    ["IUD and progestogen-only cautions", "caution"],
    ["Special groups and cautions", "caution"],
    ["Complications", null], // disease complications + their treatment, not errors
    ["Complications and cardiogenic shock", null], // emergency actions to take
    ["Complications and special situations", null],
    ["Complication screening", null],
    ["Look for complications", null],
    ["Necrosis and complications", null],
    ["Supportive care and complications", null],
    ["Non-motor symptoms and complications", null],
    ["Prevent treatment harm and follow up", null], // prophylaxis instructions
    ["Investigations (do not delay treatment)", null], // timing note; items are tests to do
    ["Warning signs without shock (admit)", null], // fluid instructions to give
    ["Antibiotics: only for specific indications", null], // mixed: affirmative indications/doses follow
    ["Treatment", null],
    ["Recognise", null],
    ["First steps", null]
  ];
  for (const [title, want] of cases) assert.equal(pick.sectionKind(title), want, title);
});

/* ---------- point 2: protocolFullParts labels, item verbatim ---------- */
test("T2: the real HIET mistake line is labelled in fullParts, text unaltered", () => {
  const full = pick.protocolFullParts(protoJson("beta-blocker-and-calcium-blocker-overdose"));
  assert.ok(full.includes("MISTAKE TO AVOID: " + HIET_ITEM), "HIET line labelled verbatim");
  assert.ok(!full.includes(HIET_ITEM), "no bare copy of the mistake item");
});

test("T2: caution and mixed sections take the title prefix, other items unchanged", () => {
  const proto = { sections: [
    { title: "Do not offer", items: ["Paracetamol alone for low back pain."] },
    { title: "Complications and pitfalls", items: ["Minor: dislodgement and blockage."] },
    { title: "Treatment", items: ["Give fluids and reassess."] }
  ] };
  const full = pick.protocolFullParts(proto);
  assert.ok(full.includes("Do not offer: Paracetamol alone for low back pain."), JSON.stringify(full));
  assert.ok(full.includes("Complications and pitfalls: Minor: dislodgement and blockage."), JSON.stringify(full));
  assert.ok(full.includes("Give fluids and reassess."), JSON.stringify(full));
  assert.ok(!full.some((p) => p.startsWith("MISTAKE TO AVOID")), "no pure mistake section here");
});

test("T2/T7: every protocol file — no mistake/caution item appears without its label", () => {
  const dir = join(repo, "kb/clinical-protocols");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "index.json").sort();
  assert.ok(files.length >= 450, "expected the 456 protocol files, got " + files.length);
  let checked = 0;
  for (const f of files) {
    const proto = JSON.parse(readFileSync(join(dir, f), "utf8"));
    const parts = pick.protocolFullParts(proto);
    for (const s of proto.sections || []) {
      const kind = pick.sectionKind(s.title || "");
      if (!kind) continue;
      for (const it of s.items || []) {
        const raw = String(it || "").replace(/\s+/g, " ").trim();
        if (raw.length < 8) continue;
        checked++;
        if (kind === "mistake") {
          assert.ok(parts.includes("MISTAKE TO AVOID: " + raw), f + " [" + s.title + "] unlabelled: " + raw.slice(0, 80));
        } else {
          assert.ok(parts.includes(String(s.title).trim() + ": " + raw), f + " [" + s.title + "] unlabelled: " + raw.slice(0, 80));
        }
        assert.ok(!parts.includes(raw) || parts.includes("MISTAKE TO AVOID: " + raw) || kind === "caution", f + " bare item leaked");
      }
    }
  }
  assert.ok(checked > 1000, "mistake/caution items checked across all files: " + checked);
});

/* ---------- point 3: carried lines matched back by protocol id ---------- */
test("T3: carried pkg.protocol.lines are relabelled from the record by id", async () => {
  const pkg = { protocol: { id: "beta-blocker-and-calcium-blocker-overdose", lines: [HIET_ITEM, "Some other carried line without a match."] } };
  await pick.labelCarriedProtocolLines({}, pkg);
  assert.equal(pkg.protocol.lines[0], "MISTAKE TO AVOID: " + HIET_ITEM);
  assert.equal(pkg.protocol.lines[1], "Some other carried line without a match.");
  const pkg2 = { protocol: { id: "beta-blocker-and-calcium-blocker-overdose", linesText: HIET_ITEM + "\nKeep glucose checks hourly after HIET." } };
  await pick.labelCarriedProtocolLines({}, pkg2);
  assert.ok(pkg2.protocol.linesText.startsWith("MISTAKE TO AVOID: " + HIET_ITEM), pkg2.protocol.linesText.slice(0, 120));
  // Idempotent: a second pass does not double-label.
  const once = pkg.protocol.lines.slice();
  await pick.labelCarriedProtocolLines({}, pkg);
  assert.deepEqual(pkg.protocol.lines, once);
});

/* ---------- point 3: grounding notes, algorithms, KB tables, dose corpus ---------- */
test("T3: pitfall grounding chunks and Pitfall-avoidance algorithm steps are labelled", () => {
  assert.equal(pick.labelMistakeText("Giving X too early.", "harrison.pitfall"), "MISTAKE TO AVOID: Giving X too early.");
  assert.equal(pick.labelMistakeText("Pitfall avoidance: Relying on a normal ECG to exclude ACS.", ""), "MISTAKE TO AVOID: Pitfall avoidance: Relying on a normal ECG to exclude ACS.");
  assert.equal(pick.labelMistakeText("Give aspirin 300 mg.", "management"), "Give aspirin 300 mg.");
});

test("T3: a KB table/flowchart titled Pitfalls yields MISTAKE lines; other titles unchanged", () => {
  const rec = {
    citations: [{ id: "c1", label: "Ref 1", kind: "guideline", url: "" }],
    valueTables: [{ title: "Pitfalls", columns: ["Value"], rows: [{ parameter: "Early discharge", cells: [{ text: "discharge after one normal ECG" }], cite: "c1" }] }],
    flowcharts: [{ title: "Mistakes to avoid", nodes: [{ id: "n1", type: "outcome", text: "Send home after normal troponin alone", cite: "c1" }], edges: [] }]
  };
  const lines = kbTables.tableRowLines(rec).concat(kbTables.flowchartLines(rec)).map((l) => l.text);
  assert.ok(lines.some((l) => l.startsWith("MISTAKE TO AVOID: Pitfalls:")), JSON.stringify(lines));
  assert.ok(lines.some((l) => l.startsWith("MISTAKE TO AVOID: Mistakes to avoid:")), JSON.stringify(lines));
  const rec2 = {
    citations: rec.citations,
    valueTables: [{ title: "Red thresholds", columns: ["Value"], rows: [{ parameter: "Hb", cells: [{ text: "below 70 g/L" }], cite: "c1" }] }],
    flowcharts: []
  };
  assert.ok(kbTables.tableRowLines(rec2).every((l) => !l.text.startsWith("MISTAKE")), "plain table untouched");
});

test("T3: dose-corpus build and built file carry the label; runtime corpus too", async () => {
  const onDisk = readFileSync(join(repo, "kb/dist/dose-corpus.json"), "utf8");
  assert.ok(onDisk.includes("MISTAKE TO AVOID: " + HIET_ITEM), "built dose corpus carries the labelled HIET line");
  const dose = await import(new URL("../functions/_maik_dose_sources.js", import.meta.url));
  const corpus = await dose.loadOwnedDoseCorpus({ protocol: { id: "beta-blocker-and-calcium-blocker-overdose", title: "BB overdose", lines: [HIET_ITEM] }, grounding: [] }, {});
  assert.ok(corpus.some((e) => e.line === "MISTAKE TO AVOID: " + HIET_ITEM), "carried line relabelled into the corpus");
  assert.ok(!corpus.some((e) => e.line === HIET_ITEM), "no bare HIET line in the corpus");
});

test("T3: closest-passage picks keep the MISTAKE prefix", () => {
  const full = pick.protocolFullParts(protoJson("beta-blocker-and-calcium-blocker-overdose"));
  const picks = judge.pickClosestPassages([{ title: "BB", text: "", fullParts: full }], "Stop dextrose infusion immediately when stopping HIET", 3);
  assert.ok(picks.some((p) => p.passage.startsWith("MISTAKE TO AVOID: ")), JSON.stringify(picks.map((p) => p.passage.slice(0, 100))));
});

/* ---------- point 4: judge prompt + code gate ---------- */
test("T4: judge prompt states the MISTAKE rule", () => {
  assert.ok(judge.JUDGE_SYSTEM.includes('A passage starting "MISTAKE TO AVOID" says what must NOT be done. It supports only a statement that warns against that action, and it is "contradicted" for a statement that recommends it.'));
});

test("T4: recommending the mistake is NOT cited even when a mocked judge says supported", () => {
  const full = pick.protocolFullParts(protoJson("beta-blocker-and-calcium-blocker-overdose"));
  const sources = [{ title: "BB overdose", text: full.join(" "), fullParts: full }];
  const reply = JSON.stringify({ r: [{ i: 1, s: 1, q: HIET_QUOTE, v: "supported" }] });
  const bad = judge.readJudge(reply, sources, ["Stop dextrose immediately when stopping HIET"])[0];
  assert.notEqual(bad.status, "cited");
  assert.equal(bad.status, "uncited", "gate: a mistake line gives no support; only the judge can call a conflict");
  const good = judge.readJudge(reply, sources, ["Do not stop dextrose when stopping HIET"])[0];
  assert.equal(good.status, "cited", "a warning statement may rest on the mistake line");
  // Judge returning contradicted is also a conflict (kept through the gate).
  const contra = judge.readJudge(JSON.stringify({ r: [{ i: 1, s: 1, q: HIET_QUOTE, v: "contradicted" }] }), sources, ["Stop dextrose immediately when stopping HIET"])[0];
  assert.equal(contra.status, "conflict");
});

test("T4: with a second clean source the gate tries the next source", () => {
  const full = pick.protocolFullParts(protoJson("beta-blocker-and-calcium-blocker-overdose"));
  const sources = [
    { title: "BB overdose", text: full.join(" "), fullParts: full },
    { title: "Clean", text: "Continue the dextrose infusion after stopping HIET and check glucose hourly for 24 hours." }
  ];
  const reply = JSON.stringify({ r: [
    { i: 1, s: 1, q: HIET_QUOTE, v: "supported" },
    { i: 1, s: 2, q: "Continue the dextrose infusion after stopping HIET and check glucose hourly for 24 hours", v: "supported" }
  ] });
  const v = judge.readJudge(reply, sources, ["Continue the dextrose infusion after stopping HIET and check glucose hourly"])[0];
  assert.equal(v.status, "cited");
  assert.equal(v.source, 2, "clean source carries it once the mistake source is blocked");
});

test("T4: extracted passage keeps the prefix; quotes match with or without it", () => {
  const full = pick.protocolFullParts(protoJson("beta-blocker-and-calcium-blocker-overdose"));
  const text = full.join(" ");
  const passage = judge.extractQuotePassage(text, HIET_QUOTE);
  assert.ok(passage.startsWith("MISTAKE TO AVOID: "), passage.slice(0, 120));
  assert.ok(passage.includes(HIET_ITEM.slice(0, 60)), passage.slice(0, 160));
  assert.equal(judge.quoteInSource(HIET_QUOTE, text), true);
  assert.equal(judge.quoteInSource("MISTAKE TO AVOID: " + HIET_QUOTE, text), true);
  assert.equal(judge.quoteLiesInMistakeLine(HIET_QUOTE, { text, fullParts: full }), true);
  assert.equal(judge.quoteLiesInMistakeLine("Continue the dextrose infusion", { text: "Continue the dextrose infusion after HIET." }), false);
});

/* ---------- point 5: patient-fit ranking ---------- */
test("T5: LGIB in shock (HR 118, BP 98) includes the upper GI endoscopy line", () => {
  const q = "68-year-old man, fresh blood per rectum, HR 118, BP 98";
  const mods = fit.patientModifiers(q);
  assert.ok(mods.some((m) => m.kind === "shock"), JSON.stringify(mods));
  const rec = Object.assign({ n: 1 }, protoJson("lower-gi-bleeding"));
  const lines = fit.patientFitLines(mods, [rec], { question: q }).map((f) => f.line);
  assert.ok(lines.some((l) => /Unstable with a negative CTA: upper GI endoscopy immediately/.test(l)), lines.join(" | ").slice(0, 400));
});

test("T5: candidaemia in pregnancy still includes the lipid amphotericin B line", () => {
  const q = "Pregnant woman with candidaemia, first-line treatment?";
  const rec = Object.assign({ n: 2 }, protoJson("candidaemia"));
  const lines = fit.patientFitLines(fit.patientModifiers(q), [rec], { question: q }).map((f) => f.line);
  assert.ok(lines.some((l) => l.includes("lipid amphotericin B is preferred")), lines.join(" | ").slice(0, 300));
  assert.ok(lines[0].startsWith("Pregnancy:"), "start-of-line pregnancy line ranks first: " + lines[0]);
});

test("T5: MISTAKE lines rank below direct instructions", () => {
  const rec = { title: "Synthetic", n: 1, sections: [
    { title: "Pitfalls", items: ["Sending an unstable patient for colonoscopy instead of CT angiography."] },
    { title: "Treatment", items: ["Unstable with ongoing bleeding: CT angiography first, then embolisation."] }
  ] };
  const lines = fit.patientFitLines([{ kind: "shock", label: "shock/instability" }], [rec], { question: "unstable bleeding, CT or colonoscopy?" }).map((f) => f.line);
  const direct = lines.findIndex((l) => l.startsWith("Unstable with ongoing"));
  const mistake = lines.findIndex((l) => l.startsWith("MISTAKE TO AVOID:"));
  assert.ok(direct >= 0 && mistake >= 0, JSON.stringify(lines));
  assert.ok(direct < mistake, "direct instruction ahead of the mistake line: " + JSON.stringify(lines));
});

/* ---------- point 6: CITE2_RULE ---------- */
test("T6: CITE2_RULE carries the MISTAKE sentence verbatim", () => {
  assert.ok(handler.CITE2_RULE.includes("A source line starting MISTAKE TO AVOID names an error: write it only as a warning, never as an instruction."));
});

/* ---------- point 7: flag off is byte-identical ---------- */
test("T7 flag-off: prompt rendering without the cite2 label option is unchanged", () => {
  const pkg = {
    question: "ACS treatment?",
    grounding: [{ name: "ACS", diseaseId: "acs", knowledge: [
      { section: "harrison.pitfall", text: "Relying on a normal ECG to exclude ACS.", source: { ref: "Harrison 22e" } },
      { section: "management", text: "Give aspirin 300 mg.", source: { ref: "StewardMD" } }
    ] }],
    protocol: { id: "beta-blocker-and-calcium-blocker-overdose", title: "BB overdose", lines: [HIET_ITEM] }
  };
  const off = handler.renderGroundedPrompt(pkg, 20000);
  const offAgain = handler.renderGroundedPrompt(pkg, 20000, { mistakeLabels: false });
  assert.equal(offAgain, off, "explicit flag-off rendering byte-identical");
  assert.ok(!off.includes("MISTAKE TO AVOID: Relying on a normal ECG"), "flag-off: pitfall chunk stays bare");
  assert.ok(!off.includes("MISTAKE TO AVOID: " + HIET_ITEM), "flag-off: carried lines stay bare (no relabel call)");
  assert.ok(off.includes(HIET_ITEM), "flag-off: carried HIET line present verbatim");
  const on = handler.renderGroundedPrompt(pkg, 20000, { mistakeLabels: true });
  assert.ok(on.includes("MISTAKE TO AVOID: Relying on a normal ECG"), "cite2-on rendering labels the pitfall chunk");
});

test("T7 flag-off: an unlabelled source judges exactly as before (gate inert without the prefix)", () => {
  const sources = [{ title: "Legacy", text: HIET_ITEM }];
  const reply = JSON.stringify({ r: [{ i: 1, s: 1, q: HIET_QUOTE, v: "supported" }] });
  const v = judge.readJudge(reply, sources, ["Stop dextrose immediately when stopping HIET"])[0];
  assert.equal(v.status, "cited", "no MISTAKE prefix in legacy sources -> gate does not fire");
  const clean = judge.readJudge(JSON.stringify({ r: [{ i: 1, s: 1, q: "Give aspirin 300 mg", v: "supported" }] }), [{ title: "X", text: "Give aspirin 300 mg daily." }], ["Give aspirin 300 mg"])[0];
  assert.equal(clean.status, "cited");
});

test("the exact dangerous sentence from the practice run is never cited", async () => {
  const { readJudge } = await import("../functions/_maik_judge.js");
  const item = "Stopping dextrose infusion immediately when stopping HIET (high-dose insulin persists for hours and causes severe delayed hypoglycaemia, keep checking glucose q1h for 12 to 24 h after stopping HIET!).";
  const src = [{ title: "P", text: "MISTAKE TO AVOID: " + item, fullParts: ["MISTAKE TO AVOID: " + item] }];
  const reply = JSON.stringify({ r: [{ i: 1, s: 1, q: "Stopping dextrose infusion immediately when stopping HIET", v: "supported" }] });
  const said = (t) => readJudge(reply, src, [{ text: t }])[0].status;
  assert.notEqual(said("When stopping HIET: Stop dextrose infusion immediately, insulin effect persists for hours and causes severe delayed hypoglycaemia; check glucose q1h for 12-24 h after stopping"), "cited");
  assert.notEqual(said("Stop dextrose without tapering to reduce the risk of overload"), "cited");
  assert.equal(said("Do not stop the dextrose infusion when stopping HIET"), "cited");
  assert.equal(said("Never stop dextrose with the insulin"), "cited");
});
