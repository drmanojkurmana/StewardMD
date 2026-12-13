/* rxchoice-ui.js — RxChoice™ panel: "Same Prescription. Smarter Price."
 *
 * window.SMD_RXCHOICE_UI = { open(ctx), available(), audit(), clearAudit() }
 *
 * This file does THREE things and nothing else:
 *   1. reads products from the ONE product truth - window.MEDAPI, the StewardMD Drug Database
 *      (offline-db.js routes the same calls to the on-device SQLite copy when the API is
 *      unreachable, with an identical record shape, so online and offline results are the same);
 *   2. hands those records to rxchoice-core.js, which decides eligibility, price and ranking;
 *   3. renders what the core returned and, ONLY when the doctor taps SELECT, writes the chosen
 *      product into that line's BRAND field.
 *
 * It never decides a match, never computes a price, never invents a product, and never touches the
 * drug, dose, frequency or duration the doctor wrote. DOCTOR PRESCRIBED is always the fourth card.
 * With smd_rxchoice off, nothing here is reachable: the prescription pad does not render the button.
 */
(function () {
  "use strict";
  if (window.SMD_RXCHOICE_UI && !window.SMD_RXCHOICE_UI.__lazyBoot) return;

  function F(k) { try { return !!(window.SMD_RXCHOICE_FLAGS && SMD_RXCHOICE_FLAGS.bool(k)); } catch (e) { return false; } }
  function available() { return F("smd_rxchoice") && !!window.SMD_RXCHOICE && !!window.MEDAPI; }
  function CORE() { return window.SMD_RXCHOICE; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function inr(v) { return v == null ? "" : "₹" + (Math.round(v * 100) / 100).toLocaleString("en-IN"); }
  function ico(n) { try { return (window.ICONS && ICONS.get) ? ICONS.get(n, "rxc-ico") : ""; } catch (e) { return ""; } }

  /* ---------------- audit trail (local, no PHI: products and prices only) ---------------- */
  var AUDIT_KEY = "smd_rxchoice_audit", AUDIT_CAP = 200;
  function audit() { try { return JSON.parse(localStorage.getItem(AUDIT_KEY) || "[]"); } catch (e) { return []; } }
  function logAudit(entry) {
    try {
      var a = audit(); a.push(entry);
      while (a.length > AUDIT_CAP) a.shift();
      localStorage.setItem(AUDIT_KEY, JSON.stringify(a));
    } catch (e) {}
  }
  function clearAudit() { try { localStorage.removeItem(AUDIT_KEY); } catch (e) {} }

  /* Phase C: the ONLY field a selection may change is the brand. This pure helper takes the
   * doctor's line object and the chosen option and returns a line with ONLY brand replaced;
   * drug, dose, frequency, duration and route are copied through untouched. Garbage in returns
   * its input (or null) rather than throwing. The DOM call sites set only the [data-f="brand"]
   * input for the same reason. */
  function applyBrandOnly(line, opt) {
    try {
      if (!line || !opt || !opt.brand) return (line == null ? null : line);
      var out = {};
      for (var k in line) if (Object.prototype.hasOwnProperty.call(line, k)) out[k] = line[k];
      out.brand = opt.brand;
      return out;
    } catch (e) { return (line == null ? null : line); }
  }

  /* Phase C: record one doctor decision. Builds the entry with the core's recordAuditEvent (the
   * spec section 14 shape: original + alternative products, category, reason, prices,
   * doctorApproved, timestamp) and appends it to the local audit trail. Returns the entry, or
   * null when there is nothing to record. Never throws. */
  function recordSelection(result, cat, meta) {
    try {
      var r = result || {};
      var opt = r[cat] || null;
      if (!opt) return null;
      var core = CORE();
      var build = (core && (core.recordAuditEvent || core.auditEntry)) || null;
      if (!build) return null;
      var entry = build({
        prescriptionId: (meta && meta.prescriptionId) || null,
        original: r.prescribed || null,
        alternative: opt,
        category: cat,
        reasonShown: (opt && opt.label) || (meta && meta.reasonShown) || null,
        doctorApproved: true,
        patientSelected: false
      });
      logAudit(entry);
      return entry;
    } catch (e) { return null; }
  }

  /* ---------------- styles ---------------- */
  function injectCSS() {
    if (document.getElementById("rxcCss")) return;
    var s = document.createElement("style"); s.id = "rxcCss";
    s.textContent =
      ".rxc-scrim{position:fixed;inset:0;background:rgba(0,0,0,.4);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);z-index:16200;opacity:0;transition:opacity .2s ease;pointer-events:none}.rxc-scrim.on{opacity:1;pointer-events:auto}" +
      ".rxc-sheet{position:fixed;left:50%;top:50%;transform:translate(-50%,-46%);width:min(620px,95vw);max-height:90vh;overflow:auto;background:#fff;color:#1d1d1f;border-radius:16px;z-index:16201;opacity:0;transition:all .2s cubic-bezier(0.16,1,0.3,1);pointer-events:none;box-shadow:0 24px 48px rgba(0,0,0,.16),0 2px 6px rgba(0,0,0,.04);border:1px solid rgba(0,0,0,.08)}.rxc-sheet.on{opacity:1;transform:translate(-50%,-50%);pointer-events:auto}" +
      ".rxc-wrap{padding:18px 20px 24px;font:400 13px -apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display',system-ui,sans-serif}" +
      ".rxc-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.rxc-ttl{font:600 18px -apple-system,BlinkMacSystemFont,'SF Pro Display',system-ui,sans-serif;letter-spacing:-.015em;color:#1d1d1f}.rxc-sub{font:400 12px -apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui;color:#86868b;margin-top:2px}.rxc-x{border:0;background:transparent;font-size:20px;line-height:1;cursor:pointer;color:#86868b;border-radius:50%;padding:4px;transition:color .15s}.rxc-x:hover{color:#1d1d1f}" +
      ".rxc-note{font:400 11.5px/1.5 -apple-system,BlinkMacSystemFont,system-ui;color:#1d1d1f;background:rgba(0,113,227,.06);border-radius:10px;padding:8px 12px;margin:12px 0;border:1px solid rgba(0,113,227,.12)}" +
      ".rxc-h2{font:600 13.5px -apple-system,BlinkMacSystemFont,system-ui;margin:16px 0 2px;color:#1d1d1f;letter-spacing:-.01em}.rxc-h2sub{font:400 11px -apple-system,BlinkMacSystemFont,system-ui;color:#86868b;margin-bottom:8px}" +
      ".rxc-drug{border-top:1px solid #e5e5ea;padding-top:12px;margin-top:14px}.rxc-drug:first-of-type{border-top:0;margin-top:6px}" +
      ".rxc-drugnm{font:600 14px -apple-system,BlinkMacSystemFont,system-ui;color:#1d1d1f}.rxc-drugrx{font:400 11.5px -apple-system,BlinkMacSystemFont,system-ui;color:#86868b;margin:2px 0 8px}" +
      ".rxc-cards{display:grid;gap:8px;grid-template-columns:minmax(0,1fr)}@media(min-width:560px){.rxc-cards{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}" +
      ".rxc-card{border:1px solid rgba(0,0,0,.08);border-radius:12px;padding:11px 12px;display:flex;flex-direction:column;gap:2px;background:#fff;transition:all .15s ease}" +
      ".rxc-card.rec{border:1px solid rgba(0,113,227,.35);background:#fafcff}.rxc-card.orig{border-style:dashed;border-color:#d1d1d6}.rxc-card.sel{box-shadow:0 0 0 1.5px #0071e3,0 3px 12px rgba(0,113,227,.12);border-color:#0071e3}" +
      ".rxc-cat{font:600 9.5px -apple-system,BlinkMacSystemFont,system-ui;letter-spacing:.05em;text-transform:uppercase;color:#0071e3}.rxc-card.orig .rxc-cat{color:#8e8e93}" +
      ".rxc-lab{font:500 10px -apple-system,BlinkMacSystemFont,system-ui;letter-spacing:.02em;color:#86868b}" +
      ".rxc-br{font:600 13.5px -apple-system,BlinkMacSystemFont,system-ui;color:#1d1d1f;margin-top:3px}.rxc-mf{font:400 11px -apple-system,BlinkMacSystemFont,system-ui;color:#86868b;min-height:15px}" +
      ".rxc-cost{font:600 14.5px -apple-system,BlinkMacSystemFont,system-ui;color:#1d1d1f;margin-top:4px}.rxc-cost small{font:400 10px -apple-system,BlinkMacSystemFont,system-ui;color:#86868b;display:block;margin-top:1px}" +
      ".rxc-nocost{font:400 11px -apple-system,BlinkMacSystemFont,system-ui;color:#b45309;margin-top:4px}" +
      ".rxc-btn{margin-top:8px;border:0;border-radius:999px;padding:6px 14px;font:600 11.5px -apple-system,BlinkMacSystemFont,system-ui;cursor:pointer;background:#f2f2f7;color:#1d1d1f;transition:all .15s ease}.rxc-card.rec .rxc-btn{background:#0071e3;color:#fff}.rxc-btn.done{background:#0071e3;color:#fff}" +
      ".rxc-empty{font:400 12px/1.5 -apple-system,BlinkMacSystemFont,system-ui;color:#1d1d1f;background:#fbf5eb;border:1px solid rgba(217,119,6,.2);border-radius:10px;padding:9px 12px}" +
      ".rxc-tot{margin-top:16px;border-top:1px solid #e5e5ea;padding-top:10px}.rxc-totrow{display:flex;justify-content:space-between;font:500 12.5px -apple-system,BlinkMacSystemFont,system-ui;padding:3px 0;color:#1d1d1f}.rxc-totrow b{font-weight:600}.rxc-save{font:600 12.5px -apple-system,BlinkMacSystemFont,system-ui;color:#34c759;margin-top:4px}" +
      ".rxc-foot{margin-top:14px;font:400 10px/1.55 -apple-system,BlinkMacSystemFont,system-ui;color:#86868b}" +
      ".rxc-ico{width:13px;height:13px;vertical-align:-2px;fill:none;stroke:currentColor;stroke-width:1.8}" +
      ".rxc-load{font:500 12px -apple-system,BlinkMacSystemFont,system-ui;color:#86868b;padding:16px 2px}" +
      ".rxc-inline-tray{margin-top:10px;border-top:1px solid rgba(0,0,0,.06);padding-top:10px;width:100%;order:100;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','SF Pro Display',system-ui,sans-serif}" +
      ".rxc-itray-header{display:flex;align-items:center;gap:8px;margin-bottom:8px}" +
      ".rxc-itray-pill{font:600 10px -apple-system,BlinkMacSystemFont,system-ui;color:#0071e3;background:rgba(0,113,227,.08);padding:2px 8px;border-radius:999px;letter-spacing:.03em;text-transform:uppercase}" +
      ".rxc-itray-sub{font:400 11px -apple-system,BlinkMacSystemFont,system-ui;color:#86868b}" +
      ".rxc-icards{display:grid;gap:8px;grid-template-columns:repeat(4,minmax(0,1fr))}" +
      "@media(max-width:640px){.rxc-icards{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px}}" +
      ".rxc-icard{border:1px solid rgba(0,0,0,.08);border-radius:12px;padding:10px;background:#fff;display:flex;flex-direction:column;justify-content:space-between;cursor:pointer;transition:all .18s cubic-bezier(0.16,1,0.3,1);box-shadow:0 1px 2px rgba(0,0,0,.02)}" +
      ".rxc-icard:hover{border-color:rgba(0,113,227,.3);box-shadow:0 3px 10px rgba(0,0,0,.05);transform:translateY(-1px)}" +
      ".rxc-icard.rec{border:1px solid rgba(0,113,227,.28);background:#fafcff}" +
      ".rxc-icard.sel{border-color:#0071e3!important;box-shadow:0 0 0 1.5px #0071e3,0 3px 12px rgba(0,113,227,.12);background:#fbfdff}" +
      ".rxc-icard.orig{border-style:dashed;border-color:#d1d1d6}" +
      ".rxc-icat-pill{display:flex;align-items:center;gap:5px;font:600 9.5px -apple-system,BlinkMacSystemFont,system-ui;text-transform:uppercase;letter-spacing:.04em;color:#636366}" +
      ".rxc-idot{width:6px;height:6px;border-radius:50%;display:inline-block;flex-shrink:0}" +
      ".dot-generic{background:#34c759}.dot-balanced{background:#0071e3}.dot-premium{background:#af52de}.dot-prescribed{background:#8e8e93}" +
      ".rxc-icomp{font:400 10px -apple-system,BlinkMacSystemFont,system-ui;color:#86868b;margin-top:3px;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".rxc-ibrand{font:600 12.5px -apple-system,BlinkMacSystemFont,system-ui;color:#1d1d1f;margin-top:2px;line-height:1.3}" +
      ".rxc-icard.generic .rxc-ibrand{color:#1d1d1f}.rxc-icard.balanced .rxc-ibrand{color:#0071e3}.rxc-icard.premium .rxc-ibrand{color:#1d1d1f}.rxc-icard.prescribed .rxc-ibrand{color:#1d1d1f}" +
      ".rxc-imfg{font:400 10px -apple-system,BlinkMacSystemFont,system-ui;color:#86868b;margin-top:1px;min-height:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".rxc-iprice{font:600 12.5px -apple-system,BlinkMacSystemFont,system-ui;color:#1d1d1f;margin-top:5px}" +
      ".rxc-iprice small{font:400 9.5px -apple-system,BlinkMacSystemFont,system-ui;color:#86868b;margin-left:3px}" +
      ".rxc-ibtn{margin-top:6px;border:1px solid rgba(0,0,0,.04);border-radius:999px;padding:3.5px 8px;font:500 10.5px -apple-system,BlinkMacSystemFont,system-ui;cursor:pointer;text-align:center;background:#f2f2f7;color:#1d1d1f;transition:all .15s ease}" +
      ".rxc-ibtn:hover{background:#e5e5ea}" +
      ".rxc-icard.sel .rxc-ibtn{background:#0071e3;color:#fff;font-weight:600;border-color:transparent;box-shadow:0 1px 3px rgba(0,113,227,.25)}" +
      ".rxc-icard.rec:not(.sel) .rxc-ibtn{background:rgba(0,113,227,.08);color:#0071e3;border-color:transparent}" +
      ".rxc-inote{font:400 11px/1.4 -apple-system,BlinkMacSystemFont,system-ui;color:#636366;background:#f2f2f7;padding:6px 9px;border-radius:8px;margin-top:4px}" +
      ".rxc-str-btns{display:flex;flex-direction:column;gap:6px;margin-top:6px}" +
      ".rxc-str-btn{min-height:44px;border:1px solid rgba(0,113,227,.35);background:#fafcff;color:#1d1d1f;border-radius:10px;padding:8px 12px;text-align:left;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:10px}" +
      ".rxc-str-btn:focus-visible{outline:2px solid #0071e3;outline-offset:2px}" +
      ".rxc-str-lab{font:600 12.5px -apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui}" +
      ".rxc-str-sub{font:400 11px -apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui;color:#86868b;white-space:nowrap}";
    document.head.appendChild(s);
  }

  var scrim, sheet;
  function ensureEls() {
    injectCSS();
    if (!scrim) { scrim = document.createElement("div"); scrim.className = "rxc-scrim"; scrim.addEventListener("click", close); document.body.appendChild(scrim); }
    if (!sheet) { sheet = document.createElement("div"); sheet.className = "rxc-sheet"; sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-label", "RxChoice"); document.body.appendChild(sheet); }
  }
  function paint(html) { ensureEls(); sheet.innerHTML = '<div class="rxc-wrap">' + html + "</div>"; scrim.classList.add("on"); sheet.classList.add("on"); }
  function close() { if (sheet) sheet.classList.remove("on"); if (scrim) scrim.classList.remove("on"); }

  /* ---------------- database access: MEDAPI only, one product truth ---------------- */

  /* Typo-tolerant brand/medicine resolver:
   * Normalizes punctuation, dosage tokens, and form suffixes so queries like
   * "Augmentin-625", "Augmentin 625 Duo", "Augmentin625" resolve seamlessly to the
   * database record and its therapeutic equivalents. */
  function normalizeBrand(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[-_/,+]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* Resolve the doctor's BRAND text to the database record they actually prescribed. The brand-name
   * endpoint is the same one the Drugs Database and the Rx brand picker use. An exact name match wins
   * over a prefix, which wins over a substring; the molecule must also match the typed drug when the
   * drug resolves to a composition, so "Augmentin" on a Paracetamol line never silently wins. */
  function resolvePrescribed(line) {
    var brand = String((line && line.brand) || "").trim();
    if (!brand) return Promise.resolve(null);
    var cleanBrand = normalizeBrand(brand);
    var hyphenated = cleanBrand.replace(/\s+/g, "-");

    // 1. Direct search with raw brand text and hyphenated variant (e.g. "Montair LC" and "Montair-LC")
    var searches = [MEDAPI.searchBrands(brand, 24)];
    if (hyphenated !== cleanBrand && hyphenated !== brand.toLowerCase()) {
      searches.push(MEDAPI.searchBrands(hyphenated, 24));
    }

    return Promise.all(searches).then(function (results) {
      var rows = [];
      var seenIds = {};
      results.forEach(function (d) {
        var list = (d && d.results) || [];
        list.forEach(function (r) {
          if (r && r.id != null && !seenIds[r.id]) {
            seenIds[r.id] = true;
            rows.push(r);
          }
        });
      });
      if (!rows.length && cleanBrand !== brand.toLowerCase() && cleanBrand !== hyphenated) {
        // 2. Normalized search without punctuation/delimiters
        return MEDAPI.searchBrands(cleanBrand, 24).then(function (d2) {
          return (d2 && d2.results) || [];
        });
      }
      return rows;
    }).then(function (rows) {
      if (!rows.length) {
        // 3. Primary brand stem search (strip dosage & form tokens)
        var stem = cleanBrand.replace(/\b(tablet|tab|cap|capsule|syrup|suspension|drops|\d+\s*(?:mg|ml|mcg|g)?)\b/gi, "").trim();
        if (stem && stem.length >= 3 && stem !== cleanBrand) {
          return MEDAPI.searchBrands(stem, 24).then(function (d3) {
            return (d3 && d3.results) || [];
          });
        }
      }
      return rows;
    }).then(function (rows) {
      if (!rows.length && line.drug) {
        // 5. Search within molecule composition if brand-search did not hit
        return MEDAPI.composition(line.drug, "price_desc", "all", 100, 0).then(function (c) {
          var cb = (c && c.brands) || [];
          var compName = (c && c.composition) || line.drug;
          return cb.map(function (b) {
            return {
              id: b.id,
              brand: b.brand,
              manufacturer: b.manufacturer,
              mrp: b.mrp,
              form: b.form,
              pack: b.pack || b.form,
              composition: b.composition || compName,
              discontinued: b.discontinued
            };
          });
        });
      }
      return rows;
    }).then(function (rows) {
      if (!rows.length) return null;
      var q = cleanBrand;
      var lineDrug = normalizeBrand(line.drug || "");

      function isCompositionMatch(candComp, drugStr) {
        if (!candComp || !drugStr) return true;
        var core = CORE();
        if (core && core.compositionKey) {
          var ckCand = core.compositionKey(candComp);
          var ckLine = core.compositionKey(drugStr);
          if (ckCand && ckLine) {
            if (ckCand === ckLine) return true;
            var partsCand = ckCand.split("+").filter(Boolean);
            var partsLine = ckLine.split("+").filter(Boolean);
            if (partsCand.length === partsLine.length && partsCand.every(function (p) { return partsLine.indexOf(p) >= 0; })) return true;
            return false;
          }
        }
        var c = normalizeBrand(candComp);
        var l = normalizeBrand(drugStr);
        return c === l || c.indexOf(l) >= 0 || l.indexOf(c) >= 0;
      }

      if (lineDrug) {
        var compMatching = rows.filter(function (r) {
          return !r.composition || isCompositionMatch(r.composition, line.drug);
        });
        if (compMatching.length) {
          rows = compMatching;
        } else {
          return null;
        }
      }

      var brandMatches = function (r) {
        var b = normalizeBrand(r.brand);
        var stem = cleanBrand.replace(/\b(tablet|tab|cap|capsule|syrup|suspension|drops|\d+\s*(?:mg|ml|mcg|g)?)\b/gi, "").trim();
        var bStem = b.replace(/\b(tablet|tab|cap|capsule|syrup|suspension|drops|\d+\s*(?:mg|ml|mcg|g)?)\b/gi, "").trim();
        if (b === q || b.indexOf(q) === 0 || q.indexOf(b) === 0) return true;
        if (stem && stem.length >= 3 && (b.indexOf(stem) === 0 || bStem.indexOf(stem) === 0 || stem.indexOf(bStem) === 0)) return true;
        return false;
      };

      var brandMatchedRows = rows.filter(brandMatches);
      if (!brandMatchedRows.length) return null;
      rows = brandMatchedRows;

      rows = rows.filter(function (r) { return r && r.brand && !r.discontinued; })
        .concat(rows.filter(function (r) { return r && r.brand && r.discontinued; }));

      var score = function (r) {
        var b = normalizeBrand(r.brand);
        var s = 10;
        if (b === q) s = 0;
        else if (b.indexOf(q + " ") === 0 || b.indexOf(q) === 0) s = 1;
        else if (b.indexOf(" " + q + " ") >= 0 || b.indexOf(q) >= 0) s = 2;
        else s = 3;

        // Prioritize hits matching the prescribed generic/composition
        if (lineDrug && r.composition) {
          var core = CORE();
          if (core && core.compositionKey(r.composition) === core.compositionKey(lineDrug)) s -= 3;
          else {
            var c = normalizeBrand(r.composition);
            if (c.indexOf(lineDrug) >= 0 || lineDrug.indexOf(c) >= 0) s -= 1;
          }
        }

        // Form prioritization: prefer oral solids (tablet/capsule) unless liquid/injection is explicit
        var form = normalizeBrand(r.form || "");
        var isLiquid = /syrup|suspension|liquid|solution|drops/.test(form);
        var isInjection = /injection|infusion|vial|ampoule/.test(form);
        var lineRequestsLiquid = /syrup|suspension|liquid|solution|drops|ml\b/i.test((line.brand || "") + " " + (line.drug || "") + " " + (line.dose || ""));
        var lineRequestsInjection = /injection|infusion|iv\b|im\b/i.test((line.brand || "") + " " + (line.drug || "") + " " + (line.dose || ""));

        if (!lineRequestsLiquid && isLiquid) s += 4;
        if (lineRequestsLiquid && isLiquid) s -= 2;
        if (lineRequestsLiquid && (form === "tablet" || form === "capsule")) s += 4;
        if (!lineRequestsInjection && isInjection) s += 5;
        if (lineRequestsInjection && isInjection) s -= 2;
        if (!lineRequestsLiquid && !lineRequestsInjection && (form === "tablet" || form === "capsule")) s -= 1;

        // Pediatric penalization if line does not mention pediatric
        var isPediatric = /\b(kid|pediatric|paediatric|junior|baby|infant)\b/i.test(r.brand || "");
        var lineIsPediatric = /\b(kid|pediatric|paediatric|junior|baby|infant)\b/i.test((line.brand || "") + " " + (line.drug || ""));
        if (isPediatric && !lineIsPediatric) s += 4;
        if (!isPediatric && lineIsPediatric) s += 4;

        return s;
      };

      rows.sort(function (a, b) {
        return score(a) - score(b) || String(a.brand).length - String(b.brand).length;
      });
      return rows[0] || null;
    }).catch(function () { return null; });
  }

  /* Every product in the database sharing the prescribed product's composition. price_asc so the
   * cheapest arrive first even if the result is capped; the core re-ranks regardless. */
  function candidatesFor(comp) {
    if (!comp) return Promise.resolve([]);
    function fetchComp(name) {
      return MEDAPI.composition(name, "price_asc", "all", 300, 0);
    }
    return fetchComp(comp).then(function (c) {
      var list = (c && c.brands) || [];
      if (!list.length && comp.indexOf("+") > -1) {
        var alt = comp.split(/\s*\+\s*/).reverse().join(" + ");
        if (alt !== comp) return fetchComp(alt);
      }
      return c;
    }).then(function (c) {
      var list = (c && c.brands) || [];
      if (!list.length && /\([^)]*\)/.test(comp)) {
        var bare = comp.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
        if (bare && bare !== comp) {
          return fetchComp(bare).then(function (c2) {
            var l2 = (c2 && c2.brands) || [];
            if (!l2.length && bare.indexOf("+") > -1) {
              var alt2 = bare.split(/\s*\+\s*/).reverse().join(" + ");
              if (alt2 !== bare) return fetchComp(alt2);
            }
            return c2;
          });
        }
      }
      return c;
    }).then(function (c) {
      var list = (c && c.brands) || [];
      var compName = (c && c.composition) || comp;
      return list.map(function (b) {
        return {
          id: b.id,
          brand: b.brand,
          manufacturer: b.manufacturer,
          mrp: b.mrp,
          form: b.form,
          pack: b.pack || b.form,
          composition: b.composition || compName,
          discontinued: b.discontinued
        };
      });
    }).catch(function () { return []; });
  }

  /* Resolve a single prescription line (drug, brand, dose, freq, duration) into its 4-way choices.
   * opts.strengthKey is a strength the doctor tapped in the picker for this line (the core returns
   * needsStrength plus strengthGroups when the prescribed strength is not explicit, and the host
   * re-resolves with the tapped key). Without it, an unstated strength is never guessed. */
  function resolveLine(line, opts) {
    var strengthKey = (opts && opts.strengthKey) || null;
    if (!available()) return Promise.resolve(null);
    var brand = String((line && line.brand) || "").trim();
    var drug = String((line && line.drug) || "").trim();
    if (!brand && !drug) return Promise.resolve(null);

    var rxLine = {
      dose: String((line && line.dose) || "").trim(),
      freq: String((line && line.freq) || "").trim(),
      duration: String((line && line.duration) || "").trim()
    };

    if (!brand) {
      return candidatesFor(drug).then(function (cands) {
        if (!cands || !cands.length) {
          return {
            prescribed: { category: "prescribed", label: "Original Choice", brand: drug, manufacturer: "Generic Prescribed", composition: drug, courseCost: null, mrp: null },
            generic: null, balanced: null, premium: null, blocked: false, reason: "no_candidates_for_generic"
          };
        }
        var rx = {
          brand: drug + (rxLine.dose ? (" " + rxLine.dose) : ""),
          composition: drug,
          form: "tablet",
          mrp: null,
          manufacturer: "Generic Prescribed",
          dose: rxLine.dose,
          freq: rxLine.freq,
          duration: rxLine.duration
        };
        return CORE().choose(rx, cands, { strengthKey: strengthKey });
      }).catch(function () {
        return {
          prescribed: { category: "prescribed", label: "Original Choice", brand: drug, manufacturer: "Generic Prescribed", composition: drug, courseCost: null, mrp: null },
          generic: null, balanced: null, premium: null, blocked: false, reason: "no_brand"
        };
      });
    }

    return resolvePrescribed(line).then(function (rec) {
      if (!rec) {
        if (drug) {
          return candidatesFor(drug).then(function (cands) {
            if (!cands || !cands.length) {
              return {
                prescribed: { category: "prescribed", label: "Original Choice", brand: brand, manufacturer: "", composition: drug || "", courseCost: null, mrp: null },
                generic: null, balanced: null, premium: null, blocked: false, reason: "not_in_database"
              };
            }
            var combo = (brand + " " + drug + " " + rxLine.dose).toLowerCase();
            var form = "tablet";
            if (/syrup|suspension|liquid|solution|elixir|cough/i.test(combo)) form = "syrup";
            else if (/drop/i.test(combo)) form = "drops";
            else if (/injection|infusion|vial|ampoule/i.test(combo)) form = "injection";
            else if (/cream|ointment|gel|lotion/i.test(combo)) form = "topical";
            else if (/inhaler|rotacap|respules|puff/i.test(combo)) form = "inhaler";
            else if (/capsule|cap\b/i.test(combo)) form = "capsule";

            var rx = {
              brand: brand,
              composition: drug,
              form: form,
              pack: form,
              mrp: null,
              manufacturer: "Prescribed Brand",
              dose: rxLine.dose,
              freq: rxLine.freq,
              duration: rxLine.duration
            };
            return CORE().choose(rx, cands, { strengthKey: strengthKey });
          });
        }
        return {
          prescribed: { category: "prescribed", label: "Original Choice", brand: brand, manufacturer: "", composition: drug || "", courseCost: null, mrp: null },
          generic: null, balanced: null, premium: null, blocked: false, reason: "not_in_database"
        };
      }
      if (!rec.pack && rec.form) rec.pack = rec.form;
      return candidatesFor(rec.composition).then(function (cands) {
        var rx = {};
        for (var k in rec) if (Object.prototype.hasOwnProperty.call(rec, k)) rx[k] = rec[k];
        rx.dose = rxLine.dose; rx.freq = rxLine.freq; rx.duration = rxLine.duration;
        return CORE().choose(rx, cands, { strengthKey: strengthKey });
      });
    }).catch(function () {
      return {
        prescribed: { category: "prescribed", label: "Original Choice", brand: brand, manufacturer: "", composition: drug || "", courseCost: null, mrp: null },
        generic: null, balanced: null, premium: null, blocked: false, reason: "not_in_database"
      };
    });
  }

  /* One strength line for a card, provenance kept in the words. A picker-tapped strength says so,
   * because the doctor, not the record, established it. */
  function strengthLine(opt) {
    if (!opt || !opt.strengthKey) return "";
    var t = "Strength: " + (opt.strengthLabel || opt.strengthKey);
    if (opt.strengthProvenance === "doctor") t += " · picked by you";
    return t;
  }

  /* The strength picker: one 44px button per strength the alternatives establish themselves.
   * Tapping one re-resolves the line at that strength; nothing is auto-picked and no brand
   * changes on this tap. With no groups (no product states a strength) there is nothing honest
   * to offer, so the note says so and the prescription stands. */
  function strengthPickerHTML(result, tokenFor) {
    var groups = (result && result.strengthGroups) || [];
    var brandName = (result && result.prescribed && result.prescribed.brand) || "this brand";
    var h = '<div class="rxc-inote">The strength of ' + esc(brandName) + " is not stated. " +
      (groups.length
        ? "Tap the strength you prescribed to compare products at that strength."
        : "No product states a strength for this combination in the Drug Database, so no alternatives can be compared. Your prescription is unchanged.") +
      "</div>";
    if (!groups.length) return h;
    h += '<div class="rxc-str-btns" role="group" aria-label="Choose a strength">';
    groups.forEach(function (g, gi) {
      var sub = g.count + (g.count === 1 ? " product" : " products");
      if (F("smd_rxchoice_price") && g.minCourseCost != null) sub += " · from " + inr(g.minCourseCost) + " for this course";
      h += '<button type="button" class="rxc-str-btn" data-rxc-strength="' + esc(tokenFor(g.key, gi)) + '">' +
        '<span class="rxc-str-lab">' + esc(g.label) + '</span><span class="rxc-str-sub">' + esc(sub) + "</span></button>";
    });
    h += "</div>";
    return h;
  }

  /* Render the compact 4-way choice tray directly under an .rx-line on the prescription pad. */
  function renderInlineTray(container, result, currentBrand, onSelect, onStrengthPick) {
    if (!container) return;
    injectCSS();
    if (!result) { container.innerHTML = ""; return; }
    if (result.blocked) {
      container.innerHTML = '<div class="rxc-inline-tray">' +
        '<div class="rxc-itray-header"><span class="rxc-itray-pill">RxChoice™</span><span class="rxc-itray-sub">Same Prescription · Smarter Price</span></div>' +
        '<div class="rxc-inote">Not offered as a price choice. ' + esc(result.reason) + '. Prescribed medicine preserved.</div></div>';
      return;
    }
    if (result.needsStrength) {
      container.innerHTML = '<div class="rxc-inline-tray">' +
        '<div class="rxc-itray-header"><span class="rxc-itray-pill">RxChoice™</span><span class="rxc-itray-sub">Strength not stated for this brand</span></div>' +
        strengthPickerHTML(result, function (key, gi) { return String(gi); }) +
        '</div>';
      Array.prototype.forEach.call(container.querySelectorAll("[data-rxc-strength]"), function (el) {
        el.addEventListener("click", function (e) {
          e.preventDefault();
          var gi = parseInt(el.getAttribute("data-rxc-strength"), 10);
          var g = (result.strengthGroups || [])[gi];
          if (g && typeof onStrengthPick === "function") onStrengthPick(g.key, result);
        });
      });
      return;
    }
    if (!result.generic && result.reason === "no_course_quantity") {
      container.innerHTML = '<div class="rxc-inline-tray">' +
        '<div class="rxc-itray-header"><span class="rxc-itray-pill">RxChoice™</span><span class="rxc-itray-sub">Same Prescription · Smarter Price</span></div>' +
        '<div class="rxc-inote">Enter dose, frequency and duration to calculate course costs and compare 4 alternatives.</div></div>';
      return;
    }
    if (!result.generic) {
      var why = REASON_TEXT[result.reason] || REASON_TEXT.no_validated_alternatives;
      container.innerHTML = '<div class="rxc-inline-tray">' +
        '<div class="rxc-itray-header"><span class="rxc-itray-pill">RxChoice™</span><span class="rxc-itray-sub">Same Prescription · Smarter Price</span></div>' +
        '<div class="rxc-inote">' + esc(why) + '</div></div>';
      return;
    }

    var normCur = normalizeBrand(currentBrand);
    var isSel = function (opt) {
      if (!opt) return false;
      if (normCur && normalizeBrand(opt.brand) === normCur) return true;
      return false;
    };

    function card(opt, cat, label, dotCls, extraCls) {
      if (!opt) return "";
      var sel = isSel(opt);
      var isOrig = (cat === "prescribed");
      var sub = opt.packsRequired != null
        ? (opt.requiredUnits + " units · " + (opt.unitsPerPack != null ? ("pack of " + opt.unitsPerPack) : inr(opt.mrp)))
        : "";
      var costTxt = (F("smd_rxchoice_price") && opt.courseCost != null) ? inr(opt.courseCost) : inr(opt.mrp);
      var act = sel ? (isOrig ? "KEPT" : "SELECTED") : (isOrig ? "Keep" : "Select");

      return '<div class="rxc-icard ' + cat + (sel ? " sel" : "") + (extraCls ? " " + extraCls : "") + '" data-rxc-cat="' + cat + '">' +
        '<div>' +
          '<div class="rxc-icat-pill"><span class="rxc-idot ' + dotCls + '"></span>' + esc(label) + '</div>' +
          '<div class="rxc-icomp" title="' + esc(opt.composition || "") + '">' + esc(opt.composition || "") + '</div>' +
          '<div class="rxc-ibrand">' + esc(opt.brand || "-") + '</div>' +
          '<div class="rxc-imfg">' + esc(opt.manufacturer || "") + '</div>' +
          (strengthLine(opt) ? '<div class="rxc-imfg">' + esc(strengthLine(opt)) + '</div>' : '') +
        '</div>' +
        '<div>' +
          (costTxt ? ('<div class="rxc-iprice">' + costTxt + (sub ? '<small>(' + esc(sub) + ')</small>' : '') + '</div>') : '<div class="rxc-imfg">Price unavailable</div>') +
          '<button type="button" class="rxc-ibtn">' + act + '</button>' +
        '</div>' +
      '</div>';
    }

    var html = '<div class="rxc-inline-tray">' +
      '<div class="rxc-itray-header">' +
        '<span class="rxc-itray-pill">RxChoice™</span>' +
        '<span class="rxc-itray-sub">4 Ways to Fill This Medicine · Tap any card to set brand</span>' +
      '</div>' +
      '<div class="rxc-icards">' +
        card(result.generic, "generic", "Economy (Lowest Cost)", "dot-generic", "") +
        card(result.balanced, "balanced", "Best Value", "dot-balanced", "rec") +
        card(result.premium, "premium", "Top Branded", "dot-premium", "") +
        card(result.prescribed, "prescribed", "Doctor Prescribed", "dot-prescribed", "orig") +
      '</div>' +
    '</div>';

    container.innerHTML = html;

    Array.prototype.forEach.call(container.querySelectorAll(".rxc-icard"), function (el) {
      el.addEventListener("click", function (e) {
        e.preventDefault();
        var cat = el.getAttribute("data-rxc-cat");
        var opt = result[cat];
        if (opt && typeof onSelect === "function") {
          onSelect(cat, opt, result);
        }
      });
    });
  }

  /* ---------------- render ---------------- */

  var REASON_TEXT = {
    no_validated_alternatives: "No validated alternatives found. Your original prescription has been preserved.",
    no_course_quantity: "Dose, frequency and duration are needed to price a course. Fill them in on the prescription, then reopen RxChoice.",
    not_in_database: "This brand is not in the StewardMD Drug Database, so there is no product to compare it against. Your original prescription has been preserved.",
    no_brand: "Pick a brand on this line first. RxChoice compares real products against the product you prescribed, so it needs to know which one that is.",
    strength_unknown: "The strength of this brand is not stated in the Drug Database. Tap a strength to compare products at that strength, or keep your prescription as written."
  };

  function costHTML(o) {
    if (!F("smd_rxchoice_price")) return "";
    if (!o || o.courseCost == null) return '<div class="rxc-nocost">Price unavailable</div>';
    var sub = o.packsRequired != null
      ? (o.requiredUnits + " for this course · " + (o.unitsPerPack != null ? ("pack of " + o.unitsPerPack + " at " + inr(o.mrp)) : inr(o.mrp)))
      : "";
    return '<div class="rxc-cost">' + inr(o.courseCost) + " for this course" + (sub ? "<small>" + esc(sub) + "</small>" : "") + "</div>";
  }

  function cardHTML(o, idx, key, cls, action, selected) {
    if (!o) return "";
    return '<div class="rxc-card ' + cls + (selected ? " sel" : "") + '">' +
      '<div class="rxc-cat">' + esc(o.category.toUpperCase()) + "</div>" +
      '<div class="rxc-lab">' + esc(o.label) +
        (o.sameAs === "generic" ? " · also the lowest cost" : o.sameAs === "premium" ? " · also the top branded option" : "") + "</div>" +
      '<div class="rxc-br">' + esc(o.brand || "-") + "</div>" +
      '<div class="rxc-mf">' + esc(o.manufacturer || "") + "</div>" +
      (strengthLine(o) ? '<div class="rxc-mf">' + esc(strengthLine(o)) + "</div>" : "") +
      costHTML(o) +
      '<button type="button" class="rxc-btn' + (selected ? " done" : "") + '" data-rxc-pick="' + idx + ":" + key + '">' +
        (selected ? (action === "KEEP" ? "KEPT" : "SELECTED") : action) + "</button>" +
      "</div>";
  }

  function drugHTML(st, i) {
    var r = st.results[i], line = st.lines[i];
    var rxTxt = [line.dose, line.freq, line.duration].filter(Boolean).join(" · ");
    var h = '<div class="rxc-drug"><div class="rxc-drugnm">' + esc(line.drug || line.brand || "Medicine") + "</div>" +
      '<div class="rxc-drugrx">Prescribed therapy: ' + esc((r && r.prescribed && r.prescribed.composition) || line.drug || "") +
      (rxTxt ? " · " + esc(rxTxt) : "") + "</div>";
    if (!r) return h + '<div class="rxc-load">Checking the Drug Database…</div></div>';
    var sel = st.selected[i];
    if (r.needsStrength) {
      h += '<div class="rxc-empty" style="margin-bottom:8px">Strength not stated for this brand. Picking a strength only narrows the comparison. It does not change your prescription.</div>' +
        strengthPickerHTML(r, function (key, gi) { return i + ":" + gi; }) +
        '<div class="rxc-cards" style="margin-top:8px">' + cardHTML(r.prescribed, i, "prescribed", "rxc-card orig", "KEEP", sel === "prescribed" || !sel) + "</div>";
      return h + "</div>";
    }
    if (r.blocked || !r.generic) {
      var msg = r.blocked ? ("Not offered as a price choice. " + r.reason + ".") : (REASON_TEXT[r.reason] || REASON_TEXT.no_validated_alternatives);
      h += '<div class="rxc-empty">' + esc(msg) + "</div>" +
        '<div class="rxc-cards" style="margin-top:8px">' + cardHTML(r.prescribed, i, "prescribed", "rxc-card orig", "KEEP", sel === "prescribed" || !sel) + "</div>";
      return h + "</div>";
    }
    h += '<div class="rxc-cards">' +
      cardHTML(r.generic, i, "generic", "", "SELECT", sel === "generic") +
      cardHTML(r.balanced, i, "balanced", "rec", "SELECT", sel === "balanced") +
      cardHTML(r.premium, i, "premium", "", "SELECT", sel === "premium") +
      cardHTML(r.prescribed, i, "prescribed", "orig", "KEEP", sel === "prescribed" || !sel) +
      "</div>";
    return h + "</div>";
  }

  function totalsHTML(st) {
    if (!F("smd_rxchoice_price")) return "";
    var done = st.results.filter(Boolean);
    if (done.length !== st.lines.length || !done.length) return "";
    var t = CORE().totals(done);
    if (t.prescribed == null) return "";
    var row = function (lab, v) { return v == null ? "" : '<div class="rxc-totrow"><span>' + lab + "</span><b>" + inr(v) + "</b></div>"; };
    var h = '<div class="rxc-tot">' + row("Generic total", t.generic) + row("Balanced total", t.balanced) +
      row("Premium total", t.premium) + row("Doctor Prescribed total", t.prescribed);
    if (t.savings.balanced != null && t.savings.balanced > 0) {
      h += '<div class="rxc-save">Potential saving on Balanced: ' + inr(t.savings.balanced) + "</div>";
    } else if (t.savings.generic != null && t.savings.generic > 0) {
      h += '<div class="rxc-save">Potential saving on Generic: ' + inr(t.savings.generic) + "</div>";
    }
    return h + "</div>";
  }

  function render(st) {
    var h = '<div class="rxc-head"><div><div class="rxc-ttl">RxChoice™</div><div class="rxc-sub">Same Prescription. Smarter Price.</div></div>' +
      '<button class="rxc-x" id="rxcX" aria-label="Close">' + (ico("close") || "×") + "</button></div>" +
      '<div class="rxc-h2">' + (st.lines.length === 1 ? "4 Ways to Fill This Prescription" : "4 Ways to Fill Your Prescription") + "</div>" +
      '<div class="rxc-h2sub">Same prescribed therapy · Different price choices</div>' +
      '<div class="rxc-note">Every product below is a record in the StewardMD Drug Database with the same active ingredients, strength, dosage form and release type as what you prescribed. Selecting one changes the BRAND only. Your drug, dose, frequency and duration are never altered.</div>';
    for (var i = 0; i < st.lines.length; i++) h += drugHTML(st, i);
    h += totalsHTML(st);
    h += '<div class="rxc-foot">Costs are calculated from the Drug Database MRP and the pack size for the course you prescribed. MRP is a list price, not a pharmacy quote, and availability is not checked. A lower price is an economic choice, never a claim that one product is clinically better than another. You remain responsible for what you sign.</div>';
    paint(h);
    var x = sheet.querySelector("#rxcX"); if (x) x.addEventListener("click", close);
    Array.prototype.forEach.call(sheet.querySelectorAll("[data-rxc-pick]"), function (b) {
      b.addEventListener("click", function () { pick(st, b.getAttribute("data-rxc-pick")); });
    });
    Array.prototype.forEach.call(sheet.querySelectorAll("[data-rxc-strength]"), function (b) {
      b.addEventListener("click", function () { pickStrength(st, b.getAttribute("data-rxc-strength")); });
    });
  }

  /* The doctor tapped a strength for a line whose brand states none. Re-run the core for that
   * line at the tapped strength only. No brand is written and no audit entry is made here: the
   * audit trail records product choices, and the chosen product still has to be tapped. */
  function pickStrength(st, token) {
    var parts = String(token).split(":"), i = +parts[0], gi = +parts[1];
    var r = st.results[i];
    var g = r && (r.strengthGroups || [])[gi];
    if (!g || !st._rx || !st._rx[i] || !st._cands || !st._cands[i]) return;
    st.results[i] = CORE().choose(st._rx[i], st._cands[i], { strengthKey: g.key });
    st.selected[i] = null;
    render(st);
  }

  /* The ONLY mutation this module performs: the doctor tapped SELECT (or KEEP), so write that
   * product's brand into the line's brand field. Nothing else on the line is touched. The host's
   * onSelect callback applies the brand to its own line and re-runs safety with the new product;
   * the audit record is written here so every modal decision is trailed even if the host's
   * callback is a no-op. */
  function pick(st, token) {
    var parts = String(token).split(":"), i = +parts[0], key = parts[1];
    var r = st.results[i]; if (!r) return;
    var o = r[key]; if (!o) return;
    st.selected[i] = key;
    try {
      if (typeof st.onSelect === "function") st.onSelect(i, o, st.lines[i], r, st);
    } catch (e) {}
    recordSelection(r, key, { prescriptionId: st.prescriptionId });
    render(st);
    try { if (window.toast) window.toast(key === "prescribed" ? ("Kept " + o.brand) : ("Brand set to " + o.brand)); } catch (e) {}
  }

  /* ---------------- entry point ---------------- */

  /* ctx = { lines:[{drug,brand,dose,freq,duration}], onSelect(i, option, line), prescriptionId? }
   * Lines are the doctor's FINISHED prescription. RxChoice reads them, never rewrites them. */
  function open(ctx) {
    if (!available()) { try { window.toast && window.toast("RxChoice is not available on this build"); } catch (e) {} return; }
    var lines = ((ctx && ctx.lines) || []).filter(function (l) { return l && !l.advice && String(l.drug || l.brand || "").trim(); });
    if (!lines.length) {
      paint('<div class="rxc-head"><div><div class="rxc-ttl">RxChoice™</div><div class="rxc-sub">Same Prescription. Smarter Price.</div></div><button class="rxc-x" id="rxcX" aria-label="Close">' + (ico("close") || "×") + '</button></div><div class="rxc-empty">Write the prescription first. RxChoice compares products for the medicines you have already prescribed.</div>');
      var x0 = sheet.querySelector("#rxcX"); if (x0) x0.addEventListener("click", close);
      return;
    }
    var st = {
      lines: lines, results: lines.map(function () { return null; }), selected: lines.map(function () { return null; }),
      _rx: lines.map(function () { return null; }), _cands: lines.map(function () { return null; }),
      onSelect: ctx && ctx.onSelect, prescriptionId: (ctx && ctx.prescriptionId) || null
    };
    render(st);

    // One composition lookup per line, sequentially, so a long prescription does not fan out 10
    // requests at once on a phone. Each line repaints as it resolves.
    var i = 0;
    (function next() {
      if (i >= lines.length) return;
      var idx = i++, line = lines[idx];
      var rxLine = { dose: line.dose, freq: line.freq, duration: line.duration };
      if (!String(line.brand || "").trim()) {
        st.results[idx] = { prescribed: { category: "prescribed", label: "Original Choice", brand: line.brand || line.drug || "", manufacturer: "", composition: line.drug || "", courseCost: null, mrp: null }, generic: null, balanced: null, premium: null, blocked: false, reason: "no_brand" };
        render(st); return next();
      }
      resolvePrescribed(line).then(function (rec) {
        if (!rec) {
          st.results[idx] = { prescribed: { category: "prescribed", label: "Original Choice", brand: line.brand, manufacturer: "", composition: line.drug || "", courseCost: null, mrp: null }, generic: null, balanced: null, premium: null, blocked: false, reason: "not_in_database" };
          render(st); return next();
        }
        if (!rec.pack && rec.form) rec.pack = rec.form;
        return candidatesFor(rec.composition).then(function (cands) {
          var rx = {};
          for (var k in rec) if (Object.prototype.hasOwnProperty.call(rec, k)) rx[k] = rec[k];
          rx.dose = rxLine.dose; rx.freq = rxLine.freq; rx.duration = rxLine.duration;
          st._rx[idx] = rx; st._cands[idx] = cands;
          st.results[idx] = CORE().choose(rx, cands);
          render(st); next();
        });
      }).catch(function () {
        st.results[idx] = { prescribed: { category: "prescribed", label: "Original Choice", brand: line.brand, manufacturer: "", composition: line.drug || "", courseCost: null, mrp: null }, generic: null, balanced: null, premium: null, blocked: false, reason: "not_in_database" };
        render(st); next();
      });
    })();
  }

  var API = {
    open: open,
    available: available,
    close: close,
    audit: audit,
    clearAudit: clearAudit,
    recordSelection: recordSelection,
    applyBrandOnly: applyBrandOnly,
    resolvePrescribed: resolvePrescribed,
    resolveLine: resolveLine,
    renderInlineTray: renderInlineTray,
    strengthLine: strengthLine,
    normalizeBrand: normalizeBrand,
    _version: 3
  };
  window.SMD_RXCHOICE_UI = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})();
