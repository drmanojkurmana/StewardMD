#!/usr/bin/env node
/* tools/clinix-heart-pack.mjs - builds CliniX "Heart sounds" (clinix/heart-sounds/) from the owner's asset pack.
 *
 *   node tools/clinix-heart-pack.mjs /path/to/heart-sounds-interactive-assets
 *
 * Input: the unpacked pack the owner supplied on 2026-12-16 (lessons.json, quiz.json, glossary.json and one folder per
 * lesson with audio/*.mp3). Its text is used as data only.
 *
 * Output (all committed, the app reads them at runtime):
 *   clinix/heart-sounds/index.json            lesson list, glossary, the drill clip list
 *   clinix/heart-sounds/lessons/<id>.json     one lesson: steps (easy + original wording) and its MCQs
 *   clinix/heart-sounds/audio/<id>/<clip>.mp4 every heart-sound clip: AAC audio only (no picture) in an MP4 file, mono 40 kbps, 22 kHz.
 *                                            .mp4 and not .m4a so the existing signed-in media path (remote-media.js, the bank's
 *                                            signed URLs, tools/upload-app-media.mjs) carries it unchanged.
 *
 * What it changes on the way, and why:
 *   - Audio: the pack's MP3s are 128 kbps STEREO with two identical channels (checked: the L-R difference is ~-63 dB).
 *     Mono AAC 40 kbps at 22 kHz keeps every heart-sound frequency (heart sounds and murmurs sit well below 2 kHz;
 *     22 kHz keeps everything up to 11 kHz), so the whole course is ~8 MB instead of 25 MB. Pitch, speed and timing are
 *     untouched.
 *   - Waveform: the pack's 160 peaks per clip are too coarse to see a single beat. The waveform is recomputed from the
 *     audio at 80 points a second, so every S1, S2 and murmur is visible and the playhead lines up with what is heard.
 *   - Markers: a marker past the end of its clip is dropped (the pack has a few), and "Second sound starts here" is kept
 *     only where a second recording really starts later in the clip (the early ones mark the clip's own start). Labels say
 *     what starts ("Murmur starts about here", "Extra sound starts about here", "Aortic stenosis recording starts here"):
 *     the pack's "Abnormal" would call the innocent murmur abnormal, and "Second sound" reads as S2.
 *   - The closing review step's original wording names a commercial programme; that sentence is removed (no third-party
 *     names on screen). Fields reading "Not specified in narration" become null so the app simply leaves them out.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "clinix", "heart-sounds");
const PEAKS_PER_SEC = 80;
const LEVELS = "0123456789abcdefghijklmnopqrstuvwxyz";   // one character per point, 36 levels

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
const clean = (v) => (v == null || NS.test(String(v)) ? null : v);
// App text uses no dash as punctuation (owner rule). " - " becomes ": ", or ", " where the left side already has a colon.
export function undash(v) {
  if (typeof v === "string") return v.replace(/\s+[-\u2013\u2014]\s+/g, (m, off, str) => (str.slice(0, off).indexOf(":") >= 0 ? ", " : ": "));
  if (Array.isArray(v)) return v.map(undash);
  if (v && typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v)) o[k] = k === "src" || k === "peaks" ? v[k] : undash(v[k]);
    return o;
  }
  return v;
}
const dropBrand = (s) => String(s || "").replace(/[^.]*\bHeart Songs\b[^.]*\.\s*/gi, "").trim();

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
    else if (second) label = "Aortic stenosis recording starts here";
    out.push({ at: +m.at_sec.toFixed(2), label, approx: !!m.approx });
  }
  return out;
}

