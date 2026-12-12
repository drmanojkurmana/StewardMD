/* test/licecg-strict.test.mjs — Strict PTB-XL mapping: every lesson finding must map to an
 * SCP code in the assigned record and the record must not contradict the lesson.
 * Covers the two lead-review examples, the SR/NORM contradiction rules with synthetic
 * records, the CSV report, and a 30-lesson sample checked against the real assigned
 * records in credits.json. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  mapLessonToScp,
  recordMatchesRule,
  strictContradictions,
  extractLessonFindings,
} from "../tools/kardiox-ptbxl-map.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const V2_DIR = path.join(ROOT, "assets", "kardiox-learn-v2");

function loadAllLessons() {
  const win = {};
  new Function("window", "module", fs.readFileSync(path.join(ROOT, "kardiox-content.js"), "utf8"))(win, undefined);
  new Function("window", "module", fs.readFileSync(path.join(ROOT, "kardiox-content-pack.js"), "utf8"))(win, undefined);
  return win.SMD_KARDIOX_CONTENT.ecgs;
}

// SCP statement classification for every code used by an assigned record, derived from
// PTB-XL scp_statements.csv. Diagnostic-only codes need likelihood >= 50; form and
// rhythm codes count as present. This lets the sample test run without the PTB-XL cache.
const DIAG_ONLY = new Set("1AVB 2AVB 3AVB ALMI AMI ANEUR ASMI CLBBB CRBBB ILMI IMI INJAL INJAS INJIN IPLMI IRBBB ISCAL ISCAS ISCIN ISCLA ISC_ IVCD LAFB LAO/LAE LMI LPFB LVH NORM PMI RAO/RAE RVH WPW".split(" "));
const FORM = new Set("ABQRS HVOLT INVT LNGQT LOWT LPR LVOLT NDT NST_ NT_ PAC PRC(S) PVC QWAVE STD_ TAB_ VCLVH".split(" "));
const RHYTHM = new Set("AFIB AFLT BIGU PACE PSVT SARRH SBRAD SR STACH SVTAC".split(" "));
function metaForCodes(codes) {
  const meta = {};
  for (const code of codes) {
    meta[code] = {
      code,
      description: code,
      diagnostic: DIAG_ONLY.has(code) || (code === "LNGQT" || code === "NST_" || code === "NDT"),
      form: FORM.has(code),
      rhythm: RHYTHM.has(code),
      diagnosticClass: "",
      diagnosticSubclass: "",
    };
  }
  return meta;
}

function syntheticLesson(title) {
  return { id: "synthetic-strict", title, diagnosticCriteria: [], ecgFindingTags: [] };
}

function syntheticRecord(scp, extra) {
  return Object.assign(
    {
      ecg_id: 99999,
      scp,
      heart_axis: "",
      infarction_stadium1: "",
      report: "sinus rhythm",
      validated_by_human: true,
      baseline_drift: "",
      static_noise: "",
      burst_noise: "",
      electrodes_problems: "",
    },
    extra || {}
  );
}

test("lead examples now have no image", () => {
  const ecgs = loadAllLessons();
  const byId = new Map(ecgs.map((e) => [e.id, e]));

  const inferiorBlock = byId.get("tb-ecg-ecg-inferior-wall-m-i-with-third-degree-av-block");
  assert.ok(inferiorBlock, "inferior MI with third-degree AV block lesson exists");
  assert.equal(inferiorBlock.ecgImage, "");
  assert.equal(inferiorBlock.ecgImagePending, true);
  const mappedInferior = mapLessonToScp(inferiorBlock);
  assert.equal(mappedInferior.matched, false);
  assert.match(mappedInferior.reason, /junctional/i);

  const case20 = byId.get("tb-ecg-case-20-right-bundle-branch-block-with-acute-anterosepta");
  assert.ok(case20, "case 20 RBBB with acute anteroseptal MI lesson exists");
  assert.equal(case20.ecgImage, "");
  assert.equal(case20.ecgImagePending, true);
  // The old partial record {ASMI, SR} taught no RBBB and no acute injury. Under the
  // strict rule the lesson needs CRBBB plus acute anteroseptal injury evidence, and
  // no PTB-XL record satisfies that without an extra infarct territory.
  const extracted = extractLessonFindings(case20);
  const keys = extracted.findings.map((f) => f.key);
  assert.ok(keys.includes("crbbb"), "case 20 findings include RBBB: " + keys.join(","));
  assert.ok(keys.includes("asmi-acute"), "case 20 findings include acute anteroseptal MI: " + keys.join(","));
  const rule = mapLessonToScp(case20);
  assert.equal(rule.matched, true);
  const oldStyle = syntheticRecord({ ASMI: 100, SR: 0 });
  assert.equal(recordMatchesRule(oldStyle, rule, null), false, "old partial ASMI+SR record must not pass");
  const withInferior = syntheticRecord({ INJAS: 100, ASMI: 100, CRBBB: 100, QWAVE: 100, IMI: 100 });
  assert.match(strictContradictions(withInferior, rule, null).join("; "), /territory/);
  assert.equal(recordMatchesRule(withInferior, rule, null), false, "extra inferior territory must not pass");
  const clean = syntheticRecord({ INJAS: 100, ASMI: 100, CRBBB: 100, QWAVE: 100 });
  assert.equal(recordMatchesRule(clean, rule, null), true, "INJAS+ASMI+CRBBB+QWAVE with no contradiction passes");
});

test("SR contradicts AF, flutter, AV block and paced lessons but not sinus-rhythm findings", () => {
  const cases = [
    ["Atrial fibrillation", { AFIB: 100, SR: 0 }],
    ["Atrial flutter", { AFLT: 100, SR: 0 }],
    ["Complete heart block", { "3AVB": 100, SR: 0 }],
    ["Mobitz type I second-degree AV block", { "2AVB": 100, SR: 0 }],
    ["Paced rhythm", { PACE: 100, SR: 0 }],
  ];
  for (const [title, scp] of cases) {
    const rule = mapLessonToScp(syntheticLesson(title));
    assert.equal(rule.matched, true, title + " maps to a strict rule");
    const rec = syntheticRecord(scp, { report: "wenckebach 2:1" });
    assert.match(strictContradictions(rec, rule, null).join("; "), /SR contradicts/, title);
    assert.equal(recordMatchesRule(rec, rule, null), false, title + " with SR must not pass");
    const scpCopy = Object.assign({}, scp);
    delete scpCopy.SR;
    const withoutSr = syntheticRecord(scpCopy, { report: "wenckebach 2:1" });
    assert.equal(recordMatchesRule(withoutSr, rule, null), true, title + " without SR passes");
  }

  // First-degree AV block is sinus rhythm with a prolonged PR interval. PTB-XL
  // routinely co-codes SR with 1AVB, so SR is not a contradiction there.
  const firstDegree = mapLessonToScp(syntheticLesson("First-degree AV block"));
  const withSr = syntheticRecord({ "1AVB": 100, SR: 0 });
  assert.deepEqual(strictContradictions(withSr, firstDegree, null), []);
  assert.equal(recordMatchesRule(withSr, firstDegree, null), true);

  // SR is compatible with morphology lessons that assert no rhythm.
  const rbbb = mapLessonToScp(syntheticLesson("Right bundle branch block"));
  assert.equal(recordMatchesRule(syntheticRecord({ CRBBB: 100, SR: 0 }), rbbb, null), true);
});

test("NORM contradicts an abnormal lesson but passes a normal lesson", () => {
  const lbbb = mapLessonToScp(syntheticLesson("Left bundle branch block"));
  const rec = syntheticRecord({ CLBBB: 100, NORM: 100 });
  assert.match(strictContradictions(rec, lbbb, null).join("; "), /NORM contradicts/);
  assert.equal(recordMatchesRule(rec, lbbb, null), false);

  const afib = mapLessonToScp(syntheticLesson("Atrial fibrillation"));
  assert.equal(recordMatchesRule(syntheticRecord({ AFIB: 100, NORM: 100 }), afib, null), false);

  const normal = mapLessonToScp(syntheticLesson("Normal sinus rhythm"));
  assert.equal(recordMatchesRule(syntheticRecord({ NORM: 100, SR: 0 }), normal, null), true);
});

test("diagnostic codes need likelihood at least 50", () => {
  const meta = {
    IMI: { code: "IMI", description: "inferior myocardial infarction", diagnostic: true, form: false, rhythm: false },
  };
  const rule = mapLessonToScp(syntheticLesson("Inferior MI"));
  assert.equal(rule.matched, true);
  assert.equal(recordMatchesRule(syntheticRecord({ IMI: 40, SR: 0 }), rule, meta), false, "IMI at 40 must not pass");
  assert.equal(recordMatchesRule(syntheticRecord({ IMI: 50, SR: 0 }), rule, meta), true, "IMI at 50 passes");
});

test("CSV report covers every lesson and marks the lead examples unmatched", () => {
  const csvPath = path.join(ROOT, "docs", "kardiox-ptbxl-matches.csv");
  assert.ok(fs.existsSync(csvPath), "docs/kardiox-ptbxl-matches.csv must exist");
  const lines = fs.readFileSync(csvPath, "utf8").trim().split("\n");
  assert.equal(lines[0], "lessonId,lessonFindings,record,recordScpCodes,matched,reason");
  const ecgs = loadAllLessons();
  assert.equal(lines.length - 1, ecgs.length, "one CSV row per content lesson");
  for (const id of [
    "tb-ecg-ecg-inferior-wall-m-i-with-third-degree-av-block",
    "tb-ecg-case-20-right-bundle-branch-block-with-acute-anterosepta",
  ]) {
    const row = lines.find((l) => l.startsWith(id + ","));
    assert.ok(row, "CSV row for " + id);
    assert.ok(row.includes(",,,no,"), "CSV row for " + id + " is unmatched: " + row);
  }
  const yesRows = lines.filter((l) => l.includes(",yes,"));
  assert.ok(yesRows.length >= 30, "CSV has matched rows: " + yesRows.length);
});

test("a sample of 30 matched lessons all pass the strict rule against their real assigned records", () => {
  const credits = JSON.parse(fs.readFileSync(path.join(V2_DIR, "credits.json"), "utf8"));
  const creditByFile = new Map(credits.items.map((it) => [it.file, it]));
  const ecgs = loadAllLessons();
  const matched = ecgs.filter((e) => e.ecgImage).sort((a, b) => a.id.localeCompare(b.id));
  assert.ok(matched.length >= 30, "at least 30 matched lessons: " + matched.length);
  const sample = [];
  for (let k = 0; k < 30; k++) {
    sample.push(matched[Math.floor((k * matched.length) / 30)]);
  }
  assert.equal(new Set(sample.map((e) => e.id)).size, 30);
  for (const lesson of sample) {
    const m = /^\/assets\/kardiox-learn-v2\/([a-z0-9-]+\.webp)$/.exec(lesson.ecgImage);
    assert.ok(m, lesson.id + " image path");
    const item = creditByFile.get(m[1]);
    assert.ok(item, lesson.id + " credits entry");
    const rec = {
      ecg_id: lesson.ptbxlId,
      scp: item.scpCodes,
      heart_axis: item.heartAxis || "",
      infarction_stadium1: item.infarctionStadium1 || "",
      report: item.report || "",
    };
    const meta = metaForCodes(Object.keys(item.scpCodes));
    const rule = mapLessonToScp(lesson);
    assert.equal(rule.matched, true, lesson.id + " strict rule: " + (rule.reason || rule.ruleKey));
    assert.deepEqual(
      strictContradictions(rec, rule, meta),
      [],
      lesson.id + " record contradictions: " + strictContradictions(rec, rule, meta).join("; ")
    );
    assert.equal(recordMatchesRule(rec, rule, meta), true, lesson.id + " assigned record passes its strict rule");
  }
});
