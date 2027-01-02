import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url), at = (f) => new URL(".." + f, import.meta.url);
globalThis.window = globalThis;
globalThis.fetch = async (p) => ({ ok: existsSync(at(p)), json: async () => JSON.parse(readFileSync(at(p), "utf8")) });
window.SMD_MAIK_CARDS = require("../maik-cards.js");
window.SMD_MAIK_RAG = { TOPK: 3 };
const doc = { addEventListener() {}, getElementById: () => null, readyState: "loading" };
window.MEDDRUGS = { _list: Function("return [" + readFileSync(at("/drugs.js"), "utf8").match(/\{ cat:"[^\n]*generic:"[^\n]*\}/g).join(",\n") + "]")() };
new Function("window", "document", readFileSync(at("/drug-lexicon.js"), "utf8"))(window, doc);
new Function("window", "module", readFileSync(at("/drug-link.js"), "utf8"))(window, undefined);
new Function("window", "document", readFileSync(at("/maik-local.js"), "utf8"))(window, doc);

const L = window.SMD_MAIK_LOCAL;
const P = await L.loadProtocols();
await window.SMD_MAIK_CARDS.answer("dengue", [], () => false);

const j = JSON.parse(readFileSync(at("/kb/ai/maik-proto-vec.json"), "utf8"));
const v = new Int8Array(Buffer.from(j.v, "base64"));
function row(id, from = 0) {
  const n = j.ids.indexOf(id, from);
  assert.ok(n >= 0, "missing vector row for " + id);
  const a = Array.from(v.slice(n * j.dims, (n + 1) * j.dims)), m = Math.hypot(...a);
  return a.map((x) => x / m);
}
function mix(a, wa, b, wb) { return a.map((x, i) => x * wa + b[i] * wb); }
function cos(a, b) {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return d / (Math.sqrt(na * nb) || 1);
}
function scaledVec(id, targetScore) {
  const u = row(id, 0);
  const ortho = u.map((x, i) => (i % 2 ? -x : x));
  const dot = cos(u, ortho);
  const p = ortho.map((x, i) => x - dot * u[i]);
  const pm = Math.hypot(...p);
  const n = p.map((x) => x / pm);
  const rem = Math.sqrt(Math.max(0, 1 - targetScore * targetScore));
  return mix(u, targetScore, n, rem);
}

const BASE = () => ({
  RAG: window.SMD_MAIK_RAG,
  passages: [
    { heading: "Book > Chapter 1", text: "Other passage one." },
    { heading: "Book > Chapter 2", text: "Other passage two." }
  ]
});

