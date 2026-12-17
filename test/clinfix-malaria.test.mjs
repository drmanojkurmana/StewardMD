import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

test("MALARIA treatment and disease KB entries contain NCVBDC regimens and pending_owner_review metadata", () => {
  const txRaw = read("kb/treatments/MALARIA.json");
  const tx = JSON.parse(txRaw);
  const dz = JSON.parse(read("kb/diseases/MALARIA.json"));

  // Zero em-dash or en-dash in new/edited MALARIA treatment JSON or reviewed disease metadata.
  assert.equal(/\u2014|\u2013/.test(txRaw), false, "MALARIA treatment JSON must not contain em-dash or en-dash");
  const dzEdited = JSON.stringify({ review: dz.review, references: dz.references, decision: dz.decision });
  assert.equal(/\u2014|\u2013/.test(dzEdited), false, "Edited MALARIA disease fields must not contain em-dash or en-dash");

  // Status + review metadata.
  assert.equal(tx.decision.status, "orange");
  assert.equal(tx.decision.label, "Antimalarial therapy indicated (not an antibiotic)");
  assert.equal(tx.antibioticRelevant, false);
  assert.equal(dz.decision.status, "orange");
  assert.equal(dz.decision.label, "Antimalarial therapy indicated (not an antibiotic)");

  for (const rev of [tx.review, dz.review]) {
    assert.equal(rev.status, "pending_owner_review");
    assert.ok(rev.guidelineName && /NVBDCP|NCVBDC/i.test(rev.guidelineName), "review.guidelineName should cite NCVBDC/NVBDCP");
    assert.ok(rev.guidelineYear >= 2013, "review.guidelineYear should be recorded");
    assert.ok(typeof rev.guidelineUrl === "string" && rev.guidelineUrl.startsWith("https://ncvbdc.mohfw.gov.in/"), "review.guidelineUrl should cite NCVBDC PDF URL");
  }

  // NCVBDC clinical regimens & key dosing invariants.
  const regs = tx.stewardship.regimens;
  assert.ok(Array.isArray(regs) && regs.length >= 6, "Expected >=6 labeled NCVBDC regimen groups");
  const blob = JSON.stringify(regs);
  assert.match(blob, /Artesunate \+ Sulfadoxine-Pyrimethamine|AS\+SP/i);
  assert.match(blob, /4 mg\/kg/);
  assert.match(blob, /25 mg\/kg/);
  assert.match(blob, /1\.25 mg\/kg/);
  assert.match(blob, /North-Eastern/i);
  assert.match(blob, /Artemether-Lumefantrine/i);
  assert.match(blob, /0\.75 mg\/kg/);
  assert.match(blob, /Chloroquine/i);
  assert.match(blob, /25 mg base\/kg/);
  assert.match(blob, /0\.25 mg\/kg\/day/);
  assert.match(blob, /14 days/i);
  assert.match(blob, /G6PD/i);
  assert.match(blob, /2\.4 mg\/kg/);
  assert.match(blob, /0, 12, and 24/);
  assert.match(blob, /Quinine/i);
  assert.match(blob, /10 mg salt\/kg/);
  assert.match(blob, /1st trimester/i);
});

test("kb.clinical.js and kb.rag.js are rebuilt cleanly with MALARIA regimens and non-misleading decisionLabel", () => {
  const clinBox = { window: {} };
  vm.runInNewContext(read("kb/dist/kb.clinical.js"), clinBox);
  const syn = clinBox.window.KB_CLINICAL.syndromes.MALARIA;
  assert.ok(syn);
  assert.equal(syn.decisionStatus, "orange");
  assert.equal(syn.decisionLabel, "Antimalarial therapy indicated (not an antibiotic)");
  assert.equal(syn.antibioticRelevant, false);
  assert.ok(Array.isArray(syn.regimens) && syn.regimens.length >= 6);
  assert.ok(syn.firstLine.length >= 4);
  assert.ok(syn.alternatives.length >= 2);
  assert.equal(/\u2014|\u2013/.test(JSON.stringify(syn.regimens)), false);

  const ragBox = { window: {} };
  vm.runInNewContext(read("kb/dist/kb.rag.js"), ragBox);
  const ragTx = ragBox.window.KB_RAG.treatments.MALARIA;
  assert.equal(ragTx.review.status, "pending_owner_review");
  assert.equal(ragTx.decision.label, "Antimalarial therapy indicated (not an antibiotic)");
  assert.equal(ragTx.antibioticRelevant, false);
});

