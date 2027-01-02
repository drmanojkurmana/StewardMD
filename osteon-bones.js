/* Ostéon Fractures: a skeleton film to tap, adult and child cards for each region, and a position check against each card's own
   limits. ES5. Data: osteon/fractures.json. The films are drawn from the app's 3D skeleton (BodyParts3D), never a patient's. */
(function (G) {
  "use strict";
  var host = G.OSTEON, P = host && host._p, C = G.OSTEON_CORE;
  if (!P || !C) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, D = G.document, esc = I.esc, ico = I.ico, T = P.T, s = P.s, en = P.en, dat = null, V = {};
  var STR = {
    tab: T("Fractures", "फ्रैक्चर"), line: T("Every bone: limits, plaster, surgery", "हर हड्डी: सीमाएँ, प्लास्टर, सर्जरी"), sub: T("Fractures and dislocations", "फ्रैक्चर और जोड़ खिसकना"),
    adult: T("Adult", "वयस्क"), child: T("Child", "बच्चा"), who: T("Who is it?", "मरीज़ कौन है?"), tapB: T("Tap where it hurts", "जहाँ दर्द है वहाँ छुएँ"), find: T("Search fractures", "फ्रैक्चर खोजें"), all: T("All cards", "सभी कार्ड"), none: T("No card has that word. Try the bone's name.", "इस शब्द का कोई कार्ड नहीं। हड्डी का नाम लिखें।"),
    check: T("Check first", "पहले जाँचें"), cls: T("Type", "प्रकार"), lim: T("Is this position acceptable?", "क्या यह स्थिति ठीक है?"), age: T("Age in years", "उम्र, साल में"), hold: T("Without surgery", "बिना सर्जरी"), op: T("Reduce, refer or operate", "बिठाएँ, रेफ़र करें या ऑपरेशन"), fu: T("Follow-up", "फ़ॉलो-अप"), miss: T("What gets missed", "क्या छूट जाता है"), open: T("Open next", "आगे खोलें"),
    in_: T("Within the limits", "सीमा के भीतर"), out: T("Outside the limits", "सीमा से बाहर"), part: T("Within the limits so far. Fill in the rest.", "अब तक सीमा के भीतर। बाकी भी भरें।"), outL: T("Think about reducing it, or ask a senior.", "बिठाने पर विचार करें, या सीनियर से पूछें।"), inL: T("Then check the nerve, the pulse and the skin again.", "फिर नस, नाड़ी और त्वचा दोबारा जाँचें।"), needAge: T("Enter the age: the limit depends on it.", "उम्र दर्ज करें: सीमा उसी पर निर्भर है।"), needRange: T("These limits are for ages {a} to {b}.", "ये सीमाएँ {a} से {b} साल के लिए हैं।"), needPick: T("Choose which one first.", "पहले चुनें कि कौन सी।"),
    film: T("Drawn from a 3D skeleton to show the pattern. Not a patient's X-ray.", "पैटर्न दिखाने के लिए 3D कंकाल से बनाया गया। यह किसी मरीज़ का एक्स-रे नहीं है।"), add: T("Add to my clinic list", "मेरी क्लिनिक सूची में जोड़ें"), up: T("up to {n} {u}", "{n} {u} तक"), under: T("under {n} {u}", "{n} {u} से कम"), other: T("Same place, {w}", "वही जगह, {w}")
  };
  Object.keys(STR).forEach(function (k) { P.STR["b_" + k] = STR[k]; });
  function S(k, v) { return s("b_" + k, v); }
  function H(k, v) { return esc(S(k, v)); }
  // Region, side of the film the label sits on, label's own height and the point its line runs to (percent of the film's width and height).
  var MAP = [["spine", "l", 5.0, 50, 17], ["shoulder", "l", 18.3, 25, 19.5], ["arm", "l", 31.6, 21, 28], ["elbow", "l", 44.9, 17.5, 35], ["forearm", "l", 58.2, 13.5, 42], ["wrist", "l", 71.5, 12, 48.8], ["hand", "l", 84.8, 9, 53], ["pelvis", "r", 15.0, 65, 43.5], ["hip", "r", 28.3, 68, 49], ["thigh", "r", 41.6, 65, 60], ["knee", "r", 54.9, 62, 73], ["leg", "r", 68.2, 63, 83], ["ankle", "r", 81.5, 62, 94.6], ["foot", "r", 94.8, 71, 97.6]];
  function age() { return st.prefs.ostAge === "c" ? "c" : "a"; }
  function reg(id) { return dat.regions.filter(function (r) { return r.id === id; })[0]; }
  function card(id) { return dat.cards.filter(function (c) { return c.id === id; })[0]; }
  function inReg(id, a) { return dat.cards.filter(function (c) { return c.region === id && (!a || c.age === a); }); }

  function render(focusSel) { P.home("bones", STR.sub, "fractures.json", function (d) { dat = d; G.setTimeout(wire, 0); return body(d); }, focusSel); }
  function row(c) { return '<li data-k="' + esc((c.t + " " + c.look + " " + reg(c.region).t + " " + (c.age === "c" ? "child paediatric" : "adult") + " " + (c.cls ? c.cls.t : "") + " " + c.links.map(function (l) { return l[2]; }).join(" ")).toLowerCase()) + '"><button type="button" class="ost-fx" data-act="ofx" data-t="' + c.id + '">' + (c.film ? '<img src="' + esc(I.imgUrl("films/" + c.film + "-s.webp")) + '" alt="" loading="lazy" width="56" height="56">' : '<span class="ost-fx-i">' + ico("bone") + "</span>") + "<span><b>" + en(c.t) + "</b><span>" + en(c.look) + "</span></span>" + ico("chev") + "</button></li>"; }
  function body(d) {
    var a = age();
    return P.seg("oage", [["a", S("adult")], ["c", S("child")]], a, S("who")) + P.find("obQ", STR.find) + '<div id="obMap"><p class="ost-hint">' + H("tapB") + '</p><div class="ost-skel"><img src="' + esc(I.imgUrl("films/skeleton.webp")) + '" alt="" width="420" height="1083">' +
      '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + MAP.map(function (m) { return '<path d="M' + (m[1] === "l" ? -2 : 102) + " " + m[2] + " L" + m[3] + " " + m[4] + '"/>'; }).join("") + "</svg>" +
      MAP.map(function (m) { return '<i class="ost-dot" style="left:' + m[3] + "%;top:" + m[4] + '%"></i>'; }).join("") + MAP.map(function (m) { var n = inReg(m[0], a).length; return '<button type="button" class="ost-reg ' + m[1] + '" style="top:' + m[2] + '%" data-act="oreg" data-t="' + m[0] + '"' + (n ? "" : " disabled") + ">" + en(reg(m[0]).t) + "</button>"; }).join("") + "</div></div>" +
      '<h2 class="sp-h2">' + H("all") + '</h2><ul class="ost-fxs" id="obList">' + d.cards.filter(function (c) { return c.age === a; }).map(row).join("") + '</ul><p class="ost-none" id="obNone" hidden>' + H("none") + '</p><p class="sp-note">' + H("film") + " " + P.h("unit") + "</p>";
  }
  function wire() { P.filter("obQ", "#obList > li", "obNone", function (n, typed) { var m = D.getElementById("obMap"); if (m) m.hidden = typed; }); }
  A.oage = function (b) { var v = b.getAttribute("data-v"); I.setPref("ostAge", v); I.renderHub('[data-act=oage][data-v="' + v + '"]'); };

  function region(id) {
    var l = inReg(id, age()), back = function () { P.toHub("bones", '[data-act=oreg][data-t="' + id + '"]'); };
    if (l.length === 1) return fx(l[0].id, back);
    P.screen({ view: "ost-reg", fresh: true, title: reg(id).t, sub: S(age() === "c" ? "child" : "adult"), again: function () { region(id); }, back: back, html: '<ul class="ost-fxs">' + l.map(row).join("") + "</ul>" });
  }
  A.oreg = function (b) { region(b.getAttribute("data-t")); };
  A.ofx = function (b) { var t = b.getAttribute("data-t"); fx(t, P.returner('[data-act=ofx][data-t="' + t + '"]')); };
  P.go.fx = function (t) { var back = P.returner(); P.load("fractures.json").then(function (d) { dat = d; fx(t, back); }, function () { I.toast(s("err")); }); };

  /* ---------- the position check ---------- */
  function lead(f, m) { return m == null ? "" : S(f.cmp === "lt" ? "under" : "up", { n: m, u: f.unit === "°" ? "°" : f.unit }).replace(" °", "°"); }
  function limHtml(c) {
    var L = c.lim, v = V[c.id] || (V[c.id] = {}), byAge = L.age || L.f.some(function (f) { return f.bands; });
    return '<section class="ost-lim"><h2>' + H("lim") + "</h2>" + (L.note ? '<p class="sp-small">' + en(L.note) + "</p>" : "") + (L.pick ? '<div class="ost-chips">' + L.pick.o.map(function (o) { return P.chip("olpick", o[0], en(o[1]), v[L.pick.k] === o[0]); }).join("") + "</div>" : "") +
      '<div class="ost-obs">' + (byAge ? P.field("ol-age", STR.age, { mode: "decimal", max: 4, value: v.age }) : "") + L.f.map(function (f) { return '<div class="ost-f"><label for="ol-' + f.k + '">' + en(f.label) + '</label><div class="ost-u"><input id="ol-' + f.k + '" inputmode="decimal" autocomplete="off" maxlength="6" value="' + esc(v[f.k] == null ? "" : v[f.k]) + '"><span>' + en(f.unit) + '</span></div><small id="olm-' + f.k + '"></small></div>'; }).join("") + '</div><div id="olAns" aria-live="polite"></div></section>';
  }
  function limWire(c) {
    var L = c.lim, v = V[c.id], box = D.getElementById("olAns"); if (!box) return;
    function go() {
      var r = C.limits(L, v), msg;
      r.rows.forEach(function (x) { var e = D.getElementById("olm-" + x.k), w = e && e.parentNode; if (e) e.textContent = lead(x, x.max); if (w) w.classList.toggle("bad", x.ok === false); });
      msg = r.need === "range" ? ["care", S("needRange", { a: L.age[0], b: L.age[1] }), ""] : r.need && (r.need !== "age" || L.f.some(function (f) { return C.num(v[f.k]) != null; })) ? ["care", S(r.need === "pick" ? "needPick" : "needAge"), ""] : r.state === "out" ? ["stop", S("out"), S("outL")] : r.state === "in" ? ["ok", S("in_"), S("inL")] : r.state === "part" ? ["ok", S("part"), ""] : null;
      box.innerHTML = msg ? '<div class="ost-ans is-' + msg[0] + '"><b>' + esc(msg[1]) + "</b>" + (msg[2] ? "<p>" + esc(msg[2]) + "</p>" : "") + "</div>" : "";
    }
    ["age"].concat(L.f.map(function (f) { return f.k; })).forEach(function (k) { P.on("ol-" + k, "input", function () { v[k] = P.val("ol-" + k); go(); }); });
    A.olpick = function (b) { v[L.pick.k] = b.getAttribute("data-v"); if (st.again) st.again('[data-act=olpick][data-v="' + v[L.pick.k] + '"]'); };
    go();
  }

  /* ---------- a card ---------- */
  function film(c) { return c.film ? '<figure class="ost-film"><img src="' + esc(I.imgUrl("films/" + c.film + ".webp")) + '" alt="' + esc("X-ray picture: " + c.t) + '" loading="lazy" decoding="async"><figcaption>' + H("film") + "</figcaption></figure>" : ""; }
  function sect(k, l, cls) { return l && l.length ? '<h2 class="sp-h2">' + H(k) + "</h2>" + (typeof l[0] === "string" ? P.plain(l, cls) : P.list(l, dat.refs, cls)) : ""; }
  function fx(id, back, focus) {
    var c = card(id); if (!c) return; var twin = dat.cards.filter(function (x) { return x.id === id + "-c" || x.id + "-c" === id; })[0], refs = P.keysOf([].concat(c.checks, c.hold || [], c.op || [], c.fu || [])).concat(c.cls && c.cls.refs || [], c.lim && c.lim.ref || []);
    P.screen({ view: "ost-fx", keep: true, title: c.t, sub: reg(c.region).t + ", " + S(c.age === "c" ? "child" : "adult"), again: function (f) { fx(id, back, f); }, back: back, focus: typeof focus === "string" ? focus : null, html:
      '<p class="ost-lede">' + en(c.look) + "</p>" + film(c) + sect("check", c.checks, "ost-dots") +
      (c.cls ? '<h2 class="sp-h2">' + H("cls") + '</h2><p class="sp-small">' + en(c.cls.t) + '</p><ul class="ost-types">' + c.cls.rows.map(function (r) { return "<li><b>" + en(r[0]) + "</b><span>" + en(r[1]) + (r[2] ? (r[1] ? '</span><span class="do">' : "") + en(r[2]) : "") + "</span></li>"; }).join("") + "</ul>" : "") +
      (c.lim ? limHtml(c) : "") + sect("hold", c.hold, "ost-dots") + sect("op", c.op, "ost-dots") + sect("fu", c.fu, "ost-dots") + sect("miss", c.miss, "ost-dots no") + P.btn("ofxadd", STR.add, { icon: "plus" }) +
      (c.links.length || twin ? '<h2 class="sp-h2">' + H("open") + "</h2>" + P.links(c.links.concat(twin ? [["fx", twin.id, S("other", { w: S(twin.age === "c" ? "child" : "adult").toLowerCase() })]] : [])) : "") + P.btn("ofxcopy", P.STR.copy, { icon: "copy" }) + P.refList(dat.refs, refs) });
    if (c.lim) limWire(c);
    A.ofxadd = function () { host._clinic.add(c); };
    A.ofxcopy = function () {
      function b(t, l) { return l && l.length ? "\n" + t + "\n" + l.map(function (x) { return "- " + (x.t || x); }).join("\n") : ""; } var v = V[c.id] || {}, got = c.lim ? C.limits(c.lim, v) : null;
      P.copy(c.t + (c.age === "c" ? " (child)" : "") + b("Check", c.checks) + (got && got.state !== "empty" ? b("Position", got.rows.filter(function (r) { return r.v != null; }).map(function (r) { return r.label + " " + r.v + (r.unit === "°" ? "" : " ") + r.unit + (r.max == null ? "" : ", limit " + r.max + (r.ok ? " (within)" : " (outside)")); })) : "") + b("Without surgery", c.hold) + b("Reduce, refer or operate", c.op) + b("Follow-up", c.fu));
    };
  }
  host._bones = { get: function () { return P.load("fractures.json"); } };
  host.registerHome({ id: "bones", icon: "bone", title: STR.tab, line: STR.line, render: render });
})(typeof window !== "undefined" ? window : this);
