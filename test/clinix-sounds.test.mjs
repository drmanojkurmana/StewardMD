/* test/clinix-sounds.test.mjs - CliniX Heart sounds and Lung sounds (clinix-sounds.js + the two packs).
 * 1. The packs: every lesson, clip, quiz and glossary entry the engine reads is there and well formed; no dash,
 *    brand or source name in learner text; the listening tests and drills point at real lessons; credits recorded.
 * 2. The pure helpers: peaks, spaced review, rounds, glossary matching.
 * 3. Every screen and every button of both courses, driven through render()/act() with a stub screens context,
 *    so a broken path throws here and not on a phone. (Layout is checked in test/run-clinix-sounds-ui.mjs.)
 * 4. The wiring: flags, store keys wiped on sign-out, screens routing, hosting (bundle prefix, server route, upload, build).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const json = (p) => JSON.parse(read(p));
const COURSES = [
  { id: "heart", dir: "clinix/heart-sounds", pre: "hs", lessons: ["hs01", "hs02", "hs03", "hs04", "hs05", "hs06", "hs07", "hs08", "hs10", "hs11", "hs12", "hs13", "hs14", "hs15", "hs16", "hs09"], test: "hs09", testQ: 7 },
  { id: "lung", dir: "clinix/lung-sounds", pre: "rs", lessons: ["rs01", "rs02", "rs03", "rs04", "rs05", "rs06", "rs07", "rs08", "rs09", "rs10", "rs11", "rs12", "rs13"], test: "rs13", testQ: 10 }
];
const BAD_TEXT = /[–—]|\s-\s|gemini|heart songs/i;

/* ---------- 1. the packs ---------- */
for (const c of COURSES) {
  test(`${c.id}: index lists every lesson with its counts`, () => {
    const ix = json(`${c.dir}/index.json`);
    assert.deepEqual(ix.lessons.map((l) => l.id), c.lessons);
    for (const l of ix.lessons) {
      const L = json(`${c.dir}/lessons/${l.id}.json`);
      assert.equal(L.id, l.id);
      assert.ok(l.title && l.short, l.id + " title and short");
      assert.equal(l.quiz, L.quiz.length, l.id + " quiz count");
      assert.equal(l.core, L.steps.filter((s) => !s.repeat).length, l.id + " core steps");
      assert.ok(l.mins >= 2, l.id + " minutes");
    }
    assert.ok(ix.glossary.length >= 10, "glossary");
    for (const g of ix.glossary) assert.ok(g.term && g.meaning, "glossary entry");
  });

  test(`${c.id}: every clip exists, is AAC in .mp4, has peaks for its length`, () => {
    let n = 0;
    for (const id of c.lessons) {
      const L = json(`${c.dir}/lessons/${id}.json`);
      for (const s of L.steps) {
        if (!s.audio) continue;
        n++;
        assert.match(s.audio.src, new RegExp(`^${c.dir}/audio/${c.pre}\\d{2}/[a-z0-9_-]{2,80}\\.mp4$`), s.audio.src);
        const f = path.join(ROOT, s.audio.src);
        assert.ok(fs.existsSync(f), "missing " + s.audio.src);
        const head = fs.readFileSync(f).subarray(4, 8).toString("latin1");
        assert.equal(head, "ftyp", s.audio.src + " is an mp4 container");
        assert.ok(s.audio.dur > 1 && s.audio.dur < 120, s.audio.src + " duration");
        assert.ok(Math.abs(s.audio.peaks.length - s.audio.dur * 80) < 160, s.audio.src + " peaks at 80 a second");
        assert.match(s.audio.peaks, /^[0-9a-z]+$/, "peaks are base-36 digits");
        for (const m of s.audio.markers || []) assert.ok(m.at >= 0 && m.at <= s.audio.dur && m.label, "marker inside the clip");
      }
    }
    assert.ok(n >= (c.id === "heart" ? 70 : 35), "clips: " + n);
  });

  test(`${c.id}: learner text has no dashes, no source or brand names`, () => {
    for (const id of c.lessons) {
      const raw = read(`${c.dir}/lessons/${id}.json`);
      const L = JSON.parse(raw);
      const text = JSON.stringify({ ...L, steps: L.steps.map((s) => ({ ...s, audio: s.audio && { markers: s.audio.markers } })) });
      assert.doesNotMatch(text, BAD_TEXT, id);
    }
    assert.doesNotMatch(JSON.stringify(json(`${c.dir}/index.json`).glossary), BAD_TEXT);
  });

  test(`${c.id}: lesson MCQs are well formed`, () => {
    for (const id of c.lessons) {
      for (const q of json(`${c.dir}/lessons/${id}.json`).quiz) {
        assert.ok(q.question && q.options.length >= 2 && q.explanation, id + " question");
        assert.ok(q.answer_index >= 0 && q.answer_index < q.options.length, id + " answer index");
      }
    }
  });

  test(`${c.id}: the listening test names real lessons and offers the answer`, () => {
    const L = json(`${c.dir}/lessons/${c.test}.json`);
    const qs = L.steps.filter((s) => s.type === "question");
    assert.equal(qs.length, c.testQ);
    for (const q of qs) {
      assert.ok(q.audio && q.answer, q.id);
      assert.ok(q.options.includes(q.answer), q.id + " answer among the options");
      assert.ok(c.lessons.includes(q.answer_lesson) && q.answer_lesson !== c.test, q.id + " answer lesson " + q.answer_lesson);
    }
  });

  test(`${c.id}: drill clips are single-finding lesson clips`, () => {
    const ix = json(`${c.dir}/index.json`);
    assert.ok(ix.clips.length >= 30);
    for (const x of ix.clips) {
      assert.notEqual(x.lesson, c.test);
      const st = json(`${c.dir}/lessons/${x.lesson}.json`).steps.find((s) => s.id === x.step);
      assert.ok(st && st.audio && st.audio.src === x.src, x.src);
    }
  });
}

