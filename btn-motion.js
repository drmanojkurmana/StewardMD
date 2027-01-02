/* StewardMD Semantic Button Motion (btn-motion.js) -> window.SMD_BTN_MOTION.
 * ES5 only, buildless, GPU-composited (transform + opacity ONLY, zero inline style mutation).
 * Automatically gives Save, Send, Verify, Download, Upload, Copy, Delete, Search, Ask MaiK / AI,
 * Add/Run, and standard action buttons distinct animations denoting their function on tap/click.
 * Pure classifyButton helper loads under Node for unit tests.
 */
(function (G) {
  "use strict";

  var ACTION_KINDS = [
    "send", "save", "verify", "download", "upload",
    "copy", "delete", "search", "ai", "add", "tap"
  ];

  function attr(el, name) {
    try { return (el && el.getAttribute) ? (el.getAttribute(name) || "") : ""; } catch (e) { return ""; }
  }

  function hasClass(el, cls) {
    var c = el && el.className;
    if (!c) return false;
    var s = typeof c === "string" ? c : (c.baseVal != null ? String(c.baseVal) : "");
    return (" " + s + " ").indexOf(" " + cls + " ") >= 0;
  }

  function classifyButton(el) {
    if (!el) return "tap";
    var explicit = String(attr(el, "data-smd-fx") || "").toLowerCase();
    if (explicit && ACTION_KINDS.indexOf(explicit) >= 0) return explicit;

    if (hasClass(el, "rmd-icon-danger") || hasClass(el, "rmd-btn-bad") || hasClass(el, "btn-danger") ||
        attr(el, "data-rmd-delete") !== "" ||
        attr(el, "data-rmd-sync-action") === "discard" ||
        attr(el, "data-rmd-sync-action") === "confirm-discard") {
      return "delete";
    }
    if (attr(el, "data-rmd-sync-action") === "drain") return "send";
    if (attr(el, "data-rmd-verify") !== "" || attr(el, "data-find-verify") !== "") return "verify";
    if (attr(el, "data-rmd-ai") === "ask" || attr(el, "data-rmd") === "full-draft-po" ||
        attr(el, "data-rmd") === "po-start" || attr(el, "data-find-extract-pdf") !== "") {
      return "ai";
    }
    if (attr(el, "data-rmd") === "proto-xlsx-template" || attr(el, "data-rmd") === "proto-docx" ||
        attr(el, "data-rmd") === "proto-pdf" || attr(el, "data-rmd") === "proto-csv-template" ||
        attr(el, "data-rmd") === "proto-prospero") {
      return "download";
    }
    if (attr(el, "data-find-upload") !== "" || attr(el, "data-rmd") === "extract-upload-pdf") return "upload";

    var text = ((attr(el, "aria-label") || el.textContent || "") + " " + (attr(el, "title") || ""))
      .replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    if (text.length > 90) text = text.slice(0, 90);
    var low = text.toLowerCase();
    if (!low) return "tap";

    if (/\b(delete|discard|remove|clear all|reset|erase)\b/.test(low)) return "delete";
    if (/\b(send|submit|publish|dispatch|confirm & submit|post)\b/.test(low)) return "send";
    if (/\b(save|lock|store|keep local|accept server)\b/.test(low)) return "save";
    if (/\b(verify|numbers match|approve|accept|confirm|mark.*final)\b/.test(low)) return "verify";
    if (/\b(download|export|excel|\.xlsx|\.pdf|\.docx|\.csv|print|prospero)\b/.test(low)) return "download";
    if (/\b(upload|attach|import|drop file|browse)\b/.test(low)) return "upload";
    if (/\b(copy|duplicate|share|citation)\b/.test(low)) return "copy";
    if (/\b(ask maik|draft|extract|humanize|polish|refine|convert|make my journal|suggest|write.*for)\b/.test(low)) return "ai";
    if (/\b(search|find|read study|rstudy|refresh|retry|try again|re-run)\b/.test(low)) return "search";
    if (/\b(add|new|create|start|run|play|continue|next|open)\b/.test(low)) return "add";
    return "tap";
  }

  var PURE = { classifyButton: classifyButton, ACTION_KINDS: ACTION_KINDS };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) {
    module.exports = PURE;
    return;
  }
  if (!G || !G.document) return;

  var D = G.document;

  function enabled() {
    try {
      if (G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
      if (G.localStorage && G.localStorage.getItem("smd_btn_motion") === "0") return false;
    } catch (e) {}
    return true;
  }

  function injectCss() {
    if (!D || !D.head || (D.getElementById && D.getElementById("smdBtnMotionCss"))) return;
    var s = D.createElement("style");
    s.id = "smdBtnMotionCss";
    s.textContent = [
      "/* StewardMD Semantic Button Animations (GPU transform/opacity only) */",
      ".smd-fx-active { position: relative; overflow: hidden; will-change: transform; }",
      ".smd-fx-active > svg { transition: transform 200ms cubic-bezier(0.23, 1, 0.32, 1); }",

      /* SEND: buoyant launch spring + flying streak across top-right */
      ".smd-fx-send { animation: smdFxSend 260ms cubic-bezier(0.23, 1, 0.32, 1) 1; }",
      ".smd-fx-send > svg { transform: translate(3px, -3px) scale(1.08); }",
      ".smd-fx-send::after { content: ''; position: absolute; left: -20%; top: 55%; width: 42%; height: 2px; border-radius: 999px; background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.85)); pointer-events: none; animation: smdFxSendTrail 260ms cubic-bezier(0.23, 1, 0.32, 1) forwards; }",
      "@keyframes smdFxSend { 0% { transform: scale(0.95); } 45% { transform: translate(2px, -2px) scale(1.008); } 100% { transform: translate(0, 0) scale(1); } }",
      "@keyframes smdFxSendTrail { 0% { opacity: 0; transform: translate(-10px, 8px) rotate(-18deg) scaleX(0.5); } 35% { opacity: 0.95; } 100% { opacity: 0; transform: translate(220%, -26px) rotate(-18deg) scaleX(1.25); } }",

      /* SAVE: firm lock-in seat + crisp confirmation sweep */
      ".smd-fx-save { animation: smdFxSave 240ms cubic-bezier(0.23, 1, 0.32, 1) 1; }",
      ".smd-fx-save::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: radial-gradient(circle at 50% 50%, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0) 70%); pointer-events: none; animation: smdFxSaveFlash 240ms cubic-bezier(0.23, 1, 0.32, 1) forwards; }",
      "@keyframes smdFxSave { 0% { transform: scale(0.94); } 50% { transform: scale(1.01); } 100% { transform: scale(1); } }",
      "@keyframes smdFxSaveFlash { 0% { opacity: 0; transform: scale(0.45); } 40% { opacity: 0.9; } 100% { opacity: 0; transform: scale(1.35); } }",

      /* VERIFY: confident stamp-in pop + radial confirmation ring */
      ".smd-fx-verify { animation: smdFxVerify 240ms cubic-bezier(0.23, 1, 0.32, 1) 1; }",
      ".smd-fx-verify::after { content: ''; position: absolute; inset: 2px; border-radius: inherit; border: 2px solid currentColor; opacity: 0; pointer-events: none; animation: smdFxVerifyRing 260ms cubic-bezier(0.23, 1, 0.32, 1) forwards; }",
      "@keyframes smdFxVerify { 0% { transform: scale(0.94); } 48% { transform: scale(1.015); } 100% { transform: scale(1); } }",
      "@keyframes smdFxVerifyRing { 0% { opacity: 0.55; transform: scale(0.86); } 100% { opacity: 0; transform: scale(1.12); } }",

      /* DOWNLOAD: downward drop bounce + top-to-bottom transfer sweep */
      ".smd-fx-download { animation: smdFxDownload 260ms cubic-bezier(0.23, 1, 0.32, 1) 1; }",
      ".smd-fx-download > svg { transform: translateY(3px); }",
      ".smd-fx-download::after { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 60%; background: linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.34) 55%, rgba(255,255,255,0) 100%); pointer-events: none; animation: smdFxDropSweep 260ms cubic-bezier(0.23, 1, 0.32, 1) forwards; }",
      "@keyframes smdFxDownload { 0% { transform: translateY(0) scale(0.97); } 45% { transform: translateY(3px) scale(0.99); } 100% { transform: translateY(0) scale(1); } }",
      "@keyframes smdFxDropSweep { 0% { opacity: 0; transform: translateY(-100%); } 35% { opacity: 0.9; } 100% { opacity: 0; transform: translateY(180%); } }",

      /* UPLOAD: upward lift bounce + bottom-to-top transfer sweep */
      ".smd-fx-upload { animation: smdFxUpload 260ms cubic-bezier(0.23, 1, 0.32, 1) 1; }",
      ".smd-fx-upload > svg { transform: translateY(-3px); }",
      ".smd-fx-upload::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 60%; background: linear-gradient(0deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.36) 55%, rgba(255,255,255,0) 100%); pointer-events: none; animation: smdFxLiftSweep 260ms cubic-bezier(0.23, 1, 0.32, 1) forwards; }",
      "@keyframes smdFxUpload { 0% { transform: translateY(0) scale(0.97); } 45% { transform: translateY(-3px) scale(1.01); } 100% { transform: translateY(0) scale(1); } }",
      "@keyframes smdFxLiftSweep { 0% { opacity: 0; transform: translateY(100%); } 35% { opacity: 0.9; } 100% { opacity: 0; transform: translateY(-180%); } }",

      /* COPY: crisp glint sweep + clone pop */
      ".smd-fx-copy { animation: smdFxCopy 240ms cubic-bezier(0.23, 1, 0.32, 1) 1; }",
      ".smd-fx-copy::after { content: ''; position: absolute; top: 0; bottom: 0; left: -35%; width: 35%; background: linear-gradient(105deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.42) 50%, rgba(255,255,255,0) 100%); pointer-events: none; animation: smdFxShimmerBeam 240ms cubic-bezier(0.23, 1, 0.32, 1) forwards; }",
      "@keyframes smdFxCopy { 0% { transform: scale(0.94); } 55% { transform: scale(1.01); } 100% { transform: scale(1); } }",

      /* DELETE / DISCARD: damped caution micro-shake */
      ".smd-fx-delete { animation: smdFxDelete 240ms cubic-bezier(0.23, 1, 0.32, 1) 1; }",
      "@keyframes smdFxDelete { 0% { transform: translateX(0); } 22% { transform: translateX(-3px); } 48% { transform: translateX(3px); } 72% { transform: translateX(-1.5px); } 100% { transform: translateX(0); } }",

      /* SEARCH / FIND: focused pulse ring + icon scale */
      ".smd-fx-search { animation: smdFxSearch 220ms cubic-bezier(0.23, 1, 0.32, 1) 1; }",
      ".smd-fx-search > svg { transform: scale(1.12); }",
      ".smd-fx-search::after { content: ''; position: absolute; inset: 0; border-radius: inherit; border: 1.5px solid currentColor; opacity: 0; pointer-events: none; animation: smdFxVerifyRing 220ms cubic-bezier(0.23, 1, 0.32, 1) forwards; }",
      "@keyframes smdFxSearch { 0% { transform: scale(0.96); } 50% { transform: scale(1.008); } 100% { transform: scale(1); } }",

      /* AI / ASK MAIK / DRAFT / EXTRACT: diagonal iridescent specular beam */
      ".smd-fx-ai { animation: smdFxAi 220ms cubic-bezier(0.23, 1, 0.32, 1) 1; }",
      ".smd-fx-ai::after { content: ''; position: absolute; top: -15%; bottom: -15%; left: -45%; width: 45%; background: linear-gradient(110deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.48) 50%, rgba(255,255,255,0) 100%); pointer-events: none; animation: smdFxShimmerBeam 220ms cubic-bezier(0.23, 1, 0.32, 1) forwards; }",
      "@keyframes smdFxAi { 0% { transform: scale(0.95); } 48% { transform: scale(1.01); } 100% { transform: scale(1); } }",
      "@keyframes smdFxShimmerBeam { 0% { opacity: 0; transform: translateX(0); } 30% { opacity: 1; } 100% { opacity: 0; transform: translateX(340%); } }",

      /* ADD / CREATE / START / RUN: spring pop */
      ".smd-fx-add { animation: smdFxAdd 240ms cubic-bezier(0.23, 1, 0.32, 1) 1; }",
      ".smd-fx-add > svg { transform: scale(1.12) rotate(6deg); }",
      "@keyframes smdFxAdd { 0% { transform: scale(0.95); } 52% { transform: scale(1.01); } 100% { transform: scale(1); } }",

      /* TAP: fast universal spring press */
      ".smd-fx-tap { animation: smdFxTap 160ms cubic-bezier(0.23, 1, 0.32, 1) 1; }",
      "@keyframes smdFxTap { 0% { transform: scale(0.965); } 100% { transform: scale(1); } }",

      "@media (prefers-reduced-motion: reduce) { .smd-fx-active, .smd-fx-active::after, .smd-fx-active > svg { animation: none !important; transition: none !important; transform: none !important; } }"
    ].join("\n");
    D.head.appendChild(s);
  }

  var ALL_FX_CLASSES = [
    "smd-fx-active", "smd-fx-send", "smd-fx-save", "smd-fx-verify",
    "smd-fx-download", "smd-fx-upload", "smd-fx-copy", "smd-fx-delete",
    "smd-fx-search", "smd-fx-ai", "smd-fx-add", "smd-fx-tap"
  ];

  function clearFx(el) {
    if (!el || !el.classList) return;
    for (var i = 0; i < ALL_FX_CLASSES.length; i++) el.classList.remove(ALL_FX_CLASSES[i]);
    if (el.__smdFxTimer) {
      try { G.clearTimeout(el.__smdFxTimer); } catch (e) {}
      el.__smdFxTimer = null;
    }
  }

  function trigger(el, explicitKind) {
    if (!el || !el.classList || !enabled()) return null;
    if (el.disabled || attr(el, "aria-disabled") === "true" || attr(el, "data-no-motion") !== "") return null;
    injectCss();
    var kind = explicitKind || classifyButton(el);
    /* Premium-transitions audit: emergency/CodeBlue/ICU-crit actions get crisp tap only,
       never buoyant send/verify/ai overshoot or sheen. */
    if (!explicitKind && el.closest && el.closest("#cblRoot,.tcl-em,.tcl-sos,.tcl-card,.icu-alert.crit,#wsq-alert")) kind = "tap";
    clearFx(el);
    try { void el.offsetWidth; } catch (e) {}
    el.classList.add("smd-fx-active");
    el.classList.add("smd-fx-" + kind);
    el.__smdFxTimer = G.setTimeout(function () { clearFx(el); }, 400);
    return kind;
  }

  var TARGET_SEL = "button,a.rmd-btn,[role='button'],.v3-primary,.v4-action,.rnav-qa-btn,.smdt-b,.icu-btn";

  function handleActivate(target) {
    if (!target || !target.closest) return;
    var btn = target.closest(TARGET_SEL);
    if (!btn) return;
    var r = btn.getBoundingClientRect ? btn.getBoundingClientRect() : null;
    if (r && r.width > (G.innerWidth || 1200) * 0.94 && r.height > (G.innerHeight || 900) * 0.45) return;
    var kind = trigger(btn);
    if (kind && (kind === "copy" || kind === "verify") && G.SMD_HAPTICS && typeof G.SMD_HAPTICS.action === "function") {
      try { G.SMD_HAPTICS.action(kind); } catch (e) {}
    }
  }

  if (D.addEventListener && !G.__smdBtnMotionBound) {
    G.__smdBtnMotionBound = true;
    D.addEventListener("click", function (ev) {
      handleActivate(ev && ev.target);
    }, true);
    D.addEventListener("keydown", function (ev) {
      if (!ev || (ev.key !== "Enter" && ev.key !== " " && ev.key !== "Spacebar")) return;
      handleActivate(ev.target);
    }, true);
  }

  G.SMD_BTN_MOTION = {
    classifyButton: classifyButton,
    trigger: trigger,
    clear: clearFx,
    enabled: enabled,
    ACTION_KINDS: ACTION_KINDS
  };
})(typeof window !== "undefined" ? window : globalThis);
