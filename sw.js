/* StewardMD service worker — offline + instant repeat loads.
   UPDATE-SAFE BY DESIGN:
   - Navigations/HTML = NETWORK-FIRST with cache:"no-store" → users ALWAYS get the
     latest index.html when online (so ?v=goldN cache-busting actually works and stale
     browser-HTTP-cached HTML can never pin old asset versions); cache is offline fallback.
   - Same-origin static assets (.js/.css/.png/.webp/.woff…) = stale-while-revalidate,
     keyed by the full ?v=goldN URL (a version bump is a fresh key → fresh fetch).
   - Cross-origin (Firebase/gstatic/accounts.google.com, api.stewardmd.in, fonts) = NOT
     intercepted → normal network, so auth + API are never affected.
   - On activate, the new SW RELOADS open tabs so a deploy can't leave a client stuck on
     stale JS (this is what un-sticks users running an old reasoning.js/app.js).
   IMPORTANT: bump CACHE on every deploy (keep in step with ?v=goldN) so old caches purge. */
/* Merged repeatedly: the key is a single opaque string, so keeping one side's markers alone would
 * leave the other deploy's clients on a stale cache. main is the base and every branch appends its
 * own marker. Carry every marker. */
<<<<<<< HEAD
var CACHE = "stewardmd-kbcardask1-ck3-kbnames1-mk360r2-watchreceipt2-erp10-ev71-resfx5-resfx4-resfx3-lq1-dpios1-nb-consult1-onco6-atlas2-maikllm1-wr1-clinix31-ccsguard-surgx12-maikart1-pglog5-ack1-pgl1-vclaim1-fcux1-proevt1-b25-splashv2k-ecgatlas1-otaleak-rxfocus1-optsub1-gcs1-insask1-oncqis-sync1-ux9-icons1-gestnav1-scorefill1-iob1-lytes1-rxscan1-applock11-afoptin1-watchref1-demohosp3-micuvit1-proto3-exp1-vresync1-sknx18calm1-dxfit9-klall9-graphite2-fcquiet2-appfull2-universaldrugs1-emrux1-black1-admin1-rxc1-iconmove1-hardlocal2-hardlocal3-hint10s-opdcols1-abgdossier1-cab2-caonb1-kbguard1-round1-cab4-hosp1-tenant1-bearer1-why1-sess1-eng1-start1-back1-why2-prog1-close1-banner1-done1-mkpolish1-wardadapter1-modes1-shim1-reuse1-allpts1-endpoints1-verify1-rediscover1-frozen1-ipwl1-point1-labs1-fresh1-emrhost1-datahost1-proven1-rxmobile1-rxfull1-rxcde1-mkactions1-mktopright1-sigtrace4-shimnorm1-radsec1-onbsteps1-labcols1-mkcomposer1-nccnnav4-hospitalglass1-maikglass2-thinkingorbs1-nofocusbox1-gradientorb1-assumecheck1-oncounisheet1-cagent2-tirzstage1-oncodrugs1-onckbnav1-pspdf1-hospreg1-calcroute1-phv2-guides1-cxlex1-cxdx1-cxsandbox1-researchchip1-billing1300-usearch2-cefiderocol1-localfallback1-safetyux1-v11facts1-otnav9-vaccines1-maikonepage1-phv3kb-tourdemo1-opdprofile1-qasheet1-dxfit11-darksphere1-opdbilling1-wsqbilling1-kbbrand2-opdlabel1-nfc2-sid1-opdflow1-pglquick1-oneform1-onedir1-atlasp4-goldsearch1-quoteref1-ddi20260925b-monofit1-kbproto1-kits4-icons2-fr1-mlwrap1-kxid1-kxon1-ddiaudit20260925-opddash1-gold2-flagrel925-qa1-syn1-fb1-push1-clinaudit2-elyteworksheet1-rxexp1-ddiledger1-abg10-mtretail1-wsqfix-data-ui-meds-sec-alerts-ops-elytecarepath1-pfs5-atlasp5-pushdiag1-assign1-pfopen1-bill-editduty1-gatev2a-nlpv2a-rankv3a-kbv2a-calib1-prior1-dxask2-simple1-taste1-on1-gate1-roleios1-abgr4-over1-hub1-phonehub1-nlp2r-pfdraw1-pglms1-rank2-rankon-abgpro1-allon-abgqa2-qasmall1-mkstream1-snd1-sha1-wa1-live1-frs1-knife1-ox2-honest1-alltools1-dosecalc1-dosecalc2-dosecalc3-r79-mlxios3-orbpal1-ocean1-neo1-neo2-kbkeys1-mgmt1-neoux1-dedup1-dedup2-onemgmt1-codexmeds-pacuexit-mail1-mailpro1-pacuboard-formcap-synmgmt1-emptyreply1-ownerchoice1-adultref1-nabhmer1-gstcut1-clincontent1-pfsrv1-noloc1-kbdiagramsall1-vfx1-three1-kbrd1-mkai1-mkai2-mkai3t-mkai5-mkai6-maikmark1-maikmark3-detach1-stopall1-glow20-quota1-srvsave1-usagepro1-cutshort1-nogem1-usage2-patch1-pfsave2-srcfit2-belz1-lbl2-hc7-arenaall1-planscope1-km1-whychips1-km2-bk2obg1-askans1-banklock1-oncolinks1-blina1-blinamono1-noempty1-angiolab1-nfcios1-launch2-uifix1-intro25-oncqis10-ipad2-ipad3-preppearl1-kbrcard1-kbrrow1-imglib1-surgxallspec1-surgxpolish3-hometabs2-kbrcard2-homeref5-setios1-gest3-homeledger1-voicephonon2-maiksphere1-voicectl1-opdq2d-refui2a-atlasimm1-atlasbody1-acctdel1-rm3-surgxeye1-surgxuro2-sgxatlas1-rmdfind2-rmdipad1-rmdthesis1-rmdthesis2-rmdthesis3-rmdthesis4-rmdthesis5-rmdcopy1-rmdpolish1-rmdpapercard1-rmdstart1-rmdchart1-ra1-ra2-ra3-rmdaudit1-rmdmob1-prepstart1-rmdsearch1-rmdsearchux1-rmdtut1-rmdtut2-rmdreadstudy2-rmdfix12-rmdbugb1-d1-extract1-nofab1-nofabcss1-tout1-rmdbugf1-pnstart4-rmdpapercard2-thesisconsent1-pnstart5-rmdjournals1-doc1-papercard2-rmdpo2-rmdsf1-rmdfa1-rmdon1-onb3b-hb1-ck1-ce1-ov1-lf1-lf2-legal1-notebook1-ov2-notebook2-f20-fb1-rmdfx1-ux1-drugmiss2-rsf1-sb1-scia1-scic1-scid1-scie1-scif1-scig1-scih1-scij5-scii1-scik1-scil1-scin1-scim1-scratchm1-scim2-scim3-scim4-scim5-scim6-scim7-scim8-scim9-scim10-qloop1-pndone1-pnpals1-scim11-scim12-scim13-scim14-scip2-scip3-scip4-scip5-scim15-scim16-scim17-scim18-scim19-scim20-scim21-scim22-scirfig5-scim23-scim24-scirfig6-scirfig7-scim25-scim26-scim27-scim28-scim29-scim30-scim31-sciq1-sciq2-sciq3-sciq4-scir2-1-scir2-2-scir2-3-scir2-4-scir2-5-mc1-scir2-6-scis1-scis2-scis3g-scis4-b1fix-clinicalmlx1-compactmlx1-diag1-scis5-scis6-scis7-scis8-scis9-scis10-scis11-scis12b-scis13-webpolish1-scit1-neopulse1-acpt1-npfix2-phfix1-phfix2-phfix3-diag2-mlxslow1-kvab1-parse1-kvq8-twopart1-acpt2-acpt3-acpt4-acpt5-npattr1-heat1-ob2v1-ob2v3-mc2-prepcode1-noguest1-cta1-acctreq1-ob2pre2-gatecenter1-persona5-prob2-flow1-dust1-teal3-swarm3-boot1-tools1-white1-cbw1-otaauto1-ref2-dutypack3-digest2-washare4-cme2-pncohort1-upisub1-featon1-freecheck1-paywallcut2-aitiers1-clinfix2-mkproof4-noeffbar1-cblogo1-secicu1-seciap1-licecg2-licecgstrict1-nppa1-imgson1-bc2-bc3-bc4-nppalist1-p1calc2-icdoffline1-usearchkb1-p1clinic1-a11y2-shuf1-shuf2-shuf3-lazyboot1-lazyboot2-lazyboot3-bc5-bc6-lbon1-bc7-bc8-bc9-bc10-hdr2-ipad1-nozoom1-land2-pnlogo1-norip1-glass1-swipe1-kbimg1-brands2-calcice1-sheet1-rxc1-monoplus1-calmfocus1-rxlz1-hap1-allb1-rdf1-wardaskmaik1-prc1-rdf5-pick1-nosel1-and1-rdfon1-ux200-mobux1-mobux2-mobux3-mobux4-mobux5-mobux6-mobux7-wh1-mobux8-imgfast1-rdf11-acad4-cond1-tut1-acad5-uiaudit1-pubfix1-gates1-ipadopt1-prodhard1-v4guide1-v5deep1-v6accept1-mphead1-v7ssot1-v8honest1-v9green1-v10prov1-v11bind1-v12pub1-v16id1-v17id1-v18id1-v19id1-v20id1-v21id1-v22id1-v23id1-v24id1-v25id1-v26id1-v27id1-p1v27id1-p1v27id2-v40id1-p1v40id1-heat2-rdfx1-rdfx2-rdfx3-wh4-plc2-mkpic1-and2-tok31-attrlbl1-am8-vwr3-sso3-sheetui3-tg5-scribe5-pnliq2-ldhold1-gradientfull1-mkpremium2-lively1-am9lively-sgxliv1-mkpremium8-mkmorph2-mkresearch2-mktlines1-mkroyal1-lnliv1-ecgliv2-mkresglass1-mkroyalsend1-am10hdr1-am11-mkresplain1-am12sheet-v118fix1-drgliv6-v120fix1-mkgreen1-kbbar1-pgm7calcsearch1-plainx1-plainxalign1-v121fix1-kbbar2-v122fix1-v122fix2-kxliv2-tilefix1-hdrfix1-nopilot1-animplay1-tg7search1-iglunslop4-rustpdf1-drgaz1-introform3-hdrfix2-kbtabs1-lazyparity1-phaco1-am13dragfade-drgcompact1-insgatefl1-ins10v2-tg9srchfix1-anonreject1-askfirst1-locimg1-keepgguf1-notester1-apihdr1-am14testme-deckkey1-acready1-usprice1-pacsai2-atoz2-pdffix1-readpaper1";
=======
var CACHE = "stewardmd-ck3-kbnames1-mk360r2-watchreceipt2-erp10-ev71-resfx5-resfx4-resfx3-lq1-dpios1-nb-consult1-onco6-atlas2-maikllm1-wr1-clinix31-ccsguard-surgx12-maikart1-pglog5-ack1-pgl1-vclaim1-fcux1-proevt1-b25-splashv2k-ecgatlas1-otaleak-rxfocus1-optsub1-gcs1-insask1-oncqis-sync1-ux9-icons1-gestnav1-scorefill1-iob1-lytes1-rxscan1-applock11-afoptin1-watchref1-demohosp3-micuvit1-proto3-exp1-vresync1-sknx18calm1-dxfit9-klall9-graphite2-fcquiet2-appfull2-universaldrugs1-emrux1-black1-admin1-rxc1-iconmove1-hardlocal2-hardlocal3-hint10s-opdcols1-abgdossier1-cab2-caonb1-kbguard1-round1-cab4-hosp1-tenant1-bearer1-why1-sess1-eng1-start1-back1-why2-prog1-close1-banner1-done1-mkpolish1-wardadapter1-modes1-shim1-reuse1-allpts1-endpoints1-verify1-rediscover1-frozen1-ipwl1-point1-labs1-fresh1-emrhost1-datahost1-proven1-rxmobile1-rxfull1-rxcde1-mkactions1-mktopright1-sigtrace4-shimnorm1-radsec1-onbsteps1-labcols1-mkcomposer1-nccnnav4-hospitalglass1-maikglass2-thinkingorbs1-nofocusbox1-gradientorb1-assumecheck1-oncounisheet1-cagent2-tirzstage1-oncodrugs1-onckbnav1-pspdf1-hospreg1-calcroute1-phv2-guides1-cxlex1-cxdx1-cxsandbox1-researchchip1-billing1300-usearch2-cefiderocol1-localfallback1-safetyux1-v11facts1-otnav9-vaccines1-maikonepage1-phv3kb-tourdemo1-opdprofile1-qasheet1-dxfit11-darksphere1-opdbilling1-wsqbilling1-kbbrand2-opdlabel1-nfc2-sid1-opdflow1-pglquick1-oneform1-onedir1-atlasp4-goldsearch1-quoteref1-ddi20260925b-monofit1-kbproto1-kits4-icons2-fr1-mlwrap1-kxid1-kxon1-ddiaudit20260925-opddash1-gold2-flagrel925-qa1-syn1-fb1-push1-clinaudit2-elyteworksheet1-rxexp1-ddiledger1-abg10-mtretail1-wsqfix-data-ui-meds-sec-alerts-ops-elytecarepath1-pfs5-atlasp5-pushdiag1-assign1-pfopen1-bill-editduty1-gatev2a-nlpv2a-rankv3a-kbv2a-calib1-prior1-dxask2-simple1-taste1-on1-gate1-roleios1-abgr4-over1-hub1-phonehub1-nlp2r-pfdraw1-pglms1-rank2-rankon-abgpro1-allon-abgqa2-qasmall1-mkstream1-snd1-sha1-wa1-live1-frs1-knife1-ox2-honest1-alltools1-dosecalc1-dosecalc2-dosecalc3-r79-mlxios3-orbpal1-ocean1-neo1-neo2-kbkeys1-mgmt1-neoux1-dedup1-dedup2-onemgmt1-codexmeds-pacuexit-mail1-mailpro1-pacuboard-formcap-synmgmt1-emptyreply1-ownerchoice1-adultref1-nabhmer1-gstcut1-clincontent1-pfsrv1-noloc1-kbdiagramsall1-vfx1-three1-kbrd1-mkai1-mkai2-mkai3t-mkai5-mkai6-maikmark1-maikmark3-detach1-stopall1-glow20-quota1-srvsave1-usagepro1-cutshort1-nogem1-usage2-patch1-pfsave2-srcfit2-belz1-lbl2-hc7-arenaall1-planscope1-km1-whychips1-km2-bk2obg1-askans1-banklock1-oncolinks1-blina1-blinamono1-noempty1-angiolab1-nfcios1-launch2-uifix1-intro25-oncqis10-ipad2-ipad3-preppearl1-kbrcard1-kbrrow1-imglib1-surgxallspec1-surgxpolish3-hometabs2-kbrcard2-homeref5-setios1-gest3-homeledger1-voicephonon2-maiksphere1-voicectl1-opdq2d-refui2a-atlasimm1-atlasbody1-acctdel1-rm3-surgxeye1-surgxuro2-sgxatlas1-rmdfind2-rmdipad1-rmdthesis1-rmdthesis2-rmdthesis3-rmdthesis4-rmdthesis5-rmdcopy1-rmdpolish1-rmdpapercard1-rmdstart1-rmdchart1-ra1-ra2-ra3-rmdaudit1-rmdmob1-prepstart1-rmdsearch1-rmdsearchux1-rmdtut1-rmdtut2-rmdreadstudy2-rmdfix12-rmdbugb1-d1-extract1-nofab1-nofabcss1-tout1-rmdbugf1-pnstart4-rmdpapercard2-thesisconsent1-pnstart5-rmdjournals1-doc1-papercard2-rmdpo2-rmdsf1-rmdfa1-rmdon1-onb3b-hb1-ck1-ce1-ov1-lf1-lf2-legal1-notebook1-ov2-notebook2-f20-fb1-rmdfx1-ux1-drugmiss2-rsf1-sb1-scia1-scic1-scid1-scie1-scif1-scig1-scih1-scij5-scii1-scik1-scil1-scin1-scim1-scratchm1-scim2-scim3-scim4-scim5-scim6-scim7-scim8-scim9-scim10-qloop1-pndone1-pnpals1-scim11-scim12-scim13-scim14-scip2-scip3-scip4-scip5-scim15-scim16-scim17-scim18-scim19-scim20-scim21-scim22-scirfig5-scim23-scim24-scirfig6-scirfig7-scim25-scim26-scim27-scim28-scim29-scim30-scim31-sciq1-sciq2-sciq3-sciq4-scir2-1-scir2-2-scir2-3-scir2-4-scir2-5-mc1-scir2-6-scis1-scis2-scis3g-scis4-b1fix-clinicalmlx1-compactmlx1-diag1-scis5-scis6-scis7-scis8-scis9-scis10-scis11-scis12b-scis13-webpolish1-scit1-neopulse1-acpt1-npfix2-phfix1-phfix2-phfix3-diag2-mlxslow1-kvab1-parse1-kvq8-twopart1-acpt2-acpt3-acpt4-acpt5-npattr1-heat1-ob2v1-ob2v3-mc2-prepcode1-noguest1-cta1-acctreq1-ob2pre2-gatecenter1-persona5-prob2-flow1-dust1-teal3-swarm3-boot1-tools1-white1-cbw1-otaauto1-ref2-dutypack3-digest2-washare4-cme2-pncohort1-upisub1-featon1-freecheck1-paywallcut2-aitiers1-clinfix2-mkproof4-noeffbar1-cblogo1-secicu1-seciap1-licecg2-licecgstrict1-nppa1-imgson1-bc2-bc3-bc4-nppalist1-p1calc2-icdoffline1-usearchkb1-p1clinic1-a11y2-shuf1-shuf2-shuf3-lazyboot1-lazyboot2-lazyboot3-bc5-bc6-lbon1-bc7-bc8-bc9-bc10-hdr2-ipad1-nozoom1-land2-pnlogo1-norip1-glass1-swipe1-kbimg1-brands2-calcice1-sheet1-rxc1-monoplus1-calmfocus1-rxlz1-hap1-allb1-rdf1-wardaskmaik1-prc1-rdf5-pick1-nosel1-and1-rdfon1-ux200-mobux1-mobux2-mobux3-mobux4-mobux5-mobux6-mobux7-wh1-mobux8-imgfast1-rdf11-acad4-cond1-tut1-acad5-uiaudit1-pubfix1-gates1-ipadopt1-prodhard1-v4guide1-v5deep1-v6accept1-mphead1-v7ssot1-v8honest1-v9green1-v10prov1-v11bind1-v12pub1-v16id1-v17id1-v18id1-v19id1-v20id1-v21id1-v22id1-v23id1-v24id1-v25id1-v26id1-v27id1-p1v27id1-p1v27id2-v40id1-p1v40id1-heat2-rdfx1-rdfx2-rdfx3-wh4-plc2-mkpic1-and2-tok31-attrlbl1-am8-vwr3-sso3-sheetui3-tg5-scribe5-pnliq2-ldhold1-gradientfull1-mkpremium2-lively1-am9lively-sgxliv1-mkpremium8-mkmorph2-mkresearch2-mktlines1-mkroyal1-lnliv1-ecgliv2-mkresglass1-mkroyalsend1-am10hdr1-am11-mkresplain1-am12sheet-v118fix1-drgliv6-v120fix1-mkgreen1-kbbar1-pgm7calcsearch1-plainx1-plainxalign1-v121fix1-kbbar2-v122fix1-v122fix2-kxliv2-tilefix1-hdrfix1-nopilot1-animplay1-tg7search1-iglunslop4-rustpdf1-drgaz1-introform4-hdrfix2-kbtabs1-lazyparity1-phaco1-am13dragfade-drgcompact1-insgatefl1-ins10v2-tg9srchfix1-anonreject1-askfirst1-locimg1-keepgguf1-notester1-apihdr1-am14testme-deckkey1-acready1-usprice1-pacsai2-atoz2-pdffix1-readpaper1";
>>>>>>> origin/main

