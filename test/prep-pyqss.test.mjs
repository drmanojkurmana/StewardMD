import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { parseCsv, buildItems, analyse, assertClean, shuffleOptions, remapLetters } from "../tools/pyq-ss-build.mjs";
const require = createRequire(import.meta.url);
const PQ = require("../prep-pyqss.js");

const H = "Question_Number,Exam_Year,Topic_Domain,Cancer_Site,Specific_Subtopic,Core_Concept,Question_Stem,Option_A,Option_B,Option_C,Option_D,Correct_Answer,Detailed_Explanation,High_Yield_Takeaway,Standard_Reference,Source_Video_Session,Timestamp,YouTube_Timestamp_URL,Recurrence_And_Repeat_Notes";
const row = (n, sess, stem, exp, rep) => [n, "2025", "Breast Oncology", "Breast", "Topic " + (n.length % 2), "Staging", stem, "A. one", "B. two", "C. three", "D. four", "Option A - one", exp, "kp", "ref", sess, "00:01:00", "http://www.youtube.com/watch?v=x", rep].map((x) => '"' + x + '"').join(",");
const CSV = [H,
  row("Q1", "NEET-SS Dec 2025 - Recall: Medical Oncology I (Marrow SS)", "Stem one [Directly audible from slide]", "Option A is correct because X. As Dr. Vijay summarizes, Option B is wrong.", "Repeated in 2025"),
  row("Q2", "NEET SS 2024 Medical Oncology Recall Session (Part 2) — DocTutorials", "[Incomplete Recall Slide Logged at 01:00:00]: placeholder", "Logged for completeness of Marrow Part II", ""),
  row("Q3", "NEET SS 2025 Medical Oncology Recall — DocTutorials (Dr. Vijay)", "Stem three", "Marrow failure is a disease term.", "")].join("\n");

test("build drops placeholders, names no source, keeps the key through the shuffle", () => {
  const items = buildItems(parseCsv(CSV));
  assert.equal(items.length, 2);
  assertClean(items);
  items.forEach((it) => assert.equal(it.o[it.a], "one"));
  assert.equal(items[0].q, "Stem one");
  const m = /^Option ([A-D]) is correct/.exec(items[0].exp);
  assert.equal("ABCD".indexOf(m[1]), items[0].a);
  assert.match(items[1].exp, /Marrow failure/);
  assert.deepEqual(items.map((i) => i.src), ["neet-ss-onc-2025-s1", "neet-ss-onc-2025-s3"]);
});
test("a source name that survives fails the build", () => { assert.throws(() => assertClean({ x: "from Marrow Part II" })); });
test("shuffle is deterministic and skips relative options", () => {
  assert.deepEqual(shuffleOptions("a", ["w", "x", "y", "z"], 0), shuffleOptions("a", ["w", "x", "y", "z"], 0));
  assert.deepEqual(shuffleOptions("a", ["w", "x", "y", "All of the above"], 3).o, ["w", "x", "y", "All of the above"]);
  assert.equal(remapLetters("Option A and B beat Option C", [1, 0, 2, 3]), "Option B and A beat Option C");
});
test("analysis counts, tiers and must-do", () => {
  const items = buildItems(parseCsv(CSV)), an = analyse(items);
  assert.equal(an.total, 2); assert.equal(an.domains[0].tier, 1);
  assert.ok(an.mustDo.some((t) => t.rep > 0));
  assert.equal(PQ.mustItems(items, an).length, 2); // same subtopic asked twice
  assert.equal(PQ.paperTitle({ year: 2025, session: "set-3" }), "NEET-SS 2025 · Recall set 3");
});
test("a topic the build matched to the wrong lesson opens the right one (owner 2026-11-26)", () => {
  const lesFor = (PQ._pure || PQ).lesFor;
  assert.equal(lesFor({ name: "Cisplatin Emetogenicity (HEC at Any Dose) & Dose-Dependent HEC Cutoffs", les: "son-symptom-control" }), "son-cinv");
  assert.equal(lesFor({ name: "Cytokine Mediators of Cancer Cachexia (Leptin vs. Pro-Inflammatory Cytokines)", les: "son-bone-cachexia" }), "son-bone-cachexia");
  assert.equal(lesFor({ name: "Cisplatin nephrotoxicity and magnesium", les: "son-chemo-organ-tox" }), "son-chemo-organ-tox");
  assert.equal(lesFor({ name: "No lesson", les: undefined }), "");
});