for (const c of COURSES) test(`${c.id}: every clip names a recorded source, and the sources that need permission are marked`, () => {
  const ix = json(`${c.dir}/index.json`);
  const used = new Set();
  for (const id of c.lessons) for (const s of json(`${c.dir}/lessons/${id}.json`).steps) if (s.audio) {
    assert.ok(ix.credits[s.audio.credit], id + " " + s.id + " credit " + s.audio.credit);
    used.add(s.audio.credit);
  }
  assert.deepEqual([...used].sort(), Object.keys(ix.credits).sort(), "every listed source is used");
  for (const k of used) assert.ok(ix.credits[k].cr, k + " has a name");
  assert.equal(ix.credits.hls.li, "CC BY 4.0");
  assert.equal(ix.credits.hls.ok, true);
  const held = c.id === "lung" ? ["mediscuss", "ems", "wiki"] : ["uw", "vet", "pcs"];
  for (const k of held) assert.equal(ix.credits[k].ok, false, k + " needs permission or an author before paid release");
  assert.doesNotMatch(JSON.stringify(ix.credits), /heart songs|gemini/i);
});

test("both: the lesson order is the pack's (HS01 first, the HS09 review last; RS01 to RS13)", () => {
  assert.deepEqual(json("clinix/heart-sounds/index.json").lessons.map((l) => l.id), COURSES[0].lessons);
  const h = json("clinix/heart-sounds/lessons/hs02.json");
  assert.ok(h.steps.some((s) => !s.repeat && /^more patients/i.test(s.title)), "HS02 core ends with more patients");
});

/* ---------- 2. pure helpers ---------- */
globalThis.window = globalThis;
await import(path.join(ROOT, "clinix-sounds.js"));
const SND = globalThis.SMD_CLINIX_SOUNDS;
const P = SND._pure;

