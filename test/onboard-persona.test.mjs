// onboard-persona.js: every role and specialty maps to a persona, every tool is a real Home tile,
// and every Pro line is a feature onboard-v2.js already lists as paid.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const P = require("../onboard-persona.js");

const home = readFileSync(new URL("../home.js", import.meta.url), "utf8");
const ACTS = new Set([...home.matchAll(/act:\s*"([a-z]+)"/g)].map((m) => m[1]));
const prof = readFileSync(new URL("../profile-setup.js", import.meta.url), "utf8");
const SPECS = JSON.parse("[" + prof.match(/var SPECIALITIES = \[([\s\S]*?)\];/)[1].replace(/\s+/g, " ") + "]");
const v2 = readFileSync(new URL("../onboard-v2.js", import.meta.url), "utf8");
const PAID = new Set([...v2.match(/var BUDGET = \{([\s\S]*?)\};/)[1].matchAll(/\["([^"]+)", "P"\]/g)].map((m) => m[1]));

test("every tool the persona map names is a real Home tile", () => {
  const named = new Set([].concat(
    ...Object.values(P.FAMILY).map((f) => f.tools), ...Object.values(P.SPEC_FIRST), ...Object.values(P.ROLE_ADD), P.EVERYDAY,
    ...SPECS.map((s) => P.toolsFor("consultant", s))));
  for (const a of named) assert.ok(ACTS.has(a), "not a Home tile: " + a);
});

test("every specialty in the profile list maps to a family with a story and a demo", () => {
  assert.ok(SPECS.length > 50);
  for (const role of ["resident", "consultant", "clinic"]) for (const s of SPECS) {
    const p = P.personaFor(role, s);
    assert.ok(P.FAMILY[p.family], s);
    assert.ok(p.story && p.tools.length >= 5, role + " " + s);
    assert.equal(new Set(p.tools).size, p.tools.length, "duplicate tool for " + s);
  }
  for (const s of P.TOP_SPECS) assert.ok(SPECS.includes(s), "chip not in the specialty list: " + s);
  for (const k of Object.keys(P.SPEC_FIRST)) assert.ok(SPECS.includes(k), "override for unknown specialty: " + k);
});

test("the specialty's own module comes first", () => {
  const first = (r, s) => P.toolsFor(r, s)[0];
  assert.equal(first("resident", "Ophthalmology"), "ophthalmos");
  assert.equal(first("resident", "Orthopaedics"), "osteon");
  assert.equal(first("resident", "Anaesthesiology"), "narke");
  assert.equal(first("consultant", "Obstetrics & Gynaecology"), "tokos");
  assert.equal(first("resident", "Neonatology"), "neo");
  assert.equal(first("consultant", "Cardiology"), "kxlearn");
  assert.equal(first("resident", "Dermatology, Venereology & Leprosy"), "sknx");
  assert.equal(first("clinic", "Internal Medicine"), "queue");
  assert.deepEqual(P.toolsFor("clinic", "Dermatology, Venereology & Leprosy").slice(0, 3), ["queue", "followcare", "sknx"]);
  assert.deepEqual(P.toolsFor("consultant", "Internal Medicine").slice(0, 3), ["antibiogram", "dosecalc", "syndromes"]);
  assert.deepEqual(P.toolsFor("resident", "Cardiology").slice(0, 3), ["kxlearn", "kardiox", "codeblue"]);
  for (const a of ["antibiogram", "narke"]) assert.equal(P.toolsFor("resident", "Cardiology").indexOf(a), -1, "cardiology does not get " + a);
  assert.ok(P.toolsFor("consultant", "Cardiology").includes("maitri"));
  assert.equal(first("student"), "prep");
  assert.equal(first("intern"), "prep");
});

test("families and demos per role", () => {
  assert.equal(P.familyOf("student"), "student");
  assert.equal(P.familyOf("intern", "General Surgery"), "intern");
  assert.equal(P.familyOf("resident", "Urology"), "surgery");
  assert.equal(P.familyOf("resident", "Emergency Medicine"), "icu");
  assert.equal(P.familyOf("consultant", "Paediatric Cardiology"), "paeds");
  assert.equal(P.familyOf("resident"), "medicine");
  assert.equal(P.personaFor("intern").demo, "intern", "interns assist and escalate; they do not pick the antibiotic");
  assert.ok(P.toolsFor("intern").indexOf("antibiogram") === -1);
  for (const s of ["Radiodiagnosis", "Pathology", "Psychiatry", "Anatomy"]) {
    const p = P.personaFor("consultant", s); assert.equal(p.family, "desk", s); assert.equal(p.demo, null); }
  assert.equal(P.toolsFor("resident", "Radiodiagnosis")[0], "atlas");
  assert.equal(P.toolsFor("consultant", "Radiodiagnosis").indexOf("followcare"), -1);
  assert.equal(P.familyOf("mo"), "mo"); assert.ok(!P.needsSpecialty("mo"));
  assert.equal(P.toolsFor("mo")[0], "codeblue"); assert.ok(P.toolsFor("mo").includes("docs"));
  assert.equal(P.proFor("mo").plan, "physician");
  assert.equal(P.personaFor("resident", "General Surgery").demo, "surgeon");
  assert.equal(P.personaFor("resident", "Cardiology").demo, null);
  assert.equal(P.personaFor("resident", "Cardiology").story, "s_cardiology_resident");
  assert.equal(P.personaFor("mo").story, "p_mo");
  assert.ok(P.needsSpecialty("resident") && P.needsSpecialty("clinic") && !P.needsSpecialty("student"));
});

test("residents get the thesis and logbook near the top; consultants get FollowCare", () => {
  const r = P.toolsFor("resident", "General Surgery");
  assert.ok(r.indexOf("research") > -1 && r.indexOf("research") < 5);
  assert.ok(r.indexOf("pglog") > -1 && r.indexOf("pglog") < 5);
  assert.ok(P.toolsFor("consultant", "Internal Medicine").indexOf("followcare") < 5);
});

test("Code Blue is in every toolkit, within the seven the toolkit shows (owner 2026-12-05)", () => {
  for (const r of P.ROLES.map((x) => x.id)) for (const s of ["", "General Surgery", "Ophthalmology", "Cardiology", "Internal Medicine", "Dermatology, Venereology & Leprosy", "Obstetrics & Gynaecology"]) {
    const i = P.toolsFor(r, s).indexOf("codeblue");
    assert.ok(i > -1 && i < 7, r + " / " + s + ": " + P.toolsFor(r, s).join(","));
  }
});

test("every Pro line is a feature onboard-v2 already lists as paid; plan by role", () => {
  assert.ok(PAID.size >= 8);
  const keyOf = {}; for (const [k, l] of Object.entries(P.PRO_LINES)) keyOf[l] = k;
  for (const k of Object.keys(P.PRO_LINES)) assert.ok(PAID.has(P.PRO_FEATURE[k]), "line without a paid feature: " + k);
  for (const lines of Object.values(P.PRO)) { assert.equal(lines.length, 3); for (const l of lines) assert.ok(keyOf[l], l); }
  assert.equal(P.proFor("student").plan, "student");
  assert.equal(P.proFor("resident", "Ophthalmology").plan, "pro");
  assert.equal(P.proFor("consultant", "Ophthalmology").plan, "physician");
  assert.ok(P.proFor("resident", "Ophthalmology").lines.includes("Your NMC PG eLogbook"));
});

test("no em-dash in app-facing text", () => {
  const src = readFileSync(new URL("../onboard-persona.js", import.meta.url), "utf8");
  for (const m of src.matchAll(/"([^"\n]*)"/g)) assert.ok(!/—/.test(m[1]), m[1]);
});
