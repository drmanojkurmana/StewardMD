/* lesson-find.js: a search field over the long lesson lists. ES5.
 * The Learn page of each specialty module lists every lesson in folded units (Tokós 238, Ophthalmós 107), with no way to find
 * one but opening unit after unit (owner 2027-01-02: "long lists with no search"). This adds one field above the list and hides
 * what does not match; clearing it puts every unit back as it was. Works on the page as drawn, so the modules stay untouched
 * (Ophthalmós is synced byte for byte). Off switch: localStorage smd_lesson_find = "0". */
(function (G) {
  "use strict";
  var ROOTS = ["smdOphthalmos", "smdTokos", "smdNarke", "smdNeuron", "smdOtos", "smdPsyche", "smdOsteon"], MIN = 30;
  function norm(t) { t = String(t || "").toLowerCase(); try { t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {} return t.replace(/\s+/g, " ").trim(); }
  // Every word typed must be somewhere in the lesson's title or its unit's title.
  function hit(q, title, unit) { var t = norm(title) + " " + norm(unit); return norm(q).split(" ").every(function (w) { return !w || t.indexOf(w) >= 0; }); }
  var API = { hit: hit, ROOTS: ROOTS, MIN: MIN };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  var D = G.document; if (!D || !G.MutationObserver) return;
  try { if (G.localStorage.getItem("smd_lesson_find") === "0") return; } catch (e) {}
  function each(l, f) { Array.prototype.forEach.call(l, f); }
  function txt(el) { return el ? el.textContent : ""; }

  function filter(home, q) {
    var units = home.querySelectorAll(".ln-unit"), n = 0, on = !!norm(q);
    home.setAttribute("data-finding", on ? "1" : "");
    each(units, function (u) {
      if (on && !u.hasAttribute("data-was")) u.setAttribute("data-was", u.open ? "1" : "0");
      var name = txt(u.querySelector("h3")), k = 0;
      each(u.querySelectorAll(".ln-lessons > li"), function (li) { var ok = !on || hit(q, txt(li.querySelector("b")), name); li.hidden = !ok; if (ok) k++; });
      u.hidden = on && !k; n += k;
      if (on) u.open = k > 0;
      else if (u.hasAttribute("data-was")) { var w = u.getAttribute("data-was") === "1"; u.removeAttribute("data-was"); if (u.open !== w) { u.setAttribute("data-quiet", ""); u.open = w; G.setTimeout(function () { u.removeAttribute("data-quiet"); }, 120); } }
    });
    // A level's heading goes with its last unit.
    each(units, function (u) { var p = u.previousElementSibling; if (!p || !/^H2$/.test(p.tagName)) return; var any = false; for (var x = u; x && x.classList.contains("ln-unit"); x = x.nextElementSibling) if (!x.hidden) any = true; p.hidden = !any; });
    var m = home.querySelector(".ln-find-n"), hi = home.__hi;
    if (m) m.textContent = !on ? "" : n ? n + (hi ? " lessons" : n === 1 ? " lesson" : " lessons") : hi ? "इस नाम का कोई lesson नहीं" : "No lesson has that in its name";
  }
  function add(root) {
    var home = root.querySelector(".ln-home"); if (!home || home.querySelector(".ln-find")) return;
    var first = home.querySelector(".ln-unit"); if (!first || home.querySelectorAll(".ln-lessons > li").length < MIN) return;
    var at = first; while (at.previousElementSibling && /^H2$/.test(at.previousElementSibling.tagName)) at = at.previousElementSibling;
    var hi = (root.getAttribute("lang") || home.getAttribute("lang") || "") === "hi", box = D.createElement("div"); home.__hi = hi;
    box.className = "ln-find";
    box.innerHTML = '<input type="search" class="ln-find-in" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><p class="ln-find-n" role="status" aria-live="polite"></p>';
    var i = box.firstChild, label = hi ? "Lesson खोजें" : "Find a lesson"; i.placeholder = label; i.setAttribute("aria-label", label);
    i.addEventListener("input", function () { filter(home, i.value); });
    at.parentNode.insertBefore(box, at);
    // The modules remember which units are open; what a search opens is not the learner's choice.
    home.addEventListener("toggle", function (e) { if (home.getAttribute("data-finding") === "1" || e.target.hasAttribute("data-quiet")) e.stopPropagation(); }, true);
  }
  var t = 0, seen = [];
  function soon() { if (!t) t = G.setTimeout(function () { t = 0; ROOTS.forEach(function (id) { var r = D.getElementById(id); if (!r) return; if (seen.indexOf(r) < 0) { seen.push(r); ob.observe(r, { childList: true, subtree: true }); } add(r); }); }, 90); }
  var ob = new G.MutationObserver(soon);
  function start() {
    var s = D.createElement("style");
    s.textContent = ".ln-find{margin:22px 0 4px}.ln-find-in{width:100%;max-width:560px;box-sizing:border-box;min-height:48px;padding:0 16px;border-radius:12px;border:1px solid var(--sp-s3,var(--op-s2,rgba(120,130,140,.35)));background:var(--sp-card,var(--op-s1,transparent));color:var(--sp-text,var(--op-text,inherit));font-family:inherit;font-weight:400;font-size:16px;line-height:1.4;font-family:inherit;-webkit-appearance:none;appearance:none}" +
      ".ln-find-in::placeholder{color:var(--sp-mut,var(--op-mut,#6b7780));opacity:1}.ln-find-in:focus-visible{outline:2px solid currentColor;outline-offset:2px}.ln-find-n{margin:8px 2px 0;font-size:13px;line-height:1.4;color:var(--sp-mut,var(--op-mut,#6b7780))}.ln-find-n:empty{display:none}" +
      ".ln-home .ln-unit[hidden],.ln-home .ln-lessons>li[hidden],.ln-home h2[hidden]{display:none}";
    D.head.appendChild(s); ob.observe(D.body, { childList: true }); soon();
  }
  if (D.readyState === "complete") start(); else G.addEventListener("load", start);
})(typeof window !== "undefined" ? window : this);
