/* dutypack-core.js - Pure Offline Duty Pack manifest builder, Prep due-card extractor,
 * readiness computation, and partial-failure reporting.
 * ES5 IIFE, dual export (window.SMD_DUTYPACK_CORE and module.exports for node:test).
 * Asset URLs match the app's real loaders:
 *   - dose-calc.js: /dose-rules.json.gz?v=dr4 (fallback /dose-rules.json?v=dr4)
 *   - offline-clinical.js: /clinical-index.js?v=idx18, /offline-clinical.json.gz?v=gold241, /clinical-supplement.json.gz?v=sup5
 *   - antibiogram-store.js: /kb/antibiogram/antibiogram.json?v=cf3668260f3d, /kb/antibiogram/antibiogram-detail.json?v=cf3668260f3d
 *   - calculators.js: /calculators.js?<q>, /calculators-how.js?<q>, /calculators-ext.js?v=ext2
 *   - icd.js: /icd/icd10.min.json
 *   - kb-loader.js: /kb/dist/kb.core.js?v=gold364-dsh1, kb.clinical.js?v=gold364-dsh1, kb.expanded.js?v=gold364-dsh1,
 *       /kb/dist/enrich/manifest.json?v=gold411-dsh1-s1 (or kb.enrichment.js?v=gold411-dsh1 + kb.enrichment.2.js?v=gold411-dsh1)
 *   - steward-ai.browser.js: /kb/dist/kb.rag.js?v=gold118-dsh1-dose1
 *   - kb-v2-loader.js: /kb/dist/v2/b00..b63.json?v=kbv25-dose1-asth1-stroke26, /kb/dist/handouts/b00..b63.json?v=kbh1
 *   - kb-protocols.js: /kb/clinical-protocols/index.json?v=bd81955dcc91 (+ <id>.json?v=bd81955dcc91)
 *   - prep-loader.js / prep.js / prep-plan.js / prep-flash.js: /prep/taxonomy.json, /prep/taxonomy/crosslist.json,
 *       /prep/bank/v5/manifest.json, /prep/cards/v1/index.json (+ due module JSONs)
 *   - maik-models.js: on-device GGUF/MLX packs (never auto-downloaded without explicit tap + Wi-Fi warning)
 */
