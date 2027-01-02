// The 3D onboarding's app side (onboard-3d.js): who gets it, what is accepted from its frame, and that it is wired and shipped.
import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync, readdirSync } from "node:fs"; import { createRequire } from "node:module";
const req = createRequire(import.meta.url), O = req("../onboard-3d.js"), P = req("../onboard-persona.js"), rd = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
import { pack, crc32 } from "../tools/onboard-3d-media.mjs";
const V = "vault/design/onboarding-3d-real/", ob = (f) => new URL("../" + V + "app/onboard-3d/" + f, import.meta.url), src = (f) => rd(V + "src/" + f), LIST = JSON.parse(rd("onboard-3d-pack.json"));
test("who gets it: not when switched off, without 3D graphics or on a phone with little memory", () => {
  const good = { webgl2: true, memory: 8 }; assert.equal(O.allowed(null, good), true); assert.equal(O.allowed("0", good), false); assert.equal(O.allowed(null, { webgl2: true }), true);
  assert.equal(O.allowed(null, { webgl2: false }), false); assert.equal(O.allowed("1", { webgl2: false }), false); assert.equal(O.allowed(null, { webgl2: true, memory: 2 }), false); assert.equal(O.allowed("1", { webgl2: true, memory: 2 }), true);
  for (const [gb, ok] of [[2.1, false], [2.95, false], [3.1, false], [3.7, true], [4, true], [8.05, true]]) assert.equal(O.allowed(null, { webgl2: true, memory: gb }), ok, gb + " GB");
  assert.equal(O.allowed(null, { webgl2: true, memory: 8, died: true }), false, "the app was closed under the tour once"); assert.equal(O.allowed("1", { webgl2: true, died: true }), true);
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
const P0 = pack();
test("the app ships only the list of the 3D files; the list is the one of these very files", () => {
  assert.deepEqual(LIST, JSON.parse(JSON.stringify(P0.list)), "run: node tools/onboard-3d-media.mjs"); assert.ok(LIST.total < 75e6);
  const b = rd("scripts/build-www.sh"); assert.match(b, /for f in index\.html onboard-3d\.html onboard-3d-world\.html onboard-3d-pack\.json /); assert.doesNotMatch(b, /cp -R onboard-3d\//);
  assert.equal(O.crc32(Buffer.from("123456789")), 0xcbf43926); assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
});
// a pretend phone and server: serve(name, try number) -> bytes, or an error
function phone(serve, cache = new Map()) {
  const tries = {}, told = [], env = { base: "", online: () => env.net !== false, tell: (s) => told.push(s), wait: (ms, f) => setTimeout(f, ms >= 20000 ? 400 : 1), clear: clearTimeout, asked: 0,
    cache: { match: async (k) => (cache.has(k) ? new Response(cache.get(k)) : undefined), put: async (k, r) => { cache.set(k, await r.arrayBuffer()); }, keys: async () => [...cache.keys()].map((url) => ({ url })), delete: async (r) => cache.delete(r.url || r) } };
  env.fetches = [async (u) => { env.asked++; const n = u.replace(".bin", ""), k = LIST.parts.findIndex((p) => p[0] === n); tries[n] = (tries[n] || 0) + 1; return serve(k, tries[n]); }];
  return { env, told, cache, load: O.makeLoad(LIST, env) };
}
const good = (k) => new Response(P0.data[k]);
test("everything is downloaded and checked, the bar never goes back, and a second visit downloads nothing", async () => {
  const a = phone(good); await a.load.start(); assert.equal(a.load.got(), LIST.total); assert.equal(a.env.asked, LIST.parts.length);
  let was = 0; for (const s of a.told) { assert.ok(s.got >= was, "the bar went back"); was = s.got; } assert.equal(was, LIST.total);
  for (const f of ["college/light.bin", "college/place.json", "models/t-askai.webp"]) assert.ok(Buffer.from(await a.load.file(f)).equals(readFileSync(ob(f))), f);
  await assert.rejects(a.load.file("nothing/place.json")); await assert.rejects(a.load.file("constructor"));
  a.cache.set("https://stewardmd.in/__smd_ob3d/old", new ArrayBuffer(4)); const b = phone(good, a.cache); await b.load.start(); assert.equal(b.env.asked, 0); assert.equal(b.told.at(-1).need, 0); b.load.tidy(); await new Promise((r) => setTimeout(r, 20)); assert.ok(!a.cache.has("https://stewardmd.in/__smd_ob3d/old"));
});
test("wrong bytes, a dropped line and a silent server are tried again; what is already there is kept", async () => {
  const cut = (k) => new Response(P0.data[k].subarray(0, 1000)), bent = (k) => { const b = Buffer.from(P0.data[k]); b[7] ^= 1; return new Response(b); };
  const a = phone((k, t) => { if (t > 1) return good(k); if (k % 9 === 1) return cut(k); if (k % 9 === 2) return bent(k); if (k % 9 === 3) throw new Error("line dropped"); if (k === 4) return new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(P0.data[k].subarray(0, 500))); } })); if (k % 9 === 5) return new Response("", { status: 503 }); return good(k); });
  await a.load.start(); assert.equal(a.load.got(), LIST.total); assert.ok(a.told.some((s) => s.trouble === "lost")); for (const [k, v] of a.cache) assert.equal(crc32(new Uint8Array(v)), LIST.parts.find((p) => k.endsWith(p[0]))[2]);
  a.cache.delete("https://stewardmd.in/__smd_ob3d/" + LIST.parts[5][0]); const b = phone(good, a.cache); await b.load.start(); assert.equal(b.env.asked, 1, "it carries on where it stopped");
});
test("no internet: it says so and never starts; it finishes by itself when the internet is back", async () => {
  let net = false, over = false; const a = phone((k) => { if (!net) throw new Error("offline"); return good(k); }); a.env.net = false; const p = a.load.start().then(() => { over = true; }); await new Promise((r) => setTimeout(r, 150)); assert.equal(over, false); assert.equal(a.told.at(-1).trouble, "offline"); net = true; a.env.net = true; await p; assert.equal(a.load.got(), LIST.total);
  const c = phone(() => { throw new Error("x"); }); const q = c.load.start(); setTimeout(() => c.load.stop(), 20); await assert.rejects(q); const n = c.env.asked; await new Promise((r) => setTimeout(r, 60)); assert.ok(c.env.asked <= n + 4, "Skip stops the download");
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
  const html = rd("onboard-3d-world.html"); for (const s of P.TOP_SPECS) assert.ok(html.includes(s), s + " is missing from the 3D page");
});
test("it is loaded before onboard-v2.js, the new tour is on, and the first one is still there to go back to", () => {
  const ix = rd("index.html"), a = ix.indexOf('"/onboard-3d.js?v='), b = ix.indexOf('"/onboard-v2.js?v='); assert.ok(a > 0 && a < b); assert.equal(O.WORLD, true); assert.match(O.SRC, /^\/onboard-3d-world\.html\?v=/); assert.match(O.LITE, /^\/onboard-3d\.html\?v=/);
  assert.equal(rd("onboard-3d.html"), rd("vault/design/onboarding-3d/StewardMD-3D.html")); assert.match(rd("onboard-v2.js"), /n === 10 && open3d\(\)/); assert.match(rd("swipe-back.js"), /SMD_OB3D\.back\(\)/);
});
test("the opening is one picture: no quote screen in between, no gold swarm in the capsule, and signed-in clinicians do not wait", () => {
  const ix = rd("index.html"); assert.match(ix, /__smdOb3w="wait"/); assert.match(ix, /one-opening/); assert.match(ix, /ac\.type!=="guest"/); assert.match(rd("onboard-v2.js"), /__smdOb3w = "no"/);
  assert.doesNotMatch(src("main.js"), /burst\('(?:burst|jar)'\)/); assert.match(src("stage.js"), /dustS = \{ mode: 'jar', stir: 0, vis: 0 \}/);
});
test("nothing in the page loads from the network, and no em-dash is shown", () => {
  const html = rd("onboard-3d-world.html") + rd("onboard-3d.js"); assert.doesNotMatch(html, /<(?:script|img|link)[^>]+(?:src|href)="https?:/); assert.ok(!html.includes("\u2014"), "em-dash");
});

test("a web page that is refused every file counts it; one byte, or no internet, starts the count again", () => {
  const f = O.refused; let n = 0; for (let i = 0; i < 8; i++) n = f({ trouble: "lost", got: 0 }, n); assert.equal(n, 8);
  assert.equal(f({ trouble: "lost", got: 5 }, 7), 0); assert.equal(f({ trouble: "offline", got: 0 }, 7), 0); assert.equal(f({ trouble: null, got: 0 }, 7), 0);
});

test("one tool at a time: its own words for the first departments, every shown tool in a doctor's day once, and kits as in the app", async () => {
  const W = await import("data:text/javascript," + encodeURIComponent(src("why.js"))), names = [...src("data.js").split("export const ROOMS")[0].matchAll(/\['([a-z0-9]+)', '([^']+)'\]/g)].map((m) => [m[1], m[2]]), of = Object.fromEntries(names);
  const day = W.DAY.flatMap((d) => d.k); assert.deepEqual([...day].sort(), names.map((x) => x[1]).filter((n) => n !== "Bedside dosing" && n !== "Review content").sort(), "a doctor's day holds every tool once"); assert.match(src("data.js"), /'Bedside dosing', 'Review content', 'KardiQ X AI', 'ThoreX AI', 'SknX AI', 'FundX AI', 'OncoTree', 'Cancer Staging', \.\.\.\(ios\(\) \? \['Neonatal'\]/);
  for (const s of ["Internal Medicine", "Neurology"]) for (const a of P.toolsFor("resident", s).slice(0, 3)) { const w = W.WHY[of[a]]; assert.ok(w && w.when.length === 2 && w.does && w.get && w.tag, s + ": " + of[a]); }
  for (const n in W.WHY) assert.ok(day.includes(n), n); const kits = src("kits.js"); assert.ok(kits.includes(P.toolsFor("resident", "Neurology").slice(0, 3).map((a) => of[a]).join("', '")) || P.toolsFor("resident", "Neurology").slice(0, 3).every((a) => kits.includes(of[a])), "run: node kits.mjs");
});
test("every specialty the app knows opens a room in the 3D, for residents, consultants and clinic doctors", async () => {
  const D = await import("../vault/design/onboarding-3d-real/src/data.js"), T = (await import("../onboard-tales.js")).default, K = await import("../vault/design/onboarding-3d-real/src/kits.js");
  const all = Object.keys(T.SPEC); assert.ok(all.length > 50);
  for (const id of ["resident", "consultant", "clinic"]) { const r = D.ROLES.find((x) => x.id === id); for (const s of all) { assert.ok(r.choices[s] && r.choices[s].length, id + ": " + s); assert.ok(D.ROOMS[s], s); } for (const s in D.EXTRA) assert.equal(K.MORE[id + "|" + s].length, 8, id + ": " + s); }
});
test("the emergency and ward tools open the app's own files, and none is still marked unfinished", () => {
  const js = src("own-tools.js"); assert.doesNotMatch(js, /wip: 1/);
  for (const n of ["Code Blue", "Insulin", "Electrolytes", "Bedside tools", "Neonatal", "Ward Sync", "ICU and Ward", "SURGx", "Drugs", "Scan Meds", "ONCQIS", "FollowCare", "MAiTRI", "Specialty Kits", "Documents", "Colleagues", "ResearchMD"]) assert.ok(js.includes(`'${n}': { box: '`), n);
  for (const [, l] of js.matchAll(/seq\(\[([^\]]+)\]\)/g)) for (const [, f] of l.matchAll(/'([^']+)'/g)) assert.ok(rd(f).length, f);
  assert.doesNotMatch(js, /ghisDisconnect/); assert.match(rd("neo-flags.js"), /function held\(\)[^}]*=== "ios"/);
});
test("Start Case and ONCQIS say what the app's own pages say", () => {
  const abm = rd("kb/clinical-protocols/acute-bacterial-meningitis.json"), t = src("tries.js"); assert.ok(abm.includes("cultures, dexamethasone and antibiotics first, then CT, then LP if safe") && t.includes("Cultures, dexamethasone and antibiotics first, then CT, then LP if safe"));
  assert.ok(abm.includes("never delay the first dose for LP or imaging") && t.includes("Never delay the first dose for LP or imaging"));
  const o = JSON.parse(rd("kb/oncotree/colorectal.json")), n = (i) => o.nodes.find((x) => x.id === i), own = src("own-tools.js"); assert.match(o.subtitle, /NCCN Colon Cancer Version 3\.2026/); assert.ok(own.includes("NCCN Colon 3.2026"));
  for (const [i, k] of [["n_colon_mmr", "pmmr"], ["n_colon_stage_pmmr", "s3"], ["n_colon_iii_idea", "low"]]) assert.ok(n(i).options.some((x) => x.id === k) && own.includes(`[data-ot-opt=${k}]`)); assert.match(n("n_tx_colon_iii_low").title, /CAPOX 3 months \(preferred\)/);
});
test("Skip on the loading screen: hidden at first, one minute, and gone when everything is there", () => {
  const js = rd("onboard-3d.js"); assert.match(js, /SKIP_MS = 60000/); assert.match(js, /data-skip style='visibility:hidden'/); assert.doesNotMatch(src("main.js"), /data-act="(?:quit|other)"/);
});
test("Neûron plays the app's own Lesion Lab, and the files it opens are in the app", () => {
  const js = src("labs.js"); assert.match(js, /'\/neuron-brain\.mjs'/); assert.match(js, /NEURON_LOADER\.load\(\)/); assert.match(js, /_labs\.words\(X\)/);
  const M = req("../neuron-models/lesion.js"); for (const k of js.match(/const NAME = \{(.*?)\};/)[1].matchAll(/'?([\w-]+)'?: '/g)) assert.ok(M.SPOTS[k[1]], k[1] + " is a place in the lab");
  const app = rd("neuron-lesion.js"); for (const q of ["Water... me... water.", "The table went blue for the running, you know, all of them."]) assert.ok(app.includes(q) && js.includes(q), q);
  const why = src("why.js"); for (const [f, n] of [["neuron/stroke/cases.json", "20 patients"], ["neuron/eeg/cases.json", "24 records"], ["neuron/nerve/cases.json", "16 studies"]]) { const c = JSON.parse(rd(f)); assert.equal((c.cases || c).length, parseInt(n)); assert.ok(why.includes(n), n); }
});
test("Guides shows the app's own protocols word for word, and the coma score uses the app's own words", async () => {
  const { GUIDES: G } = await import("data:text/javascript," + encodeURIComponent(src("guides.js"))), dir = new URL("../kb/clinical-protocols/", import.meta.url), all = readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith(".json")).map((f) => readFileSync(new URL(String(f), dir), "utf8")).join("\n");
  assert.equal(G.p.length, 3); for (const p of G.p) for (const [a, b] of p.steps) for (const t of [a, b]) assert.ok(all.includes(JSON.stringify(t).slice(1, -1)), t);
  const calc = rd("calculators.js"), g = calc.slice(calc.indexOf('{ id:"gcs", cat:'), calc.indexOf('{ id:"gcs", cat:') + 1600); for (const [, v, t] of src("tries.js").split("const GCS = ")[1].split(";")[0].matchAll(/\['(\d)', '([^']+)'\]/g)) assert.ok(g.includes(`t:"${t} (${v})"`), t);
});

test("the tour marks what needs Pro, on tools it really shows, and the Pro page promises nothing else", async () => {
  const { PRO, TOOL } = await import(new URL("../vault/design/onboarding-3d-real/src/data.js", import.meta.url));
  for (const [n, v] of Object.entries(PRO)) { assert.ok(TOOL[n], n + " is a tool"); assert.match(v, /^(Part )?Pro$/); }
  for (const n of ["CliniX", "KardiQ X", "FollowCare", "Documents", "Ward Sync", "Ask MaiK"]) assert.ok(PRO[n], n + " is marked");
  const said = readFileSync(new URL("../onboard-persona.js", import.meta.url), "utf8") + readFileSync(new URL("../onboard-v2.js", import.meta.url), "utf8");
  assert.ok(!/tried stays free|are yours to use/.test(said));
});

test("the welcome runs before sign-in, so its vertigo patient is the light one inside the app", () => {
  const f = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8"), s = f("specialty-patient.mjs");
  assert.match(s.slice(s.indexOf("export async function vertigoView"), s.indexOf("export async function vertigoView") + 500), /light: window\.SMD_LIGHT_PATIENT/);
  assert.match(f("vault/design/onboarding-3d-real/src/own-tools.js"), /'Otós': host\([\s\S]{0,2600}window\.SMD_LIGHT_PATIENT = 1/);
  assert.match(f("onboard-3d-world.html"), /SMD_LIGHT_PATIENT/);
  assert.match(f("scripts/build-www.sh"), /WWW\/patient" -type f ! -name 'labyrinth-1\.glb'/); // the big ones are not in the bundle
});
