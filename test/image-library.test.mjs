/* Image Library: builder index, pure helpers, flag. Node tests, no browser. */
import { createHash } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { buildAll, buildTopics, topicKey, canonicalSystem, captionOf, commonsSrc, commonsTitle, kindOf, tidyCommonsCaption, writeIndex, parseAttribution, attributionOf, normLicence, licenceGaps, gapsReport } from "../tools/build-image-library.mjs";

const require = createRequire(import.meta.url);
const PURE = require("../image-library.js");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

let DATA = null;
function data() { if (!DATA) DATA = buildAll(); return DATA; }

test("builder: every entry has src and caption, no duplicates", () => {
  const d = data();
  assert.ok(d.total > 5000, "central bank holds thousands of images, got " + d.total);
  const seen = new Set();
  for (const slug of Object.keys(d.bySystem)) {
    for (const e of d.bySystem[slug]) {
      assert.ok(e.s && e.s.length > 3, "entry has src");
      assert.ok(e.c && e.c.trim().length > 0, "entry has caption: " + e.s);
      assert.ok(e.t && e.t.trim().length > 0, "entry has title: " + e.s);
      assert.ok(!seen.has(e.s), "no duplicate src: " + e.s);
      seen.add(e.s);
    }
  }
  assert.equal(seen.size, d.total);
});

test("builder: teaching animations are listed and every GIF file ships", () => {
  const anims = Object.values(data().bySystem).flat().filter((e) => e.f === "Animations");
  assert.ok(anims.length >= 629, "animations in the bank, got " + anims.length);
  for (const e of anims) {
    assert.equal(e.k, "Animation");
    assert.ok(fs.existsSync(path.join(import.meta.dirname, "..", e.s)), "file exists: " + e.s);
    const base = PURE.animBase(e);
    if (/^media\/anim\//.test(e.s)) {
      assert.ok(base, "media/anim entries play as video: " + e.s);
      for (const x of [".av1.mp4", ".mp4"]) assert.ok(fs.existsSync(path.join(import.meta.dirname, "..", base + x)), "video ships: " + base + x);
    }
  }
  const sh = fs.readFileSync(path.join(import.meta.dirname, "..", "scripts/build-www.sh"), "utf8");
  assert.ok(sh.includes("media/anim"), "build-www copies media/anim (left out with SMD_REMOTE_MEDIA=1)");
  assert.ok(/media\/anim\/\*\.mp4/.test(sh), "build-www copies the animation videos");
});

test("animations: poster plus AV1 when the phone can play it, HEVC otherwise", () => {
  const e = { s: "media/anim/gif011_immune-response.webp", k: "Animation" };
  assert.equal(PURE.animBase(e), "media/anim/gif011_immune-response");
  assert.equal(PURE.animBase({ s: e.s, k: "Photo" }), null, "only animations");
  assert.equal(PURE.animBase({ s: "surgx/media/x.gif", k: "Animation" }), null, "SurgX GIFs stay images");
  assert.equal(PURE.animSrc("media/anim/a", (t) => (/av01/.test(t) ? "probably" : "")), "media/anim/a.av1.mp4");
  assert.equal(PURE.animSrc("media/anim/a", () => ""), "media/anim/a.mp4");
  assert.equal(PURE.animSrc("media/anim/a", () => { throw new Error("x"); }), "media/anim/a.mp4");
});

test("builder: ECGs sit under Cardiology with ECG kind, eye images under Eye", () => {
  const d = data();
  const cardio = d.bySystem["cardiology"] || [];
  const ecgs = cardio.filter((e) => e.k === "ECG");
  assert.ok(ecgs.length > 800, "ECG library merged (shared tracings deduped), got " + ecgs.length);
  assert.ok(cardio.filter((e) => e.f === "ECG library").every((e) => e.k === "ECG"));
  const eye = d.bySystem["eye"] || [];
  assert.ok(eye.length > 150, "eye bank populated, got " + eye.length);
  assert.ok(eye.some((e) => e.f === "Ophthalmós"));
  assert.ok(eye.some((e) => e.f === "Eye atlas"));
});

test("builder: sources are all represented", () => {
  const d = data();
  const froms = new Set();
  for (const slug of Object.keys(d.bySystem)) d.bySystem[slug].forEach((e) => froms.add(e.f));
  for (const f of ["Library", "Lessons", "ECG library", "Eye atlas", "Ophthalmós", "Tokós", "Narkē", "CliniX"]) {
    assert.ok(froms.has(f), "source present: " + f);
  }
});

test("builder: per-system split stays phone-sized and index totals agree", () => {
  const d = data();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "imglib-"));
  const sizes = writeIndex(dir, d);
  const ix = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  assert.equal(ix.total, d.total);
  assert.equal(ix.systems.reduce((a, s) => a + s.count, 0), d.total);
  assert.ok(ix.systems.every((s) => s.sample), "every system has a sample thumbnail");
  for (const slug of Object.keys(sizes)) {
    assert.ok(sizes[slug] < 700 * 1024, slug + " under 700 KB, got " + sizes[slug]);
  }
  assert.ok(fs.statSync(path.join(dir, "index.json")).size < 64 * 1024, "index.json is small");
});

test("builder: caption fallback never invents text", () => {
  assert.equal(captionOf({ caption: "A caption" }), "A caption");
  assert.equal(captionOf({ alt: { en: "Alt text" }, title: "T" }), "Alt text");
  assert.equal(captionOf({ title: "Only title" }), "Only title");
  assert.equal(captionOf({}), "");
});

