/* washare.js - Shared WhatsApp Confirm Sheet + Settings toggle + Capacitor/wa.me delivery.
 * Buildless ES5 IIFE. Exposes window.SMD_WA_SHARE.
 *
 * Nothing is sent through StewardMD servers. Shares a PDF or image via the existing
 * print/PDF/image path + Capacitor Share sheet, or opens a wa.me link with a +91 number.
 * Colleague mode de-identifies clinical content using SMD_WA_SHARE_CORE (SMD_redactPHI +
 * stripIdentifiers) and discloses this on the confirm sheet.
 */
(function (root) {
  "use strict";
  var G = root, D = root.document;
  var CORE = G.SMD_WA_SHARE_CORE || (typeof require === "function" ? require("./washare-core.js") : null);
  var FLAGS = G.SMD_WA_SHARE_FLAGS || (typeof require === "function" ? require("./washare-flags.js") : null);

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function ms(name) {
    return '<span class="material-symbols-outlined" aria-hidden="true">' + esc(name) + "</span>";
  }
  function toast(msg) {
    try { var f = G.toast || G.SMD_toast; if (f) f(msg); } catch (e) {}
  }

  function flagOn() { return !!(FLAGS && FLAGS.on && FLAGS.on()); }
  function footerOn() { return FLAGS && FLAGS.footerOn ? FLAGS.footerOn() : true; }

  function defaultDoctorName() {
    try {
      var p = G.SMD_ACCOUNT && G.SMD_ACCOUNT.profile && G.SMD_ACCOUNT.profile();
      if (p && (p.name || p.displayName)) return p.name || p.displayName;
    } catch (e) {}
    try {
      var a = JSON.parse((G.localStorage && G.localStorage.getItem("stewardmd_account")) || "null");
      if (a && (a.name || a.displayName)) return a.name || a.displayName;
    } catch (e) {}
    return "";
  }
  function defaultClinicName() {
    try {
      var c = G.SMD_RX && G.SMD_RX.getClinic && G.SMD_RX.getClinic();
      if (c && c.name) return c.name;
    } catch (e) {}
    return "";
  }

  /* ── Confirm sheet state ────────────────────────────────────────────────── */
  var S = null;
  var LAST_FOCUS = null;

  function sheetEl() {
    var el = D && D.getElementById("smdWaShare");
    if (!el && D && D.body) {
      el = D.createElement("div");
      el.id = "smdWaShare";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", "Send on WhatsApp");
      D.body.appendChild(el);
    }
    return el;
  }

  function currentDeidDoc() {
    if (!S || !CORE) return "";
    var rawDoc = S.docPreview || "";
    if (!rawDoc) return "";
    if (S.mode !== "colleague") return rawDoc;
    return CORE.deidentifyText(rawDoc, { patientName: S.patientName || "" });
  }

  function currentMessage() {
    if (!S || !CORE) return { text: "", footer: "" };
    return CORE.buildMessage({
      mode: S.mode,
      docTitle: S.docTitle,
      doctorName: S.doctorName,
      clinicName: S.clinicName,
      patientName: S.patientName,
      includeFooter: footerOn(),
      summaryText: S.summaryText || "",
      forUrl: false
    });
  }

  function phoneStatus() {
    if (!S || !CORE) return { empty: true, ok: false, error: "" };
    var raw = String(S.phone || "").replace(/^\s+|\s+$/g, "");
    if (!raw) return { empty: true, ok: false, error: "" };
    var res = CORE.normalizePhoneIndia(raw);
    return { empty: false, ok: res.ok, res: res, error: res.error || "" };
  }

  function render() {
    var el = sheetEl();
    if (!el || !S) return;
    var msg = currentMessage();
    var ps = phoneStatus();
    var isCol = S.mode === "colleague";
    var deidDoc = currentDeidDoc();
    var fmtLabel = S.format === "jpeg" ? "Image (JPEG)" : "PDF";
    var hasPdfAndImage = !!(S.canPdf && S.canImage);
    var shareBtnLabel = S.busy ? "Preparing..." : ("Share " + (S.format === "jpeg" ? "image" : "PDF") + " on WhatsApp");
    var waBtnLabel = ps.ok ? ("Open WhatsApp chat (" + ps.res.formatted + ")") : "Open WhatsApp chat (+91)";

    var html = '<div class="wa-card">' +
      '<header class="wa-head">' +
        '<h2>Send on WhatsApp</h2>' +
        '<button type="button" class="wa-close" data-wa-act="close" aria-label="Close">' + ms("close") + "</button>" +
      "</header>" +
      '<div class="wa-body">' +
        '<div>' +
          '<span class="wa-lbl">Send to</span>' +
          '<div class="wa-seg" role="group" aria-label="Recipient type">' +
            '<button type="button" class="wa-seg-btn' + (!isCol ? " on" : "") + '" data-wa-act="mode:patient" aria-pressed="' + (!isCol) + '">Patient</button>' +
            '<button type="button" class="wa-seg-btn' + (isCol ? " on" : "") + '" data-wa-act="mode:colleague" aria-pressed="' + isCol + '">Colleague (de-identified)</button>' +
          "</div>" +
        "</div>" +
        (isCol
          ? '<div class="wa-banner" role="note">' + ms("verified_user") +
              '<span><strong>De-identified for colleague sharing.</strong> Patient name, phone number, email, and hospital IDs are removed using StewardMD PHI redaction before anything leaves this phone.</span>' +
            "</div>"
          : "") +
        (hasPdfAndImage
          ? '<div>' +
              '<span class="wa-lbl">File format</span>' +
              '<div class="wa-seg" role="group" aria-label="File format">' +
                '<button type="button" class="wa-seg-btn' + (S.format === "pdf" ? " on" : "") + '" data-wa-act="fmt:pdf" aria-pressed="' + (S.format === "pdf") + '">PDF (Recommended)</button>' +
                '<button type="button" class="wa-seg-btn' + (S.format === "jpeg" ? " on" : "") + '" data-wa-act="fmt:jpeg" aria-pressed="' + (S.format === "jpeg") + '">Image (JPEG)</button>' +
              "</div>" +
            "</div>"
          : "") +
        '<div>' +
          '<label class="wa-lbl" for="waPhoneInp">' + (isCol ? "Colleague WhatsApp number (optional)" : "Patient WhatsApp number (optional)") + "</label>" +
          '<input id="waPhoneInp" class="wa-inp" type="tel" inputmode="tel" autocomplete="off" placeholder="10-digit mobile, e.g. 9876543210" value="' + esc(S.phone) + '">' +
          (ps.empty
            ? '<div class="wa-hint">Leave blank to pick a contact in the share sheet, or enter a 10-digit Indian mobile number to open wa.me directly.</div>'
            : (ps.ok
              ? '<div class="wa-hint">Normalised to ' + esc(ps.res.e164) + "</div>"
              : '<div class="wa-err" role="alert">' + esc(ps.error) + "</div>")) +
        "</div>" +
        '<div>' +
          '<span class="wa-lbl">What will be sent</span>' +
          '<div class="wa-preview">' +
            '<div class="wa-pv-meta">' +
              '<span>' + esc(S.docTitle) + " · " + esc(fmtLabel) + "</span>" +
              '<span class="wa-pv-tag">' + (footerOn() ? "Footer: Sent via StewardMD" : "Footer: Off in Settings") + "</span>" +
            "</div>" +
            '<pre class="wa-pv-text">' + esc(msg.text) + "</pre>" +
            (deidDoc ? '<div class="wa-pv-doc"><b>' + (isCol ? "De-identified sheet preview:" : "Sheet preview:") + "</b>\n" + esc(deidDoc) + "</div>" : "") +
          "</div>" +
        "</div>" +
      "</div>" +
      '<footer class="wa-foot">' +
        '<button type="button" class="wa-btn pri" data-wa-act="send-share"' + (S.busy ? " disabled" : "") + ">" + ms("ios_share") + "<span>" + esc(shareBtnLabel) + "</span></button>" +
        '<button type="button" class="wa-btn sec" data-wa-act="send-wa"' + ((S.busy || !ps.ok) ? " disabled" : "") + ">" + ms("chat") + "<span>" + esc(waBtnLabel) + "</span></button>" +
      "</footer>" +
    "</div>";

    el.innerHTML = html;
  }

  function openConfirm(spec) {
    if (!flagOn()) return false;
    spec = spec || {};
    LAST_FOCUS = D && D.activeElement;
    var mode = spec.defaultMode === "colleague" ? "colleague" : "patient";
    S = {
      mode: mode,
      docTitle: spec.docTitle || "Clinical sheet",
      doctorName: spec.doctorName != null ? spec.doctorName : defaultDoctorName(),
      clinicName: spec.clinicName != null ? spec.clinicName : defaultClinicName(),
      patientName: spec.patientName || "",
      patientPhone: spec.patientPhone || "",
      phone: mode === "patient" ? (spec.patientPhone || "") : "",
      format: spec.defaultFormat === "jpeg" ? "jpeg" : "pdf",
      canPdf: spec.canPdf !== false,
      canImage: !!spec.canImage,
      summaryText: spec.summaryText || "",
      docPreview: spec.docPreview || "",
      payload: spec.payload || null,
      onSendFile: typeof spec.onSendFile === "function" ? spec.onSendFile : null,
      busy: false
    };
    var el = sheetEl();
    if (!el) return false;
    el.classList.add("on");
    render();
    var closeBtn = el.querySelector(".wa-close");
    if (closeBtn) { try { closeBtn.focus(); } catch (e) {} }
    return true;
  }

  function close() {
    var el = D && D.getElementById("smdWaShare");
    if (el) el.classList.remove("on");
    S = null;
    if (LAST_FOCUS && LAST_FOCUS.focus) { try { LAST_FOCUS.focus(); } catch (e) {} }
    LAST_FOCUS = null;
  }

  function openWaLink(url) {
    try {
      var w = G.open(url, "_blank", "noopener");
      if (w) return true;
    } catch (e) {}
    try { G.location.href = url; return true; } catch (e2) {}
    return false;
  }

  function openUrlFallback(dataURL, filename) {
    try {
      if (D && D.createElement && D.body) {
        var a = D.createElement("a");
        a.href = dataURL;
        a.download = filename;
        D.body.appendChild(a);
        a.click();
        a.remove();
        return true;
      }
    } catch (e) {}
    return false;
  }

  function shareFileOrText(opts) {
    opts = opts || {};
    var C = G.Capacitor, P = (C && C.Plugins) || {};
    var native = false;
    try { native = !!(C && (C.isNativePlatform ? C.isNativePlatform() : C.isNative)); } catch (e) {}
    if (native && P.Share && P.Share.share) {
      try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e0) {}
      return P.Share.share({
        title: opts.title || "StewardMD",
        text: opts.text || "",
        url: opts.url || undefined,
        files: opts.files || undefined,
        dialogTitle: opts.dialogTitle || "Send on WhatsApp"
      });
    }
    if (G.navigator && G.navigator.share) {
      try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e0) {}
      return G.navigator.share({ title: opts.title || "StewardMD", text: opts.text || "" });
    }
    return Promise.resolve();
  }

  function shareDataUrl(dataURL, filename, opts) {
    opts = opts || {};
    var C = G.Capacitor, P = (C && C.Plugins) || {};
    var native = false;
    try { native = !!(C && (C.isNativePlatform ? C.isNativePlatform() : C.isNative)); } catch (e) {}
    if (native && P.Filesystem && P.Filesystem.writeFile && P.Share && P.Share.share) {
      var b64 = String(dataURL || "").split(",")[1] || "";
      return P.Filesystem.writeFile({ path: filename, data: b64, directory: "CACHE" })
        .then(function (w) {
          if (P.Filesystem.getUri) {
            return P.Filesystem.getUri({ path: filename, directory: "CACHE" }).catch(function () { return w; });
          }
          return w;
        })
        .then(function (res) {
          var uri = (res && res.uri) || "";
          try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e0) {}
          return P.Share.share({
            title: opts.title || "StewardMD",
            text: opts.text || "",
            url: uri || undefined,
            files: uri ? [uri] : undefined,
            dialogTitle: opts.dialogTitle || "Send on WhatsApp"
          });
        });
    }
    openUrlFallback(dataURL, filename);
    if (G.navigator && G.navigator.share) {
      try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e0) {}
      return G.navigator.share({ title: opts.title || "StewardMD", text: opts.text || "" }).catch(function () {});
    }
    return Promise.resolve();
  }

  function jsPdfDataUrlFromHtml(html) {
    if (!(G.SMD_PDF && G.SMD_PDF.ensurePdfEngine && D && D.createElement && D.body)) {
      return Promise.reject(new Error("pdf-engine-unavailable"));
    }
    return G.SMD_PDF.ensurePdfEngine().then(function (engines) {
      var H = engines.H, JS = engines.JS;
      var s = String(html == null ? "" : html);
      var style = (s.match(/<style[\s\S]*?<\/style>/gi) || [""]).join("\n");
      var bodyInner = (s.match(/<body[^>]*>([\s\S]*?)<\/body>/i) || [null, s])[1];
      var host = D.createElement("div");
      host.style.cssText = "position:fixed;left:-9999px;top:0;width:794px;background:#fff;z-index:-1;color:#14202b";
      host.innerHTML = style + '<div class="smd-pdf-container" style="padding:16px 20px;box-sizing:border-box;width:794px;background:#fff">' + bodyInner + "</div>";
      D.body.appendChild(host);
      var container = host.querySelector(".smd-pdf-container") || host;
      return H(container, { scale: 2, backgroundColor: "#ffffff", useCORS: true }).then(function (canvas) {
        try { host.remove(); } catch (e) {}
        var pdf = new JS({ unit: "pt", format: (G.SMD_PDF_HTML && G.SMD_PDF_HTML._pageFormat) ? G.SMD_PDF_HTML._pageFormat(s) : "a4" });
        var pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight();
        var imgW = pw, imgH = canvas.height * (pw / Math.max(1, canvas.width));
        var img = canvas.toDataURL("image/jpeg", 0.95);
        var y = 0, guard = 0;
        while (guard++ < 40) {
          if (guard > 1) pdf.addPage();
          pdf.addImage(img, "JPEG", 0, -y, imgW, imgH);
          y += ph;
          if (y >= imgH - 1) break;
        }
        return pdf.output("datauristring");
      }, function (err) {
        try { host.remove(); } catch (e) {}
        throw err;
      });
    });
  }

  function shareHtmlPdf(html, filename, opts) {
    opts = opts || {};
    var safeName = String(filename || "stewardmd-sheet").replace(/[^\w.-]+/g, "-").replace(/\.pdf$/i, "");
    var C = G.Capacitor, P = (C && C.Plugins) || {};
    var native = false;
    try { native = !!(C && (C.isNativePlatform ? C.isNativePlatform() : C.isNative)); } catch (e) {}

    function fallbackHtmlOrPrint() {
      if (native && P.Filesystem && P.Filesystem.writeFile && P.Share && P.Share.share) {
        var hName = safeName + ".html";
        return P.Filesystem.writeFile({ path: hName, data: String(html || ""), directory: "CACHE", encoding: "utf8" })
          .then(function (w) {
            if (P.Filesystem.getUri) {
              return P.Filesystem.getUri({ path: hName, directory: "CACHE" }).catch(function () { return w; });
            }
            return w;
          })
          .then(function (res) {
            var uri = (res && res.uri) || "";
            try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e0) {}
            return P.Share.share({
              title: opts.title || "StewardMD",
              text: opts.text || "",
              url: uri || undefined,
              files: uri ? [uri] : undefined,
              dialogTitle: opts.dialogTitle || "Send on WhatsApp"
            });
          });
      }
      try {
        if (D && D.createElement && D.body) {
          var f = D.createElement("iframe");
          f.setAttribute("aria-hidden", "true");
          f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
          D.body.appendChild(f);
          var doc = f.contentWindow.document;
          doc.open(); doc.write(String(html || "")); doc.close();
          setTimeout(function () {
            try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) {}
            setTimeout(function () { try { f.remove(); } catch (e) {} }, 1500);
          }, 300);
        }
      } catch (e) {}
      return shareFileOrText({ title: opts.title, text: opts.text });
    }

    var rustP = (G.SMD_RUST_PDF_FROM_HTML && G.SMD_PDF_B64)
      ? G.SMD_RUST_PDF_FROM_HTML(html, opts.title || "StewardMD").catch(function () { return null; })
      : Promise.resolve(null);

    return rustP.then(function (bytes) {
      if (bytes && G.SMD_PDF_B64) {
        return shareDataUrl("data:application/pdf;base64," + G.SMD_PDF_B64(bytes), safeName + ".pdf", opts);
      }
      if (native && P.VisionOcr && P.VisionOcr.htmlToPdf && P.Share && P.Share.share) {
        return P.VisionOcr.htmlToPdf({ html: String(html || ""), filename: safeName }).then(function (res) {
          var uri = res && (res.uri || res.path);
          if (!uri) throw new Error("no-pdf");
          try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e0) {}
          return P.Share.share({
            title: opts.title || "StewardMD",
            text: opts.text || "",
            url: uri,
            files: [uri],
            dialogTitle: opts.dialogTitle || "Send on WhatsApp"
          });
        }).catch(function () {
          return jsPdfDataUrlFromHtml(html).then(function (du) {
            return shareDataUrl(du, safeName + ".pdf", opts);
          }).catch(fallbackHtmlOrPrint);
        });
      }
      return jsPdfDataUrlFromHtml(html).then(function (du) {
        return shareDataUrl(du, safeName + ".pdf", opts);
      }).catch(fallbackHtmlOrPrint);
    });
  }

  function triggerShareSheet() {
    if (!S || S.busy) return;
    var msg = currentMessage();
    var ctx = {
      mode: S.mode,
      format: S.format,
      text: msg.text,
      includeFooter: footerOn(),
      deidentified: S.mode === "colleague",
      deidentifiedPayload: S.mode === "colleague" && CORE && S.payload
        ? CORE.deidentifyPayload(S.payload, { patientName: S.patientName })
        : S.payload
    };
    if (S.onSendFile) {
      S.busy = true;
      render();
      Promise.resolve()
        .then(function () { return S.onSendFile(ctx); })
        .then(function () {
          if (S) { S.busy = false; close(); }
        }, function () {
          if (S) { S.busy = false; render(); }
          toast("Could not prepare the document. Try again.");
        });
      return;
    }
    shareFileOrText({ title: S.docTitle, text: msg.text }).then(close, function () {});
  }

  function triggerWaChat() {
    if (!S || !CORE) return;
    var ps = phoneStatus();
    if (!ps.ok) {
      toast(ps.error || "Enter a valid 10-digit Indian mobile number.");
      return;
    }
    var built = CORE.buildWaUrl({
      phone: S.phone,
      mode: S.mode,
      docTitle: S.docTitle,
      doctorName: S.doctorName,
      clinicName: S.clinicName,
      includeFooter: footerOn()
    });
    if (!built.ok) {
      toast(built.error);
      return;
    }
    openWaLink(built.url);
    close();
  }

  function onClick(e) {
    var el = D && D.getElementById("smdWaShare");
    if (!el || !el.classList.contains("on")) return;
    if (e.target === el) { close(); return; }
    var b = e.target && e.target.closest && e.target.closest("[data-wa-act]");
    if (!b || !el.contains(b)) return;
    var act = b.getAttribute("data-wa-act");
    if (act === "close") { close(); return; }
    if (act === "mode:patient" && S) {
      S.mode = "patient";
      S.phone = S.patientPhone || "";
      render();
      return;
    }
    if (act === "mode:colleague" && S) {
      S.mode = "colleague";
      S.phone = "";
      render();
      return;
    }
    if (act === "fmt:pdf" && S) { S.format = "pdf"; render(); return; }
    if (act === "fmt:jpeg" && S) { S.format = "jpeg"; render(); return; }
    if (act === "send-share") { triggerShareSheet(); return; }
    if (act === "send-wa") { triggerWaChat(); return; }
  }

  function onInput(e) {
    var inp = e.target;
    if (!inp || inp.id !== "waPhoneInp" || !S) return;
    S.phone = inp.value;
    // Update only hint/button state without stealing focus or cursor position.
    var el = D.getElementById("smdWaShare");
    if (!el) return;
    var ps = phoneStatus();
    var msgBox = inp.parentNode.querySelector(".wa-hint, .wa-err");
    if (msgBox) {
      msgBox.className = ps.empty || ps.ok ? "wa-hint" : "wa-err";
      msgBox.textContent = ps.empty
        ? "Leave blank to pick a contact in the share sheet, or enter a 10-digit Indian mobile number to open wa.me directly."
        : (ps.ok ? "Normalised to " + ps.res.e164 : ps.error);
    }
    var waBtn = el.querySelector('[data-wa-act="send-wa"]');
    if (waBtn) {
      waBtn.disabled = !ps.ok || S.busy;
      var sp = waBtn.querySelector("span:last-child");
      if (sp) sp.textContent = ps.ok ? ("Open WhatsApp chat (" + ps.res.formatted + ")") : "Open WhatsApp chat (+91)";
    }
  }

  function onKeyDown(e) {
    if (e.key === "Escape" && S) {
      e.preventDefault();
      close();
    }
  }

  if (D && D.addEventListener && !G.__smdWaShareWired) {
    G.__smdWaShareWired = true;
    D.addEventListener("click", onClick, false);
    D.addEventListener("input", onInput, false);
    D.addEventListener("keydown", onKeyDown, false);
  }

  /* ── Settings toggle ('Sent via StewardMD' footer line) ─────────────────── */
  function settingsHTML() {
    if (!flagOn()) return "";
    var on = footerOn();
    return '<div class="sbr-tg" data-washare-set>' +
      '<div class="sbr-tg-l">' +
        '<span class="sbr-tg-t">WhatsApp footer signature</span>' +
        '<span class="sbr-tg-s" data-washare-st>' + (on ? "On. Adds a small 'Sent via StewardMD' line in the footer." : "Off. No StewardMD footer line is added when sharing.") + "</span>" +
      "</div>" +
      '<button class="sbr-sw' + (on ? " on" : "") + '" data-washare-sw type="button" role="switch" aria-checked="' + on + '" aria-label="WhatsApp footer signature"><span></span></button>' +
    "</div>";
  }

  function wireSettings(rootEl) {
    var box = rootEl && rootEl.querySelector("[data-washare-set]");
    if (!box) return;
    var sw = box.querySelector("[data-washare-sw]");
    var st = box.querySelector("[data-washare-st]");
    if (!sw) return;
    sw.addEventListener("click", function () {
      var next = !footerOn();
      if (FLAGS && FLAGS.set) FLAGS.set("smd_wa_share_footer", next);
      sw.classList.toggle("on", next);
      sw.setAttribute("aria-checked", String(next));
      if (st) st.textContent = next ? "On. Adds a small 'Sent via StewardMD' line in the footer." : "Off. No StewardMD footer line is added when sharing.";
    });
  }

  var API = {
    on: flagOn,
    footerOn: footerOn,
    openConfirm: openConfirm,
    close: close,
    shareFileOrText: shareFileOrText,
    shareDataUrl: shareDataUrl,
    shareHtmlPdf: shareHtmlPdf,
    settingsHTML: settingsHTML,
    wireSettings: wireSettings,
    _state: function () { return S; }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  G.SMD_WA_SHARE = API;
})(typeof window !== "undefined" ? window : globalThis);