test("(a) clear meaning winner keeps keyword page and adds meaning page as second passage", async () => {
  const was = window.SMD_MAIK_BOOK_VEC, wasFlag = window.SMD_MAIK_NEAR_OVERRIDE;
  const q = "19m cola urine 2d after sore throat, creatnin rising fast, what now?";
  window.SMD_MAIK_NEAR_OVERRIDE = true;
  window.SMD_MAIK_BOOK_VEC = { queryVec: async () => row("acute-glomerulonephritis-and-iga-nephropathy") };
  try {
    assert.equal((L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id, "acute-pharyngitis");
    await L.near(q);
    assert.equal((L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id, "acute-pharyngitis");
    const r = await L.withProtocol(BASE(), { question: q, asked: q, history: [] }, "maik-lite", P);
    assert.equal(r.passages.length, 3);
    assert.equal(r.passages[0].protocol, "acute-pharyngitis");
    assert.equal(r.passages[1].protocol, "acute-glomerulonephritis-and-iga-nephropathy");
    assert.ok(r.passages[0].heading.startsWith("StewardMD Protocol > "));
    assert.ok(r.passages[1].heading.startsWith("StewardMD Protocol > "));
    assert.ok(r.passages[0].text.length <= 600);
    assert.ok(r.passages[1].text.length <= 600);
    assert.equal(r.passages[0].curated, true);
    assert.equal(r.passages[1].curated, true);
    assert.equal(r.passages[2].heading, "Book > Chapter 1");
    assert.match(r.evidenceText, /\[1\] \(StewardMD Protocol >/);
    assert.match(r.evidenceText, /\[2\] \(StewardMD Protocol >/);
  } finally {
    window.SMD_MAIK_BOOK_VEC = was;
    window.SMD_MAIK_NEAR_OVERRIDE = wasFlag;
  }
});

test("(a2) clear meaning winner with keyword page inside top 5 and gap >= 0.05 adds second page", async () => {
  const was = window.SMD_MAIK_BOOK_VEC, wasFlag = window.SMD_MAIK_NEAR_OVERRIDE;
  const q = "pneumonia hypoxemia spo2 88 hfno 40l/min or niv?";
  const kw = row("community-acquired-pneumonia"), alt = row("acute-respiratory-failure-niv-hfnc");
  const qv = mix(alt, 0.72, kw, 0.28);
  assert.ok(cos(qv, alt) >= 0.72, "alt score should be >= 0.72");
  assert.ok(cos(qv, alt) - cos(qv, kw) >= 0.05, "gap should be >= 0.05");
  window.SMD_MAIK_NEAR_OVERRIDE = true;
  window.SMD_MAIK_BOOK_VEC = { queryVec: async () => qv };
  try {
    await L.near(q);
    assert.equal((L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id, "community-acquired-pneumonia");
    const r = await L.withProtocol(BASE(), { question: q, asked: q, history: [] }, "maik-lite", P);
    assert.equal(r.passages[0].protocol, "community-acquired-pneumonia");
    assert.equal(r.passages[1].protocol, "acute-respiratory-failure-niv-hfnc");
    assert.ok(r.passages[0].text.length <= 600);
    assert.ok(r.passages[1].text.length <= 600);
  } finally {
    window.SMD_MAIK_BOOK_VEC = was;
    window.SMD_MAIK_NEAR_OVERRIDE = wasFlag;
  }
});

test("(b) close scores or weak meaning score keep one page", async () => {
  const was = window.SMD_MAIK_BOOK_VEC, wasFlag = window.SMD_MAIK_NEAR_OVERRIDE;
  window.SMD_MAIK_NEAR_OVERRIDE = true;
  try {
    // Close scores: alt is slightly ahead of kw (gap < 0.05), both high.
    const qClose = "pneumonia hypoxemia spo2 88 hfno 40l/min or niv? close";
    const kw = row("community-acquired-pneumonia"), alt = row("acute-respiratory-failure-niv-hfnc");
    const qvClose = mix(alt, 0.56, kw, 0.44);
    assert.ok(cos(qvClose, alt) >= 0.72, "alt score should be >= 0.72");
    assert.ok(cos(qvClose, alt) - cos(qvClose, kw) < 0.05, "gap should be < 0.05");
    window.SMD_MAIK_BOOK_VEC = { queryVec: async () => qvClose };
    await L.near(qClose);
    const r1 = await L.withProtocol(BASE(), { question: qClose, asked: qClose, history: [] }, "maik-lite", P);
    assert.deepEqual(r1.passages.filter((x) => x.protocol).map((x) => x.protocol), ["community-acquired-pneumonia"]);

    // Weak top score (< 0.72) even though keyword page is unrelated.
    const qWeak = "hypertension review weakscore";
    const qvWeak = scaledVec("scabies", 0.68);
    assert.ok(cos(qvWeak, row("scabies")) < 0.72 && cos(qvWeak, row("scabies")) > 0.65);
    window.SMD_MAIK_BOOK_VEC = { queryVec: async () => qvWeak };
    await L.near(qWeak);
    const r2 = await L.withProtocol(BASE(), { question: qWeak, asked: qWeak, history: [] }, "maik-lite", P);
    assert.deepEqual(r2.passages.filter((x) => x.protocol).map((x) => x.protocol), ["hypertension-management-india"]);
  } finally {
    window.SMD_MAIK_BOOK_VEC = was;
    window.SMD_MAIK_NEAR_OVERRIDE = wasFlag;
  }
});

test("(c) kill switch SMD_MAIK_NEAR_OVERRIDE === false keeps only the keyword page", async () => {
  const was = window.SMD_MAIK_BOOK_VEC, wasFlag = window.SMD_MAIK_NEAR_OVERRIDE;
  const q = "19m cola urine 2d after sore throat, creatnin rising fast, what now? flagoff";
  window.SMD_MAIK_BOOK_VEC = { queryVec: async () => row("acute-glomerulonephritis-and-iga-nephropathy") };
  try {
    window.SMD_MAIK_NEAR_OVERRIDE = true;
    await L.near(q);
    window.SMD_MAIK_NEAR_OVERRIDE = false;
    const r = await L.withProtocol(BASE(), { question: q, asked: q, history: [] }, "maik-lite", P);
    assert.deepEqual(r.passages.filter((x) => x.protocol).map((x) => x.protocol), ["acute-pharyngitis"]);
  } finally {
    window.SMD_MAIK_BOOK_VEC = was;
    window.SMD_MAIK_NEAR_OVERRIDE = wasFlag;
  }
});

test("(d) lab-finding pick, child page swap, and special override are never overridden", async () => {
  const was = window.SMD_MAIK_BOOK_VEC, wasFlag = window.SMD_MAIK_NEAR_OVERRIDE;
  window.SMD_MAIK_NEAR_OVERRIDE = true;
  try {
    // Lab finding (labProtocolId -> hyperkalaemia)
    const qLab = "hypertension patient, K 6.8";
    assert.equal(L.labProtocolId(qLab), "hyperkalaemia");
    window.SMD_MAIK_BOOK_VEC = { queryVec: async () => row("hypertension-management-india") };
    await L.near(qLab);
    const rLab = await L.withProtocol(BASE(), { question: qLab, asked: qLab, history: [] }, "maik-lite", P);
    assert.deepEqual(rLab.passages.filter((x) => x.protocol).map((x) => x.protocol), ["hyperkalaemia"]);

    // Child page swap (fits: community-acquired-pneumonia -> childhood-pneumonia)
    const qChild = "6 yr child pneumonia";
    window.SMD_MAIK_BOOK_VEC = { queryVec: async () => row("acute-respiratory-failure-niv-hfnc") };
    await L.near(qChild);
    const rChild = await L.withProtocol(BASE(), { question: qChild, asked: qChild, history: [] }, "maik-lite", P);
    assert.deepEqual(rChild.passages.filter((x) => x.protocol).map((x) => x.protocol), ["childhood-pneumonia"]);

    // Special override (VF arrest + hypothermia -> accidental-hypothermia)
    const qHypo = "VF arrest, core temp 26";
    window.SMD_MAIK_BOOK_VEC = { queryVec: async () => row("adult-cardiac-arrest-india") };
    await L.near(qHypo);
    const rHypo = await L.withProtocol(BASE(), { question: qHypo, asked: qHypo, history: [] }, "maik-lite", P);
    assert.deepEqual(rHypo.passages.filter((x) => x.protocol).map((x) => x.protocol), ["accidental-hypothermia"]);
  } finally {
    window.SMD_MAIK_BOOK_VEC = was;
    window.SMD_MAIK_NEAR_OVERRIDE = wasFlag;
  }
});

test("safety guards and same-family dedupe block invalid second pages", async () => {
  const was = window.SMD_MAIK_BOOK_VEC, wasFlag = window.SMD_MAIK_NEAR_OVERRIDE;
  const wasDisease = window.SMD_MAIK_CARDS.disease;
  window.SMD_MAIK_NEAR_OVERRIDE = true;
  try {
    const cases = [
      ["paracetamol dose for hypertension patient", "paracetamol-overdose"],
      ["hypertension patient with eyelid stye", "acute-conjunctivitis"],
      ["hypertension patient no bleed", "lower-gi-bleeding"],
      ["pulmonary tuberculosis treatment", "pulmonary-tuberculosis-international"]
    ];
    for (const [q, candidate] of cases) {
      window.SMD_MAIK_BOOK_VEC = { queryVec: async () => row(candidate) };
      await L.near(q);
      const r = await L.withProtocol(BASE(), { question: q, asked: q, history: [] }, "maik-lite", P);
      const protos = r.passages.filter((x) => x.protocol).map((x) => x.protocol);
      assert.equal(protos.length, 1, q + " should keep only keyword page, got " + protos.join(","));
      assert.notEqual(protos[0], candidate, q);
    }

    // other(q) blocks meaning override
    const qOther = "what about his dose? known-other";
    window.SMD_MAIK_CARDS.disease = () => ({ id: "some-disease" });
    const wasProt = window.SMD_MAIK_CARDS.protocolOf;
    window.SMD_MAIK_CARDS.protocolOf = (s) => (s.includes("known-other") ? "" : wasProt(s));
    try {
      window.SMD_MAIK_BOOK_VEC = { queryVec: async () => row("scabies") };
      await L.near(qOther);
      const rOther = await L.withProtocol(BASE(), { question: qOther, asked: qOther, history: [{ q: "hypertension review", a: "ok" }] }, "maik-lite", P);
      assert.deepEqual(rOther.passages.filter((x) => x.protocol).map((x) => x.protocol), ["hypertension-management-india"]);
    } finally {
      window.SMD_MAIK_CARDS.protocolOf = wasProt;
    }
  } finally {
    window.SMD_MAIK_BOOK_VEC = was;
    window.SMD_MAIK_NEAR_OVERRIDE = wasFlag;
    window.SMD_MAIK_CARDS.disease = wasDisease;
  }
});