/* Attribution parsed from caption tails (licattr 2026-12-12). Each case is a real shape from kb/reference,
 * kb/diseases or prep/lessons captions; the parser fills what the caption states and nothing more. */
test("licattr: attribution parser on real caption shapes", () => {
  assert.deepEqual(parseAttribution("Barium esophagram showing dilated esophagus with 'bird's beak' narrowing. Image: Farnoosh Farrokhi, Michael F. Vaezi., CC BY 2.0, Wikimedia Commons."),
    { cr: "Farnoosh Farrokhi, Michael F. Vaezi", li: "CC BY 2.0" });
  assert.deepEqual(parseAttribution("Renal biopsy, JMS stain, showing glomerular basement membrane spikes. Image: Nephron, CC BY-SA 3.0, Wikimedia Commons."),
    { cr: "Nephron", li: "CC BY-SA 3.0" }, "single author");
  assert.deepEqual(parseAttribution("Contrast-enhanced CT showing a dilated aortic lumen. Image: James Heilman, MD, CC BY-SA 3.0, Wikimedia Commons."),
    { cr: "James Heilman, MD", li: "CC BY-SA 3.0" }, "author with comma and suffix");
  assert.deepEqual(parseAttribution("Sagittal T2 MRI shows enlarged uterus. Image: Case courtesy of Dr Varun Babu, Radiopaedia.org, rID: 43504, CC BY-SA 4.0, Wikimedia Commons."),
    { cr: "Case courtesy of Dr Varun Babu, Radiopaedia.org, rID: 43504", li: "CC BY-SA 4.0" }, "hospital source with a period inside");
  assert.deepEqual(parseAttribution("Clinical photograph of a lower leg ulcer. Image: Crohnie, CC0/PD, Wikimedia Commons."),
    { cr: "Crohnie", li: "CC0/PD" }, "CC0/PD");
  assert.deepEqual(parseAttribution("Velvety hyperpigmented plaque along the posterior neck in acanthosis nigricans. Masryyy, CC BY-SA 4.0."),
    { cr: "Masryyy", li: "CC BY-SA 4.0" }, "bare final sentence, no Image: label");
  assert.deepEqual(parseAttribution("Classic triad: fever spikes, evanescent rash, and arthritis. Illustration: StewardMD original."),
    { cr: "StewardMD", li: "StewardMD original" }, "own illustration");
  assert.deepEqual(parseAttribution("Radial nerve and profunda brachii artery in the humeral spiral groove. [Credit: StewardMD]"),
    { cr: "StewardMD", li: "" }, "bracket credit states an author, not a licence");
  assert.deepEqual(parseAttribution("Posterior view of groin anatomy illustrating the deep inguinal ring. [Credit: Dennis M. DePace, PhD / Wikimedia Commons]"),
    { cr: "Dennis M. DePace, PhD", li: "" }, "bracket credit with source");
  assert.deepEqual(parseAttribution("Owl-eye inclusion of cytomegalovirus. Public-domain micrograph, Wikimedia Commons."),
    { cr: "", li: "Public domain" }, "licence with no author: the description is not taken as a name");
  assert.deepEqual(parseAttribution("Audiogram showing conductive loss with a Carhart notch in otosclerosis. Image: Perk"),
    { cr: "", li: "" }, "truncated tail guesses nothing");
  assert.deepEqual(parseAttribution("CT angiogram revealing acute aortic dissection. Image: Dr. Lars Grenacher (www.grenacher.de), uploaded by J. Heuser JHeuser, CC BY-SA 3.0, Wikimedia Commons."),
    { cr: "Dr. Lars Grenacher (www.grenacher.de), uploaded by J. Heuser JHeuser", li: "CC BY-SA 3.0" }, "uploader credit");
});

test("licattr: structured fields win, caption tail fills the gaps, viewer line joins credit and licence", () => {
  const a = attributionOf({ author: "James Heilman, MD", licence: "CC BY-SA 3.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
    caption: "CT scan. Image: Someone drawn from elsewhere, CC BY 4.0, Wikimedia Commons." });
  assert.deepEqual(a, { cr: "James Heilman, MD", li: "CC BY-SA 3.0", u: "https://commons.wikimedia.org/wiki/File:Example.jpg" }, "structured author and licence beat the caption tail");
  assert.deepEqual(attributionOf({ author: "James Heilman, MD", caption: "CT scan. Image: James Heilman, MD, CC BY-SA 3.0, Wikimedia Commons." }),
    { cr: "James Heilman, MD", li: "CC BY-SA 3.0", u: "" }, "caption tail fills a missing licence");
  assert.deepEqual(attributionOf({ caption: { en: "Flowchart. Image: Fleseriu M, Auchus R, CC0/PD, Wikimedia Commons." } }),
    { cr: "Fleseriu M, Auchus R", li: "CC0/PD", u: "" }, "object caption unwrapped like captionOf");
  assert.equal(normLicence("CC-BY"), "CC BY");
  assert.equal(normLicence("CC BY - SA 4.0"), "CC BY-SA 4.0");
  assert.equal(normLicence("public-domain"), "Public domain");
  assert.equal(PURE.attributionText({ cr: "Nephron", li: "CC BY-SA 3.0" }), "Creative Commons");
  assert.equal(PURE.attributionText({ cr: "StewardMD original", li: "StewardMD original" }), "StewardMD Original");
  assert.equal(PURE.attributionText({ li: "CC0/PD" }), "Creative Commons");
  assert.equal(PURE.attributionText({}), "");
  assert.equal(PURE.attributionText(null), "");
});

