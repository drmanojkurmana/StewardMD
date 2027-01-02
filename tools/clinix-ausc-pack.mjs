#!/usr/bin/env node
/* tools/clinix-ausc-pack.mjs - builds CliniX "Heart sounds" and "Lung sounds" from the owner's auscultation pack.
 *
 *   node tools/clinix-ausc-pack.mjs <pack folder> [<pack folder> ...]
 *   node tools/clinix-ausc-pack.mjs --held <pack folder> [...]     list clips whose source needs permission first
 *
 * Input: "auscultation-interactive-assets" v3, which the owner sent on 2026-12-16 in two parts (part 1: HS01-HS06 and
 * HS09; part 2: HS07, HS08, HS10-HS16 and RS01-RS13). Each part has its own lessons.json and quiz.json holding only its
 * lessons, so pass both folders: lessons and quizzes are merged by code, and each audio file is read from whichever
 * part has it. A single full pack works too. The pack's text is used as data only.
 *
 * Output (committed; the app reads it at runtime), one folder per course in the shape clinix-sounds.js reads:
 *   clinix/<course>/index.json            lesson list, glossary, the drill clip list, credits for every source
 *   clinix/<course>/lessons/<id>.json     one lesson: steps (easy and original wording), its MCQs, each clip's credit key
 *   clinix/<course>/audio/<id>/<clip>.mp4 AAC audio only in an MP4 file, mono, 22 kHz (heart 40 kbps, lungs 48 kbps:
 *                                         wheeze and fine crackles carry more high sound). MP4 so the existing signed-in
 *                                         media path (remote-media.js, the bank's signed URLs, upload-app-media.mjs)
 *                                         carries it unchanged.
 *
 * What it changes on the way, and why:
 *   - Waveform recomputed from the audio at 80 points a second. It is the real trace of that recording (the pack's
 *     pcg/*.svg and 400-point envelope come from the same audio but are too coarse to show one beat), so the pack's SVGs
 *     are not shipped.
 *   - Step titles "Mitral Regurgitation - listen 2" become "Listen 2" (the lesson title is on screen already).
 *   - No dash as punctuation in app text (owner rule): " - " becomes ": ".
 *   - Review answers are folded into their question, so the app shows the answer under it.
 *   - Markers: past the end are dropped; "Abnormal" and "Second sound" are reworded (see cleanMarkers).
 *   - The one sentence naming a commercial programme is removed; "Not specified in narration" becomes null.
 *   - Every clip carries its source as a credit key; index.json has each source's credit, licence and page, shown behind
 *     the small attribution line. Sources the pack says to confirm before a paid release are ok:false and listed by --held.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PEAKS_PER_SEC = 80;
const LEVELS = "0123456789abcdefghijklmnopqrstuvwxyz";   // one character per point, 36 levels

export const COURSE_DIR = { heart: "heart-sounds", respiratory: "lung-sounds" };
const KBPS = { heart: "40k", respiratory: "48k" };
// The merge order the pack itself gives: HS01, HS02-HS08, HS10-HS16, the HS09 review, then RS01-RS13.
export function orderKey(code) {
  const m = /^(HS|RS)(\d+)$/i.exec(String(code || "")); if (!m) return 9999;
  const n = +m[2], heart = m[1].toUpperCase() === "HS";
  return heart ? (n === 9 ? 99 : n) : 100 + n;
}
// Short badge and the name drills use (labels only, no clinical content).
export const SHORT = {
  hs01: ["S1 S2", "Normal heart sounds"], hs02: ["MR", "Mitral regurgitation"], hs03: ["AS", "Aortic stenosis"],
  hs04: ["INN", "Innocent murmur"], hs05: ["AR", "Aortic regurgitation"], hs06: ["MS", "Mitral stenosis"],
  hs07: ["S4", "Fourth heart sound"], hs08: ["S3", "Third heart sound"], hs09: ["Test", "Review"],
  hs10: ["VSD", "Ventricular septal defect"], hs11: ["PDA", "Patent ductus arteriosus"], hs12: ["HOCM", "HOCM"],
  hs13: ["MVP", "Mitral valve prolapse click"], hs14: ["OS EC", "Opening snap or ejection click"],
  hs15: ["RUB", "Pericardial rub"], hs16: ["ASD", "Atrial septal defect"],
  rs01: ["VES", "Vesicular"], rs02: ["BV", "Bronchovesicular"], rs03: ["BR", "Bronchial"], rs04: ["DIM", "Diminished or harsh"],
  rs05: ["WHZ", "Wheeze"], rs06: ["RHO", "Rhonchi"], rs07: ["FC", "Fine crackles"], rs08: ["CC", "Coarse crackles"], rs09: ["STR", "Stridor"],
  rs10: ["RUB", "Pleural rub"], rs11: ["VR", "Voice sounds"], rs12: ["MIX", "Conditions"], rs13: ["Test", "Review"]
};
// Drill pool: lessons of one finding per clip. Not the reviews, the voice sounds (RS11) or the mixed conditions (RS12).
const DRILL = /^(hs(0[1-8]|1[0-6])|rs(0\d|10))$/;

// Each source in SOURCES_AND_LICENSES.txt. ok:false = the pack says to confirm permission (or names no author).
// 2026-12-16 the owner stated "All clips are mine, ship": own clips are his; the outside sources stay credited as listed.
export const CREDITS = {
  hls: { cr: "Torabi, Shirani and Reilly, McMaster University, HLS-CMDS dataset. Cut, noise-reduced and levelled", li: "CC BY 4.0", u: "https://zenodo.org/records/15376628", ok: true },
  simtech: { cr: "theSimTech Clinical Audio Database", li: "Free for medical simulation and teaching, with attribution", u: "https://www.thesimtech.org/av-stimuli/audio/", ok: true },
  mediscuss: { cr: "MEDiscuss Respiratory Auscultation, Prof. Shashikiran Umakanth, Manipal", li: "", u: "https://mediscuss.org/respiratory-auscultation/", ok: false },
  ems: { cr: "EMSUK Learning", li: "", u: "https://www.emsuklearning.co.uk/breathing-sounds/", ok: false },
  wiki: { cr: "Wikimedia Commons contributor", li: "Free licence, author not recorded in the pack", u: "", ok: false },
  uw: { cr: "University of Washington, Physical Diagnosis Skills heart sound demonstrations", li: "", u: "https://depts.washington.edu/physdx/", ok: false },
  vet: { cr: "Human heart sound teaching recordings, vetkardiyoloji.com sample library", li: "", u: "", ok: false },
  pcs: { cr: "Practical Clinical Skills, Easy Auscultation (Dr Jonathan Keroes)", li: "", u: "", ok: false },
  own: { cr: "Teaching recording supplied by the course author", li: "", u: "", ok: true }
};
export function creditKey(source, module) {
  const s = String(source || "");
  if (/HLS-CMDS/i.test(s)) return "hls";
  if (/theSimTech/i.test(s)) return "simtech";
  if (/^MEDiscuss/i.test(s)) return "mediscuss";
  if (/^EMSUK/i.test(s)) return "ems";
  if (/^Wikimedia/i.test(s)) return "wiki";
  if (/University of Washington/i.test(s)) return "uw";
  if (/vetkardiyoloji/i.test(s)) return "vet";
  if (/Practical Clinical Skills|Easy Auscultation/i.test(s)) return "pcs";
  return s ? null : module === "heart" ? "own" : null;
}

export function encodePeaks(vals) {
  return vals.map((v) => LEVELS[Math.max(0, Math.min(35, Math.round(v * 35)))]).join("");
}
export function ffmpeg(args) {
  const r = spawnSync("ffmpeg", ["-v", "error", ...args], { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error("ffmpeg failed: " + String(r.stderr || ""));
  return r.stdout;
}
export function peaksOf(file) {
  const sr = 8000, per = sr / PEAKS_PER_SEC;
  const raw = ffmpeg(["-i", file, "-ac", "1", "-ar", String(sr), "-af", "highpass=f=20", "-f", "f32le", "-"]);
  const x = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const n = Math.floor(x.length / per), out = new Array(n);
  let mx = 1e-9;
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = i * per; j < (i + 1) * per; j++) { const a = Math.abs(x[j]); if (a > m) m = a; }
    out[i] = m; if (m > mx) mx = m;
  }
  // Gamma 0.7: S1 and S2 still stand out, and a soft murmur between them stays visible.
  return { peaks: encodePeaks(out.map((v) => Math.pow(v / mx, 0.7))), duration: +(x.length / sr).toFixed(2) };
}

const NS = /^not specified/i;
const clean = (v) => (v == null || v === "" || NS.test(String(v)) ? null : v);
// App text uses no dash as punctuation (owner rule). " - " becomes ": ", or ", " where the left side already has a colon.
export function undash(v) {
  if (typeof v === "string") return v.replace(/\s+[-–—]\s+/g, (m, off, str) => (str.slice(0, off).indexOf(":") >= 0 ? ", " : ": "));
  if (Array.isArray(v)) return v.map(undash);
  if (v && typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v)) o[k] = k === "src" || k === "peaks" ? v[k] : undash(v[k]);
    return o;
  }
  return v;
}
export const dropBrand = (s) => String(s || "").replace(/[^.]*\bHeart Songs\b[^.]*\.\s*/gi, "").trim();
// "Mitral Regurgitation - listen 2" -> "Listen 2"; "... - more patients 1" -> "More patients 1".
export function stepTitle(t, lessonTitle) {
  const s = String(t || ""), lt = String(lessonTitle || "");
  if (lt && s.indexOf(lt + " - ") === 0) { const r = s.slice(lt.length + 3); return r.charAt(0).toUpperCase() + r.slice(1); }
  return s.replace(/^.*\s-\s(listen \d+|more patients \d+)$/i, (m, x) => x.charAt(0).toUpperCase() + x.slice(1));
}
export function cleanMarkers(markers, duration, kind) {
  const out = [];
  for (const m of markers || []) {
    if (!(m.at_sec >= 0) || m.at_sec > duration - 0.3) continue;
    const second = /^second sound starts here/i.test(m.label);
    if (second && m.at_sec < 5) continue;
    if (/^pause/i.test(m.label)) continue;
    // "Abnormal" would call the innocent murmur abnormal, and "Second sound" reads as S2. Say what starts instead.
    let label = m.label;
    if (/^abnormal/i.test(label)) label = kind === "extra" ? "Extra sound starts about here" : "Murmur starts about here";
    else if (second) label = "Next recording starts here";
    out.push({ at: +m.at_sec.toFixed(2), label, approx: !!m.approx });
  }
  return out;
}
// Clinical corrections to the pack, owner-approved (2026-12-16, "fix the quiz"). A continuous murmur is not ALWAYS
// abnormal: a venous hum is a common innocent continuous murmur in children. Applied to every string of a lesson.
const FIX_TEXT = [
  [/A continuous murmur is always abnormal\./g, "A continuous murmur is usually abnormal. The common innocent one is a venous hum in children."],
  [/Continuous = always abnormal\./g, "Continuous = usually abnormal (a venous hum is the innocent exception)."],
  [/Continuous murmurs are always pathological\./g, "Most continuous murmurs, like a PDA, are abnormal. The common exception is a venous hum, an innocent continuous murmur in children. It is heard near the collarbone and fades when the child lies flat or the neck vein is pressed."]
];
const FIX_QUIZ = {
  hs11: (q) => {
    if (!/^A continuous murmur is/i.test(q.question)) return q;
    const options = q.options.map((o) => (o === "Always abnormal" ? "Usually abnormal" : o === "Normal in children" ? "Always innocent" : o));
    return Object.assign({}, q, { options, answer_index: options.indexOf("Usually abnormal"), answer: "Usually abnormal" });
  }
};
export function fixLesson(lesson) {
  const walk = (v, k) => {
    if (k === "src" || k === "peaks") return v;
    if (typeof v === "string") return FIX_TEXT.reduce((t, f) => t.replace(f[0], f[1]), v);
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object") { const o = {}; for (const key of Object.keys(v)) o[key] = walk(v[key], key); return o; }
    return v;
  };
  const out = walk(lesson);
  const fq = FIX_QUIZ[out.id];
  if (fq) out.quiz = (out.quiz || []).map(fq);
  return out;
}
const answerText = (s) => (s.sentences_easy || s.sentences || []).filter((x) => !/^correct answer/i.test(x)).map(dropBrand).filter(Boolean).join(" ");

