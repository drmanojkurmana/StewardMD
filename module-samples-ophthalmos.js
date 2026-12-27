/* Module sample for Ophthalmos (module-samples.js, flag smd_module_samples).
 *
 * Why a separate file: the Ophthalmos files are byte-identical copies of the module repo
 * (test/ophthalmos-sync.json), so the gate is applied from outside instead of editing them. It wraps the module's own
 * public pieces at load: OPHTHALMOS_DATA.levelDeck / caseLocked, and the lesson and question-bank actions.
 * Everything checks SMD_MODULE_SAMPLES.active() on every call, so flag off or a paid plan runs the module's own code.
 * Loaded last in the Ophthalmos lazy block in index.html. ES5.
 */
(function (G) {
  "use strict";
  var S = G.SMD_MODULE_SAMPLES, O = G.OPHTHALMOS, D = G.OPHTHALMOS_DATA;
  if (!S || !O || !O._internal || !D || O._sampled) return;
  O._sampled = true;
  var A = O._internal.ACTIONS;

  // Clinics and the case conference: the first few cases of each deck.
  var levelDeck = D.levelDeck, caseLocked = D.caseLocked;
  D.levelDeck = function (track, deck, level) {
    var r = levelDeck(track, deck, level);
    return S.active() ? { id: r.id, items: r.items.slice(0, S.LIMITS.cases) } : r;
  };
  D.caseLocked = function (cfg, index, pro) { return caseLocked(cfg, index, pro) || (S.active() && index >= S.LIMITS.cases); };

  // Learn: only the first unit. A lesson that is in no unit counts as locked.
  function unitIndex(id) {
    var ix = O._learn && O._learn._w && O._learn._w.ix, u = (ix && ix.units) || [];
    for (var i = 0; i < u.length; i++) if (u[i].lessons.indexOf(id) >= 0) return i;
    return -1;
  }
  function lessonLocked(id) { var i = unitIndex(id); return S.active() && (i < 0 || S.unitLocked(i)); }
  if (A.lesson) {
    var lesson = A.lesson;
    A.lesson = function (b) {
      var id = b.getAttribute("data-l") || b.getAttribute("data-k");
      if (lessonLocked(id)) return S.deny("ophthalmos");
      return lesson(b);
    };
  }

  // Question bank and timed exam: the free account keeps the clinics and the first cases, not the bank.
  ["mcqstart", "mcqtopic", "mcqone", "mcqflagged"].forEach(function (k) {
    var fn = A[k];
    if (!fn) return;
    A[k] = function (b) { if (S.active()) return S.deny("ophthalmos"); return fn(b); };
  });

  // Locks stay visible: a Pro chip on every locked unit and lesson row of the Learn tab, added after each paint.
  function chip() {
    var e = G.document.createElement("span");
    e.className = "oph-pro";
    e.innerHTML = (G.ICONS && G.ICONS.get && (!G.ICONS.has || G.ICONS.has("lock")) ? G.ICONS.get("lock") : "") + "Pro";
    e.setAttribute("data-sample-lock", "1");
    return e;
  }
  function mark(root) {
    if (!S.active()) return;
    var units = root.querySelectorAll(".ln-unit"), i, j, rows, small, id;
    for (i = 0; i < units.length; i++) {
      rows = units[i].querySelectorAll(".ln-row[data-l]");
      for (j = 0; j < rows.length; j++) {
        id = rows[j].getAttribute("data-l");
        small = rows[j].querySelector(".oph-small");
        if (small && !small.querySelector("[data-sample-lock]") && lessonLocked(id)) { small.appendChild(G.document.createTextNode(" ")); small.appendChild(chip()); }
      }
      small = units[i].querySelector(".ln-unit-sum .oph-small");
      if (small && !small.querySelector("[data-sample-lock]") && rows.length && lessonLocked(rows[0].getAttribute("data-l"))) { small.appendChild(G.document.createTextNode(" ")); small.appendChild(chip()); }
    }
  }
  if (G.MutationObserver && G.document) {
    var busy = false;
    new G.MutationObserver(function () {
      if (busy || !S.active()) return;
      var root = G.document.getElementById("smdOphthalmos");
      if (!root) return;
      busy = true;
      try { mark(root); } catch (e) {}
      busy = false;
    }).observe(G.document.body, { childList: true, subtree: true });
  }
})(typeof window !== "undefined" ? window : globalThis);
