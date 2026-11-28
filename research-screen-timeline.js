/* StewardMD - ResearchMD thesis timeline screen (SMD.screens.timeline).
 * ES5 only, mobile-first. Shows the month-by-month plan built by
 * research-timeline.js, links each checkpoint to the screen that does the
 * work, and stores progress per project. No em dashes.
 */
(function (G) {
  "use strict";

  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  SMD.screens = SMD.screens || {};
  var KEY = "timeline";

  function esc(s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  var st = null;

  function timelineApi() { return SMD.timeline; }

  function resolvePid(params) {
    if (params && params.projectId) return params.projectId;
    var proj = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
    return proj && proj.id ? proj.id : "";
  }

  function injectCss() {
    var D = G.document;
    if (!D || D.getElementById("rmdTimelineCss")) return;
    var s = D.createElement("style");
    s.id = "rmdTimelineCss";
    s.textContent = [
      "#researchMD .rmd-tl-screen { display: flex; flex-direction: column; gap: 12px; padding-bottom: 24px; }",
      "#researchMD .rmd-tl-screen .rmd-topic-small { font-size: 12.5px; color: var(--rmd-mut); line-height: 1.45; }",
      "#researchMD .rmd-tl-head { margin: 0 0 2px; font: 700 21px/1.25 var(--rmd-f); color: var(--rmd-ink); letter-spacing: -0.01em; }",
      "#researchMD .rmd-tl-sub { margin: 0; font: 400 13.5px/1.5 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-tl-progress { height: 6px; background: var(--rmd-line); border-radius: 999px; overflow: hidden; margin: 12px 0 8px; }",
      "#researchMD .rmd-tl-progress i { display: block; height: 100%; background: var(--rmd-acc); border-radius: 999px; transition: width .18s ease; }",
      "#researchMD .rmd-tl-progress-meta { display: flex; flex-wrap: wrap; gap: 6px 12px; justify-content: space-between; font: 500 12.5px/1.4 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-tl-next { margin: 10px 0 0; padding: 10px 12px; border: 1px solid var(--rmd-line); border-radius: 10px; background: var(--rmd-fill); font: 500 13px/1.45 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-tl-check { border-top: 1px solid var(--rmd-line); padding: 12px 0; }",
      "#researchMD .rmd-tl-check:first-of-type { border-top: 0; padding-top: 0; }",
      "#researchMD .rmd-tl-check h4 { margin: 0; font: 700 15px/1.35 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-tl-check.is-done h4 { color: var(--rmd-mut); }",
      "#researchMD .rmd-tl-check-top { display: flex; gap: 8px; align-items: flex-start; justify-content: space-between; }",
      "#researchMD .rmd-tl-when { margin: 2px 0 0; font: 500 12px/1.4 var(--rmd-mut); color: var(--rmd-mut); }",
      "#researchMD .rmd-tl-explain { margin: 6px 0 0; font: 400 13px/1.5 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-tl-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 9px; }",
      "#researchMD .rmd-tl-actions .rmd-btn { min-height: 44px; padding: 0 12px; font-size: 12.5px; }",
      "#researchMD .rmd-tl-month { padding: 10px 0; border-top: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-tl-month:first-of-type { border-top: 0; padding-top: 0; }",
      "#researchMD .rmd-tl-month-head { display: flex; gap: 8px; align-items: baseline; justify-content: space-between; }",
      "#researchMD .rmd-tl-month-num { font: 700 12px var(--rmd-f); text-transform: uppercase; letter-spacing: 0.04em; color: var(--rmd-acc); }",
      "#researchMD .rmd-tl-month-date { font: 500 12px var(--rmd-mono); color: var(--rmd-mut); }",
      "#researchMD .rmd-tl-month.is-now { background: var(--rmd-acc-soft); border-radius: 10px; padding: 10px 12px; border-top-color: transparent; }",
      "#researchMD .rmd-tl-phase { margin: 7px 0 0; font: 400 13px/1.5 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-tl-phase-link { border: 0; background: none; padding: 0; font: 600 13px var(--rmd-f); color: var(--rmd-acc); cursor: pointer; text-align: left; }",
      "#researchMD .rmd-tl-empty { text-align: center; padding: 26px 18px; }",
      "#researchMD .rmd-tl-empty h3 { margin: 0 0 6px; }",
      "#researchMD .rmd-tl-empty p { margin: 0 0 14px; color: var(--rmd-mut); }",
      "@media (max-width: 430px) { #researchMD .rmd-tl-actions { gap: 5px; } }",
      "@media (prefers-reduced-motion: reduce) { #researchMD .rmd-tl-progress i { transition: none; } }"
    ].join("\n");
    D.head.appendChild(s);
  }

  function finishedText(rec, pr) {
    if (pr.done === pr.total) return "Every checkpoint is done. Submit and record the date.";
    if (!pr.next) return "";
    return "Next: " + pr.next.label + " in month " + pr.next.month + " (" + timelineApi().monthLabel(timelineApi().parseDate(rec.startDate), pr.next.month) + ").";
  }

  function progressCard(rec, pr) {
    var h = [];
    h.push('<div class="rmd-card">');
    h.push('<p class="rmd-topic-small" style="margin:0 0 2px;">Thesis timeline</p>');
    h.push('<h2 class="rmd-tl-head">' + esc(rec.title) + '</h2>');
    h.push('<p class="rmd-tl-sub">' + esc(String(rec.months)) + ' months from ' + esc(timelineApi().longDate(rec.startDate)) +
      ' to submission in ' + esc(timelineApi().monthLabel(timelineApi().parseDate(rec.startDate), rec.months)) + '.</p>');
    h.push('<div class="rmd-tl-progress" role="progressbar" aria-valuenow="' + pr.pct + '" aria-valuemin="0" aria-valuemax="100" aria-label="Thesis checkpoints"><i style="width:' + pr.pct + '%"></i></div>');
    h.push('<div class="rmd-tl-progress-meta"><span>' + pr.done + ' of ' + pr.total + ' checkpoints done</span><span>You are in month ' + pr.currentMonth + ' of ' + rec.months + '</span></div>');
    if (pr.done < pr.total) h.push('<p class="rmd-tl-next">' + esc(finishedText(rec, pr)) + '</p>');
    else h.push('<p class="rmd-tl-next">Every checkpoint is done. Submit and record the date.</p>');
    if (rec.feasible === false) {
      h.push('<p class="rmd-topic-small" style="margin:10px 0 0;"><strong>Time warning.</strong> This plan needs about ' +
        esc(String(rec.needed)) + ' patients and you reported about ' + esc(String(rec.capacity)) +
        ' a month. Ask your guide about a smaller question, a longer timeline or another site before you start.</p>');
    }
    h.push('<div class="rmd-tl-actions">');
    h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-tl="why" data-why-id="overview">Why this matters</button>');
    h.push('<button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-tl="projects">Back to projects</button>');
    h.push('</div>');
    h.push('</div>');
    return h.join("");
  }

  function checkpointCard(rec) {
    var h = [];
    h.push('<div class="rmd-card" id="rmdTlCheckpoints">');
    h.push('<h3 class="rmd-h3" style="margin:0 0 4px;">Checkpoints</h3>');
    h.push('<p class="rmd-topic-small" style="margin:0 0 10px;">Open the screen, do the work, then mark it done. Your project card shows the same progress.</p>');
    for (var i = 0; i < rec.checkpoints.length; i++) {
      var cp = rec.checkpoints[i];
      h.push('<div class="rmd-tl-check' + (cp.done ? ' is-done' : '') + '" data-check-id="' + esc(cp.id) + '">');
      h.push('<div class="rmd-tl-check-top"><div><h4>' + esc(cp.label) + '</h4>');
      h.push('<p class="rmd-tl-when">Month ' + esc(String(cp.startMonth)) +
        (cp.endMonth !== cp.startMonth ? " to " + esc(String(cp.endMonth)) : "") +
        ' · due ' + esc(timelineApi().monthLabel(timelineApi().parseDate(rec.startDate), cp.month)) + '</p></div>');
      h.push('<span class="rmd-badge ' + (cp.done ? 'rmd-badge-pill' : 'rmd-badge-soft') + '">' + (cp.done ? "Done" : "To do") + '</span>');
      h.push('</div>');
      h.push('<p class="rmd-tl-explain">' + esc(cp.explain) + '</p>');
      h.push('<div class="rmd-tl-actions">');
      h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd-tl="open" data-screen="' + esc(cp.screen) + '">Open ' + esc(cp.screenLabel) + '</button>');
      h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-tl="done" data-check-id="' + esc(cp.id) + '" aria-pressed="' + (cp.done ? "true" : "false") + '">' + (cp.done ? "Mark not done" : "Mark done") + '</button>');
      h.push('<button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-tl="why" data-why-id="' + esc(cp.id) + '">Why this matters</button>');
      h.push('</div>');
      h.push('</div>');
    }
    h.push('</div>');
    return h.join("");
  }

  function planCard(rec, pr) {
    var h = [];
    h.push('<div class="rmd-card" id="rmdTlPlan">');
    h.push('<h3 class="rmd-h3" style="margin:0 0 4px;">Month by month</h3>');
    h.push('<p class="rmd-topic-small" style="margin:0 0 10px;">Each month lists the work that is active. Tap a stage name to open that screen.</p>');
    for (var i = 0; i < rec.plan.length; i++) {
      var row = rec.plan[i];
      var now = row.month === pr.currentMonth;
      h.push('<div class="rmd-tl-month' + (now ? ' is-now' : '') + '"' + (now ? ' aria-current="step"' : '') + '>');
      h.push('<div class="rmd-tl-month-head"><span class="rmd-tl-month-num">Month ' + row.month + (now ? " · now" : "") + '</span><span class="rmd-tl-month-date">' + esc(row.label) + '</span></div>');
      if (!row.phases.length) {
        h.push('<p class="rmd-tl-phase">Use this month to catch up or to write ahead.</p>');
      }
      for (var p = 0; p < row.phases.length; p++) {
        var ph = row.phases[p];
        h.push('<p class="rmd-tl-phase"><button type="button" class="rmd-tl-phase-link" data-rmd-tl="open" data-screen="' + esc(ph.screen) + '">' + esc(ph.label) + '</button> ' + esc(ph.action) + '</p>');
      }
      h.push('</div>');
    }
    h.push('</div>');
    return h.join("");
  }

  function emptyCard(pid) {
    var h = [];
    h.push('<div class="rmd-card rmd-tl-empty">');
    h.push('<h3>No timeline yet</h3>');
    h.push('<p>Start a thesis topic first. Then we can build the month-by-month plan and checkpoints.</p>');
    h.push('<button type="button" class="rmd-btn rmd-btn-primary" data-rmd-tl="topic">Find a thesis topic</button>');
    h.push('<div class="rmd-tl-actions" style="justify-content:center;"><button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-tl="projects">Back to projects</button></div>');
    h.push('</div>');
    return h.join("");
  }

  function whyFor(rec, id) {
    if (id === "overview") {
      return {
        title: "Why a timeline matters",
        body: "A month-by-month plan turns a good idea into work you can finish. Checkpoints stop the writing and submission from landing in the last two weeks.",
        terms: ["protocol", "IMRaD"]
      };
    }
    for (var i = 0; i < rec.checkpoints.length; i++) {
      var cp = rec.checkpoints[i];
      if (cp.id === id) return { title: cp.label, body: cp.why, terms: cp.terms };
    }
    return { title: "Why this matters", body: "", terms: [] };
  }

  function draw() {
    if (!st || !st.container) return;
    var api = timelineApi();
    var rec = api && st.pid ? api.get(st.pid) : null;
    if (rec) st.record = rec;
    var h = [];
    h.push('<div class="rmd-p2-screen rmd-tl-screen">');
    if (!rec) {
      h.push(emptyCard(st.pid));
    } else {
      var pr = api.progress(rec);
      h.push(progressCard(rec, pr));
      h.push(checkpointCard(rec));
      h.push(planCard(rec, pr));
    }
    h.push('</div>');
    st.container.innerHTML = h.join("");
    bind();
  }

  function openScreen(screen) {
    if (!screen || !SMD.navigate) return;
    SMD.navigate(screen, { projectId: st.pid });
  }

  function bind() {
    var c = st.container;
    if (!c) return;
    c.onclick = function (ev) {
      var el = ev.target;
      while (el && el !== c) {
        var a = el.getAttribute ? el.getAttribute("data-rmd-tl") : null;
        if (a) {
          if (a === "projects") {
            if (SMD.navigate) SMD.navigate("projects", {});
            return;
          }
          if (a === "topic") {
            if (SMD.navigate) SMD.navigate("topic", { projectId: st.pid });
            return;
          }
          if (a === "open") {
            openScreen(el.getAttribute("data-screen"));
            return;
          }
          if (a === "done") {
            var id = el.getAttribute("data-check-id");
            var rec = timelineApi().get(st.pid);
            var cp = null;
            for (var i = 0; rec && i < rec.checkpoints.length; i++) {
              if (rec.checkpoints[i].id === id) cp = rec.checkpoints[i];
            }
            if (cp) timelineApi().setDone(st.pid, id, !cp.done);
            draw();
            return;
          }
          if (a === "why") {
            var body = whyFor(st.record || {}, el.getAttribute("data-why-id"));
            if (SMD.openWhySheet) SMD.openWhySheet(body);
            return;
          }
        }
        el = el.parentNode;
      }
    };
  }

  function render(container, params) {
    if (!container) return;
    var pid = resolvePid(params);
    st = { pid: pid, container: container, record: null };
    injectCss();
    draw();
  }

  SMD.screens[KEY] = { render: render };
  if (typeof module !== "undefined" && module.exports) module.exports = { render: render };
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