function makeDomEnv({ fetchHandler } = {}) {
  const mkEl = (tag) => {
    const el = {
      tagName: String(tag || "DIV").toUpperCase(),
      id: "",
      className: "",
      _html: "",
      _byId: {},
      style: {},
      children: [],
      attributes: {},
      scrollTop: 0,
      setAttribute(k, v) {
        this.attributes[k] = String(v);
        if (k === "id") this.id = String(v);
      },
      getAttribute(k) { return this.attributes[k] ?? null; },
      removeAttribute(k) { delete this.attributes[k]; },
      addEventListener() {},
      removeEventListener() {},
      appendChild(c) { this.children.push(c); return c; },
      insertBefore(c) { this.children.unshift(c); return c; },
      remove() {},
      querySelectorAll(sel) {
        if (sel === "[id]") {
          const out = [];
          const seen = new Set();
          for (const m of this._html.matchAll(/\bid="([^"]+)"/g)) {
            if (!seen.has(m[1])) { seen.add(m[1]); out.push(this.querySelector("#" + m[1])); }
          }
          return out;
        }
        return [];
      },
      querySelector(sel) {
        if (sel.startsWith("#")) {
          const want = sel.slice(1);
          const findId = (n) => {
            if (!n) return null;
            if (n.id === want) return n;
            for (const ch of n.children || []) {
              const r = findId(ch);
              if (r) return r;
            }
            return null;
          };
          const child = findId(this);
          if (child) return child;
          if (this._byId[want]) return this._byId[want];
          if (this._html.includes('id="' + want + '"')) {
            const stub = mkEl("div");
            stub.id = want;
            this._byId[want] = stub;
            return stub;
          }
          return null;
        }
        if (sel.startsWith(".")) {
          const stub = mkEl("div");
          return stub;
        }
        return null;
      },
      classList: {
        _set: new Set(),
        add(...xs) { for (const x of xs) this._set.add(x); },
        remove(...xs) { for (const x of xs) this._set.delete(x); },
        contains(x) { return this._set.has(x); },
        toggle(x, f) { const on = f !== undefined ? !!f : !this._set.has(x); if (on) this._set.add(x); else this._set.delete(x); return on; }
      }
    };
    Object.defineProperty(el, "innerHTML", {
      get() { return this._html; },
      set(v) {
        this._html = String(v || "");
        this._byId = {};
        this.children = [];
      }
    });
    return el;
  };
  const body = mkEl("body");
  let kbReadyResolve;
  const kbReady = new Promise((r) => { kbReadyResolve = r; });
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    requestAnimationFrame: (cb) => setTimeout(cb, 0),
    Promise,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    RegExp,
    encodeURIComponent,
    decodeURIComponent,
    localStorage: storage,
    sessionStorage: storage,
    navigator: {},
    location: { search: "", pathname: "/", hostname: "localhost" },
    document: {
      head: mkEl("head"),
      body,
      documentElement: mkEl("html"),
      readyState: "complete",
      createElement: mkEl,
      getElementById: (id) => body.querySelector("#" + id),
      querySelector: (sel) => body.querySelector(sel),
      querySelectorAll: () => [],
      addEventListener() {}
    },
    fetch: fetchHandler || (() => Promise.resolve({ ok: false, status: 404 })),
    SYNDROMES: {
      MALARIA: {
        id: "MALARIA",
        name: "Malaria",
        system: "Tropical Fever",
        decision: { status: "green", label: "Antibiotics NOT indicated" },
        firstLine: [],
        alternatives: [],
        regimens: [],
        antibioticRelevant: false,
        pathogens: { veryLikely: ["Plasmodium falciparum", "Plasmodium vivax"], likely: [] },
        stewardship: [],
        investigations: [],
        references: []
      }
    },
    DDX_NI: [],
    ASP_DATA: {},
    MEDCALC: {},
    SMD_KB_READY: kbReady
  };
  sandbox.window = sandbox;
  sandbox.addEventListener = () => {};
  vm.runInNewContext(read("reasoning.js"), sandbox);
  return { sandbox, body, kbReadyResolve };
}