test("credit: no AI model name reaches the viewer, StewardMD original reads once (owner 2026-12-16)", () => {
  assert.equal(PURE.attributionText({ o: "stewardmd", cr: "AI-generated with Google Gemini, 2026-11", li: "StewardMD original" }), "StewardMD Original");
  assert.equal(PURE.attributionText({ o: "stewardmd", cr: "AI-generated with Google Gemini, 2026-11" }), "StewardMD Original");
  assert.equal(PURE.attributionText({ cr: "StewardMD", li: "StewardMD original" }), "StewardMD Original");
  assert.equal(PURE.attributionText({ cr: "MAIKNOWLEDGE LLP (original SVG authored with Claude)", li: "Original, MAIKNOWLEDGE LLP" }), "StewardMD Original");
  assert.equal(PURE.attributionText({ cr: "StewardMD (original, AI-generated with Vertex Gemini image)" }), "StewardMD Original");
  // Real people keep their credit: a name is not a model.
  assert.equal(PURE.attributionText({ cr: "Claude Bernard", li: "Public domain" }), "Creative Commons");
  assert.equal(PURE.attributionText({ cr: "Images are generated by Japan Life Science Databases(LSDB).", li: "CC BY-SA 2.1 JP" }), "Creative Commons");
  // Every credit the app ships is clean.
  const dir = path.join(ROOT, "kb/dist/imglib"), bad = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".json"))) {
    const s = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of s.matchAll(/"(?:cr|li)":"([^"]*)"/g)) if (/gemini|nano banana|authored with claude|ai-generated/i.test(m[1])) bad.push(f + ": " + m[1]);
  }
  assert.deepEqual(bad.slice(0, 5), []);
});

test("licattr: built Library and Lessons entries carry parsed credit and licence; gaps stay listed", () => {
  const d = data();
  const all = Object.values(d.bySystem).flat();
  const ach = all.find((e) => e.s.includes("achalasia-fig1"));
  assert.equal(ach.cr, "Farnoosh Farrokhi, Michael F. Vaezi");
  assert.equal(ach.li, "CC BY 2.0");
  const lib = all.filter((e) => e.f === "Library");
  assert.ok(lib.length > 3000, "Library figures in the bank, got " + lib.length);
  assert.ok(lib.every((e) => e.li), "every Library entry now determines a licence (structured fields or caption tail)");
  assert.ok(lib.every((e) => e.cr), "every Library entry now names its credit");
  const les = all.filter((e) => e.f === "Lessons");
  assert.ok(les.filter((e) => e.li).length > 2500, "most Lessons entries carry a licence, got " + les.filter((e) => e.li).length);
  assert.ok(les.some((e) => e.cr === "StewardMD" && e.li === "StewardMD original"), "StewardMD-original lesson figures attributed");
  const g = licenceGaps(d);
  assert.equal(g.total, all.filter((e) => !e.li).length, "gap list is exactly the items with no licence");
  assert.equal(Object.values(g.counts).reduce((a, b) => a + b, 0), g.total, "counts by source add up");
  assert.ok(g.rows.every((r) => !all.find((e) => e.s === r.s).li), "no gapped item secretly carries a licence");
  assert.ok(!g.rows.some((r) => r.s.includes("achalasia-fig1")), "an attributed figure is not listed as a gap");
  const report = gapsReport(d);
  assert.ok(report.includes("# Image Library licence gaps") && report.includes("| Lessons |"), "report has counts by source");
  assert.ok(report.includes("Total items with no licence determined: " + g.total), "report states the total");
});

test("builder: canonical system folding", () => {
  assert.equal(canonicalSystem("Endocrine / Adrenal"), "Endocrine and Metabolic");
  assert.equal(canonicalSystem("Respiratory"), "Respiratory");
  assert.equal(canonicalSystem("Neurology / Developmental epileptic encephalopathy"), "Neurology");
  assert.equal(canonicalSystem("Infectious disease"), "Infectious Diseases");
  assert.equal(canonicalSystem("Cardiology"), "Cardiology");
});

test("builder: kind inference from data", () => {
  assert.equal(kindOf("12-lead ECG shows STEMI", "Illustration"), "ECG");
  assert.equal(kindOf("OCT macular B-scan", "Illustration"), "OCT");
  assert.equal(kindOf("Colour fundus photograph", "Illustration"), "Fundus");
  assert.equal(kindOf("A plain diagram", "Illustration"), "Illustration");
});

test("client pure: search and filters", () => {
  const items = [
    { t: "Mitral stenosis", c: "Opening snap and diastolic murmur", f: "Library", k: "Illustration", o: "stewardmd" },
    { t: "Normal sinus rhythm", c: "Upright P in lead II", f: "ECG library", k: "ECG", o: "other" },
  ];
  assert.equal(PURE.filterItems(items, { q: "diastolic" }).length, 1);
  assert.equal(PURE.filterItems(items, { q: "mitral murmur" }).length, 1);
  assert.equal(PURE.filterItems(items, { kind: "ECG" }).length, 1);
  assert.equal(PURE.filterItems(items, { from: "Library", q: "snap" }).length, 1);
  assert.equal(PURE.filterItems(items, { q: "zzz" }).length, 0);
});

test("client pure: native image URL prefixing", () => {
  globalThis.SMD_API_BASE = "https://stewardmd.in";
  assert.equal(PURE.imgUrl("/api/prep/bank/v1/kb/media/x.webp"), "https://stewardmd.in/api/prep/bank/v1/kb/media/x.webp");
  assert.equal(PURE.imgUrl("https://upload.wikimedia.org/a.jpg"), "https://upload.wikimedia.org/a.jpg");
  delete globalThis.SMD_API_BASE;
});

