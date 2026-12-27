// Narkē patient audio guide (narke-audio.js + narke/guide/patient-audio.json): every script in all six languages,
// no dash characters, the ai_drafted review flag, the sentence splitter (Latin full stop and the Hindi danda),
// voice matching, the default-off flag, loader wiring and ES5.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const A = createRequire(import.meta.url)("../narke-audio.js");
const D = JSON.parse(readFileSync(new URL("../narke/guide/patient-audio.json", import.meta.url), "utf8"));
const LANGS = ["en", "hi", "bn", "ta", "te", "mr"];
const SCRIPTS = ["consent-adult", "fasting-child", "fasting-adult"];
const DASH = /[\u002D\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/; // hyphen-minus, hyphens, figure/en/em dashes, minus

test("data: review flag, six languages with TTS tags, three scripts", () => {
  assert.equal(D.review, "ai_drafted");
  assert.deepEqual(D.languages.map((l) => l.id), LANGS);
  for (const l of D.languages) assert.match(l.tts, /^[a-z]{2}-IN$/, l.id);
  assert.deepEqual(D.scripts.map((s) => s.id), SCRIPTS);
  assert.ok(D.sources.length >= 4);
});

for (const s of D.scripts) {
  test(`${s.id}: title and text in all six languages, sentences split, no dashes`, () => {
    for (const l of LANGS) {
      assert.ok(s.title[l] && s.title[l].trim(), `${s.id} title ${l}`);
      const paras = s.text[l];
      assert.ok(Array.isArray(paras) && paras.length >= 5, `${s.id} ${l} paragraphs`);
      const n = paras.reduce((k, p) => k + A.split(p).length, 0);
      assert.ok(n >= 15, `${s.id} ${l}: ${n} sentences`);
      for (const p of paras) assert.ok(!DASH.test(p), `${s.id} ${l} has a dash: ${p}`);
      assert.ok(!DASH.test(s.title[l]), `${s.id} title ${l}`);
    }
    for (const l of ["en", "hi"]) assert.ok(s.for[l] && !DASH.test(s.for[l]));
    // Same paragraph count in every language, so reviewers can line the versions up.
    const count = s.text.en.length;
    for (const l of LANGS) assert.equal(s.text[l].length, count, `${s.id} ${l} paragraph count`);
  });
}

test("fasting times stay as written: children 6/6/4/1 h, adults 6/2 h", () => {
  const c = D.scripts.find((s) => s.id === "fasting-child").text.en.join(" ");
  assert.match(c, /solid food 6 hours/); assert.match(c, /formula milk 6 hours/); assert.match(c, /breastfeed until 4 hours/); assert.match(c, /until 1 hour before/);
  const a = D.scripts.find((s) => s.id === "fasting-adult").text.en.join(" ");
  assert.match(a, /Stop eating 6 hours/); assert.match(a, /until 2 hours before/);
  for (const l of LANGS) {
    const ch = D.scripts.find((s) => s.id === "fasting-child").text[l].join(" "), ad = D.scripts.find((s) => s.id === "fasting-adult").text[l].join(" ");
    for (const d of ["6", "4", "1"]) assert.ok(ch.includes(d), `child ${l} ${d}`);
    for (const d of ["6", "2"]) assert.ok(ad.includes(d), `adult ${l} ${d}`);
  }
});

test("split: Latin full stops, question marks and the Hindi danda", () => {
  assert.deepEqual(A.split("One. Two? Three!"), ["One.", "Two?", "Three!"]);
  assert.deepEqual(A.split("पहला वाक्य। दूसरा वाक्य। तीसरा"), ["पहला वाक्य।", "दूसरा वाक्य।", "तीसरा"]);
  assert.deepEqual(A.split("এক। দুই।"), ["এক।", "দুই।"]);
  assert.deepEqual(A.split("Stop at 6 hours.  Then   wait."), ["Stop at 6 hours.", "Then wait."]);
  assert.deepEqual(A.split("No end mark"), ["No end mark"]);
  assert.deepEqual(A.split("   "), []);
  assert.deepEqual(A.split("Kinds: general (GA) and spinal."), ["Kinds: general (GA) and spinal."]);
});

test("pickVoice: exact tag, then same language, else none", () => {
  const v = [{ lang: "en-US" }, { lang: "hi_IN" }, { lang: "bn-BD" }, { lang: "en-IN" }];
  assert.equal(A.pickVoice(v, "en-IN"), v[3]);
  assert.equal(A.pickVoice(v, "hi-IN"), v[1]);
  assert.equal(A.pickVoice(v, "bn-IN"), v[2]);
  assert.equal(A.pickVoice(v, "ta-IN"), null);
  assert.equal(A.pickVoice([], "en-IN"), null);
});

test("flag: off by default, on with smd_narke_patient_audio=1 or ?narke_audio=1", () => {
  const ls = (v) => ({ getItem: (k) => (k === A.FLAG ? v : null) });
  assert.equal(A.FLAG, "smd_narke_patient_audio");
  assert.equal(A.flagOn(ls(null), ""), false);
  assert.equal(A.flagOn(ls("0"), ""), false);
  assert.equal(A.flagOn(ls("1"), ""), true);
  assert.equal(A.flagOn(ls(null), "?narke_audio=1"), true);
  assert.equal(A.flagOn(ls("1"), "?x=2&narke_audio=0"), false);
  assert.equal(A.flagOn(null, ""), false);
});

test("loader lists narke-audio.js and its stylesheet; shipped file is ES5 and has no dashes in its UI strings", () => {
  const L = readFileSync(new URL("../narke-loader.js", import.meta.url), "utf8");
  assert.match(L, /"narke-audio\.js"/); assert.match(L, /"narke-audio\.css"/);
  const raw = readFileSync(new URL("../narke-audio.js", import.meta.url), "utf8");
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "").replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
  assert.ok(!/\b(let|const|class)\s|=>|`|\.includes\(|Math\.imul/.test(src), "ES5");
  const strings = raw.match(/T\("(?:[^"\\]|\\.)*", "(?:[^"\\]|\\.)*"\)/g) || [];
  assert.ok(strings.length > 15);
  for (const s of strings) assert.ok(!/[\u2013\u2014]/.test(s), s);
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(src), "no network calls of its own");
});
