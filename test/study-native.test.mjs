import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const NATIVE = require("../study-native.js");

if (!globalThis.btoa) {
  globalThis.btoa = (s) => Buffer.from(s, "binary").toString("base64");
}

test("isAvailable checks iOS platform, plugin, and ?studynative=0 bypass", () => {
  const iosCap = {
    getPlatform: () => "ios",
    Plugins: { StudyEditor: { open: async () => ({}), addListener: () => ({ remove() {} }) } }
  };
  const androidCap = {
    getPlatform: () => "android",
    Plugins: { StudyEditor: { open: async () => ({}) } }
  };

  assert.equal(NATIVE.isAvailable({ capacitor: iosCap, search: "" }), true);
  assert.equal(NATIVE.isAvailable({ capacitor: iosCap, search: "?studynative=0" }), false);
  assert.equal(NATIVE.isAvailable({ capacitor: iosCap, search: "?foo=1&studynative=0&bar=2" }), false);
  assert.equal(NATIVE.isAvailable({ capacitor: iosCap, search: "?studynative=1" }), true);
  assert.equal(NATIVE.isAvailable({ capacitor: androidCap, search: "" }), false);
  assert.equal(NATIVE.isAvailable({ capacitor: { getPlatform: () => "ios", Plugins: {} }, search: "" }), false);
  assert.equal(NATIVE.isAvailable({ capacitor: null, search: "" }), false);
});

test("buildOpenPayload constructs notebook pages, filters gone strokes, and preserves unknown fields", () => {
  const doc = {
    id: "nb_1",
    title: "Physiology",
    kind: "nb",
    style: "ruled",
    size: "a4",
    ratio: 1.414,
    ord: [1, 3],
    tplMap: { "3": "cornell-dark" }
  };
  const strokes = [
    {
      id: "s1",
      doc: "nb_1",
      page: 1,
      tool: "pen",
      color: "#111111",
      w: 0.0032,
      pts: [[0.1, 0.2, 0.5], [0.3, 0.4, 0.6]],
      gone: false,
      t: 1000,
      style: "fountain",
      sens: 0.5,
      recT: 420
    },
    { id: "s2_erased", doc: "nb_1", page: 1, tool: "pen", color: "#111111", w: 0.0032, pts: [], gone: true, t: 1001 }
  ];
  const items = [
    { id: "it1", doc: "nb_1", page: 3, kind: "text", gone: false },
    { id: "it2", doc: "nb_1", page: 1, kind: "text", gone: true }
  ];

  const payload = NATIVE.buildOpenPayload({
    doc,
    strokes,
    items,
    itemsOverlayPngs: { 3: "data:image/png;base64,AAAA" },
    initialPage: 2,
    pencilSeen: true
  });

  assert.equal(payload.docId, "nb_1");
  assert.equal(payload.kind, "nb");
  assert.equal(payload.initialPage, 2);
  assert.equal(payload.pencilSeen, true);
  assert.equal(payload.pages.length, 2);
  assert.deepEqual(
    payload.pages.map((p) => ({ n: p.n, pageKey: p.pageKey, style: p.style, hasInserts: p.hasInserts })),
    [
      { n: 1, pageKey: 1, style: "ruled", hasInserts: false },
      { n: 2, pageKey: 3, style: "cornell-dark", hasInserts: true }
    ]
  );
  assert.equal(payload.pages[1].itemsOverlayPngBase64, "data:image/png;base64,AAAA");
  assert.equal(payload.strokes.length, 1);
  assert.equal(payload.strokes[0].id, "s1");
  assert.equal(payload.strokes[0].style, "fountain");
  assert.equal(payload.strokes[0].recT, 420);
});

test("buildOpenPayload encodes PDF bytes to base64 and sets pageCount", () => {
  const bytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]); // %PDF-1.4
  const payload = NATIVE.buildOpenPayload({
    doc: { id: "pdf_1", title: "Robbins Ch1", pageCount: 3 },
    bytes,
    strokes: [],
    items: [],
    initialPage: 1
  });
  assert.equal(payload.kind, "pdf");
  assert.equal(payload.pages.length, 3);
  assert.equal(Buffer.from(payload.pdfBase64, "base64").toString("ascii"), "%PDF-1.4");
});