/* Commons pathology and histology (tools/fetch-commons-pathology.mjs -> kb/imglib/commons-pathology.json). */
import { stripHtml, titleFromFile, trimCaption, kindFor, usableCaption } from "../tools/fetch-commons-pathology.mjs";

test("commons import: helpers keep the uploader's text and drop empty captions", () => {
  assert.equal(stripHtml('<div lang="en">Micrograph of <b>Barrett</b>&nbsp;oesophagus. H&amp;E stain.</div>'), "Micrograph of Barrett oesophagus. H&E stain.");
  assert.equal(titleFromFile("File:Adenocarcinoma_of_the_colon_--_high_mag.jpg"), "Adenocarcinoma of the colon, high mag");
  assert.equal(titleFromFile("File:Liver_biopsy_(2).png"), "Liver biopsy");
  const long = "First sentence about the slide with enough words to pass the cut. ".repeat(12);
  const t = trimCaption(long);
  assert.ok(t.length <= 500 && t.endsWith("."), "trimmed at a sentence end");
  assert.equal(kindFor("Pap stain cervical smear", "Histopathology"), "Cytology");
  assert.equal(kindFor("Gross pathology of the liver", "Histopathology"), "Gross specimen");
  assert.equal(kindFor("Normal kidney cortex", "Histology"), "Histology");
  assert.equal(usableCaption("Own work", "x"), false);
  assert.equal(usableCaption("Micrograph", "x"), false);
  assert.equal(usableCaption("Micrograph of a hepatocellular carcinoma. H&E stain.", "Hcc"), true);
  assert.equal(tidyCommonsCaption("Micrograph of a chondroblastoma . H&E stain . Related images Intermed. mag. Very high mag."), "Micrograph of a chondroblastoma. H&E stain.");
  assert.equal(commonsSrc("https://upload.wikimedia.org/wikipedia/commons/3/3d/X.jpg?utm_source=commons.wikimedia.org"), "https://upload.wikimedia.org/wikipedia/commons/3/3d/X.jpg");
  assert.equal(commonsSrc("https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/X.png/960px-X.png"), "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/X.png/960px-X.png");
  assert.equal(commonsSrc("https://example.com/x.jpg"), "");
  assert.equal(commonsTitle("Mucinous carcinoma", "x"), "Mucinous carcinoma");
  assert.equal(commonsTitle("Dsrct1", "Desmoplastic small round cell tumor. H&E stain."), "Desmoplastic small round cell tumor");
});

