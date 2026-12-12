/* test/licecg-phase2.test.mjs — Phase 2 PTB-XL ECG re-render, credits manifest, and SCP mapper tests. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { mapLessonToScp, recordMatchesRule, PTBXL_CREDIT, PTBXL_LICENCE } from "../tools/kardiox-ptbxl-map.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const V2_DIR = path.join(ROOT, "assets", "kardiox-learn-v2");

function loadAllLessons() {
  const win = {};
  new Function("window", "module", fs.readFileSync(path.join(ROOT, "kardiox-content.js"), "utf8"))(win, undefined);
  new Function("window", "module", fs.readFileSync(path.join(ROOT, "kardiox-content-pack.js"), "utf8"))(win, undefined);
  return win.SMD_KARDIOX_CONTENT.ecgs;
}

test("no served path under assets/kardiox-learn/ exists in git HEAD, disk, or content packs", () => {
  const tracked = execFileSync("git", ["ls-files", "assets/kardiox-learn"], { cwd: ROOT, encoding: "utf8" }).trim();
  assert.equal(tracked, "");
  assert.equal(fs.existsSync(path.join(ROOT, "assets", "kardiox-learn")), false);
  const ecgs = loadAllLessons();
  assert.equal(ecgs.filter((e) => /assets\/kardiox-learn\//i.test(JSON.stringify(e))).length, 0);
});

test("every v2 WebP image in assets/kardiox-learn-v2/ has a valid credits.json entry and vice versa", () => {
  const creditsPath = path.join(V2_DIR, "credits.json");
  assert.ok(fs.existsSync(creditsPath), "assets/kardiox-learn-v2/credits.json must exist");
  const credits = JSON.parse(fs.readFileSync(creditsPath, "utf8"));
  assert.equal(credits.credit, PTBXL_CREDIT);
  assert.equal(credits.licence, PTBXL_LICENCE);
  assert.ok(Array.isArray(credits.items) && credits.items.length >= 400, "credits.json has hundreds of rendered entries");

  const filesOnDisk = new Set(fs.readdirSync(V2_DIR).filter((f) => f.endsWith(".webp")));
  const filesInCredits = new Set();

  for (const item of credits.items) {
    assert.match(item.file, /^[a-z0-9-]+\.webp$/, `filename must match manifest/route pattern: ${item.file}`);
    assert.ok(filesOnDisk.has(item.file), `credits entry ${item.file} must exist on disk`);
    assert.ok(!filesInCredits.has(item.file), `duplicate credits entry: ${item.file}`);
    filesInCredits.add(item.file);

    assert.ok(Number.isInteger(item.ecgId) && item.ecgId > 0, `valid PTB-XL ecgId for ${item.file}`);
    assert.match(String(item.record || ""), /^records100\/\d+\/\d+_lr$/, `valid record path for ${item.file}`);
    assert.ok(item.scpCodes && Object.keys(item.scpCodes).length > 0, `SCP codes recorded for ${item.file}`);
    assert.equal(item.licence, PTBXL_LICENCE);
    assert.equal(item.credit, PTBXL_CREDIT);
    assert.ok(item.w > 0 && item.h > 0, `dimensions recorded for ${item.file}`);
    assert.ok(Array.isArray(item.lessons) && item.lessons.length > 0, `lessons list present for ${item.file}`);

    // Verify RIFF WEBP header
    const hdr = Buffer.alloc(12);
    const fd = fs.openSync(path.join(V2_DIR, item.file), "r");
    fs.readSync(fd, hdr, 0, 12, 0);
    fs.closeSync(fd);
    assert.equal(hdr.subarray(0, 4).toString("ascii"), "RIFF", `${item.file} is RIFF`);
    assert.equal(hdr.subarray(8, 12).toString("ascii"), "WEBP", `${item.file} is WEBP`);
  }

  for (const f of filesOnDisk) {
    assert.ok(filesInCredits.has(f), `WebP on disk missing from credits.json: ${f}`);
  }
});

test("all matched lessons reference valid v2 WebPs with CC BY 4.0 metadata; unmatched remain ecgImagePending", () => {
  const credits = JSON.parse(fs.readFileSync(path.join(V2_DIR, "credits.json"), "utf8"));
  const creditByFile = new Map(credits.items.map((it) => [it.file, it]));
  const ecgs = loadAllLessons();
  let matched = 0, pending = 0;

  for (const e of ecgs) {
    if (e.ecgImage) {
      const m = /^\/assets\/kardiox-learn-v2\/([a-z0-9-]+\.webp)$/.exec(e.ecgImage);
      assert.ok(m, `lesson ${e.id} ecgImage must be under /assets/kardiox-learn-v2/: ${e.ecgImage}`);
      const cr = creditByFile.get(m[1]);
      assert.ok(cr, `lesson ${e.id} image ${m[1]} must exist in credits.json`);
      assert.equal(e.ecgImagePending, false, `lesson ${e.id} should not be pending`);
      assert.equal(e.ecgImageOrigin, "stewardmd");
      assert.equal(e.ecgImageLicence, "CC BY 4.0");
      assert.equal(e.ecgImageCredit, PTBXL_CREDIT);
      assert.equal(e.ptbxlId, cr.ecgId);
      assert.ok(Array.isArray(e.ptbxlScp) && e.ptbxlScp.length > 0);
      matched++;
    } else if (e.ecgImagePending) {
      pending++;
    }
  }
  // Strict mapping (licecg follow-up): only lessons whose every finding maps to the
  // assigned record without contradiction keep an image. See test/licecg-strict.test.mjs.
  assert.equal(matched, 457);
  assert.equal(pending, 680);
});

test("SCP mapper maps a sample of 20+ real lessons to matching PTB-XL SCP codes (and rejects unmatchable ones)", () => {
  const ecgs = loadAllLessons();
  const byId = new Map(ecgs.map((e) => [e.id, e]));

  const expectedMatched = [
    ["normal-sinus-rhythm-01", ["NORM", "SR"]],
    ["nstemi-01", ["ISC_", "ISCAS", "ISCAL", "ISCIN", "STD_", "INVT"]],
    ["stemi-inferior-01", ["IMI", "INJIN"]],
    ["stemi-anterior-01", ["AMI", "ASMI", "INJAS"]],
    ["atrial-flutter-01", ["AFLT"]],
    ["atrial-fibrillation-01", ["AFIB"]],
    ["avb-first-01", ["1AVB"]],
    ["avb-mobitz1-01", ["2AVB"]],
    ["rbbb-01", ["CRBBB"]],
    ["lbbb-01", ["CLBBB"]],
    ["svt-avnrt-01", ["PSVT", "SVTAC"]],
    ["long-qt-01", ["LNGQT"]],
    ["sinus-arrhythmia-01", ["SARRH"]],
    ["sinus-brady-01", ["SBRAD"]],
    ["sinus-tachycardia-01", ["STACH"]],
    ["lafb-01", ["LAFB"]],
    ["lpfb-01", ["LPFB"]],
    ["bifascicular-01", ["CRBBB", "LAFB"]],
    ["trifascicular-01", ["CRBBB", "LAFB", "1AVB"]],
    ["wpw-01", ["WPW"]],
    ["lvh-01", ["LVH"]],
    ["rvh-01", ["RVH"]],
    ["lae-01", ["LAO/LAE"]],
    ["rae-01", ["RAO/RAE"]],
    ["paced-single-01", ["PACE"]],
  ];

  assert.ok(expectedMatched.length >= 20, "at least 20 sampled lessons tested");

  for (const [id, allowedScp] of expectedMatched) {
    const lesson = byId.get(id);
    assert.ok(lesson, `missing lesson ${id}`);
    const mapped = mapLessonToScp(lesson);
    assert.equal(mapped.matched, true, `expected ${id} to map to PTB-XL SCP, got unmatched: ${mapped.reason}`);
    const ruleCodes = [...(mapped.required || []), ...(mapped.anyOf || [])];
    assert.ok(
      ruleCodes.some((c) => allowedScp.includes(c)),
      `mapper rule for ${id} (${ruleCodes.join(",")}) must overlap expected SCP (${allowedScp.join(",")})`
    );
    assert.ok(Array.isArray(lesson.ptbxlScp), `${id} should carry assigned ptbxlScp`);
    assert.ok(
      lesson.ptbxlScp.some((c) => allowedScp.includes(c)),
      `${id} assigned ptbxlScp (${lesson.ptbxlScp.join(",")}) must include one of ${allowedScp.join(",")}`
    );

    // Also verify recordMatchesRule accepts a synthetic record matching the mapped rule
    const synScp = {};
    for (const c of mapped.required || []) synScp[c] = 100.0;
    if (mapped.anyOfGroups && mapped.anyOfGroups.length) {
      for (const g of mapped.anyOfGroups) if (g.length) synScp[g[0]] = 100.0;
    } else if (mapped.anyOf && mapped.anyOf.length) synScp[mapped.anyOf[0]] = 100.0;
    if (mapped.requireAcuteGroups && mapped.requireAcuteGroups.length) {
      for (const g of mapped.requireAcuteGroups) if (g.length) synScp[g[0]] = 100.0;
    } else if (mapped.requireAcute) synScp[mapped.requireAcute[0]] = 100.0;
    const synRec = {
      ecg_id: 99999,
      scp: synScp,
      heart_axis: mapped.axisGroups && mapped.axisGroups.length ? mapped.axisGroups[0][0] : (mapped.axis ? mapped.axis[0] : ""),
      infarction_stadium1: (mapped.requireAcuteGroups && mapped.requireAcuteGroups.length) || mapped.requireAcute ? "Stadium I" : "",
      report: (mapped.reportMatches && mapped.reportMatches.length) || mapped.reportMatch ? "wenckebach 2:1 tachykard rapid" : "sinus rhythm",
      validated_by_human: true,
    };
    assert.equal(recordMatchesRule(synRec, mapped, null), true, `recordMatchesRule accepts valid record for ${id}`);
  }

  const expectedUnmatched = [
    "vtach-01",
    "torsades-01",
    "vfib-01",
    "brugada-01",
    "hyperkalemia-01",
    "avb-mobitz2-01",
    "pericarditis-01",
    "early-repolarization-01",
    "dextrocardia-01",
    "failure-to-capture-01",
    // Strict follow-up: criteria assert findings with no PTB-XL SCP equivalent
    // (junctional escape rhythm; prominent U waves), so these canonical lessons
    // no longer keep a partial-match image.
    "avb-complete-01",
    "digoxin-effect-01",
  ];
  for (const id of expectedUnmatched) {
    const lesson = byId.get(id);
    assert.ok(lesson, `missing unmatchable lesson ${id}`);
    const mapped = mapLessonToScp(lesson);
    assert.equal(mapped.matched, false, `expected ${id} to stay unmatched, got rule ${mapped.ruleKey}`);
    assert.equal(lesson.ecgImagePending, true, `${id} must stay ecgImagePending`);
    assert.equal(lesson.ecgImage, "", `${id} must not have an image`);
  }
});