test("reasoning.js applies KB_CLINICAL when SMD_KB_READY resolves and DX.openRef falls back to treatments data", async () => {
  // 1. Late arrival of KB_CLINICAL via SMD_KB_READY updates SYNDROMES.MALARIA automatically.
  const { sandbox: s1, body: b1, kbReadyResolve: res1 } = makeDomEnv();
  const clinBox = { window: {} };
  vm.runInNewContext(read("kb/dist/kb.clinical.js"), clinBox);
  const coreBox = { window: {} };
  vm.runInNewContext(read("kb/dist/kb.core.js"), coreBox);
  assert.equal(s1.SYNDROMES.MALARIA.decision.label, "Antibiotics NOT indicated");
  s1.KB_CLINICAL = clinBox.window.KB_CLINICAL;
  s1.KB_CORE = coreBox.window.KB_CORE;
  res1(true);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(s1.SYNDROMES.MALARIA.decision.label, "Antimalarial therapy indicated (not an antibiotic)");
  assert.ok(s1.SYNDROMES.MALARIA.regimens.length >= 6);

  // 2. Fallback to KB_RAG when syn.regimens (and firstLine/alternatives) is empty.
  s1.SYNDROMES.MALARIA.regimens = [];
  s1.SYNDROMES.MALARIA.firstLine = [];
  s1.SYNDROMES.MALARIA.alternatives = [];
  s1.SYNDROMES.MALARIA.decision = { status: "green", label: "Antibiotics NOT indicated" };
  const ragBox = { window: {} };
  vm.runInNewContext(read("kb/dist/kb.rag.js"), ragBox);
  s1.KB_RAG = ragBox.window.KB_RAG;
  s1.DX.openRef("MALARIA");
  const htmlSync = b1.querySelector("#dxMgmt").innerHTML;
  assert.match(htmlSync, /Antimalarial therapy indicated \(not an antibiotic\)/);
  assert.match(htmlSync, /Artesunate \+ Sulfadoxine-Pyrimethamine/);
  assert.match(htmlSync, /Artemether-Lumefantrine/);
  assert.match(htmlSync, /Chloroquine/);

  // 3. Fallback to /kb/treatments/MALARIA.json fetch when both syn.regimens and KB_RAG are absent.
  const fetchedUrls = [];
  const malariaTxRaw = read("kb/treatments/MALARIA.json");
  const { sandbox: s2, body: b2 } = makeDomEnv({
    fetchHandler: (url) => {
      fetchedUrls.push(url);
      return Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(malariaTxRaw)) });
    }
  });
  s2.DX.openRef("MALARIA");
  await new Promise((r) => setTimeout(r, 25));
  assert.deepEqual(fetchedUrls, ["/kb/treatments/MALARIA.json"]);
  const htmlAsync = b2.querySelector("#dxMgmt").innerHTML;
  assert.match(htmlAsync, /Antimalarial therapy indicated \(not an antibiotic\)/);
  assert.match(htmlAsync, /2\.4 mg\/kg/);
  assert.match(htmlAsync, /1st trimester uncomplicated P\. falciparum/);
});
