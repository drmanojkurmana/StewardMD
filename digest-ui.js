/* digest-ui.js — Settings controls and Today Digest sheet for smd_digest.
 *
 * Flag: smd_digest (digest-flags.js, default OFF). When the flag is off, this module is
 * a complete no-op: settingsHTML() returns "", wireSettings() does nothing, and openSheet()
 * refuses quietly.
 *
 * Privacy invariant: renders counts, module names, and a static general pearl only.
 * Never renders patient names, MRNs, bed numbers, or diagnoses.
 * No em-dash or en-dash in any UI text. No emoji icons. ES5 IIFE.
 */
(function (G) {
  "use strict";

  var SECTION_META = [
    { key: "icu", title: "ICU", sub: "Open patients and pending tasks", route: "icu" },
    { key: "followcare", title: "FollowCare", sub: "Red-flag replies awaiting review", route: "followcare" },
    { key: "prep", title: "PrepNucleus", sub: "Cards due today and daily pearl", route: "prep" },
    { key: "colleagues", title: "Colleagues", sub: "Handovers waiting acknowledgement", route: "kxinbox" }
  ];

  var ICON_SVG = {
    icu: '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M6 11h2.5l1.5-3 2.5 6 1.5-3H18"/><path d="M9 21h6"/>',
    followcare: '<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/>',
    prep: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    colleagues: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    close: '<path d="M6 6l12 12M18 6l-12 12"/>'
  };

  function svgIcon(name) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICON_SVG[name] || "") + "</svg>";
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function stripDashes(s) {
    return String(s == null ? "" : s).replace(/[\u2013\u2014]/g, "-");
  }

  function plural(n, one, many) {
    return n + " " + (n === 1 ? one : many);
  }

  function isOn() {
    try {
      return !!(G.SMD_DIGEST_FLAGS && G.SMD_DIGEST_FLAGS.on() && G.SMD_DIGEST);
    } catch (e) {
      return false;
    }
  }

  function getPrefs() {
    try {
      return G.SMD_DIGEST.getPrefs();
    } catch (e) {
      return {
        enabled: false,
        morning: "07:30",
        evening: "20:00",
        sections: { icu: true, followcare: true, prep: true, colleagues: true }
      };
    }
  }

  function statusSummary(p) {
    if (!p.enabled) {
      return "Off. Opt-in reminders at " + p.morning + " and " + p.evening + " with counts only, never patient details.";
    }
    return "On. Twice daily at " + p.morning + " and " + p.evening + " local time. Counts only, built on this phone.";
  }

  /* ---------------- Settings UI (Preferences card) ---------------- */
  function settingsHTML() {
    if (!isOn()) return "";
    var p = getPrefs();
    var secRows = "";
    for (var i = 0; i < SECTION_META.length; i++) {
      var m = SECTION_META[i];
      var secOn = p.sections[m.key] !== false;
      secRows +=
        '<div class="dg-sec-row">' +
          '<div class="dg-sec-copy">' +
            '<span class="dg-sec-name">' + esc(m.title) + "</span>" +
            '<span class="dg-sec-sub">' + esc(m.sub) + "</span>" +
          "</div>" +
          '<button class="sbr-sw' + (secOn ? " on" : "") + '" type="button" role="switch" aria-checked="' + (secOn ? "true" : "false") + '" aria-label="Include ' + esc(m.title) + ' in digest" data-dg-sec="' + esc(m.key) + '"><span></span></button>' +
        "</div>";
    }

    return '' +
      '<div class="sbr-tg" data-dg-box>' +
        '<div class="sbr-tg-l">' +
          '<span class="sbr-tg-t">Twice-daily digest</span>' +
          '<span class="sbr-tg-s" data-dg-st>' + esc(statusSummary(p)) + "</span>" +
        "</div>" +
        '<button class="sbr-sw' + (p.enabled ? " on" : "") + '" data-dg-sw type="button" role="switch" aria-checked="' + (p.enabled ? "true" : "false") + '" aria-label="Twice-daily digest"><span></span></button>' +
      "</div>" +
      '<div class="dg-cfg" data-dg-cfg' + (p.enabled ? "" : " hidden") + ">" +
        '<div class="dg-times">' +
          '<div class="dg-time-fld">' +
            '<label for="dgMorningTime">Morning rounds</label>' +
            '<input id="dgMorningTime" type="time" value="' + esc(p.morning) + '" data-dg-time="morning">' +
          "</div>" +
          '<div class="dg-time-fld">' +
            '<label for="dgEveningTime">Night duty</label>' +
            '<input id="dgEveningTime" type="time" value="' + esc(p.evening) + '" data-dg-time="evening">' +
          "</div>" +
        "</div>" +
        '<div class="dg-sec-hdr">Sections in your digest</div>' +
        '<div class="dg-sec-list">' + secRows + "</div>" +
        '<div class="dg-actions">' +
          '<button class="dg-preview-btn" type="button" data-dg-preview>Preview today\'s digest</button>' +
        "</div>" +
        '<p class="dg-msg" data-dg-msg role="status" aria-live="polite" hidden></p>' +
      "</div>";
  }

  function wireSettings(root) {
    if (!isOn() || !root) return;
    var box = root.querySelector("[data-dg-box]");
    var cfg = root.querySelector("[data-dg-cfg]");
    if (!box || !cfg || box.getAttribute("data-dg-wired")) return;
    box.setAttribute("data-dg-wired", "1");

    var card = box.closest("[data-digest-card]");
    if (card) {
      card.setAttribute("data-search", "twice daily digest morning rounds night duty 07:30 20:00 reminder schedule icu followcare prepnucleus colleagues");
    }

    var sw = box.querySelector("[data-dg-sw]");
    var st = box.querySelector("[data-dg-st]");
    var msg = cfg.querySelector("[data-dg-msg]");
    var mIn = cfg.querySelector('[data-dg-time="morning"]');
    var eIn = cfg.querySelector('[data-dg-time="evening"]');
    var prevBtn = cfg.querySelector("[data-dg-preview]");

    function setMsg(text, isErr) {
      if (!msg) return;
      if (!text) {
        msg.hidden = true;
        msg.textContent = "";
        msg.classList.remove("err");
        return;
      }
      msg.hidden = false;
      msg.textContent = stripDashes(text);
      msg.classList.toggle("err", !!isErr);
    }

    function paint() {
      var p = getPrefs();
      sw.classList.toggle("on", !!p.enabled);
      sw.setAttribute("aria-checked", p.enabled ? "true" : "false");
      cfg.hidden = !p.enabled;
      st.textContent = statusSummary(p);
      if (mIn && mIn.value !== p.morning) mIn.value = p.morning;
      if (eIn && eIn.value !== p.evening) eIn.value = p.evening;
      var secBtns = cfg.querySelectorAll("[data-dg-sec]");
      for (var i = 0; i < secBtns.length; i++) {
        var k = secBtns[i].getAttribute("data-dg-sec");
        var on = p.sections[k] !== false;
        secBtns[i].classList.toggle("on", on);
        secBtns[i].setAttribute("aria-checked", on ? "true" : "false");
      }
    }

    sw.addEventListener("click", function () {
      var next = !getPrefs().enabled;
      sw.disabled = true;
      setMsg("", false);
      G.SMD_DIGEST.setEnabled(next).then(function (res) {
        sw.disabled = false;
        paint();
        if (next && res && res.reason === "permission_denied") {
          setMsg("Notifications are off in device Settings. Allow them for StewardMD, then try again.", true);
        } else if (next && res && res.ok && res.native === false) {
          setMsg("Saved for this device. Local notifications schedule inside the installed mobile app.", false);
        }
      }, function () {
        sw.disabled = false;
        paint();
      });
    });

    function onTimeChange(slot, inputEl) {
      var parsed = G.SMD_DIGEST._pure.parseTime(inputEl.value);
      if (!parsed) {
        setMsg("Enter a valid 24-hour time (HH:MM).", true);
        return;
      }
      setMsg("", false);
      var patch = {};
      patch[slot] = parsed.hhmm;
      G.SMD_DIGEST.savePrefs(patch);
      paint();
      G.SMD_DIGEST.reschedule({ force: true });
    }
    if (mIn) mIn.addEventListener("change", function () { onTimeChange("morning", mIn); });
    if (eIn) eIn.addEventListener("change", function () { onTimeChange("evening", eIn); });

    cfg.addEventListener("click", function (e) {
      var t = e.target && e.target.closest ? e.target.closest("[data-dg-sec]") : null;
      if (!t) return;
      var key = t.getAttribute("data-dg-sec");
      var cur = getPrefs();
      var secPatch = {};
      secPatch[key] = !(cur.sections[key] !== false);
      setMsg("", false);
      G.SMD_DIGEST.savePrefs({ sections: secPatch });
      paint();
      G.SMD_DIGEST.reschedule({ force: true });
    });

    if (prevBtn) {
      prevBtn.addEventListener("click", function () {
        openSheet({ opener: prevBtn });
      });
    }

    paint();
  }

  /* ---------------- Today Digest Sheet ---------------- */
  var _scrim = null;
  var _sheet = null;
  var _opener = null;
  var _slot = "morning";
  var _reqId = 0;

  function ensureSheet() {
    if (_sheet && _sheet.isConnected) return _sheet;
    var doc = G.document;
    if (!doc) return null;

    _scrim = doc.getElementById("dgScrim");
    if (!_scrim) {
      _scrim = doc.createElement("div");
      _scrim.id = "dgScrim";
      _scrim.className = "dg-scrim";
      _scrim.setAttribute("data-own-motion", "");
      _scrim.setAttribute("aria-hidden", "true");
      doc.body.appendChild(_scrim);
      _scrim.addEventListener("click", closeSheet);
    }

    _sheet = doc.getElementById("dgSheet");
    if (!_sheet) {
      _sheet = doc.createElement("div");
      _sheet.id = "dgSheet";
      _sheet.className = "dg-sheet";
      _sheet.setAttribute("data-own-motion", "");
      _sheet.setAttribute("role", "dialog");
      _sheet.setAttribute("aria-modal", "true");
      _sheet.setAttribute("aria-labelledby", "dgTitle");
      _sheet.innerHTML =
        '<div class="dg-grab" aria-hidden="true"></div>' +
        '<div class="dg-head">' +
          '<div class="dg-head-txt">' +
            '<h2 id="dgTitle" class="dg-title" tabindex="-1">Morning rounds digest</h2>' +
            '<p class="dg-sub">On-device summary. Counts only, never patient details.</p>' +
          "</div>" +
          '<button type="button" class="dg-close" data-dg-close aria-label="Close today\'s digest">' + svgIcon("close") + "</button>" +
        "</div>" +
        '<div class="dg-seg" role="group" aria-label="Digest window">' +
          '<button type="button" class="dg-seg-btn" data-dg-slot="morning" aria-pressed="true">Morning rounds</button>' +
          '<button type="button" class="dg-seg-btn" data-dg-slot="evening" aria-pressed="false">Night duty</button>' +
        "</div>" +
        '<div class="dg-body" id="dgBody"></div>' +
        '<div class="dg-foot">' +
          '<span class="dg-foot-note">Tap any row to open that module.</span>' +
          '<button type="button" class="dg-settings-btn" data-dg-settings>Digest settings</button>' +
        "</div>";
      doc.body.appendChild(_sheet);

      _sheet.addEventListener("click", function (e) {
        var t = e.target;
        if (!t || !t.closest) return;
        if (t.closest("[data-dg-close]")) {
          closeSheet();
          return;
        }
        var slotBtn = t.closest("[data-dg-slot]");
        if (slotBtn) {
          var nextSlot = slotBtn.getAttribute("data-dg-slot");
          if (nextSlot === "morning" || nextSlot === "evening") {
            _slot = nextSlot;
            loadSlot(_slot);
          }
          return;
        }
        if (t.closest("[data-dg-settings]")) {
          closeSheet();
          try { if (G.SMD_openSettings) G.SMD_openSettings(); } catch (err) {}
          return;
        }
        var row = t.closest("[data-dg-route]");
        if (row) {
          var route = row.getAttribute("data-dg-route");
          closeSheet();
          closeSettingsIfOpen();
          try { if (G.SMD_openRoute) G.SMD_openRoute(route); } catch (err2) {}
        }
      });

      _sheet.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          e.preventDefault();
          closeSheet();
          return;
        }
        if (e.key === "Tab") {
          var nodes = Array.prototype.filter.call(
            _sheet.querySelectorAll('button,input,select,a[href],[tabindex="0"]'),
            function (n) { return !n.disabled && n.getClientRects().length; }
          );
          if (!nodes.length) return;
          var first = nodes[0], last = nodes[nodes.length - 1];
          if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      });
    }
    return _sheet;
  }

  function closeSettingsIfOpen() {
    try {
      var back = G.document && G.document.querySelector("#sbrSettings [data-sset=close]");
      if (back) back.click();
    } catch (e) {}
  }

  function buildSectionRow(meta, countText, alert) {
    return '' +
      '<button type="button" class="dg-row' + (alert ? " is-alert" : "") + '" data-dg-route="' + esc(meta.route) + '">' +
        '<span class="dg-row-ic">' + svgIcon(meta.key) + "</span>" +
        '<span class="dg-row-copy">' +
          '<span class="dg-row-mod">' + esc(meta.title) + "</span>" +
          '<span class="dg-row-val">' + esc(stripDashes(countText)) + "</span>" +
        "</span>" +
        '<span class="dg-row-chev">' + svgIcon("chev") + "</span>" +
      "</button>";
  }

  function renderContent(content, prefs) {
    if (!_sheet) return;
    var titleEl = _sheet.querySelector("#dgTitle");
    var bodyEl = _sheet.querySelector("#dgBody");
    if (titleEl) titleEl.textContent = stripDashes(content.title);

    var slotBtns = _sheet.querySelectorAll("[data-dg-slot]");
    for (var i = 0; i < slotBtns.length; i++) {
      var s = slotBtns[i].getAttribute("data-dg-slot");
      slotBtns[i].setAttribute("aria-pressed", s === content.slot ? "true" : "false");
    }

    var sec = prefs.sections || {};
    var c = content.counts || {};
    var anySection = !!(sec.icu || sec.followcare || sec.prep || sec.colleagues);

    if (!anySection) {
      bodyEl.innerHTML =
        '<div class="dg-empty">' +
          '<p class="dg-empty-t">All digest sections are turned off</p>' +
          '<p class="dg-empty-s">Choose at least one section in Digest settings to build your twice-daily summary.</p>' +
          '<button type="button" class="dg-settings-btn" data-dg-settings>Open digest settings</button>' +
        "</div>";
      return;
    }

    var rowsHtml = "";
    if (sec.icu) {
      var icuText = plural(c.icuPatients || 0, "open patient", "open patients");
      if ((c.icuTasks || 0) > 0) icuText += ", " + plural(c.icuTasks, "pending task", "pending tasks");
      rowsHtml += buildSectionRow(SECTION_META[0], icuText, false);
    }
    if (sec.followcare) {
      var rf = c.followcareRedFlags || 0;
      var aw = c.followcareAwaiting || 0;
      var fcCount = rf > 0 ? rf : aw;
      var fcText = rf > 0 || fcCount === 0
        ? plural(fcCount, "red-flag reply", "red-flag replies") + " awaiting review"
        : plural(fcCount, "reply", "replies") + " awaiting review";
      rowsHtml += buildSectionRow(SECTION_META[1], fcText, rf > 0);
    }
    if (sec.prep) {
      rowsHtml += buildSectionRow(SECTION_META[2], plural(c.prepCardsDue || 0, "card", "cards") + " due today", false);
    }
    if (sec.colleagues) {
      var hw = c.colleaguesHandovers || 0;
      rowsHtml += buildSectionRow(SECTION_META[3], plural(hw, "handover", "handovers") + " waiting", hw > 0);
    }

    var html = "";
    if (!content.hasAnyPending) {
      html += '<p class="dg-status">All clear across your enabled sections right now.</p>';
    }
    html += '<div class="dg-list">' + rowsHtml + "</div>";
    if (sec.prep && content.pearl) {
      html +=
        '<div class="dg-pearl">' +
          '<p class="dg-pearl-lbl">Today\'s clinical pearl</p>' +
          '<p class="dg-pearl-txt">' + esc(stripDashes(content.pearl)) + "</p>" +
        "</div>";
    }
    bodyEl.innerHTML = html;
  }

  function loadSlot(slot) {
    if (!isOn()) return Promise.resolve(null);
    var sh = ensureSheet();
    if (!sh) return Promise.resolve(null);
    var req = ++_reqId;
    var prefs = getPrefs();

    var titleEl = sh.querySelector("#dgTitle");
    if (titleEl) titleEl.textContent = slot === "evening" ? "Night-duty digest" : "Morning rounds digest";
    var slotBtns = sh.querySelectorAll("[data-dg-slot]");
    for (var i = 0; i < slotBtns.length; i++) {
      slotBtns[i].setAttribute("aria-pressed", slotBtns[i].getAttribute("data-dg-slot") === slot ? "true" : "false");
    }

    var bodyEl = sh.querySelector("#dgBody");
    if (bodyEl) {
      bodyEl.innerHTML =
        '<div class="dg-list" aria-busy="true" aria-label="Loading digest">' +
          '<div class="dg-skel"></div><div class="dg-skel"></div><div class="dg-skel"></div>' +
        "</div>";
    }

    return G.SMD_DIGEST.preview(slot).then(function (content) {
      if (req !== _reqId || !content) return null;
      renderContent(content, prefs);
      return content;
    });
  }

  function openSheet(opts) {
    if (!isOn()) return false;
    opts = opts || {};
    var doc = G.document;
    if (!doc) return false;
    var sh = ensureSheet();
    if (!sh) return false;

    _opener = opts.opener || doc.activeElement || null;
    _slot = (opts.slot === "morning" || opts.slot === "evening")
      ? opts.slot
      : (new Date().getHours() >= 14 ? "evening" : "morning");

    _scrim.classList.add("on");
    sh.classList.add("on");
    var titleEl = sh.querySelector("#dgTitle");
    if (titleEl) {
      try { titleEl.focus({ preventScroll: true }); } catch (e) {}
    }
    loadSlot(_slot);
    return true;
  }

  function closeSheet() {
    if (!_sheet) return;
    _sheet.classList.remove("on");
    if (_scrim) _scrim.classList.remove("on");
    var target = _opener;
    _opener = null;
    if (target && target.isConnected && typeof target.focus === "function") {
      try { target.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  G.SMD_DIGEST_UI = {
    on: isOn,
    settingsHTML: settingsHTML,
    wireSettings: wireSettings,
    openSheet: openSheet,
    closeSheet: closeSheet
  };
})(typeof window !== "undefined" ? window : globalThis);
