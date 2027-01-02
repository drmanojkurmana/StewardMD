// Owner phacoemulsification plates (owner 2026-12-21): two StewardMD
// original plates in Eye (Ophthalmology), appended after redraw into
// eye-extra.json so existing topic/placement indices never move.
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { writeIndex, buildTopics } from "../tools/build-image-library.mjs";

const require = createRequire(import.meta.url);
const PURE = require("../image-library.js");
const root = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));

const plates = read("kb/imglib/owner-plates.json");
assert.equal(plates.items.length, 2, "two owner plates");
assert.equal(plates.licence, "StewardMD original");
for (const m of plates.items) {
  assert.equal(m.system, "Ophthalmology");
  assert.ok(/^data:image\/webp;base64,/.test(String(m.data || "")), "plate pixels ship inlined as a data URI: " + m.file);
  assert.ok(m.tags.includes("phacoemulsification") && m.tags.includes("cataract surgery"), "tags");
}

const extra = read("kb/dist/imglib/eye-extra.json");
assert.equal(extra.system, "eye");
assert.equal(extra.items.length, 2);
for (const e of extra.items) {
  assert.equal(e.o, "stewardmd");
  assert.equal(e.cr, "StewardMD");
  assert.equal(e.li, "StewardMD original");
  assert.equal(PURE.attribLabel(e), "StewardMD Original", "only label shown");
  assert.equal(e.k, "Illustration");
  assert.equal(e.ex, 1);
  assert.ok(PURE.matches(e, "phaco"), "search phaco finds it: " + e.t);
  assert.ok(PURE.matches(e, "phacoemulsification cataract"), "search words find it");
  assert.ok(PURE.isHorizontal(e), "horizontal plate gets rotate option");
}
assert.ok(extra.items[0].t.includes("clear corneal incision"));
assert.ok(extra.items[1].t.includes("steps A to E"));
assert.ok(extra.items[1].c.includes("capsulorhexis") && extra.items[1].c.includes("intraocular lens"));

const idx = read("kb/dist/imglib/index.json");
const eye = idx.systems.find((s) => s.slug === "eye");
assert.equal(eye.count, eye.baseCount + eye.redrawCount + eye.extraCount, "eye count adds up");
assert.equal(eye.extraCount, 2);
assert.equal(idx.total, idx.systems.reduce((n, s) => n + s.count, 0), "total adds up");
assert.equal(idx.extraTotal, 2);

const topics = read("kb/dist/imglib/topics.json");
const ei = topics.sys.indexOf("eye");
assert.equal(topics.bc[ei], eye.baseCount);
assert.equal(topics.rc[ei], eye.redrawCount);
const start = eye.baseCount + eye.redrawCount;
for (const ref of [[ei, start], [ei, start + 1]]) {
  assert.ok(topics.t.phacoemulsification.some((r) => r[0] === ref[0] && r[1] === ref[1]),
    "topic ref for plate at " + ref[1]);
}

// Builder: extra items write to <slug>-extra.json, counts and topics rc agree.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "imglib-extra-"));
const data = {
  total: 3,
  systems: [{ slug: "eye", name: "Eye", count: 3, baseCount: 1, redrawCount: 1, extraCount: 1, sample: "/a.webp" }],
  bySystem: { eye: [
    { s: "/a.webp", t: "Base", c: "base", o: "stewardmd" },
    { s: "/b.webp", t: "Redraw", c: "redraw", o: "stewardmd", rf: 1 },
    { s: "/media/plates/p.webp", t: "Phacoemulsification plate", c: "phacoemulsification", o: "stewardmd", ex: 1 },
  ] },
};
writeIndex(tmp, data);
assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, "eye.json"), "utf8")).items.length, 1);
assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, "eye-redraw.json"), "utf8")).items.length, 1);
assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, "eye-extra.json"), "utf8")).items[0].t, "Phacoemulsification plate");
const widx = JSON.parse(fs.readFileSync(path.join(tmp, "index.json"), "utf8"));
assert.equal(widx.extraTotal, 1);
assert.equal(widx.systems[0].extraCount, 1);
const wt = buildTopics(data, root);
assert.deepEqual(wt.bc, [1]);
assert.deepEqual(wt.rc, [1]);

// Runtime + bundle wiring.
const js = fs.readFileSync(path.join(root, "image-library.js"), "utf8");
assert.ok(js.includes('slug + "-extra.json"'), "extra file always loads");
assert.ok(js.includes("s.baseCount + (s.extraCount || 0)"), "count includes extra when redraw off");
const www = fs.readFileSync(path.join(root, "scripts/build-www.sh"), "utf8");
assert.ok(extra.items.every((e) => /^data:image\/webp;base64,/.test(e.s) && e.s.length > 50000), "plates inlined as data URIs (connector cannot push binary)");
assert.ok(fs.readFileSync(path.join(root, "index.html"), "utf8").includes("unslop4-phaco1"), "index token");
assert.ok(fs.readFileSync(path.join(root, "sw.js"), "utf8").includes("-phaco1"), "sw CACHE");

console.log("add-phaco-images assertions pass");
