// The 3D onboarding's app side (onboard-3d.js): who gets it, what is accepted from its frame, and that it is wired and shipped.
import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs"; import { createRequire } from "node:module";
const req = createRequire(import.meta.url), O = req("../onboard-3d.js"), P = req("../onboard-persona.js"), rd = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
test("the off switch wins, and a phone that cannot draw it never gets it", () => {
  assert.equal(O.allowed(null, { webgl2: true }), true); assert.equal(O.allowed("0", { webgl2: true }), false); assert.equal(O.allowed("1", { webgl2: false }), false);
  assert.equal(O.allowed(null, { webgl2: true, memory: 2 }), false); assert.equal(O.allowed(null, { webgl2: true, memory: 4 }), true); assert.equal(O.allowed(null, { webgl2: true, still: true }), false);
});
test("only known roles and plain act ids come through", () => {
  assert.equal(O.clean(null), null); assert.equal(O.clean({ role: "admin" }), null);
  assert.deepEqual(O.clean({ role: "resident", specialty: "Cardiology", first: "kxlearn", tools: ["kxlearn", "<b>", "codeblue"] }), { role: "resident", specialty: "Cardiology", first: "kxlearn", tools: ["kxlearn", "codeblue"], other: false });
  assert.equal(O.clean({ role: "student", first: "<img>" }).first, null);
});
test("its roles, specialties and tools are the app's own", () => {
  assert.deepEqual([...O.ROLES].sort(), P.ROLES.map((r) => r.id).sort());
  const html = rd("onboard-3d.html"); for (const s of P.TOP_SPECS) assert.ok(html.includes(s), s + " is missing from the 3D page");
});
test("it is loaded before onboard-v2.js, bundled, and the shipped page is the built one", () => {
  const ix = rd("index.html"), a = ix.indexOf('"/onboard-3d.js?v='), b = ix.indexOf('"/onboard-v2.js?v='); assert.ok(a > 0 && a < b);
  assert.match(rd("scripts/build-www.sh"), /for f in index\.html onboard-3d\.html /); assert.equal(rd("onboard-3d.html"), rd("vault/design/onboarding-3d/StewardMD-3D.html"));
  assert.match(rd("onboard-v2.js"), /n === 10 && open3d\(\)/); assert.match(rd("swipe-back.js"), /SMD_OB3D\.back\(\)/);
});
test("nothing in the page loads from the network, and no em-dash is shown", () => {
  const html = rd("onboard-3d.html"); assert.doesNotMatch(html, /<(?:script|img|link)[^>]+(?:src|href)="https?:/); assert.ok(!html.includes("\u2014"), "em-dash");
});
