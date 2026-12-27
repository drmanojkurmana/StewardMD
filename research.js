/* StewardMD - ResearchMD Shell (window.SMD_RESEARCH).
 * ES5 only, buildless, mobile-first.
 * Shell overlay (#researchMD with [hidden]{display:none!important}),
 * navigation, house dark green palette, and screen mounting.
 */
(function (G) {
  "use strict";

  var D = G.document;
  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};

  var FLAG = "smd_research";
  var root = null;
  var currentScreen = "projects";
  var navStack = [];

  /* Escaping helper: one shared helper for all ResearchMD screens per contract. */
  function esc(s) {
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  SMD.esc = esc;

  /* The standalone ResearchMD mark from the logo sheet (brief N): a vertical bar,
   * the R bowl, two parallel diagonal legs. It shares its exact geometry with the
   * header logo (viewBox 0 0 470 589) so every size of the mark is the same shape;
   * each path pins fill="currentColor" stroke="none" because badge CSS sets
   * fill:none on bare svgs and presentation attributes outrank inherited values. */
  var RMD_MARK_PATHS = [
    "M0 0h110v589H0z",
    "M135 0h122a175 175 0 0 1 0 350H135v-85h122a90 90 0 0 0 0-180H135z",
    "M135 372h60l140 217h-60z",
    "M250 372h80l140 217h-80z"
  ];
  function rmdMarkSvg(height, cls) {
    var w = Math.round(height * 470 / 589 * 100) / 100;
    var h = '<svg' + (cls ? ' class="' + cls + '"' : '') + ' viewBox="0 0 470 589" aria-hidden="true" focusable="false" width="' + w + '" height="' + height + '" style="display:block;width:' + w + 'px;height:' + height + 'px">';
    for (var i = 0; i < RMD_MARK_PATHS.length; i++) h += '<path fill="currentColor" stroke="none" d="' + RMD_MARK_PATHS[i] + '"/>';
    return h + '</svg>';
  }
  SMD.mark = rmdMarkSvg;
  G.SMD_RMD_MARK = { svg: rmdMarkSvg };

  /* Native CapacitorHttp plugin reference when available. */
  function capHttp() {
    return (G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins.CapacitorHttp) || G.CapacitorHttp || null;
  }

  var PHI_OVERRIDE_TERMS_VERSION = "rmd-phi-override-v2";
  /* Owner decision 27 Nov 2026: the override is ONE action, the doctor
   * confirming that the flag is a false detection. This is legal copy, so the
   * app's no-em-dash rule does not apply to it. The only em dash is in
   * PHI_OVERRIDE_TITLE, per the approved wording, and must not be "fixed". */
  var PHI_OVERRIDE_TITLE = "Before you send: patient information check";
  var PHI_OVERRIDE_BODY = "This text was flagged because it may contain patient identifiers. If you have checked it and it does not identify any patient, you can continue. Otherwise remove the identifiers first.";
  var PHI_OVERRIDE_CONFIRM = "By continuing, you confirm that the flagged text does not identify any patient. The text will be sent to our AI providers: Runware, which runs OpenAI, Google Gemini and DeepSeek models, and Google Vertex AI (Gemini), whose servers may be outside India. StewardMD logs this override (your user ID, the time, the type of identifier flagged and these terms version) but never the text itself.";
  var PHI_OVERRIDE_BUTTON = "False detection, ignore and go ahead";
  var PHI_OVERRIDE_NEVER_NOTE = "Names, ID numbers and phone numbers can never be sent. Remove them before drafting.";

  var PHI_CATEGORY_LABELS = {
    phone: "Phone number",
    date: "Date",
    dates: "Date",
    dob: "Date of birth",
    admission_date: "Admission or discharge date",
    uhid: "Hospital or registration ID number",
    mrn: "Medical record or hospital ID number",
    aadhaar: "Aadhaar ID number",
    abha: "ABHA health ID or address",
    ssn: "National ID number",
    nhs: "NHS ID number",
    pin: "PIN or postal code (address)",
    address: "Address",
    email: "Email address",
    patient_name: "Name",
    name: "Name",
    id: "ID number"
  };

  function phiCategoryLabel(cat) {
    var key = String(cat || "").toLowerCase();
    if (key && Object.prototype.hasOwnProperty.call(PHI_CATEGORY_LABELS, key)) {
      return PHI_CATEGORY_LABELS[key];
    }
    var cleaned = String(cat || "").replace(/[_-]+/g, " ").replace(/^\s+|\s+$/g, "");
    if (!cleaned) return "Personal or patient identifier";
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }

  function phiBlockedError(categories) {
    var err = new Error("Remove patient identifiers (names, IDs, phone numbers, dates) before drafting.");
    err.code = "phi_blocked";
    err.status = 0;
    err.categories = Array.isArray(categories) ? categories.slice() : [];
    return err;
  }

  function hasPhiModules() {
    return typeof G.SMD_redactPHI === "function" &&
      G.SMD_PHI_INDIA && typeof G.SMD_PHI_INDIA.apply === "function" &&
      G.RMDPhi && typeof G.RMDPhi.scan === "function";
  }

  function scrubPhiInput(val, state, keyName) {
    if (typeof val === "string") {
      if ((keyName === "approvalDate" || keyName === "registrationDate") && /^[A-Za-z]+ (?:19|20)\d{2}$/.test(val.replace(/^\s+|\s+$/g, ""))) {
        return val;
      }
      var raw = val;
      var s = G.SMD_redactPHI(val);
      s = G.SMD_PHI_INDIA.apply(s);
      var hits = G.RMDPhi.scan(s);
      if (hits && hits.length) {
        state.blocked = true;
        for (var hi = 0; hi < hits.length; hi++) {
          var hit = hits[hi];
          var cat = hit && (hit.category || hit.type || hit.kind);
          if (cat && !state.catMap[cat]) {
            state.catMap[cat] = true;
            state.categories.push(cat);
          }
        }
      }
      /* Live BUG-05: scan the RAW input as well. The redactor runs before
       * RMDPhi.scan, so a phone number or date it already replaced was never
       * reported and the doctor never learned it was removed. Identifiers still
       * never leave the phone (the redacted copy below is what gets sent); the
       * removed categories are surfaced so the doctor can fix the source text. */
      if (s !== raw) {
        var rawHits = G.RMDPhi.scan(raw);
        var matchedRemoved = false;
        for (var ri = 0; ri < (rawHits || []).length; ri++) {
          var rHit = rawHits[ri];
          var rMatch = rHit && rHit.match;
          if (rMatch && s.indexOf(rMatch) < 0) {
            matchedRemoved = true;
            var rCat = rHit.category || rHit.type || rHit.kind;
            if (rCat && !state.removedCatMap[rCat]) {
              state.removedCatMap[rCat] = true;
              state.removedCategories.push(rCat);
            }
          }
        }
        /* The redactor also catches labelled names and addresses that scan()
         * cannot name; still tell the doctor something was removed. */
        if (!matchedRemoved && !state.removedCatMap.identifier) {
          state.removedCatMap.identifier = true;
          state.removedCategories.push("identifier");
        }
      }
      return s;
    }
    if (Array.isArray(val)) {
      var arr = new Array(val.length);
      for (var i = 0; i < val.length; i++) {
        arr[i] = scrubPhiInput(val[i], state, "");
      }
      return arr;
    }
    if (val && typeof val === "object") {
      var out = {};
      var keys = Object.keys(val);
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j];
        out[k] = scrubPhiInput(val[k], state, k);
      }
      return out;
    }
    return val;
  }

  function copyWithRedactedInput(body) {
    var copy = {};
    var keys = Object.keys(body);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      copy[k] = body[k];
    }
    var state = { blocked: false, categories: [], catMap: {}, removedCategories: [], removedCatMap: {} };
    copy.input = scrubPhiInput(body.input, state);
    return { body: copy, blocked: state.blocked, categories: state.categories, removedCategories: state.removedCategories };
  }

  function withPhiOverride(body) {
    var next = {};
    if (body && typeof body === "object") {
      var keys = Object.keys(body);
      for (var i = 0; i < keys.length; i++) {
        next[keys[i]] = body[keys[i]];
      }
    }
    next.phiOverride = {
      accepted: true,
      termsVersion: PHI_OVERRIDE_TERMS_VERSION,
      condition: "false_positive"
    };
    return next;
  }

  /* Names, ID numbers and phone numbers are never overridable. The server
   * refuses them and the app refuses them again, so a stale server cannot
   * offer a choice for text that must never be sent. */
  var PHI_NEVER_CATEGORIES = {
    patient_name: 1,
    name: 1,
    aadhaar: 1,
    abha: 1,
    ssn: 1,
    nhs: 1,
    mrn: 1,
    uhid: 1,
    id: 1,
    phone: 1
  };

  function phiNeverOverridable(categories) {
    var list = Array.isArray(categories) ? categories : [];
    for (var i = 0; i < list.length; i++) {
      var cat = String(list[i] || "").toLowerCase();
      if (PHI_NEVER_CATEGORIES[cat]) return true;
    }
    return false;
  }

  function phiOverrideHost() {
    var host = root;
    if (!host && D && typeof D.querySelector === "function") {
      host = D.querySelector("#researchMD");
    }
    if (host && typeof host.appendChild === "function" && D && typeof D.createElement === "function") {
      return host;
    }
    return null;
  }

  var activePhiOverrideCancel = null;

  /* canOverride true renders the one confirmation action; false renders the
   * never-overridable block with no override button at all. */
  function openPhiOverrideDialog(categories, canOverride, originalErr) {
    var host = phiOverrideHost();
    if (!host) return Promise.reject(originalErr);

    if (typeof activePhiOverrideCancel === "function") {
      activePhiOverrideCancel();
    }

    try { injectCSS(); } catch (e) {}

    var back = D.createElement("div");
    if (!back || typeof back.querySelector !== "function") {
      return Promise.reject(originalErr);
    }

    var catList = [];
    var seenLabel = {};
    var rawCats = Array.isArray(categories) ? categories : [];
    for (var i = 0; i < rawCats.length; i++) {
      var lbl = phiCategoryLabel(rawCats[i]);
      if (!seenLabel[lbl]) {
        seenLabel[lbl] = true;
        catList.push(lbl);
      }
    }
    if (!catList.length) {
      catList.push("Personal or patient identifier");
    }

    var itemsHtml = "";
    for (var j = 0; j < catList.length; j++) {
      itemsHtml += "<li>" + esc(catList[j]) + "</li>";
    }

    back.className = "rmd-modal-backdrop";
    back.id = "rmdPhiOverrideModal";
    back.innerHTML =
      '<div class="rmd-modal-card rmd-phi-ovr-card" role="dialog" aria-modal="true" aria-labelledby="rmdPhiOverrideTitle"' + (canOverride ? ' aria-describedby="rmdPhiOverrideLead"' : "") + ' tabindex="-1">' +
        '<div class="rmd-modal-header rmd-modal-warn">' +
          '<h3 id="rmdPhiOverrideTitle">' + PHI_OVERRIDE_TITLE + '</h3>' +
        '</div>' +
        '<div class="rmd-phi-ovr-body">' +
          '<div class="rmd-phi-ovr-cats-wrap">' +
            '<p class="rmd-phi-ovr-cats-lead">Flagged identifier types</p>' +
            '<ul class="rmd-phi-ovr-cats">' + itemsHtml + '</ul>' +
          '</div>' +
          (canOverride
            ? '<p class="rmd-phi-ovr-lead" id="rmdPhiOverrideLead">' + PHI_OVERRIDE_BODY + '</p>' +
              '<p class="rmd-phi-ovr-confirm">' + PHI_OVERRIDE_CONFIRM + '</p>'
            : '<p class="rmd-phi-ovr-note"><em>' + PHI_OVERRIDE_NEVER_NOTE + '</em></p>') +
        '</div>' +
        '<div class="rmd-modal-footer rmd-phi-ovr-footer">' +
          '<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-phi-edit="1">Edit my text</button>' +
          (canOverride
            ? '<button type="button" class="rmd-btn rmd-btn-primary" data-rmd-phi-send="1">' + PHI_OVERRIDE_BUTTON + '</button>'
            : "") +
        '</div>' +
      '</div>';

    var card = back.querySelector('[role="dialog"]');
    var editBtn = back.querySelector('[data-rmd-phi-edit="1"]');
    var sendBtn = back.querySelector('[data-rmd-phi-send="1"]');

    if (!card || !editBtn) {
      return Promise.reject(originalErr);
    }

    host.appendChild(back);

    var prevFocused = null;
    try { prevFocused = D.activeElement || null; } catch (fe) { prevFocused = null; }

    function focusables() {
      var list = [editBtn];
      if (sendBtn) list.push(sendBtn);
      return list;
    }

    return new Promise(function (resolve, reject) {
      var settled = false;
      var keyHandler = null;

      function cleanup() {
        if (back.parentNode) back.parentNode.removeChild(back);
        if (keyHandler && D && typeof D.removeEventListener === "function") {
          D.removeEventListener("keydown", keyHandler);
        }
        if (activePhiOverrideCancel === cancel) {
          activePhiOverrideCancel = null;
        }
        if (prevFocused && typeof prevFocused.focus === "function") {
          try { prevFocused.focus(); } catch (re) {}
        }
      }

      function cancel() {
        if (settled) return;
        settled = true;
        cleanup();
        reject(originalErr);
      }

      function confirm() {
        if (settled) return;
        if (!sendBtn) return;
        settled = true;
        cleanup();
        resolve();
      }

      activePhiOverrideCancel = cancel;

      editBtn.addEventListener("click", cancel);
      if (sendBtn) sendBtn.addEventListener("click", confirm);
      back.addEventListener("click", function (e) {
        if (e && e.target === back) cancel();
      });

      keyHandler = function (e) {
        if (!e) return;
        if (e.key === "Escape" || e.keyCode === 27) {
          if (typeof e.preventDefault === "function") e.preventDefault();
          if (typeof e.stopPropagation === "function") e.stopPropagation();
          cancel();
          return;
        }
        if (e.key === "Tab") {
          var list = focusables();
          if (!list.length) return;
          var active = null;
          try { active = D.activeElement; } catch (ae) {}
          var idx = list.indexOf(active);
          if (e.shiftKey) {
            if (idx <= 0) {
              if (typeof e.preventDefault === "function") e.preventDefault();
              if (typeof list[list.length - 1].focus === "function") {
                list[list.length - 1].focus();
              }
            }
          } else if (idx === list.length - 1 || idx === -1) {
            if (typeof e.preventDefault === "function") e.preventDefault();
            if (typeof list[0].focus === "function") {
              list[0].focus();
            }
          }
        }
      };

      if (D && typeof D.addEventListener === "function") {
        D.addEventListener("keydown", keyHandler);
      }

      if (editBtn && typeof editBtn.focus === "function") {
        try { editBtn.focus(); } catch (f1) {}
      } else if (typeof card.focus === "function") {
        try { card.focus(); } catch (f2) {}
      }
    });
  }

  function friendlyStatusMsg(statusCode) {
    var st = Number(statusCode) || 0;
    if (st === 0) return "Check your connection and try again.";
    if (st === 401) return "Please sign in again to continue.";
    if (st === 402) return "You have used today's free MaiK Tokens. Add tokens or go Pro to continue.";
    if (st === 403) return "You don't have access to this project. Ask the owner to share it.";
    if (st === 404) return "We couldn't find that item. Refresh and try again.";
    if (st === 408 || st === 504 || st === 524) return "That took too long. Check your connection and try again.";
    if (st === 409) return "Someone updated this record. Refresh to see the latest version.";
    if (st === 429) return "Too many requests just now. Wait a moment and try again.";
    return "Something went wrong on our side. Please try again.";
  }

  function stripRawErrorText(msg) {
    var s = String(msg || "").trim();
    if (!s) return "";
    if (/HTTP\s*\d{3}|Firebase:|firestore|auth\/|Failed to fetch|NetworkError|TypeError:|SyntaxError:|ReferenceError:|Unexpected token|Unexpected end of JSON|is not valid JSON|\bat\s+\S+\s+\(|Cannot read propert|is not a function|is not defined|undefined is not|null is not|permission[_ -]?denied|PERMISSION_DENIED|ECONN|ETIMEDOUT|ENOTFOUND|stack trace|status\s+\d{3}|code\s*:\s*\d{3}|^\d{3}$|\(\s*[45]\d{2}\s*\)|^[45]\d{2}\b/i.test(s)) {
      return "";
    }
    return s;
  }
  SMD.stripRawErrorText = stripRawErrorText;

  function buildCoverEthicsArg(iecRec, iecStatus, iecRef) {
    var ref = String(iecRef || (iecRec && (iecRec.reference || iecRec.number || iecRec.approvalNumber)) || "").replace(/^\s+|\s+$/g, "");
    var board = String((iecRec && (iecRec.board || iecRec.committee || iecRec.iecName || iecRec.committeeName)) || "").replace(/^\s+|\s+$/g, "");
    var consent = String((iecRec && (iecRec.consent || iecRec.consentStatus)) || "").replace(/^\s+|\s+$/g, "");
    if (iecStatus === "waiver" || (iecRec && iecRec.status === "waiver")) {
      return { notRequired: true, reason: "Ethics waiver/exemption as recorded on the Ethics step" + (ref ? " (" + ref + ")" : "") + ".", board: board, number: ref, consent: consent };
    }
    return { notRequired: false, board: board, number: ref, consent: consent };
  }

  /* Crisp shared SVG icons (Feather/Lucide 1.85px stroke) + accessible icon-only button helper. */
  var RMD_ICONS = {
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
    add: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    back: '<polyline points="15 18 9 12 15 6"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    chevron: '<polyline points="6 9 12 15 18 9"/>'
  };
  function rmdIcon(name, size) {
    var sz = size || 18;
    var body = RMD_ICONS[name] || "";
    return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }
  function rmdIconBtn(iconName, ariaLabel, attrs, cls) {
    return '<button type="button" class="rmd-icon-btn' + (cls ? ' ' + cls : '') + '" aria-label="' + esc(ariaLabel) + '" title="' + esc(ariaLabel) + '"' + (attrs ? ' ' + attrs : '') + '>' + rmdIcon(iconName, 18) + '</button>';
  }
  function maikAskHtml(label, size) {
    var M = G.SMD_MAIK_MARK;
    var txt = label || "Ask MaiK";
    var ico = M ? M.html("tile", { size: size || 26 }) : '';
    return ico + '<span>' + (M ? M.label(txt) : esc(txt)) + '</span>';
  }

  function dispatchRequest(method, path, body, options) {
    var headers = { "Accept": "application/json" };
    var opts = { method: method, headers: headers };
    if (body !== undefined && body !== null) {
      headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    var isLongAiRoute = path && /\/(?:ai-draft|paper-card\/explain|extraction\/suggestions|screening-suggestions|grade-suggestions|studies\/auto-add|find-studies|thesis-topics(?:\/refine)?|gap-check|journals\/match|trials\/search|searches)(?:[/?#]|$)/.test(path);
    var timeoutMs = (options && options.timeout) || (isLongAiRoute ? 90000 : 30000);
    opts.timeout = timeoutMs;
    opts.readTimeout = timeoutMs;

    var tokenP;
    try {
      var u = G.SMD_AUTH && G.SMD_AUTH.currentUser;
      tokenP = (u && u.getIdToken) ? u.getIdToken() : Promise.resolve(null);
    } catch (e) { tokenP = Promise.resolve(null); }
    return Promise.resolve(tokenP).then(function (token) {
      if (token) headers["Authorization"] = "Bearer " + token;
      var Http = capHttp();
      if (Http && typeof Http.request === "function") {
        headers["X-SMD-App"] = "smdapp_ddc578ad04b399a332e53e04706433d96803e91c2d373b7d";
        var baseOrigin = G.SMD_API_BASE || (G.location && G.location.origin) || "";
        var reqOpts = {
          url: baseOrigin + "/api/research" + path,
          method: (method || "GET").toUpperCase(),
          headers: headers,
          data: (body !== undefined && body !== null) ? body : undefined,
          connectTimeout: 30000,
          readTimeout: timeoutMs
        };
        return Http.request(reqOpts).then(function (res) {
          var data = res && res.data;
          if (typeof data === "string") {
            try { data = JSON.parse(data); } catch (ex) {}
          }
          var statusCode = (res && res.status) || 200;
          var rpe = rmdPaywallErr(statusCode, data); if (rpe) throw rpe;
          if (statusCode >= 400 || statusCode === 0) {
            var env = (data && data.error) || {};
            var err = new Error(stripRawErrorText(env.message) || friendlyStatusMsg(statusCode));
            err.status = statusCode;
            err.code = env.code || ("http_" + statusCode);
            err.current = data && data.current;
            err.body = data;
            if (data && Array.isArray(data.categories)) err.categories = data.categories.slice();
            err.requestId = env.requestId;
            throw err;
          }
          return data || {};
        });
      }
      return G.fetch("/api/research" + path, opts).then(function (res) {
        return res.text().then(function (txt) {
          var data = null;
          try { data = txt ? JSON.parse(txt) : null; } catch (e) {}
          var rpe = rmdPaywallErr(res.status, data); if (rpe) throw rpe;
          if (!res.ok) {
            var env = (data && data.error) || {};
            var err = new Error(stripRawErrorText(env.message) || friendlyStatusMsg(res.status));
            err.status = res.status;
            err.code = env.code || ("http_" + res.status);
            err.current = data && data.current;
            err.body = data;
            if (data && Array.isArray(data.categories)) err.categories = data.categories.slice();
            err.requestId = env.requestId;
            throw err;
          }
          return data || {};
        });
      });
    }).catch(function (e) {
      var msg = String((e && (e.message || e.errorMessage || e.code)) || "");
      var isTout = (e && (e.code === "timeout" || e.code === "SocketTimeoutException" || e.code === "http_504" || e.code === "http_408" || e.status === 504 || e.status === 408)) ||
        /SocketTimeoutException|timed?\s*out|ETIMEDOUT/i.test(msg) || (e && (e.name === "TimeoutError" || e.name === "AbortError"));
      if (isTout) {
        var tout = new Error("MaiK is taking longer than usual. Try again.");
        tout.code = "timeout";
        tout.status = 408;
        throw tout;
      }
      if (e && e.code) throw e;
      var net = new Error("Check your connection and try again.");
      net.code = "network";
      net.status = 0;
      throw net;
    });
  }

  /* Phase 2 API client: calls stewardmd.in/api/research/v1 per the frozen
   * contracts (docs/research/contracts/phase-2). Firebase ID token from
   * SMD_AUTH when present; errors normalize to {code, status, current}. */
  function apiRequest(method, path, body, options) {
    var isAiDraft = String(method || "").toUpperCase() === "POST" && path && /\/ai-draft(\?|$)/.test(path);
    var isPoJobs = String(method || "").toUpperCase() === "POST" && path && /\/jobs(\?|$)/.test(path);
    var supportsPhiOverride = isAiDraft || isPoJobs;
    var sendBody = body;
    var clientBlockedErr = null;
    var phiRemovedCats = [];

    if (isAiDraft && body && body.input !== undefined && body.input !== null) {
      if (!hasPhiModules()) {
        return Promise.reject(phiBlockedError([]));
      }
      try {
        var phiRes = copyWithRedactedInput(body);
        sendBody = phiRes.body;
        if (phiRes.blocked) {
          clientBlockedErr = phiBlockedError(phiRes.categories);
        }
        phiRemovedCats = phiRes.removedCategories || [];
      } catch (phiEx) {
        return Promise.reject(phiBlockedError([]));
      }
    }

    /* A client-side hit is a hard block (no dialog, nothing sent). The dialog
     * opens only from a server 422: the one-action override when the server
     * marks it overridable, or the block with no override button for a
     * never-overridable hit. */
    if (clientBlockedErr) {
      return Promise.reject(clientBlockedErr);
    }

    return dispatchRequest(method, path, sendBody, options).then(function (data) {
      /* Live BUG-05: report which identifier types the redactor removed so the
       * shared AI bar can tell the doctor. Categories only; never the text. */
      if (isAiDraft && phiRemovedCats.length && data && typeof data === "object") {
        data._phiRemovedCategories = phiRemovedCats.slice();
      }
      return data;
    }).catch(function (err) {
      if (supportsPhiOverride && err && err.status === 422 && err.code === "phi_blocked" && err.body) {
        var cats = err.categories || (Array.isArray(err.body.categories) ? err.body.categories : []);
        var never = phiNeverOverridable(cats);
        var serverOverridable = err.body.overridable === true;
        /* A never-overridable hit still shows the block with no override
         * button; a low-risk hit opens the one-action dialog only when the
         * server itself marks it overridable (its switch is on). */
        if (never || serverOverridable) {
          return openPhiOverrideDialog(cats, serverOverridable && !never, err).then(function () {
            /* F-05: resend the same redacted input as the first request,
             * nothing else. withPhiOverride only adds the override object. */
            return dispatchRequest(method, path, withPhiOverride(sendBody), options);
          });
        }
      }
      throw err;
    });
  }

  function apiUpload(path, formData) {
    var headers = { "Accept": "application/json" };
    var tokenP;
    try {
      var u = G.SMD_AUTH && G.SMD_AUTH.currentUser;
      tokenP = (u && u.getIdToken) ? u.getIdToken() : Promise.resolve(null);
    } catch (e) { tokenP = Promise.resolve(null); }
    return Promise.resolve(tokenP).then(function (token) {
      if (token) headers["Authorization"] = "Bearer " + token;
      return G.fetch("/api/research" + path, { method: "POST", headers: headers, body: formData });
    }).then(function (res) {
      return res.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) {}
        if (!res.ok) {
          var env = (data && data.error) || {};
          var err = new Error(stripRawErrorText(env.message) || "Upload couldn't finish. Check your connection or try a smaller file.");
          err.status = res.status;
          err.code = env.code || ("http_" + res.status);
          throw err;
        }
        return data || {};
      });
    }).catch(function (e) {
      if (e && e.code) throw e;
      var net = new Error("Check your connection and try again.");
      net.code = "network";
      net.status = 0;
      throw net;
    });
  }

  /* ResearchMD plans (2026-12-28): a paper draft refused for a plan, or the one free preview, opens the plans
   * sheet. The preview comes back as an error so no screen saves the cut draft as the manuscript. */
  function rmdPaywallErr(status, data) {
    if (!data || data.paywall !== "research") return null;
    var P = G.SMD_RMD_PAYWALL;
    if (data.preview === true) {
      try { if (P) P.onPreview(data); } catch (e) {}
      var pe = new Error("Your free preview is ready. Pick a plan to write the full paper.");
      pe.status = 402; pe.code = "paper_preview"; pe.body = data;
      return pe;
    }
    if (status === 402) { try { if (P) P.onBlock(data); } catch (e) {} }
    return null;
  }
  SMD.api = { request: apiRequest, upload: apiUpload };
  /* A tutorial reopened after the app was closed needs its practice server too,
   * not only one launched in this session. research-tutorial.js loads first. */
  if (typeof SMD.installTutorialApi === "function") SMD.installTutorialApi();

  /* Shared Phase 2 screen helpers (one escaping helper above, one date
   * formatter, one error banner, one download path). */
  function fmtTs(ts) {
    if (!ts) return "";
    try {
      var d = new Date(ts);
      return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) +
        " " + d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
    } catch (e) { return ""; }
  }

  function friendlyError(err) {
    var e = err || {};
    var code = e.code || "";
    var status = e.status || 0;
    if (!status && String(code).indexOf("http_") === 0) {
      status = parseInt(String(code).slice(5), 10) || 0;
    }
    if (!code && !status) {
      if (/SocketTimeoutException|timed?\s*out|ETIMEDOUT/i.test(String(e.message || ""))) {
        return { message: "MaiK is taking longer than usual. Try again.", action: "retry", actionLabel: "Try again" };
      }
      var cleanMsg = stripRawErrorText(e.message);
      return { message: cleanMsg || "Check your connection and try again.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "link_unrecognised") {
      return { message: e.message || "We could not recognise this link. Check the link and try again.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "paper_not_found") {
      return { message: "We could not find this study. Check the link.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "not_needed") {
      return { message: e.message || "An explanation is not needed for this study.", action: "retry", actionLabel: "Close" };
    }
    if (code === "unauthorized" || status === 401) {
      return { message: "Please sign in to use ResearchMD.", action: "signin", actionLabel: "Sign in" };
    }
    if (code === "project_not_found") {
      return { message: "We could not open this project on your account.", action: "save-or-back", actionLabel: "" };
    }
    if (code === "not_member" || code === "forbidden" || status === 403) {
      return {
        message: "We could not open this project on your account.",
        sub: "Only the project owner can fix this. Ask them to add you as an editor.",
        action: "back", actionLabel: "Back to projects"
      };
    }
    if (code === "invalid_search") {
      var msg = String(e.message || "");
      if (/semantic scholar/i.test(msg)) {
        return { message: "Semantic Scholar is not available yet. Please search PubMed, Europe PMC, or Crossref instead.", action: "retry", actionLabel: "Try again" };
      }
      if (/filter/i.test(msg)) {
        return { message: "One of the search filters is not supported for this database. Clear extra filters and try again.", action: "retry", actionLabel: "Try again" };
      }
      if (/date/i.test(msg)) {
        return { message: "Please enter a valid date upper bound (YYYY-MM-DD) and try again.", action: "retry", actionLabel: "Try again" };
      }
      if (/query/i.test(msg)) {
        return { message: "Search query must be between 1 and 4,000 characters.", action: "retry", actionLabel: "Try again" };
      }
      if (/contact_email|not configured/i.test(msg)) {
        return { message: "Literature search needs server contact setup before connecting. Please try again later.", action: "retry", actionLabel: "Try again" };
      }
      return { message: "Check your search query, filters, or database selection and try again.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "search_rate_limited" || status === 429) {
      if (/100 requests|off-peak/i.test(String(e.message || ""))) {
        return { message: "This search matched too many articles for daytime PubMed limits. Narrow your query (e.g. add trial or a date range) or use Europe PMC.", action: "retry", actionLabel: "Try again" };
      }
      return { message: "Database rate limit reached. Wait a moment and try again, or try Europe PMC.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "search_unconfigured") {
      return { message: "Literature search is temporarily unavailable on the server. Please try again later.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "search_failed") {
      return { message: "The database search could not finish. Narrow your query or try another database.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "paper_credit_needed" || code === "paper_preview") {
      return { message: e.message || "Writing papers needs a ResearchMD plan.", action: "rmdplans", actionLabel: "See plans" };
    }
    if (code === "insufficient_credits" || status === 402) {
      return { message: "You need more MaiK tokens for this step.", action: "credits", actionLabel: "Add tokens" };
    }
    if (code === "token_mismatch" || code === "token_missing") {
      return { message: e.message || "Token preservation failure (values changed or missing)", action: "retry", actionLabel: "Try again" };
    }
    if (code === "no_project") {
      return { message: e.message || "Save or create a synced project first to use MaiK summaries.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "phi_blocked") {
      return { message: e.message || "Patient identifiers were detected. Remove names, hospital numbers, phone numbers, addresses or emails and try again.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "invalid_draft") {
      /* The AI's reply missed required fields (seen live on CTRI); nothing was charged as a stored draft. */
      return { message: e.message || "MaiK did not return a complete draft this time. Try again.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "empty_draft") {
      return { message: e.message || "MaiK returned an empty draft. Check your connection and try again.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "gate_failed") {
      return { message: e.message || "This section needs a fix before exporting. Check your results and references, then try again.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "consent_needed") {
      return { message: e.message || "Please confirm there are no patient names left in your thesis before continuing.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "publication_consent_required") {
      return { message: "Confirm the patient's written consent first.", action: "pubconsent", actionLabel: "Open Publication consent" };
    }
    if (code === "manuscript_not_found") {
      return { message: "Draft the manuscript first.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "ceiling_bytes" || status === 413) {
      return { message: "This file is too large for server upload (limit 25 MB). Upload a smaller file or a Word (.docx) document.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "ceiling_input_tokens") {
      return { message: "This text is too large for a single AI call. Try trimming appendices or drafting section by section.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "docx_needs_pdf") {
      return { message: e.message || "Please upload a valid .docx or PDF file.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "storage_unavailable" || code === "queue_unavailable") {
      return { message: "Server document OCR is unavailable right now. Export as selectable-text PDF or .docx and upload again.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "invalid_multipart" || code === "missing_file" || code === "file_type") {
      return { message: e.message || "The uploaded file could not be processed. Try a selectable-text PDF or Word (.docx) file.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "invalid_protocol" || code === "invalid_study" || code === "invalid_extraction") {
      return { message: e.message || "Check the required fields and try again.", action: "none", actionLabel: "" };
    }
    var isTimeout = code === "timeout" || code === "timed_out" || code === "SocketTimeoutException" ||
      code === "http_502" || code === "http_504" || code === "http_524" || code === "http_408" ||
      status === 502 || status === 504 || status === 524 || status === 408 ||
      /SocketTimeoutException|timed?\s*out|ETIMEDOUT|origin_response_timeout/i.test(String(code + " " + (e.message || "")));
    if (isTimeout) {
      return { message: "MaiK is taking longer than usual. Try again.", action: "retry", actionLabel: "Try again" };
    }
    if (code === "network" || status === 0 || status >= 500) {
      return { message: "No connection right now. Your work is saved; try again in a moment.", action: "retry", actionLabel: "Try again" };
    }
    return { message: "Something went wrong on our side.", action: "retry", actionLabel: "Try again" };
  }

  function errHtml(err, retryAttr) {
    var e = err || {};
    var f = friendlyError(e);
    var isValOnly = f.action === "none";
    var h = '<div class="rmd-banner ' + (isValOnly ? 'rmd-banner-warn' : 'rmd-banner-error') + '" role="alert">';
    h += '<strong>' + esc(f.message) + '</strong>';
    if (f.sub) h += '<span class="rmd-banner-sub">' + esc(f.sub) + '</span>';
    if (isValOnly) {
      // Client-side validation error: guide the user to fix fields; never show a useless Try again button.
    } else if (f.action === "signin") {
      h += '<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-action="signin">' + esc(f.actionLabel) + '</button>';
    } else if (f.action === "rmdplans") {
      h += '<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-action="rmdplans">' + esc(f.actionLabel) + '</button>';
    } else if (f.action === "credits") {
      h += '<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-action="credits">' + esc(f.actionLabel) + '</button>';
    } else if (f.action === "save-or-back") {
      var p = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
      if (p && !p.serverId) h += '<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-action="save">Save it to my account</button>';
      h += '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-action="projects">Back to projects</button>';
    } else if (f.action === "pubconsent") {
      h += '<button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" data-rmd-action="pubconsent">' + esc(f.actionLabel || "Open Publication consent") + '</button>';
    } else if (f.action === "back") {
      h += '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-action="projects">' + esc(f.actionLabel) + '</button>';
    } else if (retryAttr) {
      h += '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="' + esc(retryAttr) + '">Try again</button>';
    } else {
      h += '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-action="retry">Try again</button>';
    }
    if (!isValOnly && (e.code || e.status) && e.code !== "link_unrecognised") {
      h += '<details class="rmd-banner-details"><summary>Details for support</summary>';
      h += '<span class="rmd-banner-code">Code: ' + esc(e.code || "unknown") + '</span>';
      h += '</details>';
    }
    h += '</div>';
    return h;
  }

  function orbHtml(label, sublabel, steps) {
    var cleanLbl = String(label || "Working").replace(/(?:\.\.\.|\u2026|&#8230;)+\s*$/, "") || "Working";
    var h = '<div class="rmd-orb-card" role="status" aria-live="polite">';
    h += '<div class="rmd-orb-head">';
    h += '  <div class="rmd-orb-loader" aria-hidden="true"><span></span></div>';
    h += '  <div class="rmd-orb-copy">';
    h += '    <strong class="rmd-loading-title">' + esc(cleanLbl) + '&#8230;</strong>';
    if (sublabel) h += '    <span class="rmd-loading-sub">' + esc(sublabel) + '</span>';
    h += '  </div>';
    h += '</div>';
    if (Array.isArray(steps) && steps.length) {
      h += '<div class="rmd-orb-steps" aria-hidden="true">';
      for (var i = 0; i < steps.length; i++) {
        h += '<span class="rmd-orb-step">' + esc(steps[i]) + '</span>';
      }
      h += '</div>';
    }
    h += '<div class="rmd-shimmer-track" aria-hidden="true"><span></span></div>';
    h += '</div>';
    return h;
  }

  var elapsedClockTimer = null;
  var waitSnakeRegistry = {};
  var aiSnakeSeq = 0;

  function findAncestorWithAttr(el, attrName) {
    var cur = el;
    while (cur && cur.nodeType === 1) {
      if (cur.getAttribute && cur.getAttribute(attrName) != null) return cur;
      cur = cur.parentNode;
    }
    return null;
  }

  function closeWaitSnakeSlot(slotId) {
    if (!slotId || !waitSnakeRegistry[slotId]) return;
    var reg = waitSnakeRegistry[slotId];
    if (reg.hostWrap) stopWaitSnake(reg.hostWrap);
    delete waitSnakeRegistry[slotId];
  }

  function ensureWaitSnakeHostMounted(reg, slot) {
    if (!D || !reg || !slot) return;
    if (reg.hostWrap && reg.hostWrap.querySelector && reg.hostWrap.querySelector("canvas")) {
      if (reg.hostWrap.parentNode !== slot) {
        slot.innerHTML = "";
        slot.appendChild(reg.hostWrap);
      }
      return;
    }
    slot.innerHTML = "";
    var hostWrap = D.createElement("div");
    slot.appendChild(hostWrap);
    reg.hostWrap = hostWrap;
    reg.handle = mountWaitSnake(hostWrap, {
      theme: "research",
      title: reg.title || "ResearchMD Wait Snake",
      subtitle: reg.subtitle || "Play while ResearchMD completes your request"
    });
  }

  function reconcileWaitSnakes(rootEl) {
    if (!D || !D.querySelectorAll) return;
    var scope = (rootEl && rootEl.querySelectorAll) ? rootEl : D;
    var wraps = scope.querySelectorAll("[data-rmd-snake-offer-wrap]");
    var i;
    for (i = 0; i < wraps.length; i++) {
      var wrap = wraps[i];
      var slotId = wrap.getAttribute("data-rmd-snake-offer-wrap");
      if (!slotId) continue;
      var reg = waitSnakeRegistry[slotId];
      if (!reg || !reg.open) continue;
      var slot = D.getElementById ? D.getElementById(slotId) : null;
      if (!slot) continue;
      if (wrap.hasAttribute("hidden")) wrap.removeAttribute("hidden");
      if (slot.hasAttribute("hidden")) slot.removeAttribute("hidden");
      ensureWaitSnakeHostMounted(reg, slot);
      var btn = wrap.querySelector('[data-rmd-snake-toggle="' + slotId + '"]');
      if (btn) {
        btn.setAttribute("aria-expanded", "true");
        if (btn.textContent !== "Hide Snake") btn.textContent = "Hide Snake";
      }
    }
    if (D.body && D.getElementById) {
      for (var k in waitSnakeRegistry) {
        if (!Object.prototype.hasOwnProperty.call(waitSnakeRegistry, k)) continue;
        var liveSlot = D.getElementById(k);
        if (!liveSlot || !D.body.contains(liveSlot)) {
          closeWaitSnakeSlot(k);
        }
      }
    }
  }

  function bindWaitSnakeDelegation() {
    if (!D || !D.addEventListener || G.__rmdSnakeDelegated) return;
    G.__rmdSnakeDelegated = true;
    D.addEventListener("click", function (ev) {
      var tgt = ev && ev.target;
      var btn = findAncestorWithAttr(tgt, "data-rmd-snake-toggle");
      if (!btn) return;
      var slotId = btn.getAttribute("data-rmd-snake-toggle");
      if (!slotId) return;
      var titleAttr = btn.getAttribute("data-rmd-snake-title") || "ResearchMD Wait Snake";
      var subAttr = btn.getAttribute("data-rmd-snake-sub") || "Play while ResearchMD completes your request";
      var reg = waitSnakeRegistry[slotId];
      if (!reg) {
        reg = { open: false, hostWrap: null, handle: null, title: titleAttr, subtitle: subAttr };
        waitSnakeRegistry[slotId] = reg;
      } else {
        reg.title = titleAttr;
        reg.subtitle = subAttr;
      }
      reg.open = !reg.open;
      var slot = D.getElementById ? D.getElementById(slotId) : null;
      var wrap = findAncestorWithAttr(btn, "data-rmd-snake-offer-wrap");
      btn.setAttribute("aria-expanded", reg.open ? "true" : "false");
      btn.textContent = reg.open ? "Hide Snake" : "Play Snake";
      if (reg.open) {
        if (wrap && wrap.hasAttribute("hidden")) wrap.removeAttribute("hidden");
        if (slot) {
          slot.removeAttribute("hidden");
          ensureWaitSnakeHostMounted(reg, slot);
        }
      } else {
        if (reg.hostWrap) stopWaitSnake(reg.hostWrap);
        reg.hostWrap = null;
        reg.handle = null;
        if (slot) {
          slot.innerHTML = "";
          slot.setAttribute("hidden", "true");
        }
      }
    });
  }

  function snakeOfferHtml(slotId, opts) {
    if (!slotId) return "";
    bindWaitSnakeDelegation();
    var o = opts || {};
    var title = o.title || "ResearchMD Wait Snake";
    var subtitle = o.subtitle || "Play while ResearchMD completes your request";
    var reg = waitSnakeRegistry[slotId];
    if (!reg && o.autoOpen) {
      reg = { open: true, hostWrap: null, handle: null, title: title, subtitle: subtitle };
      waitSnakeRegistry[slotId] = reg;
    } else if (reg) {
      reg.title = title;
      reg.subtitle = subtitle;
    }
    var isOpen = !!(reg && reg.open);
    var wrapHidden = !!(o.hiddenUntilSlow && !isOpen);
    var promptCopy = o.prompt || "Loading may take time. Wanna play Snake game meanwhile?";
    var h = [];
    h.push('<div class="rmd-snake-offer" data-rmd-snake-offer-wrap="' + esc(slotId) + '"' + (wrapHidden ? ' hidden="hidden"' : '') + '>');
    h.push('  <div class="rmd-snake-offer-bar">');
    h.push('    <span class="rmd-snake-offer-copy">' + esc(promptCopy) + '</span>');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-snake-toggle="' + esc(slotId) + '" data-rmd-snake-title="' + esc(title) + '" data-rmd-snake-sub="' + esc(subtitle) + '" aria-expanded="' + (isOpen ? "true" : "false") + '">' + (isOpen ? "Hide Snake" : "Play Snake") + '</button>');
    h.push('  </div>');
    h.push('  <div id="' + esc(slotId) + '" class="rmd-po-snake-slot"' + (isOpen ? '' : ' hidden="hidden"') + '></div>');
    h.push('</div>');
    return h.join("");
  }

  function syncElapsedClocks() {
    if (!D || !D.querySelectorAll) return;
    var els = D.querySelectorAll("[data-rmd-elapsed-start]");
    var now = Date.now();
    if (els && els.length) {
      for (var i = 0; i < els.length; i++) {
        var startTs = Number(els[i].getAttribute("data-rmd-elapsed-start") || 0) || now;
        var sec = Math.max(0, Math.floor((now - startTs) / 1000));
        var prefix = els[i].getAttribute("data-rmd-elapsed-prefix") || "Elapsed: ";
        var nextTxt = prefix + sec + "s";
        if (els[i].textContent !== nextTxt) els[i].textContent = nextTxt;
        if (sec >= 20) {
          var box = findAncestorWithAttr(els[i], "role") || els[i].parentNode;
          if (box && box.querySelectorAll) {
            var hiddenOffers = box.querySelectorAll("[data-rmd-snake-offer-wrap][hidden]");
            for (var hi = 0; hi < hiddenOffers.length; hi++) {
              hiddenOffers[hi].removeAttribute("hidden");
            }
          }
        }
      }
    }
    reconcileWaitSnakes(D);
  }

  function ensureElapsedClockTimer() {
    if (elapsedClockTimer != null || typeof setInterval !== "function") return;
    elapsedClockTimer = setInterval(syncElapsedClocks, 1000);
  }

  function stopElapsedClockTimer() {
    if (elapsedClockTimer != null && typeof clearInterval === "function") {
      clearInterval(elapsedClockTimer);
      elapsedClockTimer = null;
    }
  }

  function stopWaitSnake(slotEl) {
    if (!slotEl || !slotEl.__smdWaitSnake) return;
    try {
      if (typeof slotEl.__smdWaitSnake.stop === "function") slotEl.__smdWaitSnake.stop();
    } catch (e) {}
    slotEl.__smdWaitSnake = null;
  }

  function mountWaitSnake(slotEl, opts) {
    if (!D || !slotEl) return null;
    opts = opts || {};
    ensureElapsedClockTimer();
    if (slotEl.__smdWaitSnake && slotEl.querySelector && slotEl.querySelector("canvas")) {
      return slotEl.__smdWaitSnake;
    }
    var mountOpts = {
      theme: opts.theme || "research",
      title: opts.title || "Wait Snake",
      subtitle: opts.subtitle || "Play while ResearchMD completes your request"
    };
    if (G.SMD_SNAKE && typeof G.SMD_SNAKE.mount === "function") {
      try {
        slotEl.__smdWaitSnake = G.SMD_SNAKE.mount(slotEl, mountOpts);
      } catch (e) {}
      return slotEl.__smdWaitSnake || null;
    }
    if (!D.head || D.getElementById("rmdSnakeLoaderScript")) return null;
    var sc = D.createElement("script");
    sc.id = "rmdSnakeLoaderScript";
    sc.src = "/connect-agent-snake.js?v=snk2";
    sc.async = true;
    sc.onload = function () {
      if (D.body && D.body.contains(slotEl) && G.SMD_SNAKE && typeof G.SMD_SNAKE.mount === "function") {
        try {
          slotEl.__smdWaitSnake = G.SMD_SNAKE.mount(slotEl, mountOpts);
        } catch (e2) {}
      }
    };
    D.head.appendChild(sc);
    return null;
  }

  function queryEuropePmcDirect(queryStr, pageSize) {
    var q = String(queryStr || "").replace(/^\s+|\s+$/g, "");
    if (!q || typeof G.fetch !== "function") return Promise.resolve({ hitCount: 0, results: [] });
    var n = Math.max(5, Math.min(30, Number(pageSize) || 20));
    var url = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=" +
      encodeURIComponent("(" + q + ") AND HAS_PMID:Y") +
      "&format=json&resultType=core&pageSize=" + n;
    var ctrl = typeof G.AbortController === "function" ? new G.AbortController() : null;
    var tid = ctrl && typeof setTimeout === "function" ? setTimeout(function () {
      try { ctrl.abort(); } catch (e) {}
    }, 9000) : null;
    return G.fetch(url, ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) {
        if (!r || !r.ok) {
          var epErr = new Error("Check your connection and try again.");
          epErr.status = r ? r.status : 0;
          epErr.code = r ? ("http_" + r.status) : "network";
          throw epErr;
        }
        return r.json();
      })
      .then(function (data) {
        if (tid != null && typeof clearTimeout === "function") clearTimeout(tid);
        var raw = (data && data.resultList && data.resultList.result) || [];
        var out = [];
        for (var i = 0; i < raw.length; i++) {
          var row = raw[i];
          if (!row) continue;
          var auths = [];
          if (row.authorString) {
            var sp = String(row.authorString).split(",");
            for (var ai = 0; ai < sp.length && auths.length < 5; ai++) {
              var nm = sp[ai].replace(/^\s+|\s+$/g, "");
              if (nm) auths.push(nm);
            }
          }
          out.push({
            source: "europe_pmc",
            sources: ["europe_pmc"],
            pmid: row.pmid ? String(row.pmid) : "",
            doi: row.doi ? String(row.doi) : "",
            title: String(row.title || "Untitled study").replace(/\.$/, ""),
            authors: auths,
            journal: String(row.journalTitle || ""),
            year: row.pubYear ? Number(row.pubYear) : null,
            abstract: String(row.abstractText || ""),
            freeFullText: row.isOpenAccess === "Y" || !!row.pmcid
          });
        }
        return { hitCount: Number(data && data.hitCount) || out.length, results: out };
      })
      .catch(function (err) {
        if (tid != null && typeof clearTimeout === "function") clearTimeout(tid);
        throw err;
      });
  }

  function loadingHtml(label, sublabel) {
    return '<div class="rmd-loading rmd-loading-box" aria-live="polite">' + orbHtml(label || "Loading", sublabel || "") + '</div>';
  }

  function reasonLabel(code, reasons) {
    if (!code) return "";
    for (var i = 0; i < (reasons || []).length; i++) {
      if (reasons[i].code === code) return reasons[i].label || code;
    }
    return code;
  }

  /* One save/share path for every ResearchMD export. In the native app an
   * <a download> click does nothing, so files go through Filesystem + Share
   * (same pattern as share-card.js). The blob path stays for the test harness. */
  function isNativeApp() {
    var C = typeof window !== "undefined" ? window.Capacitor : null;
    if (!C) return false;
    if (typeof C.isNativePlatform === "function") return !!C.isNativePlatform();
    return !!(C.platform && C.platform !== "web");
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(",")[1] || ""); };
      r.onerror = function () { reject(r.error || new Error("read_failed")); };
      r.readAsDataURL(blob);
    });
  }

  function isShareCancel(err) {
    if (!err) return false;
    if (err.name === "AbortError") return true;
    return /cancel/i.test(String(err.message || err));
  }

  function haptic(kind) {
    try {
      var H = G && G.SMD_HAPTICS;
      if (!H) return;
      if (typeof H[kind] === "function") H[kind]();
      else if (typeof H.action === "function") H.action(kind);
    } catch (e) {}
  }

  function saveFile(filename, blob, title) {
    return new Promise(function (resolve, reject) {
      if (isNativeApp() && window.Capacitor.Plugins &&
          window.Capacitor.Plugins.Filesystem && window.Capacitor.Plugins.Share) {
        blobToBase64(blob).then(function (b64) {
          return window.Capacitor.Plugins.Filesystem.writeFile({
            path: filename, data: b64, directory: "CACHE"
          });
        }).then(function (w) {
          return window.Capacitor.Plugins.Share.share({
            title: title || filename,
            url: w.uri,
            dialogTitle: "Save or send your file"
          });
        }).then(function (res) {
          if (!res || !res.cancelled) haptic("success");
          resolve(res || {});
        }, function (err) {
          if (isShareCancel(err)) {
            resolve({ cancelled: true });
            return;
          }
          haptic("error");
          reject(err);
        });
        return;
      }
      var url = URL.createObjectURL(blob);
      var a = D.createElement("a");
      a.href = url;
      a.download = filename;
      D.body.appendChild(a);
      a.click();
      D.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      haptic("success");
      resolve({});
    });
  }

  function downloadText(filename, text, mime) {
    var blob = new Blob([text], { type: (mime || "text/plain") + ";charset=utf-8;" });
    return saveFile(filename, blob, filename);
  }

  function downloadBytes(filename, bytes, mime, title) {
    var blob = new Blob([bytes], { type: mime || "application/octet-stream" });
    return saveFile(filename, blob, title || filename);
  }

  /* Readable ASCII filename stem from a project or paper title. */
  function fileSlug(title, fallback) {
    var s = String(title || "").replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
    if (s.length > 60) s = s.slice(0, 60).replace(/-+$/, "");
    return s || fallback || "researchmd";
  }

  /* Brief in-screen confirmation/error banner for exports (auto-clears info). */
  function flashNotice(container, message, kind) {
    if (!container) return;
    haptic(kind === "error" ? "error" : (kind === "warn" ? "warning" : "success"));
    var old = container.querySelector(".rmd-flash-notice");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = D.createElement("div");
    el.className = "rmd-flash-notice rmd-banner " + (kind === "error" ? "rmd-banner-error" : "rmd-banner-info");
    el.setAttribute("role", kind === "error" ? "alert" : "status");
    el.textContent = message;
    container.insertBefore(el, container.firstChild);
    if (kind !== "error") {
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 4000);
    }
  }

  SMD.p2 = {
    fmtTs: fmtTs,
    errHtml: errHtml,
    friendlyError: friendlyError,
    loadingHtml: loadingHtml,
    reasonLabel: reasonLabel,
    downloadText: downloadText,
    downloadBytes: downloadBytes,
    saveFile: saveFile,
    fileSlug: fileSlug,
    flashNotice: flashNotice,
    saveProjectToAccount: saveActiveProjectToAccount,
    openPhiOverrideDialog: openPhiOverrideDialog,
    phiNeverOverridable: phiNeverOverridable,
    buildCoverEthicsArg: buildCoverEthicsArg
  };

  /* Shared "Ask MaiK to draft it" bar. One helper for every step: the draft
   * only fills local form state (marked "Drafted by MaiK, check it"); each
   * screen's own Save button is the only write. opts: { pid, task, label,
   * cost, input(), apply(draft, res) -> [fieldKeys], render(), request() }. */
  function aiState() {
    return { busy: false, error: null, drafted: {}, notice: null, lastCostMt: null, lastCostInr: null };
  }

  /* Live BUG-05: plain notice for identifiers the redactor removed before
   * sending. Category labels only; the matched text is never shown. */
  function phiRemovedNoticeHtml(cats) {
    var labels = [];
    var seen = {};
    var list = Array.isArray(cats) ? cats : [];
    for (var i = 0; i < list.length; i++) {
      var lbl = phiCategoryLabel(list[i]);
      if (!seen[lbl]) {
        seen[lbl] = true;
        labels.push(lbl);
      }
    }
    if (!labels.length) return "";
    return '<p class="rmd-ai-phi-note" role="status">Removed before sending to MaiK: ' + esc(labels.join(", ")) + ".</p>";
  }

  /* ---- Server-backed pricing & quote helpers (no hardcoded client rates) ---- */
  var pricingCache = {
    loaded: false,
    failed: false,
    inFlight: null,
    mtPerInr: null,
    usdInrRate: null,
    tiers: null,
    tasks: null,
    credits: null,
    quotes: {},
    quoteInFlight: {},
    listeners: []
  };

  function isTutorialActive() {
    try {
      var p = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
      return !!(p && p.tutorial);
    } catch (e) { return false; }
  }

  function formatMt(n) {
    var v = Math.max(0, Math.round(Number(n) || 0));
    var s;
    try { s = v.toLocaleString("en-IN"); } catch (e) { s = String(v); }
    return s + " MaiK Tokens";
  }

  function formatMtRange(minMt, maxMt) {
    var a = Math.max(0, Math.round(Number(minMt) || 0));
    var b = Math.max(a, Math.round(Number(maxMt) || 0));
    if (a === b) return formatMt(a);
    var sa, sb;
    try { sa = a.toLocaleString("en-IN"); sb = b.toLocaleString("en-IN"); }
    catch (e) { sa = String(a); sb = String(b); }
    return sa + " to " + sb + " MaiK Tokens";
  }

  function quoteOptSuffix(opts) {
    if (!opts || typeof opts !== "object") return "";
    var o = opts.draftOption && typeof opts.draftOption === "object" ? opts.draftOption : opts;
    var mode = o.lengthMode || o.mode || o.draftMode || "";
    var jid = o.journalId || "";
    var sec = o.sectionId || "";
    if (!mode && !jid && !sec) return "";
    return ":" + mode + ":" + jid + ":" + sec;
  }

  function quoteCacheKey(task, inputLength, opts) {
    var len = Number(inputLength) || 0;
    var bucket = len > 0 ? Math.max(100, Math.ceil(len / 100) * 100) : 0;
    return String(task || "") + ":" + bucket + quoteOptSuffix(opts);
  }

  function applyPricingPayload(res) {
    if (!res || typeof res !== "object") return false;
    var p = res.pricing;
    var cr = res.credits;
    var updated = false;
    if (cr && typeof cr === "object") {
      pricingCache.credits = cr;
      if (cr.mtPerInr > 0) pricingCache.mtPerInr = Number(cr.mtPerInr);
      if (cr.usdInrRate > 0) pricingCache.usdInrRate = Number(cr.usdInrRate);
      updated = true;
    }
    if (p && typeof p === "object") {
      if (p.mtPerInr > 0) pricingCache.mtPerInr = Number(p.mtPerInr);
      if (p.usdInrRate > 0) pricingCache.usdInrRate = Number(p.usdInrRate);
      if (p.tiers) pricingCache.tiers = p.tiers;
      if (p.tasks) pricingCache.tasks = p.tasks;
      pricingCache.loaded = true;
      pricingCache.failed = false;
      updated = true;
    }
    if (res.quote && res.quote.task) {
      pricingCache.quotes[quoteCacheKey(res.quote.task, res.quote._inputLength || 0)] = res.quote;
      if (res.quote.mtPerInr > 0) pricingCache.mtPerInr = Number(res.quote.mtPerInr);
      if (res.quote.usdInrRate > 0) pricingCache.usdInrRate = Number(res.quote.usdInrRate);
      updated = true;
    }
    return updated;
  }

  function notifyPricingListeners() {
    refreshPricingDom();
    var ls = pricingCache.listeners.slice();
    for (var i = 0; i < ls.length; i++) {
      try { ls[i](pricingCache); } catch (e) {}
    }
  }

  function ensurePricingLoaded() {
    if (pricingCache.loaded) return Promise.resolve(pricingCache);
    if (pricingCache.inFlight) return pricingCache.inFlight;
    /* A failed fetch re-renders the card; retrying at once on that render loops forever offline. */
    if (pricingCache.failed && Date.now() - (pricingCache.failedAt || 0) < 60000) return Promise.resolve(pricingCache);
    if (!SMD.api || typeof SMD.api.request !== "function") {
      return Promise.resolve(pricingCache);
    }
    pricingCache.inFlight = SMD.api.request("GET", "/v1/credits").then(function (res) {
      pricingCache.inFlight = null;
      var ok = applyPricingPayload(res);
      if (!ok) {
        return SMD.api.request("GET", "/v1/ai-quote").then(function (qRes) {
          if (!applyPricingPayload(qRes)) pricingCache.failed = true; pricingCache.failedAt = Date.now();
          notifyPricingListeners();
          return pricingCache;
        }, function () {
          pricingCache.failed = true; pricingCache.failedAt = Date.now();
          notifyPricingListeners();
          return pricingCache;
        });
      }
      notifyPricingListeners();
      return pricingCache;
    }, function () {
      pricingCache.inFlight = null;
      if (!SMD.api || typeof SMD.api.request !== "function") {
        pricingCache.failed = true; pricingCache.failedAt = Date.now();
        notifyPricingListeners();
        return pricingCache;
      }
      return SMD.api.request("GET", "/v1/ai-quote").then(function (qRes) {
        if (!applyPricingPayload(qRes)) pricingCache.failed = true; pricingCache.failedAt = Date.now();
        notifyPricingListeners();
        return pricingCache;
      }, function () {
        pricingCache.failed = true; pricingCache.failedAt = Date.now();
        notifyPricingListeners();
        return pricingCache;
      });
    });
    return pricingCache.inFlight;
  }

  function fetchTaskQuote(task, inputLength, opts) {
    if (!task || isTutorialActive()) return Promise.resolve(null);
    var len = Number(inputLength) || 0;
    var key = quoteCacheKey(task, len, opts);
    if (pricingCache.quotes[key]) return Promise.resolve(pricingCache.quotes[key]);
    if (pricingCache.failed && Date.now() - (pricingCache.failedAt || 0) < 60000) {
      return Promise.resolve(getTaskQuoteSync(task, len, opts));
    }
    var o = (opts && opts.draftOption && typeof opts.draftOption === "object") ? opts.draftOption : (opts || {});
    var hasDraftOpt = !!(o && (o.lengthMode || o.mode || o.draftMode || o.journalId || o.sectionId));
    if (!(len > 0) && !hasDraftOpt && pricingCache.loaded && pricingCache.tasks && pricingCache.tasks[task]) {
      return Promise.resolve(pricingCache.tasks[task]);
    }
    if (!SMD.api || typeof SMD.api.request !== "function") return Promise.resolve(null);
    if (!pricingCache.loaded) {
      return ensurePricingLoaded().then(function () {
        if (pricingCache.failed) return getTaskQuoteSync(task, len, opts);
        var synced = getTaskQuoteSync(task, len, opts);
        if (synced && !(len > 0) && pricingCache.tasks && pricingCache.tasks[task]) return synced;
        return fetchTaskQuote(task, len, opts);
      });
    }
    if (pricingCache.quoteInFlight[key]) return pricingCache.quoteInFlight[key];
    var qf = pricingCache.quoteFailedAt || (pricingCache.quoteFailedAt = {});
    if (qf[key] && Date.now() - qf[key] < 60000) return Promise.resolve(getTaskQuoteSync(task, len, opts));
    var url = "/v1/ai-quote?task=" + encodeURIComponent(task) + (len > 0 ? "&inputChars=" + encodeURIComponent(Math.round(len)) : "");
    if (task === "manuscript_draft" || task === "manuscript_expand" || task === "case_report_draft") {
      var mode = o.lengthMode || o.mode || o.draftMode || "";
      if (mode) url += "&lengthMode=" + encodeURIComponent(mode);
      if (o.journalId) url += "&journalId=" + encodeURIComponent(o.journalId);
      if (o.sectionId) url += "&sectionId=" + encodeURIComponent(o.sectionId);
    }
    pricingCache.quoteInFlight[key] = SMD.api.request("GET", url).then(function (res) {
      delete pricingCache.quoteInFlight[key];
      if (res && res.quote) {
        res.quote._inputLength = len;
        pricingCache.quotes[key] = res.quote;
      }
      applyPricingPayload(res);
      notifyPricingListeners();
      return (res && res.quote) || null;
    }, function () {
      delete pricingCache.quoteInFlight[key];
      qf[key] = Date.now();
      return ensurePricingLoaded().then(function () {
        return getTaskQuoteSync(task, len, opts);
      });
    });
    return pricingCache.quoteInFlight[key];
  }

  function applyDraftOptionQuote(baseQuote, task, opts) {
    if (!baseQuote || (task !== "manuscript_draft" && task !== "manuscript_expand")) return baseQuote;
    var o = (opts && opts.draftOption && typeof opts.draftOption === "object") ? opts.draftOption : opts;
    if (!o || (!o.lengthMode && !o.mode && !o.draftMode && !o.journalId && !o.sectionId)) return baseQuote;
    if (G.SMD_RMD_DRAFT_OPTIONS && typeof G.SMD_RMD_DRAFT_OPTIONS.quoteDraftOption === "function") {
      return G.SMD_RMD_DRAFT_OPTIONS.quoteDraftOption(baseQuote, o);
    }
    return baseQuote;
  }

  function getTaskQuoteSync(task, inputLength, opts) {
    if (!task) return null;
    var len = Number(inputLength) || 0;
    var key = quoteCacheKey(task, len, opts);
    if (pricingCache.quotes[key]) return pricingCache.quotes[key];
    var base = pricingCache.tasks && pricingCache.tasks[task] ? pricingCache.tasks[task] : null;
    if (!(len > 0) || task === "thesis_topics" || task === "ctri_fields" || task === "thesis_to_paper") {
      return applyDraftOptionQuote(base, task, opts);
    }
    /* Scale input tokens cleanly from server tier rates when pricing is loaded. */
    var tier = (base && base.tier) || "T1";
    var tr = pricingCache.tiers && pricingCache.tiers[tier];
    if (tr && tr.inMtPer1k > 0 && base) {
      var isEditTask = task === "polish" || task === "humanize";
      var batches = task === "humanize" ? Math.max(1, Math.ceil(len / 5500)) : 1;
      var estInTok = Math.max(150, Math.ceil((len + 1200 * batches) / 4));
      var inLowMt = Math.round((Math.max(150, Math.floor(estInTok * 0.85)) / 1000) * tr.inMtPer1k);
      var inHighMt = Math.round((Math.ceil(estInTok * 1.15) / 1000) * tr.inMtPer1k);
      var outCeil = (task === "humanize" ? 3500 : 2000) * batches;
      var outLow = isEditTask ? Math.max(80, Math.floor((len / 4) * 0.9)) : 300;
      var outHigh = isEditTask ? Math.min(outCeil, Math.max(outLow + 60, Math.ceil((len / 4) * 1.35) + 160 * batches)) : (base.maxMt > inHighMt ? (base.maxMt - inHighMt) : Math.round((1500 / 1000) * tr.outMtPer1k));
      var outLowMt = isEditTask ? Math.round((outLow / 1000) * tr.outMtPer1k) : Math.max(0, Math.round(base.minMt * 0.55));
      var outHighMt = isEditTask ? Math.round((outHigh / 1000) * tr.outMtPer1k) : Math.max(outLowMt, Math.round(base.maxMt * 0.65));
      return applyDraftOptionQuote({
        task: task,
        minMt: Math.max(1, inLowMt + outLowMt),
        maxMt: Math.max(Math.max(1, inLowMt + outLowMt), inHighMt + outHighMt)
      }, task, opts);
    }
    return applyDraftOptionQuote(base, task, opts);
  }

  function formatInr(n) {
    var v = Number(n) || 0;
    return v >= 10 ? String(Math.round(v)) : String(Math.round(v * 100) / 100);
  }

  function formatQuote(q) {
    if (!q || q.minMt == null || q.maxMt == null) return "";
    var minMt = Math.max(0, Math.round(Number(q.minMt) || 0));
    var maxMt = Math.max(minMt, Math.round(Number(q.maxMt) || 0));
    var tokText = minMt === maxMt ? formatMt(minMt) : formatMtRange(minMt, maxMt);
    return "Estimated " + tokText + "*";
  }

  function quoteTextFor(task, opts) {
    var o = opts || {};
    if (o.cost === 0 || o.free || isTutorialActive()) return "No MaiK tokens needed";
    if (!task) return "Estimate unavailable until a task is chosen";
    var len = typeof o.getInputLength === "function" ? o.getInputLength() : (Number(o.inputLength) || 0);
    var dOpt = typeof o.getDraftOption === "function" ? o.getDraftOption() : (o.draftOption || null);
    var key = quoteCacheKey(task, len, dOpt || o);
    var q = getTaskQuoteSync(task, len, dOpt || o);
    if (q && q.minMt != null && q.maxMt != null) {
      if ((len > 0 || dOpt) && pricingCache.loaded && !pricingCache.quotes[key]) {
        fetchTaskQuote(task, len, dOpt || o);
      }
      return formatQuote(q);
    }
    if (pricingCache.failed && Date.now() - (pricingCache.failedAt || 0) < 60000) {
      return "Cost estimate shown once connected to server pricing";
    }
    if (len > 0 || dOpt) fetchTaskQuote(task, len, dOpt || o);
    else ensurePricingLoaded();
    return "Checking live server estimate...";
  }

  function refreshPricingDom() {
    if (!D || !D.querySelectorAll) return;
    var els = D.querySelectorAll("[data-rmd-cost-task]");
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var task = el.getAttribute("data-rmd-cost-task") || "";
      var len = Number(el.getAttribute("data-rmd-cost-chars") || 0) || 0;
      var freeAttr = el.getAttribute("data-rmd-cost-free") === "1";
      var prefix = el.getAttribute("data-rmd-cost-prefix") || "";
      var dOpt = {
        lengthMode: el.getAttribute("data-rmd-cost-mode") || "",
        journalId: el.getAttribute("data-rmd-cost-journal") || "",
        sectionId: el.getAttribute("data-rmd-cost-section") || ""
      };
      var txt = quoteTextFor(task, { inputLength: len, free: freeAttr, draftOption: (dOpt.lengthMode || dOpt.journalId || dOpt.sectionId) ? dOpt : null });
      el.textContent = prefix ? (prefix + txt) : txt;
    }
  }

  function chargeMtFromResponse(res) {
    if (!res || typeof res !== "object") return null;
    if (res.costMt != null && isFinite(Number(res.costMt))) {
      return Math.max(0, Math.round(Number(res.costMt)));
    }
    if (res.actualCostMt != null && isFinite(Number(res.actualCostMt))) {
      return Math.max(0, Math.round(Number(res.actualCostMt)));
    }
    if (res.draft && res.draft._costMt != null && isFinite(Number(res.draft._costMt))) {
      return Math.max(0, Math.round(Number(res.draft._costMt)));
    }
    var inr = res.costInr != null ? Number(res.costInr) : (res.actualCostInr != null ? Number(res.actualCostInr) : null);
    if (inr != null && isFinite(inr) && pricingCache.mtPerInr > 0) {
      return Math.max(0, Math.round(inr * pricingCache.mtPerInr));
    }
    var micro = res.costMicroUsd != null ? Number(res.costMicroUsd) : (res.actualCostMicroUsd != null ? Number(res.actualCostMicroUsd) : null);
    if (micro != null && isFinite(micro) && pricingCache.mtPerInr > 0 && pricingCache.usdInrRate > 0) {
      return Math.max(0, Math.round((micro / 1e6) * pricingCache.usdInrRate * pricingCache.mtPerInr));
    }
    return null;
  }

  function recordCharge(st, res) {
    var mt = chargeMtFromResponse(res);
    if (st && mt != null) {
      st.lastCostMt = mt;
      st.lastCostInr = res && res.costInr != null ? Number(res.costInr) : null;
    }
    return mt;
  }

  function chargedHtml(st) {
    if (!st || st.lastCostMt == null) return "";
    var suffix = st.lastCostMt === 0 ? " (cached or free)" : "*";
    return '<p class="rmd-ai-charged" role="status">Charged: ' + esc(formatMt(st.lastCostMt)) + suffix + '</p>';
  }

  function microUsdToMt(microUsd) {
    if (microUsd == null || !isFinite(Number(microUsd))) return null;
    if (!(pricingCache.mtPerInr > 0) || !(pricingCache.usdInrRate > 0)) return null;
    return Math.max(0, Math.round((Number(microUsd) / 1e6) * pricingCache.usdInrRate * pricingCache.mtPerInr));
  }

  function inrToMt(inr) {
    if (inr == null || !isFinite(Number(inr)) || !(pricingCache.mtPerInr > 0)) return null;
    return Math.max(0, Math.round(Number(inr) * pricingCache.mtPerInr));
  }

  SMD.pricing = {
    ensureLoaded: ensurePricingLoaded,
    fetchQuote: fetchTaskQuote,
    getQuote: getTaskQuoteSync,
    quoteText: quoteTextFor,
    formatMt: formatMt,
    formatRange: formatMtRange,
    recordCharge: recordCharge,
    chargeMtFromResponse: chargeMtFromResponse,
    chargedHtml: chargedHtml,
    microUsdToMt: microUsdToMt,
    inrToMt: inrToMt,
    subscribe: function (fn) {
      if (typeof fn === "function") pricingCache.listeners.push(fn);
    },
    getData: function () { return pricingCache; },
    _resetForTest: function () {
      pricingCache.loaded = false;
      pricingCache.failed = false;
      pricingCache.inFlight = null;
      pricingCache.mtPerInr = null;
      pricingCache.usdInrRate = null;
      pricingCache.tiers = null;
      pricingCache.tasks = null;
      pricingCache.credits = null;
      pricingCache.quotes = {};
      pricingCache.quoteInFlight = {};
    }
  };

  function aiBarHtml(st, opts) {
    var o = opts || {};
    var isFree = o.cost === 0 || !!o.free || isTutorialActive();
    var askLbl = o.askLabel || "Ask MaiK to draft it";
    var manualLbl = o.manualLabel || "Do it myself";
    var askCls = o.askBtnClass || "rmd-btn-primary";
    var inputLen = typeof o.getInputLength === "function" ? o.getInputLength() : (Number(o.inputLength) || 0);
    var dOpt = typeof o.getDraftOption === "function" ? o.getDraftOption() : (o.draftOption || null);
    var costLine = o.costText || (isFree ? "No MaiK tokens needed" : quoteTextFor(o.task, { inputLength: inputLen, free: isFree, draftOption: dOpt }));
    var h = '<div class="rmd-ai-bar">';
    h += '<div class="rmd-ai-actions">';
    h += '<button type="button" class="rmd-btn ' + askCls + '" data-rmd-ai="ask"' + (st.busy ? " disabled" : "") + '><span class="rmd-ai-mark" aria-hidden="true">' + rmdMarkSvg(14) + '</span>' + esc(askLbl) + '</button>';
    h += '<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-ai="manual">' + esc(manualLbl) + '</button>';
    h += '</div>';
    var optAttrs = dOpt
      ? (' data-rmd-cost-mode="' + esc(dOpt.lengthMode || "") + '" data-rmd-cost-journal="' + esc(dOpt.journalId || "") + '" data-rmd-cost-section="' + esc(dOpt.sectionId || "") + '"')
      : '';
    h += '<p class="rmd-ai-cost" data-rmd-cost-task="' + esc(o.task || "") + '" data-rmd-cost-chars="' + esc(String(Math.round(inputLen))) + '" data-rmd-cost-free="' + (isFree ? "1" : "0") + '"' + optAttrs + '>' + esc(costLine) + '</p>';
    if (st && st.lastCostMt != null) h += chargedHtml(st);
    if (st.notice) h += st.notice;
    if (st.busy) {
      if (!st._busyStartTs) st._busyStartTs = Date.now();
      ensureElapsedClockTimer();
      var busyLabel = st.progressText || ("MaiK is drafting your " + (o.label || "draft"));
      var anticipateLong = !!(o.longWait || (o.task === "manuscript_draft" && (!dOpt || !dOpt.sectionId)) || o.task === "humanize");
      var slotId = st._snakeSlotId || (st._snakeSlotId = "rmdAiSnake_" + (++aiSnakeSeq));
      h += '<div class="rmd-ai-busy-box" role="status" aria-live="polite">';
      h += '  <div class="rmd-orb-head" style="justify-content:space-between;flex-wrap:wrap;">';
      h += '    <div style="display:flex;align-items:center;gap:10px;min-width:0;">';
      h += '      <div class="rmd-orb-loader rmd-orb-sm" aria-hidden="true"><span></span></div>';
      h += '      <p class="rmd-ai-progress smd-books-keep" style="margin:0;">' + esc(busyLabel) + (st.progressText ? "" : "&#8230;") + '</p>';
      h += '    </div>';
      h += '    <span class="rmd-elapsed-pill" data-rmd-elapsed-start="' + st._busyStartTs + '">Elapsed: ' + Math.max(0, Math.floor((Date.now() - st._busyStartTs) / 1000)) + 's</span>';
      h += '  </div>';
      if (typeof st.progressPct === "number" && st.progressPct > 0) {
        h += '  <div class="rmd-ai-pbar" aria-hidden="true"><span style="width:' + Math.max(4, Math.min(100, Math.round(st.progressPct))) + '%"></span></div>';
      } else {
        h += '  <div class="rmd-shimmer-track" aria-hidden="true"><span></span></div>';
      }
      h += snakeOfferHtml(slotId, {
        hiddenUntilSlow: !anticipateLong,
        title: "ResearchMD Wait Snake",
        subtitle: "Play while MaiK completes your " + (o.label || "draft")
      });
      h += '</div>';
    } else if (st) {
      st._busyStartTs = 0;
      if (st._snakeSlotId) closeWaitSnakeSlot(st._snakeSlotId);
    }
    if (st.error) h += errHtml(st.error, o.retryAttr || "ai-retry");
    h += '</div>';
    return h;
  }

  function aiBind(container, st, opts) {
    var o = opts || {};
    if (st && st.busy) reconcileWaitSnakes(container);
    var manual = container.querySelector('[data-rmd-ai="manual"]');
    if (manual) {
      manual.onclick = function () {
        var f = container.querySelector("input, textarea, select");
        if (f && f.focus) f.focus();
      };
    }
    var ask = container.querySelector('[data-rmd-ai="ask"]');
    var retryAttr = o.retryAttr || "ai-retry";
    var retryBtn = container.querySelector('[data-rmd="' + retryAttr + '"]') || container.querySelector('[data-rmd-action="retry"]');
    if (retryBtn && ask) {
      retryBtn.onclick = function () { ask.click(); };
    }
    if (o.task && o.cost !== 0 && !o.free && !isTutorialActive()) {
      var len = typeof o.getInputLength === "function" ? o.getInputLength() : (Number(o.inputLength) || 0);
      var dOptB = typeof o.getDraftOption === "function" ? o.getDraftOption() : (o.draftOption || null);
      if (len > 0 || dOptB) fetchTaskQuote(o.task, len, dOptB || o);
      else ensurePricingLoaded();
    }
    if (ask) {
      ask.onclick = function () {
        if (st.busy) return;
        st.busy = true;
        st.error = null;
        st.notice = null;
        st.progressText = null;
        st.progressPct = 0;
        if (o.render) o.render();
        var run;
        if (o.request) {
          run = o.request();
        } else {
          var body = { task: o.task };
          if (o.input) body.input = o.input();
          run = SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(o.pid) + "/ai-draft", body, { timeout: 90000 });
        }
        Promise.resolve(run).then(function (res) {
          st.busy = false;
          st.progressText = null;
          st.progressPct = 0;
          recordCharge(st, res);
          st.notice = (res && Array.isArray(res._phiRemovedCategories) && res._phiRemovedCategories.length)
            ? phiRemovedNoticeHtml(res._phiRemovedCategories)
            : null;
          var draft = res && res.draft !== undefined ? res.draft : res;
          var keys = (o.apply ? o.apply(draft, res) : []) || [];
          if (!keys.length && !(draft && draft._alreadyFilled)) {
            st.error = { code: "empty_draft", message: o.emptyMessage || "MaiK returned an empty draft. Check your connection and try again." };
            haptic("warning");
            if (o.render) o.render();
            return;
          }
          for (var i = 0; i < keys.length; i++) st.drafted[keys[i]] = 1;
          haptic("success");
          if (o.render) o.render();
        }).catch(function (err) {
          st.busy = false;
          st.progressText = null;
          st.progressPct = 0;
          if (err && err._handledByConsent) {
            st.error = null;
            if (o.render) o.render();
            if (o.onConsentNeeded) o.onConsentNeeded(err);
            return;
          }
          st.error = err || { message: "MaiK could not draft this step." };
          haptic("error");
          if (o.render) o.render();
        });
      };
    }
  }

  function aiNoteHtml(st, key) {
    if (!st || !st.drafted || !st.drafted[key]) return "";
    return '<span class="rmd-ai-note" data-rmd-ai-note="' + esc(key) + '">Drafted by MaiK, check it</span>';
  }

  function aiClearNote(st, key) {
    if (st && st.drafted) delete st.drafted[key];
    var el = D.querySelector('[data-rmd-ai-note="' + key + '"]');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  SMD.ai = {
    state: aiState,
    barHtml: aiBarHtml,
    bind: aiBind,
    noteHtml: aiNoteHtml,
    clearNote: aiClearNote
  };

  /* Feature flag: DEFAULT ON (owner 2026-11-24). Off per device with ?research=0 or localStorage.smd_research = "0" */
  function on() {
    try {
      if (typeof location !== "undefined" && location.search) {
        var m = location.search.match(/[?&]research=([^&]+)/);
        if (m != null) return m[1] === "1" || m[1] === "on" || m[1] === "true";
      }
    } catch (e) {}
    try {
      if (typeof localStorage !== "undefined") {
        return localStorage.getItem(FLAG) !== "0";
      }
    } catch (e) {}
    return true;
  }

  function injectCSS() {
    if (!D || !D.head || (D.getElementById && D.getElementById("rmdCss"))) return;
    var s = D.createElement("style");
    s.id = "rmdCss";
    s.textContent = [
      "/* ResearchMD Shell & Overlay */",
      "#researchMD {",
      "  /* Owner palette 2026-11-24: Deep Navy #111C44, Dark Ocean #002B4C, Cobalt #2457FF, Pale Sky #D8E3FF, Ice #C0EBFF, Cream #F8F1E4, Sand #B7AD9E, Summer Orange #F59E71 - gradient theme restored same-to-same from 2026-12-14 per owner 2026-12-21 */",
      "  --rmd-bg: #f8f1e4;",
      "  --rmd-panel: #fffdf9;",
      "  --rmd-ink: #111c44;",
      "  --rmd-body: var(--rmd-ink);",
      "  --rmd-card: var(--rmd-panel);",
      "  --rmd-surface: var(--rmd-panel);",
      "  --rmd-muted: var(--rmd-mut);",
      "  --rmd-mut: #475069;",
      "  --rmd-line: #e5ddce;",
      "  --rmd-acc: #1b41bf;",
      "  --rmd-acc-soft: #e4e9f8;",
      "  --rmd-acc-dark: #142f8c;",
      "  --rmd-ok: #15803d;",
      "  --rmd-ok-soft: #ecfdf5;",
      "  --rmd-warn: #a34e1c;",
      "  --rmd-warn-soft: #fdebdf;",
      "  --rmd-bad: #b42318;",
      "  --rmd-bad-soft: #fdecea;",
      "  --rmd-fill: rgba(17, 28, 68, 0.055);",
      "  --rmd-acc-grad: linear-gradient(180deg, #2349c9 0%, #1b41bf 50%, #17379f 100%);",
      "  --rmd-wash: radial-gradient(85% 60% at 0 0, rgba(216, 227, 255, 0.95) 0, rgba(216, 227, 255, 0) 72%), radial-gradient(70% 55% at 100% 0, rgba(192, 235, 255, 0.9) 0, rgba(192, 235, 255, 0) 70%), radial-gradient(45% 38% at 92% 4%, rgba(245, 158, 113, 0.22) 0, rgba(245, 158, 113, 0) 100%), linear-gradient(180deg, #dde5fa 0, #e8ecf4 40%, rgba(248, 241, 228, 0) 100%);",
      "  --rmd-s1: 4px;",
      "  --rmd-s2: 8px;",
      "  --rmd-s3: 12px;",
      "  --rmd-s4: 16px;",
      "  --rmd-r-card: 16px;",
      "  --rmd-r-ctl: 12px;",
      "  --rmd-r-chip: 999px;",
      "  --rmd-r-chk: 6px;",
      "  --rmd-logo-a: #2457ff;",
      "  --rmd-logo-b: #111c44;",
      "  --rmd-lift: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 1px 2px rgba(17, 28, 68, 0.22), 0 3px 8px -3px rgba(17, 28, 68, 0.28);",
      "  --rmd-f: -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif;",
      "  --rmd-mono: ui-monospace, 'SF Mono', Menlo, monospace;",
      "  position: fixed;",
      "  inset: 0;",
      "  z-index: 10050;",
      "  background: var(--rmd-wash), var(--rmd-bg);",
      "  background-size: 100% 440px, 100% 440px, 100% 440px, 100% 440px, auto;",
      "  background-repeat: no-repeat;",
      "  color: var(--rmd-ink);",
      "  font: 15.5px/1.6 var(--rmd-f);",
      "  letter-spacing: -0.004em;",
      "  display: flex;",
      "  flex-direction: column;",
      "  -webkit-font-smoothing: antialiased;",
      "  box-sizing: border-box;",
      "}",
      "/* Crucial house overlay rule: [hidden] MUST beat display:flex */",
      "#researchMD[hidden] {",
      "  display: none !important;",
      "}",
      "body.dark #researchMD, body.v3-dark #researchMD {",
      "  --rmd-bg: #0a1230;",
      "  --rmd-panel: #111c44;",
      "  --rmd-ink: #f8f1e4;",
      "  --rmd-mut: #b8c1db;",
      "  --rmd-line: #243266;",
      "  --rmd-acc: #8aa6ff;",
      "  --rmd-acc-soft: #1b2a66;",
      "  --rmd-acc-dark: #5c7fff;",
      "  --rmd-ok: #5fd08a;",
      "  --rmd-ok-soft: #12351f;",
      "  --rmd-warn: #f59e71;",
      "  --rmd-warn-soft: #3a2418;",
      "  --rmd-bad: #ff7b6e;",
      "  --rmd-bad-soft: #3a1714;",
      "  --rmd-fill: rgba(216, 227, 255, 0.08);",
      "  --rmd-wash: radial-gradient(85% 60% at 0 0, rgba(36, 87, 255, 0.32) 0, rgba(36, 87, 255, 0) 72%), radial-gradient(70% 55% at 100% 0, rgba(0, 43, 76, 0.95) 0, rgba(0, 43, 76, 0) 70%), radial-gradient(45% 38% at 92% 4%, rgba(245, 158, 113, 0.1) 0, rgba(245, 158, 113, 0) 100%), linear-gradient(180deg, #121d4a 0, #0d1739 42%, rgba(10, 18, 48, 0) 100%);",
      "  --rmd-logo-b: #f8f1e4;",
      "  --rmd-lift: inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 1px 2px rgba(0, 0, 0, 0.45), 0 3px 8px -3px rgba(0, 0, 0, 0.5);",
      "}",
      "#researchMD * { box-sizing: border-box; }",
      "#researchMD { accent-color: var(--rmd-acc); caret-color: var(--rmd-acc); }",
      "#researchMD ::selection { background: rgba(27, 65, 191, 0.2); }",
      "#researchMD :focus-visible:not(input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit],[type=reset],[type=color],[type=file]), textarea, select, [contenteditable]) { outline: 2px solid var(--rmd-acc); outline-offset: 2px; }",
      "/* Top Shell Bar */",
      "#researchMD .rmd-shell-top {",
      "  display: grid;",
      "  grid-template-columns: auto 1fr auto;",
      "  align-items: center;",
      "  gap: 12px;",
      "  padding: calc(env(safe-area-inset-top, 0px) + 6px) 14px 8px;",
      "  background: transparent;",
      "  color: var(--rmd-ink);",
      "  position: relative;",
      "  z-index: 10;",
      "}",
      "#researchMD .rmd-shell-nav { display: flex; align-items: center; gap: 8px; }",
      "#researchMD .rmd-nav-back {",
      "  border: 0; background: none; color: var(--rmd-acc); font: 600 15px var(--rmd-f);",
      "  display: inline-flex; align-items: center; gap: 4px; padding: 8px 6px; cursor: pointer;",
      "  min-height: 44px; min-width: 44px; width: auto; flex: 0 0 auto; justify-content: flex-start; white-space: nowrap; touch-action: manipulation;",
      "}",
      "#researchMD .rmd-nav-back svg { flex: 0 0 auto; }",
      "#researchMD .rmd-shell-brand { display: flex; align-items: center; gap: 8px; min-width: 0; white-space: nowrap; }",
      "#researchMD .rmd-logo { width: auto; height: 30px; flex: none; display: block; }",
      "#researchMD .rmd-shell-brand strong { font: 700 24px var(--rmd-f); letter-spacing: -0.02em; color: var(--rmd-ink); }",
      "#researchMD .rmd-logo-a { fill: var(--rmd-logo-a); }",
      "#researchMD .rmd-logo-b { fill: var(--rmd-logo-b); }",
      "#researchMD .rmd-shell-brand strong b { font-weight: 800; color: var(--rmd-acc); }",
      "#researchMD .rmd-shell-brand span { font: 500 15.5px var(--rmd-f); color: var(--rmd-mut); padding-left: 2px; }",
      "@media (max-width: 520px) { #researchMD .rmd-shell-brand span { display: none; } }",
      "#researchMD .rmd-shell-center { display: flex; align-items: center; justify-content: center; min-width: 0; }",
      "#researchMD .rmd-head-read-bar { display: flex; align-items: center; gap: 6px; width: 100%; max-width: 440px; min-width: 0; }",
      "#researchMD .rmd-head-read-bar .rmd-head-read-input { flex: 1 1 0; width: auto; min-width: 0; height: 36px; min-height: 36px; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--rmd-line); background: var(--rmd-panel); font: 400 13px var(--rmd-f); color: var(--rmd-ink); box-sizing: border-box; }",
      "#researchMD .rmd-head-read-bar .rmd-head-read-btn { min-height: 36px; height: 36px; padding: 0 12px; border-radius: 999px; font-size: 12.5px; white-space: nowrap; flex: 0 0 auto; }",
      "#researchMD .rmd-shell-right { display: flex; align-items: center; gap: 8px; justify-content: flex-end; flex: 0 0 auto; }",
      "#researchMD .rmd-shell-right .rmd-head-rstu-btn { display: none; min-height: 44px; padding: 0 12px; border-radius: 999px; font-size: 12.5px; font-weight: 600; white-space: nowrap; flex: 0 0 auto; gap: 5px; border: 1px solid rgba(27, 65, 191, 0.24); background: #fbf8f1; color: var(--rmd-ink); box-shadow: 0 1px 3px rgba(17, 28, 68, 0.10); }",
      "#researchMD .rmd-shell-right .rmd-head-rstu-btn svg { flex: 0 0 auto; color: var(--rmd-acc); }",
      "@media (max-width: 767px) {",
      "  #researchMD .rmd-shell-top { grid-template-columns: minmax(0, 1fr) auto; gap: var(--rmd-s2); min-height: 48px; padding: calc(var(--rmd-s2) + env(safe-area-inset-top, 0px)) var(--rmd-s4) var(--rmd-s2); }",
      "  #researchMD .rmd-shell-brand { gap: 6px; }",
      "  #researchMD .rmd-shell-right { gap: 6px; }",
      "  #researchMD .rmd-sync-pill { padding: 4px 10px; font-size: 11px; min-height: 48px; min-width: 48px; }",
      "  #researchMD .rmd-shell-close { width: 44px; height: 44px; }",
      "  #researchMD .rmd-shell-center { display: none; }",
      "  #researchMD .rmd-shell-right .rmd-head-rstu-btn { display: inline-flex; align-items: center; min-height: 44px; height: 44px; padding: 0 var(--rmd-s3); font-size: 12.5px; }",
      "}",
      "#researchMD .rmd-sync-pill {",
      "  font: 500 12px/1.3 var(--rmd-f); border-radius: 999px; padding: 6px 12px;",
      "  min-height: 48px; min-width: 48px; border: 0; cursor: pointer; box-sizing: border-box;",
      "  display: inline-flex; align-items: center; justify-content: center; gap: 6px;",
      "  letter-spacing: normal; text-transform: none; touch-action: manipulation;",
      "}",
      "#researchMD .rmd-sync-pill:focus-visible { outline: 2px solid var(--rmd-acc); outline-offset: 2px; }",
      "#researchMD .rmd-sync-synced { color: var(--rmd-acc); background: var(--rmd-acc-soft); }",
      "#researchMD .rmd-sync-queue { color: var(--rmd-warn); background: var(--rmd-warn-soft); }",
      "#researchMD .rmd-sync-saving { color: var(--rmd-acc); background: var(--rmd-acc-soft); }",
      "#researchMD .rmd-sync-conflict { color: var(--rmd-bad); background: var(--rmd-bad-soft); }",
      "#researchMD .rmd-sync-hidden { display: none !important; }",
      "#researchMD .rmd-sync-sheet-card { max-width: 440px; width: calc(100% - 24px); padding: 20px; gap: 16px; }",
      "#researchMD .rmd-sync-sheet-inner { display: flex; flex-direction: column; gap: 14px; }",
      "#researchMD .rmd-sync-explain { margin: 0; font: 400 13.5px/1.5 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-sync-meta-box { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 10px 14px; display: flex; flex-direction: column; gap: 6px; }",
      "#researchMD .rmd-sync-meta-row { display: flex; align-items: center; justify-content: space-between; font: 400 13px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-sync-meta-value { font-weight: 600; color: var(--rmd-ink); }",
      "#researchMD .rmd-sync-failed-box { background: var(--rmd-bad-soft); border: 1px solid var(--rmd-bad); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-sync-failed-line { font: 400 13px/1.4 var(--rmd-f); color: var(--rmd-ink); overflow-wrap: anywhere; }",
      "#researchMD .rmd-sync-confirm-box { border-top: 1px solid var(--rmd-line); padding-top: 8px; display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-sync-confirm-msg { margin: 0; font: 500 12.5px/1.4 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-sync-confirm-actions { display: flex; gap: 8px; }",
      "#researchMD .rmd-sync-actions { display: flex; align-items: center; justify-content: flex-end; gap: 10px; border-top: 1px solid var(--rmd-line); padding-top: 14px; margin-top: 4px; }",
      "#researchMD .rmd-sync-actions button, #researchMD .rmd-sync-confirm-actions button, #researchMD .rmd-sync-discard-wrap button { min-height: 44px; min-width: 44px; }",
      "#researchMD .rmd-shell-close {",
      "  border: 1px solid rgba(27, 65, 191, 0.18); width: 44px; height: 44px; border-radius: 999px; padding: 0; cursor: pointer;",
      "  display: inline-flex; align-items: center; justify-content: center; flex: none;",
      "  color: var(--rmd-ink); background: #fbf8f1;",
      "  box-shadow: 0 1px 3px rgba(17, 28, 68, 0.12); transition: transform 0.15s cubic-bezier(0.2, 0.8, 0.2, 1);",
      "}",
      "#researchMD .rmd-shell-close:active { transform: scale(0.92); }",
      "/* Body Screen Mount */",
      "#researchMD { overflow-x: hidden; }",
      "#researchMD .rmd-shell-body {",
      "  flex: 1; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; -webkit-overflow-scrolling: touch;",
      "  display: flex; flex-direction: column; width: 100%; max-width: 100%; min-width: 0;",
      "  scroll-padding-top: 64px; scroll-padding-bottom: 108px;",
      "}",
      "#researchMD #rmdScreenBody { flex: 1 0 auto; }",
      "#researchMD .rmd-field, #researchMD .rmd-field label, #researchMD .rmd-field input, #researchMD .rmd-field textarea, #researchMD .rmd-field select, #researchMD .rmd-form-card { scroll-margin-top: 64px; scroll-margin-bottom: 108px; }",
      "/* Common Components: Buttons, Badges, Cards */",
      "#researchMD .rmd-btn {",
      "  display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px;",
      "  border: 0; border-radius: var(--rmd-r-ctl, 12px); padding: 8px 14px; font: 600 14px var(--rmd-f); cursor: pointer;",
      "  transition: transform 140ms cubic-bezier(0.23, 1, 0.32, 1), filter 140ms ease, background 140ms ease; touch-action: manipulation;",
      "}",
      "#researchMD .rmd-btn:active { transform: scale(0.97); }",
      "#researchMD .rmd-btn:disabled { opacity: 0.45; cursor: default; transform: none; }",
      "#researchMD .rmd-btn-primary { background: var(--rmd-acc-grad); color: #fff; box-shadow: var(--rmd-lift); }",
      "@media (hover: hover) { #researchMD .rmd-btn-primary:hover { filter: brightness(1.07); } }",
      "#researchMD .rmd-btn-subtle { background: var(--rmd-fill); color: var(--rmd-ink); }",
      "#researchMD .rmd-btn-sm { padding: 6px 12px; font-size: 13px; border-radius: var(--rmd-r-ctl, 12px); }",
      "#researchMD .rmd-btn-block { width: 100%; }",
      "#researchMD .rmd-btn-close { border: 0; background: none; color: var(--rmd-mut); font: 400 24px/1 var(--rmd-f); cursor: pointer; padding: 4px 8px; }",
      "#researchMD .rmd-badge { font: 600 11.5px var(--rmd-f); border-radius: 6px; padding: 2px 7px; display: inline-block; }",
      "#researchMD .rmd-badge-pill { border-radius: 999px; background: var(--rmd-acc-soft); color: var(--rmd-acc); }",
      "#researchMD .rmd-card-badges .rmd-badge, #researchMD .rmd-cap { text-transform: capitalize; }",
      "#researchMD .rmd-btn-quiet { background: none; color: var(--rmd-mut); box-shadow: none; }",
      "@media (hover: hover) { #researchMD .rmd-btn-quiet:hover { color: var(--rmd-bad); background: var(--rmd-bad-soft); } }",
      "#researchMD .rmd-badge-soft { background: var(--rmd-fill); color: var(--rmd-mut); }",
      "#researchMD .rmd-badge-neutral { background: var(--rmd-line); color: var(--rmd-ink); }",
      "#researchMD .rmd-role-tag { font: 600 11px var(--rmd-f); text-transform: uppercase; letter-spacing: 0.05em; color: var(--rmd-mut); }",
      "#researchMD .rmd-version-tag { font: 600 11px var(--rmd-mono); color: var(--rmd-mut); background: var(--rmd-fill); padding: 2px 6px; border-radius: 4px; }",
      "#researchMD .rmd-status-pill { border: 0; border-radius: 999px; padding: 3px 9px; font: 600 11.5px var(--rmd-f); cursor: pointer; }",
      "#researchMD .rmd-status-verified { background: var(--rmd-acc-soft); color: var(--rmd-acc); }",
      "#researchMD .rmd-status-unverified { background: var(--rmd-warn-soft); color: var(--rmd-warn); }",
      "#researchMD .rmd-card { background: var(--rmd-panel); border-radius: var(--rmd-r-card, 20px); border: 1px solid var(--rmd-line); padding: 20px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 1px 3px rgba(16, 24, 32, 0.04); min-width: 0; max-width: 100%; box-sizing: border-box; }",
      "#researchMD .rmd-card-heading { margin: 0; padding-bottom: 8px; border-bottom: 1px solid var(--rmd-line); font: 700 20px/1.3 var(--rmd-f); color: var(--rmd-ink); letter-spacing: -0.01em; }",
      "#researchMD .rmd-form { display: flex; flex-direction: column; gap: 14px; }",
      "#researchMD .rmd-form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }",
      "#researchMD .rmd-ai-bar { display: flex; flex-direction: column; gap: 10px; border: 1px solid var(--rmd-line); border-radius: 12px; padding: 14px; background: var(--rmd-fill); }",
      "#researchMD .rmd-ai-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }",
      "#researchMD .rmd-ai-mark { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 5px; background: var(--rmd-acc-grad); color: #fff; font: 700 11px var(--rmd-f); }",
      "#researchMD .rmd-ai-cost { margin: 0; font: 500 13px/1.45 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-ai-charged { margin: 0; font: 600 13px/1.45 var(--rmd-f); color: var(--rmd-acc); }",
      "#researchMD .rmd-ai-phi-note { margin: 0; font: 500 13.5px/1.5 var(--rmd-f); color: var(--rmd-warn); }",
      "#researchMD .rmd-ai-progress { margin: 0; font: 600 14px/1.45 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-ai-busy-box { display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; border-radius: 10px; background: var(--rmd-panel); border: 1px solid var(--rmd-acc); }",
      "#researchMD .rmd-orb-card { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border-radius: 12px; background: var(--rmd-panel); border: 1px solid var(--rmd-acc); box-shadow: 0 2px 10px rgba(27, 65, 191, 0.08); text-align: left; width: 100%; }",
      "#researchMD .rmd-orb-head { display: flex; align-items: center; gap: 12px; min-width: 0; }",
      "#researchMD .rmd-orb-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }",
      "#researchMD .rmd-loading-title { font: 700 15px/1.35 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-loading-sub { font: 400 13.5px/1.45 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-orb-loader { position: relative; width: 28px; height: 28px; flex: 0 0 auto; border-radius: 50%; border: 2.5px solid var(--rmd-acc-soft); border-top-color: var(--rmd-acc); animation: rmdOrbSpin 0.9s linear infinite; display: flex; align-items: center; justify-content: center; }",
      "#researchMD .rmd-orb-loader.rmd-orb-sm { width: 22px; height: 22px; border-width: 2px; }",
      "#researchMD .rmd-orb-loader > span { width: 9px; height: 9px; border-radius: 50%; background: var(--rmd-acc); animation: rmdOrbPulse 1.3s ease-in-out infinite; }",
      "#researchMD .rmd-orb-loader.rmd-orb-sm > span { width: 7px; height: 7px; }",
      "#researchMD .rmd-elapsed-pill { display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 999px; font: 600 12px/1.3 var(--rmd-f); color: var(--rmd-acc); background: rgba(27, 65, 191, 0.08); border: 1px solid rgba(27, 65, 191, 0.22); white-space: nowrap; }",
      "#researchMD .rmd-po-snake-slot { margin-top: 10px; border: 1px solid var(--rmd-line); border-radius: 14px; background: var(--rmd-panel); padding: 10px; box-shadow: 0 2px 10px rgba(17, 28, 68, 0.04); }",
      "#researchMD .rmd-po-snake-slot[hidden], #researchMD .rmd-snake-offer[hidden] { display: none !important; }",
      "#researchMD .rmd-snake-offer { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }",
      "#researchMD .rmd-snake-offer-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 10px 12px; border-radius: 10px; background: var(--rmd-acc-soft); border: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-snake-offer-copy { font: 600 13.5px/1.4 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-snake-offer-bar button { min-height: 44px; min-width: 96px; flex: 0 0 auto; }",
      "#researchMD .rmd-orb-steps { display: flex; flex-wrap: wrap; gap: 6px; }",
      "#researchMD .rmd-orb-step { font: 600 12px/1.3 var(--rmd-f); color: var(--rmd-acc); background: var(--rmd-acc-soft); padding: 4px 10px; border-radius: 999px; }",
      "#researchMD .rmd-shimmer-track { width: 100%; height: 5px; border-radius: 999px; background: var(--rmd-acc-soft); overflow: hidden; position: relative; }",
      "#researchMD .rmd-shimmer-track > span { position: absolute; top: 0; bottom: 0; width: 38%; border-radius: 999px; background: var(--rmd-acc-grad); animation: rmdShimmer 1.35s ease-in-out infinite; }",
      "@keyframes rmdOrbSpin { to { transform: rotate(360deg); } }",
      "@keyframes rmdOrbPulse { 0%, 100% { transform: scale(0.75); opacity: 0.7; } 50% { transform: scale(1.1); opacity: 1; } }",
      "@keyframes rmdShimmer { 0% { left: -40%; } 100% { left: 105%; } }",
      "@media (prefers-reduced-motion: reduce) { #researchMD .rmd-orb-loader, #researchMD .rmd-orb-loader > span, #researchMD .rmd-shimmer-track > span { animation: none !important; } }",
      "#researchMD .rmd-ai-pbar { height: 6px; border-radius: 999px; background: var(--rmd-line); overflow: hidden; }",
      "#researchMD .rmd-ai-pbar > span { display: block; height: 100%; border-radius: 999px; background: var(--rmd-acc); transition: width 180ms ease; }",
      "#researchMD .rmd-ai-note { display: inline-block; font: 500 11.5px var(--rmd-f); color: var(--rmd-acc); background: var(--rmd-acc-soft); border-radius: 999px; padding: 2px 8px; margin-top: 4px; }",
      "#researchMD .rmd-fillin-note { display: inline-block; font: 500 11.5px var(--rmd-f); color: var(--rmd-warn); background: var(--rmd-warn-soft); border-radius: 999px; padding: 2px 8px; margin-top: 4px; }",
      "#researchMD .rmd-consent-preview { font-size: 13.5px; color: var(--rmd-ink); background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 8px; padding: 8px 12px; white-space: pre-wrap; }",
      "#researchMD .rmd-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; max-width: 100%; }",
      "#researchMD .rmd-field label { font: 500 13px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-req { color: var(--rmd-bad); }",
      "#researchMD .rmd-field-hint { font: 400 12.5px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD input[type=text], #researchMD input[type=email], #researchMD input[type=number], #researchMD input[type=date], #researchMD select, #researchMD textarea {",
      "  width: 100%; max-width: 100%; min-width: 0; min-height: 44px; box-sizing: border-box; border: 1px solid var(--rmd-line); border-radius: var(--rmd-r-ctl, 12px); padding: 10px 12px; font: 400 15px/1.4 var(--rmd-f);",
      "  color: var(--rmd-ink); background: var(--rmd-panel); outline: none;",
      "}",
      "#researchMD input::placeholder, #researchMD textarea::placeholder { color: #8a97a3; opacity: 1; }",
      "#researchMD input[type=checkbox] { border-radius: var(--rmd-r-chk, 6px); }",
      "#researchMD input[type=date] { display: block; width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; -webkit-appearance: none; appearance: none; }",
      "#researchMD select { padding-right: 34px; text-overflow: ellipsis; }",
      "#researchMD input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit],[type=reset],[type=color],[type=file]):focus, #researchMD input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit],[type=reset],[type=color],[type=file]):focus-visible, #researchMD select:focus, #researchMD select:focus-visible, #researchMD textarea:focus, #researchMD textarea:focus-visible { outline: none; box-shadow: none; border-color: color-mix(in srgb, var(--rmd-ink) 32%, var(--rmd-line)); }",
      "#researchMD .rmd-icon-btn { border: 0; background: none; color: var(--rmd-mut); cursor: pointer; padding: 6px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; }",
      "#researchMD .rmd-icon-btn:hover { background: var(--rmd-fill); color: var(--rmd-ink); }",
      "#researchMD .rmd-icon-danger:hover { color: var(--rmd-bad); }",
      "/* Empty states */",
      "#researchMD .rmd-empty-state { text-align: center; padding: 48px 20px; display: flex; flex-direction: column; align-items: center; gap: 12px; color: var(--rmd-mut); }",
      "#researchMD .rmd-empty-icon { color: var(--rmd-acc); opacity: 0.8; }",
      "#researchMD .rmd-empty-state h3 { margin: 0; font: 600 17px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-empty-state p { margin: 0; max-width: 400px; font-size: 13.5px; }",
      "/* Projects Screen */",
      "#researchMD .rmd-projects-screen { padding: 16px 20px 40px; display: flex; flex-direction: column; gap: 20px; max-width: 1080px; margin: 0 auto; width: 100%; min-width: 0; box-sizing: border-box; }",
      "#researchMD .rmd-screen-header { display: flex; align-items: center; justify-content: space-between; gap: 12px 16px; flex-wrap: wrap; min-width: 0; max-width: 100%; }",
      "#researchMD .rmd-screen-header > div { min-width: 0; flex: 1 1 200px; max-width: 100%; }",
      "#researchMD .rmd-screen-title { margin: 0; font: 700 28px/1.2 var(--rmd-f); letter-spacing: -0.02em; color: var(--rmd-ink); text-wrap: balance; max-width: 100%; overflow-wrap: anywhere; word-break: break-word; }",
      "#researchMD .rmd-screen-subtitle { margin: 4px 0 0; font: 400 15px/1.45 var(--rmd-f); color: var(--rmd-body); max-width: 100%; overflow-wrap: anywhere; word-break: break-word; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }",
      "#researchMD .rmd-project-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; min-width: 0; max-width: 100%; }",
      "#researchMD .rmd-project-card { cursor: pointer; transition: transform 0.1s ease, box-shadow 0.15s ease; min-width: 0; max-width: 100%; overflow: hidden; box-sizing: border-box; }",
      "#researchMD .rmd-project-card:hover { border-color: var(--rmd-acc); }",
      "#researchMD .rmd-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }",
      "#researchMD .rmd-card-badges { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; max-width: 100%; }",
      "#researchMD .rmd-project-title { margin: 0; font: 700 18px/1.35 var(--rmd-f); color: var(--rmd-ink); letter-spacing: -0.01em; max-width: 100%; min-width: 0; overflow-wrap: anywhere; word-break: break-word; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }",
      "#researchMD .rmd-project-q { margin: 0; font: 400 14.5px/1.55 var(--rmd-f); color: var(--rmd-mut); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }",
      "#researchMD .rmd-project-meta { display: flex; align-items: center; justify-content: space-between; font: 400 12.5px var(--rmd-f); color: var(--rmd-mut); border-top: 1px solid var(--rmd-line); padding-top: 10px; margin-top: 2px; }",
      "#researchMD .rmd-meta-val { font-weight: 700; color: var(--rmd-ink); }",
      "#researchMD .rmd-card-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 4px; }",
      "/* Studies Screen & Two-Pane Layout */",
      "#researchMD .rmd-studies-screen { display: flex; flex-direction: column; flex: 1; height: 100%; min-height: 0; width: 100%; max-width: 100%; min-width: 0; }",
      "#researchMD .rmd-studies-paste-wrap { width: 100%; max-width: 100%; min-width: 0; padding: 10px 14px 4px; }",
      "#researchMD .rmd-studies-topbar { display: flex; align-items: center; justify-content: space-between; gap: 10px 12px; padding: 12px 14px; border-bottom: 1px solid var(--rmd-line); background: transparent; width: 100%; max-width: 100%; min-width: 0; flex-wrap: wrap; }",
      "#researchMD .rmd-topbar-left { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1 1 260px; max-width: 100%; }",
      "#researchMD .rmd-topbar-left [data-rmd='to-projects'] { flex: 0 0 auto; }",
      "#researchMD .rmd-topbar-proj-info { display: flex; align-items: baseline; gap: 8px; min-width: 0; flex: 1 1 0; flex-wrap: wrap; }",
      "#researchMD .rmd-topbar-proj-title { margin: 0; font: 600 16px var(--rmd-f); max-width: 100%; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
      "#researchMD .rmd-topbar-proj-info > .rmd-badge { max-width: 100%; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; box-sizing: border-box; }",
      "#researchMD .rmd-topbar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 0 1 auto; min-width: 0; max-width: 100%; }",
      "#researchMD .rmd-phone-seg { display: none; background: var(--rmd-fill); padding: 3px; border-bottom: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-seg-btn { flex: 1; min-height: 44px; box-sizing: border-box; border: 0; background: none; font: 500 13px var(--rmd-f); color: var(--rmd-mut); padding: 7px; border-radius: 6px; cursor: pointer; }",
      "#researchMD .rmd-seg-btn.rmd-seg-active { background: var(--rmd-panel); color: var(--rmd-ink); font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }",
      "#researchMD .rmd-split-layout { display: flex; flex: 1; min-height: 0; overflow: hidden; }",
      "#researchMD .rmd-pane-left { flex: 0 0 42%; border-right: 1px solid var(--rmd-line); display: flex; flex-direction: column; overflow-y: auto; background: var(--rmd-panel); min-width: 320px; }",
      "#researchMD .rmd-pane-right { flex: 1; overflow-y: auto; padding: 18px 22px 40px; background: var(--rmd-bg); }",
      "#researchMD .rmd-pane-header { padding: 12px 16px; border-bottom: 1px solid var(--rmd-line); background: var(--rmd-panel); }",
      "#researchMD .rmd-empty-pane { padding: 28px 20px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 12px; color: var(--rmd-mut); min-height: 220px; }",
      "#researchMD .rmd-empty-pane p { margin: 0; font: 500 14.5px/1.55 var(--rmd-f); color: var(--rmd-mut); max-width: 34ch; }",
      "#researchMD .rmd-empty-pane-left { padding: 28px 18px; align-items: stretch; text-align: center; }",
      "#researchMD .rmd-empty-pane-left p { margin: 0 auto 4px; }",
      "#researchMD .rmd-empty-pane-actions { display: flex; flex-direction: column; gap: 8px; width: 100%; max-width: 260px; margin: 4px auto 0; }",
      "#researchMD .rmd-empty-pane-actions .rmd-btn { width: 100%; min-height: 44px; justify-content: center; }",
      "#researchMD .rmd-studies-welcome-card { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 16px; padding: 26px 24px; max-width: 580px; margin: 20px auto; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 2px 10px rgba(17, 28, 68, 0.05); }",
      "#researchMD .rmd-studies-welcome-card h3 { margin: 0; font: 800 20px/1.3 var(--rmd-f); color: var(--rmd-ink); letter-spacing: -0.015em; }",
      "#researchMD .rmd-studies-welcome-card > p { margin: 0; font: 400 15px/1.55 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-studies-welcome-steps { margin: 2px 0 0; padding-left: 20px; display: flex; flex-direction: column; gap: 8px; font: 400 14.5px/1.5 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-studies-welcome-actions { display: flex; flex-wrap: wrap; gap: 10px; padding-top: 6px; }",
      "#researchMD .rmd-studies-welcome-actions .rmd-btn { min-height: 44px; }",
      "#researchMD .rmd-filter-tabs { display: flex; gap: 6px; flex-wrap: wrap; }",
      "#researchMD .rmd-chip { border: 1px solid transparent; background: var(--rmd-fill); color: var(--rmd-mut); font: 500 12.5px var(--rmd-f); border-radius: 999px; padding: 4px 10px; cursor: pointer; min-height: 36px; }",
      "#researchMD .rmd-chip.rmd-chip-active { background: var(--rmd-acc-soft); color: var(--rmd-acc); border-color: rgba(27, 65, 191, 0.35); font-weight: 600; }",
      "#researchMD .rmd-studies-list { display: flex; flex-direction: column; min-width: 0; }",
      "#researchMD .rmd-study-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; border-bottom: 1px solid var(--rmd-line); cursor: pointer; transition: background 0.1s ease; min-width: 0; max-width: 100%; }",
      "#researchMD .rmd-study-row:hover { background: var(--rmd-acc-soft); }",
      "#researchMD .rmd-study-row-selected { background: var(--rmd-acc-soft); outline: 2px solid var(--rmd-acc); outline-offset: -2px; }",
      "#researchMD .rmd-study-row-main { flex: 1 1 160px; min-width: 0; display: flex; flex-direction: column; gap: 3px; }",
      "#researchMD .rmd-study-row-title-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }",
      "#researchMD .rmd-study-label { font-size: 14.5px; color: var(--rmd-ink); overflow-wrap: anywhere; }",
      "#researchMD .rmd-study-data-str { font: 500 12.5px var(--rmd-mono); color: var(--rmd-mut); overflow-wrap: anywhere; }",
      "#researchMD .rmd-study-loc-str { font: 400 12px var(--rmd-f); color: var(--rmd-mut); display: flex; align-items: flex-start; gap: 4px; overflow-wrap: anywhere; }",
      "#researchMD .rmd-study-row-actions { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }",
      "/* Detail & Form Cards */",
      "#researchMD .rmd-detail-card, #researchMD .rmd-form-card { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 14px; padding: 22px; display: flex; flex-direction: column; gap: 18px; width: 100%; max-width: 760px; margin: 0 auto; box-shadow: 0 1px 3px rgba(17, 28, 68, 0.05); }",
      "#researchMD .rmd-detail-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; border-bottom: 1px solid var(--rmd-line); padding-bottom: 14px; }",
      "#researchMD .rmd-detail-title { margin: 4px 0 0; font: 800 21px/1.3 var(--rmd-f); color: var(--rmd-ink); letter-spacing: -0.015em; }",
      "#researchMD .rmd-detail-header-actions { display: flex; align-items: center; gap: 8px; }",
      "#researchMD .rmd-section-block { display: flex; flex-direction: column; gap: 10px; }",
      "#researchMD .rmd-section-label { margin: 0; font: 700 12.5px var(--rmd-f); text-transform: uppercase; letter-spacing: 0.06em; color: var(--rmd-acc); }",
      "#researchMD .rmd-data-box { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }",
      "#researchMD .rmd-data-box-row { display: flex; gap: 10px; font-size: 15px; line-height: 1.5; align-items: baseline; flex-wrap: wrap; }",
      "#researchMD .rmd-data-box-lbl { color: var(--rmd-mut); min-width: 120px; font-weight: 600; }",
      "#researchMD .rmd-2x2-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 14.5px; }",
      "#researchMD .rmd-grid-cell { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 8px; padding: 10px 12px; line-height: 1.45; }",
      "#researchMD .rmd-grid-cell span { display: block; font-size: 12px; font-weight: 600; color: var(--rmd-mut); margin-bottom: 3px; text-transform: uppercase; letter-spacing: 0.04em; }",
      "#researchMD .rmd-provenance-box { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; font-size: 15px; line-height: 1.55; }",
      "#researchMD .rmd-prov-row { display: flex; gap: 10px; flex-wrap: wrap; }",
      "#researchMD .rmd-prov-lbl { color: var(--rmd-mut); min-width: 92px; font-weight: 600; }",
      "#researchMD .rmd-quote-block { background: var(--rmd-panel); border: 1px solid var(--rmd-line); padding: 12px 14px; margin-top: 6px; border-radius: 8px; }",
      "#researchMD .rmd-quote-tag { font: 700 11.5px var(--rmd-f); text-transform: uppercase; letter-spacing: 0.05em; color: var(--rmd-acc); margin-bottom: 6px; }",
      "#researchMD .rmd-quote-block blockquote { margin: 0; font-style: italic; color: var(--rmd-ink); font-size: 14.5px; line-height: 1.6; }",
      "#researchMD .rmd-verify-block { border-top: 1px solid var(--rmd-line); padding-top: 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }",
      "#researchMD .rmd-verify-status-box { display: flex; align-items: center; gap: 10px; }",
      "#researchMD .rmd-verify-status-box strong { font-size: 13.5px; }",
      "#researchMD .rmd-verify-status-box p { margin: 0; font-size: 12px; color: var(--rmd-mut); }",
      "#researchMD .rmd-verify-ok { color: var(--rmd-acc); }",
      "#researchMD .rmd-verify-warn { color: var(--rmd-warn); }",
      "#researchMD .rmd-sub-card { background: var(--rmd-fill); border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 10px; }",
      "#researchMD .rmd-locator-section { border-top: 1px solid var(--rmd-line); padding-top: 12px; display: flex; flex-direction: column; gap: 10px; }",
      "#researchMD .rmd-checkbox-field { border-top: 1px solid var(--rmd-line); padding-top: 12px; }",
      "#researchMD .rmd-check-label { display: flex; align-items: center; gap: 8px; font: 500 13.5px var(--rmd-f); color: var(--rmd-ink); cursor: pointer; }",
      "#researchMD .rmd-check-note { margin: 3px 0 0 24px; font-size: 11.5px; color: var(--rmd-mut); }",
      "/* Run Meta-Analysis Screen */",
      "#researchMD .rmd-run-screen { display: flex; flex-direction: column; flex: 1; height: 100%; min-height: 0; overflow-y: auto; }",
      "#researchMD .rmd-run-layout { display: grid; grid-template-columns: 310px minmax(0, 1fr); gap: 18px; padding: 18px 22px 40px; max-width: 1280px; margin: 0 auto; width: 100%; }",
      "#researchMD .rmd-run-layout > * { min-width: 0; }",
      "#researchMD .rmd-run-settings-panel { display: flex; flex-direction: column; gap: 14px; min-width: 0; }",
      "#researchMD .rmd-eligibility-box { background: var(--rmd-fill); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 4px; font-size: 13px; }",
      "#researchMD .rmd-elig-stat { font-weight: 500; }",
      "#researchMD .rmd-elig-warn { font-size: 12px; color: var(--rmd-warn); display: flex; align-items: center; gap: 5px; }",
      "#researchMD .rmd-results-wrap { display: flex; flex-direction: column; gap: 16px; min-width: 0; }",
      "#researchMD .rmd-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }",
      "#researchMD .rmd-kpi-card { background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 4px; }",
      "#researchMD .rmd-kpi-highlight { border-color: var(--rmd-acc); background: var(--rmd-acc-soft); }",
      "#researchMD .rmd-kpi-lbl { font: 600 11.5px var(--rmd-f); text-transform: uppercase; letter-spacing: 0.04em; color: var(--rmd-mut); }",
      "#researchMD .rmd-kpi-highlight .rmd-kpi-lbl { color: var(--rmd-acc); }",
      "#researchMD .rmd-kpi-val { font: 700 22px/1.2 var(--rmd-f); color: var(--rmd-ink); font-variant-numeric: tabular-nums; }",
      "#researchMD .rmd-kpi-sub { font: 500 12px var(--rmd-mono); color: var(--rmd-mut); }",
      "#researchMD .rmd-notices-box { background: var(--rmd-warn-soft); border: 1px solid var(--rmd-warn); border-radius: 8px; padding: 10px 14px; display: flex; flex-direction: column; gap: 4px; }",
      "#researchMD .rmd-notice-item { display: flex; align-items: center; gap: 8px; font: 500 12.5px var(--rmd-f); color: var(--rmd-warn); }",
      "#researchMD .rmd-forest-card { overflow: hidden; padding: 18px 20px; }",
      "#researchMD .rmd-forest-card-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }",
      "#researchMD .rmd-forest-legend { display: flex; align-items: center; gap: 16px; font-size: 12px; color: var(--rmd-mut); }",
      "#researchMD .rmd-legend-item { display: flex; align-items: center; gap: 6px; }",
      "#researchMD .rmd-leg-box { width: 10px; height: 10px; background: var(--rmd-acc); border-radius: 1px; display: inline-block; }",
      "#researchMD .rmd-leg-diamond { width: 10px; height: 10px; background: var(--rmd-acc); transform: rotate(45deg); display: inline-block; }",
      "#researchMD .rmd-svg-scroll-container { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }",
      "#researchMD .rmd-run-scroll-hint { display: none; margin: 6px 0 0; font: 400 11.5px/1.4 var(--rmd-f); color: var(--rmd-mut); }",
      "@media (max-width: 640px) {",
      "  #researchMD .rmd-run-scroll-hint { display: block; }",
      "  #researchMD .rmd-svg-scroll-container svg.rmd-baujat-svg, #researchMD .rmd-svg-scroll-container svg.rmd-galbraith-svg, #researchMD .rmd-svg-scroll-container svg.rmd-funnel-svg { max-width: 100%; height: auto; }",
      "}",
      "#researchMD .rmd-plain-chooser { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 10px 12px; margin-bottom: 12px; }",
      "#researchMD .rmd-plain-q { margin: 0 0 8px; font: 600 13px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-plain-opts { display: flex; flex-wrap: wrap; gap: 6px; }",
      "#researchMD .rmd-plain-opts .rmd-btn[aria-pressed=\"true\"] { border-color: var(--rmd-acc); color: var(--rmd-acc); background: var(--rmd-panel); }",
      "#researchMD .rmd-plain-why { margin: 8px 0 0; font: 400 12.5px/1.45 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-what-mean-box { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 10px 12px; margin: 0 0 14px; }",
      "#researchMD .rmd-what-mean-title { margin: 0 0 6px; font: 600 12px var(--rmd-f); text-transform: uppercase; letter-spacing: 0.04em; color: var(--rmd-mut); }",
      "#researchMD .rmd-what-mean { margin: 0 0 6px; font: 400 13px/1.5 var(--rmd-f); color: var(--rmd-ink); overflow-wrap: anywhere; }",
      "#researchMD .rmd-what-mean:last-child { margin-bottom: 0; }",
      "#researchMD .rmd-forest-caption { margin: 10px 0 0; }",
      "#researchMD .rmd-run-export-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 16px; }",
      "#researchMD .rmd-run-export-title { margin: 0; font: 600 13.5px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-run-export-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }",
      "#researchMD .rmd-fig-custom { flex-basis: 100%; width: 100%; border: 1px solid var(--rmd-line); border-radius: 10px; background: var(--rmd-fill); margin-top: 8px; box-sizing: border-box; }",
      "#researchMD .rmd-fig-custom-toggle { list-style: none; cursor: pointer; min-height: 48px; padding: 10px 14px; font: 600 13px var(--rmd-f); color: var(--rmd-ink); display: flex; align-items: center; justify-content: space-between; gap: 8px; box-sizing: border-box; touch-action: manipulation; }",
      "#researchMD .rmd-fig-custom-toggle::-webkit-details-marker { display: none; }",
      "#researchMD .rmd-fig-custom-chev { transition: transform 180ms cubic-bezier(0.23, 1, 0.32, 1); flex-shrink: 0; color: var(--rmd-mut); }",
      "#researchMD .rmd-fig-custom[open] .rmd-fig-custom-chev { transform: rotate(180deg); }",
      "#researchMD .rmd-fig-custom:not([open]) .rmd-fig-custom-grid { display: none; }",
      "#researchMD .rmd-fig-custom-grid { display: grid; grid-template-columns: 1fr; gap: 10px; padding: 12px 14px 14px; border-top: 1px solid var(--rmd-line); }",
      "@media (min-width: 600px) { #researchMD .rmd-fig-custom-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }",
      "#researchMD .rmd-fig-custom-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }",
      "#researchMD .rmd-fig-custom-field label { font: 600 12px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-fig-custom-field input, #researchMD .rmd-fig-custom-field select { width: 100%; box-sizing: border-box; min-height: 48px; padding: 8px 10px; font: 400 16px/1.3 var(--rmd-f); border: 1px solid var(--rmd-line); border-radius: 8px; background: var(--rmd-panel); color: var(--rmd-ink); }",
      "#researchMD .rmd-fig-custom-actions { display: flex; justify-content: flex-end; align-items: center; grid-column: 1 / -1; }",
      "#researchMD .rmd-fig-custom-actions .rmd-btn { min-height: 48px; }",
      "#researchMD .rmd-mobile-back-studies { display: none; margin-bottom: 10px; }",
      "/* Modals */",
      "#researchMD .rmd-modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.45); z-index: 10060; display: flex; align-items: center; justify-content: center; padding: 16px 16px max(24px, env(safe-area-inset-bottom, 0px)); }",
      "#researchMD .rmd-modal-card { background: var(--rmd-panel); border-radius: 14px; width: 100%; max-width: 500px; padding: 22px; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 10px 30px rgba(0,0,0,0.25); max-height: calc(90vh - env(safe-area-inset-bottom, 0px)); overflow-y: auto; }",
      "#researchMD .rmd-modal-wide { max-width: 680px; }",
      "#researchMD .rmd-modal-header { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--rmd-line); padding-bottom: 10px; }",
      "#researchMD .rmd-modal-header h3 { margin: 0; font: 700 17px var(--rmd-f); }",
      "#researchMD .rmd-modal-warn { border-bottom-color: var(--rmd-warn); }",
      "#researchMD .rmd-warn-hdr-icon { color: var(--rmd-warn); flex-shrink: 0; margin-right: 8px; }",
      "#researchMD .rmd-modal-footer { position: sticky; bottom: -22px; background: var(--rmd-panel); z-index: 2; display: flex; align-items: center; justify-content: flex-end; gap: 10px; border-top: 1px solid var(--rmd-line); padding: 12px 0 max(20px, env(safe-area-inset-bottom, 0px)); margin-top: 6px; }",
      "#researchMD #rmdProjCreateErr, #researchMD #rmdRenameErr { margin-bottom: 6px; position: relative; z-index: 1; scroll-margin-bottom: 84px; }",
      "#researchMD #rmdProjCreateErr:empty, #researchMD #rmdRenameErr:empty { display: none; }",
      "/* Glossary sheet */",
      "#researchMD .rmd-glossary-card { max-width: 560px; }",
      "#researchMD .rmd-glossary-search { width: 100%; box-sizing: border-box; font: 400 15px var(--rmd-f); padding: 10px 12px; border: 1px solid var(--rmd-line); border-radius: 10px; background: var(--rmd-fill); color: var(--rmd-ink); }",
      "#researchMD .rmd-glossary-list { display: flex; flex-direction: column; gap: 10px; overflow-y: auto; }",
      "#researchMD .rmd-glossary-item { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 10px 12px; }",
      "#researchMD .rmd-glossary-item strong { font: 600 14px var(--rmd-f); color: var(--rmd-ink); display: block; margin-bottom: 4px; }",
      "#researchMD .rmd-glossary-item p { margin: 0; font: 400 13px/1.45 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-glossary-eg { margin-top: 4px !important; color: var(--rmd-mut) !important; font-size: 12.5px !important; }",
      "/* Why this matters sheet */",
      "#researchMD .rmd-why-card { max-width: 560px; }",
      "#researchMD .rmd-why-lead { margin: 0; font: 400 14px/1.55 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-why-words { margin: 0; font: 600 11.5px var(--rmd-f); text-transform: uppercase; letter-spacing: 0.04em; color: var(--rmd-mut); }",
      "#researchMD .rmd-why-term { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 10px 12px; }",
      "#researchMD .rmd-why-term strong { display: block; font: 600 14px var(--rmd-f); color: var(--rmd-ink); margin-bottom: 3px; }",
      "#researchMD .rmd-why-term p { margin: 0; font: 400 13px/1.45 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-why-eg { margin-top: 4px !important; color: var(--rmd-mut) !important; font-size: 12.5px !important; }",
      "/* 409 Conflict Dialog */",
      "#researchMD .rmd-conflict-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }",
      "#researchMD .rmd-conflict-col { background: var(--rmd-fill); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 8px; border: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-conflict-tag { font: 600 11px var(--rmd-f); text-transform: uppercase; color: var(--rmd-mut); }",
      "#researchMD .rmd-conflict-col h4 { margin: 0; font: 600 15px var(--rmd-f); }",
      "#researchMD .rmd-conflict-values { font: 500 12.5px var(--rmd-mono); color: var(--rmd-ink); }",
      "#researchMD .rmd-conflict-quote { font-style: italic; font-size: 12px; color: var(--rmd-mut); background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 6px; padding: 8px 10px; }",
      "#researchMD .rmd-conflict-ver { font-size: 12px; color: var(--rmd-mut); }",
      "/* Responsive Breakpoints: Tablet (>= 768px) vs Phone (< 768px) */",
      "@media (max-width: 767px) {",
      "  #researchMD .rmd-shell-tabs { padding: 2px 10px 6px; }",
      "  #researchMD #rmdHelpWrap { padding: 0 10px; }",
      "  #researchMD .rmd-studies-screen { flex: 0 0 auto; height: auto; min-height: 0; overflow: visible; }",
      "  #researchMD .rmd-studies-topbar { padding: 8px 12px; gap: 8px; }",
      "  #researchMD .rmd-studies-topbar [data-rmd='to-projects'] { display: none; }",
      "  #researchMD .rmd-pane-header { padding: 8px 12px; }",
      "  #researchMD .rmd-study-row { flex-wrap: wrap; padding: 10px 12px; }",
      "  #researchMD .rmd-topbar-actions { width: 100%; }",
      "  #researchMD .rmd-topbar-actions .rmd-btn { flex: 1 1 auto; min-height: 44px; min-width: 0; max-width: 100%; }",
      "  #researchMD .rmd-split-layout { flex-direction: column; flex: none; min-height: auto; overflow: visible; min-width: 0; width: 100%; }",
      "  #researchMD .rmd-pane-left { flex: none; border-right: 0; min-width: 0; width: 100%; overflow-y: visible; }",
      "  #researchMD .rmd-pane-right { flex: none; padding: 14px; min-width: 0; width: 100%; overflow-y: visible; }",
      "  #researchMD .rmd-run-screen { flex: 0 0 auto; height: auto; min-height: 0; overflow-y: visible; }",
      "  #researchMD .rmd-phone-seg { display: flex; }",
      "  #researchMD .rmd-phone-hidden { display: none !important; }",
      "  #researchMD .rmd-mobile-back-studies { display: inline-flex; }",
      "  #researchMD .rmd-run-export-actions { width: 100%; }",
      "  #researchMD .rmd-run-export-actions .rmd-btn { flex: 1 1 auto; min-height: 44px; justify-content: center; }",
      "  #researchMD .rmd-run-layout { grid-template-columns: minmax(0, 1fr); padding: 12px 14px; }",
      "  #researchMD .rmd-conflict-grid { grid-template-columns: 1fr; }",
      "}",
      "@media (max-width: 1023px) {",
      "  #researchMD .rmd-studies-topbar { flex-wrap: wrap; padding: 10px 14px; }",
      "  #researchMD .rmd-topbar-left { flex: 1 1 100%; }",
      "  #researchMD .rmd-topbar-proj-info { flex-wrap: wrap; row-gap: 4px; }",
      "}",
      "#researchMD .rmd-topbar-proj-info .rmd-badge { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
      "@media (min-width: 768px) {",
      "  #researchMD .rmd-project-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }",
      "  #researchMD .rmd-projects-screen, #researchMD .rmd-p2-screen { max-width: 1240px; padding: 20px max(24px, env(safe-area-inset-right)) 52px max(24px, env(safe-area-inset-left)); }",
      "  #researchMD .rmd-shell-tabs { padding: 6px max(24px, env(safe-area-inset-right)) 10px max(24px, env(safe-area-inset-left)); gap: 8px; }",
      "  #researchMD .rmd-tab { min-height: 44px; padding: 8px 16px; font-size: 14px; }",
      "  #researchMD .rmd-modal-wide { max-width: 760px; }",
      "  #researchMD .rmd-form-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }",
      "}",
      "@media (min-width: 768px) and (max-width: 1023px) {",
      "  #researchMD .rmd-run-layout { grid-template-columns: 245px minmax(0, 1fr); gap: 16px; padding: 16px 20px 44px; }",
      "  #researchMD .rmd-pane-left { flex: 0 0 36%; min-width: 250px; }",
      "}",
      "@media (min-width: 1024px) {",
      "  #researchMD .rmd-project-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }",
      "}",
      "/* Phase 2: shell screen tabs */",
      "#researchMD .rmd-shell-tabs-wrap { position: relative; display: flex; align-items: center; gap: 4px; padding: 0 8px; min-width: 0; max-width: 100%; box-sizing: border-box; background: linear-gradient(180deg, #e9f0fc 0%, #f7f4ec 100%); }",
      "#researchMD .rmd-shell-tabs { position: relative; flex: 1; min-width: 0; display: flex; gap: 6px; padding: 4px 6px 8px; overflow-x: auto; scroll-padding-inline: 12px; scroll-behavior: smooth; -webkit-overflow-scrolling: touch; background: transparent; scrollbar-width: none; }",
      "#researchMD .rmd-shell-tabs::-webkit-scrollbar { display: none; }",
      "#researchMD .rmd-shell-tabs-wrap.has-left .rmd-shell-tabs { -webkit-mask-image: linear-gradient(to right, transparent 0, #000 18px, #000 100%); mask-image: linear-gradient(to right, transparent 0, #000 18px, #000 100%); }",
      "#researchMD .rmd-shell-tabs-wrap.has-right .rmd-shell-tabs { -webkit-mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 18px), transparent 100%); mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 18px), transparent 100%); }",
      "#researchMD .rmd-shell-tabs-wrap.has-left.has-right .rmd-shell-tabs { -webkit-mask-image: linear-gradient(to right, transparent 0, #000 18px, #000 calc(100% - 18px), transparent 100%); mask-image: linear-gradient(to right, transparent 0, #000 18px, #000 calc(100% - 18px), transparent 100%); }",
      "#researchMD .rmd-tabs-cue { position: static; transform: none; flex: 0 0 28px; width: 28px; height: 34px; padding: 0; border-radius: 999px; border: 1px solid var(--rmd-line); background: var(--rmd-panel); color: var(--rmd-acc); font: 700 18px/1 var(--rmd-f); display: none; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 1px 3px rgba(17, 28, 68, 0.08); touch-action: manipulation; }",
      "#researchMD .rmd-tabs-cue-l { order: 0; }",
      "#researchMD .rmd-shell-tabs { order: 1; }",
      "#researchMD .rmd-tabs-cue-r { order: 2; }",
      "#researchMD .rmd-shell-tabs-wrap.has-left .rmd-tabs-cue-l { display: inline-flex; }",
      "#researchMD .rmd-shell-tabs-wrap.has-right .rmd-tabs-cue-r { display: inline-flex; }",
      "#researchMD .rmd-tab { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 1px solid rgba(27, 65, 191, 0.14); background: rgba(251, 248, 241, 0.92); font: 500 13px/1.2 var(--rmd-f); color: var(--rmd-ink); padding: 6px 12px; border-radius: var(--rmd-r-chip, 999px); cursor: pointer; min-height: 40px; white-space: nowrap; max-width: none; overflow: visible; touch-action: manipulation; box-shadow: 0 1px 2px rgba(17, 28, 68, 0.05); }",
      "#researchMD .rmd-tab-ico { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; line-height: 1; }",
      "#researchMD .rmd-tab-lbl { display: inline; }",
      "@media (max-width: 767px) {",
      "  #researchMD .rmd-shell-tabs-wrap:not(.rmd-shell-tabs-more-wrap) { padding: 0 var(--rmd-s4); }",
      "  #researchMD .rmd-shell-tabs-wrap:not(.rmd-shell-tabs-more-wrap) .rmd-tabs-cue { display: none !important; }",
      "  #researchMD .rmd-shell-tabs:not(.rmd-shell-tabs-more) { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); flex-wrap: wrap; gap: 6px; padding: 4px 0 var(--rmd-s2); overflow-x: visible; -webkit-mask-image: none; mask-image: none; }",
      "  #researchMD .rmd-shell-tabs:not(.rmd-shell-tabs-more) .rmd-tab { width: 100%; margin: 0; box-sizing: border-box; gap: 4px; padding: 0 6px; font-size: 12px; line-height: 1; min-width: 0; height: 44px; min-height: 44px; max-width: none; overflow: visible; justify-content: center; align-items: center; }",
      "  #researchMD .rmd-shell-tabs:not(.rmd-shell-tabs-more) .rmd-tab .rmd-tab-lbl { display: inline; }",
      "  #researchMD .rmd-shell-tabs:not(.rmd-shell-tabs-more) .rmd-tab-wide { grid-column: span 2; }",
      "  #researchMD .rmd-shell-tabs:not(.rmd-shell-tabs-more) .rmd-tab.rmd-tab-active { padding: 0 6px; }",
      "}",
      "@media (hover: hover) and (pointer: fine) {",
      "  #researchMD .rmd-tab:hover { background: #fbf8f1; color: var(--rmd-ink); border-color: rgba(27, 65, 191, 0.28); }",
      "  #researchMD .rmd-tab.rmd-tab-active:hover { background: var(--rmd-acc-grad); color: #ffffff; }",
      "}",
      "#researchMD .rmd-tab-active { background: var(--rmd-acc-grad); color: #ffffff; border-color: transparent; font-weight: 600; box-shadow: 0 2px 6px rgba(27, 65, 191, 0.30); }",
      "#researchMD .rmd-tab-active .rmd-tab-ico, #researchMD .rmd-tab-active .rmd-tab-lbl { color: #ffffff; }",
      "@keyframes rmdScreenEnter { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }",
      "#researchMD #rmdScreenBody.rmd-screen-enter { animation: rmdScreenEnter 160ms ease-out; }",
      "#researchMD button:focus-visible, #researchMD a:focus-visible { outline: 2px solid var(--rmd-acc); outline-offset: 2px; }",
      "/* Phase 2: shared screen scaffolding */",
      "#researchMD .rmd-p2-screen { padding: 20px 16px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1080px; margin: 0 auto; width: 100%; min-width: 0; box-sizing: border-box; }",
      "#researchMD .rmd-p2-cols { display: grid; grid-template-columns: 1fr; gap: 16px; align-items: start; }",
      "#researchMD .rmd-banner { border-radius: 10px; padding: 10px 14px; display: flex; flex-direction: column; gap: 6px; font-size: 13.5px; align-items: flex-start; }",
      "#researchMD .rmd-banner.rmd-banner-compact { flex-direction: row; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; padding: 6px 10px; margin: 4px 0 2px; font-size: 12.5px; }",
      "#researchMD .rmd-banner.rmd-banner-compact > span { flex: 1 1 180px; min-width: 0; line-height: 1.3; }",
      "#researchMD .rmd-banner.rmd-banner-compact .rmd-btn { background: var(--rmd-panel); color: var(--rmd-acc); border: 1px solid rgba(27, 65, 191, 0.25); flex: 0 0 auto; }",
      "#researchMD .rmd-banner-error { background: var(--rmd-bad-soft); border: 1px solid var(--rmd-bad); color: var(--rmd-bad); }",
      "#researchMD .rmd-banner-warn { background: var(--rmd-warn-soft); border: 1px solid var(--rmd-warn); color: var(--rmd-warn); }",
      "#researchMD .rmd-banner-info { background: var(--rmd-acc-soft); border: 1px solid var(--rmd-acc); color: var(--rmd-acc); }",
      "#researchMD .rmd-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; min-width: 44px; min-height: 44px; padding: 0; border: 1px solid var(--rmd-line); border-radius: var(--rmd-r-ctl); background: var(--rmd-panel); color: var(--rmd-ink); cursor: pointer; flex: 0 0 auto; transition: background 0.15s, border-color 0.15s, color 0.15s, transform 0.12s; -webkit-tap-highlight-color: transparent; }",
      "#researchMD .rmd-icon-btn:hover { background: var(--rmd-fill); border-color: rgba(20, 32, 43, 0.24); }",
      "#researchMD .rmd-icon-btn:active { transform: scale(0.95); }",
      "#researchMD .rmd-icon-btn:focus-visible { outline: 2px solid var(--rmd-acc); outline-offset: 2px; }",
      "#researchMD .rmd-icon-btn-primary { background: var(--rmd-acc); border-color: var(--rmd-acc); color: #ffffff; }",
      "#researchMD .rmd-icon-btn-primary:hover { background: var(--rmd-acc-dark); border-color: var(--rmd-acc-dark); color: #ffffff; }",
      "#researchMD .rmd-icon-btn-quiet { background: transparent; border-color: transparent; color: var(--rmd-mut); }",
      "#researchMD .rmd-icon-btn-quiet:hover { background: var(--rmd-fill); color: var(--rmd-ink); }",
      "#researchMD .rmd-icon-btn-danger:hover, #researchMD .rmd-icon-btn-danger:active { background: var(--rmd-bad-soft); border-color: rgba(180, 35, 24, 0.25); color: var(--rmd-bad); }",
      "#researchMD .rmd-disclosure-summary { list-style: none; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 10px; font: 600 15px/1.4 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-disclosure-summary::-webkit-details-marker { display: none; }",
      "#researchMD .rmd-disclosure-chev { flex: 0 0 auto; color: var(--rmd-mut); transition: transform 0.18s cubic-bezier(0.23, 1, 0.32, 1); }",
      "#researchMD details[open] > .rmd-disclosure-summary .rmd-disclosure-chev { transform: rotate(180deg); }",
      "#researchMD .rmd-banner-code { font: 500 11.5px var(--rmd-mono); opacity: 0.85; }",
      "#researchMD .rmd-loading { padding: 16px 0; text-align: left; color: var(--rmd-ink); font-size: 15px; }",
      "#researchMD .rmd-loading-box { padding: 8px 0; }",
      "#researchMD .rmd-muted { color: var(--rmd-mut); }",
      "#researchMD .rmd-mono-sm { font: 500 12.5px var(--rmd-mono); overflow-wrap: anywhere; }",
      "#researchMD .rmd-row-btn { display: flex; flex-direction: column; gap: 4px; width: 100%; text-align: left; border: 0; border-bottom: 1px solid var(--rmd-line); background: none; padding: 14px 16px; cursor: pointer; font: 400 15px var(--rmd-f); color: var(--rmd-ink); touch-action: manipulation; }",
      "#researchMD .rmd-row-btn:hover { background: var(--rmd-acc-soft); }",
      "#researchMD .rmd-row-selected { background: var(--rmd-acc-soft); outline: 2px solid var(--rmd-acc); outline-offset: -2px; }",
      "#researchMD .rmd-row-title { font-weight: 700; font-size: 15px; line-height: 1.45; overflow-wrap: anywhere; }",
      "#researchMD .rmd-row-meta { font-size: 13px; color: var(--rmd-mut); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }",
      "#researchMD .rmd-item-title { margin: 0; font: 700 18px/1.35 var(--rmd-f); overflow-wrap: anywhere; color: var(--rmd-ink); }",
      "#researchMD .rmd-item-meta { font-size: 13.5px; color: var(--rmd-mut); display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }",
      "#researchMD .rmd-abstract-box { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 14px 16px; max-height: 290px; overflow-y: auto; overscroll-behavior: contain; font-size: 15px; line-height: 1.65; overflow-wrap: anywhere; white-space: pre-wrap; color: var(--rmd-ink); }",
      "/* Phase 2: protocol */",
      "#researchMD .rmd-field-list { display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-field-list-row { display: flex; gap: 8px; align-items: center; }",
      "#researchMD .rmd-field-list-row input { flex: 1; min-width: 0; }",
      "#researchMD .rmd-lock-box { background: var(--rmd-acc-soft); border: 1px solid var(--rmd-acc); border-radius: 10px; padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; font-size: 14px; }",
      "#researchMD .rmd-lock-hash { font: 500 12.5px var(--rmd-mono); overflow-wrap: anywhere; color: var(--rmd-ink); }",
      "#researchMD .rmd-proto-view { display: grid; gap: 10px; font-size: 15px; line-height: 1.6; margin: 0; }",
      "#researchMD .rmd-proto-view dt { font: 700 12.5px var(--rmd-f); text-transform: uppercase; letter-spacing: 0.05em; color: var(--rmd-acc); margin-top: 6px; }",
      "#researchMD .rmd-proto-view dd { margin: 0; padding: 10px 14px; border: 1px solid var(--rmd-line); border-radius: 10px; background: var(--rmd-fill); color: var(--rmd-ink); overflow-wrap: anywhere; white-space: pre-wrap; }",
      "#researchMD .rmd-proto-view ul { margin: 4px 0 0; padding-left: 20px; }",
      "#researchMD .rmd-proto-sec-card { margin-top: 12px; padding: 14px 16px; border: 1px solid var(--rmd-line); border-radius: 10px; background: var(--rmd-fill); }",
      "#researchMD .rmd-proto-sec-head { display: block; font: 700 16px/1.35 var(--rmd-f); color: var(--rmd-ink); margin-bottom: 6px; }",
      "#researchMD .rmd-proto-sec-body { margin: 0; font: 400 15px/1.65 var(--rmd-f); color: var(--rmd-ink); white-space: pre-line; }",
      "/* Phase 2: screening votes */",
      "#researchMD .rmd-vote-bar { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; }",
      "#researchMD .rmd-vote-btn { border: 1px solid var(--rmd-line); border-radius: 10px; min-height: 54px; font: 600 15px var(--rmd-f); cursor: pointer; touch-action: manipulation; background: var(--rmd-panel); color: var(--rmd-ink); }",
      "#researchMD .rmd-vote-btn:active { opacity: 0.7; }",
      "#researchMD .rmd-vote-include { background: var(--rmd-acc-soft); border-color: var(--rmd-acc); color: var(--rmd-acc); }",
      "#researchMD .rmd-vote-exclude { background: var(--rmd-bad-soft); border-color: var(--rmd-bad); color: var(--rmd-bad); }",
      "#researchMD .rmd-vote-uncertain { background: var(--rmd-warn-soft); border-color: var(--rmd-warn); color: var(--rmd-warn); }",
      "#researchMD .rmd-vote-btn[disabled] { opacity: 0.45; cursor: default; }",
      "#researchMD .rmd-reason-grid { display: flex; flex-wrap: wrap; gap: 8px; }",
      "#researchMD .rmd-reason-chip { border: 1px solid var(--rmd-line); background: var(--rmd-panel); color: var(--rmd-ink); border-radius: 999px; padding: 8px 14px; font: 500 13px var(--rmd-f); cursor: pointer; min-height: 38px; touch-action: manipulation; }",
      "#researchMD .rmd-reason-chip:hover { border-color: var(--rmd-bad); color: var(--rmd-bad); }",
      "#researchMD .rmd-votes-box { display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-vote-line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13.5px; background: var(--rmd-fill); border-radius: 8px; padding: 8px 12px; }",
      "#researchMD .rmd-vote-who { font: 600 11.5px var(--rmd-f); text-transform: uppercase; letter-spacing: 0.04em; color: var(--rmd-mut); min-width: 52px; }",
      "#researchMD .rmd-peer-hidden { color: var(--rmd-mut); font-style: italic; }",
      "#researchMD .rmd-decision-include { color: var(--rmd-acc); font-weight: 600; }",
      "#researchMD .rmd-decision-exclude { color: var(--rmd-bad); font-weight: 600; }",
      "#researchMD .rmd-decision-uncertain { color: var(--rmd-warn); font-weight: 600; }",
      "#researchMD .rmd-progress-line { font: 500 12.5px var(--rmd-f); color: var(--rmd-mut); display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }",
      "/* Phase 2: PRISMA */",
      "#researchMD .rmd-prisma-svg { width: 100%; min-width: 0; max-width: 100%; height: auto; display: block; }",
      "#researchMD .rmd-count-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }",
      "#researchMD .rmd-count-table td { padding: 8px 10px; border-bottom: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-count-table td:last-child { text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }",
      "#researchMD .rmd-count-table th { padding: 8px 10px; text-align: left; font-size: 12px; font-weight: 600; color: var(--rmd-mut); border-bottom: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-count-table th:last-child { text-align: right; }",
      "#researchMD .rmd-sens-card { margin-top: 16px; min-width: 0; overflow: hidden; }",
      "#researchMD .rmd-sens-card .rmd-baujat-svg, #researchMD .rmd-sens-card .rmd-galbraith-svg { max-width: 100%; height: auto; display: block; }",
      "#researchMD .rmd-sens-table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }",
      "#researchMD .rmd-sens-table-wrap .rmd-count-table { min-width: 460px; }",
      "/* Phase 2: responsive */",
      "@media (min-width: 768px) {",
      "  #researchMD .rmd-p2-cols { grid-template-columns: minmax(300px, 380px) 1fr; }",
      "  #researchMD .rmd-p2-screen { padding: 20px 22px 56px; }",
      "}",
      "@media (max-width: 767px) {",
      "  #researchMD .rmd-vote-btn { min-height: 58px; }",
      "  #researchMD .rmd-form-row { grid-template-columns: 1fr; }",
      "  #researchMD .rmd-step-banner { padding: 6px 10px; font-size: 12.5px; }",
      "  #researchMD .rmd-step-next { padding: 6px 12px; font-size: 12px; min-height: 44px; }",
      "  #researchMD .rmd-step-how { font-size: 12px; min-height: 44px; padding: 6px 6px; }",
      "  #researchMD .rmd-step-dismiss { min-height: 44px; min-width: 44px; }",
      "}",
      "/* iPad and wider: full-width forms, two-column short fields, roomy gutters */",
      "@media (min-width: 768px) {",
      "  #researchMD .rmd-p2-screen { max-width: 1120px; padding: 24px 24px 64px; }",
      "  #researchMD .rmd-projects-screen { max-width: 1120px; padding: 24px 24px 56px; }",
      "  #researchMD .rmd-detail-card, #researchMD .rmd-form-card { max-width: 880px; padding: 24px; }",
      "  #researchMD .rmd-pane-left { flex: 0 0 280px; min-width: 240px; }",
      "  #researchMD .rmd-pane-right { padding: 18px 16px 40px; }",
      "  #researchMD .rmd-modal-card { max-width: 880px; }",
      "  #researchMD .rmd-modal-wide { max-width: 880px; }",
      "  #researchMD .rmd-shell-tabs { flex-wrap: wrap; overflow-x: visible; padding-left: 24px; padding-right: 24px; -webkit-mask-image: none; mask-image: none; }",
      "  #researchMD .rmd-tabs-cue { display: none !important; }",
      "  #researchMD #rmdHelpWrap { padding: 0 24px; }",
      "  #researchMD .rmd-btn { min-height: 44px; }",
      "  #researchMD .rmd-tab { min-height: 44px; }",
      "  #researchMD .rmd-chip { min-height: 44px; }",
      "  #researchMD .rmd-step-next, #researchMD .rmd-step-how, #researchMD .rmd-step-dismiss { min-height: 44px; }",
      "}",
      "/* Phase 3: PDF viewer (offline word-box render) */",
      "#researchMD .rmd-pdf-layout { display: grid; grid-template-columns: 1fr; gap: 16px; padding: 16px; flex: 1; min-height: 0; overflow-y: auto; }",
      "#researchMD .rmd-pdf-main { display: flex; flex-direction: column; gap: 10px; min-width: 0; }",
      "#researchMD .rmd-pdf-side { display: flex; flex-direction: column; gap: 12px; min-width: 0; }",
      "#researchMD .rmd-pdf-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-pdf-pageind { font: 500 13px var(--rmd-f); color: var(--rmd-mut); display: inline-flex; align-items: center; gap: 6px; }",
      "#researchMD .rmd-pdf-pageind input { width: 64px; padding: 5px 8px; }",
      "#researchMD .rmd-pdf-scroll { overflow: auto; max-width: 100%; max-height: 72vh; background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 8px; padding: 0; -webkit-overflow-scrolling: touch; }",
      "#researchMD .rmd-pdf-page { position: relative; overflow: hidden; background: #fbfaf7; margin: 0 auto; box-shadow: 0 1px 4px rgba(0,0,0,0.18); }",
      "#researchMD .rmd-pdf-word { position: absolute; white-space: nowrap; color: #16202a; font-family: Georgia, 'Times New Roman', serif; line-height: 1; cursor: text; }",
      "#researchMD .rmd-pdf-highlight { position: absolute; border: 2px solid #1b41bf; background: rgba(27,65,191,0.16); border-radius: 2px; pointer-events: none; }",
      "#researchMD .rmd-pdf-ocr { margin: 0; }",
      "#researchMD .rmd-pdf-hint { font-size: 12px; margin: 0; }",
      "/* Phase 3: extraction form */",
      "#researchMD .rmd-extract-selects { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }",
      "#researchMD .rmd-extract-form-body { padding: 14px 16px 40px; display: flex; flex-direction: column; gap: 14px; overflow-y: visible; }",
      "@media (max-width: 767px) {",
      "  #researchMD .rmd-abstract-box { max-height: none; overflow-y: visible; overscroll-behavior: auto; }",
      "  #researchMD .rmd-pdf-layout { flex: none; min-height: auto; overflow-y: visible; }",
      "  #researchMD .rmd-pdf-scroll { max-height: none; overflow: visible; }",
      "}",
      "#researchMD .rmd-extract-field { display: flex; flex-direction: column; gap: 7px; border: 1px solid var(--rmd-line); border-radius: 10px; padding: 12px; background: var(--rmd-panel); }",
      "#researchMD .rmd-extract-field-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }",
      "#researchMD .rmd-extract-field-head label { font: 600 13px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-extract-field-actions { display: flex; flex-wrap: wrap; gap: 6px; }",
      "#researchMD .rmd-extract-noquote { font-size: 12px; margin: 0; }",
      "#researchMD .rmd-extract-save-row { border-top: 1px solid var(--rmd-line); padding-top: 12px; }",
      "#researchMD .rmd-suggestion { border: 1px solid var(--rmd-line); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 8px; background: var(--rmd-fill); }",
      "#researchMD .rmd-suggestion-head { display: flex; align-items: center; gap: 8px; }",
      "#researchMD .rmd-suggestion-val { font: 600 15px var(--rmd-mono); color: var(--rmd-ink); }",
      "#researchMD .rmd-audit-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 12.5px; border-bottom: 1px solid var(--rmd-line); padding: 7px 0; }",
      "/* Phase 3: risk of bias */",
      "#researchMD .rmd-rob-tools { display: flex; gap: 6px; flex-wrap: wrap; padding: 10px 16px; border-bottom: 1px solid var(--rmd-line); background: var(--rmd-panel); }",
      "#researchMD .rmd-rob-domain { border: 1px solid var(--rmd-line); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 9px; background: var(--rmd-panel); }",
      "#researchMD .rmd-rob-domain-label { margin: 0; font: 600 13.5px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-rob-sq { display: flex; flex-direction: column; gap: 6px; }",
      "#researchMD .rmd-rob-sq-row { display: grid; grid-template-columns: 1fr 84px; gap: 8px; align-items: center; }",
      "#researchMD .rmd-rob-sq-text { font-size: 12px; color: var(--rmd-mut); line-height: 1.35; }",
      "#researchMD .rmd-rob-stars { display: flex; gap: 6px; flex-wrap: wrap; }",
      "#researchMD .rmd-rob-summary { display: flex; flex-direction: column; gap: 6px; }",
      "#researchMD .rmd-rob-summary-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }",
      "#researchMD .rmd-rob-summary-label { font-size: 12.5px; color: var(--rmd-ink); }",
      "#researchMD .rmd-light { font: 600 11.5px var(--rmd-f); border-radius: 999px; padding: 3px 10px; border: 1px solid transparent; white-space: nowrap; }",
      "#researchMD .rmd-light-low { background: var(--rmd-acc-soft); color: var(--rmd-acc); border-color: var(--rmd-acc); }",
      "#researchMD .rmd-light-mid { background: var(--rmd-warn-soft); color: var(--rmd-warn); border-color: var(--rmd-warn); }",
      "#researchMD .rmd-light-high { background: var(--rmd-bad-soft); color: var(--rmd-bad); border-color: var(--rmd-bad); }",
      "#researchMD .rmd-light-none { background: var(--rmd-fill); color: var(--rmd-mut); border-color: var(--rmd-line); }",
      "#researchMD .rmd-rob-overall { font-size: 13.5px; display: flex; align-items: center; gap: 8px; margin: 8px 0 0; }",
      "#researchMD .rmd-rob-source { font-size: 11.5px; margin: 6px 0 0; }",
      "#researchMD .rmd-rob-consensus { border-top: 1px solid var(--rmd-line); padding-top: 12px; }",
      "#researchMD .rmd-rob-summary-pane { display: flex; flex-direction: column; gap: 16px; }",
      "#researchMD .rmd-rob-figures { display: flex; flex-direction: column; gap: 10px; }",
      "#researchMD .rmd-rob-fig-cap { font-size: 12px; line-height: 1.45; margin: 0; }",
      "#researchMD .rmd-rob-fig-scroll { max-width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; border: 1px solid var(--rmd-line); border-radius: 8px; background: var(--rmd-panel); }",
      "#researchMD .rmd-rob-fig-scroll svg { display: block; max-width: none; }",
      "/* Phase 3: data import */",
      "#researchMD .rmd-data-checks { display: flex; flex-direction: column; gap: 6px; }",
      "#researchMD .rmd-data-check { display: grid; grid-template-columns: auto auto auto 1fr; gap: 8px; align-items: center; border: 1px solid var(--rmd-line); border-radius: 8px; padding: 8px 10px; font-size: 12.5px; }",
      "#researchMD .rmd-data-check-error { background: var(--rmd-bad-soft); }",
      "#researchMD .rmd-data-check-warning { background: var(--rmd-warn-soft); }",
      "#researchMD .rmd-data-check-msg { color: var(--rmd-ink); overflow-wrap: anywhere; }",
      "#researchMD .rmd-data-versions { display: flex; flex-direction: column; }",
      "#researchMD .rmd-data-dict-cols { display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-data-dict-col { display: grid; grid-template-columns: 1fr 110px auto; gap: 8px; align-items: center; border: 1px solid var(--rmd-line); border-radius: 8px; padding: 8px 10px; }",
      "#researchMD .rmd-data-dict-name { color: var(--rmd-ink); }",
      "#researchMD .rmd-data-req { font-size: 12px; white-space: nowrap; }",
      "@media (min-width: 768px) {",
      "  #researchMD .rmd-pdf-layout { grid-template-columns: minmax(0, 1fr) 300px; padding: 18px 22px 40px; }",
      "}",
      "@media (max-width: 767px) {",
      "  #researchMD .rmd-extract-selects { grid-template-columns: 1fr; }",
      "  #researchMD .rmd-data-check { grid-template-columns: auto auto 1fr; }",
      "  #researchMD .rmd-data-check-msg { grid-column: 1 / -1; }",
      "  #researchMD .rmd-data-dict-col { grid-template-columns: 1fr auto; }",
      "  #researchMD .rmd-data-dict-col select { grid-column: 1 / -1; }",
      "}",
      "#researchMD .rmd-banner-sub { display: block; font: 400 12.5px var(--rmd-f); color: var(--rmd-mut); margin-top: 2px; }",
      "#researchMD .rmd-banner-details { margin-top: 6px; font: 400 12px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-banner-details summary { cursor: pointer; }",
      "#researchMD .rmd-step-banner { background: linear-gradient(180deg, #eef3fd 0%, #e5edfc 100%); border: 1px solid rgba(27, 65, 191, 0.22); border-radius: var(--rmd-r-ctl, 12px); margin: var(--rmd-s2) 0 0; padding: 2px 6px 2px var(--rmd-s3); font: 500 12.5px/1.3 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-step-line { display: flex; align-items: center; justify-content: space-between; gap: var(--rmd-s2); flex-wrap: nowrap; }",
      "#researchMD .rmd-step-text { flex: 1 1 auto; min-width: 0; line-height: 1.3; }",
      "#researchMD .rmd-step-text strong { color: var(--rmd-acc); font-weight: 700; }",
      "#researchMD .rmd-step-actions { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; margin-left: auto; }",
      "#researchMD .rmd-step-next { border: 1px solid rgba(27, 65, 191, 0.28); background: #fbf8f1; color: var(--rmd-acc); border-radius: 999px; padding: 4px 10px; font: 600 12px var(--rmd-f); cursor: pointer; min-height: 44px; touch-action: manipulation; white-space: nowrap; box-shadow: 0 1px 2px rgba(17, 28, 68, 0.08); }",
      "#researchMD .rmd-step-how { border: 0; background: none; color: var(--rmd-acc); font: 600 12px var(--rmd-f); cursor: pointer; padding: 4px 6px; min-height: 44px; min-width: 44px; text-decoration: underline; touch-action: manipulation; white-space: nowrap; }",
      "#researchMD .rmd-step-dismiss { border: 0; background: none; color: var(--rmd-mut); font: 600 16px var(--rmd-f); cursor: pointer; padding: 0; min-height: 44px; min-width: 44px; line-height: 1; touch-action: manipulation; }",
      "#researchMD.rmd-has-shell-banner #rmdScreenBody .rmd-step-banner, #researchMD.rmd-has-shell-banner #rmdScreenBody .rmd-next-line { display: none; }",
      "@media (max-width: 767px) {",
      "  #researchMD .rmd-step-banner { padding: 2px 6px 2px var(--rmd-s3); font-size: 12.5px; }",
      "  #researchMD .rmd-step-line { flex-wrap: nowrap; gap: 4px 8px; }",
      "  #researchMD .rmd-step-text { flex: 1 1 auto; min-width: 0; white-space: normal; line-height: 1.3; overflow: visible; }",
      "  #researchMD .rmd-step-actions { flex: 0 0 auto; justify-content: flex-end; }",
      "  #researchMD .rmd-step-next { max-width: none; overflow: visible; white-space: nowrap; padding: 4px 10px; font-size: 12px; min-height: 44px; }",
      "  #researchMD .rmd-step-how { font-size: 12px; min-height: 44px; min-width: 44px; padding: 4px 6px; }",
      "  #researchMD .rmd-step-dismiss { min-height: 44px; min-width: 44px; }",
      "}",
      "#researchMD .rmd-step-tip { margin-top: 6px; font: 400 12.5px/1.45 var(--rmd-f); color: var(--rmd-mut); border-top: 1px solid var(--rmd-line); padding-top: 6px; }",
      "#researchMD .rmd-step-tip p { margin: 3px 0; }",
      "#researchMD .rmd-tab-done { color: var(--rmd-acc); opacity: 1; }",
      "#researchMD .rmd-tab-later { color: var(--rmd-mut); opacity: 1; }",
      "#researchMD .rmd-tab-more { font-weight: 600; }",
      "#researchMD .rmd-tab-stepback { color: var(--rmd-acc); font-weight: 600; }",
      "#researchMD .rmd-shell-tabs-more-wrap { flex: 0 0 auto; }",
      "#researchMD .rmd-shell-tabs-more { padding-top: 0; flex: 1 1 0; min-width: 0; overflow-x: auto; align-items: center; gap: 4px; scroll-padding-inline: 12px; }",
      "#researchMD .rmd-shell-tabs-more .rmd-tab { gap: 4px; padding: 5px 10px; font-size: 12.5px; min-width: 44px; min-height: 44px; flex: 0 0 auto; }",
      "#researchMD .rmd-shell-tabs-more .rmd-tab .rmd-tab-lbl { display: inline; }",
      "#researchMD .rmd-more-search { flex: 0 0 auto; padding: 0 14px 6px; display: flex; align-items: center; gap: 8px; }",
      "#researchMD .rmd-more-search-input { width: 100%; max-width: 420px; min-height: 44px; padding: 8px 14px; border-radius: 999px; border: 1px solid var(--rmd-line); background: var(--rmd-panel); color: var(--rmd-ink); font: 400 13.5px var(--rmd-f); box-sizing: border-box; }",
      "#researchMD .rmd-proj-progress { padding: 4px 16px 10px; display: flex; flex-direction: column; gap: 6px; border-bottom: 1px solid var(--rmd-line); background: var(--rmd-bg); position: relative; z-index: 9; box-shadow: 0 6px 10px -8px rgba(17, 28, 68, 0.16); }",
      "#researchMD .rmd-proj-progress.rmd-proj-progress-slim { padding: 2px 16px 8px; gap: 0; border-bottom: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-proj-progress-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }",
      "#researchMD .rmd-proj-progress-txt { font: 500 12px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-proj-progress-txt strong { color: var(--rmd-ink); font-weight: 600; }",
      "#researchMD .rmd-proj-next { border: 1px solid var(--rmd-line); background: var(--rmd-panel); color: var(--rmd-acc); font: 600 12.5px var(--rmd-f); border-radius: 999px; padding: 0 12px; min-height: 44px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; touch-action: manipulation; white-space: nowrap; }",
      "#researchMD .rmd-proj-next:hover { border-color: var(--rmd-acc); }",
      "#researchMD .rmd-proj-bar { width: 100%; height: 4px; border-radius: 999px; background: var(--rmd-line); overflow: hidden; }",
      "#researchMD .rmd-proj-bar > span { display: block; height: 100%; border-radius: 999px; background: var(--rmd-acc); transition: width 180ms ease; }",
      "@media (min-width: 768px) { #researchMD .rmd-more-search, #researchMD .rmd-proj-progress { padding-left: 24px; padding-right: 24px; } }",
      "#researchMD #rmdHelpWrap, #researchMD #rmdTutWrap { flex: 0 0 auto; }",
      "#researchMD #rmdHelpWrap { padding: 0 16px; }",
      "#researchMD #rmdHelpWrap:empty { padding: 0; }",
      "#researchMD .rmd-help-card { background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 8px 12px; margin: 8px 0; font: 400 13px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-help-card summary { font-weight: 600; cursor: pointer; color: var(--rmd-acc); }",
      "#researchMD .rmd-help-card p { margin: 6px 0; }",
      "#researchMD .rmd-help-eg { color: var(--rmd-mut); }",
      "#researchMD .rmd-help-gloss { color: var(--rmd-mut); font-size: 12.5px; }",
      "#researchMD .rmd-practice-card { padding: 18px; display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }",
      "#researchMD .rmd-practice-card h3 { margin: 0; font: 700 16px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-practice-card p { margin: 0; color: var(--rmd-mut); }",
      "#researchMD .rmd-practice-actions { display: flex; flex-wrap: wrap; gap: 8px; }",
      "#researchMD .rmd-start-screen { padding: 16px; display: flex; flex-direction: column; gap: 12px; max-width: 640px; margin: 0 auto; width: 100%; }",
      "#researchMD .rmd-start-screen h2 { margin: 0; font: 700 20px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-start-choice { text-align: left; background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 12px; padding: 14px 16px; cursor: pointer; font: 600 15px var(--rmd-f); color: var(--rmd-ink); display: flex; flex-direction: column; gap: 4px; }",
      "#researchMD .rmd-start-choice span { font: 400 13px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-start-choice:hover { border-color: var(--rmd-acc); }",
      "#researchMD .rmd-ready-screen, #researchMD .rmd-iec-screen, #researchMD .rmd-plan-screen { padding: var(--rmd-s3) var(--rmd-s4) 124px; gap: var(--rmd-s3); }",
      "#researchMD .rmd-ready-screen .rmd-card, #researchMD .rmd-iec-screen .rmd-card, #researchMD .rmd-plan-screen .rmd-card { padding: 14px var(--rmd-s4); border-radius: var(--rmd-r-card, 16px); }",
      "#researchMD .rmd-ready-screen h3, #researchMD .rmd-iec-screen h3 { margin: 0 0 var(--rmd-s2); font-size: 16.5px; line-height: 1.3; }",
      "#researchMD .rmd-ready-list { list-style: none; margin: 0 0 var(--rmd-s2); padding: 0; display: flex; flex-direction: column; gap: 6px; }",
      "#researchMD .rmd-ready-list li { display: flex; align-items: flex-start; gap: 10px; font: 400 13.5px/1.35 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-ready-list .rmd-badge { min-width: 68px; text-align: center; justify-content: center; flex: 0 0 auto; margin-top: 1px; }",
      "#researchMD .rmd-ready-screen .rmd-help-eg { margin: 0 0 10px; font-size: 13px; line-height: 1.35; }",
      "#researchMD .rmd-ready-screen .rmd-btn-primary { width: 100%; justify-content: center; }",
      "#researchMD .rmd-format-check-list { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-format-check-item { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 10px 12px; border: 1px solid var(--rmd-line); border-radius: 8px; background: var(--rmd-fill); }",
      "#researchMD .rmd-format-check-left { display: flex; align-items: flex-start; gap: 10px; flex: 1; min-width: 0; }",
      "#researchMD .rmd-format-check-icon { flex-shrink: 0; margin-top: 2px; display: inline-flex; }",
      "#researchMD .rmd-format-check-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }",
      "#researchMD .rmd-format-check-label { font: 600 13.5px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-format-check-detail { font: 400 12.5px var(--rmd-f); color: var(--rmd-mut); line-height: 1.4; }",
      "#researchMD .rmd-ready-screen { padding-bottom: max(124px, calc(96px + env(safe-area-inset-bottom, 0px))); scroll-padding-bottom: 124px; }",
      "#researchMD .rmd-ready-screen .rmd-field-hint, #researchMD .rmd-ready-screen #rmdSpPreview { scroll-margin-bottom: 124px; }",
      "#researchMD .rmd-ready-screen .rmd-btn { min-height: 44px; }",
      "#researchMD .rmd-ready-screen .rmd-sp-zip { width: 100%; margin: 8px 0; }",
      "#researchMD .rmd-ready-screen textarea { width: 100%; box-sizing: border-box; resize: vertical; }",
      "#researchMD .rmd-ready-screen .rmd-sp-use { width: 100%; margin-top: 6px; text-align: left; white-space: normal; font-weight: 500; line-height: 1.35; }",
      "#researchMD .rmd-sp-check { display: flex; align-items: center; gap: 10px; min-height: 44px; font: 500 14px/1.35 var(--rmd-f); color: var(--rmd-ink); cursor: pointer; }",
      "#researchMD .rmd-sp-check input { width: 22px; height: 22px; flex: 0 0 auto; margin: 0; accent-color: var(--rmd-acc); }",
      "#researchMD .rmd-shell-footer { display: flex; justify-content: center; align-items: center; gap: 16px; flex-wrap: wrap; padding: 12px 20px max(24px, env(safe-area-inset-bottom, 0px)); margin-top: auto; border-top: 1px solid var(--rmd-line); flex: 0 0 auto; }",
      "#researchMD .rmd-footer-feedback { background: none; border: none; padding: 8px 12px; min-height: 44px; font: 500 12.5px/1.4 var(--rmd-f); color: var(--rmd-mut); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }",
      "#researchMD .rmd-footer-conditions { background: none; border: none; padding: 8px 12px; min-height: 44px; font: 400 12.5px/1.4 var(--rmd-f); color: var(--rmd-mut); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }",
      "#researchMD .rmd-feedback-card { max-width: 480px; }",
      "#researchMD .rmd-feedback-note { font: 400 13px var(--rmd-f); color: var(--rmd-mut); margin: 8px 0; }",
      "#researchMD .rmd-feedback-text { width: 100%; box-sizing: border-box; font: 400 14px var(--rmd-f); color: var(--rmd-ink); background: var(--rmd-panel); border: 1px solid var(--rmd-line); border-radius: 10px; padding: 10px; resize: vertical; }",
      "#researchMD .rmd-feedback-status { font: 400 13px var(--rmd-f); color: var(--rmd-mut); margin: 8px 0; min-height: 18px; }",
      "#researchMD .rmd-feedback-actions { display: flex; gap: 8px; margin-top: 4px; }",
      "#researchMD .rmd-tut-bar { margin: 12px 20px 0; padding: 16px 20px; border: 1px solid var(--rmd-line); border-radius: var(--rmd-r-card, 20px); background: var(--rmd-panel); box-sizing: border-box; box-shadow: 0 1px 3px rgba(16, 24, 32, 0.04); }",
      "#researchMD .rmd-tut-compact { display: flex; flex-direction: column; gap: 12px; min-width: 0; }",
      "#researchMD .rmd-tut-compact-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px; }",
      "#researchMD .rmd-tut-eyebrow { margin: 0; font: 700 11px/1.2 var(--rmd-f); letter-spacing: 0.06em; text-transform: uppercase; color: var(--rmd-mut); }",
      "#researchMD .rmd-tut-title { margin: 0; font: 600 17px/1.35 var(--rmd-f); color: var(--rmd-ink); letter-spacing: -0.01em; }",
      "#researchMD .rmd-tut-meta { margin: 2px 0 0; font: 500 13px/1.4 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-tut-compact-btns { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; width: 100%; }",
      "#researchMD .rmd-tut-compact-btns .rmd-btn { min-height: 44px; white-space: nowrap; }",
      "#researchMD .rmd-tut-success { margin: 10px 0 0; padding: 4px 0 0; display: flex; align-items: flex-start; gap: 8px; font: 500 14px/1.45 var(--rmd-f); color: var(--rmd-ok); animation: rmdScreenEnter 160ms ease-out; }",
      "#researchMD .rmd-tut-success svg { flex: 0 0 auto; margin-top: 2px; }",
      "#researchMD .rmd-tut-toggle { display: inline-flex; align-items: center; gap: 4px; }",
      "#researchMD .rmd-tut-toggle svg { transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1); }",
      "#researchMD .rmd-tut-toggle[aria-expanded=\"true\"] svg { transform: rotate(180deg); }",
      "#researchMD .rmd-tut-details { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--rmd-line); }",
      "#researchMD .rmd-tut-details[hidden] { display: none; }",
      "#researchMD .rmd-tut-top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 6px; }",
      "#researchMD .rmd-tut-prog { font: 600 12px var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-tut-ask { margin: 4px 0; font: 600 13.5px var(--rmd-f); color: var(--rmd-ink); line-height: 1.45; }",
      "#researchMD .rmd-tut-why { margin: 0 0 8px; font: 400 12.5px var(--rmd-f); color: var(--rmd-mut); line-height: 1.4; }",
      "#researchMD .rmd-tut-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }",
      "#researchMD .rmd-tut-actions .rmd-btn { min-height: 44px; }",
      "#researchMD .rmd-tut-def { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; box-sizing: border-box; padding: 4px 2px; font: 400 12px var(--rmd-f); color: var(--rmd-mut); margin-left: auto; cursor: pointer; }",
      "#researchMD .rmd-tut-how-tip { margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--rmd-fill); border: 1px solid var(--rmd-line); font: 400 12.5px/1.45 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-tut-how-tip[hidden] { display: none; }",
      "#researchMD .rmd-tut-how-tip p { margin: 3px 0; }",
      "@media (max-width: 600px) {",
      "  #researchMD .rmd-tut-bar { margin: 12px 16px 0; padding: 16px; border-radius: var(--rmd-r-card, 20px); }",
      "  #researchMD .rmd-tut-def { margin-left: 0; }",
      "}",
      "@media (prefers-reduced-motion: reduce) {",
      "  #researchMD .rmd-tut-toggle svg { transition: none; }",
      "}",
      "#researchMD .rmd-tut-spot { outline: 3px solid var(--rmd-acc) !important; outline-offset: 2px; box-shadow: 0 0 0 5px rgba(21,128,61,0.22); transition: box-shadow 0.2s ease; }",
      "#researchMD .rmd-tut-hub { margin-bottom: 18px; padding: 14px 0 14px 14px; border: 1px solid var(--rmd-line); border-radius: 12px; background: var(--rmd-panel); overflow: hidden; }",
      "#researchMD .rmd-tut-hub-head { padding-right: 14px; margin-bottom: 4px; }",
      "#researchMD .rmd-tut-hub-title-row { display: flex; align-items: center; gap: 8px; }",
      "#researchMD .rmd-tut-hub-title { margin: 0; font: 700 17px/1.3 var(--rmd-f); color: var(--rmd-ink); letter-spacing: -0.01em; }",
      "#researchMD .rmd-tut-hub-sub { margin: 3px 0 0; font-size: 13.5px; line-height: 1.42; }",
      "#researchMD .rmd-tut-hub-meta { display: flex; align-items: center; justify-content: space-between; gap: 10px; }",
      "#researchMD .rmd-tut-hub-meta .rmd-tut-def { margin-left: 0; font-size: 12.5px; }",
      "#researchMD .rmd-tut-swipe { display: inline-flex; align-items: center; gap: 3px; flex: 0 0 auto; font: 600 12px var(--rmd-f); color: var(--rmd-acc); }",
      "#researchMD .rmd-tut-grid { display: flex; gap: 10px; overflow-x: auto; overflow-y: hidden; scroll-snap-type: x mandatory; scroll-padding-left: 0; padding: 2px 14px 6px 0; -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain; scrollbar-width: none; }",
      "#researchMD .rmd-tut-grid::-webkit-scrollbar { display: none; }",
      "#researchMD .rmd-tut-card { flex: 0 0 min(84%, 320px); scroll-snap-align: start; display: flex; flex-direction: column; justify-content: space-between; gap: 10px; padding: 14px; border: 1px solid var(--rmd-line); border-radius: 12px; background: var(--rmd-bg); box-sizing: border-box; }",
      "#researchMD .rmd-tut-card-badges { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 7px; }",
      "#researchMD .rmd-tut-card-title { margin: 0 0 4px; font: 700 15px/1.3 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-tut-card-eg { margin: 0; font: 400 13px var(--rmd-f); color: var(--rmd-mut); line-height: 1.45; }",
      "#researchMD .rmd-tut-launch { width: 100%; min-height: 44px; }",
      "#researchMD .rmd-start-tut-box { padding: 12px 14px; border: 1.5px solid var(--rmd-acc); border-radius: 10px; background: var(--rmd-fill); margin-bottom: 12px; display: flex; flex-direction: column; gap: 8px; }",
      "#researchMD .rmd-pub-card { margin-top: 14px; }",
      "#researchMD .rmd-cele-backdrop { overflow: hidden; }",
      "#researchMD .rmd-cele-confetti { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }",
      "#researchMD .rmd-confetti-bit { position: absolute; top: -12px; width: 9px; height: 14px; border-radius: 2px; opacity: 0.9; animation: rmdConfettiFall 2.8s linear infinite; }",
      "@keyframes rmdConfettiFall { 0% { transform: translateY(-10px) rotate(0deg); opacity: 1; } 100% { transform: translateY(105vh) rotate(540deg); opacity: 0.2; } }",
      "#researchMD .rmd-cele-card { position: relative; max-width: 480px; width: calc(100% - 24px); text-align: center; display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 22px 18px; z-index: 2; }",
      "#researchMD .rmd-cele-medal { width: 68px; height: 68px; border-radius: 999px; background: var(--rmd-acc-soft); color: var(--rmd-acc-dark); display: flex; align-items: center; justify-content: center; margin-bottom: 4px; }",
      "#researchMD .rmd-cele-heading { margin: 0; font: 700 21px var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-cele-sub { margin: 0; font: 400 13.5px var(--rmd-f); color: var(--rmd-mut); line-height: 1.45; }",
      "#researchMD .rmd-cele-cite { width: 100%; text-align: left; border: 1px solid var(--rmd-line); border-radius: 10px; padding: 10px 12px; background: var(--rmd-fill); box-sizing: border-box; }",
      "#researchMD .rmd-cele-meta { font: 600 12px var(--rmd-f); color: var(--rmd-acc-dark); margin-bottom: 4px; }",
      "#researchMD .rmd-cele-citestr { font: 400 12.5px var(--rmd-f); color: var(--rmd-ink); line-height: 1.4; overflow-wrap: anywhere; }",
      "#researchMD .rmd-cele-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 8px; }",
      "/* PHI override modal (/ai-draft only) */",
      "#researchMD .rmd-phi-ovr-card { max-width: 520px; width: calc(100% - 24px); }",
      "#researchMD .rmd-phi-ovr-body { display: flex; flex-direction: column; gap: 12px; }",
      "#researchMD .rmd-phi-ovr-lead { margin: 0; font: 400 13.5px/1.5 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-phi-ovr-cats-wrap { display: flex; flex-direction: column; gap: 6px; }",
      "#researchMD .rmd-phi-ovr-cats-lead { margin: 0; font: 600 11px/1.3 var(--rmd-f); letter-spacing: 0.04em; text-transform: uppercase; color: var(--rmd-mut); }",
      "#researchMD .rmd-phi-ovr-cats { margin: 0; padding: 10px 12px 10px 28px; background: var(--rmd-warn-soft); border: 1px solid var(--rmd-warn); border-radius: 10px; display: flex; flex-direction: column; gap: 4px; font: 500 13px/1.4 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-phi-ovr-confirm { margin: 0; font: 400 12.5px/1.5 var(--rmd-f); color: var(--rmd-ink); }",
      "#researchMD .rmd-phi-ovr-note { margin: 0; padding: 10px 12px; background: var(--rmd-fill); border: 1px solid var(--rmd-line); border-radius: 10px; font: 400 12.5px/1.5 var(--rmd-f); color: var(--rmd-mut); }",
      "#researchMD .rmd-phi-ovr-footer .rmd-btn:focus-visible { outline: 2px solid var(--rmd-acc); outline-offset: 2px; }",
      "#researchMD .rmd-phi-ovr-footer { flex-wrap: wrap; }",
      "/* Dark header: shell/tab/banner surfaces follow the dark vars (were hard-coded light) */",
      "body.dark #researchMD .rmd-shell-top, body.v3-dark #researchMD .rmd-shell-top { background: linear-gradient(180deg, #16235c 0%, #111c44 100%); }",
      "body.dark #researchMD .rmd-shell-tabs-wrap, body.v3-dark #researchMD .rmd-shell-tabs-wrap { background: linear-gradient(180deg, #111c44 0%, var(--rmd-bg) 100%); }",
      "body.dark #researchMD .rmd-tab, body.v3-dark #researchMD .rmd-tab { background: var(--rmd-panel); border-color: var(--rmd-line); color: var(--rmd-ink); }",
      "body.dark #researchMD .rmd-tab-active, body.v3-dark #researchMD .rmd-tab-active { background: var(--rmd-acc-grad); color: #ffffff; border-color: transparent; }",
      "body.dark #researchMD .rmd-shell-right .rmd-head-rstu-btn, body.dark #researchMD .rmd-shell-close, body.v3-dark #researchMD .rmd-shell-right .rmd-head-rstu-btn, body.v3-dark #researchMD .rmd-shell-close { background: var(--rmd-panel); border-color: var(--rmd-line); color: var(--rmd-ink); }",
      "body.dark #researchMD .rmd-step-banner, body.v3-dark #researchMD .rmd-step-banner { background: var(--rmd-acc-soft); border-color: var(--rmd-line); }",
      "body.dark #researchMD .rmd-step-next, body.v3-dark #researchMD .rmd-step-next { background: var(--rmd-panel); border-color: var(--rmd-line); }",
      "/* hdrfix2: one header family. Back, Read paper, Close and every tab are the same 44px tonal control; the tab row",
      "   sits on the same wash as the header (no second band); one gutter (16px phone, 24px tablet) for header, tabs,",
      "   step banner and screen so every left edge lines up. */",
      "#researchMD { --rmd-gutter: 16px; --rmd-tonal-bg: rgba(255, 253, 249, 0.92); --rmd-tonal-bd: rgba(27, 65, 191, 0.16); }",
      "@media (min-width: 768px) { #researchMD { --rmd-gutter: 24px; } }",
      "#researchMD .rmd-shell-top { padding-left: max(var(--rmd-gutter), env(safe-area-inset-left, 0px)); padding-right: max(var(--rmd-gutter), env(safe-area-inset-right, 0px)); }",
      "#researchMD .rmd-nav-back, #researchMD .rmd-shell-right .rmd-head-rstu-btn, #researchMD .rmd-shell-close, #researchMD .rmd-tab {",
      "  height: 44px; min-height: 44px; box-sizing: border-box; border-radius: 999px; border: 1px solid var(--rmd-tonal-bd);",
      "  background: var(--rmd-tonal-bg); color: var(--rmd-ink); box-shadow: none; font: 600 13px/1 var(--rmd-f); letter-spacing: 0;",
      "}",
      "#researchMD .rmd-nav-back { padding: 0 14px 0 10px; gap: 4px; color: var(--rmd-acc); }",
      "#researchMD .rmd-shell-right .rmd-head-rstu-btn { padding: 0 14px; gap: 6px; }",
      "#researchMD .rmd-shell-close { width: 44px; padding: 0; }",
      "#researchMD .rmd-shell-close svg, #researchMD .rmd-nav-back svg, #researchMD .rmd-head-rstu-btn svg, #researchMD .rmd-tab .rmd-tab-ico { width: 16px; height: 16px; flex: 0 0 16px; }",
      "#researchMD .rmd-shell-tabs-wrap { background: transparent; padding-left: max(var(--rmd-gutter), env(safe-area-inset-left, 0px)); padding-right: max(var(--rmd-gutter), env(safe-area-inset-right, 0px)); }",
      "#researchMD .rmd-shell-tabs-wrap:not(.rmd-shell-tabs-more-wrap) { padding-left: max(var(--rmd-gutter), env(safe-area-inset-left, 0px)); padding-right: max(var(--rmd-gutter), env(safe-area-inset-right, 0px)); }",
      "#researchMD .rmd-shell-tabs { padding-left: 0; padding-right: 0; gap: 8px; }",
      "#researchMD .rmd-tab { padding: 0 14px; gap: 6px; }",
      "#researchMD .rmd-tab-active, #researchMD .rmd-tab.rmd-tab-active:hover { background: var(--rmd-acc-grad); color: #ffffff; border-color: transparent; box-shadow: none; }",
      "#researchMD #rmdHelpWrap { padding-left: max(var(--rmd-gutter), env(safe-area-inset-left, 0px)); padding-right: max(var(--rmd-gutter), env(safe-area-inset-right, 0px)); }",
      "@media (max-width: 767px) {",
      "  #researchMD .rmd-shell-tabs:not(.rmd-shell-tabs-more) { gap: 8px; }",
      "  #researchMD .rmd-shell-tabs:not(.rmd-shell-tabs-more) .rmd-tab { font-size: 12.5px; padding: 0 8px; }",
      "}",
      "@media (max-width: 345px) {",
      "  #researchMD .rmd-shell-tabs:not(.rmd-shell-tabs-more) { gap: 6px; }",
      "  #researchMD .rmd-shell-tabs:not(.rmd-shell-tabs-more) .rmd-tab { font-size: 12px; padding: 0 3px; gap: 3px; }",
      "  #researchMD .rmd-shell-tabs:not(.rmd-shell-tabs-more) .rmd-tab .rmd-tab-ico { width: 14px; height: 14px; flex-basis: 14px; }",
      "}",
      "#researchMD a:not([class]) { color: var(--rmd-acc); }",
      "#researchMD .rmd-header-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }",
      "#researchMD #rmdTopicEntryErr:empty { display: none; }",
      "#researchMD .rmd-step-how { text-decoration: none; font-weight: 600; }",
      "body.dark #researchMD, body.v3-dark #researchMD { --rmd-tonal-bg: var(--rmd-panel); --rmd-tonal-bd: var(--rmd-line); }",
      "body.dark #researchMD .rmd-nav-back, body.v3-dark #researchMD .rmd-nav-back { color: #a9bcff; }",
      "#researchMD .rmd-phi-ovr-footer .rmd-btn { min-height: 44px; }"
    ].join("\n");
    D.head.appendChild(s);
  }

  var lastSendAttempt = null;
  var failedItemMap = {};
  var confirmingDiscard = false;
  var syncSheetKeyHandler = null;
  var lastFocusedSyncEl = null;
  var syncTimer = null;

  function scheduleSyncCheck(queue) {
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    var store = SMD.store;
    var q = queue || (store && store.getQueue ? store.getQueue() : []);
    if (!q || !q.length) return;
    var isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (isOffline) return;
    var now = Date.now();
    var minWait = Infinity;
    for (var i = 0; i < q.length; i++) {
      var ts = q[i] && q[i].timestamp;
      if (ts) {
        var age = now - ts;
        if (age < 30000) {
          var remain = 30000 - age;
          if (remain < minWait) minWait = remain;
        }
      }
    }
    if (minWait !== Infinity) {
      syncTimer = setTimeout(function () {
        updateSyncBadge();
      }, Math.max(100, minWait + 200));
    }
  }

  function formatLastSend(ts) {
    if (!ts) return "Not tried yet";
    var diff = Math.floor((Date.now() - ts) / 1000);
    if (diff < 5) return "Just now";
    if (diff < 60) return diff + " seconds ago";
    var mins = Math.floor(diff / 60);
    if (mins === 1) return "1 minute ago";
    if (mins < 60) return mins + " minutes ago";
    var hrs = Math.floor(mins / 60);
    if (hrs === 1) return "1 hour ago";
    return hrs + " hours ago";
  }

  function getItemName(it) {
    if (!it) return "Unknown change";
    if (it.name) return it.name;
    if (it.label) return it.label;
    if (it.payload) {
      if (it.payload.label) return it.payload.label;
      if (it.payload.title) return it.payload.title;
      if (it.payload.name) return it.payload.name;
    }
    if (it.type) {
      if (it.type === "project_create") return "Project";
      if (it.type === "study_create") return "Study";
      if (it.type === "study_update" || it.type === "study_update_forced") return "Study update";
      if (it.type === "run_create") return "Analysis run";
      return it.type.replace(/_/g, " ");
    }
    return "Change (" + it.id + ")";
  }

  function getFailedItems(queue) {
    var store = SMD.store;
    var q = queue || (store && store.getQueue ? store.getQueue() : []);
    var failed = [];
    for (var i = 0; i < q.length; i++) {
      var it = q[i];
      if (it && (it.error || it.lastError || failedItemMap[it.id])) {
        failed.push(it);
      }
    }
    return failed;
  }

  function getFailedNames(items) {
    var list = [];
    for (var i = 0; i < items.length; i++) {
      var n = getItemName(items[i]);
      if (list.indexOf(n) === -1) list.push(n);
    }
    return list.join(", ");
  }

  function getSyncBadgeHtml(syncState, queueCount, queue) {
    var store = SMD.store;
    var q = queue || (store && store.getQueue ? store.getQueue() : []);
    var count = typeof queueCount === "number" ? queueCount : (q ? q.length : 0);

    var isOffline = false;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      isOffline = true;
    }

    var now = Date.now();
    var hasOldItem = false;
    for (var i = 0; i < q.length; i++) {
      var ts = q[i] && q[i].timestamp;
      if (ts && (now - ts) > 30000) {
        hasOldItem = true;
        break;
      }
    }

    var show = count > 0 && (isOffline || hasOldItem);

    if (!show) {
      return '<button type="button" class="rmd-sync-pill rmd-sync-hidden" id="rmdSyncBadge" style="display:none;" aria-label="Sync status" data-rmd="sync-badge"></button>';
    }

    var label;
    var cls;
    if (isOffline) {
      label = "Offline: " + count + " " + (count === 1 ? "change" : "changes") + " waiting";
      cls = "rmd-sync-pill rmd-sync-queue rmd-sync-offline";
    } else {
      label = "Saving " + count + " " + (count === 1 ? "change" : "changes");
      cls = "rmd-sync-pill rmd-sync-queue rmd-sync-saving";
    }

    var dotSvg = '<svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true" focusable="false"><circle cx="5" cy="5" r="5" fill="currentColor"/></svg>';
    return '<button type="button" class="' + cls + '" id="rmdSyncBadge" data-rmd="sync-badge" aria-label="' + esc(label) + '. Tap to view details.">' + dotSvg + '<span>' + esc(label) + '</span></button>';
  }

  function syncSheetContentHtml() {
    var store = SMD.store;
    var q = store && store.getQueue ? store.getQueue() : [];
    var count = q.length;
    var failed = getFailedItems(q);
    var isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
    var lastStr = formatLastSend(lastSendAttempt);

    var h = [];
    h.push('<div class="rmd-sync-sheet-inner">');
    h.push('  <p class="rmd-sync-explain">These changes are saved on this phone and will be sent to your account automatically when you are back online. Nothing is lost if you close the app.</p>');
    h.push('  <div class="rmd-sync-meta-box">');
    h.push('    <div class="rmd-sync-meta-row">');
    h.push('      <span class="rmd-sync-meta-label">Waiting to send:</span>');
    h.push('      <span class="rmd-sync-meta-value" id="rmdSyncWaitingCount">' + count + ' ' + (count === 1 ? 'change' : 'changes') + '</span>');
    h.push('    </div>');
    h.push('    <div class="rmd-sync-meta-row">');
    h.push('      <span class="rmd-sync-meta-label">Connection:</span>');
    h.push('      <span class="rmd-sync-meta-value">' + (isOffline ? 'Offline' : 'Online') + '</span>');
    h.push('    </div>');
    h.push('    <div class="rmd-sync-meta-row">');
    h.push('      <span class="rmd-sync-meta-label">Last time a send was tried:</span>');
    h.push('      <span class="rmd-sync-meta-value" id="rmdSyncLastSendTime">' + esc(lastStr) + '</span>');
    h.push('    </div>');
    h.push('  </div>');

    if (failed.length > 0) {
      h.push('  <div class="rmd-sync-failed-box">');
      h.push('    <div class="rmd-sync-failed-line"><strong>Failed:</strong> ' + esc(getFailedNames(failed)) + '</div>');
      if (confirmingDiscard) {
        h.push('    <div class="rmd-sync-confirm-box" role="alert">');
        h.push('      <p class="rmd-sync-confirm-msg">Discard these ' + failed.length + ' failed ' + (failed.length === 1 ? 'change' : 'changes') + ' from this phone? They will not be sent to your account.</p>');
        h.push('      <div class="rmd-sync-confirm-actions">');
        h.push('        <button type="button" class="rmd-btn rmd-btn-bad rmd-btn-sm" data-rmd-sync-action="confirm-discard">Yes, discard</button>');
        h.push('        <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-sync-action="cancel-discard">Cancel</button>');
        h.push('      </div>');
        h.push('    </div>');
      } else {
        h.push('    <div class="rmd-sync-discard-wrap">');
        h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm rmd-sync-discard-btn" data-rmd-sync-action="discard" id="rmdSyncDiscardBtn">Discard these</button>');
        h.push('    </div>');
      }
      h.push('  </div>');
    }

    h.push('  <div class="rmd-sync-actions">');
    h.push('    <button type="button" class="rmd-btn rmd-btn-primary rmd-sync-btn-send" data-rmd-sync-action="drain" id="rmdSyncSendNow">Send now</button>');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-sync-action="close">Done</button>');
    h.push('  </div>');
    h.push('</div>');
    return h.join('\n');
  }

  function refreshSyncSheet() {
    if (!root) return;
    var body = root.querySelector("#rmdSyncSheetBody");
    if (body) {
      body.innerHTML = syncSheetContentHtml();
      var modal = root.querySelector("#rmdSyncSheetModal");
      if (modal) bindSyncSheetActions(modal);
    }
  }

  function executeDiscard() {
    var store = SMD.store;
    var q = store && store.getQueue ? store.getQueue() : [];
    var failed = getFailedItems(q);
    for (var f = 0; f < failed.length; f++) {
      var fid = failed[f].id;
      delete failedItemMap[fid];
      if (store && store.removeQueueItem) {
        store.removeQueueItem(fid);
      }
    }
    confirmingDiscard = false;
    refreshSyncSheet();
    updateSyncBadge();
  }

  function bindSyncSheetActions(container) {
    if (!container) return;
    var sendBtn = container.querySelector("#rmdSyncSendNow");
    if (sendBtn) {
      sendBtn.onclick = function () {
        if (sendBtn.disabled) return;
        sendBtn.disabled = true;
        sendBtn.textContent = "Sending...";
        lastSendAttempt = Date.now();
        drainQueue().then(function () {
          updateSyncBadge();
          refreshSyncSheet();
        }).catch(function () {
          updateSyncBadge();
          refreshSyncSheet();
        });
      };
    }

    var closeBtns = container.querySelectorAll("[data-rmd-sync-action='close']");
    for (var c = 0; c < closeBtns.length; c++) {
      closeBtns[c].onclick = closeSyncSheet;
    }

    var discardBtn = container.querySelector("#rmdSyncDiscardBtn");
    if (discardBtn) {
      discardBtn.onclick = function () {
        confirmingDiscard = true;
        refreshSyncSheet();
      };
    }

    var confirmDiscardBtn = container.querySelector("[data-rmd-sync-action='confirm-discard']");
    if (confirmDiscardBtn) {
      confirmDiscardBtn.onclick = executeDiscard;
    }

    var cancelDiscardBtn = container.querySelector("[data-rmd-sync-action='cancel-discard']");
    if (cancelDiscardBtn) {
      cancelDiscardBtn.onclick = function () {
        confirmingDiscard = false;
        refreshSyncSheet();
      };
    }
  }

  function closeSyncSheet() {
    var modal = root ? root.querySelector("#rmdSyncSheetModal") : null;
    if (modal && modal.parentNode) {
      modal.parentNode.removeChild(modal);
    }
    if (syncSheetKeyHandler) {
      document.removeEventListener("keydown", syncSheetKeyHandler);
      syncSheetKeyHandler = null;
    }
    confirmingDiscard = false;
    var chip = root ? root.querySelector("#rmdSyncBadge") : null;
    if (chip && chip.style.display !== "none" && chip.focus) {
      try { chip.focus(); } catch (e) {}
    } else if (lastFocusedSyncEl && lastFocusedSyncEl.focus) {
      try { lastFocusedSyncEl.focus(); } catch (e) {}
    }
  }

  function openSyncSheet() {
    if (!root) return;
    closeSyncSheet();
    lastFocusedSyncEl = document.activeElement;

    var back = document.createElement("div");
    back.className = "rmd-modal-backdrop";
    back.id = "rmdSyncSheetModal";

    back.innerHTML = '<div class="rmd-modal-card rmd-sync-sheet-card" role="dialog" aria-modal="true" aria-labelledby="rmdSyncSheetTitle">' +
      '<div class="rmd-modal-header">' +
        '<h3 id="rmdSyncSheetTitle">Changes waiting to save</h3>' +
        '<button type="button" class="rmd-btn-close" data-rmd-sync-close="1" aria-label="Close">&times;</button>' +
      '</div>' +
      '<div class="rmd-sync-sheet-body" id="rmdSyncSheetBody">' +
        syncSheetContentHtml() +
      '</div>' +
    '</div>';

    root.appendChild(back);
    back.addEventListener("click", function (e) {
      if (e.target === back) closeSyncSheet();
    });
    var closeBtn = back.querySelector("[data-rmd-sync-close]");
    if (closeBtn) closeBtn.onclick = closeSyncSheet;

    bindSyncSheetActions(back);

    syncSheetKeyHandler = function (e) {
      if (e.key === "Escape") closeSyncSheet();
    };
    document.addEventListener("keydown", syncSheetKeyHandler);
  }

  function bindSyncBadgeEvent() {
    if (!root) return;
    var b = root.querySelector("#rmdSyncBadge");
    if (b) {
      b.onclick = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        openSyncSheet();
      };
    }
  }

  function updateSyncBadge() {
    if (!root) return;
    var store = SMD.store;
    var state = store && store.getState ? store.getState() : { syncState: "synced", offlineQueue: [] };
    var q = (state && state.offlineQueue) || (store && store.getQueue ? store.getQueue() : []);
    var badge = root.querySelector("#rmdSyncBadge");
    if (badge && badge.parentNode) {
      badge.outerHTML = getSyncBadgeHtml(state.syncState, q.length, q);
      bindSyncBadgeEvent();
    }
    scheduleSyncCheck(q);
  }

  function renderProjProgressHtml(proj, curScreen) {
    var journey = journeyFor(proj);
    if (curScreen === "topic" && journey.length === 1) return "";
    var curIdx = -1;
    for (var ji = 0; ji < journey.length; ji++) {
      if (journey[ji] === curScreen) curIdx = ji;
    }
    var pct = journey.length ? Math.round(((curIdx >= 0 ? curIdx + 1 : 0) / journey.length) * 100) : 0;
    var curLabel = TAB_LABELS[curScreen] || curScreen;
    var nextScreen = (curIdx >= 0 && curIdx + 1 < journey.length) ? journey[curIdx + 1] : "";
    var nextLabel = nextScreen ? (TAB_LABELS[nextScreen] || nextScreen) : "";
    var hasStepBanner = !!(HELP[curScreen] && curIdx >= 0 && !(proj && proj.tutorial) && helpPrefs()[curScreen] !== "closed");
    var p = [];
    if (hasStepBanner) {
      p.push('<div class="rmd-proj-progress rmd-proj-progress-slim" data-rmd="proj-progress-track">');
      p.push('  <div class="rmd-proj-bar" aria-hidden="true"><span style="width:' + pct + '%"></span></div>');
      p.push('</div>');
      return p.join("\n");
    }
    p.push('<div class="rmd-proj-progress" data-rmd="proj-progress">');
    p.push('  <div class="rmd-proj-progress-row">');
    if (curIdx >= 0) {
      p.push('    <span class="rmd-proj-progress-txt">Step <strong>' + (curIdx + 1) + '</strong> of <strong>' + journey.length + '</strong> &middot; ' + esc(curLabel) + '</span>');
    } else {
      p.push('    <span class="rmd-proj-progress-txt">Tool &middot; <strong>' + esc(curLabel) + '</strong></span>');
    }
    p.push('  </div>');
    p.push('  <div class="rmd-proj-bar" aria-hidden="true"><span style="width:' + pct + '%"></span></div>');
    p.push('</div>');
    return p.join("\n");
  }

  function renderShell() {
    if (!root) {
      root = D.createElement("div");
      root.id = "researchMD";
      root.setAttribute("hidden", "true");
      root.setAttribute("role", "dialog");
      root.setAttribute("aria-label", "ResearchMD");
      D.body.appendChild(root);
      root.addEventListener("click", onShellAction);
    }

    var store = SMD.store;
    var syncState = store ? store.getState().syncState : "synced";
    var queue = store ? store.getQueue() : [];
    var queueCount = queue.length;
    var showBack = currentScreen !== "projects";

    var h = [];
    h.push('<div class="rmd-shell-top">');
    h.push('  <div class="rmd-shell-nav">');
    if (showBack) {
      h.push('    <button type="button" class="rmd-nav-back" data-rmd="back" aria-label="Back to projects">');
      h.push('      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>');
      h.push('      <span>Projects</span>');
      h.push('    </button>');
    } else {
      var brandProj = store ? store.getActiveProject() : null;
      var brandTag = (currentScreen !== "projects" && currentScreen !== "start" && brandProj && brandProj.studyType)
        ? brandProj.studyType
        : "Research Workspace";
      h.push('    <div class="rmd-shell-brand">');
      h.push('      <svg class="rmd-logo" viewBox="0 0 470 589" aria-hidden="true" focusable="false"><path class="rmd-logo-a" d="M0 0h110v589H0z"/><path class="rmd-logo-b" d="M135 0h122a175 175 0 0 1 0 350H135v-85h122a90 90 0 0 0 0-180H135z"/><path class="rmd-logo-a" d="M135 372h60l140 217h-60z"/><path class="rmd-logo-b" d="M250 372h80l140 217h-80z"/></svg>');
      h.push('      <strong>Research<b>MD</b></strong>');
      h.push('      <span>' + esc(brandTag) + '</span>');
      h.push('    </div>');
    }
    h.push('  </div>');

    h.push('  <div class="rmd-shell-center">');
    h.push('    <form class="rmd-head-read-bar" data-rmd="header-read-form" novalidate>');
    h.push('      <input type="text" class="rmd-head-read-input" data-rmd="header-paste-link" placeholder="Paste study link or DOI (10.xxxx)" aria-label="Paste study link or DOI" autocomplete="off" />');
    h.push('      <button type="submit" class="rmd-btn rmd-btn-primary rmd-btn-sm rmd-head-read-btn" data-rmd="header-read-study">Read study</button>');
    h.push('    </form>');
    h.push('  </div>');

    h.push('  <div class="rmd-shell-right">');
    h.push('    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm rmd-head-rstu-btn" data-rmd="open-read-study" title="Read paper: open and highlight a published paper" aria-label="Open Read paper to inspect a published paper"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg><span>Read paper</span></button>');
    h.push(getSyncBadgeHtml(syncState, queueCount, queue));
    h.push('    <button type="button" class="rmd-shell-close" data-rmd="close" title="Close ResearchMD" aria-label="Close ResearchMD"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>');
    h.push('  </div>');
    h.push('</div>');

    if (currentScreen !== "projects" && currentScreen !== "start" && currentScreen !== "read-study" && currentScreen !== "gap") {
      var proj = store ? store.getActiveProject() : null;
      var journey = journeyFor(proj);
      var curIdx = -1;
      for (var ji = 0; ji < journey.length; ji++) {
        if (journey[ji] === currentScreen) curIdx = ji;
      }
      h.push('<div class="rmd-shell-tabs-wrap" data-rmd-tabs-wrap="1">');
      h.push('<button type="button" class="rmd-tabs-cue rmd-tabs-cue-l" data-rmd-tabs-scroll="-1" aria-label="Scroll research steps left">&#8249;</button>');
      h.push('<nav class="rmd-shell-tabs" aria-label="Research screens">');
      for (var t = 0; t < journey.length; t++) {
        var name = journey[t];
        var active = currentScreen === name;
        var stateCls = active ? " rmd-tab-active" : (curIdx >= 0 && t < curIdx ? " rmd-tab-done" : " rmd-tab-later");
        var pillLabel = PILL_LABELS[name] || TAB_LABELS[name] || name;
        var fullLabel = TAB_LABELS[name] || name;
        var shownLabel = pillLabel;
        var a11yLabel = name === "search" ? "Search databases (PubMed, OpenAlex)" : fullLabel;
        var labelAttr = ' aria-label="' + esc(a11yLabel) + '" title="' + esc(fullLabel) + '"';
        h.push('<button type="button" class="rmd-tab' + stateCls + (shownLabel.length > 9 ? ' rmd-tab-wide' : '') + '" data-rmd-tab="' + name + '"' + (active ? ' aria-current="page"' : '') + labelAttr + '>' + tabIconSvg(name) + '<span class="rmd-tab-lbl">' + esc(shownLabel) + '</span></button>');
      }
      h.push('<button type="button" class="rmd-tab rmd-tab-more" data-rmd-action="toggle-more" aria-label="More screens and tools" title="More screens and tools" aria-expanded="' + (moreOpen ? "true" : "false") + '">' + tabIconSvg("more") + '<span class="rmd-tab-lbl">More</span></button>');
      h.push('</nav>');
      h.push('<button type="button" class="rmd-tabs-cue rmd-tabs-cue-r" data-rmd-tabs-scroll="1" aria-label="Scroll research steps right">&#8250;</button>');
      h.push('</div>');
      if (moreOpen) {
        h.push('<div class="rmd-more-search"><input type="search" class="rmd-more-search-input" data-rmd="feature-search" value="' + esc(featureQuery || "") + '" placeholder="Find any screen or tool (e.g. bias, journal, consort)" aria-label="Search ResearchMD screens and tools" autocomplete="off" /></div>');
        h.push('<div class="rmd-shell-tabs-wrap rmd-shell-tabs-more-wrap" data-rmd-tabs-wrap="more">');
        h.push('<button type="button" class="rmd-tabs-cue rmd-tabs-cue-l" data-rmd-tabs-scroll="-1" aria-label="Scroll more tools left">&#8249;</button>');
        h.push('<nav class="rmd-shell-tabs rmd-shell-tabs-more" data-rmd="more-results" aria-label="More tools">');
        h.push(renderMoreTabButtons(proj, journey, featureQuery));
        h.push('</nav>');
        h.push('<button type="button" class="rmd-tabs-cue rmd-tabs-cue-r" data-rmd-tabs-scroll="1" aria-label="Scroll more tools right">&#8250;</button>');
        h.push('</div>');
      }
      h.push(renderProjProgressHtml(proj, currentScreen));
    }

    h.push('<div class="rmd-shell-body">');
    h.push('  <div id="rmdHelpWrap"></div>');
    h.push('  <div id="rmdTutWrap"></div>');
    h.push('  <div id="rmdScreenBody"></div>');
    h.push('  <div class="rmd-shell-footer"><button type="button" class="rmd-footer-feedback" data-rmd-action="feedback">Feedback</button><button type="button" class="rmd-footer-conditions" data-rmd-action="conditions">*Conditions apply</button></div>');
    h.push('</div>');

    var oldTabs = root.querySelector(".rmd-shell-tabs");
    var savedTabScroll = oldTabs ? oldTabs.scrollLeft : 0;
    root.innerHTML = h.join("\n");
    var newTabs = root.querySelector(".rmd-shell-tabs");
    if (newTabs && savedTabScroll > 0) newTabs.scrollLeft = savedTabScroll;
    bindShellEvents();
    scrollActiveTabsIntoView();
    if (G.requestAnimationFrame) G.requestAnimationFrame(scrollActiveTabsIntoView);
  }

  function updateTabScrollCues() {
    if (!root) return;
    var wraps = root.querySelectorAll("[data-rmd-tabs-wrap]");
    for (var wi = 0; wi < wraps.length; wi++) {
      var wrap = wraps[wi];
      var nav = wrap.querySelector(".rmd-shell-tabs");
      if (!nav || !nav.clientWidth) continue;
      var maxScroll = Math.max(0, nav.scrollWidth - nav.clientWidth);
      var hasLeft = maxScroll > 4 && nav.scrollLeft > 4;
      var hasRight = maxScroll > 4 && nav.scrollLeft < (maxScroll - 4);
      wrap.classList.toggle("has-left", hasLeft);
      wrap.classList.toggle("has-right", hasRight);
    }
  }

  function scrollActiveTabsIntoView() {
    if (!root) return;
    function centerNavs() {
      var navs = root.querySelectorAll(".rmd-shell-tabs");
      for (var i = 0; i < navs.length; i++) {
        var nav = navs[i];
        var active = nav.querySelector(".rmd-tab-active");
        if (!active || !nav.clientWidth) continue;
        var prevBehavior = nav.style.scrollBehavior;
        nav.style.scrollBehavior = "auto";
        var target = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
        var max = Math.max(0, nav.scrollWidth - nav.clientWidth);
        nav.scrollLeft = Math.max(0, Math.min(max, target));
        nav.style.scrollBehavior = prevBehavior;
      }
    }
    centerNavs();
    updateTabScrollCues();
    // Re-center once after chevrons toggle (.has-left/.has-right) so active tab never clips behind a chevron
    centerNavs();
    updateTabScrollCues();
    if (G.setTimeout) G.setTimeout(function () { centerNavs(); updateTabScrollCues(); }, 120);
  }

  function bindShellEvents() {
    if (!root) return;
    bindSyncBadgeEvent();
    var tabWraps = root.querySelectorAll("[data-rmd-tabs-wrap]");
    for (var wi = 0; wi < tabWraps.length; wi++) {
      (function (tabWrap) {
        var navEl = tabWrap.querySelector(".rmd-shell-tabs");
        if (navEl) {
          navEl.addEventListener("scroll", updateTabScrollCues, { passive: true });
        }
        var cueBtns = tabWrap.querySelectorAll("[data-rmd-tabs-scroll]");
        for (var ci = 0; ci < cueBtns.length; ci++) {
          cueBtns[ci].onclick = function () {
            if (!navEl) return;
            var dir = parseInt(this.getAttribute("data-rmd-tabs-scroll") || "1", 10) || 1;
            var step = Math.max(120, Math.round((navEl.clientWidth || 240) * 0.65));
            if (typeof navEl.scrollBy === "function") {
              navEl.scrollBy({ left: dir * step, behavior: "smooth" });
            } else {
              navEl.scrollLeft += dir * step;
            }
            if (G.setTimeout) G.setTimeout(updateTabScrollCues, 220);
          };
        }
      })(tabWraps[wi]);
    }
    if (tabWraps.length) updateTabScrollCues();

    var closeBtn = root.querySelector('[data-rmd="close"]');
    if (closeBtn) {
      closeBtn.onclick = function () {
        close();
      };
    }

    var backBtn = root.querySelector('[data-rmd="back"]');
    if (backBtn) {
      backBtn.onclick = function () {
        navStack = [];
        moreOpen = false;
        navigate("projects", {}, true);
      };
    }

    function bindTabButtons(scopeEl) {
      var btns = (scopeEl || root).querySelectorAll("[data-rmd-tab]");
      for (var i = 0; i < btns.length; i++) {
        btns[i].onclick = function () {
          var name = this.getAttribute("data-rmd-tab");
          if (name && name !== currentScreen) {
            moreOpen = false;
            featureQuery = "";
            navigate(name, {});
          }
        };
      }
    }
    bindTabButtons(root);

    function bindMoreSearchInput() {
      var sInp = root.querySelector('[data-rmd="feature-search"]');
      if (!sInp) return;
      sInp.oninput = function () {
        featureQuery = String(this.value || "");
        var resultsNav = root.querySelector('[data-rmd="more-results"]');
        if (resultsNav) {
          var pNow = (SMD.store && SMD.store.getActiveProject) ? SMD.store.getActiveProject() : null;
          resultsNav.innerHTML = renderMoreTabButtons(pNow, journeyFor(pNow), featureQuery);
          bindTabButtons(resultsNav);
          updateTabScrollCues();
        }
      };
    }
    bindMoreSearchInput();

    function bindTabWrapCues(tabWrap) {
      if (!tabWrap) return;
      var navEl = tabWrap.querySelector(".rmd-shell-tabs");
      if (navEl) navEl.addEventListener("scroll", updateTabScrollCues, { passive: true });
      var cueBtns = tabWrap.querySelectorAll("[data-rmd-tabs-scroll]");
      for (var ci = 0; ci < cueBtns.length; ci++) {
        cueBtns[ci].onclick = function () {
          if (!navEl) return;
          var dir = parseInt(this.getAttribute("data-rmd-tabs-scroll") || "1", 10) || 1;
          var step = Math.max(120, Math.round((navEl.clientWidth || 240) * 0.65));
          if (typeof navEl.scrollBy === "function") navEl.scrollBy({ left: dir * step, behavior: "smooth" });
          else navEl.scrollLeft += dir * step;
          if (G.setTimeout) G.setTimeout(updateTabScrollCues, 220);
        };
      }
    }

    SMD._toggleMoreInPlace = function () {
      if (!root) return false;
      var mainWrap = root.querySelector('[data-rmd-tabs-wrap="1"]');
      if (!mainWrap || !mainWrap.parentNode) return false;
      var btn = root.querySelector('[data-rmd-action="toggle-more"]');
      if (btn && btn.setAttribute) btn.setAttribute("aria-expanded", moreOpen ? "true" : "false");
      var oldSearch = root.querySelector(".rmd-more-search");
      var oldMoreWrap = root.querySelector('[data-rmd-tabs-wrap="more"]');
      if (oldSearch && oldSearch.parentNode) oldSearch.parentNode.removeChild(oldSearch);
      if (oldMoreWrap && oldMoreWrap.parentNode) oldMoreWrap.parentNode.removeChild(oldMoreWrap);
      if (moreOpen && G.document && typeof G.document.createElement === "function") {
        var pCur = (SMD.store && SMD.store.getActiveProject) ? SMD.store.getActiveProject() : null;
        var sDiv = G.document.createElement("div");
        sDiv.className = "rmd-more-search";
        sDiv.innerHTML = '<input type="search" class="rmd-more-search-input" data-rmd="feature-search" value="' + esc(featureQuery || "") + '" placeholder="Find any screen or tool (e.g. bias, journal, consort)" aria-label="Search ResearchMD screens and tools" autocomplete="off" />';
        var mDiv = G.document.createElement("div");
        mDiv.className = "rmd-shell-tabs-wrap rmd-shell-tabs-more-wrap";
        mDiv.setAttribute("data-rmd-tabs-wrap", "more");
        mDiv.innerHTML = '<button type="button" class="rmd-tabs-cue rmd-tabs-cue-l" data-rmd-tabs-scroll="-1" aria-label="Scroll more tools left">&#8249;</button>' +
          '<nav class="rmd-shell-tabs rmd-shell-tabs-more" data-rmd="more-results" aria-label="More tools">' +
          renderMoreTabButtons(pCur, journeyFor(pCur), featureQuery) +
          '</nav>' +
          '<button type="button" class="rmd-tabs-cue rmd-tabs-cue-r" data-rmd-tabs-scroll="1" aria-label="Scroll more tools right">&#8250;</button>';
        var afterEl = mainWrap.nextSibling;
        mainWrap.parentNode.insertBefore(sDiv, afterEl);
        mainWrap.parentNode.insertBefore(mDiv, afterEl);
        bindTabWrapCues(mDiv);
        bindTabButtons(mDiv);
        bindMoreSearchInput();
        updateTabScrollCues();
      }
      return true;
    };



    var rstuBtn = root.querySelector('[data-rmd="open-read-study"]');
    if (rstuBtn) {
      rstuBtn.onclick = function () {
        if (currentScreen === "read-study") {
          var pageInp = root.querySelector('#rmdReadStudyWrap [data-rmd="paste-link-input"]');
          if (pageInp && pageInp.focus) pageInp.focus();
          return;
        }
        navigate("read-study", {});
      };
    }

    var headForm = root.querySelector('[data-rmd="header-read-form"]');
    var headInput = root.querySelector('[data-rmd="header-paste-link"]');
    function cleanHeadVal(v) {
      if (SMD.paperCard && SMD.paperCard.normalizeLink) return SMD.paperCard.normalizeLink(v);
      return String(v || "").trim();
    }
    if (headForm) {
      headForm.onsubmit = function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        var val = cleanHeadVal(headInput ? headInput.value : "");
        if (headInput && val) headInput.value = val;
        navigate("read-study", val ? { link: val } : {});
      };
    }
    if (headInput) {
      headInput.addEventListener("paste", function (ev) {
        var pastedText = "";
        if (ev && ev.clipboardData && ev.clipboardData.getData) {
          try { pastedText = ev.clipboardData.getData("text"); } catch (e) {}
        }
        if (pastedText) {
          if (ev.preventDefault) ev.preventDefault();
          var cleaned = cleanHeadVal(pastedText);
          headInput.value = cleaned;
          if (cleaned) navigate("read-study", { link: cleaned });
          return;
        }
        setTimeout(function () {
          var val = cleanHeadVal(headInput.value || "");
          if (val) {
            headInput.value = val;
            navigate("read-study", { link: val });
          }
        }, 0);
      });
    }
    var shellBody = root.querySelector(".rmd-shell-body");
    if (shellBody && shellBody.addEventListener) {
      var ensureFocusedFieldClear = function (target) {
        if (!target || !target.tagName) return;
        var tag = String(target.tagName).toUpperCase();
        if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") return;
        if (!shellBody.contains || !shellBody.contains(target)) return;
        var field = (target.closest && target.closest(".rmd-field")) || target;
        if (!field || !field.getBoundingClientRect || !shellBody.getBoundingClientRect) return;
        var bodyRect = shellBody.getBoundingClientRect();
        var progEl = root.querySelector(".rmd-proj-progress");
        var headerBottom = bodyRect.top;
        if (progEl && progEl.getBoundingClientRect) {
          var progRect = progEl.getBoundingClientRect();
          if (progRect.bottom > headerBottom) headerBottom = progRect.bottom;
        }
        var safeTop = headerBottom + 16;
        var footerEl = shellBody.querySelector(".rmd-modal-footer");
        var safeBottom = bodyRect.bottom - 12;
        if (footerEl && footerEl.getBoundingClientRect) {
          var fRect = footerEl.getBoundingClientRect();
          if (fRect.height > 0 && fRect.top > safeTop && fRect.top < safeBottom) {
            safeBottom = fRect.top - 12;
          }
        }
        var fieldRect = field.getBoundingClientRect();
        if (fieldRect.top < safeTop) {
          var deltaUp = safeTop - fieldRect.top;
          shellBody.scrollTop = Math.max(0, shellBody.scrollTop - deltaUp);
        } else if (fieldRect.bottom > safeBottom && fieldRect.height < (safeBottom - safeTop)) {
          var deltaDown = fieldRect.bottom - safeBottom;
          shellBody.scrollTop = shellBody.scrollTop + deltaDown;
        }
      };
      shellBody.addEventListener("focusin", function (ev) {
        var t = ev && ev.target ? ev.target : null;
        if (!t) return;
        if (G.requestAnimationFrame) {
          G.requestAnimationFrame(function () { ensureFocusedFieldClear(t); });
        } else {
          ensureFocusedFieldClear(t);
        }
        if (G.setTimeout) {
          G.setTimeout(function () { ensureFocusedFieldClear(t); }, 220);
        }
      });
    }
  }

  var ADVANCED_SCREENS = { ipd: 1, institution: 1, credits: 1, templates: 1, journals: 1, sources: 1 };
  var ADVANCED_TABS = ["ipd", "credits", "institution", "templates", "journals", "sources"];
  var SERVER_SCREENS = {
    protocol: 1, search: 1, screening: 1, conflicts: 1, prisma: 1, pdf: 1,
    extract: 1, rob: 1, data: 1, grade: 1, manuscript: 1, checklist: 1, ipd: 1, ready: 1,
    thesis: 1, "thesis-auto": 1, "thesis-type": 1, "thesis-journal": 1, "thesis-draft": 1, "thesis-tables": 1, "thesis-refs": 1
  };
  var moreOpen = false;
  var featureQuery = "";
  var RESUME_KEY = "smd_rmd_last_screen_v1";
  var FEATURE_KEYWORDS = {
    topic: "topic finder idea thesis title picos pubmed",
    timeline: "timeline schedule months synopsis ethics",
    plan: "plan sample size power ctri consent ethics",
    studies: "studies included papers add import",
    protocol: "protocol prospero lock version pico",
    search: "search pubmed europe pmc trials literature",
    screening: "screen title abstract vote",
    conflicts: "conflicts resolve disagreement",
    prisma: "prisma flow diagram excluded",
    pdf: "pdf full text upload extract",
    extract: "extract table numbers quotes",
    rob: "risk of bias rob2 robins quality",
    data: "data table dictionary variables",
    run: "run meta analysis forest baujat funnel heterogeneity",
    grade: "grade certainty evidence summary of findings",
    manuscript: "draft manuscript paper write humanize short balanced detailed journal",
    checklist: "checklist reporting consort strobe stard prisma care srqr",
    ready: "submit package export docx word cover letter",
    masterchart: "master chart csv excel table 1 roc survival chi square",
    casefile: "case file patient timeline history lab",
    novelty: "novelty prior reports literature check",
    iec: "ethics committee iec consent pis icf",
    images: "images figures anonymize consent",
    consort: "consort 2025 participant flow trial",
    strobe: "strobe stard participant flow diagram",
    journals: "journals match predictor impact factor",
    templates: "templates study design guide",
    credits: "credits wallet balance top up",
    institution: "institution seat invoice",
    sources: "data sources databases",
    ipd: "ipd individual patient data",
    thesis: "thesis to journal paper",
    "read-study": "read study doi pmid paper card"
  };

  function isScreenAllowedForSearch(name, proj) {
    if (!name || name === "projects" || name === "start" || name === "pubconsent" || name === "gap") return false;
    if (name === "strobe" && studyKey(proj) === "rct") return false;
    return true;
  }

  function defaultMoreTabsFor(proj, journey) {
    var moreTabs = [];
    if (journey.indexOf("search") < 0) moreTabs.push("search");
    if (studyKey(proj) === "rct") moreTabs.push("consort");
    if (isObservationalDesign(proj)) moreTabs.push("strobe");
    if (journey.indexOf("iec") < 0 && (isObservationalDesign(proj) || String((proj && proj.studyType) || "").toLowerCase().indexOf("master chart") >= 0)) {
      moreTabs.push("iec");
    }
    for (var a = 0; a < ADVANCED_TABS.length; a++) moreTabs.push(ADVANCED_TABS[a]);
    return moreTabs;
  }

  function renderMoreTabButtons(proj, journey, query) {
    var q = String(query || "").trim().toLowerCase();
    var list = [];
    var seen = {};
    if (!q) {
      list = defaultMoreTabsFor(proj, journey);
    } else {
      var pool = [].concat(journey || [], defaultMoreTabsFor(proj, journey), Object.keys(TAB_LABELS));
      for (var p = 0; p < pool.length; p++) {
        var nm = pool[p];
        if (seen[nm] || !isScreenAllowedForSearch(nm, proj)) continue;
        seen[nm] = 1;
        var hay = (nm + " " + (TAB_LABELS[nm] || "") + " " + (PILL_LABELS[nm] || "") + " " + (FEATURE_KEYWORDS[nm] || "")).toLowerCase();
        if (hay.indexOf(q) >= 0) list.push(nm);
      }
    }
    if (!list.length) {
      return '<span class="rmd-muted" style="padding:10px 6px;font-size:13px">No matching screen found</span>';
    }
    var out = [];
    for (var mt = 0; mt < list.length; mt++) {
      var aName = list[mt];
      var aActive = currentScreen === aName;
      var isDiagStrobe = aName === "strobe" && proj && String(proj.studyType || proj.study_type || "").toLowerCase().indexOf("diagnostic") >= 0;
      var aPill = isDiagStrobe ? "STARD flow" : (PILL_LABELS[aName] || TAB_LABELS[aName] || aName);
      var aFull = isDiagStrobe ? "STARD flow" : (TAB_LABELS[aName] || aName);
      var aAttr = aPill !== aFull ? ' aria-label="' + esc(aFull) + '" title="' + esc(aFull) + '"' : ' title="' + esc(aFull) + '"';
      out.push('<button type="button" class="rmd-tab' + (aActive ? ' rmd-tab-active' : '') + '" data-rmd-tab="' + aName + '"' + (aActive ? ' aria-current="page"' : '') + aAttr + '>' + tabIconSvg(aName) + '<span class="rmd-tab-lbl">' + esc(aPill) + '</span></button>');
    }
    return out.join("\n");
  }

  function readResumeMap() {
    try {
      if (!G.localStorage) return {};
      var raw = G.localStorage.getItem(RESUME_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function saveResumeScreen(projectId, screenName) {
    if (!projectId || !screenName) return;
    if (screenName === "projects" || screenName === "start" || screenName === "read-study" || screenName === "pubconsent" || screenName === "gap") return;
    try {
      if (!G.localStorage) return;
      var map = readResumeMap();
      map[String(projectId)] = String(screenName);
      G.localStorage.setItem(RESUME_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function getResumeScreen(proj) {
    if (!proj) return "";
    var pid = proj.id || proj.serverId;
    if (!pid) return "";
    var map = readResumeMap();
    var saved = map[String(pid)] || (proj.serverId ? map[String(proj.serverId)] : "");
    if (!saved || saved === "projects" || saved === "start" || saved === "read-study" || saved === "pubconsent" || saved === "gap") return "";
    if (saved === "strobe" && studyKey(proj) === "rct") return "";
    if (SMD.screens && !SMD.screens[saved]) return "";
    return saved;
  }

  var accountSaveNotice = "";
  function tabIconSvg(name) {
    var d = "M6 2h9l5 5v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z";
    if (name === "plan" || name === "thesis-type") d = "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2";
    else if (name === "search") d = "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm10 2-4.35-4.35";
    else if (name === "screening" || name === "checklist" || name === "ready") d = "M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11";
    else if (name === "conflicts" || name === "iec") d = "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z";
    else if (name === "prisma" || name === "consort" || name === "strobe") d = "M12 3v6m-6 6h12M6 15v4m12-4v4M8 3h8v4H8z";
    else if (name === "pdf" || name === "thesis" || name === "casefile") d = "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6";
    else if (name === "extract" || name === "thesis-tables" || name === "masterchart" || name === "data") d = "M3 3h18v18H3zM3 9h18M9 3v18";
    else if (name === "rob" || name === "grade") d = "M12 20V10M18 20V4M6 20v-4";
    else if (name === "run") d = "M5 3l14 9-14 9V3z";
    else if (name === "manuscript" || name === "thesis-draft" || name === "protocol" || name === "novelty") d = "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z";
    else if (name === "studies" || name === "thesis-refs" || name === "journals") d = "M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z";
    else if (name === "ipd") d = "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87";
    else if (name === "credits") d = "M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6";
    else if (name === "institution") d = "M3 21h18M4 18h16M6 18V9m4 9V9m4 9V9m4 9V9M2 9l10-6 10 6z";
    else if (name === "templates") d = "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z";
    else if (name === "sources") d = "M12 2C7 2 3 3.8 3 6v12c0 2.2 4 4 9 4s9-1.8 9-4V6c0-2.2-4-4-9-4zm0 4c4 0 7-1 7-2M3 12c0 1.7 4 3 9 3s9-1.3 9-3";
    else if (name === "timeline") d = "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 5v5l3.5 2";
    else if (name === "topic") d = "M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.7.5 1 1.2 1 2v.3h6v-.3c0-.8.3-1.5 1-2A7 7 0 0 0 12 2z";
    else if (name === "pubconsent") d = "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zm-3-9 2 2 4-4";
    else if (name === "images") d = "M3 5h18v14H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm12.5 5-5-5-4 4-3-3-6 6";
    else if (name === "ctri") d = "M9 3h6v4H9zM5 5h4m6 0h4v16H5V5zm4 7h6m-6 4h4";
    else if (name === "more") d = "M4 6h16M4 12h16M4 18h16";
    return '<span class="rmd-tab-ico" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg></span>';
  }

  var PILL_LABELS = {
    screening: "Screen",
    conflicts: "Conflicts",
    "thesis-auto": "One-tap",
    "thesis-type": "Type",
    "thesis-journal": "Journal",
    "thesis-draft": "Draft",
    "thesis-tables": "Tables",
    "thesis-refs": "Refs",
    masterchart: "Chart",
    manuscript: "Paper",
    checklist: "Check",
    rob: "Bias",
    iec: "Ethics",
    pubconsent: "Consent",
    consort: "CONSORT",
    strobe: "STROBE"
  };

  var TAB_LABELS = {
    plan: "Plan",
    studies: "Studies", "read-study": "Read study", protocol: "Protocol", search: "Search", screening: "Screening",
    conflicts: "Conflicts", prisma: "PRISMA", pdf: "PDF", extract: "Extract",
    rob: "Risk of Bias", data: "Data", run: "Run", grade: "GRADE",
    manuscript: "Manuscript", checklist: "Checklist", ready: "Submit",
    ipd: "IPD", credits: "Credits", institution: "Institution",
    templates: "Templates", journals: "Journals", sources: "Data sources",
    topic: "Find a thesis topic",
    timeline: "Thesis timeline",
    thesis: "Thesis", "thesis-auto": "Make paper", "thesis-type": "Paper type", "thesis-journal": "Journal",
    "thesis-draft": "Draft", "thesis-tables": "Tables", "thesis-refs": "References",
    masterchart: "Master chart",
    casefile: "Case file", novelty: "Novelty", iec: "Ethics committee",
    pubconsent: "Consent for publication", images: "Images", ctri: "CTRI",
    randomise: "Randomise", consort: "CONSORT flow", strobe: "STROBE flow", backup: "Backup"
  };

  var HELP = {
    topic: {
      name: "Find a thesis topic",
      do: "Answer a few short questions. We propose 3 to 5 feasible topics and check real published papers before showing them.",
      eg: "A paediatric resident with 24 months and about 60 eligible patients a month.",
      gloss: "",
      action: { label: "Back to projects", fallback: "projects" }
    },
    timeline: {
      name: "Thesis timeline",
      do: "Follow the month-by-month plan, open the screen for each checkpoint and mark progress.",
      eg: "Synopsis in month 1, ethics approval by month 3, data collection to month 15.",
      gloss: "",
      action: { label: "Back to projects", fallback: "projects" }
    },
    plan: {
      name: "Plan your study",
      do: "Calculate sample size, draft ethics committee application, consent form, and CTRI registration.",
      eg: "118 patients per group needed for 80% power.",
      gloss: "New words: Sample size (how many patients you need), IEC (Institutional Ethics Committee), CTRI (Clinical Trials Registry - India).",
      action: { label: "Next: write protocol", fallback: "protocol" }
    },
    projects: {
      name: "Your projects",
      do: "Open a project to continue, or start a new one with a guide.",
      eg: "",
      gloss: "",
      action: { label: "Start guided", fallback: "start" }
    },
    masterchart: {
      name: "Analyse my master chart",
      do: "Upload your Excel master chart. We check for patient identifiers, pick the right tests and write Table 1 and the results. Your chart stays on this phone.",
      eg: "Compare HbA1c at 12 weeks between Drug A and Drug B.",
      gloss: "New words: master chart (the spreadsheet with one row per patient), p value (how likely a difference this big is due to chance).",
      action: { label: "Next: write the paper", fallback: "manuscript" }
    },
    thesis: {
      name: "Upload your thesis",
      do: "Upload your MD/MS/DNB thesis as a PDF or Word (.docx) file. Text is read directly on your device and checked for patient identifiers before any AI step.",
      eg: "Upload your thesis PDF or .docx directly.",
      gloss: "New words: patient identifiers (names, dates of birth, hospital numbers or contact details that could reveal who a patient is).",
      action: { label: "Next: pick the paper type", fallback: "thesis-type" }
    },
    "thesis-auto": {
      name: "Make my journal paper",
      do: "Run the full thesis-to-paper workflow automatically, then review every amber item and approve before exporting the submission package.",
      eg: "Confirm author names, IEC approval number, declarations and any unverified references before approving.",
      gloss: "New words: CRediT (standardised author contribution roles) and RIS (reference file imported by citation managers).",
      action: { label: "Back to thesis", fallback: "thesis" }
    },
    "thesis-type": {
      name: "Pick the paper type",
      do: "Choose the kind of journal paper your thesis becomes. We suggest one and match the reporting checklist.",
      eg: "An observational study uses STROBE (the reporting checklist for observational studies).",
      gloss: "New words: reporting checklist (a list of items journals ask you to report, like STROBE, CONSORT, CARE or PRISMA).",
      action: { label: "Next: pick the journal", fallback: "thesis-journal" }
    },
    "thesis-journal": {
      name: "Pick the target journal",
      do: "Choose a journal. We shape the draft to its word limit, abstract format and reference style.",
      eg: "Default: general Indian medical journal format, 3,000 words, structured abstract.",
      gloss: "New words: structured abstract (an abstract split into Background, Methods, Results and Conclusion).",
      action: { label: "Next: shape the draft", fallback: "thesis-draft" }
    },
    "thesis-draft": {
      name: "Shape the draft",
      do: "Ask MaiK to map your thesis chapters to IMRaD and shorten to the word limit, or write it yourself. Every number is checked against your thesis.",
      eg: "Tap a number to see where it came from, like Table 7 in the paper.",
      gloss: "New words: IMRaD (Introduction, Methods, Results and Discussion, the standard shape of a journal article).",
      action: { label: "Next: pick the tables", fallback: "thesis-tables" }
    },
    "thesis-tables": {
      name: "Keep the important tables",
      do: "Keep up to 3 tables. MaiK suggests three and says why; you tick the ones to keep.",
      eg: "Keep the main results table and drop the appendix tables.",
      gloss: "",
      action: { label: "Next: check the references", fallback: "thesis-refs" }
    },
    "thesis-refs": {
      name: "Check the references",
      do: "We reformat references to the journal style. A reference without a DOI or PMID is marked for you to check.",
      eg: "Add a DOI (digital object identifier) so the journal can locate the paper.",
      gloss: "New words: DOI (digital object identifier, a permanent link to a paper) and PMID (PubMed identifier, the number PubMed gives a paper).",
      action: { label: "Next: manuscript", fallback: "manuscript" }
    },
    "read-study": {
      name: "Read a study",
      do: "Paste a PubMed URL, doi.org link, bare DOI (10.xxxx/...), PMID or PMC ID to read a structured study summary for free.",
      eg: "pubmed.ncbi.nlm.nih.gov/40959673 or 10.1056/NEJMoa1911303",
      gloss: "",
      action: { label: "Back to studies", fallback: "studies" }
    },
    studies: {
      name: "Add your studies",
      do: "Search for papers, tick the ones that fit, and we fill in the numbers. You just check each one matches the paper.",
      eg: "One trial: 4 cases out of 123 vaccinated, 11 out of 139 unvaccinated.",
      gloss: "New words: Risk ratio (RR) and odds ratio (OR) compare how often an outcome happens in two groups. Confidence interval (CI) is the range the true value likely falls in.",
      action: { label: "Find and add studies", sel: '[data-rmd="find-studies"]', fallback: "add-study" }
    },
    protocol: {
      name: "Write your plan",
      do: "Write the plan for your work before you start, so others can follow it.",
      eg: "We will search PubMed for trials of BCG and combine their results.",
      gloss: "",
      action: { label: "Create the protocol", sel: '[data-rmd="proto-create"]', fallback: "search" }
    },
    search: {
      name: "Find studies",
      do: "Search the databases for studies that answer your question.",
      eg: "Search terms: BCG AND tuberculosis AND trial.",
      gloss: "",
      action: { label: "Run the search", sel: '[data-rmd="search-run"]', fallback: "screening" }
    },
    screening: {
      name: "Pick the studies",
      do: "Read each title and abstract, then keep or drop the study.",
      eg: "Keep a trial of BCG in children. Drop a study about cows.",
      gloss: "New words: PRISMA (a standard that asks reviews to report every study found, kept or dropped).",
      action: { label: "Next: resolve disagreements", fallback: "conflicts" }
    },
    conflicts: {
      name: "Resolve disagreements",
      do: "When two reviewers disagree about a study, decide together and record why.",
      eg: "One kept a study, one dropped it. Read the abstract again and agree.",
      gloss: "",
      action: { label: "Next: count your studies", fallback: "prisma" }
    },
    prisma: {
      name: "Count your studies",
      do: "Fill in how many studies you found, screened and kept at each stage.",
      eg: "Found 120 records, kept 12 studies.",
      gloss: "New words: PRISMA (the reporting standard for reviews; this flow diagram shows where each study went).",
      action: { label: "Next: read the papers", fallback: "pdf" }
    },
    pdf: {
      name: "Read the papers",
      do: "Open the full paper for each kept study and check it fits your question.",
      eg: "Read the methods section to confirm it is a trial.",
      gloss: "",
      action: { label: "Next: take out the numbers", fallback: "extract" }
    },
    extract: {
      name: "Take out the numbers",
      do: "Copy the outcome numbers from each paper into your extraction sheet.",
      eg: "From Table 2: 4 cases in 123 vaccinated, 11 in 139 unvaccinated.",
      gloss: "",
      action: { label: "Next: judge study quality", fallback: "rob" }
    },
    rob: {
      name: "Judge study quality",
      do: "Rate how likely each study is to be biased, domain by domain.",
      eg: "Was the allocation hidden? If not, rate that domain high risk.",
      gloss: "New words: Risk of Bias (how likely a study's design or conduct pushed its result away from the truth).",
      action: { label: "Next: check your data", fallback: "data" }
    },
    data: {
      name: "Check your data",
      do: "Check every extracted number for mistakes before you combine them.",
      eg: "Events cannot be larger than the group total.",
      gloss: "",
      action: { label: "Next: combine the results", fallback: "run" }
    },
    run: {
      name: "Combine the results",
      do: "Run the meta-analysis to pool the studies into one overall answer.",
      eg: "Pool 13 trials to get one risk ratio with a confidence interval.",
      gloss: "New words: forest plot (a chart of every study's result and the pooled result), heterogeneity (how much studies differ), I2 (the percent of that difference not due to chance).",
      action: { label: "Combine the results", sel: '[data-rmd="calculate"]', fallback: "grade" }
    },
    grade: {
      name: "Rate the evidence",
      do: "Rate how sure you are about each pooled result.",
      eg: "Start high for trials, drop a level for serious risk of bias.",
      gloss: "New words: GRADE (a system that rates certainty in the evidence from high to very low).",
      action: { label: "Next: write the paper", fallback: "manuscript" }
    },
    manuscript: {
      name: "Write the paper",
      do: "Draft each section, then ask a clinician to review and approve it.",
      eg: "Results: BCG reduced tuberculosis, risk ratio 0.49.",
      gloss: "",
      action: { label: "Next: tick the checklist", fallback: "checklist" }
    },
    checklist: {
      name: "Tick the reporting checklist",
      do: "Point each reporting item to where your paper covers it, or type a short note.",
      eg: "Item 1 (title): the title says systematic review.",
      gloss: "New words: reporting checklist (a list journals ask you to fill in, like PRISMA for reviews or CARE for case reports).",
      action: { label: "Next: get ready to submit", fallback: "ready" }
    },
    ipd: {
      name: "Individual patient data",
      do: "Work with raw patient-level data instead of published totals, if you have it.",
      eg: "One row per patient with age, group and outcome.",
      gloss: "New words: IPD (individual participant data: the raw rows behind each study, not just its published totals).",
      action: { label: "Back to my project", fallback: "studies" }
    },
    credits: {
      name: "MaiK tokens",
      do: "See your MaiK token balance and add tokens for AI steps.",
      eg: "",
      gloss: "",
      action: { label: "Back to my project", fallback: "studies" }
    },
    institution: {
      name: "Your institution",
      do: "Set your institution details for the paper's affiliations.",
      eg: "",
      gloss: "",
      action: { label: "Back to my project", fallback: "studies" }
    },
    templates: {
      name: "Templates",
      do: "Browse starting templates for protocols and papers.",
      eg: "",
      gloss: "",
      action: { label: "Back to my project", fallback: "studies" }
    },
    journals: {
      name: "Find a journal",
      do: "Look for journals that publish your kind of paper.",
      eg: "",
      gloss: "",
      action: { label: "Back to my project", fallback: "studies" }
    },
    sources: {
      name: "Data sources and licences",
      do: "See which public databases ResearchMD searches, what is sent to each one, their licence terms, and which companies process your data.",
      eg: "",
      gloss: "",
      action: { label: "Back to my project", fallback: "studies" }
    },
    casefile: {
      name: "Case file",
      do: "Record the case in CARE order (the case report checklist): what brought the patient in, the history, examination, tests, diagnosis, treatment and what happened next.",
      eg: "Zinc phosphide poisoning presenting as a heart attack.",
      gloss: "New words: CARE (the checklist journals use for a case report).",
      action: { label: "Next: check novelty", fallback: "novelty" }
    },
    novelty: {
      name: "Novelty",
      do: "See whether similar cases are already published (novelty means the case adds something new).",
      eg: "Search the diagnosis plus the unusual finding.",
      gloss: "",
      action: { label: "Next: ethics committee", fallback: "iec" }
    },
    iec: {
      name: "Ethics committee",
      do: "Record the ethics committee (IEC) decision before you publish patient information.",
      eg: "A waiver, or the approval number from your hospital committee.",
      gloss: "New words: IEC (Institutional Ethics Committee, the hospital group that approves research).",
      action: { label: "Next: consent for publication", fallback: "pubconsent" }
    },
    pubconsent: {
      name: "Consent for publication",
      do: "Get consent to publish the case (permission to print the story, which is separate from treatment consent).",
      eg: "The patient, or a relative if the patient cannot consent, signs in their language.",
      gloss: "",
      action: { label: "Next: images", fallback: "images" }
    },
    images: {
      name: "Images",
      do: "Add photos only after you hide anything that could identify the patient.",
      eg: "Cover the eyes and remove names from the scan.",
      gloss: "",
      action: { label: "Next: write the paper", fallback: "manuscript" }
    },
    ctri: {
      name: "CTRI",
      do: "Register the trial on CTRI (Clinical Trials Registry - India) before the first patient.",
      eg: "A CTRI number looks like CTRI/2026/01/123456.",
      gloss: "New words: CTRI (Clinical Trials Registry - India, where a trial is registered before it starts).",
      action: { label: "Next: randomise", fallback: "randomise" }
    },
    randomise: {
      name: "Randomise",
      do: "Make the allocation list (who gets which treatment) and keep it hidden.",
      eg: "Blocks of 4 or 6, two arms, one list per centre.",
      gloss: "New words: randomise (assign each patient to a treatment by chance, not by choice).",
      action: { label: "Next: master chart", fallback: "masterchart" }
    },
    consort: {
      name: "CONSORT flow diagram",
      do: "Record how many participants were assessed, randomised, followed up and analysed in your trial.",
      eg: "120 assessed, 100 randomised (50 intervention, 50 control).",
      gloss: "New words: CONSORT (the standard reporting flow diagram for randomised controlled trials).",
      action: { label: "Next: master chart", fallback: "masterchart" }
    },
    strobe: {
      name: "STROBE flow diagram",
      do: "Enter how many participants were potentially eligible, examined, excluded, confirmed eligible, included, followed up and analysed.",
      eg: "320 potentially eligible, 280 examined, 40 excluded, 240 confirmed eligible.",
      gloss: "New words: STROBE (Strengthening the Reporting of Observational Studies in Epidemiology, the reporting guideline for cohort, case-control and cross-sectional studies).",
      action: { label: "Next: master chart", fallback: "masterchart" }
    },
    backup: {
      name: "Back up your data",
      do: "Export an encrypted backup file or restore an earlier backup so your study records stay safe.",
      eg: "Download a backup JSON file after entering participant records.",
      gloss: "",
      action: { label: "Back to projects", fallback: "projects" }
    },
    ready: {
      name: "Submit to a journal",
      do: "Check that your reporting checklist, journal format rules and Word manuscript pass every check before submission.",
      eg: "Checklist 100% done, abstract under the journal word limit, clean DOCX exported.",
      gloss: "",
      action: { label: "Back to projects", fallback: "projects" }
    }
  };

  function stepTipFor(screenName, proj) {
    if (screenName === "plan" && proj && studyKey(proj) !== "rct") {
      return "Calculate sample size, draft ethics, and consent";
    }
    return STEP_TIPS[screenName] || "";
  }

  var STEP_TIPS = {
    plan: "Calculate sample size, draft ethics, consent, and CTRI",
    studies: "Add the studies to combine",
    protocol: "Write your question first",
    search: "Find papers for your question",
    screening: "Keep or drop each study",
    conflicts: "Settle reviewer disagreements",
    prisma: "Count studies at each stage",
    pdf: "Read each kept paper",
    extract: "Copy the outcome numbers",
    rob: "Rate each study for bias",
    data: "Check the numbers for errors",
    run: "Pool the studies into one answer",
    grade: "Rate how sure you are",
    manuscript: "Draft and approve the paper",
    checklist: "Link checklist items to your paper",
    ready: "Check what's left before you submit",
    thesis: "Upload your thesis PDF or Word (.docx)",
    "thesis-auto": "Turn your thesis into a submission-ready paper",
    "thesis-type": "Pick the paper type",
    "thesis-journal": "Pick the target journal",
    "thesis-draft": "Shape the draft, checking every number",
    "thesis-tables": "Keep up to 3 tables",
    "thesis-refs": "Check the references",
    masterchart: "Upload your chart and pick the tests",
    casefile: "Record the case without a name or hospital number",
    novelty: "See whether similar cases are already published",
    iec: "Record the ethics committee decision",
    pubconsent: "Get consent to publish the case",
    images: "Hide anything that could identify the patient",
    ctri: "Register the trial before the first patient",
    randomise: "Make the allocation list and keep it hidden",
    timeline: "Open the month plan, checkpoint by checkpoint"
  };

  var FALLBACK_JOURNEYS = {
    "case-report": ["casefile", "novelty", "iec", "pubconsent", "images", "manuscript", "checklist", "ready"],
    "case-series": ["casefile", "novelty", "iec", "pubconsent", "images", "masterchart", "manuscript", "checklist", "ready"],
    "case-control": ["plan", "protocol", "iec", "masterchart", "manuscript", "checklist", "ready"],
    "cohort": ["plan", "protocol", "iec", "masterchart", "manuscript", "checklist", "ready"],
    "rct": ["plan", "protocol", "iec", "ctri", "randomise", "masterchart", "manuscript", "checklist", "ready"]
  };

  var FALLBACK_CHECKLISTS = {
    "case-report": { protocol: "none", publication: "care" },
    "case-series": { protocol: "none", publication: "care" },
    "case-control": { protocol: "none", publication: "strobe" },
    "cohort": { protocol: "none", publication: "strobe" },
    "rct": { protocol: "spirit", publication: "consort" }
  };

  function copySteps(list) {
    var out = [];
    var i;
    for (i = 0; i < list.length; i++) out.push(list[i]);
    return out;
  }

  function isObservationalDesign(project) {
    var t = String((project && (project.studyType || project.study_type)) || "").toLowerCase();
    if (!t) return false;
    if (t.indexOf("synthesis") >= 0 || t.indexOf("systematic review") >= 0 ||
        t.indexOf("meta-analysis") >= 0 || t.indexOf("meta analysis") >= 0 ||
        t.indexOf("diagnostic accuracy review") >= 0) {
      return false;
    }
    if (t.indexOf("case-control") >= 0 || t.indexOf("case control") >= 0) return true;
    if (t.indexOf("cross-sectional") >= 0 || t.indexOf("cross sectional") >= 0) return true;
    if (t.indexOf("diagnostic") >= 0) return true;
    if (t.indexOf("cohort") >= 0) return true;
    if (t.indexOf("observational") >= 0) return true;
    return false;
  }

  /* Match case-control and case-series before case-report. Never test the bare word case. */
  function studyKey(project) {
    var t = ((project && project.studyType) || "").toLowerCase();
    if (t.indexOf("case-control") >= 0 || t.indexOf("case control") >= 0) return "case-control";
    if (t.indexOf("case-series") >= 0 || t.indexOf("case series") >= 0) return "case-series";
    if (t.indexOf("case-report") >= 0 || t.indexOf("case report") >= 0) return "case-report";
    if (t.indexOf("rct") >= 0 || t.indexOf("randomized") >= 0 || t.indexOf("randomised") >= 0 || t.indexOf("trial") >= 0) return "rct";
    if (t.indexOf("cohort") >= 0 && t.indexOf("synthesis") < 0) return "cohort";
    return "";
  }

  function journeyFor(project) {
    var key = studyKey(project);
    var C = G.SMD_RESEARCH_CONTRACTS;
    var journeys = C && C.JOURNEYS;
    var steps = (journeys && journeys[key]) || FALLBACK_JOURNEYS[key];
    var t;
    if (steps) return copySteps(steps);
    t = ((project && project.studyType) || "").toLowerCase();
    if (t.indexOf("diagnostic") >= 0 && t.indexOf("review") < 0 && t.indexOf("synthesis") < 0) {
      return ["plan", "protocol", "iec", "masterchart", "manuscript", "checklist", "ready"];
    }
    if (t.indexOf("survey") >= 0 && t.indexOf("synthesis") < 0) {
      return ["plan", "protocol", "iec", "masterchart", "manuscript", "checklist", "ready"];
    }
    if (t.indexOf("master chart") >= 0 || t.indexOf("masterchart") >= 0 ||
        t.indexOf("cross-sectional") >= 0 || t.indexOf("cross sectional") >= 0) {
      return ["plan", "protocol", "iec", "masterchart", "manuscript", "checklist", "ready"];
    }
    /* Topic discovery is a short detour before a study type exists. Reopening
     * the placeholder project resumes the finder; Start this thesis changes
     * the type and enters the normal path. */
    if (t.indexOf("topic") >= 0) return ["topic"];
    if (t.indexOf("gap") >= 0) return ["gap"];
    if (t.indexOf("thesis") >= 0) return ["thesis", "thesis-type", "thesis-journal", "thesis-draft", "thesis-tables", "thesis-refs", "manuscript", "checklist", "ready"];
    if (t.indexOf("observational") >= 0 || t.indexOf("cohort") >= 0 || t.indexOf("survey") >= 0 || t.indexOf("diagnostic") >= 0) {
      return ["plan", "protocol", "iec", "masterchart", "manuscript", "checklist", "ready"];
    }
    return ["studies", "protocol", "search", "screening", "conflicts", "prisma", "pdf", "extract", "rob", "data", "run", "grade", "manuscript", "checklist", "ready"];
  }

  function checklistFor(project, step) {
    var key = studyKey(project);
    var C = G.SMD_RESEARCH_CONTRACTS;
    var tables = C && C.CHECKLISTS;
    var row = (tables && tables[key]) || FALLBACK_CHECKLISTS[key];
    var t, which;
    if (row) {
      which = step === "protocol" ? row.protocol : row.publication;
      return which || "none";
    }
    t = ((project && project.studyType) || "").toLowerCase();
    if (step === "protocol") return "none";
    if (t.indexOf("thesis") >= 0) return preferredChecklist(project && (project.serverId || project.id)) || "strobe";
    if (t.indexOf("diagnostic") >= 0) return "stard";
    if (t.indexOf("observational") >= 0 || t.indexOf("cohort") >= 0 || t.indexOf("survey") >= 0) return "strobe";
    return "prisma2020";
  }

  function localOnly(p) {
    return !!p && !p.serverId;
  }

  function helpPrefs() {
    try { return JSON.parse(localStorage.getItem("smd_rmd_help") || "{}") || {}; } catch (e) { return {}; }
  }

  function preferredChecklist(pid) {
    try {
      var all = JSON.parse(localStorage.getItem("smd_rmd_checklist_guide_v1") || "{}") || {};
      return all[pid] || "";
    } catch (e) { return ""; }
  }

  function setPreferredChecklist(pid, gid) {
    try {
      var all = JSON.parse(localStorage.getItem("smd_rmd_checklist_guide_v1") || "{}") || {};
      all[pid] = gid;
      localStorage.setItem("smd_rmd_checklist_guide_v1", JSON.stringify(all));
    } catch (e) {}
  }
  SMD.preferredChecklist = preferredChecklist;
  SMD.setPreferredChecklist = setPreferredChecklist;
  SMD.journeyFor = journeyFor;
  SMD.checklistFor = checklistFor;

  function seenPrefs() {
    try { return JSON.parse(localStorage.getItem("smd_rmd_seen") || "{}") || {}; } catch (e) { return {}; }
  }

  function glossaryListHtml(filter) {
    var terms = G.SMD_RESEARCH_GLOSSARY || [];
    var q = (filter || "").toLowerCase();
    var h = [];
    for (var i = 0; i < terms.length; i++) {
      var t = terms[i];
      if (q && (t.term + " " + t.plain + " " + t.example).toLowerCase().indexOf(q) < 0) continue;
      h.push('<div class="rmd-glossary-item"><strong>' + esc(t.term) + '</strong>');
      h.push('<p>' + esc(t.plain) + '</p>');
      h.push('<p class="rmd-glossary-eg">Example: ' + esc(t.example) + '</p></div>');
    }
    if (!h.length) h.push('<p class="rmd-muted">No matching word. Try a shorter search.</p>');
    return h.join("");
  }

  var glossaryKeyHandler = null;
  function closeGlossary() {
    var m = root ? root.querySelector("#rmdGlossaryModal") : null;
    if (m && m.parentNode) m.parentNode.removeChild(m);
    if (glossaryKeyHandler) {
      document.removeEventListener("keydown", glossaryKeyHandler);
      glossaryKeyHandler = null;
    }
  }

  function openGlossary() {
    if (!root) return;
    closeGlossary();
    var back = document.createElement("div");
    back.className = "rmd-modal-backdrop";
    back.id = "rmdGlossaryModal";
    back.innerHTML = '<div class="rmd-modal-card rmd-glossary-card" role="dialog" aria-modal="true" aria-labelledby="rmdGlossaryTitle">' +
      '<div class="rmd-modal-header"><h3 id="rmdGlossaryTitle">What does this word mean?</h3>' +
      '<button type="button" class="rmd-btn-close" data-rmd-glossary-close="1" aria-label="Close glossary">&times;</button></div>' +
      '<input type="search" class="rmd-glossary-search" id="rmdGlossarySearch" placeholder="Search the words" autocomplete="off">' +
      '<div class="rmd-glossary-list" id="rmdGlossaryList">' + glossaryListHtml("") + '</div></div>';
    root.appendChild(back);
    back.addEventListener("click", function (e) { if (e.target === back) closeGlossary(); });
    var closeBtn = back.querySelector("[data-rmd-glossary-close]");
    if (closeBtn) closeBtn.onclick = closeGlossary;
    var search = back.querySelector("#rmdGlossarySearch");
    var list = back.querySelector("#rmdGlossaryList");
    if (search && list) search.oninput = function () { list.innerHTML = glossaryListHtml(search.value); };
    glossaryKeyHandler = function (e) { if (e.key === "Escape") closeGlossary(); };
    document.addEventListener("keydown", glossaryKeyHandler);
  }
  SMD.openGlossary = openGlossary;

  var whyKeyHandler = null;
  var whyReturnFocus = null;
  function findGlossaryTerm(name) {
    var terms = G.SMD_RESEARCH_GLOSSARY || [];
    var want = String(name || "").toLowerCase();
    for (var i = 0; i < terms.length; i++) {
      if (String(terms[i].term || "").toLowerCase() === want) return terms[i];
    }
    return null;
  }
  function closeWhySheet() {
    var m = root ? root.querySelector("#rmdWhyModal") : null;
    if (m && m.parentNode) m.parentNode.removeChild(m);
    if (whyKeyHandler) {
      document.removeEventListener("keydown", whyKeyHandler);
      whyKeyHandler = null;
    }
    if (whyReturnFocus && whyReturnFocus.focus) {
      try { whyReturnFocus.focus(); } catch (e) {}
    }
    whyReturnFocus = null;
  }
  /* openWhySheet({ title, body, terms }) -> bottom sheet with the plain
   * reason and the matching glossary entries. Terms come from
   * research-glossary.js; unknown terms are skipped, never invented. */
  function openWhySheet(opts) {
    if (!root) return;
    opts = opts || {};
    closeWhySheet();
    whyReturnFocus = document.activeElement;
    var back = document.createElement("div");
    back.className = "rmd-modal-backdrop";
    back.id = "rmdWhyModal";
    var h = [];
    h.push('<div class="rmd-modal-card rmd-why-card" role="dialog" aria-modal="true" aria-labelledby="rmdWhyTitle" tabindex="-1">');
    h.push('<div class="rmd-modal-header"><h3 id="rmdWhyTitle">Why this matters</h3>');
    h.push('<button type="button" class="rmd-btn-close" data-rmd-why-close="1" aria-label="Close why this matters">&times;</button></div>');
    if (opts.title) h.push('<p class="rmd-why-words" style="margin:0;">' + esc(opts.title) + '</p>');
    h.push('<p class="rmd-why-lead">' + esc(opts.body || "This step protects your patients and your thesis.") + '</p>');
    var terms = opts.terms || [];
    var found = [];
    for (var i = 0; i < terms.length; i++) {
      var t = findGlossaryTerm(terms[i]);
      if (t) found.push(t);
    }
    if (found.length) {
      h.push('<p class="rmd-why-words" style="margin:4px 0 0;">Words used here</p>');
      for (var f = 0; f < found.length; f++) {
        h.push('<div class="rmd-why-term"><strong>' + esc(found[f].term) + '</strong><p>' + esc(found[f].plain) + '</p>');
        if (found[f].example) h.push('<p class="rmd-why-eg">Example: ' + esc(found[f].example) + '</p>');
        h.push('</div>');
      }
    }
    h.push('<div class="rmd-modal-footer"><button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-why-all="1">See all words</button>');
    h.push('<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-why-close="1">Close</button></div>');
    h.push('</div>');
    back.innerHTML = h.join("");
    root.appendChild(back);
    var card = back.querySelector(".rmd-why-card");
    if (card && card.focus) { try { card.focus(); } catch (fe) {} }
    back.addEventListener("click", function (e) { if (e.target === back) closeWhySheet(); });
    var closeBtns = back.querySelectorAll("[data-rmd-why-close]");
    for (var c = 0; c < closeBtns.length; c++) closeBtns[c].onclick = closeWhySheet;
    var allBtn = back.querySelector("[data-rmd-why-all]");
    if (allBtn) allBtn.onclick = function () { closeWhySheet(); openGlossary(); };
    whyKeyHandler = function (e) { if (e.key === "Escape") closeWhySheet(); };
    document.addEventListener("keydown", whyKeyHandler);
  }
  SMD.openWhySheet = openWhySheet;

  var feedbackKeyHandler = null;
  function closeFeedback() {
    var m = root ? root.querySelector("#rmdFeedbackModal") : null;
    if (m && m.parentNode) m.parentNode.removeChild(m);
    if (feedbackKeyHandler) {
      document.removeEventListener("keydown", feedbackKeyHandler);
      feedbackKeyHandler = null;
    }
  }

  var conditionsKeyHandler = null;
  function closeConditions() {
    var m = root ? root.querySelector("#rmdConditionsModal") : null;
    if (m && m.parentNode) m.parentNode.removeChild(m);
    if (conditionsKeyHandler) {
      document.removeEventListener("keydown", conditionsKeyHandler);
      conditionsKeyHandler = null;
    }
  }

  function openConditions() {
    if (!root) return;
    closeConditions();
    var back = document.createElement("div");
    back.className = "rmd-modal-backdrop";
    back.id = "rmdConditionsModal";
    back.innerHTML = '<div class="rmd-modal-card rmd-feedback-card" role="dialog" aria-modal="true" aria-labelledby="rmdConditionsTitle" style="max-width:560px;">' +
      '<div class="rmd-modal-header"><h3 id="rmdConditionsTitle">MaiK Token Conditions &amp; Estimation Notice</h3>' +
      '<button type="button" class="rmd-btn-close" data-rmd-conditions-close="1" aria-label="Close conditions">&times;</button></div>' +
      '<div style="font-size:13.5px;line-height:1.55;color:var(--rmd-ink);max-height:68vh;overflow:auto;padding-right:4px;">' +
      '<p><strong>1. Estimates Only (Can Be Falsely High or Low):</strong> All MaiK Token counts shown before or during AI actions (indicated by <code>*</code>) are indicative estimations only. Actual MaiK Token usage can be <strong>falsely high or falsely low</strong> compared with the estimate.</p>' +
      '<p><strong>2. Upstream AI &amp; Complexity Variance:</strong> Actual token consumption can vary significantly (sometimes 10x to 100x higher, or lower when cached/short) depending on input length, PDF/chart complexity, multi-step verification passes, automatic retries, and upstream third-party AI model behaviour not controlled by MAIKNOWLEDGE LLP.</p>' +
      '<p><strong>3. What Remains 0 MaiK Tokens:</strong> On-device statistical tests (Table 1, regression, ROC, survival, meta-analysis), sample-size calculators, study screening, clinical proforma/consent templates, and Word/PDF/Excel exports do not consume server AI tokens.</p>' +
      '<p><strong>4. Failed Calls &amp; Transparency:</strong> Failed AI requests are not billed as completed outputs, and server-metered charges reflect actual upstream token usage converted at your plan rate.</p>' +
      '<p><strong>5. Verification &amp; Terms:</strong> ResearchMD AI drafts are decision-support aids only and must be verified by a qualified clinician/researcher before ethics submission or publication. Governed by the <a href="https://stewardmd.in/terms" target="_blank" rel="noopener noreferrer">StewardMD Terms of Use</a> (MAIKNOWLEDGE LLP).</p>' +
      '</div>' +
      '<div class="rmd-feedback-actions"><button type="button" class="rmd-btn rmd-btn-primary" data-rmd-conditions-close="1">I understand</button></div></div>';
    root.appendChild(back);
    back.addEventListener("click", function (e) { if (e.target === back) closeConditions(); });
    var closeBtns = back.querySelectorAll("[data-rmd-conditions-close]");
    for (var ci = 0; ci < closeBtns.length; ci++) closeBtns[ci].onclick = closeConditions;
    conditionsKeyHandler = function (e) { if (e.key === "Escape") closeConditions(); };
    document.addEventListener("keydown", conditionsKeyHandler);
  }

  function openFeedback() {
    if (!root) return;
    closeFeedback();
    var back = document.createElement("div");
    back.className = "rmd-modal-backdrop";
    back.id = "rmdFeedbackModal";
    back.innerHTML = '<div class="rmd-modal-card rmd-feedback-card" role="dialog" aria-modal="true" aria-labelledby="rmdFeedbackTitle">' +
      '<div class="rmd-modal-header"><h3 id="rmdFeedbackTitle">Tell us what went wrong</h3>' +
      '<button type="button" class="rmd-btn-close" data-rmd-feedback-close="1" aria-label="Close feedback">&times;</button></div>' +
      '<p class="rmd-feedback-note">Please do not include patient details or your master chart. We only receive what you type here.</p>' +
      '<textarea id="rmdFeedbackText" class="rmd-feedback-text" rows="4" maxlength="2000" placeholder="What happened? What did you expect?"></textarea>' +
      '<div class="rmd-feedback-status" id="rmdFeedbackStatus" role="status"></div>' +
      '<div class="rmd-feedback-actions"><button type="button" class="rmd-btn rmd-btn-primary" id="rmdFeedbackSend">Send</button></div></div>';
    root.appendChild(back);
    back.addEventListener("click", function (e) { if (e.target === back) closeFeedback(); });
    var closeBtn = back.querySelector("[data-rmd-feedback-close]");
    if (closeBtn) closeBtn.onclick = closeFeedback;
    var textarea = back.querySelector("#rmdFeedbackText");
    var status = back.querySelector("#rmdFeedbackStatus");
    var send = back.querySelector("#rmdFeedbackSend");
    if (send && textarea && status) {
      send.onclick = function () {
        var text = (textarea.value || "").replace(/^\s+|\s+$/g, "");
        if (!text) {
          status.textContent = "Please type a few words first.";
          return;
        }
        var u = null;
        try { u = G.SMD_AUTH && G.SMD_AUTH.currentUser; } catch (e) { u = null; }
        if (!u || !u.getIdToken) {
          status.innerHTML = 'Sign in to send feedback. <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-action="signin">Sign in</button>';
          return;
        }
        send.disabled = true;
        status.textContent = "Sending...";
        var tokenP;
        try { tokenP = u.getIdToken(); } catch (e) { tokenP = Promise.resolve(null); }
        Promise.resolve(tokenP).then(function (token) {
          if (!token) throw { status: 401 };
          return fetch("/api/support", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
            body: JSON.stringify({
              action: "create",
              kind: "feedback",
              subject: "ResearchMD: " + (TAB_LABELS[currentScreen] || currentScreen),
              text: text
            })
          });
        }).then(function (resp) {
          if (!resp) return;
          if (resp.status === 401) {
            status.innerHTML = 'Sign in to send feedback. <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-action="signin">Sign in</button>';
            send.disabled = false;
            return;
          }
          if (!resp.ok) throw new Error("support " + resp.status);
          status.textContent = "Sent. We read every message.";
          textarea.value = "";
          send.disabled = false;
        }).catch(function () {
          status.textContent = "Could not send just now. Check your connection and try again.";
          send.disabled = false;
        });
      };
    }
    feedbackKeyHandler = function (e) { if (e.key === "Escape") closeFeedback(); };
    document.addEventListener("keydown", feedbackKeyHandler);
  }

  function renderHelp(screenName, proj) {
    var wrap = root ? root.querySelector("#rmdHelpWrap") : null;
    if (!wrap) return;
    var h = "";
    if (accountSaveNotice) {
      h += '<div class="rmd-banner rmd-banner-warn" role="status"><span>' + esc(accountSaveNotice) + '</span></div>';
      accountSaveNotice = "";
    }
    if (screenName === "studies" && localOnly(proj)) {
      h += '<div class="rmd-banner rmd-banner-info rmd-banner-compact" role="status">';
      h += '<span>' + (proj.practice ? "Practice project (offline). Explore freely or make your own copy." : "Saved on this phone only.") + '</span>';
      h += '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-action="save">' + (proj.practice ? "Make a copy for me" : "Save this project to your account") + '</button>';
      h += '</div>';
    }
    var info = HELP[screenName];
    var journey = journeyFor(proj);
    var idx = -1;
    for (var i = 0; i < journey.length; i++) {
      if (journey[i] === screenName) idx = i;
    }
    if (info && idx >= 0 && !(proj && proj.tutorial) && helpPrefs()[screenName] !== "closed") {
      var seen = seenPrefs();
      var tip = stepTipFor(screenName, proj);
      var label = TAB_LABELS[screenName] || info.name;
      var nextName = idx + 1 < journey.length ? journey[idx + 1] : "";
      h += '<div class="rmd-step-banner" id="rmdStepBanner" data-rmd="proj-progress">';
      h += '<div class="rmd-step-line">';
      var stepHead = (journey.length === 1 && screenName === "topic")
        ? ('<strong>' + esc(label) + '</strong>')
        : ('<strong>Step ' + (idx + 1) + ' of ' + journey.length + '</strong> &middot; ' + esc(label));
      h += '<span class="rmd-step-text">' + stepHead + '</span>';
      h += '<span class="rmd-step-actions">';
      if (nextName) {
        h += '<button type="button" class="rmd-step-next" data-rmd-action="help-next" data-help-sel="" data-help-fallback="' + esc(nextName) + '">Next: ' + esc(TAB_LABELS[nextName] || nextName) + '</button>';
      }
      h += '<button type="button" class="rmd-step-how" data-rmd-step-how="1" aria-expanded="false">How?</button>';
      h += '<button type="button" class="rmd-step-dismiss" data-rmd-step-dismiss="1" aria-label="Hide this step tip">&times;</button>';
      h += '</span>';
      h += '</div>';
      h += '<div class="rmd-step-tip" hidden>';
      h += '<p>' + esc(info.do) + '</p>';
      if (info.eg) h += '<p>Example: ' + esc(info.eg) + '</p>';
      if (info.gloss && !seen[screenName]) h += '<p>' + esc(info.gloss) + '</p>';
      h += '<p><button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-action="glossary">What does this word mean?</button></p>';
      h += '</div>';
      h += '</div>';
      if (!seen[screenName]) {
        seen[screenName] = 1;
        try { localStorage.setItem("smd_rmd_seen", JSON.stringify(seen)); } catch (e) {}
      }
    }
    wrap.innerHTML = h;
    if (root && root.classList) {
      if (h || (proj && proj.tutorial)) root.classList.add("rmd-has-shell-banner");
      else root.classList.remove("rmd-has-shell-banner");
    }
    var howBtn = wrap.querySelector("[data-rmd-step-how]");
    var tipEl = wrap.querySelector(".rmd-step-tip");
    if (howBtn && tipEl) {
      howBtn.onclick = function () {
        var nowOpen = tipEl.hidden;
        tipEl.hidden = !nowOpen;
        howBtn.setAttribute("aria-expanded", nowOpen ? "true" : "false");
      };
    }
    var dismissBtn = wrap.querySelector("[data-rmd-step-dismiss]");
    if (dismissBtn) {
      dismissBtn.onclick = function () {
        var p = helpPrefs();
        p[screenName] = "closed";
        try { localStorage.setItem("smd_rmd_help", JSON.stringify(p)); } catch (e) {}
        renderHelp(screenName, proj);
        var progTrack = root ? root.querySelector('[data-rmd="proj-progress-track"]') : null;
        if (progTrack && progTrack.parentNode) {
          progTrack.outerHTML = renderProjProgressHtml(proj, screenName);
        }
      };
    }
  }

  function setStepBannerGateLock(screenName, lockState) {
    if (!root || currentScreen !== screenName) return;
    var banner = root.querySelector('[data-rmd="proj-progress"]');
    if (!banner) return;
    var store = SMD.store;
    var proj = store && store.getActiveProject ? store.getActiveProject() : null;
    if (!proj || proj.tutorial) return;
    var journey = journeyFor(proj);
    var idx = -1;
    for (var i = 0; i < journey.length; i++) {
      if (journey[i] === screenName) { idx = i; break; }
    }
    if (idx < 0) return;
    var textEl = banner.querySelector(".rmd-step-text");
    var nextBtn = banner.querySelector(".rmd-step-next");
    var label = TAB_LABELS[screenName] || (HELP[screenName] && HELP[screenName].name) || screenName;
    if (lockState && lockState.blocked) {
      if (textEl) {
        var lockedTip = lockState.text || (screenName === "masterchart"
          ? "Prepare-only (patient upload locked until ethics approval)"
          : "Prepare-only (drafting & approval locked until prerequisites)");
        textEl.innerHTML = '<strong>Step ' + (idx + 1) + ' of ' + journey.length + '</strong> &middot; ' + esc(label) + ': ' + esc(lockedTip);
      }
      if (nextBtn) {
        var targetScreen = lockState.targetTab || (lockState.iecMissing ? "iec" : (screenName === "manuscript" ? "masterchart" : "iec"));
        var ctaLabel = lockState.ctaLabel || (lockState.iecMissing ? "Fix: Ethics approval" : "Fix: Upload Master chart");
        nextBtn.textContent = ctaLabel;
        if (lockState.fixSel) nextBtn.setAttribute("data-help-sel", lockState.fixSel);
        else nextBtn.removeAttribute("data-help-sel");
        nextBtn.setAttribute("data-help-fallback", targetScreen);
      }
      banner.setAttribute("data-rmd-step-locked", "1");
    } else {
      var tip = stepTipFor(screenName, proj);
      var nextName = idx + 1 < journey.length ? journey[idx + 1] : "";
      if (textEl) {
        textEl.innerHTML = '<strong>Step ' + (idx + 1) + ' of ' + journey.length + '</strong> &middot; ' + esc(label) + (tip ? (': ' + esc(tip)) : '');
      }
      if (nextBtn && nextName) {
        nextBtn.textContent = "Next: " + (TAB_LABELS[nextName] || nextName);
        nextBtn.setAttribute("data-help-fallback", nextName);
      }
      banner.removeAttribute("data-rmd-step-locked");
    }
  }

  function practiceCardHtml(proj) {
    var h = '<div class="rmd-p2-screen"><div class="rmd-card rmd-practice-card">';
    if (proj.practice) {
      h += '<h3>This is a practice project.</h3>';
      h += '<p>Start your own project to search, screen and write.</p>';
      h += '<div class="rmd-practice-actions">';
      h += '<button type="button" class="rmd-btn rmd-btn-primary" data-rmd-action="practice-start">Start my own project</button>';
      h += '<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-action="save">Make a copy for me</button>';
      h += '</div>';
    } else {
      h += '<h3>This project is saved on this phone only.</h3>';
      h += '<p>Save it to your account to search, screen and write.</p>';
      h += '<div class="rmd-practice-actions">';
      h += '<button type="button" class="rmd-btn rmd-btn-primary" data-rmd-action="save">Save this project to your account</button>';
      h += '</div>';
    }
    h += '<button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-action="projects">Back to projects</button>';
    h += '</div></div>';
    return h;
  }

  function saveActiveProjectToAccount() {
    var store = SMD.store;
    var p = store && store.getActiveProject ? store.getActiveProject() : null;
    if (!p) { navigate("projects", {}); return; }
    if (p.serverId) { navigate("studies", {}); return; }
    if (!SMD.api) return;
    var body = root ? root.querySelector("#rmdScreenBody") : null;
    if (body) body.innerHTML = '<div class="rmd-p2-screen">' + loadingHtml("Saving your project to your account") + '</div>';
    var payload = {
      title: p.title,
      discipline: p.discipline || "medicine",
      specialty: p.specialty || "",
      studyType: p.studyType || "",
      researchQuestion: p.researchQuestion || ""
    };
    SMD.api.request("POST", "/v1/projects", payload).then(function (res) {
      var sp = res && res.project;
      if (!sp || !sp.id) throw new Error("The server did not return a project.");
      var studies = store.getStudies(p.id) || [];
      var copied = [];
      var failed = 0;
      function copyNext(i) {
        if (i >= studies.length) return Promise.resolve();
        var s = studies[i];
        return SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(sp.id) + "/studies", {
          label: s.label || "",
          measure: s.measure,
          inputs: s.inputs,
          locator: s.locator,
          quote: s.quote || ""
        }).then(function (r) {
          var stCreated = r && r.study;
          if (!stCreated) return;
          if (s.verified && !stCreated.verified && stCreated.id) {
            return SMD.api.request("PUT", "/v1/projects/" + encodeURIComponent(sp.id) + "/studies/" + encodeURIComponent(stCreated.id), {
              version: stCreated.version || 1,
              verified: true
            }).then(function (r2) {
              var cpRow = {}, ck;
              if (r2 && r2.study) { copied.push(r2.study); return; }
              for (ck in stCreated) { if (Object.prototype.hasOwnProperty.call(stCreated, ck)) cpRow[ck] = stCreated[ck]; }
              cpRow.verified = true;
              copied.push(cpRow);
            }, function () {
              copied.push(stCreated);
            });
          }
          copied.push(stCreated);
        }).catch(function () { failed++; }).then(function () { return copyNext(i + 1); });
      }
      return copyNext(0).then(function () {
        store.migrateLocalProject(p.id, sp, copied);
        if (failed > 0) accountSaveNotice = "Saved your project. " + failed + " studies could not be copied; add them again from the Studies screen.";
        var migrated = store.getActiveProject ? store.getActiveProject() : p;
        navigate(journeyFor(migrated)[0] || "studies", {});
      });
    }).catch(function (err) {
      if (body) body.innerHTML = '<div class="rmd-p2-screen">' + errHtml(err) + '</div>';
    });
  }

  function onShellAction(ev) {
    var syncBtn = ev.target && ev.target.closest ? ev.target.closest("#rmdSyncBadge, [data-rmd='sync-badge']") : null;
    if (syncBtn) {
      openSyncSheet();
      return;
    }
    var el = ev.target;
    while (el && el !== root) {
      if (el.getAttribute && el.getAttribute("data-rmd-action")) break;
      el = el.parentNode;
    }
    if (!el || el === root || !el.getAttribute) return;
    var act = el.getAttribute("data-rmd-action");
    if (!act) return;
    if (act === "signin") {
      if (G.SMD_EMAIL_AUTH && G.SMD_EMAIL_AUTH.openEmail) G.SMD_EMAIL_AUTH.openEmail();
      else if (G.SMD_openProfile) G.SMD_openProfile();
    } else if (act === "rmdplans") {
      if (G.SMD_RMD_PAYWALL) G.SMD_RMD_PAYWALL.open({});
    } else if (act === "credits") {
      navigate("credits", {});
    } else if (act === "projects") {
      navigate("projects", {});
    } else if (act === "save") {
      saveActiveProjectToAccount();
    } else if (act === "practice-start") {
      navigate("start", {});
    } else if (act === "pubconsent") {
      navigate("pubconsent", {});
    } else if (act === "glossary") {
      openGlossary();
    } else if (act === "feedback") {
      openFeedback();
    } else if (act === "conditions") {
      openConditions();
    } else if (act === "retry") {
      navigate(currentScreen, {}, true);
    } else if (act === "toggle-more") {
      moreOpen = !moreOpen;
      if (!moreOpen) featureQuery = "";
      if (!(SMD._toggleMoreInPlace && SMD._toggleMoreInPlace())) navigate(currentScreen, {}, true);
    } else if (act === "step-back") {
      var prevStep = null;
      while (navStack.length > 0) {
        var cand = navStack.pop();
        if (cand && cand.screen && cand.screen !== currentScreen) {
          prevStep = cand;
          break;
        }
      }
      moreOpen = false;
      featureQuery = "";
      if (prevStep) navigate(prevStep.screen, prevStep.params || {}, true);
      else navigate("projects", {}, true);
    } else if (act === "next-step") {
      var curProjNext = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
      var jNext = journeyFor(curProjNext);
      for (var ni = 0; ni < jNext.length; ni++) {
        if (jNext[ni] === currentScreen && ni + 1 < jNext.length) {
          moreOpen = false;
          featureQuery = "";
          navigate(jNext[ni + 1], {});
          break;
        }
      }
    } else if (act === "help-next") {
      var sel = el.getAttribute("data-help-sel");
      var fb = el.getAttribute("data-help-fallback");
      var target = sel && root ? root.querySelector(sel) : null;
      if (target && !target.disabled) {
        target.click();
      } else if (fb) {
        navigate(fb, {});
      } else {
        var proj = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
        var j = journeyFor(proj);
        for (var i = 0; i < j.length; i++) {
          if (j[i] === currentScreen && i + 1 < j.length) { navigate(j[i + 1], {}); break; }
        }
      }
    }
  }

  /* Live BUG-09: the Submit screen must agree with the checklist approval. The
   * Checklist screen persists approval as a checklist-manual entry keyed
   * "checklist_approval" (a JSON record with approved true), which the project
   * snapshot surfaces under checklistManual. Read exactly that shape so both
   * screens share one source of truth. */
  function snapshotChecklistApproval(snap, gid) {
    var groups = snap && snap.checklistManual;
    if (!groups || typeof groups !== "object") return null;
    var order = [];
    if (gid && Object.prototype.hasOwnProperty.call(groups, gid)) order.push(gid);
    for (var gk in groups) {
      if (Object.prototype.hasOwnProperty.call(groups, gk) && order.indexOf(gk) < 0) order.push(gk);
    }
    for (var i = 0; i < order.length; i++) {
      var entries = groups[order[i]];
      var raw = entries ? entries.checklist_approval : null;
      if (raw == null) continue;
      var rec = raw;
      if (typeof rec === "string") {
        try { rec = JSON.parse(rec); } catch (e) { rec = null; }
        if (!rec && raw === "approved") rec = { approved: true };
      }
      if (rec && typeof rec === "object" && rec.approved === true) return rec;
    }
    return null;
  }

  /* Statements are never pre-filled: "suggest" is offered and the author taps it. */
  function submitFieldsFor(isReview, isCaseProj) {
    var f = [
      { id: "authors", key: "authors", label: "Authors (in submission order, separated by commas)", gap: "authors", ph: "e.g. A Sharma, R Nair" },
      { id: "affil", key: "affiliations", label: "Department and institution (affiliations)", gap: "institution", ph: "e.g. Department of General Medicine, Government Medical College" },
      { id: "corr", key: "corresponding", label: "Corresponding author email", gap: "email", ph: "name@hospital.edu", type: "email" },
      { id: "credit", key: "credit", label: "Author contributions (CRediT roles)", gap: "author contributions", ph: "e.g. AS: study design, writing. RN: data collection, supervision." },
      { id: "funding", key: "funding", label: "Funding statement", gap: "funding", suggest: "This work received no external funding." },
      { id: "coi", key: "conflicts", label: "Competing interests (ICMJE)", gap: "competing interests", suggest: "The authors declare no competing interests." },
      { id: "data", key: "dataAvailability", label: "Data availability statement", gap: "data availability", suggest: "De-identified data are available from the corresponding author on reasonable request." },
      { id: "ai", key: "aiUse", label: "AI use statement", gap: "AI use", suggest: "The authors used StewardMD ResearchMD (MaiK) to help draft and organise this manuscript. The authors reviewed all content and take responsibility for it." }
    ];
    if (!isReview && !isCaseProj) f.push({ id: "consent", key: "consent", label: "Participant consent", gap: "participant consent", options: [["", "Choose one"], ["obtained", "Written informed consent was obtained"], ["waived", "The ethics committee waived consent"], ["none", "Anonymous records or survey, no consent needed"]] });
    f.push({ id: "agreed", key: "allAgreed", label: "All authors approved this version, and no other journal is considering it.", gap: "author agreement", check: true });
    return f;
  }

  function readSubmitDetails(key) {
    var d = null, k;
    try { d = JSON.parse(localStorage.getItem(key) || "null"); } catch (e) {}
    if (!d || typeof d !== "object") return {};
    /* Older versions stored "[Author: ...]" prompts as if they were answers. */
    for (k in d) if (Object.prototype.hasOwnProperty.call(d, k) && /^\s*\[Author:/i.test(String(d[k]))) d[k] = "";
    return d;
  }

  function submitDetailGaps(d, fields) {
    var out = [];
    for (var i = 0; i < fields.length; i++) {
      var v = String(d[fields[i].key] || "").replace(/^\s+|\s+$/g, "");
      if (!v || (fields[i].type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))) out.push(fields[i].gap);
    }
    return out;
  }

  function submitFieldsHtml(fields, d) {
    var h = "";
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i], id = "rmd_sp_" + f.id, v = String(d[f.key] || "");
      var gap = submitDetailGaps(d, [f]).length ? "1" : "0";
      if (f.check) {
        h += '<label class="rmd-sp-check" data-rmd-sp-gap="' + gap + '"><input type="checkbox" id="' + id + '"' + (v ? " checked" : "") + '><span>' + esc(f.label) + '</span></label>';
        continue;
      }
      h += '<div class="rmd-field" data-rmd-sp-gap="' + gap + '"><label for="' + id + '">' + esc(f.label) + '</label>';
      if (f.options) {
        h += '<select id="' + id + '">';
        for (var o = 0; o < f.options.length; o++) h += '<option value="' + f.options[o][0] + '"' + (v === f.options[o][0] ? " selected" : "") + '>' + esc(f.options[o][1]) + '</option>';
        h += '</select>';
      } else if (f.suggest) {
        h += '<textarea id="' + id + '" rows="2">' + esc(v) + '</textarea>';
        if (!v) h += '<button type="button" class="rmd-btn rmd-btn-subtle rmd-sp-use" data-rmd-sp-use="' + f.id + '" data-rmd-sp-text="' + esc(f.suggest) + '">If true, use: ' + esc(f.suggest) + '</button>';
      } else {
        h += '<input id="' + id + '" type="' + (f.type || "text") + '"' + (f.type === "email" ? ' autocapitalize="none" autocorrect="off" inputmode="email"' : "") + ' placeholder="' + esc(f.ph || "") + '" value="' + esc(v) + '">';
      }
      h += '</div>';
    }
    return h;
  }

  /* Earlier versions made up a manuscript number and DOI for real projects. */
  function withoutInventedIds(rec) {
    var out = {}, k;
    for (k in rec) if (Object.prototype.hasOwnProperty.call(rec, k)) out[k] = rec[k];
    if (!out.subIdTyped && /^MS-2026-(\d{5}|RMD)$/.test(String(out.subId || ""))) out.subId = "";
    if (/^10\.1000\/rmd\./.test(String(out.doi || ""))) out.doi = "";
    return out;
  }

  function renderReady(container) {
    var startScreen = currentScreen;
    var store = SMD.store;
    var proj = store && store.getActiveProject ? store.getActiveProject() : null;
    if (!proj) {
      container.innerHTML = '<div class="rmd-p2-screen"><div class="rmd-card"><p>No project selected.</p><button type="button" class="rmd-btn rmd-btn-primary" data-rmd-action="projects">Back to projects</button></div></div>';
      return;
    }
    if (!SMD.api) {
      container.innerHTML = '<div class="rmd-p2-screen">' + errHtml({ message: "The research API is not available." }) + '</div>';
      return;
    }
    container.innerHTML = '<div class="rmd-p2-screen">' + loadingHtml("Checking what is ready") + '</div>';
    var base = "/v1/projects/" + encodeURIComponent(proj.serverId || proj.id);
    var t = (proj.studyType || "").toLowerCase();
    var gid = checklistFor(proj, "publication");
    if (G.SMD_RESEARCH_CHECKLIST && typeof G.SMD_RESEARCH_CHECKLIST.chooseChecklistId === "function") {
      var prefGid = preferredChecklist(proj.serverId || proj.id) || preferredChecklist(proj.id);
      var tutGid = "";
      if (proj.tutorial && SMD.tutorial && SMD.tutorial.exampleByKey) {
        var tutEx = SMD.tutorial.exampleByKey(proj.tutorialKey || (SMD.tutorial.keyForStudyType && SMD.tutorial.keyForStudyType(proj.studyType)));
        if (tutEx && tutEx.checklistId) tutGid = tutEx.checklistId;
      }
      gid = G.SMD_RESEARCH_CHECKLIST.chooseChecklistId(null, proj, prefGid, tutGid, checklistFor) || gid;
    }
    function softFail(err) {
      var f = friendlyError(err);
      if (f.action === "signin" || f.action === "save-or-back" || f.action === "back" || (err && (err.code === "network" || (err.status || 0) >= 500))) throw err;
      return null;
    }
    var thesisRec = null;
    try {
      if (typeof localStorage !== "undefined") {
        var allTh = JSON.parse(localStorage.getItem("smd_rmd_thesis_v1") || "{}");
        thesisRec = allTh[proj.serverId || proj.id] || allTh[proj.id] || null;
      }
    } catch (e) {}
    var readyStudyKey = studyKey(proj);
    var isPrimaryObs = isObservationalDesign(proj) || t.indexOf("master chart") >= 0 || t.indexOf("masterchart") >= 0 || t.indexOf("survey") >= 0;
    var defaultJournalId = (readyStudyKey === "case-report" || readyStudyKey === "case-series") ? "jpgm" : (isPrimaryObs ? "bmj_open" : "jama");
    var targetJournal = proj.targetJournal || proj.journalId || proj.journal || (thesisRec && thesisRec.journal && (thesisRec.journal.id || (thesisRec.journal.custom ? "custom" : "default"))) || defaultJournalId;
    var targetJournalName = proj.targetJournalName || proj.journalName || (thesisRec && thesisRec.journal && (thesisRec.journal.shortName || thesisRec.journal.name)) || "";
    /* Wait for any in-flight thesis section save before checking word count and
     * format rules, then fetch the manuscript before format-check (Live BUG-09). */
    var waitThesis = (G.SMD_RESEARCH_THESIS && typeof G.SMD_RESEARCH_THESIS.pendingSave === "function")
      ? G.SMD_RESEARCH_THESIS.pendingSave()
      : Promise.resolve();
    var readyDone = false;
    var readyTimer = setTimeout(function () {
      if (readyDone) return;
      readyDone = true;
      if (startScreen === "ready" && currentScreen !== "ready") return;
      if (container && (!container.isConnected && root)) {
        var lb = root.querySelector("#rmdScreenBody");
        if (lb) container = lb;
      }
      if (!container) return;
      container.innerHTML =
        '<section class="rmd-card" role="alert" data-rmd-ready-timeout="1">' +
        '<h3>Submission check timed out</h3>' +
        '<p>Checking your manuscript, ethics, and checklist took too long. Check your connection and try again, or open any step directly.</p>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">' +
        '<button type="button" class="rmd-btn rmd-btn-primary" data-rmd-go="ready">Retry</button>' +
        '<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-go="iec">Ethics</button>' +
        '<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-go="manuscript">Manuscript</button>' +
        '<button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-go="checklist">Checklist</button>' +
        '</div></section>';
      var goBtns = container.querySelectorAll("[data-rmd-go]");
      for (var ri = 0; ri < goBtns.length; ri++) {
        (function (b) {
          b.addEventListener("click", function () {
            var dest = b.getAttribute("data-rmd-go");
            if (!dest) return;
            if (SMD && typeof SMD.navigate === "function") {
              SMD.navigate(dest, {});
            } else {
              navigate(dest, {});
            }
          });
        })(goBtns[ri]);
      }
    }, 8000);
    waitThesis.then(function () {
      return SMD.api.request("GET", base + "/manuscript").catch(softFail);
    }).then(function (manRes) {
      var readIecRec = (G.RMDStore && typeof G.RMDStore.get === "function")
        ? G.RMDStore.get(proj.id, "iec", "iec").then(function (rec) {
            if (rec || !proj.serverId || proj.serverId === proj.id) return rec || null;
            return G.RMDStore.get(proj.serverId, "iec", "iec").catch(function () { return null; });
          }).catch(function () { return null; })
        : Promise.resolve(null);
      var readCtriRec = (G.RMDStore && typeof G.RMDStore.get === "function")
        ? G.RMDStore.get(proj.id, "ctri", "registration").then(function (rec) {
            if (rec || !proj.serverId || proj.serverId === proj.id) return rec || null;
            return G.RMDStore.get(proj.serverId, "ctri", "registration").catch(function () { return null; });
          }).catch(function () { return null; })
        : Promise.resolve(null);
      function readPhoneRec(kind, id) {
        if (!G.RMDStore || typeof G.RMDStore.get !== "function") return Promise.resolve(null);
        return G.RMDStore.get(proj.id, kind, id).then(function (rec) {
          if (rec || !proj.serverId || proj.serverId === proj.id) return rec || null;
          return G.RMDStore.get(proj.serverId, kind, id).catch(function () { return null; });
        }).catch(function () { return null; });
      }
      var reqs = [
        SMD.api.request("GET", base + "/checklist-snapshot").catch(softFail),
        SMD.api.request("GET", "/v1/checklists/" + gid).catch(function () { return null; }),
        SMD.api.request("GET", "/v1/journals").catch(function () { return null; }),
        SMD.api.request("GET", "/v1/journals?catalogue=1").catch(function () { return null; }),
        readIecRec,
        readCtriRec,
        readPhoneRec("masterchart", "chart"),
        /* Server view of patient consent, unresolved numbers and citations. */
        manRes && manRes.manuscript
          ? SMD.api.request("GET", base + "/manuscript/gates").catch(function (e) { return { failed: true, code: (e && e.code) || "" }; })
          : Promise.resolve(null),
        SMD.api.request("GET", base + "/runs?limit=50").catch(function () { return null; })
      ];
      if (manRes && manRes.manuscript) {
        reqs.push(SMD.api.request("GET", base + "/format-check?journal=" + encodeURIComponent(targetJournal)).catch(function () { return null; }));
      }
      return Promise.all(reqs).then(function (res) {
      if (readyDone) return;
      readyDone = true;
      try { clearTimeout(readyTimer); } catch (_rt) {}
      if (startScreen === "ready" && currentScreen !== "ready") return;
      if (container && typeof container.isConnected === "boolean" && !container.isConnected) {
        var liveBody = root ? root.querySelector("#rmdScreenBody") : null;
        if (!liveBody) return;
        container = liveBody;
      }
      var man = manRes && manRes.manuscript;
      var snap = res[0] && (res[0].snapshot || res[0]);
      var checklist = res[1] && (res[1].checklist || res[1]);
      var journalsSeed = res[2] || null;
      var journalsCat = res[3] || null;
      var iecRec = res[4] || null;
      var ctriRec = res[5] || null;
      var chartRec = res[6] || null;
      var serverGates = res[7] || null;
      var savedRuns = (res[8] && res[8].runs) || [];
      var formatCheck = res[9] || null;
      var mergedById = {};
      var mergedList = [];
      var catArr = (journalsCat && Array.isArray(journalsCat.journals)) ? journalsCat.journals : [];
      var seedArr = (journalsSeed && Array.isArray(journalsSeed.journals)) ? journalsSeed.journals : [];
      var jmi, jmo, jidKey;
      for (jmi = 0; jmi < seedArr.length; jmi++) {
        jmo = seedArr[jmi];
        if (!jmo || !jmo.id) continue;
        mergedById[jmo.id] = Object.assign({}, jmo);
      }
      for (jmi = 0; jmi < catArr.length; jmi++) {
        jmo = catArr[jmi];
        if (!jmo || !jmo.id) continue;
        jidKey = jmo.id;
        mergedById[jidKey] = Object.assign({}, mergedById[jidKey] || {}, jmo);
      }
      for (jidKey in mergedById) {
        if (Object.prototype.hasOwnProperty.call(mergedById, jidKey)) mergedList.push(mergedById[jidKey]);
      }
      var dedupByName = {};
      var dedupedList = [];
      for (jmi = 0; jmi < mergedList.length; jmi++) {
        jmo = mergedList[jmi];
        var jNameKey = String((jmo && (jmo.name || jmo.shortName || jmo.id)) || "").trim().toLowerCase().replace(/^the\s+/, "");
        if (!jNameKey) { dedupedList.push(jmo); continue; }
        if (!dedupByName[jNameKey]) {
          dedupByName[jNameKey] = jmo;
          dedupedList.push(jmo);
        } else {
          var prevJ = dedupByName[jNameKey];
          var curScore = (jmo.wordLimit != null ? 1 : 0) + (jmo.abstractLimit != null ? 1 : 0) + (jmo.openAccess != null ? 1 : 0) + (jmo.indexed ? 1 : 0);
          var prevScore = (prevJ.wordLimit != null ? 1 : 0) + (prevJ.abstractLimit != null ? 1 : 0) + (prevJ.openAccess != null ? 1 : 0) + (prevJ.indexed ? 1 : 0);
          if (curScore > prevScore) {
            var repIdx = dedupedList.indexOf(prevJ);
            if (repIdx >= 0) dedupedList[repIdx] = jmo;
            dedupByName[jNameKey] = jmo;
          }
        }
      }
      mergedList = dedupedList;
      mergedList.sort(function (a, b) {
        var an = String(a.name || a.id || ""), bn = String(b.name || b.id || "");
        return an < bn ? -1 : (an > bn ? 1 : 0);
      });
      var journalsRes = { journals: mergedList };
      var approved = !!man && (man.status === "approved" || man.status === "locked" || (man.approval && man.approval.status === "approved"));
      var counts = null;
      if (G.SMD_RESEARCH_CHECKLIST && checklist && snap) {
        try { counts = G.SMD_RESEARCH_CHECKLIST.fill(checklist, snap).counts; } catch (e) { counts = null; }
      }
      /* One source of truth: the persisted checklist approval wins; otherwise
       * the snapshot fill counts decide, unless format-check reports 0%
       * persisted checklist items on the server. */
      var checklistApproved = !!snapshotChecklistApproval(snap, gid);
      var fcList = (formatCheck && Array.isArray(formatCheck.checks)) ? formatCheck.checks : [];
      var fcChecklistFail = false;
      for (var fci = 0; fci < fcList.length; fci++) {
        if (fcList[fci] && fcList[fci].check === "reporting_checklist" && fcList[fci].status === "fail") {
          fcChecklistFail = true;
          break;
        }
      }
      var checklistDone = checklistApproved || (!fcChecklistFail && counts ? (counts.missing === 0 && counts.partial === 0) : false);
      var typeKey = studyKey(proj);
      var isReview = t.indexOf("thesis") >= 0
        ? gid === "prisma2020"
        : (!isPrimaryObs && typeKey !== "case-report" && typeKey !== "case-series" && typeKey !== "case-control" && typeKey !== "rct" && typeKey !== "cohort");
      var flowDone = !isReview || !!(snap && snap.prisma && snap.prisma.studiesIncluded > 0);
      var checklistAllFilled = !!(counts && counts.missing === 0 && counts.partial === 0);
      var iecStatus = String((iecRec && iecRec.status) || "none").toLowerCase();
      var iecRef = String((iecRec && iecRec.reference) || "").replace(/^\s+|\s+$/g, "");
      /* The worked example uses an obviously fake practice number on purpose. */
      var iecJunkRef = !proj.tutorial && !!iecRef && (SMD.isJunkIecRef ? SMD.isJunkIecRef(iecRef) : (/(.)\1{4,}/.test(iecRef) || /^(.)\1{2,}$/i.test(iecRef) || /^(?:(?:test|demo|sample|example|placeholder|none|nil|na|n\/a|tbd|pending|unknown|later|temp|dummy|fake|todo|asdf|qwerty|xxx+|0+|12345|123456|abcde)(?:[\s_\/-].*)?|(?:xyz|abc)[\s_-]*\d*)$/i.test(iecRef) || /[\/_\s-]0{3,}$/.test(iecRef) || iecRef.length < 4));
      var iecBlankWhenApproved = (iecStatus === "approved" && !iecRef);
      var iecCleared = (iecStatus === "approved" || iecStatus === "waiver") && !iecJunkRef && !iecBlankWhenApproved;
      var iecMismatch = (iecStatus === "none" && iecRef.length > 0);
      var needsIecGate = !isReview && (typeKey !== "case-report" || iecMismatch || iecJunkRef);
      // Prerequisite order: Ethics -> CTRI -> SR PRISMA counts -> Checklist -> Manuscript approval
      var items = [];
      if (needsIecGate) {
        items.push({
          done: iecCleared,
          yes: iecStatus === "waiver" ? "Ethics waiver is recorded." : "Ethics committee approval is recorded.",
          no: iecMismatch
            ? "Ethics status is \"Not submitted\" while an approval reference is filled. Clear the reference or select Approved / Waiver granted."
            : (iecJunkRef
              ? ("Ethics reference (\"" + iecRef + "\") looks like a placeholder or repeated-character entry. Enter your real IEC letter number on the Ethics step before submitting.")
              : (iecBlankWhenApproved
                ? "Ethics status is Approved, but the approval reference number is blank. Enter your real IEC letter number on the Ethics step."
                : "Ethics committee approval or waiver is not recorded yet.")),
          screen: "iec"
        });
      }
      if (typeKey === "rct") {
        var ctriRawNum = String((ctriRec && (ctriRec.ctriNumber || ctriRec.number)) || "").trim().toUpperCase();
        var ctriIsRef = /^REF\/\d{4}\/\d{2}\/\d{6}$/.test(ctriRawNum);
        var ctriFormatOk = /^CTRI\/\d{4}\/\d{2}\/\d{6}$/.test(ctriRawNum);
        var ctriStatus = String((ctriRec && ctriRec.status) || "").toLowerCase();
        var ctriDone = ctriFormatOk && ctriStatus === "registered";
        items.push({
          done: ctriDone,
          yes: "Trial registration (CTRI) is recorded (" + ctriRawNum + ").",
          no: ctriIsRef
            ? "CTRI number is a submission reference (" + ctriRawNum + "), not your final registration number. Update it on the CTRI step."
            : (ctriRawNum && !ctriFormatOk
              ? "CTRI registration number (\"" + ctriRawNum + "\") does not match CTRI/YYYY/MM/XXXXXX. Check it on the CTRI step."
              : "Trial registration (CTRI) is not recorded yet. ICMJE journals require prospective registration before enrolment."),
          screen: "ctri"
        });
      }
      if (isReview) items.push({ done: flowDone, yes: "The study flow counts are filled in.", no: "The study flow counts are still empty.", screen: "prisma" });
      items.push({ done: checklistDone, yes: "The reporting checklist is complete.", no: (!fcChecklistFail && checklistAllFilled && !checklistApproved ? "All reporting checklist items are filled. Tap Approve on the Checklist tab." : "Some reporting checklist items are still missing."), screen: "checklist" });
      items.push({ done: approved, yes: "The manuscript is approved by a clinician.", no: "The manuscript still needs clinician approval.", screen: "manuscript" });
      var subPackKey = "smd_rmd_subpack_v1_" + (proj.serverId || proj.id);
      var subPack = readSubmitDetails(subPackKey);
      var isCaseProj = typeKey === "case-report" || typeKey === "case-series";
      var submitFields = submitFieldsFor(isReview, isCaseProj);
      var manScreen = SMD.screens && SMD.screens.manuscript;
      var paperRecords = {
        iec: iecRec, chart: chartRec, runs: savedRuns, registration: ctriRec,
        consent: isCaseProj && serverGates && serverGates.code !== "publication_consent_required" && !serverGates.failed ? { date: "server" } : null
      };
      if (!proj.tutorial) {
        if (isCaseProj) {
          var consentOk = !!paperRecords.consent;
          items.splice(needsIecGate ? 1 : 0, 0, {
            done: consentOk,
            yes: "Patient consent for publication is confirmed.",
            no: !man ? "Patient consent is checked after the manuscript is saved." : (serverGates && serverGates.failed && serverGates.code !== "publication_consent_required"
              ? "Could not check patient consent. Check your connection, then reopen Submit."
              : "Patient consent for publication is not confirmed yet."),
            screen: man ? "pubconsent" : "manuscript"
          });
        }
        var detailGaps = submitDetailGaps(subPack, submitFields);
        items.push({
          done: !detailGaps.length,
          yes: "Author details and statements are filled in.",
          no: "Still to fill in below: " + detailGaps.join(", ") + ".",
          screen: "details"
        });
        /* The same strict check the manuscript screen runs, with every answer
         * already given on other steps. Repeats of the rows above are left out. */
        if (man) {
          var paperRes = manScreen && typeof manScreen._evaluateForSubmit === "function" ? manScreen._evaluateForSubmit(man, proj, paperRecords) : null;
          var paperRed = [];
          var seenAbove = /^(missing_ethics_approval|study_ethics_or_data_missing|missing_patient_consent|missing_real_authors|missing_affiliations|missing_corresponding_email)$/;
          var paperAll = (paperRes && paperRes.red) || [];
          for (var pri = 0; pri < paperAll.length; pri++) if (!seenAbove.test(String(paperAll[pri].code || ""))) paperRed.push(paperAll[pri]);
          var numbersBad = serverGates && serverGates.gatesPassed === false;
          var partsMissing = manScreen && typeof manScreen._missingPaperParts === "function" ? manScreen._missingPaperParts(man, proj) : [];
          items.push({
            done: !!paperRes && !partsMissing.length && !paperRed.length && !numbersBad && !(serverGates && serverGates.failed && serverGates.code !== "publication_consent_required"),
            yes: "The paper check passed: numbers, citations and wording agree.",
            no: partsMissing.length ? ("The paper still needs: " + partsMissing.join(", ") + ".") : paperRed.length ? ("Paper check: " + paperRed[0].message + (paperRed.length > 1 ? " (" + (paperRed.length - 1) + " more in Manuscript)" : ""))
              : (numbersBad ? "Paper check: some numbers or citations in the manuscript are not linked to your data or references."
                : "The paper check could not finish. Reopen Submit to try again."),
            screen: "manuscript"
          });
        }
      }
      var allDone = true;
      var missingCount = 0;
      var firstMissing = "";
      var rowsHtml = "";
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it.done) { allDone = false; missingCount++; if (!firstMissing) firstMissing = it.screen; }
        rowsHtml += '<li><span class="rmd-badge ' + (it.done ? 'rmd-badge-soft' : 'rmd-badge-pill') + '">' + (it.done ? "Done" : "Missing") + '</span><span>' + esc(it.done ? it.yes : it.no) + '</span></li>';
      }
      var readyHeading = allDone
        ? "Ready to submit"
        : ("Not ready yet - " + missingCount + (missingCount === 1 ? " thing missing" : " things missing"));
      var h = '<div class="rmd-p2-screen rmd-ready-screen"><div class="rmd-card">';
      h += '<h3 data-rmd-ready-heading="1">' + esc(readyHeading) + '</h3>';
      h += '<ul class="rmd-ready-list">';
      h += rowsHtml;
      h += '</ul>';
      h += '<p class="rmd-help-eg">ResearchMD prepares your files. You upload them on the journal site.</p>';
      if (allDone) {
        h += '<button type="button" class="rmd-btn rmd-btn-primary" data-rmd-ready="pack">Open the submission pack</button>';
      } else {
        var nextLabel = firstMissing === "iec" ? "Record ethics approval"
          : (firstMissing === "ctri" ? "Record CTRI registration"
          : (firstMissing === "prisma" ? "Fill in the study counts"
          : (firstMissing === "pubconsent" ? "Confirm patient consent"
          : (firstMissing === "details" ? "Fill in author details"
          : (firstMissing === "checklist" ? "Finish the checklist"
          : (approved ? "Open the manuscript" : "Get the manuscript approved"))))));
        h += '<button type="button" class="rmd-btn rmd-btn-primary" data-rmd-ready="' + esc(firstMissing) + '">' + esc(nextLabel) + '</button>';
        h += '<p class="rmd-field-hint" style="margin:6px 0 0;">You can do these in any order. The final files unlock when every line says Done.</p>';
      }
      h += '</div>';

      /* Feature B: Journal format check card */
      function journalTitle(jid) {
        var id = String(jid || "").toLowerCase();
        if (id === "jama") return "JAMA";
        if (id === "lancet") return "The Lancet";
        if (id === "bmj") return "The BMJ";
        if (id === "nejm") return "NEJM";
        if (id === "plos_one" || id === "plosone") return "PLOS ONE";
        if (id === "annals") return "Annals of Internal Medicine";
        if (id === "annals_internal_med") return "Annals of Internal Medicine";
        if (id === "ijmr") return "Indian Journal of Medical Research";
        if (id === "ijccm") return "IJCCM";
        if (id === "japi") return "JAPI";
        if (id === "nmji") return "National Medical Journal of India";
        if (id === "default") return "General Indian medical journal format";
        return jid ? jid.toUpperCase() : "Target Journal";
      }

      var FORMAT_CHECK_LABELS = {
        word_count: "Manuscript word count (total length of article body text)",
        total_word_count: "Manuscript word count (total length of article body text)",
        abstract_word_count: "Abstract word count (summary length)",
        abstract_structure: "Abstract structure (standard IMRaD headings in summary)",
        title_length: "Title length (character and word count of the headline)",
        tables_figures: "Tables and figures limit (number of displays and illustrations)",
        tables_figures_count: "Tables and figures limit (number of displays and illustrations)",
        reference_count: "Reference count (number of cited sources)",
        reference_style: "Reference style consistency (Vancouver numbered vs author-year citation format)",
        run_tokens: "Analysis token resolution (all computed statistical figures verified)",
        tokens_resolved: "Analysis token resolution (all computed statistical figures verified)",
        citation_matching: "Citation matching (all in-text citations appear in reference list)",
        citation_bidirectional: "Citation matching (all in-text citations appear in reference list)",
        keywords: "Keywords (3 to 6 index terms for medical databases)",
        keywords_count: "Keywords (3 to 6 index terms for medical databases)",
        required_sections: "Required sections (IMRaD and ethical declarations present)",
        declarations: "Declarations (ethics, funding, conflicts, data availability statements)",
        checklist_completion: "Reporting checklist completion (adherence to publication guideline)",
        reporting_checklist: "Reporting checklist completion (adherence to publication guideline)",
        reporting_checklist_completion: "Reporting checklist completion (adherence to publication guideline)"
      };

      function formatCheckLabel(checkKey) {
        if (FORMAT_CHECK_LABELS[checkKey]) return FORMAT_CHECK_LABELS[checkKey];
        var words = String(checkKey || "").replace(/[_-]+/g, " ");
        var cap = words.charAt(0).toUpperCase() + words.slice(1);
        return cap + " (journal requirement verification)";
      }

      var checks = (formatCheck && formatCheck.checks) || [];
      var formatJournalName = (formatCheck && formatCheck.journalName) || targetJournalName || journalTitle(targetJournal);
      if (formatCheck && checks) {
        h += '<div class="rmd-card rmd-format-check-card" style="margin-top:14px;" data-rmd="format-check-card">';
        h += '<div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px;">';
        h += '<h3 style="margin:0;">Journal format check (is it ready for ' + esc(formatJournalName) + '?)</h3>';
        h += '<span class="rmd-badge rmd-badge-pill" style="white-space:nowrap;">' + checks.length + ' checks</span>';
        h += '</div>';
        h += '<p class="rmd-muted" style="margin:4px 0 0;font-size:13px;">Deterministic checks against author guidelines, limits, and declarations. No tokens spent.</p>';

        if (!checks.length) {
          h += '<p class="rmd-muted" style="margin-top:8px;">No checks returned for this journal.</p>';
        } else {
          h += '<ul class="rmd-format-check-list">';
          for (var c = 0; c < checks.length; c++) {
            var item = checks[c];
            var stVal = item.status || "warn";
            var iconSvg = "";
            if (stVal === "pass") {
              iconSvg = '<span class="rmd-format-check-icon rmd-format-check-icon-pass" aria-label="Pass"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#42CDB5" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg></span>';
            } else if (stVal === "fail") {
              iconSvg = '<span class="rmd-format-check-icon rmd-format-check-icon-fail" aria-label="Fail"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg></span>';
            } else {
              iconSvg = '<span class="rmd-format-check-icon rmd-format-check-icon-warn" aria-label="Warning"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#eab308" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg></span>';
            }
            h += '<li class="rmd-format-check-item">';
            h += '  <div class="rmd-format-check-left">';
            h += '    ' + iconSvg;
            h += '    <div class="rmd-format-check-text">';
            h += '      <span class="rmd-format-check-label">' + esc(item.label || formatCheckLabel(item.check)) + '</span>';
            h += '      <span class="rmd-format-check-detail">' + esc(item.detail || "") + '</span>';
            h += '    </div>';
            h += '  </div>';
            h += '  <div class="rmd-format-check-action">';
            h += '    <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm rmd-format-fix-btn" data-rmd-fix-sec="' + esc(item.sectionId || item.section || '') + '" data-rmd-format-fix="' + esc(item.sectionId || item.section || '') + '" data-rmd-check="' + esc(item.check || '') + '">Fix</button>';
            h += '  </div>';
            h += '</li>';
          }
          h += '</ul>';
        }
        h += '</div>';
      }

      /* Submission & Publication milestone card (real projects & tutorials) */
      var pubRec = (SMD.tutorial && SMD.tutorial.getPubStatus) ? SMD.tutorial.getPubStatus(proj.id) : null;
      if (pubRec && !proj.tutorial) pubRec = withoutInventedIds(pubRec);
      var pubStage = (pubRec && pubRec.status) || "draft";
      var catJournals = (journalsRes && Array.isArray(journalsRes.journals)) ? journalsRes.journals : [];
      var isCaseType = (readyStudyKey === "case-report" || readyStudyKey === "case-series");
      var filteredJournals = [];
      for (var cji = 0; cji < catJournals.length; cji++) {
        var cj = catJournals[cji];
        if (!cj || !cj.id) continue;
        if (isCaseType && Array.isArray(cj.articleTypes)) {
          var acceptsCase = false;
          for (var ati = 0; ati < cj.articleTypes.length; ati++) {
            if (/case\s*report/i.test(String(cj.articleTypes[ati] || ""))) { acceptsCase = true; break; }
          }
          if (!acceptsCase) continue;
        }
        filteredJournals.push(cj);
      }
      if (!filteredJournals.length) filteredJournals = catJournals;
      var selectedJObj = null;
      for (var sji = 0; sji < catJournals.length; sji++) {
        if (catJournals[sji] && catJournals[sji].id === targetJournal) { selectedJObj = catJournals[sji]; break; }
      }
      var selJournal = (pubRec && pubRec.journal) || (selectedJObj && selectedJObj.name) || targetJournalName || (formatCheck && formatCheck.journalName) || journalTitle(targetJournal);

      /* Submission package: author details stay editable; only the final files wait. */
      var spDis = allDone ? '' : ' disabled';
      h += '<div class="rmd-card" style="margin-top:14px;" data-rmd="submission-pack-card" data-rmd-sp-locked="' + (allDone ? '0' : '1') + '">';
      h += '  <h3 style="margin:0;">Submission package (files journals ask for)</h3>';
      h += '  <p class="rmd-muted" style="margin:4px 0 8px;font-size:13px;">' + (proj.tutorial
        ? 'This is a practice project, so there is no package to send. In your own project, one ZIP file with every document appears here.'
        : allDone
        ? 'Everything is ready. Download one ZIP file with your paper, title page, cover letter, statements and checklist.'
        : 'Fill these in any time; they save as you type. The files unlock when the list above is all Done.') + '</p>';
      h += submitFieldsHtml(submitFields, subPack);
      if (allDone && !proj.tutorial) h += '  <button type="button" class="rmd-btn rmd-btn-primary rmd-sp-zip" data-rmd="sp-zip">Download submission package (.zip)</button>';
      h += '  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">';
      h += '    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="sp-save">Save details</button>';
      h += '    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="sp-cover-dl"' + spDis + '>Download Cover Letter (.txt)</button>';
      h += '    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="sp-title-dl"' + spDis + '>Download Title Page &amp; COI (.txt)</button>';
      h += '    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="sp-go-man"' + spDis + '>Word file (.docx)</button>';
      h += '    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="sp-go-pdf"' + spDis + '>PDF file (.pdf)</button>';
      h += '    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="sp-go-chk"' + spDis + '>Checklist (.csv)</button>';
      h += '  </div>';
      h += '  <div id="rmdSpPreview" role="status" aria-live="polite" class="rmd-muted" style="margin-top:8px;font-size:12.5px;">' + (allDone ? '' : 'Files unlock when every line in the list above says Done.') + '</div>';
      h += '</div>';

      h += '<div class="rmd-card rmd-pub-card" data-rmd="submission-tracker">';
      h += '  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">';
      h += '    <h3 style="margin:0;">Submission &amp; Publication</h3>';
      h += '    <span class="rmd-badge ' + (pubStage === "published" ? "rmd-badge-soft" : "rmd-badge-pill") + '">' + (pubStage === "published" ? "Published" : (pubStage === "submitted" ? "Submitted · Under Review" : (allDone ? "Ready to Submit" : "Draft"))) + '</span>';
      h += '  </div>';
      if (pubStage === "published") {
        h += '  <div class="rmd-banner rmd-banner-info" style="margin-top:10px;" role="status"><strong>Published in ' + esc(selJournal) + '.</strong> DOI: ' + esc(pubRec.doi || (proj.tutorial ? "10.1000/rmd.2026" : "not recorded yet")) + '</div>';
        h += '  <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">';
        h += '    <button type="button" class="rmd-btn rmd-btn-primary" data-rmd="celebrate-again">View Publication Celebration</button>';
        h += '    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="to-start-own">Start my own real paper</button>';
        h += '  </div>';
      } else if (pubStage === "submitted") {
        h += '  <p class="rmd-muted" style="margin-top:8px;">Submitted to <strong>' + esc(selJournal) + '</strong>. ' + (proj.tutorial ? 'Practice reference: ' + esc(pubRec.subId || "MS-2026-RMD") : 'Manuscript number: ' + esc(pubRec.subId || "not recorded")) + '. Waiting for the journal\'s decision.</p>';
        if (!proj.tutorial) {
          h += '  <div class="rmd-field"><label for="rmd_pub_subid">Manuscript number from the journal</label><input id="rmd_pub_subid" type="text" autocomplete="off" value="' + esc(pubRec.subId || "") + '"></div>';
          h += '  <div class="rmd-field"><label for="rmd_pub_doi">DOI, once the journal gives you one</label><input id="rmd_pub_doi" type="text" autocomplete="off" autocapitalize="none" placeholder="10." value="' + esc(pubRec.doi || "") + '"></div>';
          h += '  <p id="rmdPubMsg" class="rmd-field-hint" role="status" aria-live="polite" style="margin:0;"></p>';
        }
        h += '  <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">';
        h += '    <button type="button" class="rmd-btn rmd-btn-primary" data-rmd="publish-paper">' + (proj.tutorial ? "Simulate Peer Review Acceptance &amp; Publish" : "The journal accepted it") + '</button>';
        h += '  </div>';
      } else {
        h += '  <p class="rmd-muted" style="margin-top:6px;">' + (proj.tutorial ? 'Confirm your target journal and submit your verified manuscript pack.' : 'Choose your journal, then upload the package on its website. ResearchMD does not send anything to the journal.') + '</p>';
        h += '  <div class="rmd-field" style="margin-top:8px;">';
        h += '    <label for="rmd_sub_journal">Target Journal</label>';
        h += '    <select id="rmd_sub_journal">';
        if (filteredJournals.length) {
          var hasTargetInFiltered = false;
          for (var hti = 0; hti < filteredJournals.length; hti++) {
            if (filteredJournals[hti] && filteredJournals[hti].id === targetJournal) { hasTargetInFiltered = true; break; }
          }
          if (!hasTargetInFiltered && targetJournal) {
            filteredJournals.unshift({ id: targetJournal, name: selJournal });
          }
          for (var jfi = 0; jfi < filteredJournals.length; jfi++) {
            var fj = filteredJournals[jfi];
            var fjId = fj.id;
            var fjLabel = fj.name || fj.shortName || fjId;
            h += '<option value="' + esc(fjId) + '"' + (targetJournal === fjId ? ' selected' : '') + '>' + esc(fjLabel) + '</option>';
          }
        } else {
          var jOpts = isCaseType
            ? [["jpgm", "Journal of Postgraduate Medicine (JPGM)"], ["ijmr", "Indian Journal of Medical Research"], ["japi", "Journal of The Association of Physicians of India (JAPI)"], ["ijccm", "Indian Journal of Critical Care Medicine (IJCCM)"], ["bmj", "The BMJ"], ["plos_one", "PLOS ONE"]]
            : [["jama", "JAMA"], ["lancet", "The Lancet"], ["bmj", "The BMJ"], ["nejm", "NEJM"], ["plos_one", "PLOS ONE"], ["ijmr", "Indian Journal of Medical Research"]];
          for (var ji = 0; ji < jOpts.length; ji++) {
            h += '<option value="' + esc(jOpts[ji][0]) + '"' + (targetJournal === jOpts[ji][0] ? ' selected' : '') + '>' + esc(jOpts[ji][1]) + '</option>';
          }
        }
        h += '    </select>';
        if (selectedJObj) {
          var jMeta = [];
          var mainLim = (selectedJObj.wordLimits && selectedJObj.wordLimits.main) || selectedJObj.wordLimit;
          var absLim = (selectedJObj.wordLimits && selectedJObj.wordLimits.abstract) || selectedJObj.abstractWordLimit;
          if (selectedJObj.indexedPubMed) jMeta.push("PubMed-indexed");
          if (selectedJObj.noFee === true) jMeta.push("No publication fee");
          else if (selectedJObj.apcNote) jMeta.push(selectedJObj.apcNote);
          if (mainLim) jMeta.push("Main limit: " + mainLim + " words");
          if (absLim) jMeta.push("Abstract limit: " + absLim + " words");
          if (selectedJObj.referenceStyle) jMeta.push("Refs: " + selectedJObj.referenceStyle);
          if (jMeta.length) h += '<p class="rmd-muted" style="margin:4px 0 0;font-size:12px;">' + esc(jMeta.join(" · ")) + '</p>';
        }
        h += '  </div>';
        h += '  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">';
        h += '    <button type="button" class="rmd-btn rmd-btn-primary" data-rmd="submit-paper"' + (!allDone ? ' disabled' : '') + '>' + (proj.tutorial ? 'Confirm &amp; Submit Paper' : 'I uploaded it to the journal') + '</button>';
        if (!allDone) h += '<span class="rmd-field-hint" style="margin:0;">Unlocks when every line in the list above says Done.</span>';
        h += '  </div>';
      }
      h += '</div>';

      h += '</div>';
      container.innerHTML = h;
      var btn = container.querySelector("[data-rmd-ready]");
      if (btn) {
        btn.onclick = function () {
          var dest = this.getAttribute("data-rmd-ready");
          if (dest === "pack") {
            var zipBtn = container.querySelector('[data-rmd="sp-zip"]');
            if (!zipBtn) zipBtn = container.querySelector('[data-rmd="submit-paper"]');
            if (zipBtn) { zipBtn.scrollIntoView({ block: "center" }); zipBtn.focus(); }
            return;
          }
          if (dest !== "details") { navigate(dest, {}); return; }
          var gap = container.querySelector('[data-rmd-sp-gap="1"] input, [data-rmd-sp-gap="1"] select, [data-rmd-sp-gap="1"] textarea');
          if (gap) { gap.scrollIntoView({ block: "center" }); gap.focus(); }
        };
      }
      var jSelEl = container.querySelector("#rmd_sub_journal");
      if (jSelEl) {
        jSelEl.onchange = function () {
          var nextId = jSelEl.value || defaultJournalId;
          var nextName = (jSelEl.options && jSelEl.selectedIndex >= 0) ? jSelEl.options[jSelEl.selectedIndex].text : nextId;
          if (SMD.store && SMD.store.updateProject) {
            SMD.store.updateProject(proj.id, { targetJournal: nextId, targetJournalName: nextName });
          }
          renderReady(container);
        };
      }
      function readSubPackInputs() {
        for (var fi = 0; fi < submitFields.length; fi++) {
          var fEl = container.querySelector("#rmd_sp_" + submitFields[fi].id);
          if (fEl) subPack[submitFields[fi].key] = fEl.type === "checkbox" ? (fEl.checked ? "yes" : "") : String(fEl.value || "").replace(/^\s+|\s+$/g, "");
        }
        try { localStorage.setItem(subPackKey, JSON.stringify(subPack)); } catch (e) {}
        return subPack;
      }
      function say(msg) { var pv = container.querySelector("#rmdSpPreview"); if (pv) pv.textContent = msg; }
      var spCard = container.querySelector('[data-rmd="submission-pack-card"]');
      if (spCard) {
        spCard.addEventListener("input", readSubPackInputs);
        spCard.addEventListener("click", function (ev) {
          var sug = ev.target && ev.target.closest ? ev.target.closest("[data-rmd-sp-use]") : null;
          if (!sug) return;
          var into = container.querySelector("#rmd_sp_" + sug.getAttribute("data-rmd-sp-use"));
          if (!into) return;
          into.value = sug.getAttribute("data-rmd-sp-text");
          readSubPackInputs();
          into.focus();
        });
      }
      var spZip = container.querySelector('[data-rmd="sp-zip"]');
      if (spZip) {
        spZip.onclick = function () {
          var d = readSubPackInputs();
          if (submitDetailGaps(d, submitFields).length) { renderReady(container); return; }
          spZip.disabled = true;
          say("Preparing your files...");
          var csv = "";
          try { csv = localStorage.getItem("smd_rmd_checklist_csv_v1_" + (proj.serverId || proj.id)) || ""; } catch (eCsv) {}
          if (!csv) csv = (G.SMD_RESEARCH_CHECKLIST && checklist && snap) ? G.SMD_RESEARCH_CHECKLIST.toCsv(G.SMD_RESEARCH_CHECKLIST.fill(checklist, snap)) : "";
          manScreen._buildSubmissionZip(man, proj, paperRecords, { details: d, journal: selJournal, checklistCsv: csv, ethics: buildCoverEthicsArg(iecRec, iecStatus, iecRef) }).then(function (pkg) {
            return SMD.p2.downloadBytes(pkg.filename, pkg.bytes, "application/zip", pkg.filename);
          }).then(function (res) {
            spZip.disabled = false;
            say(res && res.cancelled ? "Not saved yet. Tap the button again to save the ZIP." : "Package ready. Upload the files on the journal's website.");
          }, function (e) {
            spZip.disabled = false;
            say(friendlyError(e).message);
          });
        };
      }
      function dlTextFile(filename, content) {
        try {
          var blob = new Blob([content], { type: "text/plain;charset=utf-8" });
          saveFile(filename, blob, filename);
        } catch (e) {}
      }
      var spSaveBtn = container.querySelector('[data-rmd="sp-save"]');
      if (spSaveBtn) {
        spSaveBtn.onclick = function () {
          readSubPackInputs();
          renderReady(container);
        };
      }
      var spCovBtn = container.querySelector('[data-rmd="sp-cover-dl"]');
      if (spCovBtn) {
        spCovBtn.onclick = function () {
          if (!allDone) return;
          var d = readSubPackInputs();
          var SUB = G.SMD_RESEARCH_SUBMISSION;
          var today = new Date().toISOString().slice(0, 10);
          var ethicsArg = buildCoverEthicsArg(iecRec, iecStatus, iecRef);
          var declRes = SUB && SUB.declarations ? SUB.declarations({
            funding: d.funding, conflicts: d.conflicts,
            ethics: ethicsArg,
            dataAvailability: d.dataAvailability, aiUse: d.aiUse
          }) : { text: "" };
          var letter = SUB && SUB.coverLetter ? SUB.coverLetter({
            title: (man && man.title) || proj.title,
            journal: selJournal,
            date: today,
            editor: "Editor-in-Chief",
            summary: "We submit this manuscript for consideration as a " + (proj.studyType || "research article") + ".",
            studyType: proj.studyType || "",
            authors: d.authors || "[Author names]",
            corresponding: d.corresponding || "[Corresponding email]",
            declarations: declRes.text
          }) : { body: "" };
          dlTextFile("cover-letter.txt", letter.body || "");
          var pv = container.querySelector("#rmdSpPreview");
          if (pv) pv.textContent = "Cover letter prepared for " + selJournal + ".";
        };
      }
      var spTitleBtn = container.querySelector('[data-rmd="sp-title-dl"]');
      if (spTitleBtn) {
        spTitleBtn.onclick = function () {
          if (!allDone) return;
          var d = readSubPackInputs();
          var lines = [
            "TITLE PAGE & DECLARATIONS",
            "Target Journal: " + selJournal,
            "Title: " + ((man && man.title) || proj.title || ""),
            "Article Type: " + (proj.studyType || ""),
            "Authors: " + (d.authors || "[Author names]"),
            "Affiliations: " + (d.affiliations || "[Department and Institution]"),
            "Corresponding Author: " + (d.corresponding || "[Email]"),
            "",
            "DECLARATIONS (ICMJE / COI / CRediT / AI-USE)",
            "Author Contributions (CRediT): " + (d.credit || "[Insert CRediT roles]"),
            "Funding: " + d.funding,
            "Competing Interests (ICMJE COI): " + d.conflicts,
            "Data Availability: " + d.dataAvailability,
            "AI-Use Disclosure: " + d.aiUse
          ];
          dlTextFile("title-page-declarations.txt", lines.join("\n"));
          var pv = container.querySelector("#rmdSpPreview");
          if (pv) pv.textContent = "Title page and declarations file prepared.";
        };
      }
      var spGoMan = container.querySelector('[data-rmd="sp-go-man"]');
      if (spGoMan) spGoMan.onclick = function () { if (!allDone) return; navigate("manuscript", {}); };
      var spGoPdf = container.querySelector('[data-rmd="sp-go-pdf"]');
      if (spGoPdf) spGoPdf.onclick = function () {
        if (!allDone) return;
        if (SMD.screens && SMD.screens.manuscript && typeof SMD.screens.manuscript._exportPdf === "function") {
          navigate("manuscript", {});
          setTimeout(function () {
            var body = D.getElementById("rmdScreenBody");
            if (body) SMD.screens.manuscript._exportPdf(body);
          }, 500);
        } else {
          navigate("manuscript", {});
        }
      };
      var spGoChk = container.querySelector('[data-rmd="sp-go-chk"]');
      if (spGoChk) spGoChk.onclick = function () { if (!allDone) return; navigate("checklist", {}); };

      var subIdEl = container.querySelector("#rmd_pub_subid");
      if (subIdEl) subIdEl.onchange = function () {
        var cur = SMD.tutorial.getPubStatus(proj.id) || {};
        cur.subId = String(this.value || "").replace(/^\s+|\s+$/g, "");
        cur.subIdTyped = true;
        SMD.tutorial.setPubStatus(proj.id, cur);
      };
      var subBtn = container.querySelector('[data-rmd="submit-paper"]');
      if (subBtn) {
        subBtn.onclick = function () {
          var jEl = container.querySelector("#rmd_sub_journal");
          var jName = (jEl && jEl.options && jEl.selectedIndex >= 0) ? jEl.options[jEl.selectedIndex].text : ((jEl && jEl.value) || selJournal || "JAMA");
          var rec = {
            status: "submitted",
            journal: jName,
            subId: proj.tutorial ? "MS-2026-" + String(Date.now()).slice(-5) : "",
            submittedAt: Date.now()
          };
          if (SMD.tutorial && SMD.tutorial.setPubStatus) SMD.tutorial.setPubStatus(proj.id, rec);
          renderReady(container);
        };
      }
      var pubBtn = container.querySelector('[data-rmd="publish-paper"]');
      if (pubBtn) {
        pubBtn.onclick = function () {
          var idEl = container.querySelector("#rmd_pub_subid");
          var doiEl = container.querySelector("#rmd_pub_doi");
          var realDoi = doiEl ? String(doiEl.value || "").replace(/^\s+|\s+$/g, "").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "") : "";
          if (realDoi && !/^10\.\d{4,9}\/\S+$/.test(realDoi)) {
            var pm = container.querySelector("#rmdPubMsg");
            if (pm) pm.textContent = "Check the DOI. It starts with 10. and has a slash, for example 10.1136/bmj.n71. Leave it blank if you do not have one yet.";
            return;
          }
          var curRec = (SMD.tutorial && SMD.tutorial.getPubStatus && SMD.tutorial.getPubStatus(proj.id)) || {};
          var keySlug = proj.tutorialKey || studyKey(proj) || "study";
          var nextRec = {
            status: "published",
            journal: curRec.journal || selJournal || "JAMA",
            subId: proj.tutorial ? (curRec.subId || ("MS-2026-" + String(Date.now()).slice(-5))) : (idEl ? String(idEl.value || "").replace(/^\s+|\s+$/g, "") : ""),
            subIdTyped: !proj.tutorial,
            submittedAt: curRec.submittedAt || Date.now(),
            publishedAt: Date.now(),
            doi: proj.tutorial ? "10.1000/rmd." + keySlug + ".2026" : realDoi
          };
          if (SMD.tutorial && SMD.tutorial.setPubStatus) SMD.tutorial.setPubStatus(proj.id, nextRec);
          renderReady(container);
          if (SMD.tutorial && SMD.tutorial.showCelebration) SMD.tutorial.showCelebration(proj, nextRec);
        };
      }
      var celeBtn = container.querySelector('[data-rmd="celebrate-again"]');
      if (celeBtn) {
        celeBtn.onclick = function () {
          if (SMD.tutorial && SMD.tutorial.showCelebration) SMD.tutorial.showCelebration(proj, pubRec);
        };
      }
      var ownBtn = container.querySelector('[data-rmd="to-start-own"]');
      if (ownBtn) {
        ownBtn.onclick = function () {
          navigate("start", { studyKey: proj.tutorialKey || "" });
        };
      }
      var fixBtns = container.querySelectorAll("[data-rmd-format-fix]");
      for (var fb = 0; fb < fixBtns.length; fb++) {
        fixBtns[fb].onclick = function () {
          var sec = this.getAttribute("data-rmd-format-fix");
          var chk = this.getAttribute("data-rmd-check");
          if (sec === "checklist" || chk === "checklist_completion") {
            navigate("checklist", {});
          } else if (sec === "prisma") {
            navigate("prisma", {});
          } else if (chk === "tables_figures") {
            var activeP = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
            var sKey = studyKey(activeP);
            if (sKey === "rct") {
              navigate("consort", {});
            } else if (isObservationalDesign(activeP)) {
              navigate("strobe", {});
            } else if (!sKey && ((activeP && activeP.studyType) || "").toLowerCase().indexOf("master") < 0 && ((activeP && activeP.studyType) || "").toLowerCase().indexOf("thesis") < 0) {
              navigate("prisma", {});
            } else {
              navigate("manuscript", {});
            }
          } else {
            var targetSec = sec || (chk === "abstract_word_count" || chk === "abstract_structure" ? "abstract" : (chk === "run_tokens" ? "results" : "introduction"));
            navigate("manuscript", { sectionId: targetSec });
          }
        };
      }
      });
    }).catch(function (err) {
      /* The real reason stays on screen; the slow-network card must not replace it. */
      if (readyDone) return;
      readyDone = true;
      clearTimeout(readyTimer);
      if (currentScreen !== startScreen) return;
      container.innerHTML = '<div class="rmd-p2-screen">' + errHtml(err) + '</div>';
    });
  }

  SMD.screens = SMD.screens || {};
  SMD.screens.ready = { render: renderReady };

  function navigate(screenName, params, isBack) {
    if (screenName === "projects" || screenName === "start" || screenName === "gap") {
      if (screenName === "projects") navStack = [];
      moreOpen = false;
      featureQuery = "";
    } else if (!isBack && currentScreen && currentScreen !== screenName) {
      navStack.push({ screen: currentScreen, params: {} });
    }
    currentScreen = screenName;
    var activeForNav = (SMD.store && SMD.store.getActiveProject) ? SMD.store.getActiveProject() : null;
    if (activeForNav && activeForNav.id) saveResumeScreen(activeForNav.id, screenName);
    if (ADVANCED_SCREENS[screenName] || (screenName === "strobe" && isObservationalDesign(activeForNav))) moreOpen = true;
    renderShell();

    var body = root.querySelector("#rmdScreenBody");
    if (!body) return;

    var proj = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
    renderHelp(screenName, proj);
    if (SERVER_SCREENS[screenName] && localOnly(proj)) {
      body.innerHTML = practiceCardHtml(proj);
      return;
    }

    var screen = SMD.screens && SMD.screens[screenName];
    if (body.classList) {
      body.classList.remove("rmd-screen-enter");
      void body.offsetWidth;
      body.classList.add("rmd-screen-enter");
    }
    if (screen && screen.render) {
      screen.render(body, params);
    } else if (SMD.screens && SMD.screens.projects) {
      SMD.screens.projects.render(body, params);
    }
    if (SMD.tutorial && SMD.tutorial.renderBar) {
      SMD.tutorial.renderBar(root, screenName, proj);
    }
  }

  function onKeyDown(e) {
    if (e.key === "Escape" || e.keyCode === 27) {
      if (root && root.querySelector("dialog[open], .rmd-modal-backdrop")) return;
      close();
    }
  }

  var isDraining = false;
  function drainQueue() {
    if (isDraining) return Promise.resolve(0);
    var store = SMD.store;
    if (!store) return Promise.resolve(0);
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return Promise.resolve(0);
    }
    var queue = store.cleanQueue ? store.cleanQueue() : store.getQueue();
    if (!queue || !queue.length) {
      if (store.setSyncState && store.getState().syncState !== "conflict") {
        store.setSyncState("synced");
      }
      return Promise.resolve(0);
    }
    if (!SMD.api || !SMD.api.request) {
      return Promise.resolve(0);
    }

    lastSendAttempt = Date.now();
    isDraining = true;
    var drainedCount = 0;

    function processNext(index) {
      if (index >= queue.length) {
        isDraining = false;
        var remaining = store.getQueue();
        if (remaining.length === 0 && store.getState().syncState !== "conflict") {
          store.setSyncState("synced");
        }
        updateSyncBadge();
        if (root && root.querySelector("#rmdSyncSheetModal")) refreshSyncSheet();
        return Promise.resolve(drainedCount);
      }

      var item = queue[index];
      if (!item || !item.type) {
        if (item && item.id) store.removeQueueItem(item.id);
        return processNext(index + 1);
      }

      var sendPromise;
      if (item.type === "project_create") {
        sendPromise = SMD.api.request("POST", "/v1/projects", item.payload);
      } else if (item.type === "study_create") {
        var pid = item.payload && (item.payload.projectId || item.payload.pid);
        if (!pid || pid === "prj_bcg_1994") {
          store.removeQueueItem(item.id);
          return processNext(index + 1);
        }
        sendPromise = SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(pid) + "/studies", {
          label: item.payload.label || "",
          measure: item.payload.measure,
          inputs: item.payload.inputs,
          locator: item.payload.locator,
          quote: item.payload.quote || "",
          verified: !!item.payload.verified
        });
      } else if (item.type === "study_update" || item.type === "study_update_forced") {
        var spid = item.payload && (item.payload.projectId || item.payload.pid);
        var sid = item.payload && item.payload.id;
        if (!spid || !sid || spid === "prj_bcg_1994") {
          store.removeQueueItem(item.id);
          return processNext(index + 1);
        }
        sendPromise = SMD.api.request("PUT", "/v1/projects/" + encodeURIComponent(spid) + "/studies/" + encodeURIComponent(sid), item.payload);
      } else if (item.type === "run_create") {
        var rpid = item.payload && (item.payload.projectId || item.payload.pid);
        if (!rpid || rpid === "prj_bcg_1994") {
          store.removeQueueItem(item.id);
          return processNext(index + 1);
        }
        sendPromise = SMD.api.request("POST", "/v1/projects/" + encodeURIComponent(rpid) + "/runs", item.payload);
      } else {
        store.removeQueueItem(item.id);
        return processNext(index + 1);
      }

      return sendPromise.then(function () {
        store.removeQueueItem(item.id);
        delete failedItemMap[item.id];
        drainedCount++;
        return processNext(index + 1);
      }).catch(function (err) {
        var st = (err && err.status) || 0;
        if (!st && err && err.code && String(err.code).indexOf("http_") === 0) {
          st = parseInt(String(err.code).slice(5), 10) || 0;
        }
        // Drop items that fail with 4xx client errors (report them once)
        if (st >= 400 && st < 500) {
          console.warn("Dropping queued item after 4xx client rejection:", item.type, st);
          store.removeQueueItem(item.id);
          delete failedItemMap[item.id];
          return processNext(index + 1);
        }
        // Network or 5xx error: friendly message only (never raw code / HTTP status)
        var errMsg = (st === 0 || !st) ? "Check your connection and try again." : "Could not sync right now. We will retry automatically.";
        item.error = errMsg;
        failedItemMap[item.id] = errMsg;
        isDraining = false;
        updateSyncBadge();
        if (root && root.querySelector("#rmdSyncSheetModal")) refreshSyncSheet();
        return drainedCount;
      });
    }

    return processNext(0).catch(function () {
      isDraining = false;
      updateSyncBadge();
      if (root && root.querySelector("#rmdSyncSheetModal")) refreshSyncSheet();
      return drainedCount;
    });
  }

  SMD.drainQueue = drainQueue;
  if (SMD.store) SMD.store.drainQueue = drainQueue;

  if (typeof G !== "undefined" && G.addEventListener) {
    G.addEventListener("online", function () {
      drainQueue();
    });
  }

  var storeUnsub = null;

  function open(opts) {
    injectCSS();
    if (SMD.store) SMD.store.init();
    drainQueue();
    if (G.RMDStore && G.RMDStore.available) {
      G.RMDStore.available().then(function () {}, function () {});
    }

    if (opts && opts.projectId && SMD.store) {
      SMD.store.setActiveProject(opts.projectId);
      var actProj = SMD.store.getActiveProject ? SMD.store.getActiveProject() : SMD.store.getProject(opts.projectId);
      currentScreen = (!opts.resetToFirst && getResumeScreen(actProj)) || journeyFor(actProj)[0] || "studies";
    } else if (opts && opts.screen) {
      currentScreen = opts.screen;
    } else {
      var curProj = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
      currentScreen = (curProj && !curProj.practice) ? (getResumeScreen(curProj) || journeyFor(curProj)[0] || "studies") : "projects";
    }
    navStack = [];
    featureQuery = "";

    renderShell();
    if (root) {
      root.removeAttribute("hidden");
      scrollActiveTabsIntoView();
    }
    if (D.body) {
      D.body.classList.add("smd-research-open");
    }

    navigate(currentScreen, opts || {});
    if (D) D.addEventListener("keydown", onKeyDown);

    // Subscribe to store updates to keep sync badge and screen updated
    if (SMD.store && SMD.store.subscribe) {
      if (typeof storeUnsub === "function") storeUnsub();
      storeUnsub = SMD.store.subscribe(function (state) {
        var badge = root ? root.querySelector("#rmdSyncBadge") : null;
        var q = state.offlineQueue || [];
        if (badge && badge.parentNode) {
          badge.outerHTML = getSyncBadgeHtml(state.syncState, q.length, q);
          bindSyncBadgeEvent();
        }
        scheduleSyncCheck(q);
        if (root && root.querySelector("#rmdSyncSheetModal")) {
          refreshSyncSheet();
        }
        if (currentScreen === "studies" && root) {
          var body = root.querySelector("#rmdScreenBody");
          if (body && SMD.screens && SMD.screens.studies) {
            SMD.screens.studies.render(body);
          }
        }
      });
    }
  }

  function close() {
    stopElapsedClockTimer();
    if (root) {
      root.setAttribute("hidden", "true");
    }
    if (D.body) {
      D.body.classList.remove("smd-research-open");
    }
    if (D) D.removeEventListener("keydown", onKeyDown);
  }

  var SHELL = {
    version: "rmd1",
    on: on,
    open: open,
    close: close,
    navigate: navigate,
    refreshScreen: function () { navigate(currentScreen, {}, true); },
    friendlyError: friendlyError,
    icon: rmdIcon,
    iconBtn: rmdIconBtn,
    maikAskHtml: maikAskHtml,
    esc: esc,
    orbHtml: orbHtml,
    haptic: haptic,
    snakeOfferHtml: snakeOfferHtml,
    reconcileWaitSnakes: reconcileWaitSnakes,
    closeWaitSnakeSlot: closeWaitSnakeSlot,
    mountWaitSnake: mountWaitSnake,
    stopWaitSnake: stopWaitSnake,
    queryEuropePmcDirect: queryEuropePmcDirect,
    HELP: HELP,
    STEP_TIPS: STEP_TIPS,
    stepTipFor: stepTipFor,
    TAB_LABELS: TAB_LABELS,
    drainQueue: drainQueue,
    openSyncSheet: openSyncSheet,
    closeSyncSheet: closeSyncSheet,
    getSyncBadgeHtml: getSyncBadgeHtml,
    updateSyncBadge: updateSyncBadge,
    isObservationalDesign: isObservationalDesign,
    setStepBannerGateLock: setStepBannerGateLock,
    getResumeScreen: getResumeScreen
  };

  for (var k in SHELL) {
    SMD[k] = SHELL[k];
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = SMD;
  }

})(typeof window !== "undefined" ? window : globalThis);
