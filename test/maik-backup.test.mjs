/* maik-backup.js pure parts: merge (restore, newer wins, tombstones, latest 10), encryption round trip, size fit.
 * node --test test/maik-backup.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const B = createRequire(import.meta.url)("../maik-backup.js");

const NOW = 1_000_000;   // small, so the ts values below are recent tombstones
const L = (id, ts, title = id) => ({ id, title, ts });
const R = (id, ts, html = "<p>" + id + "</p>") => ({ id, title: id, ts, html });

test("empty both sides", () => {
  const m = B.merge([], {}, null, NOW);
  assert.deepEqual(m, { del: {}, imports: [], removes: [], upload: [] });
});

test("a new phone gets the server's conversations back", () => {
  const m = B.merge([], {}, { v: 1, c: [R("a", 3), R("b", 2)], del: {} }, NOW);
  assert.deepEqual(m.imports.map((x) => x.id), ["a", "b"]);
  assert.equal(m.imports[0].html, "<p>a</p>");
  assert.deepEqual(m.upload.map((x) => x.id), ["a", "b"]);
  assert.ok(m.upload[0].remote);
});

test("the newer copy wins; an older server copy is not imported", () => {
  const m = B.merge([L("a", 10), L("b", 1)], {}, { c: [R("a", 5), R("b", 7)] }, NOW);
  assert.deepEqual(m.imports.map((x) => x.id), ["b"]);
  assert.deepEqual(m.upload.map((x) => [x.id, x.ts]), [["a", 10], ["b", 7]]);
  assert.ok(!m.upload[0].remote && m.upload[1].remote);
});

test("upload is the 10 newest of the merged set", () => {
  const local = Array.from({ length: 12 }, (_, i) => L("l" + i, 100 + i));
  const remote = { c: Array.from({ length: 10 }, (_, i) => R("r" + i, 105 + i * 2)) };
  const m = B.merge(local, {}, remote, NOW);
  assert.equal(m.upload.length, 10);
  const ts = m.upload.map((x) => x.ts);
  assert.deepEqual(ts, [...ts].sort((a, b) => b - a));
  assert.equal(m.upload[0].id, "r9");
  // every conversation from the server is kept on the phone, even the ones outside the newest 10
  assert.equal(m.imports.length, 10);
});

test("tombstones: a deletion here is not undone by the server copy, and travels to other phones", () => {
  const m = B.merge([L("b", 2)], { a: 50 }, { c: [R("a", 3), R("b", 2)] }, NOW);
  assert.deepEqual(m.imports, []);
  assert.deepEqual(m.upload.map((x) => x.id), ["b"]);
  assert.equal(m.del.a, 50);
  // another phone still has "a": it is removed there
  const m2 = B.merge([L("a", 3), L("b", 2)], {}, { c: [R("b", 2)], del: m.del }, NOW);
  assert.deepEqual(m2.removes, ["a"]);
  assert.deepEqual(m2.upload.map((x) => x.id), ["b"]);
});

test("a conversation changed after its deletion survives", () => {
  const m = B.merge([L("a", 60)], {}, { c: [], del: { a: 50 } }, NOW);
  assert.deepEqual(m.removes, []);
  assert.deepEqual(m.upload.map((x) => x.id), ["a"]);
});

test("old tombstones are dropped after 180 days", () => {
  const m = B.merge([], { old: NOW - 181 * 864e5, fresh: NOW - 864e5 }, null, NOW);
  assert.deepEqual(Object.keys(m.del), ["fresh"]);
});

test("malformed server entries are ignored", () => {
  const m = B.merge([], {}, { c: [null, { id: "x" }, { html: "<p>" }, R("ok", 1)] }, NOW);
  assert.deepEqual(m.imports.map((x) => x.id), ["ok"]);
});

test("encrypt/decrypt round trip under HKDF(uid, salt); a different uid cannot read it", async () => {
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const k = await B.deriveKey("uid-1", salt), k2 = await B.deriveKey("uid-2", salt);
  const doc = { v: 1, c: [R("a", 1, "<div class=\"maik-b you\">hello</div>")], del: { z: 5 } };
  const blob = await B.encrypt(k, doc);
  assert.ok(blob[0] === 1 || blob[0] === 2);
  assert.deepEqual(await B.decrypt(k, blob), doc);
  await assert.rejects(B.decrypt(k2, blob), /decrypt-failed/);
  assert.deepEqual(await B.decrypt(k, B.b64dec(B.b64enc(blob))), doc);
});

test("fit drops the oldest conversations until the blob is under the limit", async () => {
  const k = await B.deriveKey("u", new Uint8Array(32));
  const rnd = (n) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString("base64");   // incompressible
  const c = [R("a", 3, rnd(3000)), R("b", 2, rnd(3000)), R("c", 1, rnd(3000))];
  const all = await B.fit(k, c, {}, 1e6);
  assert.equal(all.n, 3);
  const two = await B.fit(k, c, {}, 9000);
  assert.equal(two.n, 2);
  assert.ok(two.blob.length <= 9000);
  const doc = await B.decrypt(k, two.blob);
  assert.deepEqual(doc.c.map((x) => x.id), ["a", "b"]);
});
