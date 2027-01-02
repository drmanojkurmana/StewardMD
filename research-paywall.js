/* ResearchMD plans paywall (owner 2026-12-28). Opens when the server answers a paper draft with
 * 402 paper_credit_needed or with the one free preview (preview: true). Server flag RMD_PLANS_ON decides
 * everything: with it off neither response ever arrives, so this sheet never shows.
 * Honesty rules: "ready to submit", never "published"; no renewal-reminder promise; no intro price
 * (none exists yet); the decline button is plain "Not now". ES5 only. Motion: transform/opacity, plus
 * one SVG line draw; reduced motion gets a still frame. */
(function () {
  "use strict";
  var G = window;
  var GOAL_KEY = "smd_rmd_goal";
  var ROOT_ID = "rmdPay";
  var _root = null, _plans = null, _sel = "publisher", _opts = {}, _goal = null, _lastFocus = null;

  var STAGES = [["pg1", "PG year 1"], ["pg2", "PG year 2"], ["pg3", "PG year 3"], ["sr", "Senior resident"], ["cons", "Consultant or faculty"]];
  var DEADLINES = [["3", "In 3 months"], ["6", "In 6 months"], ["12", "In a year"], ["0", "No deadline"]];
  var PAST = [["0", "None yet"], ["1", "1"], ["2", "2 or 3"], ["4", "4 or more"]];
  // Papers a month each plan covers: studies (2 credits) for Researcher/Publisher, case reports for Starter.
  var PACE = { starter: { n: 2 }, researcher: { n: 1 }, publisher: { n: 5 }, thesis: { n: 1, once: true } };
  var ORDER = ["starter", "researcher", "publisher", "thesis"];

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function inr(paise) { return "\u20b9" + Math.round((+paise || 0) / 100).toLocaleString("en-IN"); }
  function reduced() { try { return G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
  function loadGoal() { try { return JSON.parse(G.localStorage.getItem(GOAL_KEY) || "null"); } catch (e) { return null; } }
  function saveGoal(g) { try { G.localStorage.setItem(GOAL_KEY, JSON.stringify(g)); } catch (e) {} }
  function disabled() { try { return G.localStorage.getItem("smd_rmd_paywall") === "0"; } catch (e) { return false; } }
  function plat() { try { return (G.Capacitor && G.Capacitor.getPlatform && G.Capacitor.getPlatform()) || "web"; } catch (e) { return "web"; } }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function monthLabel(addMonths) { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + addMonths); return MONTHS[d.getMonth()] + " " + d.getFullYear(); }

  function fetchPlans() {
    var R = G.SMD_RESEARCH && G.SMD_RESEARCH.api;
    if (!(R && typeof R.request === "function")) return Promise.resolve(_plans);
    return R.request("GET", "/v1/plans").then(function (d) { _plans = d || null; return _plans; }, function () { return _plans; });
  }

  /* ---------- per-paper prices ---------- */
  function perPaper(id, p) {
    if (!p) return "";
    if (id === "thesis") return "One thesis, turned into a journal paper";
    if (id === "starter") return inr(p.amount / p.credits) + " a case report \u00b7 short papers only";
    return inr(p.amount / (p.credits / 2)) + " a study \u00b7 " + inr(p.amount / p.credits) + " a case report";
  }
  function bestValue(plans) {
    var best = null, bestPrice = Infinity;
    ["researcher", "publisher"].forEach(function (id) { var p = plans[id]; if (p && p.credits) { var x = p.amount / p.credits; if (x < bestPrice) { bestPrice = x; best = id; } } });
    return best;
  }

  /* ---------- chart: the doctor's own pace vs what the plan covers ---------- */
  function horizon() { var m = _goal && +_goal.deadline; return m > 0 ? m : 12; }
  function series(id) {
    var M = horizon(), own = [], plan = [], past = _goal ? +_goal.past || 0 : 0, pace = PACE[id], i;
    for (i = 0; i <= M; i++) {
      own.push(past / 12 * i);
      plan.push(pace.once ? Math.min(1, i * 0.5) : pace.n * i);
    }
    return { own: own, plan: plan, M: M };
  }
  function pathOf(arr, M, max, w, h) {
    var d = "", i, x, y;
    for (i = 0; i < arr.length; i++) { x = (i / M) * w; y = h - (Math.min(arr[i], max) / max) * h; d += (i ? " L" : "M") + x.toFixed(1) + " " + y.toFixed(1); }
    return d;
  }
  function chartSvg(id) {
    var s = series(id), w = 300, h = 120, max = Math.max(1, s.plan[s.M], s.own[s.M]) * 1.08;
    return '<svg class="rp-chart" viewBox="-4 -6 ' + (w + 8) + ' ' + (h + 12) + '" role="img" aria-label="Papers over the next ' + s.M + ' months: your pace last year against what this plan covers">' +
      '<line x1="0" y1="' + h + '" x2="' + w + '" y2="' + h + '" class="rp-axis"/>' +
      '<path class="rp-own" d="' + pathOf(s.own, s.M, max, w, h) + '"/>' +
      '<path class="rp-plan" pathLength="1" d="' + pathOf(s.plan, s.M, max, w, h) + '"/>' +
      '<circle class="rp-dot" r="4" cx="' + w + '" cy="' + (h - (Math.min(s.plan[s.M], max) / max) * h).toFixed(1) + '"/></svg>';
  }
  function drawLine() {
    if (!_root) return;
    var p = _root.querySelector(".rp-plan"), dot = _root.querySelector(".rp-dot");
    if (!p) return;
    if (reduced()) { p.style.strokeDashoffset = "0"; if (dot) dot.style.opacity = "1"; return; }
    p.style.transition = "none"; p.style.strokeDashoffset = "1"; if (dot) { dot.style.transition = "none"; dot.style.opacity = "0"; }
    void p.getBoundingClientRect();
    p.style.transition = ""; if (dot) dot.style.transition = "";
    p.style.strokeDashoffset = "0"; if (dot) dot.style.opacity = "1";
  }
  function countUp(el, to) {
    if (!el) return;
    if (reduced()) { el.textContent = String(to); el.setAttribute("data-v", to); return; }
    var from = +el.getAttribute("data-v") || 0, t0 = null, dur = 700;
    el.setAttribute("data-v", to);
    function step(t) {
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = String(Math.round(from + (to - from) * e));
      if (k < 1 && _root) G.requestAnimationFrame(step);
    }
    G.requestAnimationFrame(step);
  }

  /* ---------- styles ---------- */
  function css() {
    if (document.getElementById("rmdPayCss")) return;
    var st = document.createElement("style");
    st.id = "rmdPayCss";
    st.textContent = [
      "#rmdPay{--rp-bg:#f8f1e4;--rp-panel:#fffdf9;--rp-ink:#111c44;--rp-mut:#475069;--rp-line:#e5ddce;--rp-acc:#1b41bf;--rp-acc-soft:#e4e9f8;--rp-btn:#1b41bf;",
      "--rp-ease:cubic-bezier(0.23,1,0.32,1);--rp-drawer:cubic-bezier(0.32,0.72,0,1);position:fixed;inset:0;z-index:780;display:flex;align-items:flex-end;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui,sans-serif;-webkit-font-smoothing:antialiased;color:var(--rp-ink)}",
      "body.dark #rmdPay,body.v3-dark #rmdPay{--rp-bg:#0a1230;--rp-panel:#111c44;--rp-ink:#f8f1e4;--rp-mut:#b8c1db;--rp-line:#243266;--rp-acc:#8aa6ff;--rp-acc-soft:#1b2a66;--rp-btn:#2457ff}",
      "#rmdPay .rp-scrim{position:absolute;inset:0;background:rgba(6,10,28,.52);opacity:0;transition:opacity 320ms var(--rp-ease)}",
      "#rmdPay.in .rp-scrim{opacity:1}",
      "#rmdPay .rp-sheet{position:relative;width:100%;max-width:520px;max-height:calc(100vh - env(safe-area-inset-top,0px) - 12px);max-height:calc(100dvh - env(safe-area-inset-top,0px) - 12px);overflow:auto;overscroll-behavior:contain;background:var(--rp-bg);border-radius:22px 22px 0 0;padding:10px 20px calc(20px + env(safe-area-inset-bottom,0px));box-sizing:border-box;box-shadow:0 -10px 40px rgba(0,0,0,.25);transform:translateY(100%);transition:transform 460ms var(--rp-drawer)}",
      "#rmdPay.in .rp-sheet{transform:translateY(0)}",
      "#rmdPay .rp-grab{width:36px;height:5px;border-radius:3px;background:var(--rp-line);margin:0 auto 14px}",
      "#rmdPay .rp-st{opacity:0;transform:translateY(10px);transition:opacity 360ms var(--rp-ease),transform 360ms var(--rp-ease);transition-delay:calc(var(--i,0) * 55ms + 120ms)}",
      "#rmdPay.in .rp-st{opacity:1;transform:none}",
      "#rmdPay .rp-eyebrow{font-size:13px;font-weight:600;color:var(--rp-acc);margin:0 0 6px}",
      "#rmdPay h2{font-size:26px;line-height:1.15;letter-spacing:-0.02em;font-weight:700;margin:0 0 8px;text-wrap:balance}",
      "#rmdPay .rp-sub{font-size:15px;line-height:1.45;color:var(--rp-mut);margin:0 0 16px}",
      "#rmdPay .rp-hold{display:block;color:var(--rp-ink);margin-top:6px}",
      "#rmdPay .rp-card{background:var(--rp-panel);border:1px solid var(--rp-line);border-radius:16px;padding:14px 16px;margin:0 0 12px}",
      "#rmdPay .rp-prev-t{font-weight:650;font-size:15px;margin:0 0 6px}",
      "#rmdPay .rp-prev-b{font-size:14px;line-height:1.5;margin:0}",
      "#rmdPay .rp-ghost{margin-top:10px;-webkit-mask-image:linear-gradient(#000,transparent);mask-image:linear-gradient(#000,transparent)}",
      "#rmdPay .rp-ghost i{display:block;height:9px;border-radius:5px;background:var(--rp-line);margin:0 0 9px}",
      "#rmdPay .rp-prev-s{font-size:13px;color:var(--rp-mut);margin:6px 0 0}",
      "#rmdPay .rp-chart{width:100%;height:auto;display:block;overflow:visible}",
      "#rmdPay .rp-axis{stroke:var(--rp-line);stroke-width:1}",
      "#rmdPay .rp-own{fill:none;stroke:var(--rp-mut);stroke-width:2;stroke-dasharray:4 5;opacity:.7}",
      "#rmdPay .rp-plan{fill:none;stroke:var(--rp-acc);stroke-width:3;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset 900ms var(--rp-ease) 260ms}",
      "#rmdPay .rp-dot{fill:var(--rp-acc);opacity:0;transition:opacity 240ms var(--rp-ease) 1000ms}",
      "#rmdPay .rp-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--rp-mut);margin:8px 0 0}",
      "#rmdPay .rp-legend b{display:inline-block;width:14px;height:3px;border-radius:2px;vertical-align:middle;margin-right:6px;background:var(--rp-acc)}",
      "#rmdPay .rp-legend b.o{background:var(--rp-mut);opacity:.7}",
      "#rmdPay .rp-tt{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:0 0 12px}",
      "#rmdPay .rp-tt .rp-card{margin:0}",
      "#rmdPay .rp-tt h3{font-size:12px;font-weight:600;color:var(--rp-mut);margin:0 0 6px}",
      "#rmdPay .rp-big{font-size:30px;font-weight:700;letter-spacing:-0.02em;font-variant-numeric:tabular-nums;line-height:1}",
      "#rmdPay .rp-tt p{font-size:13px;line-height:1.4;margin:6px 0 0;color:var(--rp-mut)}",
      "#rmdPay .rp-tt .rp-to{border-color:var(--rp-acc)}",
      "#rmdPay .rp-path{list-style:none;padding:0;margin:0 0 14px}",
      "#rmdPay .rp-path li{position:relative;padding:0 0 12px 26px;font-size:14px;line-height:1.4}",
      "#rmdPay .rp-path li:before{content:'';position:absolute;left:4px;top:5px;width:10px;height:10px;border-radius:50%;border:2px solid var(--rp-acc);background:var(--rp-bg);box-sizing:border-box}",
      "#rmdPay .rp-path li:after{content:'';position:absolute;left:8px;top:17px;bottom:0;width:2px;background:var(--rp-line)}",
      "#rmdPay .rp-path li:last-child:after{display:none}",
      "#rmdPay .rp-path li:first-child:before{background:var(--rp-acc)}",
      "#rmdPay .rp-path span{color:var(--rp-mut);display:block;font-size:12px}",
      "#rmdPay .rp-plans{display:grid;gap:10px;margin:0 0 12px}",
      "#rmdPay .rp-plan-b{appearance:none;-webkit-appearance:none;text-align:left;font:inherit;color:inherit;background:var(--rp-panel);border:1.5px solid var(--rp-line);border-radius:16px;padding:13px 15px;display:grid;grid-template-columns:1fr auto;gap:2px 10px;cursor:pointer;transition:transform 140ms var(--rp-ease),border-color 180ms ease,background-color 180ms ease;-webkit-tap-highlight-color:transparent;touch-action:manipulation}",
      "#rmdPay .rp-plan-b:active{transform:scale(0.98)}",
      "#rmdPay .rp-plan-b[aria-checked=true]{border-color:var(--rp-acc);background:var(--rp-acc-soft)}",
      "#rmdPay .rp-pn{font-weight:650;font-size:16px}",
      "#rmdPay .rp-pp{font-weight:700;font-size:16px;font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}",
      "#rmdPay .rp-pp small{font-weight:500;font-size:13px;color:var(--rp-mut)}",
      "#rmdPay .rp-pd{font-size:13px;line-height:1.4;color:var(--rp-mut);grid-column:1/-1}",
      "#rmdPay .rp-badge{display:inline-block;margin-left:8px;font-size:11px;font-weight:700;color:var(--rp-acc);border:1px solid currentColor;border-radius:999px;padding:1px 7px;vertical-align:2px}",
      "#rmdPay .rp-day{font-size:13px;color:var(--rp-mut);text-align:center;margin:0 0 10px;min-height:18px}",
      "#rmdPay .rp-cta{appearance:none;-webkit-appearance:none;width:100%;border:0;border-radius:14px;min-height:52px;font:inherit;font-size:17px;font-weight:650;color:#fff;background:var(--rp-btn);cursor:pointer;transition:transform 140ms var(--rp-ease),opacity 160ms ease;-webkit-tap-highlight-color:transparent;touch-action:manipulation}",
      "#rmdPay .rp-cta:active{transform:scale(0.97)}",
      "#rmdPay .rp-cta:disabled{opacity:.6}",
      "#rmdPay .rp-link{appearance:none;-webkit-appearance:none;background:none;border:0;font:inherit;font-size:15px;color:var(--rp-mut);width:100%;min-height:44px;cursor:pointer}",
      "#rmdPay .rp-fine{font-size:12px;line-height:1.45;color:var(--rp-mut);text-align:center;margin:6px 0 0}",
      "#rmdPay .rp-q{margin:0 0 18px}",
      "#rmdPay .rp-q h3{font-size:15px;font-weight:650;margin:0 0 10px}",
      "#rmdPay .rp-pills{display:flex;flex-wrap:wrap;gap:8px}",
      "#rmdPay .rp-pill{appearance:none;-webkit-appearance:none;font:inherit;font-size:14px;color:inherit;background:var(--rp-panel);border:1.5px solid var(--rp-line);border-radius:999px;min-height:40px;padding:0 15px;cursor:pointer;transition:transform 140ms var(--rp-ease),border-color 160ms ease,background-color 160ms ease;touch-action:manipulation;-webkit-tap-highlight-color:transparent}",
      "#rmdPay .rp-pill:active{transform:scale(0.96)}",
      "#rmdPay .rp-pill[aria-checked=true]{border-color:var(--rp-acc);background:var(--rp-acc-soft)}",
      "#rmdPay .rp-sheet:focus{outline:none}",
      "#rmdPay button:focus-visible{outline:2px solid var(--rp-acc);outline-offset:2px}",
      "@media (prefers-reduced-motion: reduce){#rmdPay .rp-sheet{transform:none;opacity:0;transition:opacity 200ms ease}#rmdPay.in .rp-sheet{opacity:1}#rmdPay .rp-st{transform:none;transition:opacity 200ms ease;transition-delay:0ms}#rmdPay .rp-plan{transition:none;stroke-dashoffset:0}#rmdPay .rp-dot{transition:none;opacity:1}}"
    ].join("\n");
    document.head.appendChild(st);
  }

  /* ---------- markup ---------- */
  function stagger() { var i = 0; return function (h) { return h.replace('class="', 'style="--i:' + (i++) + '" class="rp-st '); }; }
  function pills(name, items, cur) {
    return '<div class="rp-pills" role="radiogroup">' + items.map(function (it) {
      return '<button type="button" class="rp-pill" role="radio" data-q="' + name + '" data-v="' + it[0] + '" aria-checked="' + (cur === it[0]) + '">' + esc(it[1]) + '</button>';
    }).join("") + '</div>';
  }
  function onboardingHtml() {
    var g = _goal || {}, s = stagger();
    return s('<p class="rp-eyebrow">ResearchMD plans</p>') +
      s('<h2 class="">Let\u2019s plan your next paper</h2>') +
      s('<p class="rp-sub">Three quick answers so we can show what a plan means for you.</p>') +
      s('<div class="rp-q"><h3>Where are you now?</h3>' + pills("stage", STAGES, g.stage) + '</div>') +
      s('<div class="rp-q"><h3>When is your thesis or next submission due?</h3>' + pills("deadline", DEADLINES, g.deadline) + '</div>') +
      s('<div class="rp-q"><h3>Papers you submitted last year</h3>' + pills("past", PAST, g.past) + '</div>') +
      s('<div class=""><button type="button" class="rp-cta" data-act="goal">Show my plan</button><button type="button" class="rp-link" data-act="skipgoal">Skip</button></div>');
  }
  function previewHtml(pv) {
    var d = pv.draft || {}, secs = d.sections || {}, title = d.title || secs.title || "", text = [];
    Object.keys(secs).forEach(function (k) { if (k !== "title" && typeof secs[k] === "string" && secs[k].trim()) text.push(secs[k].trim()); });
    var st = pv.previewStats || {};
    var rest = Math.max(0, (+st.words || 0) - (+st.shownWords || 0));
    return '<div class="rp-card">' + (title ? '<p class="rp-prev-t">' + esc(title) + '</p>' : "") +
      '<p class="rp-prev-b">' + esc(text.join(" ").replace(/[\s.,;:]+$/, "")) + '\u2026</p>' +
      '<div class="rp-ghost" aria-hidden="true"><i style="width:96%"></i><i style="width:88%"></i><i style="width:92%"></i><i style="width:60%"></i></div>' +
      '<p class="rp-prev-s">' + (rest ? rest.toLocaleString("en-IN") + " more words" : "The rest of your paper") +
      (st.sections ? " \u00b7 " + st.sections + " sections" : "") + (st.references ? " \u00b7 " + st.references + " references" : "") + " written and waiting</p></div>";
  }
  function holdingLine(pl) {
    var h = (pl && pl.holding) || [];
    return h.map(function (x) {
      var left = x.thesisLeft ? "1 thesis and " + x.creditsLeft + " paper credits left" : x.creditsLeft + " paper credits left";
      var end = x.periodEnd ? " until " + new Date(x.periodEnd).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";
      return esc(x.label + ": " + left + end);
    }).join("<br>");
  }
  function mainHtml() {
    var pl = _plans || {}, plans = pl.plans || {}, best = bestValue(plans), M = horizon(), s = stagger();
    var head = (_goal && +_goal.deadline > 0) ? "Your paper, ready to submit by " + monthLabel(M) : "Write your next paper this month";
    var sub = _opts.message || (_opts.preview ? "This is the start of your own paper. Pick a plan to write the rest." : "Pick the plan that fits how much you write. Each paper stays open for 12 months.");
    var past = _goal ? +_goal.past || 0 : 0, hold = holdingLine(pl);
    var cards = ORDER.filter(function (id) { return plans[id]; }).map(function (id) {
      var p = plans[id];
      return '<button type="button" class="rp-plan-b" role="radio" data-plan="' + id + '" aria-checked="' + (id === _sel) + '">' +
        '<span class="rp-pn">' + esc(p.label) + (id === best ? '<span class="rp-badge">Best value</span>' : "") + '</span>' +
        '<span class="rp-pp">' + inr(p.amount) + '<small>' + (p.once ? " once" : " a month") + '</small></span>' +
        '<span class="rp-pd">' + esc(perPaper(id, p)) + (id === "thesis" ? ". Statisticians often charge \u20b95,000 to \u20b915,000 for thesis analysis." : "") + '</span></button>';
    }).join("");
    return s('<p class="rp-eyebrow">ResearchMD</p>') +
      s('<h2 class="">' + esc(head) + '</h2>') +
      s('<p class="rp-sub">' + esc(sub) + (hold ? '<span class="rp-hold">' + hold + '</span>' : "") + '</p>') +
      (_opts.preview ? s('<div class="">' + previewHtml(_opts.preview) + '</div>') : "") +
      s('<div class="rp-card"><div class="rp-chart-w">' + chartSvg(_sel) + '</div><div class="rp-legend"><span><b></b>With <span class="rp-sel-name">' + esc((plans[_sel] || {}).label || "") + '</span></span><span><b class="o"></b>Your pace last year</span></div></div>') +
      s('<div class="rp-tt"><div class="rp-card"><h3>Today</h3><div class="rp-big" data-count="today">0</div><p>' + (past === 1 ? "paper" : "papers") + ' last year</p></div>' +
        '<div class="rp-card rp-to"><h3>By ' + esc(monthLabel(M)) + '</h3><div class="rp-big" data-count="by">0</div><p class="rp-by-unit">papers this plan covers</p></div></div>') +
      s('<ol class="rp-path"><li>Today<span>Question, design and data locked in</span></li><li>This week<span>First full draft with methods and statistics</span></li><li>Next<span>Reviewer comments answered, revisions free</span></li><li>' + esc(monthLabel(M)) + '<span>Submitted to your journal</span></li></ol>') +
      s('<div class="rp-plans" role="radiogroup" aria-label="ResearchMD plans">' + cards + '</div>') +
      s('<div class=""><p class="rp-day" aria-live="polite"></p><button type="button" class="rp-cta" data-act="buy"></button><button type="button" class="rp-link" data-act="close">Not now</button><p class="rp-fine"></p></div>');
  }

  function byCount(id) { var s = series(id); return Math.round(s.plan[s.M]); }
  function refreshSelection() {
    if (!_root) return;
    var plans = (_plans && _plans.plans) || {}, p = plans[_sel] || {};
    var bs = _root.querySelectorAll(".rp-plan-b"), i;
    for (i = 0; i < bs.length; i++) bs[i].setAttribute("aria-checked", String(bs[i].getAttribute("data-plan") === _sel));
    var w = _root.querySelector(".rp-chart-w"); if (w) { w.innerHTML = chartSvg(_sel); G.requestAnimationFrame(drawLine); }
    var nm = _root.querySelector(".rp-sel-name"); if (nm) nm.textContent = p.label || "";
    countUp(_root.querySelector('[data-count="by"]'), byCount(_sel));
    var unit = _root.querySelector(".rp-by-unit");
    if (unit) unit.textContent = _sel === "thesis" ? "thesis paper this plan covers" : _sel === "starter" ? "case reports this plan covers" : "studies this plan covers";
    var cta = _root.querySelector('[data-act="buy"]');
    if (cta) cta.textContent = (_sel === "thesis" ? "Start my thesis paper \u00b7 " : "Start my first paper \u00b7 ") + inr(p.amount) + (p.once ? "" : " a month");
    var day = _root.querySelector(".rp-day");
    if (day) {
      var line = "";
      if (p.once) line = "One payment. Open for 12 months.";
      else if (p.amount) {
        var perDay = Math.round(p.amount / 100 / 30);
        var it = (G.SMD_PRO && typeof G.SMD_PRO.everydayFor === "function") ? G.SMD_PRO.everydayFor(perDay) : "";
        line = "\u20b9" + perDay + " a day" + (it ? ". Less than " + it + "." : ".");
      }
      day.textContent = line;
    }
    var fine = _root.querySelector(".rp-fine");
    if (fine) fine.textContent = p.once ? "Paid once. It does not renew." :
      plat() === "ios" ? "Renews monthly through Apple until you cancel in Settings. Unused credits carry over one month." :
      (G.SMD_IAP && typeof G.SMD_IAP.isPlay === "function" && G.SMD_IAP.isPlay()) ? "Renews monthly through Google Play until you cancel in the Play Store. Unused credits carry over one month." :
      "Paid one month at a time. It does not renew on its own. Unused credits carry over one month.";
  }

  function render(step) {
    var sheet = _root.querySelector(".rp-sheet");
    sheet.innerHTML = '<div class="rp-grab" aria-hidden="true"></div>' + (step === "goal" ? onboardingHtml() : mainHtml());
    if (step !== "goal") {
      refreshSelection();
      countUp(_root.querySelector('[data-count="today"]'), _goal ? +_goal.past || 0 : 0);
    }
    try { sheet.focus({ preventScroll: true }); } catch (e) {}   // the dialog, not a control: no focus ring on open
  }
  function replayStagger() { if (!_root) return; _root.classList.remove("in"); void _root.offsetWidth; _root.classList.add("in"); }

  function onClick(e) {
    var t = e.target && e.target.closest ? e.target.closest("button,[data-scrim]") : null;
    if (!t) return;
    if (t.hasAttribute("data-scrim")) return close();
    var act = t.getAttribute("data-act");
    if (t.hasAttribute("data-q")) {
      _goal = _goal || {};
      _goal[t.getAttribute("data-q")] = t.getAttribute("data-v");
      var sib = t.parentNode.querySelectorAll(".rp-pill"), i;
      for (i = 0; i < sib.length; i++) sib[i].setAttribute("aria-checked", String(sib[i] === t));
      return;
    }
    if (t.hasAttribute("data-plan")) { _sel = t.getAttribute("data-plan"); return refreshSelection(); }
    if (act === "goal" || act === "skipgoal") {
      _goal = _goal || {}; _goal.at = Date.now(); saveGoal(_goal);
      _root.querySelector(".rp-sheet").scrollTop = 0;
      render("main"); replayStagger(); G.requestAnimationFrame(drawLine);
      return;
    }
    if (act === "close") return close();
    if (act === "buy") return buy(t);
  }
  function onKey(e) { if (e.key === "Escape") close(); }

  function buy(btn) {
    if (!(G.SMD_PRO && typeof G.SMD_PRO.buy === "function")) return;
    G.SMD_PRO.buy({ rmdPlan: _sel }, btn);
    // The purchase finishes outside this sheet (Apple sheet or Razorpay); look for the plan for about 30 s.
    var tries = 0;
    function check() {
      if (!_root || ++tries > 8) return;
      fetchPlans().then(function (pl) {
        if (pl && pl.holding && pl.holding.length) return done();
        setTimeout(check, 4000);
      });
    }
    setTimeout(check, 4000);
  }
  function done() {
    if (!_root) return;
    var sheet = _root.querySelector(".rp-sheet");
    sheet.innerHTML = '<div class="rp-grab" aria-hidden="true"></div><p class="rp-st rp-eyebrow" style="--i:0">ResearchMD</p><h2 class="rp-st" style="--i:1">Your plan is on</h2>' +
      '<p class="rp-st rp-sub" style="--i:2">' + holdingLine(_plans) + '</p><p class="rp-st rp-sub" style="--i:3">Tap draft again to write your full paper.</p>' +
      '<button type="button" class="rp-st rp-cta" style="--i:4" data-act="close">Back to my paper</button>';
    replayStagger();
  }

  function close() {
    if (!_root) return;
    var r = _root; _root = null;
    document.removeEventListener("keydown", onKey);
    r.classList.remove("in");
    setTimeout(function () { try { r.parentNode.removeChild(r); } catch (e) {} }, reduced() ? 200 : 460);
    try { if (_lastFocus && _lastFocus.focus) _lastFocus.focus(); } catch (e) {}
  }

  function open(opts) {
    if (disabled()) return;
    _opts = opts || {};
    _sel = _opts.kind === "short" ? "starter" : _opts.kind === "thesis" ? "thesis" : _opts.reason === "plan_short_only" ? "researcher" : "publisher";
    if (_root) { render(_goal ? "main" : "goal"); replayStagger(); G.requestAnimationFrame(drawLine); return; }
    css();
    _goal = loadGoal();
    _lastFocus = document.activeElement;
    _root = document.createElement("div");
    _root.id = ROOT_ID;
    _root.innerHTML = '<div class="rp-scrim" data-scrim></div><div class="rp-sheet" role="dialog" aria-modal="true" aria-label="ResearchMD plans" tabindex="-1"></div>';
    _root.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    document.body.appendChild(_root);
    function show() {
      if (!_root) return;
      render(_goal ? "main" : "goal");
      void _root.offsetWidth;
      _root.classList.add("in");
      G.requestAnimationFrame(drawLine);
    }
    if (_plans && _plans.plans) show();
    else fetchPlans().then(function (pl) { if (pl && pl.plans) show(); else close(); });
  }

  G.SMD_RMD_PAYWALL = {
    open: open,
    close: close,
    onBlock: function (data) { open({ reason: data && data.reason, kind: data && data.kind, message: data && data.error && data.error.message }); },
    onPreview: function (data) { open({ preview: data }); },
    _series: series, _perPaper: perPaper, _bestValue: bestValue
  };
})();