function main() {
  const src = process.argv[2];
  if (!src || !fs.existsSync(path.join(src, "lessons.json"))) {
    console.error("usage: node tools/clinix-heart-pack.mjs <unpacked heart-sounds-interactive-assets folder>");
    process.exit(2);
  }
  const L = JSON.parse(fs.readFileSync(path.join(src, "lessons.json"), "utf8"));
  const Q = JSON.parse(fs.readFileSync(path.join(src, "quiz.json"), "utf8"));
  const G = JSON.parse(fs.readFileSync(path.join(src, "glossary.json"), "utf8"));
  fs.mkdirSync(path.join(OUT, "lessons"), { recursive: true });

  const index = { v: 1, built: new Date().toISOString().slice(0, 10), lessons: [], glossary: G.map((g) => ({ term: g.term, meaning: g.meaning })), clips: [] };
  for (const l of L.lessons) {
    const steps = [];
    let audioSecs = 0;
    for (const s of l.steps) {
      const o = { id: s.id, type: s.type, title: s.title, repeat: !!s.is_repeat };
      if (s.body != null) {
        o.body = dropBrand(s.body); o.body_easy = dropBrand(s.body_easy || s.body);
        o.sentences = (s.sentences || []).map(dropBrand).filter(Boolean);
        o.sentences_easy = (s.sentences_easy || []).map(dropBrand).filter(Boolean);
      }
      if (s.audio) {
        const name = path.basename(s.audio.file).replace(/\.mp3$/i, ".mp4");
        const rel = `clinix/heart-sounds/audio/${l.id}/${name}`;
        const dst = path.join(ROOT, rel);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        const inFile = path.join(src, s.audio.file);
        if (!fs.existsSync(dst)) ffmpeg(["-y", "-i", inFile, "-map_metadata", "-1", "-ac", "1", "-ar", "22050", "-c:a", "aac", "-b:a", "40k", "-movflags", "+faststart", dst]);
        const pk = peaksOf(inFile);
        o.cue = s.cue; o.cue_easy = s.cue_easy || s.cue;
        o.listen_for = s.listen_for; o.listen_for_easy = s.listen_for_easy || s.listen_for;
        const kind = /^extra/i.test(l.category || "") || /opening snap only/i.test(s.title) ? "extra" : "murmur";
        o.audio = { src: rel, dur: pk.duration, peaks: pk.peaks, markers: cleanMarkers(s.audio.markers, pk.duration, kind) };
        if (!s.is_repeat) audioSecs += pk.duration;
        if (s.type === "question") Object.assign(o, { answer: s.answer, recorded_at: s.recorded_at, answer_lesson: s.answer_lesson_id, options: s.options });
        // Drill pool ("Name the sound" and "Time the sound"): every lesson clip of one finding. Not the comparison clip
        // (two findings in one clip) and not the opening-snap-only clip (part of mitral stenosis, but not the murmur).
        if (s.type === "audio" && l.id !== "hs09") {
          const comparison = o.audio.markers.some((m) => /recording starts/i.test(m.label)) || /^compare/i.test(s.title);
          if (!comparison && !/opening snap only/i.test(s.title)) index.clips.push({ lesson: l.id, src: rel, dur: pk.duration, step: s.id });
        }
      }
      steps.push(o);
    }
    const lesson = undash({
      id: l.id, code: l.code, title: l.title, short: l.short_name || l.code, category: l.category,
      timing: clean(l.timing), pitch: clean(l.pitch), character: clean(l.character), best_site: clean(l.best_site),
      position: clean(l.position), stethoscope: clean(l.stethoscope), radiates_to: clean(l.radiates_to),
      maneuvers: (l.maneuvers || []).filter((m) => !NS.test(m)),
      key_points: l.key_points || [], key_points_easy: l.key_points_easy || l.key_points || [],
      listen_for: l.listen_for || null,
      steps, quiz: (Q.lessons && Q.lessons[l.id]) || []
    });
    fs.writeFileSync(path.join(OUT, "lessons", l.id + ".json"), JSON.stringify(lesson, null, 1) + "\n");
    index.lessons.push({
      id: l.id, code: l.code, title: lesson.title, short: lesson.short, category: lesson.category,
      timing: lesson.timing, best_site: lesson.best_site, listen_for: lesson.listen_for,
      core: steps.filter((s) => !s.repeat).length, full: steps.length,
      clips: steps.filter((s) => s.audio && !s.repeat).length, quiz: lesson.quiz.length,
      mins: Math.max(2, Math.round((audioSecs + steps.filter((s) => !s.repeat && s.body).length * 25) / 60))
    });
  }
  index.glossary = undash(index.glossary);
  fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index, null, 1) + "\n");
  console.log("lessons", index.lessons.length, "drill clips", index.clips.length);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
