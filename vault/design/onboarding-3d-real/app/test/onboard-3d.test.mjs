// The 3D onboarding's app side (onboard-3d.js): who gets it, what is accepted from its frame, and that it is wired and shipped.
import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync, readdirSync, statSync } from "node:fs"; import { createRequire } from "node:module";
const req = createRequire(import.meta.url), O = req("../onboard-3d.js"), P = req("../onboard-persona.js"), rd = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const ob = (f) => new URL("../onboard-3d/" + f, import.meta.url), src = (f) => rd("vault/design/onboarding-3d/src/" + f);
test("only the off switch keeps it away", () => {
  assert.equal(O.allowed(null), true); assert.equal(O.allowed("1"), true); assert.equal(O.allowed("0"), false);
});
test("every building, room and corridor the page can walk into is in the app, whole", () => {
  const main = src("main.js"), rooms = src("data.js").match(/ROOMS = \{[\s\S]*?\};/)[0], dirs = new Set(readdirSync(ob("")).filter((d) => d !== "models"));
  const want = new Set([...[...(main.match(/walkFor = \{[^}]*\}/)[0] + main.match(/WING = \{[^}]*\}/)[0]).matchAll(/'([a-z][a-z-]+)'(?!:)/g)].map((m) => m[1]), ...[...rooms.matchAll(/: \['([a-z]+)', '[^']*'(?:, '([a-z]+)')?/g)].flatMap((m) => m.slice(1).filter(Boolean)), "duty"]);
  assert.ok(want.size >= 27, "the page names its places: " + [...want]); for (const w of want) assert.ok(dirs.has(w), "place missing from onboard-3d/: " + w);
  for (const d of dirs) { const J = JSON.parse(readFileSync(ob(d + "/place.json"), "utf8")), light = readFileSync(ob(d + "/light.bin")), end = Math.max(...Object.values(J.pack).map(([a, n]) => a + n));
    assert.equal(J.bin, 1, d); assert.equal(light.length, end, d + ": light.bin is cut short"); assert.equal(readFileSync(ob(d + "/shapes.bin")).length, J.size["shapes.bin"], d);
    for (const k in J.keys) for (const f of [`v-${k}.webp`, `z-${k}.webp`]) { const [a, n] = J.pack[f]; assert.equal(light.toString("latin1", a, a + 4), "RIFF", d + " " + f); assert.ok(n > 60, d + " " + f); } }
});
test("every tool in the app has its own real object, and the six buildings are there", () => {
  const has = new Set(readdirSync(ob("models"))), h = rd("home.js"), a0 = h.indexOf("var HOME_TOOLS = ["), app = [...h.slice(a0, h.indexOf("\n  ];", a0)).matchAll(/^\s*\{ act: "(\w+)"/gm)].map((m) => m[1]);
  const acts = [...src("data.js").split("export const ROOMS")[0].matchAll(/\['([a-z0-9]+)', '[^']+'\]/g)].map((m) => m[1]); assert.deepEqual([...acts].sort(), [...app].sort(), "every tool in the app has its place here");
  for (const a of app) for (const f of [`t-${a}2.bin`, `t-${a}.webp`, `t-${a}_sh.webp`]) assert.ok(has.has(f), f);
  for (const b of ["college", "hospital", "hospnight", "phc", "tower", "clinic", "cancer"]) for (const f of [b + "2.bin", b + ".webp", b + "_env.webp"]) assert.ok(has.has(f), f);
});
test("the app copies all of it, and it stays under its size limit", () => {
  assert.match(rd("scripts/build-www.sh"), /cp -R onboard-3d\/\. "\$WWW\/onboard-3d\/"/); const size = (u) => readdirSync(u, { withFileTypes: true }).reduce((a, e) => a + (e.isDirectory() ? size(new URL(e.name + "/", u)) : statSync(new URL(e.name, u)).size), 0);
  const mb = size(ob("")) / 1e6; assert.ok(mb < 75, mb.toFixed(1) + " MB");
});
test("the role never changes by itself, and Ask MaiK is in every toolkit", () => {
  const m = src("main.js"); for (const x of m.matchAll(/setInterval\([\s\S]{0,900}?, \d+\)/g)) assert.ok(!/setRole\(|turn\(/.test(x[0]), "a timer changes the role");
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
