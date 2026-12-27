/* codeblue-team-core.js: the shared code log, the lead's clock and the sealed frames for a Code Blue team
 * (window.CodeBlueTeamCore). Pure: no DOM, no network, no storage. codeblue-team.js moves the bytes and draws the screens.
 *
 * Log: every change is an op {b: device, c: that device's running number, i: event id, v: revision, t: lead code seconds,
 * k, l, r, d}. Ops from one device arrive in order, so {device: last c} says exactly what a phone is missing. After a lost
 * link both sides swap that list and send the rest, so nothing is lost and nothing is written twice. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.CodeBlueTeamCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var MAGIC = 0x43; // never 1, the SyncProbe version byte, so the relay never reads one of our frames as its goodbye
  var MAX_FRAME = 128, HEAD = 6, CHUNK = MAX_FRAME - HEAD;
  var DUP_S = 5;
  var KINDS = ["cprStart", "shock", "drug", "pauseStart", "resume", "switchCompressor", "rosc", "cprEnd", "rhythm", "procedure", "reArrest", "note", "modeSet", "recognised"];
  /* Kinds every released app can read. Anything else goes to an older app as a note. */
  var BASE_KINDS = KINDS.slice(0, 13);
  var ROLES = [
    { id: "comp1", en: "Compressor 1", hi: "कंप्रेसर 1" }, { id: "comp2", en: "Compressor 2", hi: "कंप्रेसर 2" },
    { id: "airway", en: "Airway", hi: "एयरवे" }, { id: "drugs", en: "Drugs", hi: "दवाएं" },
    { id: "defib", en: "Defibrillator", hi: "डिफिब्रिलेटर" }, { id: "recorder", en: "Recorder", hi: "रिकॉर्डर" }
  ];
  /* Which existing cues each role hears. The words are codeblue-audio.js PHRASES; none are added here. */
  var CUES = {
    comp1: ["rhythmSoon", "rhythmDue"], comp2: ["rhythmSoon", "rhythmDue"], airway: ["breath", "twoBreaths"],
    drugs: ["epiDue", "epiOverdue"], defib: ["rhythmSoon", "rhythmDue"], recorder: ["rhythmSoon", "rhythmDue", "epiDue", "epiOverdue"]
  };
  function roleOf(id) { for (var i = 0; i < ROLES.length; i++) if (ROLES[i].id === id) return ROLES[i]; return null; }
  function roleName(id, lang) { var r = roleOf(id); return r ? (lang === "hi" ? r.hi : r.en) : ""; }
  function roleHears(role, cue) { if (cue === "shockLogged" || cue === "roscLogged") return true; var c = CUES[role]; return !c || c.indexOf(cue) >= 0; }
  function roleTicks(role) { return role === "comp1" || role === "comp2"; }
  function roleBreaths(role) { return role === "airway"; }

  /* ---------- no patient detail leaves the phone ---------- */
  var SAFE = {
    drug: /^(epinephrine|adrenaline|amiodarone|lidocaine|lignocaine|other drug|medicine given)\b/i,
    shock: /^shock\b/i, procedure: /^(iv access|io access|advanced airway|etco2 on|pads on|central line|arterial line)$/i,
    rhythm: /^(vf|vt|vt \(pulseless\)|pea|asystole|sinus rhythm \(pulse\)|bradycardia \(pulse\)|tachycardia \(pulse\)|rhythm check)$/i,
    modeSet: /^mode\W+(set to )?(adult|paediatric|neonatal)$/i, reArrest: /^re-arrest/i
  };
  var PLAIN = {
    cprStart: "CPR started", cprEnd: "CPR ended", shock: "Shock delivered", drug: "Drug given", pauseStart: "Pause started",
    resume: "Compressions resumed", switchCompressor: "Compressor switched", rosc: "ROSC", rhythm: "Rhythm check",
    procedure: "Procedure", reArrest: "Re-arrest", note: "Note (kept on the phone that wrote it)", modeSet: "Mode set", recognised: "Arrest recognised"
  };
  /* Fixed words travel as they are. Anything typed by hand stays on its own phone, because it could name the patient. */
  function safeLabel(kind, label) {
    var s = String(label == null ? "" : label).trim();
    if (SAFE[kind] && SAFE[kind].test(s) && s.length <= 48 && !/[\n@]|\d{5,}/.test(s)) {
      if (kind === "drug") { var m = s.match(/^(epinephrine|adrenaline|amiodarone|lidocaine|lignocaine|other drug|medicine given)/i); return m[0]; }
      if (kind === "shock") { var j = s.match(/^shock(?: #\d+)?(?: delivered)?(?:[^\w]{1,4}\d{1,3} ?J)?/i); return j ? j[0].trim() : PLAIN.shock; }
      return s;
    }
    return PLAIN[kind] || "Event";
  }

  /* ---------- the shared log ---------- */
  function createLog(me) {
    var ops = {}, items = {}, c = 0, n = 0, kept = {};
    function vec() { var o = {}; Object.keys(ops).forEach(function (b) { o[b] = ops[b].length; }); return o; }
    function put(op) {
      if (op.k === "_keep") { kept[op.i] = 1; return; }
      var cur = items[op.i];
      if (!cur || op.v > cur.v || (op.v === cur.v && op.b > cur.b)) items[op.i] = op;
    }
    function write(op) {
      op.b = me; op.c = ++c; (ops[me] = ops[me] || []).push(op); put(op); return op;
    }
    var L = {
      me: me, vec: vec,
      add: function (ev) { return write({ i: ev.id || (me + "-" + (++n)), v: 1, t: tenth(ev.t), k: ev.kind, l: safeLabel(ev.kind, ev.label), r: ev.role || "" }); },
      change: function (id, patch) {
        var cur = items[id]; if (!cur) return null;
        var op = { i: id, v: cur.v + 1, t: patch.t != null ? tenth(patch.t) : cur.t, k: cur.k, l: patch.label != null ? safeLabel(cur.k, patch.label) : cur.l, r: cur.r };
        if (patch.label != null && op.l !== cur.l) op.e = 1; else if (cur.e) op.e = 1;
        if (patch.del) op.d = 1;
        if (patch.into) op.m = patch.into;
        return write(op);
      },
      /* True when the op was new. An op that skips a number is refused: the peer is asked for the gap instead. */
      apply: function (op) {
        if (!op || typeof op.b !== "string" || !(op.c > 0) || typeof op.i !== "string") return false;
        var list = ops[op.b] = ops[op.b] || [];
        if (op.c !== list.length + 1) return false;
        list.push(op); if (op.b === me) c = Math.max(c, op.c); put(op); return true;
      },
      missing: function (v, max) {
        var out = []; v = v || {};
        Object.keys(ops).forEach(function (b) { out = out.concat(ops[b].slice(Math.max(0, Number(v[b]) || 0))); });
        out.sort(function (a, b) { return a.b === b.b ? a.c - b.c : a.t - b.t || (a.b < b.b ? -1 : 1); });
        // keep each device's own order even when times tie or run backwards
        var seen = {}, ordered = []; out.forEach(function (o) { (seen[o.b] = seen[o.b] || []).push(o); });
        Object.keys(seen).sort().forEach(function (b) { ordered = ordered.concat(seen[b].sort(function (x, y) { return x.c - y.c; })); });
        return max ? ordered.slice(0, max) : ordered;
      },
      get: function (id) { return items[id] || null; },
      events: function () {
        return Object.keys(items).map(function (k) { return items[k]; }).filter(function (o) { return !o.d; })
          .sort(function (a, b) { return a.t - b.t || (a.i < b.i ? -1 : 1); })
          .map(function (o) { return { id: o.i, elapsed: o.t, kind: o.k, label: o.l, role: o.r, by: o.i.split("-")[0], edited: !!o.e }; });
      },
      /* The same kind from two devices within 5 s. Offered to the lead; nothing is merged until the lead says so. */
      duplicates: function () {
        var skip = { note: 1, modeSet: 1, recognised: 1 }, ev = L.events(), out = [], used = {};
        for (var i = 0; i < ev.length; i++) for (var j = i + 1; j < ev.length && ev[j].elapsed - ev[i].elapsed <= DUP_S; j++) {
          if (ev[i].kind !== ev[j].kind || ev[i].by === ev[j].by || skip[ev[i].kind] || used[ev[i].id] || used[ev[j].id]) continue;
          var key = pairKey(ev[i].id, ev[j].id); if (kept[key]) continue;
          used[ev[i].id] = used[ev[j].id] = 1; out.push({ key: key, a: ev[i], b: ev[j] });
        }
        return out;
      },
      merge: function (keepId, dropId) { return items[keepId] && items[dropId] ? L.change(dropId, { del: true, into: keepId }) : null; },
      keepBoth: function (key) { return write({ i: key, v: 1, t: 0, k: "_keep", l: "", r: "" }); },
      dump: function () { return { me: me, ops: ops }; },
      load: function (d) { Object.keys((d && d.ops) || {}).forEach(function (b) { d.ops[b].forEach(function (o) { L.apply(o); }); }); return L; }
    };
    return L;
  }
  function pairKey(a, b) { return a < b ? a + "~" + b : b + "~" + a; }
  function tenth(t) { return Math.max(0, Math.round((Number(t) || 0) * 10) / 10); }
  /* For a phone that does not know a kind: send it as a note with the same words. */
  function forPeer(op, kinds) { if (op.k === "_keep" || (kinds || BASE_KINDS).indexOf(op.k) >= 0) return op; var o = {}; for (var x in op) o[x] = op[x]; o.k = "note"; return o; }

  /* ---------- the lead's clock ---------- */
  /* From ping replies: the reply with the shortest round trip gives the best guess of the lead's clock. */
  function createClock() {
    var best = null;
    return {
      sample: function (sentAt, leadAt, gotAt) {
        var rtt = gotAt - sentAt; if (!(rtt >= 0) || rtt > 4000) return;
        var s = { rtt: rtt, off: leadAt - (sentAt + rtt / 2), at: gotAt };
        if (!best || s.rtt <= best.rtt || gotAt - best.at > 60000) best = s;
      },
      ready: function () { return !!best; }, rtt: function () { return best ? best.rtt : null; },
      lead: function (localMs) { return best ? localMs + best.off : null; }
    };
  }

  /* ---------- frames ---------- */
  function split(type, msgId, bytes) {
    var parts = Math.max(1, Math.ceil(bytes.length / CHUNK)), out = [];
    if (parts > 255) return null;
    for (var p = 0; p < parts; p++) {
      var body = bytes.slice(p * CHUNK, (p + 1) * CHUNK), f = new Uint8Array(HEAD + body.length);
      f[0] = MAGIC; f[1] = type; f[2] = msgId >> 8 & 255; f[3] = msgId & 255; f[4] = p; f[5] = parts; f.set(body, HEAD); out.push(f);
    }
    return out;
  }
  function createJoiner() {
    var open = {};
    return function (frame) {
      var f = frame instanceof Uint8Array ? frame : new Uint8Array(frame);
      if (f.length < HEAD || f[0] !== MAGIC || !f[5] || f[4] >= f[5]) return null;
      var key = f[1] + ":" + (f[2] << 8 | f[3]), o = open[key];
      if (!o || o.n !== f[5]) o = open[key] = { n: f[5], got: 0, p: [] };
      if (!o.p[f[4]]) { o.p[f[4]] = f.slice(HEAD); o.got++; }
      if (o.got < o.n) { var ks = Object.keys(open); if (ks.length > 16) delete open[ks[0]]; return null; }
      delete open[key];
      var len = 0; o.p.forEach(function (x) { len += x.length; });
      var all = new Uint8Array(len), at = 0; o.p.forEach(function (x) { all.set(x, at); at += x.length; });
      return { type: f[1], bytes: all };
    };
  }
  /* The rate band and the "consider switching" cue (drills only) live in the Watch core; the phone shows what it is told. */
  return {
    KINDS: KINDS, BASE_KINDS: BASE_KINDS, ROLES: ROLES, CUES: CUES, DUP_S: DUP_S, MAGIC: MAGIC, MAX_FRAME: MAX_FRAME,
    roleOf: roleOf, roleName: roleName, roleHears: roleHears, roleTicks: roleTicks, roleBreaths: roleBreaths,
    safeLabel: safeLabel, createLog: createLog, createClock: createClock, pairKey: pairKey, forPeer: forPeer,
    split: split, createJoiner: createJoiner
  };
});
