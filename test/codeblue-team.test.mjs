/* Code Blue team: the shared log, and three phones on a mock of the real relay (its own room and code classes) through a
   6 minute drill with one phone in flight mode for 60 s. Virtual time, real encryption. USAGE: node --test test/codeblue-team.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { webcrypto } from "node:crypto";
import { SyncRoomCore, CodeDirectory, LookupRateLimiter, handleCodeLookup, generateRoomId, generateRoomToken, SESSION_TTL_MS } from "../kardia-sync-worker/src/core.js";
const require = createRequire(import.meta.url);
const Core = require("../codeblue-team-core.js"), Net = require("../codeblue-team-net.js"), K = require("../kardia-sync.js");

test("log: ops merge once, in order, whatever the path", () => {
  const A = Core.createLog("A"), B = Core.createLog("B");
  A.add({ t: 10, kind: "shock", label: "Shock #1 · 200J", role: "defib" });
  B.add({ t: 12.4, kind: "shock", label: "Shock delivered", role: "recorder" });
  B.add({ t: 5, kind: "drug", label: "Epinephrine" });
  const swap = () => { A.missing(B.vec()).forEach((o) => B.apply(o)); B.missing(A.vec()).forEach((o) => A.apply(o)); };
  swap(); swap();
  assert.deepEqual(A.events(), B.events());
  assert.deepEqual(A.events().map((e) => e.elapsed), [5, 10, 12.4]);
  const d = A.duplicates(); assert.equal(d.length, 1);
  assert.equal(A.events().length, 3, "offered, not merged");
  A.merge(d[0].a.id, d[0].b.id); swap();
  assert.equal(B.events().length, 2); assert.equal(B.duplicates().length, 0);
});
test("log: keep both settles a pair; an op with a gap is refused", () => {
  const A = Core.createLog("A"), B = Core.createLog("B");
  A.add({ t: 1, kind: "rosc" }); B.add({ t: 3, kind: "rosc" }); B.missing({}).forEach((o) => A.apply(o));
  A.keepBoth(A.duplicates()[0].key); assert.equal(A.duplicates().length, 0); assert.equal(A.events().length, 2);
  B.add({ t: 9, kind: "shock" }); B.add({ t: 20, kind: "shock" });
  assert.equal(A.apply(B.missing({ B: 2 })[0]), false);
});
test("typed words never leave the phone", () => {
  assert.equal(Core.safeLabel("note", "Mr Rao, bed 12, MRN 445566"), "Note (kept on the phone that wrote it)");
  assert.equal(Core.safeLabel("drug", "Epinephrine for Mrs Rao"), "Epinephrine");
  assert.equal(Core.safeLabel("procedure", "Chest drain, Rao"), "Procedure");
  assert.equal(Core.safeLabel("shock", "Shock #2 · 200J Rao"), "Shock #2 · 200J");
  assert.equal(Core.safeLabel("rhythm", "VF"), "VF");
});
test("a phone that does not know a kind gets a note", () => {
  assert.equal(Core.forPeer({ k: "recognised", l: "Arrest recognised" }, Core.BASE_KINDS).k, "note");
  assert.equal(Core.forPeer({ k: "shock" }, Core.BASE_KINDS).k, "shock");
});
test("frames fit the relay and rebuild in any order", () => {
  const b = webcrypto.getRandomValues(new Uint8Array(700)), f = Core.split(2, 9, b), j = Core.createJoiner();
  assert.ok(f.every((x) => x.length <= 128 && x[0] !== 1));
  let out = null; f.reverse().forEach((x) => { out = j(x) || out; }); assert.deepEqual(out.bytes, b);
});
test("clock: the shortest round trip wins", () => {
  const c = Core.createClock(); c.sample(0, 1500, 1000); c.sample(2000, 3040, 2080);
  assert.equal(c.lead(5000), 6000);
});
test("each role hears only its own cues", () => {
  assert.ok(Core.roleHears("drugs", "epiDue") && !Core.roleHears("drugs", "rhythmDue"));
  assert.ok(Core.roleHears("defib", "rhythmDue") && !Core.roleHears("airway", "epiDue"));
  assert.ok(Core.roleTicks("comp1") && !Core.roleTicks("drugs") && Core.roleBreaths("airway"));
});

/* ---------- virtual time and a relay made of the worker's own classes ---------- */
function world() {
  let t = 1_000_000, id = 1; const timers = new Map();
  const W = { now: () => t, flightLoss: 0,
    setTimeout: (f, ms) => { const i = id++; timers.set(i, { at: t + ms, f }); return i; }, clearTimeout: (i) => timers.delete(i),
    setInterval: (f, ms) => { const i = id++; timers.set(i, { at: t + ms, f, ms }); return i; }, clearInterval: (i) => timers.delete(i) };
  // Real encryption finishes off this thread, so wait for it before moving the clock.
  let busy = 0; W.subtle = new Proxy(webcrypto.subtle, { get: (o, k) => (...a) => { busy++; const p = o[k](...a); p.then(() => busy--, () => busy--); return p; } });
  const settle = async () => { let quiet = 0; while (quiet < 4) { await new Promise((r) => setImmediate(r)); quiet = busy ? 0 : quiet + 1; } };
  W.run = async (ms) => {
    const end = t + ms; await settle();
    while (t < end) {
      let next = end; timers.forEach((x) => { if (x.at < next) next = x.at; }); t = Math.max(t, next);
      const due = [...timers].filter(([, x]) => x.at <= t); due.forEach(([i, x]) => { if (x.ms) x.at = t + x.ms; else timers.delete(i); x.f(); });
      await settle(); if (!due.length && t >= end) break;
    }
  };
  const rooms = new Map(), dir = new CodeDirectory(), limiter = new LookupRateLimiter();
  W.rooms = rooms; W.sizes = [];
  W.device = (name, skew) => {
    const D = { offline: false, socks: new Set() };
    const fetch = async (url, o) => {
      if (D.offline) throw new Error("offline"); const body = JSON.parse(o.body), J = (d, s = 200) => ({ ok: s < 300, status: s, json: async () => d });
      if (url.endsWith("/sync/session")) {
        const roomId = generateRoomId(), roomToken = generateRoomToken(), expiresAt = t + SESSION_TTL_MS;
        rooms.set(roomId, { core: new SyncRoomCore({ roomId, roomToken, displayUid: "anon", createdAt: t, expiresAt }), s: {} });
        dir.register({ code: body.shortCode, roomId, roomToken, sessionId: body.sessionId, displayPub: body.displayPub, now: t, expiresAt });
        return J({ roomId, roomToken, expiresAt, codeRegistered: true });
      }
      const r = handleCodeLookup({ code: body.code, uid: name, ip: name, now: t }, { directory: dir, limiter }); return J(r.body, r.status);
    };
    class WS {
      constructor(url, proto) {
        this.readyState = 0; this.bufferedAmount = 0; const u = new URL(url); this.role = u.searchParams.get("role"); this.room = rooms.get(u.searchParams.get("id"));
        setImmediate(() => {
          if (D.offline || !this.room || !this.room.core.connect({ role: this.role, tokenUid: "anon", roomToken: proto[2], now: t }).ok) { this.readyState = 3; this.onerror && this.onerror(); return; }
          this.room.s[this.role] = this; D.socks.add(this); this.readyState = 1; this.onopen && this.onopen();
        });
      }
      send(b) {
        if (D.offline) return; W.sizes.push(b.length); const r = this.room.core.onMessage({ role: this.role, data: b, now: t }), peer = r.forwarded && this.room.s[r.toRole];
        if (peer && !peer.dev.offline) setImmediate(() => peer.onmessage && peer.onmessage({ data: b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }));
      }
      close() { this.readyState = 3; if (this.room && this.room.s[this.role] === this) { this.room.core.onClose({ role: this.role }); this.room.s[this.role] = null; } }
    }
    const Dev = D; WS.prototype.dev = Dev;
    D.now = () => t + skew;
    D.code = { elapsed: 0, running: false };
    D.net = Net.create({ K, subtle: W.subtle, random: (n) => webcrypto.getRandomValues(new Uint8Array(n)), now: D.now, fetch, WebSocket: WS, token: async () => "kardia-anon", http: "https://relay.test",
      setTimeout: W.setTimeout, clearTimeout: W.clearTimeout, setInterval: W.setInterval, clearInterval: W.clearInterval, state: () => ({ elapsed: D.code.start ? (t - D.code.start) / 1000 : 0, running: !!D.code.start, mode: "adult" }) });
    return D;
  };
  return W;
}
test("six minute drill: one phone drops out for 60 s, the log has every event once, in order", async () => {
  const W = world(), lead = W.device("lead", 0), b = W.device("b", 7300), c = W.device("c", -2100);
  await lead.net.host({ role: "recorder", drill: true }); await W.run(500);
  const joinOne = async (d, input, role) => { const code = await d.net.join(input, { role }); await new Promise((r) => setTimeout(r, 40)); await W.run(400); await new Promise((r) => setTimeout(r, 40)); await W.run(400); const w = lead.net.waiting(); assert.equal(w.length, 1); assert.equal(w[0].code4, code, "both phones show the same four digits"); lead.net.accept(w[0]); await W.run(3000); };
  const first = lead.net.joinInfo(); await joinOne(b, first.qr, "defib");
  const second = lead.net.joinInfo(); assert.notEqual(second.code, first.code, "a code works once");
  await joinOne(c, second.code, "drugs");
  assert.deepEqual(lead.net.members().map((m) => m.role), ["recorder", "defib", "drugs"]);
  lead.code.start = W.now(); await W.run(4500);
  const seconds = () => (W.now() - lead.code.start) / 1000;
  for (const d of [b, c]) assert.ok(Math.abs(d.net.leadElapsed() - seconds()) < 0.3, "clock within 0.3 s: " + d.net.leadElapsed() + " " + seconds());
  const want = []; let n = 0;
  const add = (d, kind, label) => { const l = d.net.log(), t = d === lead ? seconds() : d.net.leadElapsed(); l.add({ t, kind, label, role: d.net.role() }); d.net.changed(); want.push([kind, Math.round(t * 10) / 10]); n++; };
  let sawLost = false, back = null;
  while (seconds() < 360) {
    const s = Math.round(seconds());
    if (s >= 120 && !b.offline && back === null) { b.offline = true; }
    if (b.offline && s >= 180) { b.offline = false; back = s; }
    if (s % 40 < 5) add(b, "shock", "Shock delivered"); if (s % 60 < 5) add(c, "drug", "Epinephrine"); if (s % 120 < 5) add(lead, "rhythm", "VF");
    if (b.offline && s > 132) { sawLost = sawLost || (!lead.net.members()[1].linked && !b.net.linked()); }
    if (b.offline) assert.ok(b.net.leadElapsed() > 0, "the clock runs on without the link");
    await W.run(5000);
  }
  await W.run(30000);
  assert.ok(sawLost, "both phones say not linked");
  assert.ok(b.net.linked() && c.net.linked(), "back without a new scan");
  const A = lead.net.log().events(), B = b.net.log().events(), C = c.net.log().events();
  assert.equal(A.length, n); assert.equal(new Set(A.map((e) => e.id)).size, n);
  assert.deepEqual(A, B); assert.deepEqual(A, C);
  assert.deepEqual(A.map((e) => e.elapsed), want.map((x) => x[1]).sort((x, y) => x - y));
  assert.ok(Math.max(...W.sizes) <= 128);
  lead.net.stop(); await W.run(1000); assert.equal(b.net.ended(), true);
  b.net.stop(); c.net.stop();
});
test("a wrong or used code does not join", async () => {
  const W = world(), lead = W.device("lead", 0), b = W.device("b", 0);
  await lead.net.host({}); await W.run(200);
  await assert.rejects(b.net.join("ABC234", {}), (e) => e.reason === "not-found"); await assert.rejects(async () => b.net.join("kardia-sync:1:x", {}), (e) => e.reason === "bad-code");
  lead.net.stop();
});
