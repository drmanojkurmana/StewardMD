// The 3D onboarding's app side (onboard-3d.js): who gets it, what is accepted from its frame, and that it is wired and shipped.
import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync, readdirSync } from "node:fs"; import { createRequire } from "node:module";
const req = createRequire(import.meta.url), O = req("../onboard-3d.js"), P = req("../onboard-persona.js"), rd = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
test("only the off switch keeps it away: every phone can show pictures", () => {
  assert.equal(O.allowed(null), true); assert.equal(O.allowed("1"), true); assert.equal(O.allowed("0"), false);
});
test("every picture the page can ask for is in the bundle, and the bundle is copied", () => {
  const html = rd("onboard-3d.html"), has = new Set(readdirSync(new URL("../onboard-3d/", import.meta.url)));
  const acts = [...rd("vault/design/onboarding-3d/src/data.js").matchAll(/\['([a-z0-9]+)', '[^']+'\]/g)].map((m) => m[1]); const h = rd("home.js"), a0 = h.indexOf("var HOME_TOOLS = ["), app = [...h.slice(a0, h.indexOf("\n  ];", a0)).matchAll(/^\s*\{ act: "(\w+)"/gm)].map((m) => m[1]); assert.deepEqual([...acts].sort(), [...app].sort(), "every tool in the app has its picture here");
  for (const a of acts) for (const f of [`t-${a}.webp`, `t-${a}-d.webp`, `s-${a}.webp`]) assert.ok(has.has(f), f);
  const rooms = new Set([...rd("vault/design/onboarding-3d/src/data.js").match(/ROOM = \{[\s\S]*?\};|PLACE_ROOM = \[.*?\]/g).join(" ").matchAll(/: '([a-z]+)'|'([a-z]{3,8})'[,\]]/g)].map((m) => m[1] || m[2])); assert.ok(rooms.size >= 19);
  for (const r of rooms) for (const f of [`${r}.webp`, `${r}-d.webp`]) assert.ok(has.has(f), f);
  for (let i = 0; i < 20; i++) assert.ok(has.has(`cap-${String(i).padStart(2, "0")}.webp`)); assert.ok(html.includes("onboard-3d/")); assert.match(rd("scripts/build-www.sh"), /onboard-3d/);
});
test("the welcome screen never changes the role by itself, and Ask MaiK is in every toolkit", () => {
  const src = rd("vault/design/onboarding-3d/src/main.js"); assert.ok(!/setInterval|swap\(/.test(src));
  for (const r of P.ROLES) for (const s of P.needsSpecialty(r.id) ? P.TOP_SPECS : [""]) assert.ok(P.toolsFor(r.id, s).includes("askai"), r.id + " " + s);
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