// Merge the parts: lessons and quizzes by code, files from whichever folder has them.
export function loadPack(dirs) {
  const lessons = {}, quiz = {};
  let glossary = null;
  for (const d of dirs) {
    const L = JSON.parse(fs.readFileSync(path.join(d, "lessons.json"), "utf8"));
    for (const l of L.lessons) lessons[l.code] = l;
    const qf = path.join(d, "quiz.json");
    if (fs.existsSync(qf)) { const Q = JSON.parse(fs.readFileSync(qf, "utf8")); for (const q of Q.lessons || []) quiz[q.lesson_id] = q.questions || []; }
    const gf = path.join(d, "glossary.json");
    if (!glossary && fs.existsSync(gf)) glossary = JSON.parse(fs.readFileSync(gf, "utf8"));
  }
  const find = (rel) => { for (const d of dirs) { const f = path.join(d, rel); if (fs.existsSync(f)) return f; } throw new Error("missing in every part: " + rel); };
  const list = Object.values(lessons).sort((a, b) => orderKey(a.code) - orderKey(b.code));
  return { lessons: list, quiz, glossary: glossary || [], find };
}

function textOf(l) {
  return l.steps.map((s) => [s.body_easy, s.body, s.cue_easy, s.listen_for_easy].join(" ")).join(" ") + " " + (l.key_points_easy || []).join(" ");
}
// The pack's glossary is one list for both courses; each course gets the terms its own lessons use (both when neither does).
export function splitGlossary(glossary, lessons) {
  const text = { heart: "", respiratory: "" };
  for (const l of lessons) text[l.module] += " " + textOf(l).toLowerCase();
  const out = { heart: [], respiratory: [] };
  for (const g of glossary) {
    const words = String(g.term).toLowerCase().split(/\s*\/\s*|\s*\(\s*|\)\s*/).filter((w) => w.length > 1);
    const inH = words.some((w) => text.heart.indexOf(w) >= 0), inR = words.some((w) => text.respiratory.indexOf(w) >= 0);
    const e = { term: g.term, meaning: g.meaning || g.meaning_easy };
    if (inH || !inR) out.heart.push(e);
    if (inR || !inH) out.respiratory.push(e);
  }
  return out;
}