test("decodePeaks maps base-36 digits to 0..1", () => {
  assert.deepEqual(P.decodePeaks("0z"), [0, 1]);
  assert.equal(P.decodePeaks("").length, 0);
});
test("fmt shows m:ss", () => { assert.equal(P.fmt(0), "0:00"); assert.equal(P.fmt(75.9), "1:15"); });
test("spaced review: a pass moves to the next gap, a poor score starts again tomorrow", () => {
  assert.deepEqual(P.nextReview(null, 3, 3, 100), [0, 101]);
  assert.deepEqual(P.nextReview([0, 101], 3, 3, 101), [1, 104]);
  assert.deepEqual(P.nextReview([3, 120], 1, 3, 120), [0, 121]);
  assert.deepEqual(P.nextReview([4, 150], 2, 2, 150), [4, 180]);
  assert.deepEqual(P.dueList({ rev: { a: [0, 5], b: [0, 9] } }, ["a", "b", "c"], 6), ["a"]);
});
test("pickRound: different lessons first, no clip twice", () => {
  const clips = [];
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) clips.push({ lesson: "L" + i, src: i + "-" + k });
  let s = 1; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const r = P.pickRound(clips, 5, rnd);
  assert.equal(r.length, 5);
  assert.equal(new Set(r.map((x) => x.src)).size, 5);
  assert.equal(new Set(r.slice(0, 4).map((x) => x.lesson)).size, 4);
});
test("glossary words in running text are found, longest first", () => {
  const g = json("clinix/heart-sounds/index.json").glossary;
  const re = P.termRe(g);
  assert.ok(re.test("A holosystolic murmur at the apex"));
  assert.ok(P.termFor(g, "murmur"));
});
test("courseOf routes screen keys", () => {
  assert.equal(P.courseOf("hsl").id, "heart");
  assert.equal(P.courseOf("rsd").id, "lung");
  assert.equal(P.courseOf("home"), null);
});
test("time drill answers come from each lesson's own timing line", () => {
  const C = SND.COURSES;
  for (const [id, w] of Object.entries(C.heart.whenOf)) {
    const t = json(`clinix/heart-sounds/lessons/${id}.json`).timing.toLowerCase();
    assert.ok(w === "sys" ? /systol/.test(t) : /diastol/.test(t), id + " " + t);
  }
  const want = { in: /inspir/, out: /expir/, both: /both|inspiration and expiration|in and out/ };
  for (const [id, w] of Object.entries(C.lung.whenOf)) {
    const t = json(`clinix/lung-sounds/lessons/${id}.json`).timing.toLowerCase();
    assert.match(t, want[w], id + " " + t);
  }
});
test("site maps cover the lessons with a single listening place", () => {
  for (const id of ["hs01", "hs02", "hs03", "hs04", "hs05", "hs06", "hs07", "hs08", "hs10", "hs11", "hs12", "hs13", "hs14", "hs15", "hs16"]) assert.ok(P.HEART_SITE[id], id);
  for (const id of ["rs01", "rs02", "rs03", "rs04", "rs05", "rs06", "rs07", "rs08", "rs09", "rs10"]) assert.ok(P.LUNG_SITE[id], id);
});

/* ---------- 3. every screen and button, with a stub context ---------- */
globalThis.localStorage = (() => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; })();
globalThis.fetch = async (u) => {
  const p = path.join(ROOT, decodeURI(String(u)).replace(/^\//, "").replace(/\?.*$/, ""));
  if (!fs.existsSync(p)) return { ok: false, status: 404 };
  const t = fs.readFileSync(p, "utf8");
  return { ok: true, status: 200, json: async () => JSON.parse(t) };
};
// A stand-in audio element: records what was asked of it.
globalThis.Audio = class { constructor() { this.attrs = {}; this.currentTime = 0; this.paused = true; }
  addEventListener() {} setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k] || null; }
  play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } };
globalThis.SMD_CLINIX_FLAGS = { bool: (k) => k === "smd_clinix_heartsounds" || k === "smd_clinix_lungsounds" };
globalThis.SMD_ATTRIB = { link: (o) => '<button class="smd-attrib" data-x="' + (o.audio ? "Sound" : "Image") + '">Sound attribution and license</button>' };