(function (G) {
  "use strict";

  var DEFAULTS = {
    doseRulesVer: "dr4",
    clinicalVer: "gold241",
    supplementVer: "sup5",
    clinicalIndexVer: "idx18",
    abgVer: "cf3668260f3d",
    kbCoreVer: "gold364-dsh1",
    kbEnrichVer: "gold411-dsh1",
    kbEnrichManifestVer: "gold411-dsh1-s1",
    kbRagVer: "gold118-dsh1-dose1",
    kbV2Ver: "kbv25-dose1-asth1-stroke26",
    kbV2Buckets: 64,
    handoutsVer: "kbh1",
    protocolsVer: "bd81955dcc91",
    prepBankVer: "v5",
    prepCardsVer: "v1"
  };

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function encUrl(u) { return String(u).replace(/(\?|$)/, ".enc$1"); }

  function dayNum(ms, tzOffsetMin) {
    return Math.floor((ms - tzOffsetMin * 60000) / 864e5);
  }

  function detectCalcQuery() {
    try {
      if (typeof document !== "undefined" && document && document.querySelector) {
        var el = document.querySelector('script[src*="calculators.js"]');
        if (el) {
          var src = String(el.getAttribute("src") || "");
          var i = src.indexOf("?");
          if (i >= 0) return src.slice(i + 1);
        }
      }
    } catch (e) {}
    return "";
  }

  function detectCalcExtQuery() {
    try {
      if (typeof document !== "undefined" && document && document.querySelector) {
        var el = document.querySelector('script[src*="calculators-ext.js"]');
        if (el) {
          var src = String(el.getAttribute("src") || "");
          var i = src.indexOf("?");
          if (i >= 0) return src.slice(i + 1);
        }
      }
    } catch (e) {}
    return "v=ext2";
  }

  function buildKbV2Items(ver, buckets, kind, prefix) {
    var out = [];
    for (var b = 0; b < buckets; b++) {
      out.push({
        url: prefix + "b" + pad2(b) + ".json?v=" + ver,
        kind: kind,
        loader: "kb-v2-loader",
        label: "KB " + (prefix.indexOf("handouts") >= 0 ? "handout" : "v2") + " bucket " + pad2(b)
      });
    }
    return out;
  }

  /* Extract today's due MCQs and flashcards from PrepNucleus localStorage store (smd_prep_v1).
   * Mirrors prep-plan.js dueNow/startReviews and prep-flash.js dueByModule. */
  function extractPrepDue(store, todayDayNum) {
    var today = (typeof todayDayNum === "number" && isFinite(todayDayNum))
      ? todayDayNum
      : dayNum(Date.now(), new Date().getTimezoneOffset());
    var cards = (store && store.cards && typeof store.cards === "object") ? store.cards : {};
    var mcqByMod = {}, cardByMod = {};
    var mcqDueCount = 0, cardDueCount = 0;

    var keys = Object.keys(cards);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var c = cards[k];
      if (!c || typeof c[3] !== "number" || c[3] > today) continue;
      var parts = String(k).split(":");
      if (parts[0] !== "p") continue;
      if (parts.length === 3 && parts[1]) {
        mcqDueCount++;
        mcqByMod[parts[1]] = (mcqByMod[parts[1]] || 0) + 1;
      } else if (parts.length === 4 && parts[2] === "c" && parts[1]) {
        cardDueCount++;
        cardByMod[parts[1]] = (cardByMod[parts[1]] || 0) + 1;
      }
    }

    function toSortedList(map) {
      return Object.keys(map).sort(function (a, b) {
        return map[b] - map[a];
      }).map(function (m) {
        return { moduleId: m, dueCount: map[m] };
      });
    }

    return {
      today: today,
      totalDueCards: mcqDueCount + cardDueCount,
      mcqDueCount: mcqDueCount,
      cardDueCount: cardDueCount,
      mcqModules: toSortedList(mcqByMod),
      cardModules: toSortedList(cardByMod)
    };
  }

  /* Build a lookup map moduleId -> { subjectId, bankVer } from prep/taxonomy.json. */
  function buildPrepModuleSubjectMap(taxonomy, defaultVer) {
    var map = {};
    var defBv = defaultVer || DEFAULTS.prepBankVer;
    var branches = (taxonomy && taxonomy.branches) || [];
    for (var bi = 0; bi < branches.length; bi++) {
      var subs = branches[bi].subjects || [];
      for (var si = 0; si < subs.length; si++) {
        var sub = subs[si];
        var bv = sub.bv || defBv;
        var secs = sub.sections || [];
        for (var xi = 0; xi < secs.length; xi++) {
          var mods = secs[xi].modules || [];
          for (var mi = 0; mi < mods.length; mi++) {
            var m = mods[mi];
            if (m && m.id && !map[m.id]) {
              map[m.id] = { subjectId: sub.id, bankVer: bv };
            }
          }
        }
      }
    }
    return map;
  }

  /* Build the manifest of all 8 duty packs and their real loader URLs. */
  function buildManifest(opts) {
    opts = opts || {};
    var dVer = opts.doseRulesVer || DEFAULTS.doseRulesVer;
    var cVer = opts.clinicalVer || DEFAULTS.clinicalVer;
    var sVer = opts.supplementVer || DEFAULTS.supplementVer;
    var idxVer = opts.clinicalIndexVer || DEFAULTS.clinicalIndexVer;
    var abgVer = opts.abgVer || DEFAULTS.abgVer;
    var kbCoreVer = opts.kbCoreVer || DEFAULTS.kbCoreVer;
    var kbEnrichVer = opts.kbEnrichVer || DEFAULTS.kbEnrichVer;
    var kbEnrichManVer = opts.kbEnrichManifestVer || DEFAULTS.kbEnrichManifestVer;
    var kbRagVer = opts.kbRagVer || DEFAULTS.kbRagVer;
    var kbV2Ver = opts.kbV2Ver || DEFAULTS.kbV2Ver;
    var kbV2Buckets = (typeof opts.kbV2Buckets === "number") ? opts.kbV2Buckets : DEFAULTS.kbV2Buckets;
    var handoutsVer = opts.handoutsVer || DEFAULTS.handoutsVer;
    var protoVer = opts.protocolsVer || DEFAULTS.protocolsVer;
    var prepBv = opts.prepBankVer || DEFAULTS.prepBankVer;
    var prepCv = opts.prepCardsVer || DEFAULTS.prepCardsVer;

    var calcQ = (opts.calcQuery !== undefined) ? String(opts.calcQuery) : detectCalcQuery();
    var calcExtQ = (opts.calcExtQuery !== undefined) ? String(opts.calcExtQuery) : detectCalcExtQuery();

    // 1. Drug index and dose rules (dose-calc.js + offline-clinical.js)
    var drugsItems = [
      {
        url: "/dose-rules.json.gz?v=" + dVer,
        altUrls: ["/dose-rules.json?v=" + dVer],
        kind: "gz-json",
        loader: "dose-calc",
        estimatedBytes: 690000,
        label: "Dose calculator rules"
      },
      {
        url: "/clinical-index.js?v=" + idxVer,
        kind: "script",
        loader: "offline-clinical",
        estimatedBytes: 410000,
        label: "Drug clinical search index"
      },
      {
        url: "/offline-clinical.json.gz?v=" + cVer,
        altUrls: ["/offline-clinical.json?v=" + cVer],
        kind: "gz-json",
        loader: "offline-clinical",
        estimatedBytes: 6000000,
        label: "Offline drug monographs bundle"
      },
      {
        url: "/clinical-supplement.json.gz?v=" + sVer,
        altUrls: ["/clinical-supplement.json?v=" + sVer],
        kind: "gz-json",
        loader: "offline-clinical",
        optional: true,
        estimatedBytes: 175000,
        label: "Authored monograph supplement"
      }
    ];

    // 2. Antibiogram data (antibiogram-store.js)
    var abgItems = [
      {
        url: "/kb/antibiogram/antibiogram.json?v=" + encodeURIComponent(abgVer),
        kind: "json",
        loader: "antibiogram-store",
        estimatedBytes: 2950000,
        label: "Antibiogram susceptibility matrix"
      },
      {
        url: "/kb/antibiogram/antibiogram-detail.json?v=" + encodeURIComponent(abgVer),
        kind: "json",
        loader: "antibiogram-store",
        estimatedBytes: 690000,
        label: "Antibiogram source details"
      }
    ];

    // 3. Calculators + calculators-how.js (calculators.js)
    var calcItems = [
      {
        url: "/calculators.js" + (calcQ ? "?" + calcQ : ""),
        kind: "script",
        loader: "calculators",
        estimatedBytes: 450000,
        label: "Clinical calculators"
      },
      {
        url: "/calculators-how.js" + (calcQ ? "?" + calcQ : ""),
        kind: "script",
        loader: "calculators",
        estimatedBytes: 1200000,
        label: "Calculator formula steps (How?)"
      },
      {
        url: "/calculators-ext.js" + (calcExtQ ? "?" + calcExtQ : ""),
        kind: "script",
        loader: "calculators",
        estimatedBytes: 80000,
        label: "Extended calculators"
      }
    ];

    // 4. ICD local index (icd.js)
    var icdItems = [
      {
        url: "/icd/icd10.min.json",
        kind: "json",
        loader: "icd",
        estimatedBytes: 660000,
        label: "Offline ICD-10 index"
      }
    ];

    // 5. KB / Knowledge Library bundles (kb-loader.js + steward-ai.browser.js + kb-v2-loader.js)
    var kbItems = [];
    var kbEncrypted = !!opts.kbEncrypted;
    var baseKbFiles = Array.isArray(opts.kbFiles) && opts.kbFiles.length
      ? opts.kbFiles.slice()
      : [
          "/kb/dist/kb.core.js?v=" + kbCoreVer,
          "/kb/dist/kb.clinical.js?v=" + kbCoreVer,
          "/kb/dist/kb.enrichment.js?v=" + kbEnrichVer,
          "/kb/dist/kb.enrichment.2.js?v=" + kbEnrichVer,
          "/kb/dist/kb.expanded.js?v=" + kbCoreVer
        ];

    var enrichMan = opts.kbEnrichManifest || null;
    var hasEnrichChunks = !!(enrichMan && Array.isArray(enrichMan.files) && enrichMan.files.length && !kbEncrypted);

    for (var ki = 0; ki < baseKbFiles.length; ki++) {
      var kf = baseKbFiles[ki];
      var isEnr = /\/kb\.enrichment(\.2)?\.js/.test(kf);
      if (hasEnrichChunks && isEnr) continue;
      kbItems.push({
        url: kbEncrypted ? encUrl(kf) : kf,
        kind: kbEncrypted ? "binary" : "script",
        loader: "kb-loader",
        estimatedBytes: isEnr ? 21000000 : 200000,
        label: "Knowledge Base bundle"
      });
    }

    if (hasEnrichChunks) {
      kbItems.push({
        url: "/kb/dist/enrich/manifest.json?v=" + kbEnrichManVer,
        kind: "json",
        loader: "kb-loader",
        estimatedBytes: 12000,
        label: "KB enrichment manifest"
      });
      if (enrichMan.ddx) {
        kbItems.push({
          url: "/kb/dist/enrich/" + enrichMan.ddx,
          kind: "json",
          loader: "kb-loader",
          estimatedBytes: 250000,
          label: "KB differential graph"
        });
      }
      var i;
      if (Array.isArray(enrichMan.lite)) {
        for (i = 0; i < enrichMan.lite.length; i++) {
          kbItems.push({
            url: "/kb/dist/enrich/" + enrichMan.lite[i],
            kind: "json",
            loader: "kb-loader",
            estimatedBytes: 600000,
            label: "KB lite part " + (i + 1)
          });
        }
      }
      for (i = 0; i < enrichMan.files.length; i++) {
        kbItems.push({
          url: "/kb/dist/enrich/" + enrichMan.files[i],
          kind: "json",
          loader: "kb-loader",
          estimatedBytes: 1000000,
          label: "KB enrichment chunk " + (i + 1)
        });
      }
    }

    kbItems.push({
      url: "/kb/dist/kb.rag.js?v=" + kbRagVer,
      kind: "script",
      loader: "steward-ai",
      estimatedBytes: 710000,
      label: "MaiK KB search bundle"
    });

    if (kbV2Buckets > 0) {
      kbItems = kbItems.concat(buildKbV2Items(kbV2Ver, kbV2Buckets, "json", "/kb/dist/v2/"));
      kbItems = kbItems.concat(buildKbV2Items(handoutsVer, kbV2Buckets, "json", "/kb/dist/handouts/"));
    }

    // 6. Clinical Protocols (kb-protocols.js)
    var protoItems = [
      {
        url: "/kb/clinical-protocols/index.json?v=" + encodeURIComponent(protoVer),
        kind: "json",
        loader: "kb-protocols",
        estimatedBytes: 240000,
        label: "Clinical Protocols index"
      }
    ];
    var protoList = (opts.protocolIndex && Array.isArray(opts.protocolIndex.protocols))
      ? opts.protocolIndex.protocols
      : (Array.isArray(opts.protocolIds) ? opts.protocolIds.map(function (id) { return { id: id }; }) : []);
    for (var pi = 0; pi < protoList.length; pi++) {
      var pid = protoList[pi] && protoList[pi].id;
      if (!pid) continue;
      protoItems.push({
        url: "/kb/clinical-protocols/" + encodeURIComponent(pid) + ".json?v=" + encodeURIComponent(protoVer),
        kind: "json",
        loader: "kb-protocols",
        estimatedBytes: 15000,
        label: protoList[pi].title || pid
      });
    }

    // 7. PrepNucleus today's due cards (prep-loader.js / prep.js / prep-plan.js / prep-flash.js)
    var prepDue = extractPrepDue(opts.prepStore || null, opts.prepToday);
    var prepMap = buildPrepModuleSubjectMap(opts.prepTaxonomy || null, prepBv);
    var prepItems = [
      {
        url: "/prep/taxonomy.json",
        kind: "json",
        loader: "prep",
        estimatedBytes: 605000,
        label: "PrepNucleus taxonomy"
      },
      {
        url: "/prep/taxonomy/crosslist.json",
        kind: "json",
        loader: "prep",
        estimatedBytes: 5000,
        label: "PrepNucleus cross-list index"
      },
      {
        url: "/prep/bank/" + prepBv + "/manifest.json",
        kind: "json",
        loader: "prep",
        estimatedBytes: 5000,
        label: "PrepNucleus bank manifest"
      },
      {
        url: "/prep/cards/" + prepCv + "/index.json",
        kind: "json",
        loader: "prep-flash",
        estimatedBytes: 1000,
        label: "PrepNucleus flashcards index"
      }
    ];

    var seenDueUrl = {};
    var dueMcqMods = prepDue.mcqModules.slice(0, 12);
    for (var dmi = 0; dmi < dueMcqMods.length; dmi++) {
      var dm = dueMcqMods[dmi];
      var subInfo = prepMap[dm.moduleId];
      if (!subInfo) continue;
      var ixUrl = "/prep/bank/" + subInfo.bankVer + "/" + encodeURIComponent(subInfo.subjectId) + "/index.json";
      if (!seenDueUrl[ixUrl]) {
        seenDueUrl[ixUrl] = 1;
        prepItems.push({
          url: ixUrl,
          kind: "json",
          loader: "prep",
          estimatedBytes: 22000,
          label: "Subject index: " + subInfo.subjectId
        });
      }
      prepItems.push({
        url: "/api/prep/bank/" + subInfo.bankVer + "/" + encodeURIComponent(subInfo.subjectId) + "/mcq/" + encodeURIComponent(dm.moduleId) + ".json",
        kind: "prep-bank",
        subjectId: subInfo.subjectId,
        moduleId: dm.moduleId,
        dueCount: dm.dueCount,
        loader: "prep",
        estimatedBytes: 120000,
        label: "Due questions: " + dm.moduleId + " (" + dm.dueCount + " due)"
      });
    }
    var dueCardMods = prepDue.cardModules.slice(0, 12);
    for (var dci = 0; dci < dueCardMods.length; dci++) {
      var dc = dueCardMods[dci];
      prepItems.push({
        url: "/api/prep/bank/" + prepCv + "/cards/" + encodeURIComponent(dc.moduleId) + ".json",
        altUrls: ["/prep/cards/" + prepCv + "/" + encodeURIComponent(dc.moduleId) + ".json"],
        kind: "prep-cards",
        moduleId: dc.moduleId,
        dueCount: dc.dueCount,
        loader: "prep-flash",
        optional: true,
        estimatedBytes: 40000,
        label: "Due flashcards: " + dc.moduleId + " (" + dc.dueCount + " due)"
      });
    }
    if (Array.isArray(opts.prepExtraItems)) {
      for (var pei = 0; pei < opts.prepExtraItems.length; pei++) {
        prepItems.push(opts.prepExtraItems[pei]);
      }
    }

    // 8. On-device MaiK model (maik-models.js) - NEVER auto-downloaded
    var mm = opts.maikModel || {};
    var maikPackItem = {
      id: "maik_model",
      title: "On-device MaiK model",
      subtitle: mm.installed
        ? ("Installed: " + (mm.activePackLabel || mm.activePackId || "On-device pack"))
        : "Not installed. Multi-GB download; connect to Wi-Fi and open model downloads.",
      kind: "manual",
      autoFetch: false,
      optional: true,
      wifiWarning: true,
      wifiWarningText: "Multi-GB model download. Connect to Wi-Fi before downloading.",
      actionLabel: mm.installed ? "Manage offline models" : "Open model downloads",
      actionRoute: "maik-models",
      installed: !!mm.installed,
      activePackId: mm.activePackId || null,
      activePackLabel: mm.activePackLabel || null,
      suitabilityLevel: mm.suitabilityLevel || null,
      estimatedBytes: mm.bytes || 2490000000,
      items: []
    };

    var packs = [
      {
        id: "drugs",
        title: "Drug index and dose rules",
        subtitle: "Dose calculator rules, drug search index, and offline monographs",
        kind: "cache",
        autoFetch: true,
        items: drugsItems
      },
      {
        id: "antibiogram",
        title: "Antibiogram data",
        subtitle: "Susceptibility tables and institution source details",
        kind: "cache",
        autoFetch: true,
        items: abgItems
      },
      {
        id: "calculators",
        title: "Calculators and step working",
        subtitle: "Clinical calculators and How? step-by-step working",
        kind: "cache",
        autoFetch: true,
        items: calcItems
      },
      {
        id: "icd",
        title: "ICD local index",
        subtitle: "Offline WHO ICD-10 lookup index",
        kind: "cache",
        autoFetch: true,
        items: icdItems
      },
      {
        id: "kb",
        title: "KB and Knowledge Library",
        subtitle: "Core disease bundles, enrichment, v2 flowcharts, and handouts",
        kind: "cache",
        autoFetch: true,
        dynamicManifest: "/kb/dist/enrich/manifest.json?v=" + kbEnrichManVer,
        items: kbItems
      },
      {
        id: "protocols",
        title: "Clinical Protocols",
        subtitle: "Bedside protocols catalogue and protocol bodies",
        kind: "cache",
        autoFetch: true,
        dynamicManifest: "/kb/clinical-protocols/index.json?v=" + encodeURIComponent(protoVer),
        items: protoItems
      },
      {
        id: "prep",
        title: "PrepNucleus due cards",
        subtitle: prepDue.totalDueCards > 0
          ? (prepDue.totalDueCards + " due today across " + (prepDue.mcqModules.length + prepDue.cardModules.length) + " modules")
          : "Taxonomy, manifests, and today's due reviews",
        kind: "prep",
        autoFetch: true,
        dueSummary: prepDue,
        items: prepItems
      },
      maikPackItem
    ];

    var totalItems = 0;
    var totalEstimatedBytes = 0;
    for (var j = 0; j < packs.length; j++) {
      var pk = packs[j];
      var sum = 0;
      for (var m = 0; m < pk.items.length; m++) sum += (pk.items[m].estimatedBytes || 0);
      if (pk.autoFetch !== false) {
        pk.estimatedBytes = sum;
        totalEstimatedBytes += sum;
        totalItems += pk.items.length;
      }
    }

    return {
      version: 1,
      packs: packs,
      totalItems: totalItems,
      totalEstimatedBytes: totalEstimatedBytes
    };
  }

  /* Compute readiness strictly from verified cache readback state.
   * statusByPackId[packId] = {
   *   items: { [url]: { verified: bool, bytes: number, error?: string } },
   *   manifestError?: string,
   *   installed?: bool, bytes?: number   // for manual maik_model
   * }
   */
  function computeReadiness(packs, statusByPackId) {
    packs = Array.isArray(packs) ? packs : [];
    statusByPackId = statusByPackId || {};

    var packResults = [];
    var totalCorePacks = 0;
    var readyPacks = 0;
    var partialPacks = 0;
    var failedPacksCount = 0;
    var totalCoreItems = 0;
    var verifiedItems = 0;
    var bytesCached = 0;
    var bytesTotal = 0;
    var allFailedItems = [];
    var maikModelInstalled = false;

    for (var i = 0; i < packs.length; i++) {
      var pk = packs[i];
      var st = statusByPackId[pk.id] || {};

      if (pk.autoFetch === false || pk.kind === "manual") {
        var inst = (st.installed !== undefined) ? !!st.installed : !!pk.installed;
        if (inst) maikModelInstalled = true;
        packResults.push({
          id: pk.id,
          title: pk.title,
          kind: "manual",
          autoFetch: false,
          state: inst ? "ready" : "not_installed",
          installed: inst,
          verifiedCount: inst ? 1 : 0,
          requiredCount: 0,
          bytesCached: inst ? (st.bytes || pk.estimatedBytes || 0) : 0,
          bytesTotal: st.bytes || pk.estimatedBytes || 0,
          failedItems: [],
          missingItems: []
        });
        continue;
      }

      totalCorePacks++;
      var items = pk.items || [];
      var itemStates = st.items || {};
      var reqCount = 0;
      var verReqCount = 0;
      var verAnyCount = 0;
      var pkBytesCached = 0;
      var pkBytesTotal = 0;
      var pkFailed = [];
      var pkMissing = [];

      if (st.manifestError) {
        pkFailed.push({
          packId: pk.id,
          packTitle: pk.title,
          url: pk.dynamicManifest || pk.id,
          error: String(st.manifestError)
        });
      }

      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        var ist = itemStates[it.url] || null;
        var isOpt = !!it.optional;
        var isVerified = !!(ist && ist.verified === true && typeof ist.bytes === "number" && ist.bytes > 0);
        var hasErr = !!(ist && ist.error);

        if (!isOpt) {
          reqCount++;
          totalCoreItems++;
          pkBytesTotal += (ist && ist.bytes > 0) ? ist.bytes : (it.estimatedBytes || 0);
        }

        if (isVerified) {
          verAnyCount++;
          pkBytesCached += ist.bytes;
          if (isOpt) {
            pkBytesTotal += ist.bytes;
          } else {
            verReqCount++;
            verifiedItems++;
          }
        } else if (hasErr) {
          pkFailed.push({
            packId: pk.id,
            packTitle: pk.title,
            url: it.url,
            label: it.label || it.url,
            optional: isOpt,
            error: String(ist.error)
          });
          if (!isOpt) pkMissing.push(it.url);
        } else if (!isOpt) {
          pkMissing.push(it.url);
        }
      }

      var requiredFailed = pkFailed.filter(function (f) { return !f.optional; });
      var pkState;
      if (reqCount > 0 && verReqCount === reqCount && requiredFailed.length === 0 && !st.manifestError) {
        pkState = "ready";
        readyPacks++;
      } else if (verAnyCount > 0) {
        pkState = "partial";
        partialPacks++;
      } else if (requiredFailed.length > 0 || st.manifestError) {
        pkState = "failed";
        failedPacksCount++;
      } else {
        pkState = "not_ready";
      }

      var resolvedPackTotal = (pkState === "ready")
        ? pkBytesTotal
        : Math.max(pkBytesTotal, pk.estimatedBytes || 0);
      bytesCached += pkBytesCached;
      bytesTotal += resolvedPackTotal;

      for (var fi = 0; fi < pkFailed.length; fi++) allFailedItems.push(pkFailed[fi]);

      packResults.push({
        id: pk.id,
        title: pk.title,
        kind: pk.kind,
        autoFetch: true,
        state: pkState,
        verifiedCount: verReqCount,
        requiredCount: reqCount,
        bytesCached: pkBytesCached,
        bytesTotal: resolvedPackTotal,
        failedItems: pkFailed,
        missingItems: pkMissing,
        manifestError: st.manifestError || null
      });
    }

    var overall, pillLabel;
    if (totalCorePacks > 0 && readyPacks === totalCorePacks && allFailedItems.filter(function (f) { return !f.optional; }).length === 0) {
      overall = "ready";
      pillLabel = "Ready offline";
    } else if (readyPacks > 0 || partialPacks > 0 || verifiedItems > 0) {
      overall = "partial";
      pillLabel = "Partly ready";
    } else {
      overall = "none";
      pillLabel = "Not ready";
    }

    return {
      overall: overall,
      pillLabel: pillLabel,
      readyPacks: readyPacks,
      partialPacks: partialPacks,
      failedPacks: failedPacksCount,
      totalCorePacks: totalCorePacks,
      verifiedItems: verifiedItems,
      totalCoreItems: totalCoreItems,
      bytesCached: bytesCached,
      bytesTotal: bytesTotal,
      maikModelInstalled: maikModelInstalled,
      failedItems: allFailedItems,
      packs: packResults
    };
  }

  function formatFailureReport(readiness) {
    var failed = (readiness && readiness.failedItems) || [];
    if (!failed.length) {
      return {
        ok: true,
        count: 0,
        summary: "No failed items.",
        items: []
      };
    }
    var byPack = {};
    var packNames = [];
    for (var i = 0; i < failed.length; i++) {
      var f = failed[i];
      var key = f.packTitle || f.packId;
      if (!byPack[key]) { byPack[key] = 0; packNames.push(key); }
      byPack[key]++;
    }
    var summary = failed.length + " item" + (failed.length === 1 ? "" : "s") +
      " failed in " + packNames.join(", ") + ".";
    return {
      ok: false,
      count: failed.length,
      summary: summary,
      items: failed.slice()
    };
  }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n <= 0) return "0 B";
    if (n >= 1e9) return (n / 1e9).toFixed(2) + " GB";
    if (n >= 1e6) return (n / 1e6).toFixed(1) + " MB";
    if (n >= 1e3) return Math.round(n / 1e3) + " KB";
    return Math.round(n) + " B";
  }

  var API = {
    DEFAULTS: DEFAULTS,
    buildManifest: buildManifest,
    extractPrepDue: extractPrepDue,
    buildPrepModuleSubjectMap: buildPrepModuleSubjectMap,
    computeReadiness: computeReadiness,
    formatFailureReport: formatFailureReport,
    formatBytes: formatBytes,
    dayNum: dayNum,
    encUrl: encUrl
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (G) G.SMD_DUTYPACK_CORE = API;
})(typeof window !== "undefined" ? window : globalThis);
