/* Ostéon Measure: an X-ray ruler on a photo (two-line angle, Cobb, Böhler, length against a known size), a goniometer and a
   scoliometer from the phone's gravity sensor. ES5. The photo is read in memory only: it is never saved or sent.
   Maths in osteon-core.js. A phone photo of a screen is not a calibrated film, and every screen says so. */
(function (G) {
  "use strict";
  var host = G.OSTEON, P = host && host._p, C = G.OSTEON_CORE, X = host && host._tools;
  if (!P || !C || !X) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, D = G.document, T = P.T, esc = I.esc, en = P.en, F = X.F;
  var STR = {
    pick: T("Take or choose a picture", "फ़ोटो लें या चुनें"), sample: T("Try it on a drawn film", "बनी हुई फ़िल्म पर आज़माएँ"), other: T("Another picture", "दूसरी फ़ोटो"), priv: T("Stays in this screen. It is not saved or sent.", "इसी स्क्रीन में रहती है। न सहेजी जाती है, न भेजी जाती है।"), rough: T("A photo of a film or screen is a guide only. For a decision, measure on the viewer.", "फ़िल्म या स्क्रीन की फ़ोटो केवल अंदाज़ा है। फ़ैसले के लिए व्यूअर पर नापें।"),
    angle: T("Angle", "कोण"), cobb: T("Cobb", "Cobb"), bohler: T("Böhler", "Böhler"), length: T("Length", "लंबाई"), clear: T("Clear marks", "निशान हटाएँ"), known: T("Real size of line 1, mm", "रेखा 1 की असली लंबाई, mm"), badPic: T("That picture did not open. Try another.", "यह फ़ोटो नहीं खुली। दूसरी आज़माएँ।"),
    zero: T("Set zero here", "यहाँ शून्य करें"), hold: T("Hold the reading", "रीडिंग रोकें"), go: T("Carry on", "जारी रखें"), startS: T("Turn on the sensor", "सेंसर चालू करें"), noS: T("This phone did not share its motion sensor. Allow motion access for StewardMD in the phone's settings, then try again.", "इस फ़ोन ने मोशन सेंसर नहीं दिया। फ़ोन की सेटिंग में StewardMD को मोशन की अनुमति दें, फिर कोशिश करें।")
  };
  Object.keys(STR).forEach(function (k) { P.STR["m_" + k] = STR[k]; });
  function S(k) { return P.s("m_" + k); }
  function H(k) { return esc(S(k)); }

  /* ---------- the ruler ---------- */
  var MODE = {
    angle: { n: 4, say: ["Tap one end of line 1", "Tap the other end of line 1", "Tap one end of line 2", "Tap the other end of line 2"] },
    cobb: { n: 4, say: ["Top tilted bone: one end of its upper edge", "Other end of that edge", "Bottom tilted bone: one end of its lower edge", "Other end of that edge"] },
    bohler: { n: 3, say: ["Top of the heel bone at the back", "Highest point of the joint surface", "Top of the front process"] },
    length: { n: 4, say: ["Something of known size: one end", "Its other end", "What you want to measure: one end", "Its other end"] }
  };
  var R = { mode: "angle", url: "", w: 0, h: 0, p: [], mm: "" };
  function drop() { if (R.url && /^blob:/.test(R.url)) try { G.URL.revokeObjectURL(R.url); } catch (e) {} R.url = ""; R.p = []; }
  function result() {
    var p = R.p, v; if (p.length < MODE[R.mode].n) return null;
    if (R.mode === "bohler") { v = C.round(C.bohler(p)); return { t: v + "°", x: v >= 20 && v <= 40 ? ["ok", "In the normal range", "20 to 40°."] : v < 20 ? ["stop", "Flat: the heel bone is crushed", "Normal is 20 to 40°. Compare with the other side."] : ["care", "Above the usual range", "Normal is 20 to 40°. Check the three points."] }; }
    if (R.mode === "length") { v = C.mm([p[2], p[3]], [p[0], p[1]], R.mm); return v == null ? { t: "?", x: ["care", "Enter the real size of line 1", "A screw, a coin or a scale ball in the same plane as the bone."] } : { t: C.round(v, 1) + " mm" }; }
    v = C.round(C.between([p[0], p[1]], [p[2], p[3]])); if (R.mode === "angle") return { t: v + "°" };
    return { t: v + "°", x: v < 10 ? ["ok", "Under 10°", "Not scoliosis by angle. Reading error is about 5°."] : ["care", "Cobb " + v + "°", "Reading error is about 5°."] };
  }
  F.ruler = function (back, f) {
    var m = MODE[R.mode];
    function leaveIt() { drop(); }
    X.scr("ruler", function () { leaveIt(); back(); }, (R.url ? P.seg("orm", Object.keys(MODE).map(function (k) { return [k, S(k)]; }), R.mode, X.S("ruler")) + '<p class="ost-tapnext" id="orSay" aria-live="polite"></p><div class="ost-film ruler" id="orBox"><img id="orImg" alt="" draggable="false" src="' + esc(R.url) + '"><svg id="orSvg" aria-hidden="true"></svg><div class="ost-loupe" id="orLp" hidden><i></i></div></div>' +
      '<div id="orOut" aria-live="polite"></div>' + (R.mode === "length" ? P.field("orMm", STR.known, { mode: "decimal", value: R.mm }) + '<p class="sp-small">' + en("Tip to apex: measure on both films and add them. Keep the total under 25 mm.") + "</p>" : "") + '<div class="ost-two">' + P.btn("orx", STR.clear) + P.btn("orn", STR.other) + "</div>"
      : '<label class="sp-btn pri sp-wide ost-file">' + I.ico("snapshot") + " " + H("pick") + '<input type="file" id="orFile" accept="image/*"></label>' + P.btn("ors", STR.sample)) + '<p class="sp-small">' + H("priv") + " " + H("rough") + "</p>" + P.links([["tool", "angles", "Normal angles"]]), [], { f: f });
    P.on("orFile", "change", function () { var x = D.getElementById("orFile").files[0]; if (x) take(G.URL.createObjectURL(x)); });
    P.on("orMm", "input", function () { R.mm = P.val("orMm"); paint(); });
    A.ors = function () { R.mode = "bohler"; take(I.imgUrl("films/calcaneus.webp")); };
    A.orn = function () { drop(); F.ruler(back); };
    A.orx = function () { R.p = []; paint(); };
    A.orm = function (b) { R.mode = b.getAttribute("data-v"); R.p = []; F.ruler(back, '[data-act=orm][data-v="' + R.mode + '"]'); };
    function take(u) { var i = new G.Image(); i.onload = function () { R.url = u; R.w = i.naturalWidth; R.h = i.naturalHeight; R.p = []; F.ruler(back); }; i.onerror = function () { I.toast(S("badPic")); }; i.src = u; }
    if (R.url) { wire(); paint(); }
    function wire() {
      var box = D.getElementById("orBox"), lp = D.getElementById("orLp"), hold = -1;
      function at(e) { var b = box.getBoundingClientRect(); return { x: Math.max(0, Math.min(R.w, (e.clientX - b.left) / b.width * R.w)), y: Math.max(0, Math.min(R.h, (e.clientY - b.top) / b.height * R.h)) }; }
      function look(p) { var b = box.getBoundingClientRect(), z = 2.2, k = b.width / R.w; lp.hidden = false; lp.className = "ost-loupe" + (p.x < R.w / 2 && p.y < R.h / 2 ? " right" : ""); lp.style.backgroundImage = 'url("' + R.url + '")'; lp.style.backgroundSize = b.width * z + "px " + b.height * z + "px"; lp.style.backgroundPosition = 60 - p.x * k * z + "px " + (60 - p.y * k * z) + "px"; }
      box.addEventListener("pointerdown", function (e) {
        var p = at(e), b = box.getBoundingClientRect(), near = 30 / b.width * R.w; hold = -1; e.preventDefault();
        R.p.forEach(function (q, i) { if (C.len([p, q]) < near && (hold < 0 || C.len([p, q]) < C.len([p, R.p[hold]]))) hold = i; }); // a finger near a point moves that point
        if (hold < 0) { if (R.p.length >= m.n) return; R.p.push(p); hold = R.p.length - 1; } try { box.setPointerCapture(e.pointerId); } catch (x) {} look(R.p[hold]); paint();
      });
      box.addEventListener("pointermove", function (e) { if (hold < 0) return; R.p[hold] = at(e); look(R.p[hold]); paint(); });
      ["pointerup", "pointercancel"].forEach(function (n) { box.addEventListener(n, function () { if (hold >= 0) I.haptic("light"); hold = -1; lp.hidden = true; }); });
    }
    function paint() {
      var svg = D.getElementById("orSvg"), p = R.p, r = R.w / 60, o = "", res = result(); if (!svg) return; svg.setAttribute("viewBox", "0 0 " + R.w + " " + R.h);
      function ln(a, b, c) { return '<line class="' + (c || "") + '" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>'; }
      function far(a, b) { var dx = (b.x - a.x) * 40, dy = (b.y - a.y) * 40; return ln({ x: a.x - dx, y: a.y - dy }, { x: b.x + dx, y: b.y + dy }, "far"); }
      if (R.mode === "bohler") { if (p[1]) o += ln(p[0], p[1]) + far(p[0], p[1]); if (p[2]) o += ln(p[1], p[2]) + far(p[1], p[2]); } else { if (p[1]) o += (R.mode === "length" ? "" : far(p[0], p[1])) + ln(p[0], p[1]); if (p[3]) o += (R.mode === "length" ? "" : far(p[2], p[3])) + ln(p[2], p[3]); }
      svg.innerHTML = o + p.map(function (q, i) { return '<circle cx="' + q.x + '" cy="' + q.y + '" r="' + r + '"/>'; }).join("");
      D.getElementById("orSay").textContent = p.length < m.n ? (p.length + 1) + " of " + m.n + ". " + m.say[p.length] : "Drag any point to adjust it.";
      D.getElementById("orOut").innerHTML = res ? '<div class="ost-big"><span><b>' + esc(res.t) + "</b></span></div>" + (res.x ? P.answer(res.x) : "") : "";
    }
  };

  /* ---------- the phone's gravity sensor ---------- */
  function sense(hear, fail) {
    var on = false, got = false, g = null;
    function h(e) { var a = e.accelerationIncludingGravity; if (!a || a.x == null) return; got = true; if (!g) g = { x: a.x, y: a.y, z: a.z }; else { g.x += (a.x - g.x) * 0.15; g.y += (a.y - g.y) * 0.15; g.z += (a.z - g.z) * 0.15; } hear(g); }
    function go(ok) { if (!ok) return fail(); on = true; G.addEventListener("devicemotion", h, true); G.setTimeout(function () { if (on && !got) { off(); fail(); } }, 1500); }
    function off() { if (on) G.removeEventListener("devicemotion", h, true); on = false; }
    try { if (!G.DeviceMotionEvent) fail(); else if (typeof G.DeviceMotionEvent.requestPermission === "function") G.DeviceMotionEvent.requestPermission().then(function (r) { go(r === "granted"); }, function () { go(false); }); else go(true); } catch (e) { fail(); }
    return off;
  }
  // k: screen, how: lines, read(g, zero) -> degrees to show, base(g) -> what "zero" stores, verdict(n) -> answer or null
  function gauge(k, o) {
    F[k] = function (back) {
      var off = null, zero = null, last = null, held = false;
      X.scr(k, back, P.plain(o.how, "ost-steps") + '<div class="ost-dial"><b id="ogN">0°</b><svg viewBox="-60 -60 120 120" aria-hidden="true"><circle r="54"/><line id="ogL" x1="-46" x2="46"/></svg></div><div id="ogA" aria-live="polite"></div>' + P.btn("ogon", STR.startS, { kind: "pri" }) + '<div class="ost-two" id="ogB" hidden>' + (o.zero === false ? "" : P.btn("ogz", STR.zero, { kind: "pri" })) + P.btn("ogh", STR.hold) + "</div>" + P.plain(o.notes) + P.links(o.links), o.refs || [], { leave: function () { if (off) off(); off = null; } });
      function n() { return last == null ? 0 : o.read(last, zero); }
      function show() { var v = n(), e = D.getElementById("ogN"); if (!e) { if (off) off(); return; } e.textContent = Math.round(Math.abs(v)) + "°"; D.getElementById("ogL").setAttribute("transform", "rotate(" + v + ")"); var a = o.verdict && o.verdict(Math.round(Math.abs(v))); D.getElementById("ogA").innerHTML = a ? P.answer(a) : ""; }
      A.ogon = function () { D.getElementById("ogB").hidden = false; I.root().querySelector("[data-act=ogon]").hidden = true; D.getElementById("ogA").innerHTML = ""; off = sense(function (g) { if (held) return; last = { x: g.x, y: g.y, z: g.z }; if (zero == null && o.zero !== false) zero = o.base(last); show(); }, function () { var a = D.getElementById("ogA"); D.getElementById("ogB").hidden = true; I.root().querySelector("[data-act=ogon]").hidden = false; if (a) a.innerHTML = '<div class="ost-warn" role="alert"><p>' + H("noS") + "</p></div>"; }); };
      A.ogz = function () { if (last) { zero = o.base(last); held = false; I.root().querySelector("[data-act=ogh]").textContent = S("hold"); I.haptic("light"); show(); } };
      A.ogh = function (b) { held = !held; b.textContent = S(held ? "go" : "hold"); I.haptic("light"); };
    };
  }
  gauge("gonio", { how: ["Hold the phone upright against the limb, screen facing you.", "Joint in its starting position: tap Set zero here.", "Move the joint. Keep the same edge on the same bone."], base: C.spin, read: function (g, z) { return z == null ? 0 : C.turn(C.spin(g), z); }, notes: ["Works for bending and straightening in an upright plane: knee, hip, elbow, shoulder.", "Not for turning movements with the patient lying flat.", "Within about 5° is the same as last time."], links: [["clinic", "rom", "Normal movement by age"]] });
  gauge("scoliometer", { zero: false, how: ["Patient bends forwards, arms hanging, knees straight.", "Lay the phone's long edge across the back at the highest hump. The spine sits under the middle, so do not press.", "Move it down the back and keep the largest reading."], read: function (g) { return C.edge(g); }, verdict: function (n) { return n >= 7 ? ["care", "7° or more: refer or X-ray", "Goes with a Cobb angle of about 20° in a child of normal weight."] : n >= 5 ? ["care", "5 to 6°", "X-ray if overweight, or check again in 6 months."] : null; }, refs: ["scolio", "scolio20"], notes: ["A phone case with a thick edge changes the reading.", "In a heavier child use 5° as the cut-off."], links: [["clinic", "scol", "What to do with the Cobb angle"], ["tool", "ruler", "Measure the Cobb angle"]] });
})(typeof window !== "undefined" ? window : this);