self.addEventListener("install", function () {
  self.skipWaiting();
});

// ── Web Push (payloadless): on push, pull the latest update and show a banner. ──
self.addEventListener("push", function (e) {
  e.waitUntil((async function () {
    var title = "StewardMD", body = "New medical update", url = "/", tag = "smd-update";
    try {
      if (e.data) { var d = e.data.json(); title = d.title || title; body = d.body || body; url = d.url || url; if (d.tag) tag = d.tag; }
      else {
        var r = await fetch("/api/updates", { cache: "no-store" });
        var j = await r.json(); var it = (j.items || [])[0];
        if (it) { title = it.title || title; body = (it.source ? it.source + " · " : "") + (it.category || "update"); tag = "smd-" + it.id; }
      }
    } catch (x) {}
    return self.registration.showNotification(title, {
      body: body, icon: "/android-chrome-192x192.png", badge: "/favicon-32x32.png",
      tag: tag, renotify: true, data: { url: url }
    });
  })());
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (cls) {
    for (var i = 0; i < cls.length; i++) { if ("focus" in cls[i]) { try { cls[i].navigate && cls[i].navigate(url); } catch (x) {} return cls[i].focus(); } }
    return self.clients.openWindow(url);
  }));
});

// Reload open tabs on activate ONLY for a genuine UPGRADE — i.e. a previous
// stewardmd-* cache existed before this version took over. On a FIRST install
// there is nothing stale to refresh, so reloading is pointless AND harmful: it
// races the initial page load, giving first-time users a reload flash and, under
// automation/some browsers, momentarily blanking the tab (about:blank). Pure +
// unit-tested (test/sw-activate.test.mjs).
function swShouldReloadClients(cacheKeys, currentCache) {
  return Array.isArray(cacheKeys) && cacheKeys.some(function (k) {
    return k !== currentCache && /^stewardmd-/.test(k);
  });
}
// The caches this worker may delete on activate: ONLY its own earlier versions (stewardmd-*). Everything else in
// Cache Storage belongs to a feature, not to the app shell, and must survive an app update: the Atlas offline downloads
// (atlas2d-*, atlas3d-v1), the on-device model files (thorex-models), Duty Pack offline assets (smd-dutypack-v1), and the pictures loaded from R2 (smd-media-v1).
// Deleting every non-current cache, as this did before 2026-11-12, wiped all of them on every update. Pure + unit-tested.
function swStaleCaches(cacheKeys, currentCache) {
  return (Array.isArray(cacheKeys) ? cacheKeys : []).filter(function (k) { return k !== currentCache && /^stewardmd-/.test(k); });
}
self.addEventListener("activate", function (e) {
  e.waitUntil((async function () {
    var keys = await caches.keys();                       // captured BEFORE deletion (holds old versions)
    var upgrade = swShouldReloadClients(keys, CACHE);
    await Promise.all(swStaleCaches(keys, CACHE).map(function (k) { return caches.delete(k); }));
    await self.clients.claim();
    // Only force a reload on a real version upgrade, and only for real http(s)
    // window clients (never about:blank / non-navigable clients).
    if (!upgrade) return;
    try {
      var cls = await self.clients.matchAll({ type: "window" });
      cls.forEach(function (c) {
        if (c && typeof c.url === "string" && /^https?:/.test(c.url)) { try { c.navigate(c.url); } catch (err) {} }
      });
    } catch (err) {}
  })());
});

