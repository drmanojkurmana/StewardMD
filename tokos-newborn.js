/* tokos-newborn.js: a row in Tokós Calculators that opens the newborn heart rate counter (accessory-shell.js, tool "nhr"). */
(function (G) {
  "use strict";
  var h = G.TOKOS, A = G.SMD_ACC; if (!h || !h._tools || !A || !A.flag("smd_watch_shift")) return;
  h._tools.push({ id: "nhr", title: { en: "Newborn heart rate", hi: "नवजात की हृदय गति" }, sub: { en: "Tap along to the stethoscope", hi: "स्टेथोस्कोप के साथ टैप करें" }, icon: "calc", src: "AHA and AAP 2025", open: function () { A.open("nhr"); } });
})(window);
