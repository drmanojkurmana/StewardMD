/* dutypack-ui.js - Offline Duty Pack Home status pill and bottom sheet UI.
 * ES5 IIFE. Strictly gated behind SMD_DUTYPACK_FLAGS.on() (smd_duty_pack, default OFF).
 * When the flag is off, nothing is rendered and no verification or network request runs.
 */
(function (G, D) {
  "use strict";

  function isEnabled() {
    try {
      return !!(G.SMD_DUTYPACK_FLAGS && typeof G.SMD_DUTYPACK_FLAGS.on === "function" && G.SMD_DUTYPACK_FLAGS.on());
    } catch (e) {
      return false;
    }
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function fmtBytes(n) {
    if (G.SMD_DUTYPACK_CORE && typeof G.SMD_DUTYPACK_CORE.formatBytes === "function") {
      return G.SMD_DUTYPACK_CORE.formatBytes(n);
    }
    n = Number(n) || 0;
    if (n <= 0) return "0 B";
    if (n >= 1e9) return (n / 1e9).toFixed(2) + " GB";
    if (n >= 1e6) return (n / 1e6).toFixed(1) + " MB";
    if (n >= 1e3) return Math.round(n / 1e3) + " KB";
    return Math.round(n) + " B";
  }

  function getEngine() {
    return G.SMD_DUTYPACK_ENGINE || null;
  }

  var SVG_CHEV = '<svg class="dp-pill-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  var SVG_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var SVG_WIFI = '<svg class="dp-wifi-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><circle cx="12" cy="20" r="1"/></svg>';

  var _mounted = false;
  var _verifiedOnce = false;
  var _unsub = null;
  var _observer = null;
  var _sheet = null;
  var _scrim = null;
  var _opener = null;
  var _lastSnap = null;

  function findHomeAnchor() {
    var home = D.getElementById("homeV2");
    if (!home) return null;
    var rnavStack = home.querySelector(".rnav-stack");
    if (rnavStack) {
      var qrow = rnavStack.querySelector(".hrf-qrow");
      var watch = rnavStack.querySelector("#rnavWatch");
      return {
        parent: rnavStack,
        before: watch || (qrow ? qrow.nextSibling : null)
      };
    }
    var v3Stack = home.querySelector(".v3-stack");
    if (v3Stack) {
      var sec = v3Stack.querySelector(".v3-sec-label");
      return {
        parent: v3Stack,
        before: sec || null
      };
    }
    return null;
  }

  function getPillState(snap) {
    if (!snap || !snap.readiness) {
      return {
        state: "none",
        label: "Not ready",
        meta: "Duty pack",
        aria: "Offline duty pack: Not ready. Open offline packs and downloads"
      };
    }
    var r = snap.readiness;
    var state = r.overall || "none";
    if (state === "none" && r.failedPacks > 0) state = "failed";
    var label = r.pillLabel || "Not ready";
    var meta;

    if (snap.running) {
      meta = "Preparing " + r.verifiedItems + "/" + r.totalCoreItems + " (" + fmtBytes(r.bytesCached) + ")";
    } else if (snap.paused) {
      meta = "Paused · " + r.verifiedItems + "/" + r.totalCoreItems + " · " + fmtBytes(r.bytesCached);
    } else if (r.failedItems && r.failedItems.length > 0) {
      meta = r.readyPacks + "/" + r.totalCorePacks + " packs · " + r.failedItems.length + " failed";
    } else if (state === "ready") {
      meta = r.readyPacks + "/" + r.totalCorePacks + " packs · " + fmtBytes(r.bytesCached);
    } else if (state === "partial") {
      meta = r.verifiedItems + "/" + r.totalCoreItems + " files · " + fmtBytes(r.bytesCached);
    } else {
      meta = "Offline duty pack · Tap to download";
    }

    return {
      state: state,
      label: label,
      meta: meta,
      aria: "Offline duty pack: " + label + ". " + meta + ". Open details"
    };
  }

  function renderPill(snap) {
    var pill = D.getElementById("dpHomePill");
    if (!pill) return;
    var info = getPillState(snap);
    pill.setAttribute("data-dp-state", info.state);
    pill.setAttribute("aria-label", info.aria);
    var lbl = pill.querySelector(".dp-pill-label");
    var meta = pill.querySelector(".dp-pill-meta");
    if (lbl) lbl.textContent = info.label;
    if (meta) meta.textContent = info.meta;
  }

  function packStatusBadge(pk) {
    if (pk.kind === "manual" || pk.autoFetch === false) {
      return pk.installed
        ? { state: "ready", text: "Installed" }
        : { state: "none", text: "Not installed" };
    }
    if (pk.state === "ready") return { state: "ready", text: "Ready" };
    if (pk.state === "partial") return { state: "partial", text: "Partly ready" };
    if (pk.state === "failed") return { state: "failed", text: "Failed" };
    return { state: "none", text: "Not ready" };
  }

  function openMaikModelsScreen() {
    closeSheet();
    setTimeout(function () {
      if (typeof G.SMD_openSettings === "function") {
        G.SMD_openSettings();
        setTimeout(function () {
          var ov = D.getElementById("sbrSettings");
          if (!ov) return;
          var aiBtn = ov.querySelector('.settings-sidenav [data-section="AI & voice"]');
          if (aiBtn) aiBtn.click();
          var details = ov.querySelectorAll("details.settings-detail");
          for (var i = 0; i < details.length; i++) {
            var sum = details[i].querySelector("summary");
            if (sum && /MaiK/i.test(sum.textContent || "")) {
              details[i].open = true;
              var target = details[i].querySelector("[data-me-pack-row], .me-seg") || details[i];
              if (target && target.scrollIntoView) {
                try { target.scrollIntoView({ block: "start", behavior: "auto" }); } catch (e) {}
              }
              break;
            }
          }
        }, 80);
      } else if (typeof G.toast === "function") {
        G.toast("Open Settings, AI and voice, MaiK to download an offline model");
      }
    }, 140);
  }

  function buildPackListHTML(snap) {
    var manifestPacks = (snap && snap.manifest && Array.isArray(snap.manifest.packs)) ? snap.manifest.packs : [];
    var readinessPacks = (snap && snap.readiness && Array.isArray(snap.readiness.packs)) ? snap.readiness.packs : [];
    var rMap = {};
    var i;
    for (i = 0; i < readinessPacks.length; i++) {
      rMap[readinessPacks[i].id] = readinessPacks[i];
    }

    if (!manifestPacks.length) {
      return '<li class="dp-pack"><div class="dp-pack-title">Checking offline packs...</div></li>';
    }

    var html = [];
    for (i = 0; i < manifestPacks.length; i++) {
      var mp = manifestPacks[i];
      var rp = rMap[mp.id] || {};
      var merged = {
        id: mp.id,
        title: mp.title || rp.title || mp.id,
        subtitle: mp.subtitle || "",
        kind: mp.kind || rp.kind,
        autoFetch: mp.autoFetch !== false,
        state: rp.state || "not_ready",
        installed: rp.installed !== undefined ? !!rp.installed : !!mp.installed,
        verifiedCount: rp.verifiedCount || 0,
        requiredCount: rp.requiredCount != null ? rp.requiredCount : (mp.items ? mp.items.length : 0),
        bytesCached: rp.bytesCached || 0,
        bytesTotal: rp.bytesTotal || mp.estimatedBytes || 0,
        failedItems: rp.failedItems || [],
        manifestError: rp.manifestError || null,
        wifiWarningText: mp.wifiWarningText || "Multi-GB model download. Connect to Wi-Fi before downloading.",
        actionLabel: mp.actionLabel || (mp.installed ? "Manage offline models" : "Open model downloads")
      };

      var badge = packStatusBadge(merged);
      var statsLine;
      if (!merged.autoFetch || merged.kind === "manual") {
        statsLine = (merged.installed ? "Verified on device · " : "Estimated size · ") + fmtBytes(merged.bytesTotal);
      } else {
        statsLine = merged.verifiedCount + " of " + merged.requiredCount + " files · " +
          fmtBytes(merged.bytesCached) + " / " + fmtBytes(merged.bytesTotal);
      }

      var errHtml = "";
      if (merged.failedItems.length > 0 || merged.manifestError) {
        var errLines = [];
        for (var fi = 0; fi < merged.failedItems.length && fi < 4; fi++) {
          var f = merged.failedItems[fi];
          errLines.push("<div>" + esc(f.label || f.url) + ": " + esc(f.error || "Failed") + "</div>");
        }
        if (merged.failedItems.length > 4) {
          errLines.push("<div>And " + (merged.failedItems.length - 4) + " more item(s).</div>");
        }
        errHtml = '<div class="dp-pack-err">' +
          errLines.join("") +
          '<button type="button" class="dp-pack-retry" data-dp-retry-pack="' + esc(merged.id) + '">Retry pack</button>' +
          "</div>";
      }

      var manualHtml = "";
      if (!merged.autoFetch || merged.kind === "manual") {
        manualHtml =
          '<div class="dp-wifi-note">' + SVG_WIFI + "<span>" + esc(merged.wifiWarningText) + "</span></div>" +
          '<div class="dp-pack-act">' +
            '<button type="button" class="dp-btn" data-dp-action="open-maik-models">' + esc(merged.actionLabel) + "</button>" +
          "</div>";
      }

      html.push(
        '<li class="dp-pack" data-dp-pack="' + esc(merged.id) + '">' +
          '<div class="dp-pack-top">' +
            '<div>' +
              '<h3 class="dp-pack-title">' + esc(merged.title) + "</h3>" +
              (merged.subtitle ? '<p class="dp-pack-sub">' + esc(merged.subtitle) + "</p>" : "") +
            "</div>" +
            '<span class="dp-badge" data-state="' + esc(badge.state) + '">' + esc(badge.text) + "</span>" +
          "</div>" +
          '<div class="dp-pack-stats">' + esc(statsLine) + "</div>" +
          errHtml +
          manualHtml +
        "</li>"
      );
    }

    return html.join("");
  }

  function renderSheet(snap) {
    if (!_sheet || !_sheet.isConnected) return;
    var r = (snap && snap.readiness) || {
      overall: "none",
      pillLabel: "Not ready",
      readyPacks: 0,
      totalCorePacks: 7,
      verifiedItems: 0,
      totalCoreItems: 0,
      bytesCached: 0,
      bytesTotal: 0,
      failedItems: []
    };
    var report = (snap && snap.failureReport) || { ok: true, count: 0, summary: "", items: [] };

    var badgeEl = _sheet.querySelector("#dpSumBadge");
    if (badgeEl) {
      var st = r.overall || "none";
      if (st === "none" && r.failedPacks > 0) st = "failed";
      badgeEl.setAttribute("data-state", st);
      badgeEl.textContent = r.pillLabel || "Not ready";
    }

    var bytesEl = _sheet.querySelector("#dpSumBytes");
    if (bytesEl) {
      bytesEl.textContent = r.verifiedItems + " of " + r.totalCoreItems + " verified · " +
        fmtBytes(r.bytesCached) + " of " + fmtBytes(r.bytesTotal);
    }

    var pct = 0;
    if (r.totalCoreItems > 0) {
      pct = Math.max(0, Math.min(100, Math.round((r.verifiedItems / r.totalCoreItems) * 100)));
    }
    var barEl = _sheet.querySelector("#dpBarTrack");
    var fillEl = _sheet.querySelector("#dpBarFill");
    if (barEl) barEl.setAttribute("aria-valuenow", String(pct));
    if (fillEl) fillEl.style.transform = "scaleX(" + (pct / 100).toFixed(3) + ")";

    var liveEl = _sheet.querySelector("#dpLiveText");
    if (liveEl) {
      if (snap && snap.running) {
        liveEl.textContent = "Downloading and verifying: " + (snap.currentLabel || "checking files");
      } else if (snap && snap.paused) {
        liveEl.textContent = "Paused. Tap Resume download to continue from cached files.";
      } else if (r.overall === "ready") {
        liveEl.textContent = "All offline clinical packs verified from cache and ready for no signal.";
      } else if (report.count > 0) {
        liveEl.textContent = report.summary;
      } else {
        liveEl.textContent = "Tap Prepare offline to cache all 7 clinical packs for low-signal wards and PHCs.";
      }
    }

    var priBtn = _sheet.querySelector("#dpPrimaryBtn");
    var verBtn = _sheet.querySelector("#dpVerifyBtn");
    if (priBtn) {
      if (snap && snap.running) {
        priBtn.textContent = "Pause";
        priBtn.setAttribute("data-dp-action", "pause");
      } else if (snap && snap.paused) {
        priBtn.textContent = "Resume download";
        priBtn.setAttribute("data-dp-action", "resume");
      } else if (report.count > 0) {
        priBtn.textContent = "Retry failed";
        priBtn.setAttribute("data-dp-action", "retry");
      } else if (r.overall === "ready") {
        priBtn.textContent = "Verify cache";
        priBtn.setAttribute("data-dp-action", "verify");
      } else {
        priBtn.textContent = "Prepare offline";
        priBtn.setAttribute("data-dp-action", "start");
      }
    }

    if (verBtn) {
      verBtn.hidden = (r.overall === "ready" && !(snap && snap.running) && !(snap && snap.paused) && report.count === 0);
      verBtn.disabled = !!(snap && snap.running);
    }

    var clearBtn = _sheet.querySelector("#dpClearBtn");
    if (clearBtn) {
      clearBtn.hidden = !((r.bytesCached > 0 || r.verifiedItems > 0 || report.count > 0) && !(snap && snap.running));
    }

    var errBox = _sheet.querySelector("#dpErrorBox");
    var errHead = _sheet.querySelector("#dpErrorSummary");
    var errList = _sheet.querySelector("#dpErrorList");
    if (errBox && errHead && errList) {
      if (report.count > 0) {
        errBox.hidden = false;
        errHead.textContent = report.summary;
        var errItems = [];
        for (var ei = 0; ei < report.items.length; ei++) {
          var item = report.items[ei];
          errItems.push(
            "<li><strong>" + esc(item.packTitle || item.packId) + ":</strong> " +
            esc(item.label || item.url) + " (" + esc(item.error || "Failed") + ")</li>"
          );
        }
        errList.innerHTML = errItems.join("");
      } else {
        errBox.hidden = true;
        errHead.textContent = "";
        errList.innerHTML = "";
      }
    }

    var listEl = _sheet.querySelector("#dpPackList");
    if (listEl) {
      listEl.innerHTML = buildPackListHTML(snap);
    }
  }

  function renderAll(snap) {
    _lastSnap = snap || _lastSnap;
    renderPill(_lastSnap);
    renderSheet(_lastSnap);
  }

  function buildSheet() {
    if (_sheet && _sheet.isConnected) return;
    _scrim = D.createElement("div");
    _scrim.id = "dpScrim";
    _scrim.className = "dp-scrim";
    _scrim.addEventListener("click", closeSheet);

    _sheet = D.createElement("div");
    _sheet.id = "dpSheet";
    _sheet.className = "dp-sheet";
    _sheet.setAttribute("role", "dialog");
    _sheet.setAttribute("aria-modal", "true");
    _sheet.setAttribute("aria-labelledby", "dpSheetTitle");
    _sheet.innerHTML =
      '<div class="dp-grab" aria-hidden="true"></div>' +
      '<div class="dp-head">' +
        '<div class="dp-head-text">' +
          '<h2 class="dp-title" id="dpSheetTitle" tabindex="-1">Offline duty pack</h2>' +
          '<p class="dp-sub">Prepare clinical tools for hospital basements and PHCs with no signal.</p>' +
        "</div>" +
        '<button type="button" class="dp-x" data-dp-action="close" aria-label="Close">' + SVG_CLOSE + "</button>" +
      "</div>" +
      '<div class="dp-body">' +
        '<section class="dp-summary" aria-label="Readiness summary">' +
          '<div class="dp-sum-top">' +
            '<span class="dp-badge" id="dpSumBadge" data-state="none">Not ready</span>' +
            '<span class="dp-sum-bytes" id="dpSumBytes">0 of 0 verified · 0 B of 0 B</span>' +
          "</div>" +
          '<div class="dp-bar-track" id="dpBarTrack" role="progressbar" aria-label="Offline duty pack progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
            '<div class="dp-bar-fill" id="dpBarFill"></div>' +
          "</div>" +
          '<div class="dp-live" id="dpLiveText" role="status" aria-live="polite">Checking cached bundles...</div>' +
          '<div class="dp-actions">' +
            '<button type="button" class="dp-btn dp-btn-primary" id="dpPrimaryBtn" data-dp-action="start">Prepare offline</button>' +
            '<button type="button" class="dp-btn" id="dpVerifyBtn" data-dp-action="verify">Verify cache</button>' +
          "</div>" +
        "</section>" +
        '<section class="dp-errors" id="dpErrorBox" hidden aria-label="Failed items">' +
          '<div class="dp-errors-head"><span id="dpErrorSummary"></span></div>' +
          '<ul class="dp-errors-list" id="dpErrorList"></ul>' +
        "</section>" +
        '<div class="dp-packs-title">Included packs</div>' +
        '<ul class="dp-packs" id="dpPackList"></ul>' +
        '<div class="dp-foot">' +
          '<p class="dp-foot-note">Only verified cache readbacks count as ready. Multi-GB MaiK models never auto-download.</p>' +
          '<button type="button" class="dp-link-btn" id="dpClearBtn" data-dp-action="clear" hidden>Clear offline cache</button>' +
        "</div>" +
      "</div>";

    _sheet.addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest("button") : null;
      if (!btn) return;
      var retryPack = btn.getAttribute("data-dp-retry-pack");
      var eng = getEngine();
      if (retryPack) {
        if (eng) eng.start({ onlyPackId: retryPack }).catch(function () {});
        return;
      }
      var act = btn.getAttribute("data-dp-action");
      if (act === "close") { closeSheet(); return; }
      if (act === "open-maik-models") { openMaikModelsScreen(); return; }
      if (!eng) return;
      if (act === "start" || act === "resume" || act === "retry") {
        eng.start().catch(function () {});
      } else if (act === "pause") {
        eng.pause();
      } else if (act === "verify") {
        eng.verifyAll().catch(function () {});
      } else if (act === "clear") {
        eng.clearCache().catch(function () {});
      }
    });

    _sheet.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeSheet();
        return;
      }
      if (e.key !== "Tab") return;
      var nodes = _sheet.querySelectorAll("button:not([hidden]):not([disabled]), [href], [tabindex]:not([tabindex='-1'])");
      var list = [];
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].getClientRects && nodes[i].getClientRects().length) list.push(nodes[i]);
      }
      if (!list.length) return;
      var first = list[0];
      var last = list[list.length - 1];
      if (e.shiftKey && D.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && D.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });

    // Swipe down on the grab handle (or scrollTop === 0) to dismiss
    (function (sh) {
      var sy = 0, dy = 0, dragging = false;
      var bodyEl = sh.querySelector(".dp-body");
      sh.addEventListener("touchstart", function (e) {
        if (!e.touches || !e.touches.length) { dragging = false; return; }
        var onGrab = e.target && e.target.closest && e.target.closest(".dp-grab");
        if (!onGrab && bodyEl && bodyEl.scrollTop > 0) { dragging = false; return; }
        sy = e.touches[0].clientY;
        dy = 0;
        dragging = true;
        sh.style.transition = "none";
      }, { passive: true });
      sh.addEventListener("touchmove", function (e) {
        if (!dragging || !e.touches || !e.touches.length) return;
        dy = e.touches[0].clientY - sy;
        sh.style.transform = dy > 0 ? "translateY(" + dy + "px)" : "";
      }, { passive: true });
      function endDrag() {
        if (!dragging) return;
        dragging = false;
        sh.style.transition = "";
        if (dy > 90) { try { window.SMD_HAPTICS && SMD_HAPTICS.selection(); } catch (x) {} closeSheet(); }
        else sh.style.transform = "";
      }
      sh.addEventListener("touchend", endDrag);
      sh.addEventListener("touchcancel", endDrag);
    })(_sheet);

    D.body.appendChild(_scrim);
    D.body.appendChild(_sheet);
  }

  function openSheet(fromEl) {
    if (!isEnabled()) return;
    buildSheet();
    _opener = fromEl || D.activeElement || D.getElementById("dpHomePill");
    var eng = getEngine();
    var snap = _lastSnap || (eng && eng.getSnapshot ? eng.getSnapshot() : null);
    renderSheet(snap);
    _scrim.classList.add("on");
    _sheet.classList.add("on");
    if (eng && typeof eng.verifyAll === "function" && !(snap && snap.running)) {
      eng.verifyAll().catch(function () {});
    }
    setTimeout(function () {
      var tt = _sheet && _sheet.querySelector("#dpSheetTitle");
      if (tt) tt.focus({ preventScroll: true });
    }, 30);
  }

  function closeSheet() {
    if (!_sheet || !_sheet.classList.contains("on")) return;
    _scrim.classList.remove("on");
    _sheet.classList.remove("on");
    _sheet.style.transform = "";
    _sheet.style.transition = "";
    var target = _opener;
    _opener = null;
    if (target && target.isConnected && typeof target.focus === "function") {
      try { target.focus({ preventScroll: true }); } catch (e) {}
    } else {
      var pill = D.getElementById("dpHomePill");
      if (pill && typeof pill.focus === "function") {
        try { pill.focus({ preventScroll: true }); } catch (e2) {}
      }
    }
  }

  function ensurePillMounted() {
    if (!isEnabled()) return false;
    if (D.getElementById("dpHomeSlot")) return true;
    var anchor = findHomeAnchor();
    if (!anchor || !anchor.parent) return false;

    var slot = D.createElement("div");
    slot.id = "dpHomeSlot";
    slot.className = "dp-home-slot";
    slot.innerHTML =
      '<button type="button" class="dp-pill" id="dpHomePill" data-dp-state="none" aria-label="Offline duty pack: Not ready. Open offline packs and downloads">' +
        '<span class="dp-pill-dot" aria-hidden="true"></span>' +
        '<span class="dp-pill-label">Not ready</span>' +
        '<span class="dp-pill-sep" aria-hidden="true">·</span>' +
        '<span class="dp-pill-meta">Duty pack</span>' +
        SVG_CHEV +
      "</button>";

    var pill = slot.querySelector("#dpHomePill");
    pill.addEventListener("click", function () { openSheet(pill); });

    if (anchor.before && anchor.before.parentNode === anchor.parent) {
      anchor.parent.insertBefore(slot, anchor.before);
    } else {
      anchor.parent.appendChild(slot);
    }

    var eng = getEngine();
    if (eng) {
      if (!_unsub && typeof eng.subscribe === "function") {
        _unsub = eng.subscribe(renderAll);
      }
      var snap = eng.getSnapshot ? eng.getSnapshot() : null;
      if (snap && snap.readiness) renderPill(snap);
      if (!_verifiedOnce && typeof eng.verifyAll === "function") {
        _verifiedOnce = true;
        eng.verifyAll().catch(function () {});
      }
    }
    return true;
  }

  function start() {
    if (!isEnabled()) return;
    if (_mounted) {
      ensurePillMounted();
      return;
    }
    _mounted = true;
    ensurePillMounted();

    if (!_observer && typeof MutationObserver !== "undefined") {
      _observer = new MutationObserver(function () {
        if (!D.getElementById("dpHomeSlot")) ensurePillMounted();
      });
      if (D.body) _observer.observe(D.body, { childList: true, subtree: true });
    }
    D.addEventListener("smd:role-changed", ensurePillMounted);
  }

  G.SMD_DUTYPACK_UI = {
    enabled: isEnabled,
    mount: ensurePillMounted,
    open: function () { openSheet(D.getElementById("dpHomePill")); },
    close: closeSheet,
    openMaikModels: openMaikModelsScreen
  };

  if (!isEnabled()) return;
  if (D.readyState === "loading") {
    D.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})(typeof window !== "undefined" ? window : globalThis, document);
