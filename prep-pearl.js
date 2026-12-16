/* PrepNucleus Pearl cards: Marrow-style teaching layout (style inspiration only; original code and text).
 * A lesson qualifies automatically when any step carries a table, compare, flow or image/figure visual,
 * so bundled lessons convert with no content rewrite. Pearl ID: PN-xxxx, the first four Crockford
 * characters of the lesson's share ID (prep-ids.js: L-XXXX-XXXX-X from SHA-256("prepnucleus:l:"+key)),
 * so a Pearl ID always resolves to the same lesson as its L-ID. Without PREP_IDS, a deterministic
 * Crockford fallback from the lesson key keeps the ID stable offline.
 * Figure credit opens a licence sheet (credit text + link to Menu > Image credits, which lists
 * prep image-credits.json). Footer: Report / Share / Bookmark. Share reuses the PREP_IDS sheet
 * (data-act="id-share"); Bookmark and Report persist through the lesson store bridge in prep-lessons.js.
 * Browser (window.PREP_PEARL) and Node (module.exports). No dependencies. */
(function (root) {
  "use strict";
  var ALPHA = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32 (prep-ids.js)
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function hashStr(s) { var h = 5381; s = String(s); for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h; }
  /* PN-XXXX from the lesson share ID when known ("L-4FDN-0V2R-A" -> "PN-4FDN"); else stable fallback. */
  function pearlId(key, shareId) {
    var body = String(shareId || "").replace(/^L-/, "").replace(/-/g, "").toUpperCase();
    if (/^[0-9A-HJKMNP-TV-Z]{4,}$/.test(body)) return "PN-" + body.slice(0, 4);
    var h = hashStr("prepnucleus:l:" + String(key || "")), out = "";
    for (var i = 0; i < 4; i++) { out += ALPHA.charAt(h % 32); h = (h * 33 + 17) >>> 0; }
    return "PN-" + out;
  }
  function isPearl(lesson) {
    if (!lesson || !Array.isArray(lesson.steps)) return false;
    return lesson.steps.some(function (s) { var v = s && s.vis; return !!v && (v.kind === "table" || v.kind === "image" || v.kind === "flow" || v.kind === "compare" || v.kind === "figure"); });
  }
  function humanise(id) { return String(id || "").replace(/-/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  /* names (optional): { subject, section } as the taxonomy spells them ("Medical Oncology", "Head and neck, CNS, skin
     and sarcoma"). Owner 2026-11-19: the crumb read "Ss Medical Oncology · Son Neuro Onc Brain Mets Sega", ids turned
     into words. With names the crumb is subject · section (the title below already names the module). Without them
     (taxonomy not loaded) the subject id is humanised without its "ss-" branch prefix; a module id is shown only when
     it carries no subject-code prefix (an "son-..." id is a code, not a name). */
  function breadcrumb(lesson, shareId, names) {
    var subj, topic;
    if (names && names.subject) { subj = String(names.subject); topic = names.section ? String(names.section) : ""; }
    else {
      subj = humanise(String(lesson.subject || "").replace(/^ss-/, ""));
      var mid = String(lesson.module || ""), coded = /^ss-/.test(String(lesson.subject || "")) && /^[a-z]{2,4}-/.test(mid);
      topic = coded ? "" : humanise(mid || lesson.title || "");
    }
    // One code per lesson (owner 2026-11-14): with a lesson ID the reader shows that ID in the foot, so the crumb carries
    // no second number; the PN- Pearl ID appears only when there is no lesson ID.
    return "Pearl" + (shareId ? "" : " #" + pearlId(lesson.module, shareId)) + (subj ? " · " + subj : "") + (topic && topic !== subj ? " · " + topic : "");
  }
  function creditOf(vis) {
    if (!vis) return "StewardMD illustration";
    return vis.credit || vis.attribution || (vis.src && /pearl-/.test(vis.src) ? "StewardMD illustration" : "StewardMD illustration");
  }
  function attributionLink(vis) {
    if (!vis || vis.kind !== "image") return "";
    var label = creditOf(vis);
    // The app-wide line (smd-attrib.js, owner 2026-12-16); this module's own sheet stays as the fallback.
    if (root.SMD_ATTRIB) return root.SMD_ATTRIB.link({ cr: label, li: vis.licence || vis.license || "", u: vis.sourceUrl || "" });
    return '<button type="button" class="pn-pearl-credit" data-pearl-credit="' + esc(label) + '" data-pearl-src="' + esc(vis.src || "") + '" aria-haspopup="dialog" aria-label="Image attribution and licence">Image Attribution and License (i)</button>';
  }
  function sheetHtml(credit, src) {
    return '<div class="pn-pearl-sheet" role="dialog" aria-modal="true" aria-label="Image attribution and licence">' +
      '<div class="pn-pearl-sheet-c"><h3>Image Attribution and License</h3>' +
      '<p class="pn-pearl-cred">' + esc(credit) + "</p>" +
      (src ? '<p class="pn-pearl-src">' + esc(src) + "</p>" : "") +
      '<p class="pn-pearl-note">Full credits for openly licensed images are listed under Menu &gt; Image credits.</p>' +
      '<div class="pn-pearl-sheet-b"><button type="button" class="pn-btn" data-act="img-credits">All image credits</button>' +
      '<button type="button" class="pn-btn pri" data-pearl-close>Close</button></div></div></div>';
  }
  function headerHtml(lesson, shareId, names) {
    return '<header class="pn-pearl-head"><p class="pn-pearl-crumb">' + esc(breadcrumb(lesson, shareId, names)) + '</p><h2 class="pn-pearl-title">' + esc(lesson.title || "") + "</h2></header>";
  }
  function footerHtml(lesson, shareId, bookmarked) {
    var id = pearlId(lesson.module, shareId);
    var A = (typeof window !== "undefined" && window.PREP_ACTION) || (typeof globalThis !== "undefined" && globalThis.PREP_ACTION);
    if (A && A.actionRowHtml) return '<footer class="pn-pearl-foot">' + A.actionRowHtml({ pearl: true, shareId: shareId, bookmarked: bookmarked, meta: [{ label: "Pearl ID", value: id }] }) + "</footer>";
    return '<footer class="pn-pearl-foot"><div class="pn-act-row" role="group" aria-label="Item actions">' +
      '<button type="button" class="pn-act-btn" data-pearl-act="report">Report</button>' +
      (shareId ? '<button type="button" class="pn-act-btn" data-act="id-share" data-v="' + esc(shareId) + '">Share</button>' : '<button type="button" class="pn-act-btn" data-pearl-act="share">Share</button>') +
      '<button type="button" class="pn-act-btn" data-pearl-act="bookmark" aria-pressed="' + (bookmarked ? "true" : "false") + '">Bookmark</button></div>' +
      '<p class="pn-act-meta"><button type="button" class="pn-act-chip" data-pearl-copy="' + id + '" aria-label="Copy Pearl ID ' + id + '">Pearl ID ' + id + '</button></p></footer>';
  }
  function tableHtml(vis) {
    if (!vis || vis.kind !== "table") return "";
    var head = (vis.cols || []).map(function (c) { return "<th scope=\"col\">" + esc(c) + "</th>"; }).join("");
    var body = (vis.rows || []).map(function (r) { return "<tr>" + (r || []).map(function (c, i) { return i === 0 ? '<th scope="row">' + esc(c) + "</th>" : "<td>" + esc(c) + "</td>"; }).join("") + "</tr>"; }).join("");
    return '<div class="pn-pearl-tablewrap"><table class="pn-pearl-table"><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table></div>";
  }
  var lastTrigger = null;
  function openSheet(doc, credit, src) {
    lastTrigger = doc.activeElement || null;
    closeSheet(doc);
    var w = doc.createElement("div"); w.innerHTML = sheetHtml(credit, src);
    var el = w.firstChild; doc.body.appendChild(el);
    el.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;
      var f = el.querySelectorAll("button, a[href]"), list = [];
      for (var i = 0; i < f.length; i++) if (!f[i].disabled) list.push(f[i]);
      if (!list.length) return;
      var first = list[0], last = list[list.length - 1];
      if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    var c = el.querySelector("[data-pearl-close]"); if (c && c.focus) c.focus();
    return el;
  }
  function closeSheet(doc) { var old = doc.querySelector(".pn-pearl-sheet"); if (old && old.parentNode) old.parentNode.removeChild(old); if (lastTrigger && lastTrigger.focus) { try { lastTrigger.focus(); } catch (e) {} } lastTrigger = null; }
  function bind(doc) {
    doc.addEventListener("click", function (e) {
      var t = e.target;
      var c = t.closest && t.closest("[data-pearl-copy]");
      if (c && !c.hasAttribute("data-copy-id")) { var txt = c.getAttribute("data-pearl-copy"); if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { try { window.SMD_HAPTICS && SMD_HAPTICS.success(); } catch (e0) {} }, function () {}); var old = c.textContent; c.textContent = "Copied"; setTimeout(function () { c.textContent = old; }, 1200); return; }
      if (c) return; /* data-copy-id chips are handled by prep-action-row (single Copied status) */
      var cl = t.closest && t.closest("[data-pearl-close]");
      if (cl) { closeSheet(doc); return; }
      var cr = t.closest && t.closest("[data-pearl-credit]");
      if (cr) { openSheet(doc, cr.getAttribute("data-pearl-credit"), cr.getAttribute("data-pearl-src")); doc.dispatchEvent(new CustomEvent("pn-pearl-credit", { detail: { credit: cr.getAttribute("data-pearl-credit") } })); return; }
      var b = t.closest && t.closest("[data-pearl-act]");
      if (b) { var a = b.getAttribute("data-pearl-act"); if (a === "bookmark") b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") === "true" ? "false" : "true"); doc.dispatchEvent(new CustomEvent("pn-pearl", { detail: { action: a } })); }
    });
    doc.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(doc); });
  }
  if (typeof document !== "undefined") bind(document);
  var api = { pearlId: pearlId, isPearl: isPearl, breadcrumb: breadcrumb, creditOf: creditOf, attributionLink: attributionLink, sheetHtml: sheetHtml, openSheet: openSheet, closeSheet: closeSheet, headerHtml: headerHtml, footerHtml: footerHtml, tableHtml: tableHtml, humanise: humanise };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PREP_PEARL = api;
})(typeof window !== "undefined" ? window : globalThis);
