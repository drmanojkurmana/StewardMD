/* StewardMD - ResearchMD CTRI screen.
 * ES5 IIFE. Registers SMD.screens.ctri and window.RMDCtri.
 * Clinical Trials Registry - India registration step.
 * No em or en dashes.
 */
(function (G) {
  "use strict";
  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  SMD.screens = SMD.screens || {};
  var KEY = "ctri";

  function esc(s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function labelFor(name) {
    var C = G.SMD_RESEARCH_CONTRACTS;
    var labels = {
      plan: "Plan",
      protocol: "Protocol",
      masterchart: "Master chart",
      manuscript: "Manuscript",
      checklist: "Checklist",
      ready: "Submit",
      casefile: "Case file",
      novelty: "Novelty",
      iec: "Ethics committee",
      pubconsent: "Consent for publication",
      images: "Images",
      ctri: "CTRI",
      randomise: "Randomise",
      consort: "CONSORT flow",
      backup: "Backup"
    };
    if (C && C.STEP_LABELS && C.STEP_LABELS[name]) return C.STEP_LABELS[name];
    return labels[name] || name;
  }

  function validateCtri(val) {
    var s = String(val == null ? "" : val).trim().toUpperCase();
    if (/^REF\/\d{4}\/\d{2}\/\d{6}$/.test(s)) {
      return { ok: false, number: s, message: "That is a CTRI submission reference, not your final registration number." };
    }
    if (!/^CTRI\/\d{4}\/\d{2}\/\d{6}$/.test(s)) {
      return { ok: false, number: s, message: "A CTRI number looks like CTRI/2026/05/012345." };
    }
    return { ok: true, number: s };
  }

  function ctriRegistered(projectId) {
    if (!projectId) return Promise.resolve(false);
    if (!G.RMDStore || !G.RMDStore.get) return Promise.resolve(false);
    return G.RMDStore.get(projectId, "ctri", "registration").then(function (rec) {
      if (!rec) return false;
      var num = rec.ctriNumber || rec.number || "";
      var res = validateCtri(num);
      return res.ok && rec.status === "registered";
    }).catch(function () {
      return false;
    });
  }

  function render(container, params) {
    if (!container) return;
    var proj = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
    var pid = (params && params.projectId) || (proj && (proj.serverId || proj.id)) || "default";
    var altPid = (proj && proj.serverId && proj.id && proj.id !== proj.serverId) ? (pid === proj.serverId ? proj.id : proj.serverId) : null;
    var journey = SMD.journeyFor ? SMD.journeyFor(proj) : [];
    var idx = -1;
    for (var i = 0; i < journey.length; i++) if (journey[i] === KEY) idx = i;
    var nextName = (idx >= 0 && idx + 1 < journey.length) ? journey[idx + 1] : "";
    var stepNo = idx >= 0 ? (idx + 1) : 1;
    var stepCount = journey.length || 1;
    var nextLabel = nextName ? labelFor(nextName) : "Randomise";

    // Initial synchronous render for fast paint and synchronous test harnesses
    renderContent(container, proj, pid, stepNo, stepCount, nextLabel, null, altPid);

    var storePromise = (G.RMDStore && G.RMDStore.get) ? G.RMDStore.get(pid, "ctri", "registration") : Promise.resolve(null);
    storePromise.then(function (saved) {
      if (!saved && altPid && G.RMDStore && G.RMDStore.get) {
        return G.RMDStore.get(altPid, "ctri", "registration");
      }
      return saved;
    }).then(function (saved) {
      if (saved) {
        renderContent(container, proj, pid, stepNo, stepCount, nextLabel, saved, altPid);
      }
    }).catch(function () {});
  }

  function injectCss() {
    var D = G.document;
    if (!D || D.getElementById("rmdCtriCss")) return;
    var s = D.createElement("style");
    s.id = "rmdCtriCss";
    s.textContent = [
      "#researchMD .rmd-ctri-screen { --rmd-sp-1: 6px; --rmd-sp-2: 10px; --rmd-sp-3: 14px; display: flex; flex-direction: column; gap: var(--rmd-sp-2); }",
      "#researchMD .rmd-ctri-screen .rmd-step-slim { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 8px 12px; margin: 0; border-radius: 12px; background: var(--rmd-acc-soft, #e4e9f8); border: 1px solid rgba(27, 65, 191, 0.18); font: 500 13px/1.3 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-ctri-screen .rmd-step-slim .rmd-next-line { margin: 0; font: 500 12px/1.3 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-ctri-screen .rmd-card { padding: 12px 14px; margin: 0; border-radius: 14px; }",
      "#researchMD .rmd-ctri-screen .rmd-compact-banner { margin: 0 0 10px; padding: 9px 12px; border-radius: 10px; font: 500 13px/1.35 var(--rmd-f); }",
      "#researchMD .rmd-ctri-screen .rmd-how { margin-top: 6px; font: 400 12.5px/1.4 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-ctri-screen .rmd-how summary { cursor: pointer; font-weight: 600; color: var(--rmd-acc); list-style: none; display: inline-flex; align-items: center; gap: 4px; }",
      "#researchMD .rmd-ctri-screen .rmd-how summary::-webkit-details-marker { display: none; }",
      "#researchMD .rmd-ctri-screen .rmd-how p { margin: 5px 0 0; color: var(--rmd-mut); }",
      "#researchMD .rmd-ctri-row2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }",
      "@media (max-width: 359px) { #researchMD .rmd-ctri-row2 { grid-template-columns: 1fr; } }",
      "#researchMD .rmd-ctri-screen .rmd-btn { min-height: 44px; border-radius: 999px; }",
      "#researchMD .rmd-ctri-screen input, #researchMD .rmd-ctri-screen select { min-height: 44px; width: 100%; box-sizing: border-box; border-radius: 10px; }"
    ].join("\n");
    D.head.appendChild(s);
  }

  function renderContent(container, proj, pid, stepNo, stepCount, nextLabel, saved, altPid) {
    injectCss();
    var h = [];
    var inputStyle = "width:100%; padding:8px 10px; background:var(--rmd-panel,#fffdf9); border:1px solid var(--rmd-line,#e5ddce); color:var(--rmd-ink,#111c44); border-radius:10px; min-height:44px; box-sizing:border-box;";
    var copyBoxStyle = "background:var(--rmd-bg,#faf8f4); border:1px solid var(--rmd-line,#e5ddce); color:var(--rmd-ink,#111c44); padding:10px 12px; border-radius:10px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:10px;";

    h.push('<div class="rmd-p2-screen rmd-' + KEY + '-screen">');

    // Slim 1-line step bar
    h.push('<div class="rmd-step-banner rmd-step-slim" role="status">');
    h.push('<span class="rmd-step-text"><strong>Step ' + stepNo + ' of ' + stepCount + '</strong> &middot; ' + esc(labelFor(KEY)) + '</span>');
    h.push('<span class="rmd-next-line">Next: ' + esc(nextLabel) + '</span>');
    h.push('</div>');
    h.push('<span style="display:none">Coming soon</span>');

    h.push('<div class="rmd-card">');

    var currentNum = (saved && (saved.ctriNumber || saved.number)) || "";
    var currentStatus = (saved && saved.status) || "not_started";
    var currentDate = (saved && saved.date) || "";
    var isRegistered = currentStatus === "registered" && validateCtri(currentNum).ok;

    // ONE compact banner + collapsible How?
    var howHtml = '<details class="rmd-how"><summary>How?</summary><p>CTRI accepts only prospective registration (before the first participant) since 1 April 2018, and ICMJE journals require it.</p></details>';
    if (!isRegistered) {
      var redText = currentStatus === "submitted"
        ? "CTRI registration is pending. A REF/... number is not final; wait for your CTRI/YYYY/MM/XXXXXX number from ctri.nic.in before enrolling your first participant."
        : "Trial registration (CTRI) is not recorded yet. Register prospectively at ctri.nic.in after ethics approval, then save your CTRI/YYYY/MM/XXXXXX number below.";
      h.push('<div class="rmd-banner rmd-banner-warn rmd-compact-banner" role="status">' + esc(redText) + howHtml + '</div>');
    } else {
      h.push('<div class="rmd-banner rmd-banner-info rmd-compact-banner" role="status">CTRI registration recorded (' + esc(currentNum) + ').' + howHtml + '</div>');
    }

    h.push('<div class="rmd-ctri-form" style="display:grid; gap:10px; margin-top:4px;">');

    // Registration Status
    h.push('<div>');
    h.push('<label for="rmd-ctri-status" style="display:block; font-size:12.5px; margin-bottom:4px; font-weight:600;">Trial Registration Status</label>');
    h.push('<select id="rmd-ctri-status" class="rmd-select" style="' + inputStyle + '">');
    h.push('<option value="not_started"' + (currentStatus === "not_started" ? ' selected' : '') + '>Not started</option>');
    h.push('<option value="submitted"' + (currentStatus === "submitted" ? ' selected' : '') + '>Submitted (pending registration number)</option>');
    h.push('<option value="registered"' + (currentStatus === "registered" ? ' selected' : '') + '>Registered</option>');
    h.push('</select>');
    h.push('</div>');

    // CTRI Number + Date symmetric 2-col row
    h.push('<div class="rmd-ctri-row2">');
    h.push('<div>');
    h.push('<label for="rmd-ctri-number" style="display:block; font-size:12.5px; margin-bottom:4px; font-weight:600;">CTRI Registration Number</label>');
    h.push('<input type="text" id="rmd-ctri-number" class="rmd-input" value="' + esc(currentNum) + '" placeholder="CTRI/2026/05/012345" style="' + inputStyle + ' font-family:monospace; text-transform:uppercase;" />');
    h.push('</div>');
    h.push('<div>');
    h.push('<label for="rmd-ctri-date" style="display:block; font-size:12.5px; margin-bottom:4px; font-weight:600;">Registration Date</label>');
    h.push('<input type="date" id="rmd-ctri-date" class="rmd-input" value="' + esc(currentDate) + '" style="' + inputStyle + '" />');
    h.push('</div>');
    h.push('</div>');

    // Save button and message area
    h.push('<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">');
    h.push('<span style="font-size:12px; color:var(--rmd-mut,#5a647a);">Format: CTRI/YYYY/MM/XXXXXX</span>');
    h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd="ctri-save">Save CTRI registration</button>');
    h.push('</div>');

    h.push('<div id="rmd-ctri-message" style="font-size:13px;"></div>');
    h.push('</div>');

    // Manuscript sentences section
    if (isRegistered) {
      var sentence = "This trial is registered with the Clinical Trials Registry - India (CTRI), number " + currentNum + ".";
      var dataSharing = "[Edit to match your actual ICMJE data sharing plan: state whether de-identified individual participant data will be shared, which data and documents will be shared, when access starts and ends, and how researchers can request access - or state that individual participant data will not be shared.]";

      h.push('<div class="rmd-ctri-manuscript-block" style="margin-top:24px; padding-top:16px; border-top:1px solid var(--rmd-line,#e5ddce);">');
      h.push('<h4 style="margin:0 0 8px 0; color:var(--rmd-acc,#1b41bf);">Manuscript Registration Sentence</h4>');
      h.push('<div style="' + copyBoxStyle + '">');
      h.push('<span id="rmd-ctri-reg-text" style="font-size:13px;">' + esc(sentence) + '</span>');
      h.push(SMD.iconBtn ? SMD.iconBtn("copy", "Copy registration sentence", 'data-rmd="copy-reg-sentence" style="margin-left:12px;"', "") : '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="copy-reg-sentence" style="margin-left:12px; flex-shrink:0;">Copy</button>');
      h.push('</div>');

      h.push('<h4 style="margin:0 0 8px 0; color:var(--rmd-acc,#1b41bf);">Data Sharing Statement Template (confirm your actual plan)</h4>');
      h.push('<div style="' + copyBoxStyle + '">');
      h.push('<span id="rmd-ctri-ds-text" style="font-size:13px;">' + esc(dataSharing) + '</span>');
      h.push(SMD.iconBtn ? SMD.iconBtn("copy", "Copy data sharing statement", 'data-rmd="copy-ds-sentence" style="margin-left:12px;"', "") : '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="copy-ds-sentence" style="margin-left:12px; flex-shrink:0;">Copy</button>');
      h.push('</div>');
      h.push('</div>');
    }

    h.push('</div></div>');
    container.innerHTML = h.join("");
    wireEvents(container, proj, pid, stepNo, stepCount, nextLabel, altPid);
  }

  function wireEvents(container, proj, pid, stepNo, stepCount, nextLabel, altPid) {
    if (!container || !container.querySelector) return;
    var saveBtn = container.querySelector('[data-rmd="ctri-save"]');
    if (saveBtn) {
      saveBtn.addEventListener("click", function () {
        var statusSelect = container.querySelector("#rmd-ctri-status");
        var numInput = container.querySelector("#rmd-ctri-number");
        var dateInput = container.querySelector("#rmd-ctri-date");
        var msgEl = container.querySelector("#rmd-ctri-message");

        var status = statusSelect ? statusSelect.value : "not_started";
        var rawNum = numInput ? numInput.value : "";
        var date = dateInput ? dateInput.value : "";

        var val = validateCtri(rawNum);
        if (status === "registered" && !val.ok) {
          if (msgEl) {
            msgEl.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert">' + esc(val.message) + '</div>';
          }
          return;
        }

        var record = {
          status: status,
          ctriNumber: val.number,
          date: date,
          updatedAt: new Date().toISOString()
        };

        if (G.RMDStore && G.RMDStore.put) {
          G.RMDStore.put(pid, "ctri", "registration", record).then(function () {
            if (altPid) {
              G.RMDStore.put(altPid, "ctri", "registration", record).catch(function () {});
            }
            render(container, { projectId: pid });
          }).catch(function () {
            if (msgEl) msgEl.innerHTML = '<div class="rmd-banner rmd-banner-error" role="alert">Could not save the CTRI step on this phone. Try again.</div>';
          });
        } else {
          renderContent(container, proj, pid, stepNo, stepCount, nextLabel, record, altPid);
        }
      });
    }

    function copyElText(btn, sel) {
      var textEl = container.querySelector(sel);
      var txt = textEl ? (textEl.textContent || "") : "";
      if (!txt) return;
      var markCopied = function () {
        try { G.SMD_HAPTICS && G.SMD_HAPTICS.success(); } catch (e0) {}
        var origHtml = btn.innerHTML;
        btn.textContent = "Copied!";
        setTimeout(function () { btn.innerHTML = origHtml; }, 2000);
      };
      var fallbackCopy = function () {
        try {
          var ta = container.ownerDocument.createElement("textarea");
          ta.value = txt;
          ta.setAttribute("readonly", "");
          ta.style.cssText = "position:fixed;left:-9999px;top:0;";
          container.ownerDocument.body.appendChild(ta);
          ta.select();
          container.ownerDocument.execCommand("copy");
          container.ownerDocument.body.removeChild(ta);
          markCopied();
        } catch (e) {}
      };
      if (G.navigator && G.navigator.clipboard && G.navigator.clipboard.writeText) {
        G.navigator.clipboard.writeText(txt).then(markCopied, fallbackCopy);
      } else {
        fallbackCopy();
      }
    }

    var copyRegBtn = container.querySelector('[data-rmd="copy-reg-sentence"]');
    if (copyRegBtn) {
      copyRegBtn.addEventListener("click", function () {
        copyElText(copyRegBtn, "#rmd-ctri-reg-text");
      });
    }

    var copyDsBtn = container.querySelector('[data-rmd="copy-ds-sentence"]');
    if (copyDsBtn) {
      copyDsBtn.addEventListener("click", function () {
        copyElText(copyDsBtn, "#rmd-ctri-ds-text");
      });
    }
  }

  var API = {
    registered: ctriRegistered,
    validate: validateCtri,
    render: render
  };

  if (G) {
    G.RMDCtri = API;
    SMD.screens[KEY] = { render: render };
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = API;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
