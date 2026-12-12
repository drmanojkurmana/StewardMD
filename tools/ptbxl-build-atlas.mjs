/* tools/ptbxl-build-atlas.mjs — Build assets/kardiox-learn-v2/ from PTB-XL 100 Hz records.
 *
 * 1. Maps each lesson in tools/kardiox-learn-legacy.json to a PTB-XL SCP record (via tools/kardiox-ptbxl-map.mjs).
 * 2. Downloads missing 100 Hz WFDB (.hea / .dat) files into PTBXL_DIR via curl.
 * 3. Renders WebP images at each legacy image's exact dimensions into assets/kardiox-learn-v2/ using
 *    tools/render-ptbxl-ecg.py and writes assets/kardiox-learn-v2/credits.json.
 * 4. Updates kardiox-content.js and kardiox-content-pack.js with cleared v2 image paths and attribution,
 *    leaving unmatched lessons as ecgImage: "", ecgImagePending: true.
 * 5. Writes docs/kardiox-ptbxl-matches.csv, one row per lesson: the asserted findings, the
 *    assigned PTB-XL record and its SCP codes when the strict rule is satisfied, else the reason.
 *    Mapping is strict (see tools/kardiox-ptbxl-map.mjs): every asserted finding must map to
 *    an SCP code in the record and the record must not contradict the lesson.
 */
import fs from "node:fs";
import path from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import {
  PTBXL_CREDIT,
  PTBXL_LICENCE,
  loadScpStatements,
  loadPtbxlDatabase,
  mapLessonToScp,
  selectPtbxlRecord,
  countExtraCodes,
} from "./kardiox-ptbxl-map.mjs";

