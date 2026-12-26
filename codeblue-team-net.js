/* codeblue-team-net.js: phones in one Code Blue team find each other and keep one log (window.CodeBlueTeamNet). No DOM.
 *
 * Reuses SyncProbe's relay service, pairing codes and key agreement (kardia-sync.js) with its own protocol id, so SyncProbe is
 * untouched. The relay joins two phones per room, so the lead holds one room per member. Bluetooth is not used: the
 * KardiaBle plugin accepts one other phone only (local-plugins/capacitor-kardia-ble, "one central").
 *
 * Every message is sealed with AES-GCM under a key only the two phones hold; the relay sees bytes. Rooms last 5 minutes on
 * the relay, so the lead opens the next room at 4 minutes. Both phones can work out the next room's code from their key, so
 * a phone that drops out finds its way back without a new scan, and the logs swap what each is missing. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./codeblue-team-core.js"));
  else root.CodeBlueTeamNet = factory(root.CodeBlueTeamCore);
})(typeof self !== "undefined" ? self : this, function (Core) {
  "use strict";
  var PREFIX = "smd-codeteam:1:";
  var T = { HELLO: 1, SEALED: 2 };
  var ROOM_MS = 240000, ROOM_DEAD_MS = 285000, LOST_MS = 6500, BEAT_MS = 2000, MAX_TEAM = 6;
  var CODE_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  var HTTP = "https://kardia-sync.drmanojkurmana.workers.dev";

  function create(env) {
    var K = env.K, P = K._pure, subtle = env.subtle, now = env.now;
    var me = null, role = "", side = null, log = null, listeners = [], timer = null, kp = null, pubB64 = "";
    var links = [], opening = null, leadState = null, clock = null, up = null, stopped = false, note = "", drill = false, roster = [], ended = false;

    function emit(type, data) { listeners.slice().forEach(function (f) { try { f(type, data || {}); } catch (e) {} }); }
    function utf(s) { return new TextEncoder().encode(s); }
    function text(b) { return new TextDecoder().decode(b); }
    function httpUrl() { return String(env.http || HTTP).replace(/\/$/, ""); }
    function wsUrl() { return httpUrl().replace(/^http/i, "ws"); }
    function hex(b) { return P.bytesToHex(b); }
    function err(reason, msg) { var e = new Error(msg || reason); e.reason = reason; return e; }

    /* ---------- relay ---------- */
    function post(path, body) {
      return env.token().then(function (tok) {
        var h = { "Content-Type": "application/json" }; if (tok && tok !== "kardia-anon") h.Authorization = "Bearer " + tok;
        return env.fetch(httpUrl() + path, { method: "POST", headers: h, body: JSON.stringify(body) }).then(function (r) {
          if (r.status === 404) throw err("not-found"); if (r.status === 429) throw err("rate-limited"); if (!r.ok) throw err("relay");
          return r.json();
        }, function () { throw err("offline"); }).then(function (d) { d._tok = tok || "kardia-anon"; return d; });
      });
    }
    function openRoom(code) {
      var sid = hex(env.random(16));
      return post("/sync/session", { shortCode: code, sessionId: sid, displayPub: pubB64 }).then(function (d) {
        if (!d.roomId || !d.roomToken) throw err("relay");
        return { sid: sid, code: code, roomId: d.roomId, roomToken: d.roomToken, tok: d._tok, at: now() };
      });
    }
    function socket(room, relayRole, on) {
      return new Promise(function (res, rej) {
        var ws, done = false;
        try { ws = new env.WebSocket(wsUrl() + "/sync/room?id=" + encodeURIComponent(room.roomId) + "&role=" + relayRole, ["kardia-sync", room.tok || "kardia-anon", room.roomToken]); } catch (e) { rej(err("offline")); return; }
        ws.binaryType = "arraybuffer";
        ws.onopen = function () { done = true; res(ws); };
        ws.onmessage = function (e) { on.bytes(new Uint8Array(e.data), ws); };
        ws.onclose = ws.onerror = function () { if (!done) { done = true; rej(err("offline")); } on.gone(ws); };
      });
    }
    function drop(ws) { if (!ws) return; ws.onmessage = ws.onclose = ws.onerror = null; try { ws.close(1000, "done"); } catch (e) {} }

    /* ---------- one sealed link ---------- */
    function Link(o) {
      var L = { dev: o.dev || "", role: "", state: o.state || "wait", ws: null, room: null, nextWs: null, n: 0, key: null, code4: "", kinds: Core.BASE_KINDS, vec: {}, sent: {}, sentAt: 0, rx: now(), q: [], msg: 0, so: 0, si: 0, tail: Promise.resolve(), join: Core.createJoiner(), busy: false, tries: 0, at: 0, peerPub: null };
      L.derive = function (peerPub, sidHex) {
        return K.deriveSessionKey(kp.keyPair.privateKey, peerPub, P.hexToBytes(sidHex)).then(function (r) {
          var raw = P.hmacSha256(r.key, utf("codeblue-team-v1"));
          L.base = P.hmacSha256(r.key, utf("codeblue-team-rooms-v1")); L.code4 = r.confirmCode;
          return subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
        }).then(function (k) { L.key = k; });
      };
      /* The code of the n-th room for this pair of phones. Only they can work it out. */
      L.roomCode = function (n) { var h = P.hmacSha256(L.base, utf("room " + n)), s = ""; for (var i = 0; i < 6; i++) s += CODE_ABC.charAt(h[i] % CODE_ABC.length); return s; };
      L.push = function (type, bytes) { var fr = Core.split(type, L.msg = (L.msg + 1) & 65535, bytes); if (fr) { L.q = L.q.concat(fr); pump(L); } };
      L.send = function (m) {
        if (!L.key) return; m.q = ++L.so;
        L.tail = L.tail.then(function () {
          var iv = env.random(12);
          return subtle.encrypt({ name: "AES-GCM", iv: iv }, L.key, utf(JSON.stringify(m))).then(function (c) {
            var b = new Uint8Array(12 + c.byteLength); b.set(iv); b.set(new Uint8Array(c), 12); L.push(T.SEALED, b);
          });
        }).catch(function () {});
      };
      L.open = function (b) {
        if (!L.key || b.length < 29) return Promise.resolve(null);
        return subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, L.key, b.slice(12)).then(function (p) {
          var m = JSON.parse(text(new Uint8Array(p))); if (!(m.q > L.si)) return null; L.si = m.q; return m;
        }, function () { return null; });
      };
      L.close = function () { drop(L.ws); drop(L.nextWs); L.ws = L.nextWs = null; L.q = []; };
      return L;
    }
    /* The relay allows 60 small frames a second each way; stay under it. */
    function pump(L) {
      if (L.pumping) return;
      function step() {
        var ws = L.ws, n = 0;
        while (n < 4 && L.q.length && ws && ws.readyState === 1 && !(ws.bufferedAmount > 4096)) { try { ws.send(L.q.shift()); } catch (e) { break; } n++; }
        if (L.q.length && L.ws) { L.pumping = env.setTimeout(step, 90); } else L.pumping = null;
        if (!L.ws) L.q = [];
      }
      step();
    }
    function sendOps(L) {
      if (L.state !== "ok" || !log) return;
      if (now() - L.sentAt > 4000) L.sent = copy(L.vec); // no word of what arrived: start again from what they said they have
      var ops = log.missing(L.sent, 12); if (!ops.length) return;
      ops.forEach(function (o) { L.sent[o.b] = o.c; }); L.sentAt = now();
      L.send({ t: "op", o: ops.map(function (o) { return Core.forPeer(o, L.kinds); }) });
    }
    function copy(o) { var r = {}; Object.keys(o || {}).forEach(function (k) { r[k] = o[k]; }); return r; }
    function gotVec(L, v) { L.vec = v || {}; Object.keys(L.vec).forEach(function (b) { if ((L.sent[b] || 0) < L.vec[b]) L.sent[b] = L.vec[b]; }); }
    function gotOps(L, list, only) {
      var added = 0; (list || []).forEach(function (o) { if (only && o.b !== only) return; if (log.apply(o)) added++; });
      if (added) { emit("log"); links.forEach(function (x) { if (x !== L) sendOps(x); }); }
    }

    /* ---------- lead ---------- */
    function host(opts) {
      side = "lead"; me = "A"; role = (opts && opts.role) || ""; drill = !!(opts && opts.drill); log = Core.createLog("A"); links = []; stopped = false; ended = false;
      return keys().then(function () { startTimer(); return openJoin(); });
    }
    function keys() { return K.generateKeyPair().then(function (r) { kp = r; pubB64 = r.publicKeyB64; }); }
    var nextDev = 1;
    /* One open room waits for the next person. Its code works once; a new one appears as soon as someone uses it. */
    function openJoin() {
      if (stopped || side !== "lead" || links.filter(function (l) { return l.state !== "wait"; }).length >= MAX_TEAM) { opening = null; emit("change"); return Promise.resolve(null); }
      var L = Link({ state: "wait" }), code = P.makeShortCode(env.random(6));
      return openRoom(code).then(function (room) {
        L.room = room; return socket(room, "display", { bytes: function (b, ws) { leadBytes(L, b, ws); }, gone: function (ws) { gone(L, ws); } });
      }).then(function (ws) {
        if (stopped) { drop(ws); return null; }
        L.ws = ws; if (opening) opening.close(); opening = L; note = ""; emit("change"); return L;
      }, function (e) { note = e.reason || "offline"; emit("change"); env.setTimeout(function () { if (!opening && !stopped) openJoin(); }, note === "rate-limited" ? 60000 : 5000); return null; });
    }
    function leadBytes(L, b, ws) {
      var m = L.join(b); if (!m) return;
      if (m.type === T.HELLO) {
        if (m.bytes.length !== 65 || m.bytes[0] !== 4) return;
        var h = hex(m.bytes); if (L.peerPub === h) { L.rx = now(); return; } if (L.peerPub) return;
        L.peerPub = h; L.rx = now();
        L.derive(m.bytes, L.room.sid).then(function () {
          L.state = "confirm"; if (opening === L) opening = null; links.push(L); emit("change"); openJoin();
        }, function () { L.close(); });
        return;
      }
      L.tail2 = (L.tail2 || Promise.resolve()).then(function () { return L.open(m.bytes); }).then(function (x) {
        if (!x) return; if (ws === L.nextWs) { drop(L.ws); L.ws = L.nextWs; L.nextWs = null; L.room = L.nextRoom; L.nextRoom = null; L.n = L.room.n; L.q = []; L.sent = {}; }
        L.rx = now(); if (L.state === "lost") { L.state = "ok"; L.sent = {}; emit("change"); }
        if (L.state === "ok") leadMsg(L, x);
      });
    }
    function leadMsg(L, x) {
      if (x.t === "pi") { L.send({ t: "po", a: x.a, b: now() }); gotVec(L, x.v); if (x.r !== L.role) { L.role = x.r || ""; emit("change"); } if (x.k) L.kinds = x.k; sendOps(L); }
      else if (x.t === "op") { gotOps(L, x.o, L.dev); L.send({ t: "st", v: log.vec(), s: stateMsg() }); }
      else if (x.t === "bye") { L.state = "left"; L.close(); emit("change"); }
    }
    function accept(L) {
      if (!L || L.state !== "confirm") return;
      L.dev = String.fromCharCode(65 + nextDev++); L.state = "ok"; L.rx = now(); L.at = now();
      L.send({ t: "wel", d: L.dev, k: Core.KINDS, s: stateMsg(), v: log.vec() }); emit("change");
    }
    function refuse(L) { if (!L) return; L.close(); links = links.filter(function (x) { return x !== L; }); emit("change"); }
    function stateMsg() {
      var s = env.state ? env.state() : {};
      return { at: now(), e: Math.round((s.elapsed || 0) * 10) / 10, r: s.running ? 1 : 0, p: s.paused ? 1 : 0, m: s.mode || "adult", d: drill ? 1 : 0, x: ended ? 1 : 0, w: members().map(function (m) { return [m.dev, m.role, m.linked ? 1 : 0]; }) };
    }
    /* Next room for a link: ahead of the relay's 5 minute limit, or because the phone has gone quiet. */
    function nextRoom(L) {
      if (L.busy || stopped) return; L.busy = true;
      var n = Math.max(L.n, L.lastN || 0) + 1; L.lastN = n;
      openRoom(L.roomCode(n)).then(function (room) {
        room.n = n; drop(L.nextWs); L.nextRoom = room;
        return socket(room, "display", { bytes: function (b, ws) { leadBytes(L, b, ws); }, gone: function (ws) { gone(L, ws); } });
      }).then(function (ws) { L.busy = false; L.tries = 0; L.nextWs = ws; if (L.state === "ok") L.send({ t: "rot", n: n }); },
        function (e) { L.nextRoom = null; L.tries++; var wait = e.reason === "rate-limited" ? 60000 : Math.min(15000, 2000 * Math.pow(2, Math.min(3, L.tries))); env.setTimeout(function () { L.busy = false; }, wait); });
    }
    function gone(L, ws) {
      if (ws === L.nextWs) { L.nextWs = null; return; }
      if (ws !== L.ws) return; L.ws = null; L.q = [];
      if (L.state === "wait") { if (opening === L) { opening = null; if (!stopped) openJoin(); } }
      else if (L.state === "confirm") { links = links.filter(function (x) { return x !== L; }); emit("change"); }
      else if (L.state === "ok") { L.state = "lost"; emit("change"); }
    }

    /* ---------- member ---------- */
    function parse(input) {
      var s = String(input || "").trim();
      if (s.indexOf(PREFIX) === 0) {
        var p = s.slice(PREFIX.length).split(":"); if (p.length !== 6 || !/^[0-9a-f]{32}$/.test(p[0]) || !/^[0-9a-f]{32}$/i.test(p[4])) return null;
        return { sid: p[0], pub: p[1], code: p[2], exp: +p[3], roomId: p[4], roomToken: p[5] };
      }
      var c = s.toUpperCase().replace(/[^A-Z2-9]/g, ""); return /^[A-Z2-9]{6}$/.test(c) ? { code: c } : null;
    }
    function join(input, opts) {
      var p = parse(input); if (!p) return Promise.reject(err("bad-code"));
      side = "member"; role = (opts && opts.role) || ""; me = null; log = null; clock = Core.createClock(); stopped = false; ended = false; leadState = null;
      return keys().then(function () {
        if (p.roomId) return env.token().then(function (tok) { p.tok = tok; return p; });
        return post("/sync/code", { code: p.code }).then(function (d) { return { sid: String(d.sessionId).toLowerCase(), pub: d.displayPub, roomId: d.roomId, roomToken: d.roomToken, tok: d._tok }; });
      }).then(function (room) {
        var pub = P.b64urlDecode(room.pub); if (pub.length !== 65 || pub[0] !== 4) throw err("bad-code");
        up = Link({ state: "confirm" }); up.room = room; up.at = now();
        return up.derive(pub, room.sid).then(function () { return attachUp(room); });
      }).then(function () { up.push(T.HELLO, kp.publicKeyBytes); startTimer(); emit("change"); return up.code4; });
    }
    function attachUp(room) {
      return socket(room, "probe", { bytes: memberBytes, gone: function (ws) { if (up && ws === up.ws) { up.ws = null; if (up.state === "ok") { up.state = "lost"; emit("change"); } } } }).then(function (ws) { drop(up.ws); up.ws = ws; up.q = []; up.at = now(); });
    }
    function memberBytes(b) {
      var L = up, m = L && L.join(b); if (!m || m.type !== T.SEALED) return;
      L.tail2 = (L.tail2 || Promise.resolve()).then(function () { return L.open(m.bytes); }).then(function (x) {
        if (!x) return; L.rx = now();
        if (x.t === "wel" && !me) { me = x.d; log = Core.createLog(me); L.kinds = x.k || Core.BASE_KINDS; L.state = "ok"; L.vec = x.v || {}; setLead(x.s); emit("joined"); emit("change"); beat(); return; }
        if (!me) return;
        if (L.state === "lost") { L.state = "ok"; L.sent = {}; emit("change"); }
        if (x.t === "po") { clock.sample(x.a, x.b, now()); emit("clock"); }
        else if (x.t === "st") { gotVec(L, x.v); setLead(x.s); sendOps(L); }
        else if (x.t === "op") { gotOps(L, x.o); beat(); }
        else if (x.t === "rot") rejoin(x.n);
        else if (x.t === "bye") { ended = true; stopped = true; L.close(); L.state = "left"; stopTimer(); emit("ended"); emit("change"); }
      });
    }
    function setLead(s) { if (!s) return; leadState = s; leadState.gotAt = now(); drill = !!s.d; roster = s.w || []; if (s.x && !ended) { ended = true; emit("ended"); } emit("lead"); }
    function beat() { if (up && up.state === "ok") up.send({ t: "pi", a: now(), v: log.vec(), r: role, k: Core.KINDS }); }
    /* Back in: try the room the lead named, else the next few codes both phones can work out. */
    function rejoin(n) {
      var L = up; if (L.busy || stopped) return; L.busy = true;
      var want = n || Math.max(L.n, 0) + 1 + (L.tries % 3);
      post("/sync/code", { code: L.roomCode(want) }).then(function (d) {
        return attachUp({ roomId: d.roomId, roomToken: d.roomToken, tok: d._tok }).then(function () { L.busy = false; L.tries = 0; L.n = want; L.sent = {}; L.rx = now(); if (L.state === "lost") L.state = "ok"; beat(); emit("change"); });
      }).catch(function (e) {
        L.tries++; var wait = e.reason === "rate-limited" ? 45000 : Math.min(12000, 1500 * Math.pow(1.6, Math.min(5, L.tries))) * (0.8 + env.random(1)[0] / 640);
        env.setTimeout(function () { L.busy = false; if (!L.ws && !stopped) rejoin(); }, wait);
      });
    }

    /* ---------- heartbeat ---------- */
    function startTimer() { stopTimer(); timer = env.setInterval(tick, BEAT_MS); }
    function stopTimer() { if (timer) env.clearInterval(timer); timer = null; }
    function tick() {
      if (stopped) return; var t = now();
      if (side === "lead") {
        if (opening && t - opening.room.at > ROOM_MS) { var old = opening; opening = null; old.close(); openJoin(); }
        links.forEach(function (L) {
          if (L.state === "left" || L.state === "confirm") return;
          if (L.state === "ok" && t - L.rx > LOST_MS) { L.state = "lost"; emit("change"); }
          if (L.state === "ok") { L.send({ t: "st", v: log.vec(), s: stateMsg() }); sendOps(L); }
          var roomAge = L.nextRoom ? t - L.nextRoom.at : null;
          if (roomAge != null && roomAge > ROOM_DEAD_MS) { drop(L.nextWs); L.nextWs = null; L.nextRoom = null; roomAge = null; }
          if (roomAge == null && !L.busy && (L.state === "lost" || t - L.room.at > ROOM_MS)) nextRoom(L);
        });
      } else if (up) {
        if (up.state === "confirm") { if (up.ws) up.push(T.HELLO, kp.publicKeyBytes); if (!up.ws || t - up.at > ROOM_MS) { stop("expired"); } return; }
        if (up.state === "ok" && t - up.rx > LOST_MS) { up.state = "lost"; drop(up.ws); up.ws = null; emit("change"); }
        if (up.state === "ok") { beat(); sendOps(up); } else if (up.state === "lost" && !up.busy) rejoin();
      }
    }
    function members() {
      if (side === "lead") return [{ dev: "A", role: role, linked: true, lead: true }].concat(links.filter(function (l) { return l.state === "ok" || l.state === "lost"; }).map(function (l) { return { dev: l.dev, role: l.role, linked: l.state === "ok", link: l }; }));
      return roster.map(function (w) { return { dev: w[0], role: w[0] === me ? role : w[1], linked: !!w[2], lead: w[0] === "A", me: w[0] === me }; });
    }
    function stop(why) {
      if (side === "lead") links.forEach(function (L) { if (L.state === "ok") L.send({ t: "bye" }); }); else if (up && up.state === "ok") up.send({ t: "bye" });
      stopTimer(); note = why || "";
      var all = links.concat(up ? [up] : [], opening ? [opening] : []);
      env.setTimeout(function () { stopped = true; all.forEach(function (L) { L.close(); }); }, 400);
      opening = null; if (up) up.state = "left"; emit("change");
    }
    return {
      host: host, join: join, accept: accept, refuse: refuse, stop: stop, parse: parse, members: members,
      on: function (f) { listeners.push(f); return function () { listeners = listeners.filter(function (x) { return x !== f; }); }; },
      log: function () { return log; }, me: function () { return me; }, side: function () { return side; }, role: function () { return role; }, drill: function () { return drill; },
      setRole: function (r) { role = Core.roleOf(r) ? r : ""; if (side === "member") beat(); emit("change"); },
      changed: function () { if (side === "lead") links.forEach(sendOps); else if (up) sendOps(up); emit("log"); },
      waiting: function () { return links.filter(function (l) { return l.state === "confirm"; }); },
      joinInfo: function () { if (!opening || !opening.room) return null; var r = opening.room; return { code: r.code, qr: PREFIX + r.sid + ":" + pubB64 + ":" + r.code + ":" + (r.at + 300000) + ":" + r.roomId + ":" + r.roomToken }; },
      confirmCode: function () { return up ? up.code4 : ""; }, note: function () { return note; }, ended: function () { return ended; },
      endCode: function () { ended = true; links.forEach(function (L) { if (L.state === "ok") L.send({ t: "st", v: log.vec(), s: stateMsg() }); }); },
      /* linked: this phone can reach the team right now. A lead is linked while at least one member is. */
      linked: function () { if (side === "member") return !!up && up.state === "ok"; var m = members().slice(1); return !m.length || m.some(function (x) { return x.linked; }); },
      joined: function () { return side === "lead" ? !stopped : !!me; },
      /* The lead's code clock now, in seconds, or null before the first good ping. */
      leadElapsed: function () { if (!leadState || !clock) return null; var L = clock.lead(now()); if (L == null) L = leadState.at + (now() - leadState.gotAt); return leadState.r ? leadState.e + Math.max(0, L - leadState.at) / 1000 : leadState.e; },
      leadState: function () { return leadState; }, clockRtt: function () { return clock ? clock.rtt() : null; }, _links: function () { return links; }, _up: function () { return up; }
    };
  }
  return { create: create, PREFIX: PREFIX, ROOM_MS: ROOM_MS, LOST_MS: LOST_MS, MAX_TEAM: MAX_TEAM, HTTP: HTTP };
});
