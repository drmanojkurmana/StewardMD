#!/usr/bin/env node
/* tools/clinix-lung-pack.mjs - builds CliniX "Lung sounds" (clinix/lung-sounds/) from the owner's asset pack.
 *
 *   node tools/clinix-lung-pack.mjs /path/to/respiratory-sounds-interactive-assets
 *
 * Input: the unpacked pack the owner supplied on 2026-12-16 (lessons.json, quiz.json, glossary.json,
 * SOURCES_AND_LICENSES.txt and one folder per lesson with audio/*.mp3). Its text is used as data only.
 *
 * Output, in the same shape as clinix/heart-sounds/ so one engine (clinix-sounds.js) runs both courses:
 *   clinix/lung-sounds/index.json             lesson list, glossary, drill clips, credits for every source
 *   clinix/lung-sounds/lessons/<id>.json      one lesson: steps, its 2 MCQs from quiz.json, each clip's credit key
 *   clinix/lung-sounds/audio/<id>/<clip>.mp4  AAC audio only, mono 48 kbps 22 kHz (wheeze and fine crackles have energy
 *                                            up to ~2 kHz; 22 kHz keeps everything to 11 kHz). MP4 so the signed-in
 *                                            media path carries it unchanged, as for heart sounds.
 *
 * What it changes on the way:
 *   - Waveform recomputed from the audio at 80 points a second (the pack's 160 points per clip cannot show a breath).
 *   - Step titles "Wheeze - listen 2" become "Listen 2" (the lesson title is already on screen).
 *   - No dash as punctuation in app text (owner rule): " - " becomes ": ".
 *   - The review lesson's answer steps are folded into their question, so the app can show the answer under it.
 *   - Every clip carries its source as a credit key; index.json has each source's credit, licence and page, shown
 *     behind the small attribution line. Sources whose licence the pack says to confirm before a paid release are
 *     marked ok:false, and listed by `node tools/clinix-lung-pack.mjs --held <pack>` so nobody uploads them by mistake.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ffmpeg, peaksOf, undash } from "./clinix-heart-pack.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "clinix", "lung-sounds");

// Short badge and the name used in drills, per lesson (labels only; no clinical content).
const SHORT = { rs01: ["VES", "Vesicular"], rs02: ["BV", "Bronchovesicular"], rs03: ["BR", "Bronchial"], rs04: ["DIM", "Diminished or harsh"],
  rs05: ["WHZ", "Wheeze"], rs06: ["RHO", "Rhonchi"], rs07: ["FC", "Fine crackles"], rs08: ["CC", "Coarse crackles"], rs09: ["STR", "Stridor"],
  rs10: ["RUB", "Pleural rub"], rs11: ["VR", "Voice sounds"], rs12: ["MIX", "Conditions"], rs13: ["Test", "Review"] };

// Each source in SOURCES_AND_LICENSES.txt. ok:false = the pack says to confirm permission (or names no author).
export const CREDITS = {
  hls: { cr: "Torabi, Shirani and Reilly, McMaster University, HLS-CMDS dataset. Cut, noise-reduced and levelled", li: "CC BY 4.0", u: "https://zenodo.org/records/15376628", ok: true },
  simtech: { cr: "theSimTech Clinical Audio Database", li: "Free for medical simulation and teaching", u: "https://www.thesimtech.org/av-stimuli/audio/", ok: true },
  mediscuss: { cr: "MEDiscuss Respiratory Auscultation, Prof. Shashikiran Umakanth, Manipal", li: "", u: "https://mediscuss.org/respiratory-auscultation/", ok: false },
  ems: { cr: "EMSUK Learning", li: "", u: "https://www.emsuklearning.co.uk/breathing-sounds/", ok: false },
  wiki: { cr: "Wikimedia Commons contributor", li: "Free licence, author not recorded in the pack", u: "", ok: false }
};
export function creditKey(source) {
  const s = String(source || "");
  if (/^HLS-CMDS/i.test(s)) return "hls";
  if (/^theSimTech/i.test(s)) return "simtech";
  if (/^MEDiscuss/i.test(s)) return "mediscuss";
  if (/^EMSUK/i.test(s)) return "ems";
  if (/^Wikimedia/i.test(s)) return "wiki";
  return null;
}
export function stepTitle(t) { return String(t || "").replace(/^.*\s-\s(listen \d+)$/i, (m, x) => x.charAt(0).toUpperCase() + x.slice(1)); }
const answerText = (s) => (s.sentences_easy || s.sentences || []).filter((x) => !/^correct answer/i.test(x)).join(" ");

function main() {
  const held = process.argv[2] === "--held";
  const src = process.argv[held ? 3 : 2];
  if (!src || !fs.existsSync(path.join(src, "lessons.json"))) {
    console.error("usage: node tools/clinix-lung-pack.mjs [--held] <unpacked respiratory-sounds-interactive-assets folder>");
    process.exit(2);
  }
  const L = JSON.parse(fs.readFileSync(path.join(src, "lessons.json"), "utf8"));
  const Q = JSON.parse(fs.readFileSync(path.join(src, "quiz.json"), "utf8"));
  const G = JSON.parse(fs.readFileSync(path.join(src, "glossary.json"), "utf8"));
  if (held) {
    for (const l of L.lessons) for (const s of l.steps) if (s.audio && s.audio.source && !CREDITS[creditKey(s.audio.source)].ok) {
      console.log(`clinix/lung-sounds/audio/${l.id}/${path.basename(s.audio.file).replace(/\.mp3$/i, ".mp4")}\t${creditKey(s.audio.source)}`);
    }
    return;
  }
  fs.mkdirSync(path.join(OUT, "lessons"), { recursive: true });
  const quizOf = {};
  for (const q of Q) quizOf[q.lesson_id] = q.questions || [];
  const clipOf = {};   // pack file -> { rel, dur, peaks, credit }, so the review reuses each lesson's clip

  const index = { v: 1, built: new Date().toISOString().slice(0, 10), lessons: [], glossary: undash(G.map((g) => ({ term: g.term, meaning: g.meaning }))), clips: [], credits: {} };
  for (const k of Object.keys(CREDITS)) { const c = CREDITS[k]; index.credits[k] = { cr: c.cr, li: c.li, u: c.u, ok: c.ok }; }
  for (const l of L.lessons) {
    const steps = [];
    let audioSecs = 0;
    l.steps.forEach((s, n) => {
      if (s.type === "answer") {   // fold into the question before it
        const q = steps[steps.length - 1];
        if (q && q.type === "question") q.explain = answerText(s);
        return;
      }
      const o = { id: "s" + String(s.order || n + 1).padStart(2, "0"), type: s.type, title: stepTitle(s.title), repeat: !!s.is_repeat };
      if (s.body != null) {
        o.body = s.body; o.body_easy = s.body_easy || s.body;
        o.sentences = s.sentences || []; o.sentences_easy = s.sentences_easy || s.sentences || [];
      }
      if (s.audio) {
        let c = clipOf[s.audio.file];
        if (!c) {
          const owner = s.audio.file.split("/")[0].slice(0, 4);
          const rel = `clinix/lung-sounds/audio/${owner}/${path.basename(s.audio.file).replace(/\.mp3$/i, ".mp4")}`;
          const dst = path.join(ROOT, rel), inFile = path.join(src, s.audio.file);
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          if (!fs.existsSync(dst)) ffmpeg(["-y", "-i", inFile, "-map_metadata", "-1", "-ac", "1", "-ar", "22050", "-c:a", "aac", "-b:a", "48k", "-movflags", "+faststart", dst]);
          const pk = peaksOf(inFile);
          c = clipOf[s.audio.file] = { rel, dur: pk.duration, peaks: pk.peaks, credit: creditKey(s.audio.source), looped: !!s.audio.looped_for_practice };
        }
        o.cue = s.cue; o.cue_easy = s.cue_easy || s.cue;
        o.listen_for = s.listen_for; o.listen_for_easy = s.listen_for_easy || s.listen_for;
        o.audio = { src: c.rel, dur: c.dur, peaks: c.peaks, markers: [], credit: c.credit, looped: c.looped };
        audioSecs += c.dur;
        if (s.type === "question") Object.assign(o, { answer: s.answer, answer_lesson: s.answer_lesson_id, options: s.options });
        // Drill pool: one finding per clip. Not the voice sounds (RS11) or the mixed conditions (RS12).
        if (s.type === "audio" && /^rs(0\d|10)$/.test(l.id)) index.clips.push({ lesson: l.id, src: c.rel, dur: c.dur, step: o.id });
      }
      steps.push(o);
    });
    const sh = SHORT[l.id] || [l.code, l.title];
    const lesson = undash({
      id: l.id, code: l.code, title: l.title, short: sh[0], name: sh[1], category: l.category,
      timing: l.timing || null, pitch: l.pitch || null, best_site: l.best_site || null,
      causes: l.causes || [], compare_with: l.compare_with || null,
      key_points: l.key_points || [], key_points_easy: l.key_points_easy || l.key_points || [],
      listen_for: l.listen_for || null,
      steps, quiz: quizOf[l.id] || []
    });
    fs.writeFileSync(path.join(OUT, "lessons", l.id + ".json"), JSON.stringify(lesson, null, 1) + "\n");
    index.lessons.push({
      id: l.id, code: l.code, title: lesson.title, short: lesson.short, name: lesson.name, category: lesson.category,
      timing: lesson.timing, best_site: lesson.best_site, listen_for: lesson.listen_for,
      core: steps.length, full: steps.length, clips: steps.filter((s) => s.audio).length, quiz: lesson.quiz.length,
      mins: Math.max(2, Math.round((audioSecs + steps.filter((s) => s.body).length * 20) / 60))
    });
  }
  fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index, null, 1) + "\n");
  console.log("lessons", index.lessons.length, "drill clips", index.clips.length, "clips", Object.keys(clipOf).length);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