function harness() {
  const stack = ["home"], host = { innerHTML: "", querySelectorAll: () => [] };
  const ctx = {
    ic: (n) => '<span class="material-symbols-rounded">' + n + "</span>",
    esc: (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    header: (t, sub) => "<header><h1>" + t + "</h1>" + (sub ? "<p>" + sub + "</p>" : "") + "</header>",
    row: (a, i, t, s) => '<button data-act="' + a + '">' + t + " " + s + "</button>",
    top: () => stack[stack.length - 1],
    go: (k) => { if (stack[stack.length - 1] !== k) stack.push(k); SND.render(k, host, ctx); },
    back: () => { stack.pop(); SND.render(stack[stack.length - 1], host, ctx); },
    toScreen: (k) => { const i = stack.lastIndexOf(k); if (i < 0) stack.push(k); else stack.length = i + 1; SND.render(k, host, ctx); },
    repaint: () => SND.render(stack[stack.length - 1], host, ctx),
    toast: () => {}, haptic: () => {}, celebrate: () => true, note: () => {},
    prepOn: () => true, openPrep: () => true
  };
  return { stack, host, ctx };
}
const settle = () => new Promise((r) => setTimeout(r, 30));
// A minimal element: the engine only reads data-* attributes from the button it is given.
const btn = (attrs) => ({ getAttribute: (k) => (k in attrs ? String(attrs[k]) : null) });
const acts = (html) => [...html.matchAll(/data-act="(cx-snd-[a-z-]+)"((?:\s+data-[a-z]+="[^"]*")*)/g)].map((m) => {
  const a = { act: m[1] };
  for (const d of m[2].matchAll(/data-([a-z]+)="([^"]*)"/g)) a[d[1]] = d[2];
  return a;
});
function noBadText(html, where) {
  const text = html.replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(text, BAD_TEXT, where);
  assert.doesNotMatch(text, /undefined|NaN|\[object/, where + ": " + (text.match(/.{0,40}(undefined|NaN|\[object).{0,40}/) || [""])[0]);
}

for (const c of COURSES) {
  test(`${c.id}: course home, every lesson start to finish, quiz, test, drills, compare, glossary`, async () => {
    SND._reset(); localStorage.removeItem(SND.COURSES[c.id].key);
    const { stack, host, ctx } = harness();
    SND.open(c.id, ctx);
    await settle(); ctx.repaint();
    assert.equal(stack.at(-1), c.pre);
    noBadText(host.innerHTML, c.id + " home");
    assert.match(host.innerHTML, /Listening test/);
    assert.ok(acts(host.innerHTML).some((a) => a.act === "cx-snd-open"), "lesson rows");

    for (const id of c.lessons.filter((x) => x !== c.test)) {
      SND.act("cx-snd-open", btn({ "data-id": id }), ctx);
      await settle(); ctx.repaint();
      assert.equal(stack.at(-1), c.pre + "l");
      let guard = 0;
      while (/data-act="cx-snd-next"/.test(host.innerHTML) && !/What to remember<\/span>/.test(host.innerHTML) && guard++ < 40) {
        noBadText(host.innerHTML, id + " step");
        SND.act("cx-snd-next", btn({}), ctx);
      }
      SND.act("cx-snd-next", btn({}), ctx);
      noBadText(host.innerHTML, id + " summary");
      assert.match(host.innerHTML, /What to remember/, id + " summary");
      if (P.HEART_SITE[id] || P.LUNG_SITE[id]) assert.match(host.innerHTML, /cxhs-dg/, id + " drawing");
      if (c.id === "lung") assert.match(host.innerHTML, /Sound attribution and license|cxhs-kp/, id);
      SND.act("cx-snd-quiz", btn({}), ctx);
      const L = json(`${c.dir}/lessons/${id}.json`);
      for (let q = 0; q < L.quiz.length; q++) {
        SND.act("cx-snd-pick", btn({ "data-i": L.quiz[q].answer_index }), ctx);
        assert.match(host.innerHTML, /Correct/, id + " q" + q);
        noBadText(host.innerHTML, id + " quiz");
        SND.act("cx-snd-qnext", btn({}), ctx);
      }
      noBadText(host.innerHTML, id + " done");
      assert.ok(SND.store(c.id).done[id], id + " recorded as done");
      assert.ok(SND.store(c.id).rev[id], id + " has a review date");
      ctx.toScreen(c.pre);
    }
    assert.match(host.innerHTML, /Every lesson done/);

    // The listening test: answer every question right.
    SND.act("cx-snd-open", btn({ "data-id": c.test }), ctx);
    await settle(); ctx.repaint();
    const T = json(`${c.dir}/lessons/${c.test}.json`);
    let right = 0;
    for (let g = 0; g < 40; g++) {
      const h = host.innerHTML;
      const pick = acts(h).filter((a) => a.act === "cx-snd-tpick");
      if (pick.length) {
        const q = T.steps.filter((s) => s.type === "question").find((s) => h.includes('data-step="' + s.id + '"'));
        SND.act("cx-snd-tpick", btn({ "data-i": q.options.indexOf(q.answer) }), ctx);
        assert.match(host.innerHTML, /Correct/);
        right++;
      }
      if (!/data-act="cx-snd-next"/.test(host.innerHTML)) break;
      SND.act("cx-snd-next", btn({}), ctx);
    }
    assert.equal(right, c.testQ);
    assert.match(host.innerHTML, new RegExp("You named " + c.testQ + " of " + c.testQ));
    assert.equal(SND.store(c.id).test, c.testQ);

    // Drills: both modes, one full round each, always picking the right answer.
    for (const mode of ["name", "time"]) {
      ctx.toScreen(c.pre);
      SND.act("cx-snd-drill", btn({ "data-id": mode }), ctx);
      for (let g = 0; g < 30 && !/Another round/.test(host.innerHTML); g++) {
        await settle(); ctx.repaint();
        const D = SND._state().S[c.id].D, clip = D.list[D.i];
        if (!clip || !/cx-snd-dpick/.test(host.innerHTML)) continue;
        const right2 = mode === "name" ? clip.lesson : SND.COURSES[c.id].whenOf[clip.lesson];
        assert.ok(right2, "a time drill clip has a timing answer");
        assert.ok(host.innerHTML.includes('data-id="' + right2 + '"'), "the right answer is offered");
        SND.act("cx-snd-dpick", btn({ "data-id": right2 }), ctx);
        assert.match(host.innerHTML, /Correct/);
        noBadText(host.innerHTML, mode + " drill");
        SND.act("cx-snd-dnext", btn({}), ctx);
      }
      assert.match(host.innerHTML, /Perfect round/, mode);
      assert.equal(SND.store(c.id).drill[mode], 5);
    }

    // Compare every pair, then the glossary and a glossary pop-up word.
    ctx.toScreen(c.pre);
    SND.act("cx-snd-compare", btn({}), ctx);
    for (let k = 0; k < SND.COURSES[c.id].pairs.length; k++) {
      SND.act("cx-snd-pair", btn({ "data-id": k }), ctx);
      await settle(); ctx.repaint();
      assert.match(host.innerHTML, /cxhs-cmp/, "pair " + k);
      assert.equal((host.innerHTML.match(/class="cxhs-player"/g) || []).length >= 2, true, "two players");
      noBadText(host.innerHTML, "compare " + k);
    }
    ctx.toScreen(c.pre);
    SND.act("cx-snd-gloss", btn({}), ctx);
    assert.match(host.innerHTML, /cxhs-gl/);
    // Settings and review.
    ctx.toScreen(c.pre);
    SND.act("cx-snd-easy", btn({ "data-id": "0" }), ctx);
    assert.equal(SND.store(c.id).easy, false);
    const first = c.lessons[0];
    SND.store(c.id).rev[first] = [0, 0];
    ctx.repaint();
    assert.match(host.innerHTML, /Due for review today/);
    SND.act("cx-snd-review", btn({ "data-id": first }), ctx);
    assert.match(host.innerHTML, /Listen once more/);
    SND.wipe();
    assert.equal(localStorage.getItem(SND.COURSES[c.id].key), null, "wipe clears the store");
  });
}


test("automatic reading: starts on lesson open and step change, stop silences one step, questions silent", async () => {
  SND._reset(); localStorage.removeItem(SND.COURSES.heart.key);
  const says = [], resolvers = [];
  let unlocks = 0, stops = 0;
  globalThis.SMD_SPEAK = {
    load: () => {}, unlock: () => { unlocks++; }, stop: () => { stops++; },
    say: (text, opts) => { says.push({ text, natural: !!(opts && opts.natural) }); return new Promise((r) => resolvers.push(r)); }
  };
  try {
    const lesson = { id: "hs01", title: "Normal heart sounds", category: "Start here",
      key_points: ["S1 then S2"], key_points_easy: ["Lub then dub"], timing: "S1 systole S2 diastole",
      steps: [
        { id: "s1", type: "text", title: "Two sounds", sentences: ["S1 is lub."], sentences_easy: ["The first sound is lub."] },
        { id: "s2", type: "listen", title: "Hear it", cue: "Listen now.", cue_easy: "Listen now.", listen_for: "lub dub", listen_for_easy: "lub dub",
          audio: { src: "clinix/heart-sounds/audio/hs01/x.mp4", dur: 5, peaks: "0123", markers: [] } },
        { id: "s3", type: "question", title: "Name this sound", cue: "What is it?", options: ["Normal", "Murmur"], answer: "Normal",
          audio: { src: "clinix/heart-sounds/audio/hs01/y.mp4", dur: 5, peaks: "0123", markers: [] } }
      ],
      quiz: [{ question: "S1 is?", options: ["Lub", "Dub"], answer_index: 0, explanation: "S1 is lub." }] };
    SND._state().DATA.heart = { index: { lessons: [{ id: "hs01", title: lesson.title }], glossary: [] }, lessons: { hs01: lesson }, pending: {} };
    const { host, ctx } = harness();
    ctx.go("hs");
    SND.act("cx-snd-open", btn({ "data-id": "hs01" }), ctx);
    await settle();
    assert.ok(unlocks >= 1, "the entry tap unlocks audio");
    assert.equal(says.length, 1, "reading starts on lesson start, no tap on the pill");
    assert.match(says[0].text, /Two sounds.*first sound is lub/);
    assert.equal(says[0].natural, true, "PrepNucleus Voice mode reader");
    ctx.repaint();
    assert.match(host.innerHTML, /Stop reading/);
    assert.equal(says.length, 1, "a repaint never restarts the step");
    SND.act("cx-snd-read", btn({}), ctx);           // Stop reading
    assert.ok(stops >= 1);
    ctx.repaint();
    assert.equal(says.length, 1, "stopping does not immediately restart the same step");
    SND.act("cx-snd-next", btn({}), ctx);           // listen step reads, then its recording plays
    assert.equal(says.length, 2);
    assert.match(says[1].text, /Hear it.*Listen for\. lub dub/);
    resolvers.at(-1)(); await settle();
    assert.equal(SND._state().cur.src, lesson.steps[1].audio.src, "recording plays after the read, never over it");
    SND.act("cx-snd-next", btn({}), ctx);           // question step: silence
    assert.equal(says.length, 2, "question steps are never read");
    SND.act("cx-snd-prev", btn({}), ctx);           // Back reads again
    assert.equal(says.length, 3, "Back reads the step again");
    SND.act("cx-snd-next", btn({}), ctx);
    SND.act("cx-snd-next", btn({}), ctx);           // What to remember
    assert.match(host.innerHTML, /What to remember/);
    assert.equal(says.length, 4);
    assert.match(says[3].text, /What to remember\. Lub then dub/);
    SND.act("cx-snd-quiz", btn({}), ctx);
    assert.equal(says.length, 4, "the quiz is never read");
  } finally { delete globalThis.SMD_SPEAK; SND._reset(); }
});

/* ---------- 4. wiring ---------- */
test("flags exist and default on", () => {
  const f = read("clinix-flags.js");
  for (const k of ["smd_clinix_heartsounds", "smd_clinix_lungsounds"]) assert.match(f, new RegExp(k + ': \\{\\s*type: "bool", def: true'));
});
test("CliniX loads the engine before the screens and wipes both stores on sign-out", () => {
  const cx = read("clinix.js");
  assert.ok(cx.indexOf("/clinix-sounds.js?v=") > 0 && cx.indexOf("/clinix-sounds.js?v=") < cx.indexOf("/clinix-screens.js?v="));
  for (const f of ["clinix.js", "lazy-boot.js"]) for (const k of ["smd_clinix_hs_v1", "smd_clinix_rs_v1"]) assert.ok(read(f).includes('"' + k + '"'), f + " " + k);
  const sc = read("clinix-screens.js");
  for (const k of ['"cx-hs"', '"cx-rs"', '"cx-snd-"', "SND().wipe()", "SND().stop()"]) assert.ok(sc.includes(k), k);
});
test("the clips are hosted like the other app media", async () => {
  const rm = read("remote-media.js");
  assert.ok(rm.includes('"clinix/heart-sounds/audio/", "clinix/lung-sounds/audio/"'));
  const sh = read("scripts/build-www.sh");
  assert.match(sh, /rm -rf "\$WWW\/clinix\/heart-sounds\/audio" "\$WWW\/clinix\/lung-sounds\/audio"/);
  const { SOURCES } = await import(path.join(ROOT, "tools/upload-app-media.mjs"));
  for (const [dir, f] of [["clinix/heart-sounds/audio", "hs02/step_02_hs02_clip_01.mp4"], ["clinix/lung-sounds/audio", "rs05/step_02_rs05_clip_01.mp4"]]) {
    const s = SOURCES.find((x) => x.dir === dir);
    assert.ok(s && s.re.test(f), dir);
  }
  const route = read("functions/api/prep/bank/[[path]].js");
  const m = route.match(/const APP_RE = new RegExp\("\^app\/\(\?:" \+ \[([\s\S]*?)\]\.join/);
  const parts = m[1].split("\n").map((l) => l.trim()).filter((l) => l.startsWith('"')).map((l) => JSON.parse(l.replace(/,$/, "")));
  const re = new RegExp("^app/(?:" + parts.join("|") + ")$");
  assert.ok(re.test("app/clinix/heart-sounds/audio/hs02/step_02_hs02_clip_01.mp4"));
  assert.ok(re.test("app/clinix/lung-sounds/audio/rs05/step_02_rs05_clip_01.mp4"));
  assert.ok(!re.test("app/clinix/lung-sounds/index.json"), "the lesson JSON stays in the app");
});
test("the sound credit line says Sound, not Image", () => {
  const a = read("smd-attrib.js");
  assert.match(a, /info\.audio \? "Sound"/);
});

test("HS11: a continuous murmur is usually, not always, abnormal (venous hum is innocent), owner-approved fix", async () => {
  const raw = read("clinix/heart-sounds/lessons/hs11.json");
  assert.doesNotMatch(raw, /always abnormal|always pathological/i);
  const q = json("clinix/heart-sounds/lessons/hs11.json").quiz.find((x) => /^A continuous murmur is/.test(x.question));
  assert.equal(q.answer, "Usually abnormal");
  assert.equal(q.options[q.answer_index], "Usually abnormal");
  assert.ok(!q.options.includes("Normal in children"), "no second defensible answer");
  assert.match(q.explanation, /venous hum/i);
  const { fixLesson } = await import("../tools/clinix-ausc-pack.mjs");
  const again = fixLesson(json("clinix/heart-sounds/lessons/hs11.json"));
  assert.deepEqual(again, json("clinix/heart-sounds/lessons/hs11.json"), "fix is stable when the tool runs again");
});