test("applyStrokeDelta persists strokes, sets gone without deleting, and keeps undo stack in sync", async () => {
  const saved = { strokes: new Map(), undo: null };
  const storePut = async (store, rec) => {
    if (store === "strokes") saved.strokes.set(rec.id, JSON.parse(JSON.stringify(rec)));
    if (store === "undo") saved.undo = JSON.parse(JSON.stringify(rec));
  };

  const sOrig = {
    id: "orig_1",
    doc: "d1",
    page: 1,
    tool: "pen",
    color: "#111111",
    w: 0.0032,
    pts: [[0.1, 0.1, 0.5], [0.2, 0.2, 0.5]],
    gone: false,
    t: 100,
    customMeta: "keepMe"
  };
  const sessionState = { docId: "d1", strokes: [sOrig], byId: {}, stack: { u: [], r: [] } };

  // 1. Add a new stroke
  await NATIVE.applyStrokeDelta(sessionState, {
    docId: "d1",
    action: "stroke",
    put: [{ id: "new_1", page: 1, tool: "pen", color: "#1a56db", w: 0.004, pts: [[0.3, 0.3, 0.7], [0.4, 0.4, 0.7]], gone: false, t: 200 }],
    gone: []
  }, storePut);
  assert.equal(saved.strokes.get("new_1").color, "#1a56db");
  assert.equal(saved.undo.u.at(-1).t, "add");
  assert.equal(saved.undo.u.at(-1).id, "new_1");

  // 2. Erase orig_1 -> must flag gone:true, never delete, and preserve customMeta
  await NATIVE.applyStrokeDelta(sessionState, {
    docId: "d1",
    action: "erase",
    put: [],
    gone: ["orig_1"]
  }, storePut);
  const storedOrig = saved.strokes.get("orig_1");
  assert.equal(storedOrig.gone, true);
  assert.equal(storedOrig.customMeta, "keepMe");
  assert.deepEqual(saved.undo.u.at(-1), { t: "del", ids: ["orig_1"] });

  // 3. Native Undo of erase restores orig_1 and moves undo op to redo
  await NATIVE.applyStrokeDelta(sessionState, {
    docId: "d1",
    action: "undo",
    put: [Object.assign({}, sOrig, { gone: false })],
    gone: []
  }, storePut);
  assert.equal(saved.strokes.get("orig_1").gone, false);
  assert.equal(saved.strokes.get("orig_1").customMeta, "keepMe");
  assert.equal(saved.undo.u.length, 1);
  assert.equal(saved.undo.r.length, 1);

  // 4. Native Redo reapplies erase and moves op back to undo stack
  await NATIVE.applyStrokeDelta(sessionState, {
    docId: "d1",
    action: "redo",
    put: [],
    gone: ["orig_1"]
  }, storePut);
  assert.equal(saved.strokes.get("orig_1").gone, true);
  assert.equal(saved.undo.u.length, 2);
  assert.equal(saved.undo.r.length, 0);

  // 5. Partial split creates split op with orig + pieces
  await NATIVE.applyStrokeDelta(sessionState, {
    docId: "d1",
    action: "split",
    put: [
      { id: "p1", page: 1, tool: "pen", color: "#1a56db", w: 0.004, pts: [[0.3, 0.3, 0.7]], gone: false, t: 300 },
      { id: "p2", page: 1, tool: "pen", color: "#1a56db", w: 0.004, pts: [[0.4, 0.4, 0.7]], gone: false, t: 300 }
    ],
    gone: ["new_1"]
  }, storePut);
  assert.equal(saved.strokes.get("new_1").gone, true);
  assert.equal(saved.strokes.get("p1").gone, false);
  assert.deepEqual(saved.undo.u.at(-1), { t: "split", orig: ["new_1"], pieces: ["p1", "p2"] });
});