function build(pack) {
  const built = new Date().toISOString().slice(0, 10);
  const gl = splitGlossary(pack.glossary, pack.lessons);
  const idx = {};
  for (const mod of Object.keys(COURSE_DIR)) {
    const out = path.join(ROOT, "clinix", COURSE_DIR[mod]);
    // Regenerated whole: drop the previous build (this tool's own output only).
    for (const sub of ["lessons", "audio"]) fs.rmSync(path.join(out, sub), { recursive: true, force: true });
    fs.mkdirSync(path.join(out, "lessons"), { recursive: true });
    idx[mod] = { v: 2, built, lessons: [], glossary: undash(gl[mod]), clips: [], credits: {} };
  }
  const clipOf = {};
  for (const l of pack.lessons) {
    const mod = l.module, dir = COURSE_DIR[mod], index = idx[mod];
    if (!dir) continue;
    const steps = [], used = new Set();
    let audioSecs = 0;
    l.steps.forEach((s, n) => {
      if (s.type === "answer") {   // fold into the question before it
        const q = steps[steps.length - 1];
        if (q && q.type === "question") q.explain = answerText(s);
        return;
      }
      const o = { id: "s" + String(s.order || n + 1).padStart(2, "0"), type: s.type, title: stepTitle(s.title, l.title), repeat: !!s.is_repeat };
      if (s.body != null) {
        o.body = dropBrand(s.body); o.body_easy = dropBrand(s.body_easy || s.body);
        o.sentences = (s.sentences || []).map(dropBrand).filter(Boolean);
        o.sentences_easy = (s.sentences_easy || s.sentences || []).map(dropBrand).filter(Boolean);
      }
      if (s.audio) {
        let c = clipOf[s.audio.file];
        if (!c) {
          const owner = s.audio.file.split("/")[1].slice(0, 4);
          const rel = `clinix/${dir}/audio/${owner}/${path.basename(s.audio.file).replace(/\.mp3$/i, ".mp4")}`;
          const dst = path.join(ROOT, rel), inFile = pack.find(s.audio.file);
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          ffmpeg(["-y", "-i", inFile, "-map_metadata", "-1", "-ac", "1", "-ar", "22050", "-c:a", "aac", "-b:a", KBPS[mod], "-movflags", "+faststart", dst]);
          const pk = peaksOf(inFile);
          const key = creditKey(s.audio.source_attribution || s.audio.source, mod);
          if (!key) throw new Error("no credit for " + s.audio.file);
          c = clipOf[s.audio.file] = { rel, dur: pk.duration, peaks: pk.peaks, credit: key, looped: !!s.audio.looped_for_practice, raw: s.audio };
        }
        used.add(c.credit);
        index.credits[c.credit] = CREDITS[c.credit];
        o.cue = dropBrand(s.cue); o.cue_easy = dropBrand(s.cue_easy || s.cue);
        o.listen_for = s.listen_for; o.listen_for_easy = s.listen_for_easy || s.listen_for;
        const kind = /extra/i.test(l.category || "") || /opening snap only/i.test(s.title) ? "extra" : "murmur";
        o.audio = { src: c.rel, dur: c.dur, peaks: c.peaks, markers: cleanMarkers(s.audio.markers, c.dur, kind), credit: c.credit, looped: c.looped };
        if (!s.is_repeat) audioSecs += c.dur;
        if (s.type === "question") Object.assign(o, { answer: s.answer, recorded_at: s.recorded_at || null, answer_lesson: s.answer_lesson_id, options: s.options });
        if (s.type === "audio" && DRILL.test(l.id)) {
          const comparison = o.audio.markers.some((m) => /recording starts/i.test(m.label)) || /^compare/i.test(s.title);
          if (!comparison && !/opening snap only/i.test(s.title)) index.clips.push({ lesson: l.id, src: c.rel, dur: c.dur, step: o.id });
        }
      }
      steps.push(o);
    });
    const sh = SHORT[l.id] || [l.code, l.title];
    const lesson = fixLesson(undash({
      id: l.id, code: l.code, title: l.title, short: sh[0], name: sh[1], category: l.category,
      timing: clean(l.timing), pitch: clean(l.pitch), character: clean(l.character), best_site: clean(l.best_site),
      position: clean(l.position), stethoscope: clean(l.stethoscope), radiates_to: clean(l.radiates_to),
      maneuvers: (l.maneuvers || []).filter((m) => !NS.test(m)),
      causes: l.causes || [], compare_with: clean(l.compare_with),
      key_points: l.key_points || [], key_points_easy: l.key_points_easy || l.key_points || [],
      listen_for: clean(l.listen_for),
      steps, quiz: pack.quiz[l.id] || []
    }));
    fs.writeFileSync(path.join(ROOT, "clinix", dir, "lessons", l.id + ".json"), JSON.stringify(lesson, null, 1) + "\n");
    index.lessons.push({
      id: l.id, code: l.code, title: lesson.title, short: lesson.short, name: lesson.name, category: lesson.category,
      timing: lesson.timing, best_site: lesson.best_site, listen_for: lesson.listen_for,
      core: steps.filter((s) => !s.repeat).length, full: steps.length,
      clips: steps.filter((s) => s.audio && !s.repeat).length, quiz: lesson.quiz.length,
      mins: Math.max(2, Math.round((audioSecs + steps.filter((s) => !s.repeat && s.body).length * 22) / 60))
    });
  }
  for (const mod of Object.keys(idx)) {
    fs.writeFileSync(path.join(ROOT, "clinix", COURSE_DIR[mod], "index.json"), JSON.stringify(idx[mod], null, 1) + "\n");
    console.log(COURSE_DIR[mod], "lessons", idx[mod].lessons.length, "drill clips", idx[mod].clips.length, "credits", Object.keys(idx[mod].credits).join(","));
  }
  console.log("clips", Object.keys(clipOf).length);
}

function main() {
  const held = process.argv[2] === "--held";
  const dirs = process.argv.slice(held ? 3 : 2);
  if (!dirs.length || dirs.some((d) => !fs.existsSync(path.join(d, "lessons.json")))) {
    console.error("usage: node tools/clinix-ausc-pack.mjs [--held] <auscultation-interactive-assets folder> [<second part> ...]");
    process.exit(2);
  }
  const pack = loadPack(dirs);
  if (held) {
    const seen = new Set();
    for (const l of pack.lessons) for (const s of l.steps) {
      if (!s.audio || seen.has(s.audio.file)) continue;
      seen.add(s.audio.file);
      const k = creditKey(s.audio.source_attribution || s.audio.source, l.module);
      if (k && !CREDITS[k].ok) console.log(`clinix/${COURSE_DIR[l.module]}/audio/${s.audio.file.split("/")[1].slice(0, 4)}/${path.basename(s.audio.file).replace(/\.mp3$/i, ".mp4")}\t${k}`);
    }
    return;
  }
  build(pack);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