// ---- PYQ bank from a PDF export (tools/pyq-ss-pdf.mjs); made-up questions only ----
import { parse, tidy, build, figures, SET } from "../tools/pyq-ss-pdf.mjs";
const PDF_TXT = [
  "NEET SS Medical Oncology Previous Year Questions", "", "Question No: 1", "Question ID: XX0000001", "Question:",
  "A made-up stem about a drug that is used for a made-up purpose and wraps onto a", "second line?", "Answer Options:",
  "(A): First option", "(B): Second option that", "     wraps", "(C): 3%", "(D): Fourth", "Correct Answer: C", "Explanation:",
  "The first paragraph of the made-up explanation is long enough to wrap onto the next", "line here.",
  "Key points:", " • A bullet that is long enough that it wraps over to the following line of the", "   page.",
  " • Second bullet.", "Explanation of other options:", "First option (Option A): wrong for a made-up reason.",
  "Reference:", "Made-up Journal 2024; 1: 1-2.", "https://example.test/a/b?c=1", "\f",
  "Question No: 2", "Question ID: XX0000002", "Question:", "Second stem?", "Answer Options:", "(A): a", "(B): b", "(C): c", "(D): d",
  "Correct Answer: A", "Explanation:", "Short."].join("\n");
test("PDF bank: options, key and text kept as the source has them; IDs, labels and links dropped; refs become Reference lines", () => {
  const its = parse(PDF_TXT);
  assert.equal(its.length, 2);
  assert.deepEqual(its[0].o, ["First option", "Second option that wraps", "3%", "Fourth"]);
  assert.equal(its[0].a, 2);
  assert.equal(its[0].q, "A made-up stem about a drug that is used for a made-up purpose and wraps onto a second line?");
  assert.match(its[0].exp, /^The first paragraph .* next line here\.\n\n\*\*Key points:\*\*\n\n- A bullet .* following line of the page\.\n- Second bullet\./);
  assert.match(its[0].exp, /\*\*Explanation of other options:\*\*\n\nFirst option \(Option A\)/);
  assert.match(its[0].exp, /\nReference: Made-up Journal 2024; 1: 1-2\.$/);
  assert.doesNotMatch(JSON.stringify(its), /XX000|https?:|example\.test|Question ID|Answer Options/);
  assert.equal(its[1].exp, "Short.");
  assert.throws(() => parse("Question No: 9\nQuestion:\nx?\nAnswer Options:\n(A): a\n(B): b\nCorrect Answer: A\n"), /options A-D/);
});
test("PDF bank: figures go to the stem or the explanation of their question; sets of SET", () => {
  const xml = '<page number="1"><image top="300" left="0" width="600" height="400" src="d-1_1.jpg"/><image top="5" left="0" width="900" height="8" src="line.jpg"/>' +
    '<text top="10">Question No: 1</text><text top="20">Question:</text><text top="200">Explanation:</text>' +
    '<text top="500">Question No: 2</text><text top="510">Question:</text></page><page number="2"><image top="40" left="0" width="600" height="400" src="d-2_1.jpg"/></page>';
  const f = figures(xml);
  assert.deepEqual(f.map((x) => [x.n, x.where]), [[1, "exp"], [2, "stem"]]);
  const parsed = Array.from({ length: SET + 3 }, (_, i) => ({ n: i + 1, q: "q", o: ["a", "b", "c", "d"], a: 0, exp: "e" }));
  const { items, papers } = build(parsed, f.concat([{ n: 2, where: "exp", src: "z.jpg" }]));
  assert.deepEqual([items[0].img, items[0].imgPlace], [["v5/pyq-ssb/img/pyqssb-1-x1.webp"], "exp"]);
  assert.deepEqual([items[1].img, items[1].ximg, items[1].imgPlace], [["v5/pyq-ssb/img/pyqssb-2-q1.webp"], ["v5/pyq-ssb/img/pyqssb-2-x1.webp"], undefined]);
  assert.deepEqual(papers.map((p) => [p.set, p.from, p.to, p.n]), [[1, 1, SET, SET], [2, SET + 1, SET + 3, 3]]);
  assert.equal(PQ.setTitle(papers[1]), "Set 2");
  assert.equal(tidy(["  ", "word https://x.test/y"]), "word");
  assert.equal(tidy(["Short wrap of a", "sentence that goes on.", "Next one."]), "Short wrap of a sentence that goes on.\n\nNext one.");
  assert.equal(tidy(["A sentence broken by a page", "", "break goes on.", "", "New paragraph."]), "A sentence broken by a page break goes on.\n\nNew paragraph.");
});
