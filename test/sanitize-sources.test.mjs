// scripts/sanitize-sources.mjs: the build step that strips textbook citations and page numbers from
// the shipped bundle. Runs on a temp copy of small fixtures that exercise the risky shapes.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const SCRIPT = fileURLToPath(new URL("../scripts/sanitize-sources.mjs", import.meta.url));
const CARDIO = "Standard textbooks: Braunwald's Heart Disease; Hurst's The Heart; Oxford Handbook of Cardiology";
const GEN = "Standard textbooks: Thompson & Thompson Genetics and Genomics in Medicine; Emery's Elements of Medical Genetics; Harper's Practical Genetic Counselling";

function run(files) {
  const dir = mkdtempSync(join(tmpdir(), "smd-sanitize-"));
  for (const [p, c] of Object.entries(files)) { mkdirSync(join(dir, p, ".."), { recursive: true }); writeFileSync(join(dir, p), c); }
  const out = execFileSync("node", [SCRIPT, dir], { encoding: "utf8" });
  return { dir, out, read: (p) => readFileSync(join(dir, p), "utf8") };
}

test("kb data: subject line by `system`, page/chapter fields emptied, reference lists de-duplicated", () => {
  const r = run({ "kb/diseases/hf.json": JSON.stringify({ id: "hf", system: "Cardiovascular",
    harrison: { source: "Harrison's Principles of Internal Medicine, 22e (2025)", pages: "Harrison 22e p.1930-1945", chapter: 257,
      references: ["Harrison 22e p.1930", "Braunwald's Heart Disease, 12e"], redFlags: ["Cardiogenic shock (Harrison 22e p.1940).", "CH50 is unrelated"] } }),
    "kb/diseases/marfan.json": JSON.stringify({ id: "marfan", system: "Cardiovascular / Genetics", references: ["Harrison 22e p.3200"] }) });
  const hf = JSON.parse(r.read("kb/diseases/hf.json")).harrison;
  assert.equal(hf.source, CARDIO);
  assert.equal(hf.pages, "");
  assert.equal(hf.chapter, null);
  assert.deepEqual(hf.references, [CARDIO]);
  assert.deepEqual(hf.redFlags, ["Cardiogenic shock.", "CH50 is unrelated"]);
  assert.deepEqual(JSON.parse(r.read("kb/diseases/marfan.json")).references, [GEN], "genetics wins over the organ system");
});

test("generated kb/dist bundle: same wrapper, same entries, cleaned values", () => {
  const code = "/* GENERATED */\nwindow.KB_X = {\"version\":\"1\",\"byId\":{\"a\":{\"system\":\"Respiratory\",\"source\":\"Murray & Nadel 7e p.12\",\"text\":\"Severe CAP (Harrison 22e p.1020) needs ICU.\"},\"b\":{\"system\":\"Renal\",\"text\":\"ok\"}}};\n";
  const r = run({ "kb/dist/kb.x.js": code });
  const w = {}; vm.runInNewContext(r.read("kb/dist/kb.x.js"), { window: w });
  assert.deepEqual(Object.keys(w.KB_X.byId), ["a", "b"]);
  assert.match(w.KB_X.byId.a.source, /^Standard textbooks: Murray and Nadel's/);
  assert.equal(w.KB_X.byId.a.text, "Severe CAP needs ICU.");
});

test("hand-written JS: only string literals and comments change; regex literals and code are untouched; still parses", () => {
  const js = [
    "// source: Harrison 22e p.302",
    "var re = /Harrison(?:'s)?\\s+Principles/gi, q = \"it's\";",
    "var ref = 'Harrison\\'s Principles of Internal Medicine, 21e';",
    "var x = { src: \"Braunwald's Heart Disease, 12e, p. 1400\", n: 2 / 3 };",
    "function f(a) { return a.p1 + 3; }",
  ].join("\n");
  const r = run({ "ws-cardiology.js": js });
  const out = r.read("ws-cardiology.js");
  new vm.Script(out);
  assert.match(out, /var re = \/Harrison\(\?:'s\)\?\\s\+Principles\/gi/, "regex literal untouched");
  assert.match(out, /q = "it's"/);
  assert.match(out, /function f\(a\) \{ return a\.p1 \+ 3; \}/);
  assert.match(out, /var ref = 'Standard textbooks: Braunwald\\'s Heart Disease; Hurst\\'s The Heart; Oxford Handbook of Cardiology';/);
  assert.doesNotMatch(out, /p\. 1400|22e|12e|p\.302/);
});

test("a file that would stop parsing is kept as-is and reported", () => {
  // an unterminated string on purpose: the lexer must not make it worse, and the parse check keeps it
  const bad = "var s = \"Harrison 22e p.1\nvar t = 1;";
  const r = run({ "broken.js": bad });
  assert.equal(r.read("broken.js"), bad);
  assert.match(r.out, /KEPT broken\.js/);
});

test("PDF writers and CSS selectors survive: every PDF the app builds still points at its pages", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const writers = ["research-figure-export.js", "research-thesis-auto.js", "prep-timetable.js", "research-pdf-doc.js"];
  const files = Object.fromEntries(writers.map((f) => [f, readFileSync(join(root, f), "utf8")]));
  files["css.js"] = 'var c = ".w[data-src=sanford] .top{color:#047857}", t = "See Harrison 22e p.302 for more";';
  const r = run(files);
  const catalogs = (s) => (s.match(/\/Type \/Catalog \/Pages \d+ 0 R/g) || []).length;
  for (const f of writers) assert.equal(catalogs(r.read(f)), catalogs(files[f]), f);
  assert.ok(catalogs(files["research-figure-export.js"]) && catalogs(files["prep-timetable.js"]), "the fixture still has PDF code in it");
  assert.match(r.read("css.js"), /sanford\] \.top\{/);
  assert.doesNotMatch(r.read("css.js"), /Harrison 22e/, "citations are still removed");
});

// "pages" is a count in a search index and base64 can look like a page reference. The build set it to null and cut 15 characters, so
// finding a protocol by meaning was dead on every phone while every test on the repo's own file passed (iPhone, 2026-12-25).
test("search index files leave the build byte for byte the same", async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path"), cp = await import("node:child_process"), { fileURLToPath } = await import("node:url");
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), out = fs.mkdtempSync(path.join(os.tmpdir(), "smd-san-")), dir = path.join(out, "kb", "ai"); fs.mkdirSync(dir, { recursive: true });
  const files = fs.readdirSync(path.join(root, "kb/ai")).filter((f) => /vec\.json$/.test(f)); assert.ok(files.includes("maik-proto-vec.json"));
  for (const f of files) fs.copyFileSync(path.join(root, "kb/ai", f), path.join(dir, f));
  cp.execFileSync("node", [path.join(root, "scripts/sanitize-sources.mjs"), out]);
  for (const f of files) assert.ok(fs.readFileSync(path.join(dir, f)).equals(fs.readFileSync(path.join(root, "kb/ai", f))), f + " was changed by the build");
  const j = JSON.parse(fs.readFileSync(path.join(dir, "maik-proto-vec.json"), "utf8")); assert.equal(typeof j.pages, "number"); assert.equal(Buffer.from(j.v, "base64").length, j.ids.length * j.dims);
});
