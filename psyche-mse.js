/* Psychē mental state trainer: short patient quotes and scenes, one question each, through the engine's spaced repetition
   (host.registerClinic). ES5. Data: psyche/mse/cases.json. All patients are invented. */
(function (G) {
  "use strict";
  var host = G.PSYCHE, P = host && host._p, C = G.SPECIALTY_CORE;
  if (!P || !host.registerClinic) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, esc = I.esc, ico = I.ico, T = P.T;
  P.STR.m_next = T("Next patient", "अगला मरीज़"); P.STR.m_ok = T("Right", "सही"); P.STR.m_no = T("Not quite", "बिल्कुल सही नहीं"); P.STR.m_ask = T("Which sign is this?", "यह कौन सा संकेत है?");
  host.registerClinic({ id: "mse", icon: "psych", title: T("Mental state trainer", "मानसिक स्थिति अभ्यास"), sub: T("Hear a patient, name the sign", "मरीज़ को सुनें, संकेत पहचानें"), deck: "mse/cases.json",
    items: function (d) { return d.items.filter(function (x) { return I.level() === "resident" || x.level === "mbbs"; }).map(function (x) { return { id: x.id, a: x.a, c: x }; }); },
    render: function (h, item, done) {
      var c = item.c, picked = null, names = st.decks.mse.signs;
      (function draw(f) {
        st.view = "clinic"; st.again = draw;
        I.paint(I.top(I.raw("back"), esc(P.s("m_ask")), "", I.langBtn()) + '<div class="sp-scroll sp-pad"><div class="sp-col psy"><blockquote class="psy-quote">' + esc(I.t(c.say)) + "</blockquote>" + (c.see ? '<p class="psy-say">' + esc(I.t(c.see)) + "</p>" : "") + '<div class="psy-five">' + c.o.map(function (k) {
          var cls = picked == null ? "" : k === c.a ? " ok" : k === picked ? " no" : ""; return '<button type="button" class="psy-opt' + cls + '" data-act="mans" data-v="' + k + '"' + (picked != null ? ' aria-disabled="true"' : "") + "><b>" + esc(I.t(names[k].t)) + "</b>" + (picked != null ? "<span>" + esc(I.t(names[k].d)) + "</span>" : "") + "</button>"; }).join("") + "</div>" +
          (picked != null ? '<div class="psy-ans is-' + (picked === c.a ? "ok" : "care") + '" role="status"><b>' + P.h(picked === c.a ? "m_ok" : "m_no") + "</b><p>" + esc(I.t(c.why)) + "</p></div>" + P.btn("mnext", P.STR.m_next, { kind: "pri" }) : "") + "</div></div>", typeof f === "string" ? f : null);
        A.mans = function (b) { if (picked != null) return; picked = b.getAttribute("data-v"); var ok = picked === c.a; try { C.record(st.store, I.today(), "mse." + I.level(), item.id, c.a, picked); } catch (e) {} I.save(); I.haptic(ok ? "success" : "warning"); draw("[data-act=mnext]"); };
        A.mnext = function () { done(); };
      })();
    } });
})(typeof window !== "undefined" ? window : this);
