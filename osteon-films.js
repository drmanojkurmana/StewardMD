/* Ostéon film trainer: name the X-ray, through the engine's spaced repetition (host.registerClinic). ES5. Data:
   osteon/films/cases.json. The films are drawn from the app's 3D skeleton; no patient's X-ray is used. */
(function (G) {
  "use strict";
  var host = G.OSTEON, P = host && host._p, C = G.SPECIALTY_CORE;
  if (!P || !host.registerClinic) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, esc = I.esc, T = P.T;
  P.STR.f_next = T("Next film", "अगली फ़िल्म"); P.STR.f_ok = T("Right", "सही"); P.STR.f_no = T("Not quite", "बिल्कुल सही नहीं"); P.STR.f_ask = T("What do you see?", "क्या दिख रहा है?"); P.STR.f_card = T("Open the card", "कार्ड खोलें"); P.STR.f_drawn = T("Drawn from a 3D skeleton, not a patient.", "3D कंकाल से बनाया गया, किसी मरीज़ का नहीं।");
  host.registerClinic({ id: "films", icon: "xray", title: T("Name the X-ray", "एक्स-रे पहचानें"), sub: T("Look, name it, then see what matters", "देखें, नाम बताएँ, फिर ज़रूरी बात जानें"), deck: "films/cases.json",
    items: function (d) { return d.items.filter(function (x) { return I.level() === "resident" || x.level === "mbbs"; }).map(function (x) { return { id: x.id, a: x.a, c: x }; }); },
    render: function (h, item, done) {
      var c = item.c, picked = null, names = st.decks.films.names;
      (function draw(f) {
        st.view = "clinic"; st.again = draw;
        I.paint(I.top(I.raw("back"), esc(P.s("f_ask")), "", I.langBtn()) + '<div class="sp-scroll sp-pad"><div class="sp-col ost"><p class="ost-lede">' + esc(I.t(c.say)) + '</p><figure class="ost-film"><img src="' + esc(I.imgUrl("films/" + c.film + ".webp")) + '" alt="' + (picked == null ? "X-ray to name" : esc(names[c.a])) + '"><figcaption>' + P.h("f_drawn") + '</figcaption></figure><div class="ost-five">' + c.o.map(function (k) {
          var cls = picked == null ? "" : k === c.a ? " ok" : k === picked ? " no" : ""; return '<button type="button" class="ost-opt' + cls + '" data-act="fans" data-v="' + k + '"' + (picked != null ? ' aria-disabled="true"' : "") + "><b>" + P.en(names[k]) + "</b></button>"; }).join("") + "</div>" +
          (picked != null ? '<div class="ost-ans is-' + (picked === c.a ? "ok" : "care") + '" role="status"><b>' + P.h(picked === c.a ? "f_ok" : "f_no") + "</b><p>" + esc(I.t(c.why)) + "</p></div>" + P.btn("fnext", P.STR.f_next, { kind: "pri" }) : "") + "</div></div>", typeof f === "string" ? f : null);
        A.fans = function (b) { if (picked != null) return; picked = b.getAttribute("data-v"); var ok = picked === c.a; try { C.record(st.store, I.today(), "films." + I.level(), item.id, c.a, picked); } catch (e) {} I.save(); I.haptic(ok ? "success" : "warning"); draw("[data-act=fnext]"); };
        A.fnext = function () { done(); };
      })();
    } });
})(typeof window !== "undefined" ? window : this);