function csvField(value) {
  const s = String(value === undefined || value === null ? "" : value);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

const execFileAsync = promisify(execFile);
const ROOT = path.join(import.meta.dirname, "..");
const PTBXL_DIR = process.env.PTBXL_DIR || "/Volumes/WD BLACK SN7100 1TB Media/stewardmd/cache/ptbxl";
const PHYSIONET_BASE = "https://physionet-open.s3.amazonaws.com/ptb-xl/1.0.3/";
const OUT_DIR = path.join(ROOT, "assets", "kardiox-learn-v2");

function loadContentArray(filePath, globalName) {
  const src = fs.readFileSync(filePath, "utf8");
  const marker = globalName === "ECGS" ? "var ECGS = " : "var PACK = ";
  const start = src.indexOf(marker);
  if (start < 0) throw new Error(`Cannot find ${marker} in ${filePath}`);
  const arrStart = start + marker.length;
  const endMarker = globalName === "ECGS" ? ";\n  var API =" : ";\n  function merge";
  const arrEnd = src.indexOf(endMarker, arrStart);
  if (arrEnd < 0) throw new Error(`Cannot find end marker in ${filePath}`);
  const arr = JSON.parse(src.slice(arrStart, arrEnd));
  return { prefix: src.slice(0, arrStart), suffix: src.slice(arrEnd), arr };
}

async function downloadRecordFiles(recordsToFetch) {
  const queue = [];
  for (const recRel of recordsToFetch) {
    for (const ext of [".hea", ".dat"]) {
      const dst = path.join(PTBXL_DIR, recRel + ext);
      if (!fs.existsSync(dst) || fs.statSync(dst).size === 0) {
        queue.push({ url: PHYSIONET_BASE + recRel + ext, dst });
      }
    }
  }
  if (!queue.length) {
    console.log("All needed PTB-XL 100 Hz record files already cached.");
    return;
  }
  console.log(`Downloading ${queue.length} missing PTB-XL files (${recordsToFetch.size} records)...`);
  let done = 0;
  const CONCURRENCY = 16;
  async function worker() {
    while (queue.length) {
      const item = queue.shift();
      fs.mkdirSync(path.dirname(item.dst), { recursive: true });
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await execFileAsync("curl", ["-sSfL", "--retry", "2", item.url, "-o", item.dst]);
          break;
        } catch (err) {
          if (attempt === 3) throw new Error(`Failed to fetch ${item.url}: ${err.message}`);
        }
      }
      done++;
      if (done % 100 === 0 || done === queue.length) {
        console.log(`  downloaded ${done}...`);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log(`Finished downloading ${done} files.`);
}

async function main() {
  const scpMeta = loadScpStatements(PTBXL_DIR);
  const records = loadPtbxlDatabase(PTBXL_DIR);
  const legacy = JSON.parse(fs.readFileSync(path.join(ROOT, "tools", "kardiox-learn-legacy.json"), "utf8"));

  const basePack = loadContentArray(path.join(ROOT, "kardiox-content.js"), "ECGS");
  const extraPack = loadContentArray(path.join(ROOT, "kardiox-content-pack.js"), "PACK");

  const usage = new Map();
  const renderJobs = new Map(); // filename -> job
  const creditsMap = new Map(); // filename -> credit entry
  const unmatchedList = [];
  const csvRows = [];
  const uniqueRecords = new Set();

  for (const entry of legacy.lessons) {
    const arr = entry.file === "kardiox-content.js" ? basePack.arr : extraPack.arr;
    const lesson = arr[entry.index];
    if (!lesson || lesson.id !== entry.id) {
      throw new Error(`Lesson mismatch at ${entry.file}[${entry.index}]: expected ${entry.id}, got ${lesson && lesson.id}`);
    }

    const mapping = mapLessonToScp(lesson);
    const rec = mapping.matched ? selectPtbxlRecord(mapping, records, scpMeta, usage) : null;
    if (!rec) {
      lesson.ecgImage = "";
      lesson.ecgImagePending = true;
      delete lesson.ecgImageOrigin;
      delete lesson.ecgImageLicence;
      delete lesson.ecgImageCredit;
      delete lesson.ptbxlId;
      delete lesson.ptbxlScp;
      const reason = mapping.matched
        ? "No PTB-XL record satisfies every lesson finding without contradiction"
        : mapping.reason;
      unmatchedList.push({
        id: lesson.id,
        title: lesson.title,
        category: lesson.category,
        reason,
      });
      csvRows.push({
        lessonId: lesson.id,
        lessonFindings: mapping.matched ? mapping.label : mapping.reason,
        record: "",
        recordScpCodes: "",
        matched: "no",
        reason,
      });
      continue;
    }
    csvRows.push({
      lessonId: lesson.id,
      lessonFindings: mapping.label,
      record: String(rec.ecg_id),
      recordScpCodes: Object.entries(rec.scp).map(([c, v]) => c + "=" + v).join("; "),
      matched: "yes",
      reason: "Strict rule satisfied (" + mapping.ruleKey + "); " + countExtraCodes(rec, mapping, scpMeta) + " extra asserted code(s)",
    });

    const file = `ptbxl-${rec.ecg_id}-${entry.width}x${entry.height}.webp`;
    uniqueRecords.add(rec.filename_lr);

    if (!renderJobs.has(file)) {
      renderJobs.set(file, {
        file,
        record: rec.filename_lr,
        ecgId: rec.ecg_id,
        w: entry.width,
        h: entry.height,
        ruleKey: mapping.ruleKey,
      });
      const scpCodes = Object.keys(rec.scp);
      creditsMap.set(file, {
        file,
        ecgId: rec.ecg_id,
        record: rec.filename_lr,
        scpCodes: rec.scp,
        scpDescriptions: scpCodes.map((c) => (scpMeta[c] ? scpMeta[c].description : c)),
        heartAxis: rec.heart_axis || "",
        infarctionStadium1: rec.infarction_stadium1 || "",
        report: rec.report || "",
        ruleKey: mapping.ruleKey,
        credit: PTBXL_CREDIT,
        licence: PTBXL_LICENCE,
        w: entry.width,
        h: entry.height,
        lessons: [],
      });
    }
    creditsMap.get(file).lessons.push(lesson.id);

    lesson.ecgImage = `/assets/kardiox-learn-v2/${file}`;
    lesson.ecgImagePending = false;
    lesson.ecgImageOrigin = "stewardmd";
    lesson.ecgImageLicence = PTBXL_LICENCE;
    lesson.ecgImageCredit = PTBXL_CREDIT;
    lesson.ptbxlId = rec.ecg_id;
    lesson.ptbxlScp = Object.keys(rec.scp);
  }

  // Lessons outside the legacy atlas list never had images; report them as unmatched
  // so the CSV covers every content lesson.
  const legacyIds = new Set(legacy.lessons.map((e) => e.id));
  for (const lesson of [...basePack.arr, ...extraPack.arr]) {
    if (legacyIds.has(lesson.id)) continue;
    csvRows.push({
      lessonId: lesson.id,
      lessonFindings: lesson.title || "",
      record: "",
      recordScpCodes: "",
      matched: "no",
      reason: "No PTB-XL image assigned (lesson not in legacy atlas)",
    });
  }

  await downloadRecordFiles(uniqueRecords);

  // Clean output directory of any stale files before rendering
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const f of fs.readdirSync(OUT_DIR)) {
    if (f.endsWith(".webp")) fs.unlinkSync(path.join(OUT_DIR, f));
  }

  const planPath = "/tmp/ptbxl_render_plan.json";
  fs.writeFileSync(
    planPath,
    JSON.stringify({
      ptbxlDir: PTBXL_DIR,
      outDir: OUT_DIR,
      jobs: Array.from(renderJobs.values()),
    })
  );

  console.log(`Rendering ${renderJobs.size} unique WebP images...`);
  execFileSync("python3", [path.join(ROOT, "tools", "render-ptbxl-ecg.py"), planPath], { stdio: "inherit" });

  const credits = {
    v: 1,
    source: "PTB-XL",
    credit: PTBXL_CREDIT,
    licence: PTBXL_LICENCE,
    licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
    sourceUrl: "https://physionet.org/content/ptb-xl/1.0.3/",
    items: Array.from(creditsMap.values()).sort((a, b) => a.file.localeCompare(b.file)),
  };
  fs.writeFileSync(path.join(OUT_DIR, "credits.json"), JSON.stringify(credits, null, 2) + "\n");

  fs.writeFileSync(
    path.join(ROOT, "kardiox-content.js"),
    basePack.prefix + JSON.stringify(basePack.arr) + basePack.suffix
  );
  fs.writeFileSync(
    path.join(ROOT, "kardiox-content-pack.js"),
    extraPack.prefix + JSON.stringify(extraPack.arr) + extraPack.suffix
  );

  fs.writeFileSync("/tmp/ptbxl_unmatched_summary.json", JSON.stringify(unmatchedList, null, 2));

  const csvHeader = "lessonId,lessonFindings,record,recordScpCodes,matched,reason";
  const csvBody = csvRows
    .map((r) => [r.lessonId, r.lessonFindings, r.record, r.recordScpCodes, r.matched, r.reason].map(csvField).join(","))
    .join("\n");
  const csvPath = path.join(ROOT, "docs", "kardiox-ptbxl-matches.csv");
  fs.mkdirSync(path.dirname(csvPath), { recursive: true });
  fs.writeFileSync(csvPath, csvHeader + "\n" + csvBody + "\n");

  console.log(JSON.stringify({
    totalLegacyLessons: legacy.lessons.length,
    matchedLessons: legacy.lessons.length - unmatchedList.length,
    unmatchedLessons: unmatchedList.length,
    uniqueWebpFiles: renderJobs.size,
    uniquePtbxlRecords: uniqueRecords.size,
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
