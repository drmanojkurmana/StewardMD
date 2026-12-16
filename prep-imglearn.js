/* PrepNucleus image learning sections: the ECG atlas (KardiqX), the Eye atlas and the PSM chart atlas. window.PREP_IMGLEARN. ES5.
   Each card is { image, finding, diagnosis, one reasoning line }. Sections read the shared content
   modules at runtime (SMD_KARDIOX_CONTENT for ECGs): the same ECGs as KardiqX Learn, no copies.
   Mirrors prep-lessons.js: subjectButton(box, sid, topics, host), act(a, el, host). */
(function (G) {
  "use strict";
  /* Credits sit behind one small "Image attribution and license" line (smd-attrib.js, owner 2026-12-16). */
  function attribLine(info) { return G.SMD_ATTRIB ? G.SMD_ATTRIB.link(info) : ""; }


  /* ================= pure ================= */
  // The KardiqX Learn-ECG entries, live (kardiox-content.js is loaded by the app shell).
  function ecgEntries(C) {
    C = C || (G && G.SMD_KARDIOX_CONTENT);
    return (C && C.ecgs) || [];
  }
  // Unique categories with counts, in first-seen order.
  function ecgCats(list) {
    var out = [], at = {};
    (list || []).forEach(function (e) {
      var c = e.category || "Other";
      if (at[c] == null) { at[c] = out.length; out.push({ name: c, n: 0 }); }
      out[at[c]].n++;
    });
    return out;
  }
  // One learn card from an ECG entry: image, finding tags, diagnosis, one reasoning line.
  function ecgCard(e) {
    e = e || {};
    var tags = (e.ecgFindingTags || []).slice(0, 4).join(" · ");
    var reason = e.pearl || ((e.diagnosticCriteria || [])[0] || "");
    return { id: e.id || "", img: e.ecgImage || "", title: e.title || "", cat: e.category || "",
      finding: tags, dx: e.title || "", reason: reason, measurements: e.measurements || "" };
  }
  var PURE = { ecgEntries: ecgEntries, ecgCats: ecgCats, ecgCard: ecgCard };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) { module.exports = PURE; return; }

  /* ================= browser ================= */
  var S = null;   // { kind: "ecg"|"eye"|"psm", sid, cat }
  var EYE = null;   // the eye atlas manifest (/prep/imglearn/eye.json), once loaded
  var PSM = null;   // the PSM chart atlas manifest (/prep/imglearn/psm.json), once loaded
  function kxOn() { try { return !!(G.KARDIOX && G.KARDIOX.learnOn && G.KARDIOX.learnOn()); } catch (e) { return false; } }
  function ophOn() { try { return !!(G.OPHTHALMOS && G.OPHTHALMOS.open); } catch (e) { return false; } }

  // Subject screen: an atlas button in the actions block (under Practise) for ss-cardiology (ECG),
  // ophthalmology (Eye) and community-medicine (Charts).
  var IMGLIB_SYS = { ophthalmology: "eye", "ss-cardiology": "cardiology", "community-medicine": "community-medicine" };
  function subjectButton(box, sid, topics, host) {
    if (!box) return;
    /* Image Library (SMD_IMGLIB): one shared bank next to the atlases, on every subject screen. */
    try {
      if (G.SMD_IMGLIB && G.SMD_IMGLIB.enabled() && !box.querySelector('[data-act="il-imglib"]')) {
        atlasBtn(box, sid, "il-imglib", "Image Library", "Every image in the app");
      }
    } catch (e) {}
    if (sid === "ss-cardiology") {
      var n = ecgEntries().length;
      if (!n) return;
      if (box.querySelector('[data-act="il-ecg"]')) { box.hidden = false; return; }
      atlasBtn(box, sid, "il-ecg", "ECG atlas", n + " tracings");
    } else if (sid === "ophthalmology") {
      if (box.querySelector('[data-act="il-eye"]')) { box.hidden = false; return; }
      eyeManifest(host, function (m) {
        if (!m || !m.items || !m.items.length || !box.isConnected) return;
        if (box.querySelector('[data-act="il-eye"]')) { box.hidden = false; return; }
        atlasBtn(box, sid, "il-eye", "Eye atlas", m.items.length + " images");
      });
    } else if (sid === "community-medicine") {
      if (box.querySelector('[data-act="il-psm"]')) { box.hidden = false; return; }
      psmManifest(host, function (m) {
        if (!m || !m.items || !m.items.length || !box.isConnected) return;
        if (box.querySelector('[data-act="il-psm"]')) { box.hidden = false; return; }
        atlasBtn(box, sid, "il-psm", "Chart atlas", m.items.length + " charts");
      });
    }
  }
  function atlasBtn(box, sid, act, t, n) {
    var b = G.document.createElement("button");
    b.type = "button"; b.__pnKeep = 1; b.className = "pn-btn pn-sublearn"; b.setAttribute("data-act", act); b.setAttribute("data-s", sid);
    b.innerHTML = '<span class="pn-sl-t">' + t + '</span><span class="pn-sl-n">' + n + "</span>";
    var last = box.querySelector(".su-lastb");
    box.insertBefore(b, last || null);
    box.hidden = false;
  }

  function cardHtml(c, esc) {
    var kx = kxOn() ? '<button type="button" class="pn-btn" data-act="il-kx" data-id="' + esc(c.id) + '">Open in KardiqX</button>' : "";
    return '<article class="pn-il-card"><figure class="pn-il-fig"><img src="' + esc(c.img) + '" alt="ECG: ' + esc(c.title) + '" loading="lazy" decoding="async">' +
      '<figcaption class="pn-mut"><small>Teaching illustration (KardiqX)</small></figcaption></figure>' +
      '<div class="pn-il-body"><h3>' + esc(c.title) + '</h3>' +
      (c.finding ? '<p class="pn-il-find">' + esc(c.finding) + '</p>' : "") +
      (c.reason ? '<p class="pn-il-why">' + esc(c.reason) + '</p>' : "") + kx + "</div></article>";
  }

  function redrawAtlasSlot(host, kind, cat) {
    if (!(host && host.redrawFigsOn && host.redrawFigsOn())) return "";
    return '<div class="pn-il-redraw" data-rf-atlas="' + host.esc(kind) + '" data-rf-cat="' + host.esc(cat || "") + '"></div>';
  }
  function wireAtlasRedraw(host) {
    if (!(host && host.redrawFigsOn && host.redrawFigsOn() && host.loadRedrawLinks && host.redrawFigsHtml)) return;
    var rt = host.root && host.root();
    var slot = rt && rt.querySelector(".pn-il-redraw[data-rf-atlas]");
    if (!slot) return;
    var kind = slot.getAttribute("data-rf-atlas") || "", cat = slot.getAttribute("data-rf-cat") || "";
    host.loadRedrawLinks().then(function (d) {
      if (!slot.isConnected || !d || !d.atlases || !d.figures) return;
      var ids = (cat && d.atlases[kind + ":" + cat]) || d.atlases[kind];
      if (!ids || !ids.length) return;
      var figs = ids.map(function (fid) { return d.figures[fid]; }).filter(Boolean).slice(0, 6);
      if (!figs.length) return;
      slot.innerHTML = '<h2 class="pn-sec">Redrawn reference figures</h2>' + host.redrawFigsHtml(figs, "il-rzoom", "pn-il-rcard");
      if (host.wireRedrawImgs) host.wireRedrawImgs(slot);
    });
  }

  function draw(host) {
    var esc = host.esc, list = ecgEntries(), cats = ecgCats(list);
    var cards = list.filter(function (e) { return !S.cat || e.category === S.cat; }).map(ecgCard);
    host.paint(host.bar("ECG atlas", "ss-cardiology" === S.sid ? "Cardiology" : "", "back") + '<div class="pn-body pn-il">' +
      '<p class="pn-mut pn-small">The same ' + list.length + ' teaching tracings as KardiqX Learn. Drawn illustrations, not patient recordings.</p>' +
      '<div class="pn-il-cats" role="group" aria-label="Filter by category">' +
      '<button type="button" class="pn-chip' + (!S.cat ? " on" : "") + '" data-act="il-cat" data-v="">All</button>' +
      cats.map(function (c) { return '<button type="button" class="pn-chip' + (S.cat === c.name ? " on" : "") + '" data-act="il-cat" data-v="' + esc(c.name) + '">' + esc(c.name) + " (" + c.n + ")</button>"; }).join("") + "</div>" +
      '<div class="pn-il-grid">' + cards.map(function (c) { return cardHtml(c, esc); }).join("") + "</div>" +
      redrawAtlasSlot(host, "ecg", S.cat) +
      '<button type="button" class="pn-btn pri" data-act="module" data-s="ss-cardiology" data-m="sca-ecg">Practise ECG questions</button></div>');
    wireAtlasRedraw(host);
  }

  function openAtlas(sid, host, cat) {
    S = { kind: "ecg", sid: sid, cat: cat || "" };
    host.push(function () { draw(host); });
  }

  /* ---------- eye atlas (Ophthalmos decks, curated in /prep/imglearn/eye.json) ---------- */
  function eyeManifest(host, cb) {
    if (EYE) return cb(EYE);
    host.getJSON("prep/imglearn/eye.json").then(function (m) { EYE = m; cb(m); }, function () { cb(null); });
  }
  function eyeImg(host, f) {
    var u = (host.bankApi || "/api/prep/bank/") + "img/maikimg/" + f;
    return u.charAt(0) === "/" && G.SMD_API_BASE ? G.SMD_API_BASE + u : u;
  }
  function eyeCats(items) {
    var out = [], at = {};
    (items || []).forEach(function (c) {
      var k = c.deck || "Other";
      if (at[k] == null) { at[k] = out.length; out.push({ name: k, n: 0 }); }
      out[at[k]].n++;
    });
    return out;
  }
  function eyeCard(c, i, esc, host) {
    var cred = (c.credit || "") + (c.licence ? " · " + c.licence : "");
    return '<article class="pn-il-card"><figure class="pn-il-fig"><img src="' + esc(eyeImg(host, c.img)) + '" alt="' + esc(c.dx || "Eye image") + '" loading="lazy" decoding="async">' +
      '<figcaption class="pn-mut"><small>' + esc(c.modality || "") + "</small></figcaption></figure>" +
      '<div class="pn-il-body"><h3>' + esc(c.dx || "") + "</h3>" +
      (c.finding ? '<p class="pn-il-find">' + esc(c.finding) + "</p>" : "") +
      (c.reason ? '<p class="pn-il-why">' + esc(c.reason) + "</p>" : "") +
      (cred ? attribLine({ cr: c.credit, li: c.licence, u: c.sourceUrl || "" }) : "") + "</div></article>";
  }
  function drawEye(host) {
    var esc = host.esc;
    eyeManifest(host, function (m) {
      var items = (m && m.items) || [];
      var cats = eyeCats(items);
      var cards = items.filter(function (c) { return !S.cat || c.deck === S.cat; });
      host.paint(host.bar("Eye atlas", "Ophthalmology", "back") + '<div class="pn-body pn-il">' +
        '<p class="pn-mut pn-small">Real clinical images from open datasets (OCT, fundus, disc, slit lamp, ultrasound), the same ground truth as the Ophthalmós clinics. ' +
        (ophOn() ? '<button type="button" class="pn-chip" data-act="il-oph">Open in Ophthalmós</button>' : "") + "</p>" +
        '<div class="pn-il-cats" role="group" aria-label="Filter by modality">' +
        '<button type="button" class="pn-chip' + (!S.cat ? " on" : "") + '" data-act="il-ecat" data-v="">All</button>' +
        cats.map(function (c) { return '<button type="button" class="pn-chip' + (S.cat === c.name ? " on" : "") + '" data-act="il-ecat" data-v="' + esc(c.name) + '">' + esc(c.name) + " (" + c.n + ")</button>"; }).join("") + "</div>" +
        '<div class="pn-il-grid">' + cards.map(function (c) { return eyeCard(c, items.indexOf(c), esc, host); }).join("") + "</div>" +
        redrawAtlasSlot(host, "eye", S.cat) +
        '<button type="button" class="pn-btn pri" data-act="module" data-s="ophthalmology" data-m="oph-retinal-vascular">Practise image questions</button></div>');
      wireAtlasRedraw(host);
    });
  }
  function openEye(sid, host, cat) {
    S = { kind: "eye", sid: sid, cat: cat || "" };
    host.push(function () { drawEye(host); });
  }

  /* ---------- PSM chart atlas (our own drawings, curated in /prep/imglearn/psm.json) ---------- */
  function psmManifest(host, cb) {
    if (PSM) return cb(PSM);
    host.getJSON("prep/imglearn/psm.json").then(function (m) { PSM = m; cb(m); }, function () { cb(null); });
  }
  function drawPsm(host) {
    var esc = host.esc;
    psmManifest(host, function (m) {
      var items = (m && m.items) || [];
      var cats = eyeCats(items);
      var cards = items.filter(function (c) { return !S.cat || c.deck === S.cat; });
      host.paint(host.bar("Chart atlas", "Community Medicine", "back") + '<div class="pn-body pn-il">' +
        '<p class="pn-mut pn-small">Our own teaching drawings (epidemic curves, distributions, plots, programme charts). Every number on the cards matches the chart.</p>' +
        '<div class="pn-il-cats" role="group" aria-label="Filter by topic">' +
        '<button type="button" class="pn-chip' + (!S.cat ? " on" : "") + '" data-act="il-pcat" data-v="">All</button>' +
        cats.map(function (c) { return '<button type="button" class="pn-chip' + (S.cat === c.name ? " on" : "") + '" data-act="il-pcat" data-v="' + esc(c.name) + '">' + esc(c.name) + " (" + c.n + ")</button>"; }).join("") + "</div>" +
        '<div class="pn-il-grid">' + cards.map(function (c) { return eyeCard(c, items.indexOf(c), esc, host); }).join("") + "</div>" +
        redrawAtlasSlot(host, "psm", S.cat) +
        '<button type="button" class="pn-btn pri" data-act="module" data-s="community-medicine" data-m="cm-screening">Practise image questions</button></div>');
      wireAtlasRedraw(host);
    });
  }
  function openPsm(sid, host, cat) {
    S = { kind: "psm", sid: sid, cat: cat || "" };
    host.push(function () { drawPsm(host); });
  }

  function act(a, el, host) {
    if (a === "il-rzoom") {
      if (host && host.openRedrawZoom) host.openRedrawZoom(el);
      return true;
    }
    if (a === "il-imglib") {
      try { if (G.SMD_IMGLIB) G.SMD_IMGLIB.open({ system: IMGLIB_SYS[el.getAttribute("data-s") || ""] || "" }); } catch (e) {}
      return true;
    }
    if (a === "il-ecg") { openAtlas(el.getAttribute("data-s") || "ss-cardiology", host, ""); return true; }
    if (a === "il-cat") { if (S) { S.cat = el.getAttribute("data-v") || ""; draw(host); } return true; }
    if (a === "il-kx") {
      var id = el.getAttribute("data-id") || "";
      try { if (G.PREP && G.PREP.close) G.PREP.close(); } catch (e) {}
      try { if (G.KARDIOX && G.KARDIOX.openLearn) G.KARDIOX.openLearn(id); } catch (e) {}
      return true;
    }
    if (a === "il-eye") { openEye(el.getAttribute("data-s") || "ophthalmology", host, ""); return true; }
    if (a === "il-ecat") { if (S) { S.cat = el.getAttribute("data-v") || ""; drawEye(host); } return true; }
    if (a === "il-oph") {
      try { if (G.PREP && G.PREP.close) G.PREP.close(); } catch (e) {}
      try { if (G.OPHTHALMOS && G.OPHTHALMOS.open) G.OPHTHALMOS.open(); } catch (e) {}
      return true;
    }
    if (a === "il-psm") { openPsm(el.getAttribute("data-s") || "community-medicine", host, ""); return true; }
    if (a === "il-pcat") { if (S) { S.cat = el.getAttribute("data-v") || ""; drawPsm(host); } return true; }
    if (a === "il-credit") {
      var man = (S && S.kind === "psm") ? PSM : EYE;
      var m = man && man.items, c = m && m[+el.getAttribute("data-i")];
      if (c && host.openCreditSheet) host.openCreditSheet({ title: c.dx, credit: c.credit, licence: c.licence, licenceUrl: c.licenceUrl, sourceUrl: c.sourceUrl });
      return true;
    }
  }

  G.PREP_IMGLEARN = { subjectButton: subjectButton, act: act, _pure: PURE };
})(typeof window !== "undefined" ? window : this);