self.addEventListener("message", function (e) {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }

  // Only handle same-origin requests. Firebase/gstatic/API/fonts pass straight through.
  if (url.origin !== self.location.origin) return;

  // NEVER cache API responses (e.g. /api/ghis/* carries live PHI — labs, radiology,
  // patient lists). Let them go straight to the network so nothing is persisted.
  if (url.pathname.indexOf("/api/") === 0) return;
  // Media needs byte-range (206) replies; a cached full response breaks playback in WebKit.
  if (req.headers.get("range") || /\.mp4$/.test(url.pathname)) return;

  // RadioAnatome 3D geometry (/atlas/3d/*.bin.gz, ~31 MB in total) is fetched on demand by
  // atlas3d.js. Keep it out of the versioned SW cache: every CACHE bump would otherwise
  // re-download it, and the HTTP cache already serves repeat opens.
  if (url.pathname.indexOf("/atlas/3d/") === 0 && /\.bin\.gz$/.test(url.pathname)) return;

  var isHTML = req.mode === "navigate" || (req.headers.get("accept") || "").indexOf("text/html") !== -1;

  if (isHTML) {
    // NETWORK-FIRST, bypassing the browser HTTP cache so the freshest index.html
    // (and thus the freshest ?v=goldN asset refs) always wins; cache is offline fallback.
    e.respondWith((async function () {
      try {
        var net = await fetch(url.pathname + url.search, { cache: "no-store", credentials: "same-origin" });
        // A redirected response (e.g. Cloudflare Pages clean-URL 308 on "/admin/") CANNOT be
        // returned from a service worker for a navigation — Safari rejects it with
        // "Response served by service worker has redirections". Rebuild it as a fresh,
        // non-redirected response so the navigation succeeds.
        if (net && net.redirected) {
          var buf = await net.arrayBuffer();
          net = new Response(buf, { status: net.status, statusText: net.statusText, headers: net.headers });
        }
        if (net && net.status === 200) {
          var copy = net.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return net;
      } catch (err) {
        var cached = await caches.match(req);
        return cached || (await caches.match("/index.html")) || Response.error();
      }
    })());
    return;
  }

  // STATIC ASSETS: stale-while-revalidate.
  e.respondWith((async function () {
    var cached = await caches.match(req);
    var fetchP = fetch(req).then(function (net) {
      if (net && net.status === 200 && (net.type === "basic" || net.type === "default")) {
        var copy = net.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return net;
    }).catch(function () { return cached; });
    return cached || fetchP;
  })());
});
