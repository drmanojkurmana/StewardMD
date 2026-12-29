/* ResearchMD Phase 1 Gap Finder Screen (ES5 IIFE).
 * Registers SMD.screens.gap. Original ResearchMD blue/cream theme.
 * Shows 0 MaiK tokens cost BEFORE running. Server evidence only: zero invented PMIDs/CRD IDs.
 * "Start review" creates an SR/MA project, prefills PICO/protocol, and preloads candidate primary papers into Find.
 */
(function (G) {
  "use strict";
  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  SMD.screens = SMD.screens || {};

  var st = {
    area: "",
    population: "",
    intervention: "",
    comparator: "",
    outcome: "",
    busy: false,
    starting: false,
    error: null,
    result: null
  };

  function esc(s) {
    if (SMD.esc) return SMD.esc(s);
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function badgeTone(verdict) {
    if (verdict === "already_done") return "rmd-badge-soft";
    if (verdict === "registered_in_progress") return "rmd-badge-pill";
    if (verdict === "outdated_update") return "rmd-badge-soft";
    return "rmd-badge-pill";
  }

  function renderVerdictCard(r) {
    var h = [];
    var revList = Array.isArray(r.existingReviews) ? r.existingReviews : [];
    var candList = Array.isArray(r.candidates) ? r.candidates : [];
    var pr = r.prospero || {};
    var pp = r.primaryPool || {};

    h.push('<div class="rmd-card" data-rmd="gap-verdict-card" style="display:flex;flex-direction:column;gap:14px;">');
    h.push('  <div style="display:flex;flex-direction:column;gap:8px;">');
    h.push('    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">');
    h.push('      <span class="rmd-badge ' + badgeTone(r.verdict) + '" data-rmd-gap-verdict="' + esc(r.verdict) + '">' + esc(r.verdictLabel || r.verdict) + '</span>');
    h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="gap-recheck">Recheck</button>');
    h.push('    </div>');
    h.push('    <h3 style="margin:0;color:var(--rmd-ink);font-size:18px;line-height:1.3;">' + esc(r.queryText || "Gap check result") + '</h3>');
    h.push('    <div class="rmd-muted" style="display:flex;align-items:center;gap:4px 10px;flex-wrap:wrap;font-size:13px;">');
    h.push('      <span>Checked ' + esc(r.checkedDate || "") + (r.checkedDate ? ' UTC' : '') + '</span>');
    h.push('      <span>0 MaiK tokens used</span>');
    h.push('    </div>');
    h.push('  </div>');
    h.push('  <p style="margin:0;font-size:15px;line-height:1.5;color:var(--rmd-ink);">' + esc(r.summary || "") + '</p>');

    // Derived counts strip (2 balanced top tiles + full-width 3rd row, zero orphan half-row)
    h.push('  <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;">');
    h.push('    <div style="background:var(--rmd-fill);border:1px solid var(--rmd-line);border-radius:12px;padding:10px 12px;">');
    h.push('      <div class="rmd-muted" style="font-size:12px;font-weight:600;">Reviews found</div>');
    h.push('      <div style="font:700 20px/1.2 var(--rmd-f);color:var(--rmd-ink);margin-top:2px;">' + esc(String(r.existingReviewCountReported != null ? r.existingReviewCountReported : revList.length)) + '</div>');
    h.push('    </div>');
    h.push('    <div style="background:var(--rmd-fill);border:1px solid var(--rmd-line);border-radius:12px;padding:10px 12px;">');
    h.push('      <div class="rmd-muted" style="font-size:12px;font-weight:600;">Primary studies</div>');
    h.push('      <div style="font:700 20px/1.2 var(--rmd-f);color:var(--rmd-ink);margin-top:2px;">' + esc(String(pp.totalCount || 0)) + '</div>');
    h.push('    </div>');
    var newLbl = pp.newCountScope === "ahead_of_print_cover_year" ? "Later issue date (ahead of print)" : "New since last review";
    h.push('    <div style="grid-column:1 / -1;background:var(--rmd-fill);border:1px solid var(--rmd-line);border-radius:12px;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:12px;">');
    h.push('      <div class="rmd-muted" style="font-size:12.5px;font-weight:600;">' + esc(newLbl) + '</div>');
    h.push('      <div style="font:700 20px/1.2 var(--rmd-f);color:var(--rmd-ink);white-space:nowrap;">' + esc(String(pp.newSinceLastReview || 0)) + '</div>');
    h.push('    </div>');
    h.push('  </div>');

    // PROSPERO status + deep-link fallback (never invents CRD ID)
    h.push('  <div style="border-top:1px solid var(--rmd-line);padding-top:12px;">');
    h.push('    <div style="font:600 13.5px var(--rmd-f);color:var(--rmd-ink);margin-bottom:4px;">PROSPERO registration check</div>');
    h.push('    <p class="rmd-muted" style="margin:0 0 8px;font-size:13.5px;">' + esc(pr.note || "Open PROSPERO directly to verify before registering.") + '</p>');
    if (Array.isArray(pr.records) && pr.records.length) {
      h.push('    <ul style="margin:0 0 8px;padding-left:18px;font-size:13.5px;">');
      for (var pi = 0; pi < pr.records.length; pi++) {
        var prRec = pr.records[pi];
        h.push('      <li><a href="' + esc(prRec.url) + '" target="_blank" rel="noopener" style="color:var(--rmd-acc);font-weight:600;">' + esc(prRec.crdId) + '</a> (' + esc(prRec.status || "registered") + ')</li>');
      }
      h.push('    </ul>');
    }
    if (pr.deepLink) {
      h.push('    <a class="rmd-btn rmd-btn-subtle rmd-btn-sm" href="' + esc(pr.deepLink) + '" target="_blank" rel="noopener">Open PROSPERO search</a>');
    }
    h.push('  </div>');

    // Existing SR/MA evidence list
    h.push('  <div style="border-top:1px solid var(--rmd-line);padding-top:12px;">');
    h.push('    <div style="font:600 13.5px var(--rmd-f);color:var(--rmd-ink);margin-bottom:6px;">Published systematic reviews / meta-analyses</div>');
    if (!revList.length) {
      h.push('    <p class="rmd-muted" style="margin:0;font-size:13.5px;">None matched this phrasing in PubMed or Europe PMC.</p>');
    } else {
      h.push('    <div style="display:flex;flex-direction:column;gap:8px;">');
      for (var i = 0; i < revList.length; i++) {
        var rv = revList[i];
        h.push('      <div style="background:var(--rmd-panel);border:1px solid var(--rmd-line);border-radius:12px;padding:10px 12px;">');
        h.push('        <div style="font:600 14px/1.4 var(--rmd-f);color:var(--rmd-ink);">' + esc(rv.title) + '</div>');
        var yrTxt = rv.year ? (rv.aheadOfPrint ? (rv.year + " issue (online ahead of print)") : String(rv.year)) : "";
        h.push('        <div class="rmd-muted" style="font-size:12.5px;margin-top:3px;">' + esc([rv.journal, yrTxt, rv.pmid ? ("PMID " + rv.pmid) : "", rv.source].filter(Boolean).join(" · ")) + '</div>');
        if (rv.url) h.push('        <a href="' + esc(rv.url) + '" target="_blank" rel="noopener" style="font-size:12.5px;color:var(--rmd-acc);font-weight:600;display:inline-block;margin-top:4px;">View record</a>');
        h.push('      </div>');
      }
      h.push('    </div>');
    }
    h.push('  </div>');

    // Action CTA: Start review (prefills PICO/protocol + preloads candidates into Find)
    h.push('  <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--rmd-line);padding-top:12px;">');
    h.push('    <button type="button" class="rmd-btn rmd-btn-primary" data-rmd="gap-start-review"' + (st.starting ? ' disabled' : '') + '>' + (st.starting ? "Creating review..." : ("Start review" + (candList.length ? (" (" + candList.length + " candidate papers)") : ""))) + '</button>');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="gap-back-projects">Back to projects</button>');
    h.push('  </div>');
    h.push('</div>');
    return h.join("\n");
  }

  function render(container) {
    if (!container) return;
    var h = [];
    h.push('<div class="rmd-p2-screen" style="display:flex;flex-direction:column;gap:14px;">');
    h.push('  <div class="rmd-screen-header">');
    h.push('    <div>');
    h.push('      <h2 class="rmd-screen-title">Check SR / MA gap first</h2>');
    h.push('      <p class="rmd-screen-subtitle">Checks PubMed, Europe PMC, and PROSPERO before you spend weeks on a review.</p>');
    h.push('    </div>');
    h.push('    <span class="rmd-badge rmd-badge-pill" data-rmd="gap-token-cost">0 MaiK tokens</span>');
    h.push('  </div>');

    h.push('  <form id="rmdGapForm" class="rmd-card" style="display:flex;flex-direction:column;gap:12px;" novalidate>');
    h.push('    <div class="rmd-field">');
    h.push('      <label for="rmd_gap_area">Clinical area or topic</label>');
    h.push('      <input type="text" id="rmd_gap_area" placeholder="e.g. SGLT2 inhibitors in heart failure" maxlength="180" value="' + esc(st.area) + '">');
    h.push('      <span class="rmd-field-hint">Type a topic OR open the optional PICO fields below. Free server check, 0 MaiK tokens.</span>');
    h.push('    </div>');

    h.push('    <details style="border-top:1px solid var(--rmd-line);padding-top:10px;"' + ((st.population || st.intervention || st.comparator || st.outcome) ? ' open' : '') + '>');
    h.push('      <summary class="rmd-disclosure-summary"><span>Optional: Draft PICO (skippable)</span>' + (SMD.icon ? SMD.icon("chevron", 18).replace('aria-hidden="true"', 'class="rmd-disclosure-chev" aria-hidden="true"') : '') + '</summary>');
    h.push('      <div style="display:grid;gap:10px;margin-top:10px;">');
    h.push('        <div class="rmd-field"><label for="rmd_gap_p">Population (P)</label><input type="text" id="rmd_gap_p" placeholder="e.g. Adults with acute kidney injury" value="' + esc(st.population) + '"></div>');
    h.push('        <div class="rmd-field"><label for="rmd_gap_i">Intervention / Exposure (I)</label><input type="text" id="rmd_gap_i" placeholder="e.g. Early renal replacement therapy" value="' + esc(st.intervention) + '"></div>');
    h.push('        <div class="rmd-field"><label for="rmd_gap_c">Comparator (C)</label><input type="text" id="rmd_gap_c" placeholder="e.g. Standard delayed therapy" value="' + esc(st.comparator) + '"></div>');
    h.push('        <div class="rmd-field"><label for="rmd_gap_o">Outcome (O)</label><input type="text" id="rmd_gap_o" placeholder="e.g. 28-day mortality" value="' + esc(st.outcome) + '"></div>');
    h.push('      </div>');
    h.push('    </details>');

    h.push('    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">');
    h.push('      <button type="submit" class="rmd-btn rmd-btn-primary" data-rmd="gap-run"' + (st.busy ? ' disabled' : '') + '>' + (st.busy ? "Checking live databases..." : "Check gap (0 MaiK tokens)") + '</button>');
    h.push('      <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="gap-back-projects">Back</button>');
    h.push('    </div>');
    h.push('  </form>');

    if (st.error) {
      var errMsg = SMD.friendlyError ? SMD.friendlyError(st.error).message : (st.error.message || "Check your connection and try again.");
      var isVal = !!st.error.isValidation;
      var retryBtn = isVal ? "" : '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="gap-recheck">Retry</button>';
      h.push('<div class="rmd-banner ' + (isVal ? 'rmd-banner-warn' : 'rmd-banner-error') + '" role="alert"' + (isVal ? ' data-rmd-gap-err="validation"' : '') + '><strong>' + esc(errMsg) + '</strong>' + retryBtn + '</div>');
    }
    if (st.result && st.result.ok) {
      h.push(renderVerdictCard(st.result));
    }
    h.push('</div>');

    container.innerHTML = h.join("\n");
    bind(container);
  }

  function readInputs(container) {
    var val = function (id) { var el = container.querySelector("#" + id); return el ? String(el.value || "").trim() : ""; };
    st.area = val("rmd_gap_area");
    st.population = val("rmd_gap_p");
    st.intervention = val("rmd_gap_i");
    st.comparator = val("rmd_gap_c");
    st.outcome = val("rmd_gap_o");
  }

  function runCheck(container, refresh) {
    readInputs(container);
    if (!st.area && !st.population && !st.intervention && !st.comparator && !st.outcome) {
      st.error = { message: "Enter a clinical topic or at least one PICO field.", isValidation: true };
      render(container);
      var areaInput = container.querySelector("#rmd_gap_area");
      if (areaInput && areaInput.focus) try { areaInput.focus(); } catch (fe) {}
      return;
    }
    st.busy = true;
    st.error = null;
    render(container);
    var payload = {
      area: st.area,
      population: st.population,
      intervention: st.intervention,
      comparator: st.comparator,
      outcome: st.outcome,
      refresh: Boolean(refresh)
    };
    SMD.api.request("POST", "/v1/gap-check", payload).then(function (res) {
      st.busy = false;
      st.result = res;
      render(container);
    }).catch(function (err) {
      st.busy = false;
      st.error = err || { code: "network", status: 0 };
      render(container);
    });
  }

  function startReviewFromGap(container) {
    if (!st.result || st.starting) return;
    st.starting = true;
    render(container);
    var r = st.result;
    var pico = r.suggestedPico || {};
    var title = "SR: " + String(r.queryText || st.area || "Systematic Review").slice(0, 140);
    var rq = [
      pico.population ? ("P: " + pico.population) : "",
      pico.intervention ? ("I: " + pico.intervention) : "",
      pico.comparator ? ("C: " + pico.comparator) : "",
      pico.outcome ? ("O: " + pico.outcome) : ""
    ].filter(Boolean).join("; ");

    var store = SMD.store;
    var payload = {
      title: title,
      discipline: "medicine",
      specialty: "",
      studyType: "Systematic Review & Meta-Analysis",
      researchQuestion: rq
    };
    var createP = SMD.api && SMD.api.request
      ? SMD.api.request("POST", "/v1/projects", payload)
      : Promise.reject({ code: "network" });

    createP.then(function (resp) {
      var sp = resp && (resp.project || resp);
      if (!sp || !sp.id) {
        st.starting = false;
        st.error = { message: "The server did not return a project. Try again." };
        render(container);
        return;
      }
      if (!sp.researchQuestion && payload.researchQuestion) {
        sp.researchQuestion = String(payload.researchQuestion);
      }
      var proj = (store && store.adoptServerProject) ? store.adoptServerProject(sp, payload) : sp;
      if (store && store.setActiveProject) store.setActiveProject(proj.id);
      var saveP = [];
      if (G.RMDStore && G.RMDStore.put) {
        saveP.push(G.RMDStore.put(proj.id, "protocol", "pico", {
          population: pico.population || "",
          intervention: pico.intervention || "",
          comparator: pico.comparator || "",
          outcome: pico.outcome || "",
          gapCheckDate: r.checkedDate || "",
          gapVerdict: r.verdict || ""
        }).catch(function () {}));
        saveP.push(G.RMDStore.put(proj.id, "gap", "candidates", {
          items: Array.isArray(r.candidates) ? r.candidates : [],
          queryText: r.queryText || "",
          outcome: pico.outcome || "",
          checkedDate: r.checkedDate || ""
        }).catch(function () {}));
      }
      Promise.all(saveP).then(function () {
        st.starting = false;
        if (SMD.navigate) SMD.navigate("protocol", { projectId: proj.id });
        if (SMD.find && typeof SMD.find.open === "function" && Array.isArray(r.candidates) && r.candidates.length) {
          setTimeout(function () { try { SMD.find.open(proj); } catch (e) {} }, 120);
        }
      });
    }).catch(function (err) {
      st.starting = false;
      st.error = err || { code: "network", status: 0 };
      render(container);
    });
  }

  function bind(container) {
    var form = container.querySelector("#rmdGapForm");
    if (form) {
      form.addEventListener("submit", function (e) { e.preventDefault(); runCheck(container, false); });
    }
    var recheckBtn = container.querySelectorAll('[data-rmd="gap-recheck"]');
    for (var i = 0; i < recheckBtn.length; i++) {
      recheckBtn[i].addEventListener("click", function () { runCheck(container, true); });
    }
    var backBtns = container.querySelectorAll('[data-rmd="gap-back-projects"]');
    for (var j = 0; j < backBtns.length; j++) {
      backBtns[j].addEventListener("click", function () { if (SMD.navigate) SMD.navigate("projects", {}); });
    }
    var startBtn = container.querySelector('[data-rmd="gap-start-review"]');
    if (startBtn) {
      startBtn.addEventListener("click", function () { startReviewFromGap(container); });
    }
  }

  SMD.screens.gap = { render: render };
})(typeof window !== "undefined" ? window : globalThis);