test("commons import: every merged image is openly licensed, attributed and linked to its Commons page", () => {
  const d = data();
  const all = Object.values(d.bySystem).flat().filter((e) => e.lk === "commons" && e.f !== "Qbank");
  assert.ok(all.length > 300, "pathology and histology images merged, got " + all.length);
  for (const e of all) {
    assert.match(e.s, /^https:\/\/(upload|thumb)\.wikimedia\.org\/[^?]+$/);
    assert.match(e.u, /^https:\/\/commons\.wikimedia\.org\//);
    assert.match(e.li, /^(cc[ -]by(-sa)?[ -]\d|cc0|public domain|pd)/i, "open licence: " + e.li);
    assert.doesNotMatch(e.li, /\bnc\b|\bnd\b/i);
    assert.equal(e.o, "commons");
    assert.ok(["Commons pathology", "Commons histology"].includes(e.f));
  }
  const sys = new Set(Object.keys(d.bySystem).filter((s) => d.bySystem[s].some((e) => e.lk === "commons")));
  for (const s of ["gastroenterology", "dermatology", "oncology", "anatomy"]) assert.ok(sys.has(s), "commons images in " + s);
});

import { bankKey, captionFor, entryFor, firstSentence, titleOf } from "../tools/snapshot-qbank-images.mjs";

test("qbank snapshot: overlay bare names resolve the way the app serves them", () => {
  assert.equal(bankKey("i-01b1aec04712.webp", ["overlay", "maikimg1", "surgery", "sur-periop.json"]), "img/maikimg/i-01b1aec04712.webp");
  assert.equal(bankKey("v16/ss-radiology/img/i-a.webp", ["v16", "ss-radiology"]), "v16/ss-radiology/img/i-a.webp");
  assert.equal(bankKey("i-a.webp", ["v16", "ss-radiology"]), "", "a bare name outside an overlay is not guessed");
  assert.equal(bankKey("../x.webp", ["overlay", "maikimg1"]), "");
});

test("qbank snapshot: caption is the question's own key point, title never names the wrong option", () => {
  const it = { id: "q1", q: "Which is the most likely diagnosis?", o: ["Galeazzi fracture", "Monteggia", "Colles", "Smith"], a: 0,
    kp: "Galeazzi fracture is a distal radius shaft fracture with distal radioulnar joint dislocation. More text here.", exp: "x" };
  assert.equal(captionFor(it), "Galeazzi fracture is a distal radius shaft fracture with distal radioulnar joint dislocation.");
  assert.equal(titleOf(it), "Galeazzi fracture");
  assert.equal(titleOf({ ...it, q: "All of the following are true EXCEPT" }), "", "an EXCEPT key is not what the image shows");
  assert.equal(titleOf({ ...it, meta: { topic: "Forearm fractures" } }), "Forearm fractures");
  assert.equal(firstSentence("short"), "short");
  assert.equal(entryFor({ ...it, kp: "", exp: "" }, "v90/img/fx-a.webp", "orthopaedics", "m", null), null, "no caption, no entry");
  const credit = { author: "Jane Doe", licence: "CC BY-SA 4.0", sourceUrl: "https://commons.wikimedia.org/wiki/File:X.jpg" };
  const e = entryFor(it, "v90/img/fx-a.webp", "orthopaedics", "m", credit);
  assert.equal(e.licence, "CC BY-SA 4.0");
  assert.equal(e.page, credit.sourceUrl);
  assert.equal(entryFor(it, "v90/img/fx-a.webp", "orthopaedics", "m", { author: "A", licence: "x", sourceUrl: "https://example.com" }).page, undefined);
});

test("builder: Qbank images join the bank, Commons ones attributed and linked", () => {
  const d = data();
  const qb = Object.values(d.bySystem).flat().filter((e) => e.f === "Qbank");
  assert.ok(qb.length > 500, "Qbank images present, got " + qb.length);
  for (const e of qb) {
    assert.match(e.s, /^\/api\/prep\/bank\/(v\d+|img)\/[\w./-]+\.(webp|png|jpe?g)$/i, "bank URL: " + e.s);
    assert.ok(e.c.length >= 20 && e.t, "caption and title: " + e.s);
    if (e.o === "commons") {
      assert.ok(e.cr && e.li && /^https:\/\/commons\.wikimedia\.org\//.test(e.u), "attributed: " + e.s);
      assert.equal(e.lk, "commons");
    } else assert.equal(e.lk, "prep");
  }
});

test("viewer gesture maths: pinch about an off-centre point keeps that point still", () => {
  const pure = PURE.getViewerPure();
  const t = { x: 20, y: -30 };
  const s = 1.5;
  const s2 = 3.0;
  const f = { x: 120, y: 60 }; // off-centre focal point

  const t2 = pure.zoomAt(t, s, s2, f);

  // The point on the image under f before zoom is q:
  const q = { x: (f.x - t.x) / s, y: (f.y - t.y) / s };
  // After zoom to s2 and translation t2, q must still be under f:
  assert.ok(Math.abs(t2.x + s2 * q.x - f.x) < 1e-9, "X focal point is stationary");
  assert.ok(Math.abs(t2.y + s2 * q.y - f.y) < 1e-9, "Y focal point is stationary");
});

test("viewer gesture maths: pan is clamped to image bounds", () => {
  const pure = PURE.getViewerPure();
  // Image laid out 300x200 in 400x600 stage at 2x scale:
  // Rendered image is 600x400. In W=400, overflow is 200, so bounds.x = 100.
  // In H=600, 400 < 600, so bounds.y = 0 (centred).
  assert.deepEqual(pure.bounds(2, 300, 200, 400, 600), { x: 100, y: 0 });

  // Excessive pan is clamped to bounds:
  assert.deepEqual(pure.clampPan({ x: 500, y: -80 }, 2, 300, 200, 400, 600), { x: 100, y: 0 });
  assert.deepEqual(pure.clampPan({ x: -250, y: 80 }, 2, 300, 200, 400, 600), { x: -100, y: 0 });

  // Pan at 1x fit size is clamped to (0, 0):
  assert.deepEqual(pure.clampPan({ x: 50, y: 50 }, 1, 300, 200, 400, 600), { x: 0, y: 0 });

  // Soft pan applies rubber band resistance past edge:
  const p = pure.softPan({ x: 300, y: 0 }, 2, 300, 200, 400, 600);
  assert.ok(p.x > 100, "moves past the edge");
  assert.ok(p.x < 100 + 400 / 3, "rubber banding limits movement to at most a third of stage");
});

test("viewer gesture maths: swipe navigates only at fit (scale <= 1.01)", () => {
  // At fit size (scale 1.0): horizontal drag triggers navigation
  assert.equal(PURE.shouldSwipeNav(1.0, -80, 10), true, "left swipe at 1x navigates to next");
  assert.equal(PURE.shouldSwipeNav(1.0, 80, 10), true, "right swipe at 1x navigates to prev");
  assert.equal(PURE.shouldSwipeNav(1.01, -70, 5), true, "swipe at threshold 1.01x navigates");

  // While zoomed (scale > 1.01): drag MUST pan the image, never navigate
  assert.equal(PURE.shouldSwipeNav(1.02, -80, 10), false, "drag at 1.02x does not navigate");
  assert.equal(PURE.shouldSwipeNav(2.0, -150, 0), false, "horizontal drag at 2x does not navigate");
  assert.equal(PURE.shouldSwipeNav(2.5, 200, 10), false, "horizontal drag at 2.5x does not navigate");

  // Non-swipe drags at 1x (below threshold or vertical) do not navigate
  assert.equal(PURE.shouldSwipeNav(1.0, -30, 5), false, "small drag (<60px) does not navigate");
  assert.equal(PURE.shouldSwipeNav(1.0, -70, 60), false, "vertical/diagonal drag does not navigate");
});

test("topics: one bank reused by every module (drug, class, disease, operation)", () => {
  const d = data(), T = buildTopics(d);
  const titles = (q) => (T.t[topicKey(q)] || []).map((r) => d.bySystem[T.sys[r[0]]][r[1]].t);
  assert.ok(titles("tamsulosin").some((t) => /alpha-adrenergic blocker/i.test(t)), "Tamsulosin reaches the alpha-blocker mechanism picture");
  assert.ok(titles("tamsulosin").includes("Tamsulosin"), "and its animation");
  assert.ok(titles("sepsis").length >= 5, "sepsis has pictures");
  assert.ok(titles("inguinal hernia").length >= 3, "inguinal hernia has pictures");
  for (const refs of Object.values(T.t)) assert.ok(refs.length <= 16);
});

test("client topicKeys: same key rule as the builder, longest topics only", () => {
  assert.equal(PURE.topicWords("Septic Shocks").join(" "), topicKey("Septic Shocks"));
  const has = (k) => ["septic shock", "shock", "sepsi", "liver abscess", "liver"].includes(k);
  assert.deepEqual(PURE.topicKeys(["Septic shock management"], has), ["septic shock"]);
  assert.deepEqual(PURE.topicKeys(["Sepsis and septic shock"], has), ["sepsi", "septic shock"]);
  assert.deepEqual(PURE.topicKeys(["Liver abscess"], has), ["liver abscess"]);
  assert.deepEqual(PURE.topicKeys(["Septic shock (severe)"], has, true), ["septic shock", "shock"]);
});

test("placement map: shipped, every module covered, hypertensive emergency gets its fundus picture", () => {
  const D = new URL("../kb/dist/imglib/", import.meta.url);
  const ix = JSON.parse(fs.readFileSync(new URL("place/index.json", D)));
  const screens = {}, refs = {};
  for (const f of fs.readdirSync(new URL("place/", D))) {
    if (f === "index.json") continue;
    const m = f.split("-")[0], j = JSON.parse(fs.readFileSync(new URL("place/" + f, D)));
    screens[m] = (screens[m] || 0) + Object.keys(j).length;
    for (const b of Object.values(j)) for (const r of Object.values(b)) refs[m] = (refs[m] || 0) + r.length;
  }
  // a stale or failed build shows up as a drop here, not as silence on the phone (counts at the 0.8 cut, 2026-12-03)
  assert.ok(screens.kb > 2000 && screens.cx > 500 && screens.sgx > 60 && screens.les > 500, JSON.stringify(screens));
  const shard = JSON.parse(fs.readFileSync(new URL("place/kb-" + (parseInt(PURE.blockKey("htn_emergency"), 36) % ix.n.kb) + ".json", D)));
  // the list the phone builds: base file, then the redrawn parts (image-library.js loadSystem)
  const meta = JSON.parse(fs.readFileSync(new URL("index.json", D))).systems;
  const listOf = (slug) => {
    const m = meta.find((x) => x.slug === slug), names = [slug];
    for (let p = 1; m.redrawCount && p <= (m.redrawParts || 1); p++) names.push(slug + "-redraw" + (p > 1 ? "-" + p : ""));
    return names.flatMap((n) => JSON.parse(fs.readFileSync(new URL(n + ".json", D))).items);
  };
  ix.sys.forEach((slug, i) => {
    // placements point at pictures by position: a shifted list would put wrong pictures beside clinical text
    const files = listOf(slug).slice(0, ix.at[i][0]).map((e) => String(e.s).split("?")[0].split("/").pop());
    assert.equal(createHash("sha1").update(files.join("\n")).digest("hex").slice(0, 12), ix.at[i][1],
      slug + ": pictures moved; run python3 tools/place-images.py --remap <git ref of the last good library>");
  });
  const titles = Object.values(shard.htn_emergency).flat().map(([s, i]) => listOf(ix.sys[s])[i].t);
  assert.ok(titles.some((t) => /retinopathy/i.test(t)), JSON.stringify(titles));
  assert.ok(!titles.some((t) => /pressure injury|erythropoietin|drug therapy/i.test(t)), JSON.stringify(titles));
});

test("client blockKey: FNV-1a over lowercase letters and digits, the key rule tools/place-images.py shards with", () => {
  assert.equal(PURE.blockKey("a"), (0xe40c292c).toString(36));   // published FNV-1a 32-bit test vector
  assert.equal(PURE.blockKey("  Hypertensive  RETINOPATHY, grade 4. "), PURE.blockKey("hypertensive retinopathy grade 4"));
  assert.notEqual(PURE.blockKey("grade 3"), PURE.blockKey("grade 4"));
  assert.deepEqual(Object.keys(PURE.PLACE_PROFILES).sort(), ["cx", "kb", "les", "sgx"]);
});

import { listFiles as listRedrawFiles, putArgs as redrawPutArgs, BUCKET as REDRAW_BUCKET, PREFIX as REDRAW_PREFIX } from "../tools/upload-redraw-figures.mjs";

test("builder: redrawn figures join the bank cleanly with no internal provenance leaked", () => {
  const src = JSON.parse(fs.readFileSync(new URL("../kb/imglib/redraw-figures.json", import.meta.url), "utf8"));
  assert.equal(src.items.length, 7004);
  let procCount = 0, exact = 0;
  for (const m of src.items) {
    assert.match(m.id, /^rdf-[a-z0-9_-]+$/);
    assert.match(m.src, /^\/api\/prep\/bank\/figs-redraw\/[a-z0-9-]+\/[a-z0-9_-]+\.(?:webp|jpg)$/);
    assert.ok(m.w > 0 && m.h > 0, m.id);
    // Exact copies (owner 2026-12-17) live in <book>-x; only those may be wider than a phone-sized 1600 px copy or a JPG.
    if (/-x\//.test(m.src)) exact++; else assert.ok(Math.max(m.w, m.h) <= 1600 && /\.webp$/.test(m.src), m.id);
    assert.equal(m.origin, "StewardMD original");
    if (m.kind === "procedure") {
      procCount++;
      assert.match(m.id, /^rdf-proc-[a-z0-9_-]+$/);
      assert.match(m.src, /^\/api\/prep\/bank\/figs-redraw\/procedures\/[a-z0-9_-]+\.webp$/);
      assert.equal(m.w, 800);
      assert.equal(m.h, 450);
      assert.equal(m.ar, 1.7778);
    } else {
      assert.ok(m.provenance && m.provenance.book && m.provenance.page != null, "internal provenance kept in source file");
    }
  }
  assert.equal(procCount, 31);
  assert.equal(exact, 6969);   // all but 31 animations and 4 drawings whose full-size source was not found
  const d = data();
  const rf = Object.values(d.bySystem).flat().filter((e) => e.f === "Redrawn figures");
  assert.equal(rf.length, 7004);
  const photos = rf.filter((e) => e.k === "Clinical photo");
  assert.equal(photos.length, 2300);
  const procs = rf.filter((e) => e.k === "Procedure");
  assert.equal(procs.length, 31);
  assert.equal(PURE.filterItems(rf, { kind: "Procedure" }).length, 31);
  for (const e of rf) {
    assert.match(e.s, /^\/api\/prep\/bank\/figs-redraw\/[a-z0-9-]+\/[a-z0-9_-]+\.(?:webp|jpg)$/);
    assert.equal(e.o, "stewardmd");
    assert.equal(e.cr, "StewardMD original");
    assert.equal(e.li, "StewardMD original");
    assert.equal(e.lk, "redraw");
    assert.equal(e.rf, 1);
    assert.equal(e.provenance, undefined, "provenance must never reach built dist");
    assert.equal(e.book, undefined);
    assert.equal(e.page, undefined);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "imglib-rf-"));
  const sizes = writeIndex(dir, d);
  const ix = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  assert.equal(ix.baseTotal + 7004 + (ix.extraTotal || 0), ix.total);
  for (const s of ix.systems) {
    assert.equal((s.baseCount || 0) + (s.redrawCount || 0) + (s.extraCount || 0), s.count);
    const baseItems = JSON.parse(fs.readFileSync(path.join(dir, s.slug + ".json"), "utf8")).items;
    assert.ok(baseItems.every((e) => !e.rf), "base file holds zero redrawn figures");
    if (s.redrawCount) {
      assert.ok(sizes[s.slug + "-redraw"] > 0 && sizes[s.slug + "-redraw"] < 700 * 1024);
      const parts = s.redrawParts || 1;
      for (let pi = 2; pi <= parts; pi++) {
        assert.ok(sizes[`${s.slug}-redraw-${pi}`] > 0 && sizes[`${s.slug}-redraw-${pi}`] < 700 * 1024);
      }
    }
  }
});

test("client pure: smd_redraw_figs defaults ON, respects ?redrawfigs= and localStorage, and searches tags", () => {
  const vm = require("node:vm");
  const code = fs.readFileSync(new URL("../image-library.js", import.meta.url), "utf8");
  const runFlag = (search, stored) => {
    const ctx = {
      window: {
        location: { search },
        localStorage: { getItem: (k) => (k === "smd_redraw_figs" ? stored : null) },
      },
      module: { exports: {} },
    };
    ctx.window.window = ctx.window;
    vm.runInNewContext(code, ctx);
    return ctx.module.exports.redrawFigsOn();
  };
  assert.equal(runFlag("", null), true, "default ON");
  assert.equal(runFlag("", "0"), false, "localStorage 0 disables");
  assert.equal(runFlag("", "1"), true, "localStorage 1 enables");
  assert.equal(runFlag("?redrawfigs=1", null), true, "?redrawfigs=1 enables");
  assert.equal(runFlag("?redrawfigs=0", "1"), false, "query param overrides localStorage");
  assert.equal(PURE.filterItems([{ t: "PDSA", c: "Quality cycle", tg: ["audit", "pdsa cycle"] }], { q: "audit" }).length, 1);
});

test("upload-redraw-figures: lists webp files under prep-bank/figs-redraw/ and rejects invalid names", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rf-up-"));
  fs.mkdirSync(path.join(tmp, "anaesthesia"));
  fs.writeFileSync(path.join(tmp, "anaesthesia", "anae-0022-p115.webp"), "RIFF");
  const files = listRedrawFiles(tmp);
  assert.equal(files.length, 1);
  assert.equal(files[0].key, REDRAW_PREFIX + "anaesthesia/anae-0022-p115.webp");
  assert.deepEqual(redrawPutArgs(files[0]).slice(0, 4), ["wrangler", "r2", "object", "put"]);
  assert.equal(redrawPutArgs(files[0])[4], `${REDRAW_BUCKET}/${REDRAW_PREFIX}anaesthesia/anae-0022-p115.webp`);
  fs.writeFileSync(path.join(tmp, "anaesthesia", "anae-1.jpg"), "JFIF");
  const jpg = listRedrawFiles(tmp).find((f) => /\.jpg$/.test(f.key));
  assert.ok(redrawPutArgs(jpg).includes("image/jpeg"));
  fs.writeFileSync(path.join(tmp, "anaesthesia", "BAD.webp"), "RIFF");
  assert.throws(() => listRedrawFiles(tmp), /refuse/);
});

test("credits: no redraw-figures or built kb/dist/imglib item mentions gemini and every redraw credit is StewardMD original", () => {
  const src = JSON.parse(fs.readFileSync(new URL("../kb/imglib/redraw-figures.json", import.meta.url), "utf8"));
  assert.equal(src.origin, "StewardMD original");
  for (const m of src.items) {
    assert.equal(/gemini/i.test(JSON.stringify(m)), false, "redraw-figures item must not contain gemini: " + m.id);
    assert.equal(m.origin, "StewardMD original", m.id);
  }
  const distDir = new URL("../kb/dist/imglib/", import.meta.url);
  let redrawChecked = 0;
  for (const f of fs.readdirSync(distDir)) {
    if (!f.endsWith(".json") || f === "index.json" || f === "topics.json") continue;
    const doc = JSON.parse(fs.readFileSync(new URL(f, distDir), "utf8"));
    for (const e of doc.items || []) {
      assert.equal(/gemini/i.test(JSON.stringify(e)), false, f + " item must not contain gemini: " + e.s);
      if (e.rf === 1 || e.f === "Redrawn figures") {
        redrawChecked++;
        assert.equal(e.cr, "StewardMD original", f + " redraw credit: " + e.s);
        assert.equal(e.li, "StewardMD original", f + " redraw licence: " + e.s);
      }
    }
  }
  assert.equal(redrawChecked, src.items.length, "all redraw items present in built kb/dist/imglib");
});


test("client strict top-up: another kind of the same disease is left off a Knowledge Library page", () => {
  const own = (n) => PURE.topicWords(n);
  const aitl = own("Angioimmunoblastic T-cell lymphoma"), h = PURE.headWord("Angioimmunoblastic T-cell lymphoma");
  assert.equal(h, "lymphoma");
  assert.equal(PURE.foreignHead("Hepatosplenic T-cell lymphoma pathology", aitl, h), true, "a different lymphoma");
  assert.equal(PURE.foreignHead("Extranodal NK/T cell lymphoma, nasal type", aitl, h), true);
  assert.equal(PURE.foreignHead("Subcutaneous Panniculitis-Like T-Cell Lymphoma", aitl, h), true);
  assert.equal(PURE.foreignHead("Lymphoma", aitl, h), false, "the plain parent stays");
  assert.equal(PURE.foreignHead("Lymph node with lymphoma", aitl, h), false);
  assert.equal(PURE.foreignHead("AITL Lymph Node Histology", aitl, h), false, "no head word, nothing to judge");
  assert.equal(PURE.foreignHead("Pneumococcal Lobar Pneumonia", own("Lobar pneumonia"), "pneumonia"), false, "the whole name is there");
  assert.equal(PURE.foreignHead("Aspiration pneumonia", own("Lobar pneumonia"), "pneumonia"), true);
  assert.equal(PURE.foreignHead("Hypokalemic Periodic Paralysis", own("Hypokalaemic periodic paralysis"), "paralysi"), false, "spelling");
  assert.equal(PURE.headWord("Diabetes mellitus type 2"), "", "a number is no head");
});

test("viewer v3 liquid glass: neutral chrome, symmetrical capsule, no boxy Prev/Next/Report (owner 2026-12-19)", () => {
  const js = fs.readFileSync(path.join(ROOT, "image-library.js"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "image-library.css"), "utf8");
  assert.ok(!js.includes("igl-vnav"), "boxy nav buttons gone");
  assert.ok(!/>‹ Prev|Next ›|>Report</.test(js), "no Prev/Next/Report text buttons");
  for (const cls of ["igl-vbtn", "igl-vpos", "igl-vprog", "igl-vedge", "igl-vmeta", "igl-vgrab", "igl-vchips", "igl-chrome-off", "igl-vamb", "igl-veye", "igl-vfoot", "igl-vsep"])
    assert.ok(js.includes(cls) && css.includes("." + cls), cls + " wired in JS and CSS");
  assert.ok(js.includes('aria-label="Report this image"'), "report is an icon button with a label");
  assert.ok(js.includes('"ArrowRight"') && js.includes('"ArrowLeft"'), "keyboard arrows navigate");
  assert.ok(js.includes("g.dismiss") && js.includes("closeViewer()"), "swipe down closes");
  assert.ok(css.includes("body.dark .igl-viewer"), "viewer follows light and dark");
  assert.ok(css.includes("prefers-reduced-motion"), "reduced motion respected");
  assert.ok(css.includes("env(safe-area-inset-top)") && css.includes("env(safe-area-inset-bottom)"), "safe areas respected");
  assert.ok(css.includes("backdrop-filter:blur(26px) saturate(190%)"), "liquid glass material with blur and saturation");
  assert.ok(css.includes("--igl-glass:linear-gradient(180deg,rgba(255,255,255,.74)"), "milky glass has body, not pure transparency");
  assert.ok(css.includes("rgba(66,66,74,.64)"), "smoked glass in dark");
  assert.ok(css.includes('"-apple-system"') || css.includes("-apple-system"), "SF Pro system type");
  assert.ok(!/\.igl-vmeta h2\{[^}]*Georgia/.test(css), "no serif title");
  assert.ok(!css.includes("#0b6e63") && !css.includes("#4fd8c4"), "no teal in viewer chrome");
  assert.ok(/\.igl-veye\{[^}]*color:var\(--igl-ink2\)/.test(css), "eyebrow neutral, not teal");
  assert.ok(/\.igl-vprog span\{[^}]*background:var\(--igl-ink\)/.test(css), "progress neutral");
  assert.ok(css.includes("grid-template-columns:52px 1px minmax(0,1fr) 1px 52px"), "capsule zones symmetrical, counter centred");
  assert.ok(css.includes("border-radius:32px"), "Apple squircle caption card");
  assert.ok(js.includes("igl-vzoom") && js.includes('data-igl="vreset"'), "zoom reset pill when zoomed");
  assert.ok(js.includes("viewerMomentum"), "pan momentum");
  assert.ok(css.includes("will-change:transform"), "transform-only zoom, no jitter");
});
