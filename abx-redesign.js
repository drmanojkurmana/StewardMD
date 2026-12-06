/* ============================================================================
   StewardMD — Antibiotic Decision Engine · design-handoff CHROME layer
   ----------------------------------------------------------------------------
   ADDITIVE, presentation-only. Touches ZERO engine logic / compute / ids that
   logic depends on. It only:
     • swaps the emoji in the system boxes for Material Symbols Rounded icons
       (the self-hosted `.rds-icon` font already shipped in redesign-system.css),
     • adds the "Tap to open" / "N selected" caption line to each system box,
     • injects the ICMR "Hospital policy" banner at the top of the wizard,
     • marks the Simple/Advanced toggle so CSS can render it as a segmented pill.
   All work is idempotent (data-abx-* guards) and re-applied on DOM changes so it
   survives the wizard's own re-renders. Gated by the html.abx-ui flag.
   Every clinical string / finding / id / handler is left exactly as the app made it.
   ============================================================================ */
(function () {
  "use strict";
  if (!document.documentElement.classList.contains("abx-ui")) return;

  // system-label (lower-cased) → Material Symbols Rounded glyph name.
  // Mirrors the handoff prototype's FIELD_GROUPS icons; matched by substring so
  // it survives the app's own label wording without touching any data.
  var SYS_ICON = [
    [/respir|pulmon|lung/, "respiratory_rate"],
    [/renal|urinary|genitourin|kidney/, "water_drop"],
    [/abdom|gi|hepat|gastro|liver|biliary/, "gastroenterology"],
    [/skin|soft ?tissue|haem|derma|rheum/, "dermatology"],
    [/neuro|cns|central nervous|meningi/, "neurology"],
    [/systemic|unclear|sepsis|oncolog|febrile|fuo/, "bloodtype"],
    [/cardi|vascular|endocard/, "cardiology"],
    [/tropical|malaria|dengue|fever/, "thermostat"],
    [/endocrine|metabol|dka|thyroid/, "endocrinology"],
    [/tox|poison|overdose|general/, "medication"],
    [/vital|general/, "monitor_heart"],
    [/clinical course|iv.?po/, "sync_alt"],
    [/mdr|resist|risk/, "coronavirus"],
    [/lab|science/, "science"]
  ];
  function iconFor(label) {
    var s = (label || "").toLowerCase();
    for (var i = 0; i < SYS_ICON.length; i++) if (SYS_ICON[i][0].test(s)) return SYS_ICON[i][1];
    return "check_indeterminate_small";
  }
  function msIcon(name) {
    var sp = document.createElement("span");
    sp.className = "rds-icon abx-ms";
    sp.setAttribute("aria-hidden", "true");
    sp.textContent = name;
    return sp;
  }

  // ---- system boxes: swap emoji glyph → Material Symbols + add caption -------
  function enhanceSystemBoxes(scope) {
    (scope || document).querySelectorAll(".system-picker-btn").forEach(function (btn) {
      if (btn.getAttribute("data-abx-box") === "1") return;
      var iconEl = btn.querySelector(".system-picker-icon");
      var labelEl = btn.querySelector("span:not(.system-picker-icon)");
      var label = labelEl ? labelEl.textContent : (btn.textContent || "");
      if (iconEl) {
        iconEl.textContent = "";
        iconEl.appendChild(msIcon(iconFor(label)));
      }
      // "Tap to open" caption, matching the handoff (documentation only).
      if (labelEl && !btn.querySelector(".abx-sys-cap")) {
        var cap = document.createElement("span");
        cap.className = "abx-sys-cap";
        cap.setAttribute("aria-hidden", "true");
        cap.textContent = "Tap to open";
        labelEl.insertAdjacentElement("afterend", cap);
      }
      btn.setAttribute("data-abx-box", "1");
    });
  }

  // ---- ICMR "Hospital policy" banner (static, informational) ----------------
  // Policy-only now; the MARINAM UI switch lives up in the mode row (ensureModeSeg).
  function bannerNode() {
    var b = document.createElement("div");
    b.className = "abx-policy-banner abx-policy-foot";
    b.setAttribute("data-abx-banner", "1");
    b.innerHTML =
      '<span class="rds-icon abx-ms" aria-hidden="true">policy</span>' +
      '<div class="abx-policy-txt"><b>Hospital policy</b> · ICMR (National) · AMRSN 2024 ' +
      '<span class="abx-policy-rec">· Recommended</span></div>' +
      '<span class="abx-policy-pill">Educational aid</span>';
    return b;
  }
  function ensureBanner(host) {
    if (!host || host.querySelector(":scope > .abx-policy-banner")) return;
    // FOOTER placement: append at the very bottom of the form (matches the MARINAM wizard).
    host.appendChild(bannerNode());
  }
  // MARINAM UI on/off switch — kept near the top mode controls, not in the footer policy bar.
  function uiSwitchNode() {
    var s = document.createElement("button");
    s.type = "button"; s.className = "abx-uisw"; s.setAttribute("role", "switch");
    s.setAttribute("aria-checked", "false"); s.setAttribute("data-abx-tomarinam", "1");
    s.setAttribute("aria-label", "MARINAM UI off — tap to switch on");
    s.innerHTML = '<span class="abx-uisw-lbl">MARINAM UI</span><span class="abx-uisw-track"><span class="abx-uisw-knob"></span></span>';
    return s;
  }
  function enhanceBanners() {
    var ic = document.getElementById("inputCard");
    if (ic && ic.offsetParent !== null) ensureBanner(ic);
    var si = document.getElementById("simpleInputArea");
    if (si && si.offsetParent !== null) ensureBanner(si);
  }

  // ---- mark the Simple/Advanced toggle so CSS can style it as a segment ------
  function markToggle() {
    var t = document.getElementById("modeSwitchBtn") || document.getElementById("modeSwitchRow");
    if (t) t.setAttribute("data-abx-seg", "1");
  }

  // classic mode = advanced when #inputCard is the visible one, else simple.
  function classicMode() {
    var ic = document.getElementById("inputCard");
    return (ic && getComputedStyle(ic).display !== "none") ? "advanced" : "simple";
  }
  // Inject a Simple|Advanced SEGMENTED control (matching the MARINAM wizard) into
  // the classic mode row, hide the original label+button, and drive the app's real
  // mode switch (#modeSwitchBtn toggles + clears findings — same as before).
  function ensureModeSeg() {
    var row = document.getElementById("modeSwitchRow");
    if (!row || !document.getElementById("modeSwitchBtn")) return;
    var seg = row.querySelector(".abx-modeseg");
    if (!seg) {
      seg = document.createElement("div"); seg.className = "abx-modeseg"; seg.setAttribute("role", "tablist"); seg.setAttribute("aria-label", "Mode");
      seg.innerHTML =
        '<button type="button" class="abx-modeseg-b" data-abx-mode="simple" role="tab"><span class="rds-icon abx-ms" aria-hidden="true">bolt</span>Simple</button>' +
        '<button type="button" class="abx-modeseg-b" data-abx-mode="advanced" role="tab"><span class="rds-icon abx-ms" aria-hidden="true">tune</span>Advanced</button>';
      row.insertBefore(seg, row.firstChild);
      row.setAttribute("data-abx-modeseg", "1"); // CSS hides the original label + button
    }
    // BUG-08: MARINAM UI toggle removed — MARINAM is the only UI, so the classic-side switch
    // is no longer appended (uiSwitchNode kept but unused).
    var cur = classicMode();
    seg.querySelectorAll(".abx-modeseg-b").forEach(function (b) {
      var on = b.getAttribute("data-abx-mode") === cur;
      b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  // ---- remove the creator credit from the Acknowledgements footer -----------
  // app.js renders the "Concept, content & development — Dr. …" credit; it's frozen,
  // so drop that whole ack-group (role + name + hover card) at runtime. Idempotent.
  // KEEP the creator credit: #ackCard is a hidden template consumed only by the About-box
  // Acknowledgements tab / sidebar sheet, so stripping the creator group here just hid
  // Dr. Manoj Kumar Kurmana from the acknowledgements (app.js's own credit screen is separate).
  // The creator belongs at the TOP of the acknowledgements, so leave #ackCard intact. No-op.
  function removeCreatorCredit() { /* intentionally does nothing — see note above */ }

  var raf = 0;
  function runAll() {
    try { enhanceSystemBoxes(document); enhanceBanners(); markToggle(); ensureModeSeg(); removeCreatorCredit(); } catch (e) {}
  }
  function schedule() {
    if (raf) return;
    raf = (window.requestAnimationFrame || setTimeout)(function () { raf = 0; runAll(); }, 60);
  }

    // Classic → MARINAM UI switch: set the pref and open the wizard overlay.
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-abx-tomarinam]");
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      try { localStorage.setItem("smd_abx_wizard", "1"); } catch (x) {}
      if (window.ABX_WIZARD && ABX_WIZARD.open) ABX_WIZARD.open();
    }, true);
    // Classic segmented Simple|Advanced → drive the app's real mode toggle.
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-abx-mode]");
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      if (b.getAttribute("data-abx-mode") === classicMode()) return; // already in that mode
      var sw = document.getElementById("modeSwitchBtn"); if (sw) sw.click(); // toggles + clears (app behavior)
      setTimeout(ensureModeSeg, 60);
    }, true);

  function boot() {
    runAll();
    // the wizard renders/re-renders dynamically (mode switch, step change) — keep applying.
    try {
      // FASTUP (smd_fastup / smd_fastup_abx): runAll forces a style and layout pass (offsetParent,
      // getComputedStyle), so re-run it only for changes inside the classic screen (.shell) or that add a
      // system picker button, not for every change anywhere in the app.
      var fast = !!(window.SMD_FASTUP && SMD_FASTUP.on("abx")), shell = null;
      var relevant = function (m) {
        if (!fast) return true;
        if (!shell || !shell.isConnected) shell = document.querySelector(".shell");
        if (shell && shell.contains(m.target)) return true;
        for (var j = 0; j < m.addedNodes.length; j++) {
          var n = m.addedNodes[j];
          if (n.nodeType === 1 && ((n.classList && n.classList.contains("system-picker-btn")) || (n.querySelector && n.querySelector(".system-picker-btn")))) return true;
        }
        return false;
      };
      var mo = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) if (muts[i].addedNodes && muts[i].addedNodes.length && relevant(muts[i])) { schedule(); return; }
      });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    [300, 900, 2000].forEach(function (d) { setTimeout(runAll, d); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
