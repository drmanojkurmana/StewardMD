/* StewardMD — GHIS Ward Sync (drop-in module)
 * Auto-injects the 🏥 Ward button, per-doctor GHIS login, lab drawer + radiology.
 * Backend: same-origin /api/ghis (Cloudflare Pages Function) in production;
 *          http://localhost:3456 on localhost for dev. Override via window.GHIS_PROXY.
 * Each doctor signs in with their own GHIS id/password (never stored); the
 * session is short-lived and the ⏻ button logs out.
 *
 * Use:  <script src="ghis-ward.js"></script>   (place before </body>)
 * Optional: set  window.GHIS_BUTTON_SELECTOR = '#myHeader'  BEFORE this script
 *           to mount the button inside your own header instead of floating.
 * Generated from StewardMD v4 — do not edit by hand; regenerate from source.
 */
(function () {
  if (window.__ghisWardLoaded) return;
  window.__ghisWardLoaded = true;
  function wIco(n){ return (window.ICONS && ICONS.get) ? ICONS.get(n) : ""; }

  var CSS = ".ghis-retry{background:none;border:none;min-height:40px;padding:6px 8px;color:var(--teal,#0e6e63);font:700 13.5px var(--sans,system-ui);text-decoration:underline;cursor:pointer}\n#ghisPanel {\n  position: fixed; inset: 0; z-index: 18000;\n  background: var(--paper, #ffffff); display: flex; flex-direction: column;\n  transform: translateX(100%);\n  transition: transform 0.3s cubic-bezier(.4,0,.2,1);\n}\n#ghisPanel.open { transform: translateX(0); }\n.ghis-header {\n  display: flex; align-items: center; gap: 10px;\n  padding: calc(14px + env(safe-area-inset-top)) 16px 14px; border-bottom: 1px solid var(--line, #e2e8f0);\n  background: var(--panel, #f8fafc); flex-shrink: 0;\n}\n.ghis-back { background: none; border: none; cursor: pointer; font-size: 20px; color: var(--teal, #14b8a6); padding: 4px 8px; }\n.ghis-title { flex: 1; font-size: 16px; font-weight: 700; color: var(--ink, #0f172a); display: flex; align-items: center; gap: 8px; }\n.ghis-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }\n.ghis-dot-off { background: #aaa; }\n.ghis-dot-on { background: #22c55e; box-shadow: 0 0 6px #22c55e88; }\n.ghis-refresh-btn { background: none; border: 1px solid var(--line, #e2e8f0); border-radius: 8px; cursor: pointer; font-size: 16px; color: var(--teal, #14b8a6); padding: 4px 10px; }\n.ghis-body { flex: 1; overflow-y: auto; padding: 16px; }\n.ghis-setup-card { background: var(--panel, #f8fafc); border: 1px solid var(--line, #e2e8f0); border-radius: 14px; padding: 20px; max-width: 480px; margin: 20px auto; }\n.ghis-setup-title { font-size: 15px; font-weight: 700; color: var(--ink, #0f172a); margin-bottom: 14px; }\n.ghis-setup-sub { font-size: 12px; color: var(--slate, #64748b); margin: -8px 0 14px; }\n.ghis-login-input { width: 100%; background: var(--paper, #ffffff); border: 1px solid var(--line, #e2e8f0); border-radius: 8px; color: var(--ink, #0f172a); font-size: 14px; padding: 11px; box-sizing: border-box; margin-bottom: 10px; }\n.ghis-login-input:focus { outline: none; border-color: var(--teal, #14b8a6); }\n.ghis-remember { display: flex; align-items: center; gap: 7px; font-size: 13px; color: var(--slate, #64748b); margin-bottom: 4px; cursor: pointer; }\n.ghis-remember input { width: 15px; height: 15px; }\n.ghis-setup-steps { display: flex; flex-direction: column; gap: 10px; margin-bottom: 16px; }\n.ghis-step { font-size: 13px; color: var(--slate, #64748b); display: flex; gap: 10px; align-items: flex-start; }\n.ghis-step-num { background: var(--teal, #14b8a6); color: #fff; border-radius: 50%; width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; flex-shrink: 0; margin-top: 1px; }\n.ghis-step code { background: var(--paper, #ffffff); border: 1px solid var(--line, #e2e8f0); border-radius: 5px; padding: 1px 5px; font-size: 12px; color: var(--teal, #14b8a6); }\n.ghis-cookie-input { width: 100%; min-height: 80px; background: var(--paper, #ffffff); border: 1px solid var(--line, #e2e8f0); border-radius: 8px; color: var(--ink, #0f172a); font-size: 11px; padding: 8px; box-sizing: border-box; resize: vertical; font-family: monospace; }\n.ghis-connect-btn { margin-top: 10px; width: 100%; background: var(--teal, #14b8a6); color: #fff; border: none; border-radius: 10px; padding: 11px; font-size: 14px; font-weight: 700; cursor: pointer; }\n.ghis-connect-btn:hover { opacity: 0.88; }\n.ghis-setup-error { color: #ef4444; font-size: 12px; margin-top: 8px; min-height: 16px; }\n.ghis-logout-btn { background: none; border: 1px solid var(--line, #e2e8f0); border-radius: 8px; cursor: pointer; font-size: 14px; color: var(--slate, #64748b); padding: 6px 10px; }\n.ghis-filter-row { display: flex; gap: 8px; margin-bottom: 8px; }\n.ghis-filter-input { flex: 1; background: var(--panel, #f8fafc); border: 1px solid var(--line, #e2e8f0); border-radius: 8px; color: var(--ink, #0f172a); padding: 8px 12px; font-size: 13px; }\n.ghis-filter-row2 { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 8px; margin-bottom: 8px; }\n@media (min-width: 560px) { .ghis-filter-row2 { grid-template-columns: minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1fr); } }\n.ghis-filter-sel { min-width: 0; background: var(--panel, #f8fafc); border: 1px solid var(--line, #e2e8f0); border-radius: 8px; color: var(--ink, #0f172a); padding: 8px 10px; font-size: 12.5px; cursor: pointer; }\n.ghis-filter-sel:focus { outline: none; border-color: var(--teal, #14b8a6); }\n.ghis-count { font-size: 12px; color: var(--slate, #64748b); margin: 0 2px 10px; font-weight: 600; }\n.ghis-pt-list { display: flex; flex-direction: column; gap: 8px; }\n.ghis-pt-card { background: var(--panel, #f8fafc); border: 1px solid var(--line, #e2e8f0); border-radius: 12px; padding: 12px 14px; cursor: pointer; transition: border-color 0.15s; }\n.ghis-pt-card:hover { border-color: var(--teal, #14b8a6); }\n.ghis-pt-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }\n.ghis-pt-name { font-size: 14px; font-weight: 700; color: var(--ink, #0f172a); }\n.ghis-pt-status { font-size: 11px; padding: 2px 8px; border-radius: 20px; font-weight: 600; white-space: nowrap; }\n.ghis-status-occupied { background: #dcfce7; color: #16a34a; }\n.ghis-status-bed { background: #fef9c3; color: #b45309; }\n.ghis-status-discharge { background: #fee2e2; color: #dc2626; }\n.ghis-status-other { background: var(--paper, #ffffff); color: var(--slate, #64748b); }\n.ghis-pt-meta { font-size: 12px; color: var(--slate, #64748b); margin-top: 4px; }\n.ghis-pt-dept { font-size: 12px; color: var(--teal, #14b8a6); font-weight: 600; margin-top: 2px; }\n.ghis-pt-actions { margin-top: 10px; }\n.ghis-pt-call { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--teal, #14b8a6); background: transparent; color: var(--teal, #14b8a6); font: 700 12px var(--sans, system-ui); padding: 7px 14px; border-radius: 8px; cursor: pointer; }\n.ghis-pt-call:active { transform: scale(0.96); }\n.ghis-pt-call:disabled { opacity: 0.5; }\n.ghis-pt-call svg { width: 15px; height: 15px; }\n.ghis-loading { text-align: center; color: var(--slate, #64748b); font-size: 13px; padding: 30px; }\n.ghis-empty { text-align: center; color: var(--slate, #64748b); font-size: 13px; padding: 30px; }\n/* Lab drawer */\n#ghisWard { position: relative; }\n.ghis-lab-drawer { position: fixed; inset: 0; background: var(--paper, #ffffff); z-index: 18001; display: flex; flex-direction: column; }\n.ghis-lab-header { display: flex; align-items: center; gap: 10px; padding: calc(12px + env(safe-area-inset-top)) 16px 12px; border-bottom: 1px solid var(--line, #e2e8f0); background: var(--panel, #f8fafc); flex-shrink: 0; }\n.ghis-back-sm { background: none; border: none; cursor: pointer; font-size: 14px; color: var(--teal, #14b8a6); font-weight: 700; padding: 4px 8px; }\n.ghis-lab-title { font-size: 14px; font-weight: 700; color: var(--ink, #0f172a); }\n.ghis-lab-body { padding: 14px 16px; flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; }\n.ghis-lab-group { margin-bottom: 14px; }\n.ghis-lab-group-name { font-size: 12px; font-weight: 700; color: var(--teal, #14b8a6); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 6px; }\n.ghis-lab-row { display: flex; justify-content: space-between; align-items: center; padding: 7px 0; border-bottom: 1px solid var(--line, #e2e8f0); font-size: 13px; }\n.ghis-lab-test { color: var(--ink, #0f172a); }\n.ghis-lab-val { font-weight: 700; }\n.ghis-lab-val.abnormal { color: #ef4444; }\n.ghis-lab-date { font-size: 11px; color: var(--slate, #64748b); }\n.ghis-lab-empty { color: var(--slate, #64748b); font-size: 13px; text-align: center; padding: 20px; }\n.ghis-lab-count { font-size: 12px; color: var(--slate, #64748b); margin-bottom: 10px; }\n.ghis-lab-order { border: 1px solid var(--line, #e2e8f0); border-radius: 8px; padding: 10px 12px; margin-bottom: 6px; cursor: pointer; transition: background .12s; }\n.ghis-lab-order:hover { background: rgba(20,184,166,0.05); }\n.ghis-lab-order.open { border-color: var(--teal, #14b8a6); background: rgba(20,184,166,0.04); }\n.ghis-lab-order-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }\n.ghis-lab-order-name { font-weight: 600; font-size: 13px; color: var(--ink, #0f172a); }\n.ghis-lab-order-dept { font-size: 11px; color: var(--slate, #64748b); white-space: nowrap; }\n.ghis-lab-detail { margin-top: 8px; padding-top: 6px; border-top: 1px dashed var(--line, #e2e8f0); }\n.ghis-lab-detail-empty { color: var(--slate, #64748b); font-size: 12px; padding: 6px 0; }\n.ghis-lab-abx { font-size: 12px; color: var(--ink, #0f172a); background: rgba(20,184,166,0.06); border-radius: 6px; padding: 6px 8px; margin: 4px 0 8px; white-space: pre-wrap; }\n.ghis-lab-section-title { font-size: 13px; font-weight: 700; color: var(--ink, #0f172a); margin: 4px 0 10px; }\n.ghis-rad-order { border-color: rgba(99,102,241,0.35); }\n.ghis-rad-order:hover { background: rgba(99,102,241,0.05); }\n.ghis-rad-order.open { border-color: #6366f1; background: rgba(99,102,241,0.05); }\n.ghis-rad-meta { font-size: 11px; color: var(--slate, #64748b); margin-bottom: 6px; }\n.ghis-rad-report { font-size: 13px; line-height: 1.5; color: var(--ink, #0f172a); white-space: pre-wrap; }\n.ghis-rad-divider { height: 1px; background: var(--line, #e2e8f0); margin: 14px 0; }\n/* dark mode overrides */\nbody.dark .ghis-status-occupied { background: #14532d; color: #86efac; }\nbody.dark .ghis-status-bed { background: #451a03; color: #fcd34d; }\nbody.dark .ghis-status-discharge { background: #450a0a; color: #fca5a5; }\n\n.ghis-ward-fab {\n  position: fixed; bottom: calc(20px + env(safe-area-inset-bottom)); right: 20px; z-index: 17000;\n  display: inline-flex; align-items: center; gap: 6px;\n  padding: 10px 16px; border: none; border-radius: 999px; cursor: pointer;\n  background: var(--teal, #14b8a6); color: #fff; font-size: 14px; font-weight: 600;\n  box-shadow: 0 4px 14px rgba(0,0,0,0.18); font-family: inherit;\n}\n.ghis-ward-fab:hover { filter: brightness(1.05); }\n/* App-consistent header + control icons (SVG, no emoji) */\n#ghisPanel .ghis-header svg { width: 20px; height: 20px; }\n.ghis-back, .ghis-refresh-btn { display: inline-flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 50%; padding: 0; transition: transform .1s ease; }\n.ghis-back { border: 1px solid var(--line, #e2e8f0); background: var(--paper, #fff); color: var(--teal, #14b8a6); }\n.ghis-back:active, .ghis-refresh-btn:active, .ghis-logout-btn:active { transform: scale(0.93); }\n.ghis-title svg { width: 20px; height: 20px; color: var(--teal, #14b8a6); flex: 0 0 auto; }\n.ghis-flip { display: inline-flex; }\n.ghis-flip svg { transform: scaleX(-1); }\n.ghis-logout-btn { display: inline-flex; align-items: center; justify-content: center; width: 40px; }\n.ghis-logout-btn svg { width: 18px; height: 18px; }\n.ghis-back-sm { display: inline-flex; align-items: center; gap: 5px; }\n.ghis-back-sm svg { width: 15px; height: 15px; }\n";
  var PANEL_HTML = "<div id=\"ghisPanel\">\n  <div class=\"ghis-header\">\n    <button class=\"ghis-back\" onclick=\"closeGHIS();try{window.SMD_showHome&&window.SMD_showHome()}catch(e){}\" aria-label=\"Back to home\">{{ic:back}}</button>\n    <div class=\"ghis-title\"><div class=\"ghis-ttl\"><b id=\"ghisTtl\">Ward Sync</b><small id=\"ghisSubTtl\"></small></div><span id=\"ghisConnDot\" class=\"ghis-dot ghis-dot-off\"></span></div>\n    <button class=\"ghis-refresh-btn\" id=\"ghisWatchedBtn\" onclick=\"if(window.SMD_WATCH&&window.SMD_WATCH.openManager)window.SMD_WATCH.openManager();else alert('Sign in with your Google/Apple account to see watched patients.')\" title=\"Lab Watch 24/7, background lab alerts\" aria-label=\"Lab Watch\">{{ic:bell}}</button>\n    <button class=\"ghis-refresh-btn\" id=\"ghisRefreshBtn\" onclick=\"ghisRefresh()\" title=\"Refresh\" aria-label=\"Refresh\">{{ic:refresh}}</button>\n  </div>\n\n  <div id=\"ghisSetup\" class=\"ghis-body\">\n    <div class=\"ghis-setup-card\">\n      <div class=\"ghis-setup-title\">Sign in to GHIS</div>\n      <div class=\"ghis-setup-sub\">Use your own GITAM HIS login.</div>\n      <input id=\"ghisUserId\" class=\"ghis-login-input\" type=\"text\" autocomplete=\"username\" placeholder=\"GHIS User ID\">\n      <input id=\"ghisPassword\" class=\"ghis-login-input\" type=\"password\" autocomplete=\"current-password\" placeholder=\"Password\"\n             onkeydown=\"if(event.key==='Enter') ghisConnect()\">\n      <div class=\"ghis-setup-sub\" style=\"margin:2px 0 12px\">Your password is used only to sign in and is never stored on our servers. If your session times out, just sign in again.</div>\n      <button class=\"ghis-connect-btn\" onclick=\"ghisConnect()\">Sign in</button>\n      <div id=\"ghisSetupError\" class=\"ghis-setup-error\"></div>\n    </div>\n  </div>\n\n  <div id=\"ghisWard\" class=\"ghis-body\" style=\"display:none;\">\n    <div id=\"ghisAddTarget\" style=\"display:none;align-items:center;box-sizing:border-box;margin:0 0 10px;padding:8px 10px;border:1px solid var(--line,#e4eae8);border-radius:10px;background:var(--paper,#f6f8f6)\"></div>\n    <label class=\"ghis-filter-row ghis-sbox\"><svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"6\"/><path d=\"M20 20l-4.5-4.5\"/></svg><input id=\"ghisSearchPt\" data-phi-input class=\"ghis-filter-input\" placeholder=\"Name, ID or bed\" oninput=\"ghisApplyFilters()\" /></label>\n    <div class=\"ghis-chips\" id=\"ghisChips\"><button type=\"button\" class=\"ghis-chip on\" id=\"ghisChipAll\" onclick=\"ghisClearFilters()\">All</button><button type=\"button\" class=\"ghis-chip\" id=\"ghisFToggle\" onclick=\"ghisToggleFilters()\" aria-expanded=\"false\" aria-controls=\"ghisFilterPanel\"><svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" aria-hidden=\"true\"><path d=\"M4 6h16M7 12h10M10 18h4\"/></svg><span>Filters</span><b id=\"ghisFCount\" hidden></b></button><button type=\"button\" class=\"ghis-chip\" id=\"ghisChipSel\" onclick=\"GHIS.toggleSelMode()\" aria-pressed=\"false\">Select</button></div>\n    <div id=\"ghisFilterPanel\" class=\"ghis-fpanel\" hidden>\n      <label class=\"ghis-fl\" data-fl=\"ghisFFloor\"><span>Floor</span><select id=\"ghisFFloor\" class=\"ghis-filter-sel\" onchange=\"ghisApplyFilters()\"><option value=\"\">All floors</option></select></label>\n      <label class=\"ghis-fl\" data-fl=\"ghisFWard\"><span>Ward</span><select id=\"ghisFWard\" class=\"ghis-filter-sel\" onchange=\"ghisApplyFilters()\"><option value=\"\">All wards</option></select></label>\n      <label class=\"ghis-fl\" data-fl=\"ghisFBranch\"><span>Department</span><select id=\"ghisFBranch\" class=\"ghis-filter-sel\" onchange=\"ghisApplyFilters()\"><option value=\"\">All departments</option></select></label>\n      <label class=\"ghis-fl\" data-fl=\"ghisFDoctor\"><span>Doctor</span><select id=\"ghisFDoctor\" class=\"ghis-filter-sel\" onchange=\"ghisApplyFilters()\"><option value=\"\">All doctors</option></select></label>\n      <label class=\"ghis-fl\" data-fl=\"ghisFStatus\"><span>Status</span><select id=\"ghisFStatus\" class=\"ghis-filter-sel\" onchange=\"ghisApplyFilters()\"><option value=\"\">Any status</option></select></label>\n      <label class=\"ghis-fl\" data-fl=\"ghisFGender\"><span>Gender</span><select id=\"ghisFGender\" class=\"ghis-filter-sel\" onchange=\"ghisApplyFilters()\"><option value=\"\">All genders</option><option value=\"m\">Male</option><option value=\"f\">Female</option></select></label>\n      <label class=\"ghis-fl\" data-fl=\"ghisFSort\"><span>Sort</span><select id=\"ghisFSort\" class=\"ghis-filter-sel\" onchange=\"ghisApplyFilters()\"><option value=\"\">Hospital order</option><option value=\"bed\">Bed</option><option value=\"name\">Name A to Z</option><option value=\"ward\">Ward</option><option value=\"floor\">Floor</option><option value=\"doctor\">Doctor</option></select></label>\n      <button class=\"ghis-fclear\" type=\"button\" onclick=\"ghisClearFilters()\">Clear all filters</button>\n      <button class=\"ghis-signout\" type=\"button\" onclick=\"showGhisScreen('hospital')\">Change hospital</button>\n      <button class=\"ghis-signout\" type=\"button\" onclick=\"ghisDisconnect()\">Sign out of this hospital</button>\n    </div>\n    <div id=\"ghisActiveF\" class=\"ghis-activef\"></div>\n    <div id=\"ghisCount\" class=\"ghis-count\"></div>\n\n    <div id=\"ghisPatientList\" class=\"ghis-pt-list\"></div>\n\n    <div id=\"ghisLabDrawer\" class=\"ghis-lab-drawer\" style=\"display:none;\">\n      <div class=\"ghis-lab-header\">\n        <button class=\"ghis-back-sm\" onclick=\"closeLabDrawer()\">{{ic:back}} Back</button>\n        <div class=\"ghis-lab-title\" id=\"ghisLabTitle\"></div>\n      </div>\n      <div id=\"ghisLabBody\" class=\"ghis-lab-body\"></div>\n    </div>\n  </div>\n</div>";

  /* WARDSYNQ HOSPITALS: ONLY WHAT THE SERVER CONFIRMS (window.SMD_WSQ_LINK).
   * A typed code used to be stored on the phone and called "linked" with no check, and opening it showed
   * the demo hospital as if it were that hospital. Now the list is GET /api/queue/orgs, the same read
   * the OPD hospital chooser uses: hospitals this account owns or is a member of, or the one hospital a
   * staff session belongs to. Nothing is stored except the workplace of a hospital the person opened,
   * under the key queue.js and ward.js already share. WARD itself is authorised by the server again. */
  var WSQ = window.SMD_WSQ_LINK = (function () {
    var OLD_KEY = 'smd_wardsynq_hospitals', confirmed = {}, confirmedFor = '';
    // Old unchecked links are removed, never shown and never opened.
    function purgeOld() {
      try { localStorage.removeItem(OLD_KEY); } catch (e) {}
      try { var a = localStorage.getItem('smd_active_hospital_id') || ''; if (a.replace(/"/g, '').toLowerCase().indexOf('smd-') === 0) localStorage.removeItem('smd_active_hospital_id'); } catch (e) {}
    }
    purgeOld();
    function auth() { return window.SMD_HOSPITAL_AUTH || null; }
    function who() {
      var uid = '', st = '';
      try { uid = (window.SMD_AUTH && window.SMD_AUTH.currentUser && window.SMD_AUTH.currentUser.uid) || ''; } catch (e) {}
      try { st = localStorage.getItem('smd_opd_staff_tok') || ''; } catch (e) {}
      return uid + '|' + st;
    }
    function accountToken() {
      var HA = auth();
      if (HA && HA.accountToken) return Promise.resolve(HA.accountToken()).catch(function () { return null; });
      try { var u = window.SMD_AUTH && window.SMD_AUTH.currentUser; if (u && u.getIdToken) return u.getIdToken().catch(function () { return null; }); } catch (e) {}
      return Promise.resolve(null);
    }
    function read(headers) {
      return fetch((window.SMD_API_BASE || '') + '/api/queue/orgs', { headers: headers, cache: 'no-store' }).then(function (r) {
        if (r.status === 401 || r.status === 403) return { state: 'signedout', orgs: [] };
        if (!r.ok) return { state: 'offline', orgs: [] };
        return r.json().then(function (j) {
          if (!j || j.ok !== true || !Array.isArray(j.orgs)) return { state: 'offline', orgs: [] };
          return { state: 'ok', orgs: j.orgs };
        });
      }).catch(function () { return { state: 'offline', orgs: [] }; });
    }
    /* -> { state: 'ok' | 'signedout' | 'offline', orgs: [{ id, name, code }] }. Never rejects. An account
     * and a staff session can both be on one phone, so both are asked; a half answer says so (partial). */
    function hospitals() {
      var HA = auth(), ready = HA && HA.authReady ? HA.authReady(4000) : Promise.resolve();
      return Promise.resolve(ready).then(accountToken).then(function (tok) {
        var staff = ''; try { staff = localStorage.getItem('smd_opd_staff_tok') || ''; } catch (e) {}
        var asks = [], me = who();
        if (tok) asks.push(read({ 'Authorization': 'Bearer ' + tok }));
        if (staff) asks.push(read({ 'X-Staff-Token': staff }));
        if (!asks.length) return { state: 'signedout', orgs: [] };
        return Promise.all(asks).then(function (rs) {
          var ok = rs.filter(function (r) { return r.state === 'ok'; }), seen = {}, orgs = [];
          if (me !== who()) return { state: 'signedout', orgs: [] };   // the person changed while we asked
          if (!ok.length) return { state: rs.some(function (r) { return r.state === 'offline'; }) ? 'offline' : 'signedout', orgs: [] };
          ok.forEach(function (r) {
            r.orgs.forEach(function (o) {
              if (!o || !o.id || o.mode !== 'wardsynq' || seen[o.id]) return;
              seen[o.id] = true; orgs.push({ id: String(o.id), name: String(o.name || 'Hospital'), code: String(o.code || '') });
            });
          });
          confirmed = seen; confirmedFor = me;
          return { state: 'ok', orgs: orgs, partial: rs.some(function (r) { return r.state === 'offline'; }) };
        });
      }).catch(function () { return { state: 'offline', orgs: [] }; });
    }
    function norm(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^SMD/, ''); }
    // A code is only ever matched against the person's own confirmed hospitals; the server has no
    // join-by-code, a hospital adds its staff.
    function find(code) {
      var c = norm(code);
      if (!c) return Promise.resolve({ state: 'empty', org: null });
      return hospitals().then(function (r) {
        if (r.state !== 'ok') return { state: r.state, org: null };
        var hit = r.orgs.filter(function (o) { return norm(o.code) === c; })[0] || null;
        return { state: hit ? 'ok' : (r.partial ? 'offline' : 'notmember'), org: hit };
      });
    }
    function message(state) {
      if (state === 'signedout') return 'Sign in to StewardMD first, then try again.';
      if (state === 'offline') return 'Could not check with the server. Check your connection and try again.';
      if (state === 'empty') return 'Enter your hospital code.';
      if (state === 'noward') return 'The ward is not ready yet. Try again in a moment.';
      return 'You are not a member of a hospital with this code. Ask your hospital admin to add you.';
    }
    // Open the real ward. Only for a hospital confirmed for the person signed in now. -> 'ok' | a refusal state.
    function open(orgId) {
      orgId = String(orgId || '');
      if (!orgId || !confirmed[orgId] || confirmedFor !== who()) return 'notmember';
      if (!(window.WARD && window.WARD.open)) return 'noward';
      // The remembered hospital, exactly as queue.js pickwsq and the alert screen write it.
      try { localStorage.setItem('smd_opd_workplace', 'wardsynq:' + orgId); } catch (e) {}
      try { if (window.SMD_WSQ_PUSH && window.SMD_WSQ_PUSH.bind) window.SMD_WSQ_PUSH.bind(orgId, true); } catch (e) {}
      try { if (window.closeGHIS) window.closeGHIS(); } catch (e) {}
      window.WARD.open({ orgId: orgId });
      return 'ok';
    }
    return { hospitals: hospitals, find: find, open: open, message: message, purgeOld: purgeOld };
  })();

  function inject() {
    var GHIS = window.GHIS = window.GHIS || {};
    if (!document.getElementById('ghisPanel')) {
      var style = document.createElement('style');
      style.setAttribute('data-ghis', '1');
      style.textContent = CSS;
      document.head.appendChild(style);

      var holder = document.createElement('div');
      // Swap {{ic:name}} tokens for the app's shared SVG icon set (no emoji, per house style).
      // "back" reuses the arrow icon flipped horizontally (no dedicated left-arrow in the set).
      holder.innerHTML = PANEL_HTML.replace(/\{\{ic:([a-z]+)\}\}/g, function (_, n) {
        if (n === 'back') return '<span class="ghis-flip">' + wIco('arrow') + '</span>';
        return wIco(n);
      });
      while (holder.firstChild) document.body.appendChild(holder.firstChild);

      // Hospital picker + "Add your hospital" request form, inserted BEFORE the GHIS login
      // so Ward Sync first asks which hospital (GIMSR → GHIS login; others → request form).
      (function () {
        var setup = document.getElementById('ghisSetup');
        if (!setup || document.getElementById('ghisHospital')) return;
        var wrap = document.createElement('div');
        wrap.innerHTML =
          '<div id="ghisHospital" class="ghis-body">' +
            '<div style="display:flex;background:var(--panel,#f8fafc);border:1px solid var(--line,#e2e8f0);border-radius:12px;padding:4px;margin-bottom:16px;gap:4px">' +
              '<div style="flex:1;text-align:center;padding:9px;border-radius:9px;background:var(--teal,#0e6e63);color:#fff;font-weight:700;font-size:13.5px">' + wIco("hospital") + ' Select hospital</div>' +
              '<button onclick="ghisOpenMyWard()" style="flex:1;text-align:center;padding:9px;border-radius:9px;background:transparent;border:none;color:var(--slate,#64748b);font-weight:700;font-size:13.5px;font-family:inherit;cursor:pointer">' + wIco("pulse") + ' My Units</button>' +
            '</div>' +
            '<div class="ghis-setup-card">' +
              '<div class="ghis-setup-title">Select your hospital</div>' +
              '<div class="ghis-setup-sub">Choose your hospital to connect its ward + labs.</div>' +
              '<div class="ghis-setup-sub" style="font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--teal,#0e6e63);margin:14px 0 4px">Your WardSynQ hospitals</div>' +
              '<div id="ghisWardSynqHosp"></div>' +
              '<div class="ghis-setup-sub" style="font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--teal,#0e6e63);margin:14px 0 4px">Linked Hospitals (Agent Adapters &amp; Feeds)</div>' +
              '<button class="ghis-connect-btn" onclick="ghisSelectHospital(\'gimsr\')">' + wIco("hospital") + ' GIMSR</button>' +
              '<div class="ghis-setup-sub" style="margin:6px 0 4px">GITAM Institute of Medical Sciences · sign in with GHIS</div>' +
              '<div id="ghisAdapterHosp"></div>' +
              '<div id="ghisConnectHosp"></div>' +
              '<div class="ghis-setup-sub" style="font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--slate,#64748b);margin:14px 0 4px">Demo Sandbox</div>' +
              '<button class="ghis-connect-btn" style="background:var(--paper,#f6f8f6);color:var(--ink,#0f172a);border:1px solid var(--line,#e4eae8)" onclick="ghisSelectHospital(\'stewardmd\')">' + wIco("hospital") + ' StewardMD Hospital</button>' +
              '<div class="ghis-setup-sub" style="margin:6px 0 4px">25 demo patients, 5 wards, no login needed: for live demos</div>' +
              '<div class="ghis-setup-sub" style="font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--teal,#0e6e63);margin:16px 0 4px">Connect New Hospital</div>' +
              '<button class="ghis-connect-btn" style="background:transparent;color:var(--teal,#0e6e63);border:1.5px solid var(--teal,#0e6e63)" onclick="if(window.SMD_openAgentConnect)window.SMD_openAgentConnect();else showGhisScreen(\'addhospital\')">' + wIco("plus") + ' Add your hospital</button>' +
            '</div>' +
          '</div>' +
          '<div id="ghisAddHospital" class="ghis-body" style="display:none;">' +
            '<div class="ghis-setup-card">' +
              '<button class="ghis-back-sm" onclick="showGhisScreen(\'hospital\')">← Back</button>' +
              '<div class="ghis-setup-title" style="margin-top:8px">Add your hospital</div>' +
              '<button class="ghis-connect-btn" onclick="ghisOpenConnectConsole()">' + wIco("hospital") + ' Connect an EMR now (self-service)</button>' +
              '<div class="ghis-setup-sub">Tell us your hospital + EMR and we\'ll set up Ward Sync for you.</div>' +
              '<input id="ghReqHosp" class="ghis-login-input" placeholder="Hospital name">' +
              '<input id="ghReqEmr" class="ghis-login-input" placeholder="EMR / HIS system (if known)">' +
              '<input id="ghReqName" class="ghis-login-input" placeholder="Your name">' +
              '<input id="ghReqEmail" class="ghis-login-input" type="email" placeholder="Your email">' +
              '<textarea id="ghReqMsg" class="ghis-login-input" rows="3" placeholder="Contact person, API docs link, anything else…"></textarea>' +
              '<button class="ghis-connect-btn" onclick="ghisSubmitHospitalRequest()">Send request</button>' +
              '<div id="ghReqStatus" class="ghis-setup-sub" style="margin-top:8px"></div>' +
            '</div>' +
          '</div>';
        while (wrap.firstChild) setup.parentNode.insertBefore(wrap.firstChild, setup);
      })();
    }

    // Ward Sync now lives inside the Home "Hospital" hub tile, so the floating Ward FAB is retired to avoid
    // a duplicate entry point. Only mounted if a host explicitly opts in via window.GHIS_BUTTON_SELECTOR.
    var sel = window.GHIS_BUTTON_SELECTOR, host = sel ? document.querySelector(sel) : null;
    if (host && !document.getElementById('ghisBtn')) {
      var btn = document.createElement('button');
      btn.id = 'ghisBtn'; btn.className = 'ghis-ward-fab'; btn.title = 'GHIS Ward Sync';
      btn.innerHTML = wIco("hospital") + ' Ward';
      btn.addEventListener('click', function () { window.openGHIS(); });
      host.appendChild(btn);
    }

    initGHIS();
  }

  function initGHIS() {
    if (window.__ghisInitDone) return;
    window.__ghisInitDone = true;
    function wIco(n){ return (window.ICONS && ICONS.get) ? ICONS.get(n) : ""; }
    var GHIS = window.GHIS = window.GHIS || {};

    /* ===== GHIS module (verbatim from StewardMD v4) ===== */
    (function() {
      // Backend: local Node proxy during dev (localhost), same-origin Cloudflare
      // Function in production. Override with window.GHIS_PROXY if needed.
      var _host = location.hostname;
      // NOTE: in the native app the WebView origin is https://localhost, so _host is
      // "localhost" — that must NOT trigger the dev proxy (localhost:3456 isn't running
      // on the phone → "Server not reachable"). Native uses /api/ghis (native-bridge
      // rewrites it to stewardmd.in via CapacitorHttp).
      var PROXY = window.GHIS_PROXY || ((!window.SMD_IS_NATIVE && (_host === 'localhost' || _host === '127.0.0.1'))
        ? 'http://localhost:3456'
        : '/api/ghis');
      var _patients = [];
      var _connectCtx = null;   // {tid,cid,name} when the roster is from a Connect (FHIR) hospital; null for GHIS
      var _adapterCtx = null;   // {tid, conn, label, origin, replay, sessionId} when the roster came from an approved Connect Agent adapter
      var _addedPids = {};   // ward patientIds ticked "add to dashboard" this session (checkbox state)
      var _connected = false;
      // Set by GHIS.loadDemoHospital() (demo-hospital.js) to { patients:[raw shape], labsByPatientId }.
      // authFetch() short-circuits to demoFetch() while this is non-null — no network call, no
      // credential, entirely local. Cleared on sign-out (ghisDisconnect).
      var DEMO = null;
      // Which ward list was asked for last. A slow list must not land under another hospital, the demo included.
      var _listGen = 0;
      function isDemoPid(pid) {
        return !!(DEMO && DEMO.patients && DEMO.patients.some(function (p) { return String(p.patientId) === String(pid); }));
      }
      // Leaving the demo for any real hospital: its patients go, so none can sit under a real name.
      function clearDemo() {
        if (!DEMO) return;
        DEMO = null; _patients = []; _connected = false; _addedPids = {}; GHIS._sel = {}; _listGen++;
        try { dot(false); } catch (e) {}
        try { GHIS.clearSelectedPatient(); } catch (e) {}
        // Nothing of the demo stays on screen once its banner is gone: a background sign-in ends the demo too.
        try {
          var l = document.getElementById('ghisPatientList'), dr = document.getElementById('ghisLabDrawer');
          if (l) l.innerHTML = '<div class="ghis-empty">The demo is closed. Tap Refresh to load the ward list.</div>';
          if (dr) dr.style.display = 'none';
        } catch (e) {}
        renderDemoBanner();
      }
      /* PERMANENT, NO CLOSE BUTTON: on the panel (list, picker) and inside the patient drawer, which
       * covers the panel. It goes only when the demo patients do. */
      function renderDemoBanner() {
        [['ghisDemoBar', 'ghisPanel', '.ghis-header'], ['ghisDemoBarPt', 'ghisLabDrawer', '.ghis-lab-header']].forEach(function (x) {
          var el = document.getElementById(x[0]), host = document.getElementById(x[1]);
          if (!DEMO) { if (el && el.parentNode) el.parentNode.removeChild(el); return; }
          if (el || !host) return;
          var head = host.querySelector(x[2]);
          el = document.createElement('div'); el.id = x[0]; el.setAttribute('role', 'status');
          el.style.cssText = 'flex:0 0 auto;padding:8px 14px;background:#b45309;color:#fff;font:700 13.5px/1.35 var(--sans,system-ui);text-align:center';
          el.textContent = 'DEMO. These patients are not real.';
          host.insertBefore(el, head ? head.nextSibling : host.firstChild);
        });
      }
      function demoFetch(path) {
        var pm = path.match(/patientId=([^&]+)/);
        var pid = pm ? decodeURIComponent(pm[1]) : null;
        if (/^\/patients/.test(path)) return Promise.resolve(DEMO.patients);
        var CBC = { "Haemoglobin": 1, "Total WBC Count": 1, "Platelet Count": 1 };
        if (/^\/lab\?/.test(path)) {
          // ONE order per day, correctly dated — NOT one giant order per category spanning
          // every day. Rows sharing a date came from the same draw (mkTrend stamps a whole
          // day's panel with one date string), so grouping by that date is exactly right.
          var labs = (pid && DEMO.labsByPatientId[pid]) || [];
          var byDate = {}, dateOrder = [];
          labs.forEach(function (t) { if (!byDate[t.date]) { byDate[t.date] = []; dateOrder.push(t.date); } byDate[t.date].push(t); });
          var orders = [];
          dateOrder.forEach(function (dt) {
            var rows = byDate[dt];
            if (rows.some(function (t) { return CBC[t.test]; })) orders.push({ renderId: "demo-cbc|" + pid + "|" + dt, episodeId: "DEMOEP" + pid, orderDate: dt });
            if (rows.some(function (t) { return !CBC[t.test]; })) orders.push({ renderId: "demo-chem|" + pid + "|" + dt, episodeId: "DEMOEP" + pid, orderDate: dt });
          });
          return Promise.resolve({ orders: orders });
        }
        if (/^\/lab-detail\?/.test(path)) {
          var rm = path.match(/renderId=([^&]+)/);
          var rid = rm ? decodeURIComponent(rm[1]) : "";
          var ridParts = rid.split("|");   // ["demo-cbc"|"demo-chem", pid, date]
          var wantCbc = ridParts[0] === "demo-cbc";
          var wantDate = ridParts[2];
          var all = (pid && DEMO.labsByPatientId[pid]) || [];
          return Promise.resolve({ tests: all.filter(function (t) {
            var inCbc = !!CBC[t.test];
            return (wantCbc ? inCbc : !inCbc) && t.date === wantDate;
          }) });
        }
        if (/^\/radiology\?/.test(path)) {
          var img = (pid && DEMO.imagingByPatientId[pid]) || [];
          return Promise.resolve({ orders: img.map(function (im) { return { resultid: im.resultid, description: im.studyName, date: im.date, printType: "manual" }; }) });
        }
        if (/^\/radiology-report\?/.test(path)) {
          var rrm = path.match(/resultid=([^&]+)/);
          var rrid = rrm ? decodeURIComponent(rrm[1]) : "";
          var found = DEMO.imagingByResultId[rrid];
          return Promise.resolve(found ? { report: found.report, testName: found.studyName, doctor: found.doctor, reported: true } : { error: "not_found" });
        }
        return Promise.resolve({});
      }
    
      // ── auth token (per-doctor GHIS login), persisted so they stay logged in ──
      // Scoped PER signed-in Google account (Firebase uid) so a GHIS login never
      // leaks across accounts on a shared device: account B must NOT inherit
      // account A's GITAM session, and signing back in as A restores A's own
      // session. Mirrors the per-user roster scoping in icu.js.
      var TOKEN_BASE = 'ghis_token';
      function ghisOwner() {
        try { var a = window.SMD_AUTH || (window.firebase && firebase.auth && firebase.auth());
          if (a && a.currentUser && a.currentUser.uid) return a.currentUser.uid; } catch (e) {}
        return 'anon';
      }
      function tokenKey() { return TOKEN_BASE + ':' + ghisOwner(); }
      // One-time migration: fold the legacy unscoped `ghis_token` into whoever the
      // current owner is (preserve an existing signed-in session, don't destroy it).
      (function migrateLegacyToken() {
        try {
          var legacy = localStorage.getItem(TOKEN_BASE);
          if (legacy) {
            if (!localStorage.getItem(tokenKey())) localStorage.setItem(tokenKey(), legacy);
            localStorage.removeItem(TOKEN_BASE);
          }
        } catch (e) {}
      })();
      function getToken() { try { return localStorage.getItem(tokenKey()) || ''; } catch (e) { return ''; } }
      function setToken(t) {
        try { t ? localStorage.setItem(tokenKey(), t) : localStorage.removeItem(tokenKey()); } catch (e) {}
        // Relay the ward session to a paired Wear OS watch (Labs screen). No-op off-native / unpaired.
        try { window.SMD_WEAR && window.SMD_WEAR.setGhisToken(t || ''); } catch (e) {}
      }
      // Firebase ID token (for the Pro gate on /login) — resolves '' when signed-out or unavailable.
      function fbToken() { try { var u = window.SMD_AUTH && window.SMD_AUTH.currentUser; if (u && u.getIdToken) return u.getIdToken().catch(function(){ return ''; }); } catch (e) {} return Promise.resolve(''); }
      // Silent GHIS session refresh: when the short-lived GHIS session times out, re-mint one from
      // the doctor's SERVER-STORED (consented, Lab Watch 24/7) creds via their Firebase identity —
      // NO password prompt. Resolves to a fresh token, or null if it can't (not Firebase-signed-in,
      // or no stored creds → the doctor just logs in again as before).
      function ghisSilentRefresh() {
        return new Promise(function (resolve) {
          try {
            var u = window.SMD_AUTH && window.SMD_AUTH.currentUser;
            if (!u || !u.getIdToken) return resolve(null);
            u.getIdToken().then(function (jwt) {
              fetch(PROXY + '/refresh', { method: 'POST', headers: { 'Authorization': 'Bearer ' + jwt } })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (j) { if (j && j.token) { setToken(j.token); _connected = true; dot(true); resolve(j.token); } else resolve(null); })
                .catch(function () { resolve(null); });
            }).catch(function () { resolve(null); });
          } catch (e) { resolve(null); }
        });
      }
      // Device-stored GHIS credential from the queue's "Remember me" (Keychain/Keystore, NEVER our
      // server). SCOPED PER APP-ACCOUNT (same key the queue writes: 'smd_ghis_rememcred:' + uid) so a
      // remembered login can't leak to a different doctor on a shared device.
      function storedCredLogin() {
        try {
          if (!(window.SMD_SECURE && window.SMD_SECURE.get)) return Promise.resolve(false);
          return window.SMD_SECURE.get('smd_ghis_rememcred:' + ghisOwner()).then(function (raw) {
            var c = null; try { c = raw ? JSON.parse(raw) : null; } catch (e) {}
            if (!c || !c.u || !c.p || !window.GHIS || !window.GHIS.loginWith) return false;
            return window.GHIS.loginWith(c.u, c.p);   // resolves true on success (sets the token)
          }).catch(function () { return false; });
        } catch (e) { return Promise.resolve(false); }
      }
      // NON-UI: resolve true if a live session is ready (silently refreshed, or re-logged-in from a
      // remembered device credential), false otherwise. Opens no panel — the caller owns the UI.
      /* AN ADAPTER SESSION COUNTS AS A SESSION. The patient workspace (Assess) asks ensureSession
       * before it opens; with an agent-built adapter there is no proxy token, so it reopened Ward
       * Sync and Assess looked dead (owner, 2026-09-12). A ward read through an approved adapter
       * keeps the doctor signed in for thirty minutes: the hospital cookies live in the native
       * browser, and every read reopens it without a second login. */
      /* ONE SESSION, HELD. The hand-built adapter (functions/api/ghis/[[path]].js) signs in once, keeps
       * the cookie jar, and slides its session forward on every call so GHIS's ~20-minute idle window
       * never passes. The phone does the same: the hidden browser stays open and signed in for the
       * whole day, a keep-alive re-issues the ward list call every ten minutes, and every patient read
       * goes through that one browser. Closing it after the ward list and reopening it per patient
       * landed on the hospital signed out ("answered its login page", owner's iPhone, 2026-09-17). */
      var ADAPTER_SESSION_MS = 24 * 60 * 60 * 1000;
      var ADAPTER_KEEPALIVE_MS = 10 * 60 * 1000;
      function adapterStopKeepAlive(ctx) { if (ctx && ctx.keepAlive) { clearInterval(ctx.keepAlive); ctx.keepAlive = null; } }
      function adapterCloseBrowser(ctx, plugin) {
        adapterStopKeepAlive(ctx);
        if (!ctx) return;
        ctx.browserOpen = false;
        try { (plugin || connectPlugin()).close(); } catch (e) {}
      }
      function adapterStartKeepAlive(ctx, plugin, rt) {
        adapterStopKeepAlive(ctx);
        ctx.keepAlive = setInterval(function () {
          if (_adapterCtx !== ctx || !ctx.browserOpen || ctx.reading) { if (_adapterCtx !== ctx) adapterStopKeepAlive(ctx); return; }
          ctx.reading = true;
          rt.readWorklist({ plugin: plugin, origin: ctx.origin, replay: ctx.replay }).then(function (patients) {
            ctx.reading = false;
            if (_adapterCtx !== ctx) return;
            ctx.at = Date.now();
            if (patients && patients.length) _patients = patients;
          }, function (e) {
            ctx.reading = false;
            /* The hospital let the session go: say so quietly where the next read will show it; the
             * browser is closed so the next open starts a fresh sign-in instead of reading nothing. */
            if (/not signed in/i.test(String(e && e.message))) { ctx.signedOut = String(e.message); adapterCloseBrowser(ctx, plugin); }
          });
        }, ADAPTER_KEEPALIVE_MS);
      }
      // When a lab result is from. The order row has only a date, so several results of one day could not
      // be put in order. The report carries its collection and report time: use the first of those that
      // has a clock time and fits the order date, else the order date.
      function labWhen(d, o) {
        var ord = (o && (o.orderDate || o.date)) || '', parse = window.ICU && ICU.parseWardDate, od = parse && parse(ord);
        var c = [d && d.collected, d && d.reported];
        for (var i = 0; parse && i < c.length; i++) {
          if (!c[i] || !/\d{1,2}:\d{2}/.test(String(c[i]))) continue;
          var ts = parse(c[i]); if (!ts || ts > Date.now() + 36e5) continue;
          if (!od || (ts > od - 2 * 864e5 && ts < od + 30 * 864e5)) return c[i];
        }
        return ord;
      }
      /* Which hospital is answering the ward calls right now. A patient id means nothing without it: an
       * agent-built adapter for another hospital serves the same /lab paths as GHIS. "" = GHIS itself. */
      function feedHospital() {
        if (DEMO || !adapterSessionFresh()) return '';
        var o = [_adapterCtx.origin].concat(_adapterCtx.origins || []).join(' ');
        return /ghis\.gitam\.edu/i.test(o) ? '' : String(_adapterCtx.host || _adapterCtx.tid || 'adapter');
      }
      function adapterSessionFresh() { return !!(_adapterCtx && _adapterCtx.at && (Date.now() - _adapterCtx.at) < ADAPTER_SESSION_MS); }
      function checkSession() {
        if (adapterSessionFresh()) return Promise.resolve(true);
        if (!getToken()) return storedCredLogin();
        return fetch(PROXY + '/status', { headers: { 'Authorization': 'Bearer ' + getToken() } })
          .then(function (r) { return r.json(); })
          .then(function (s) {
            if (s && s.connected) { _connected = true; try { dot(true); } catch (e) {} return true; }
            return ghisSilentRefresh().then(function (nt) { return nt ? true : storedCredLogin(); });
          })
          .catch(function () { return true; });   // network hiccup: don't force a prompt
      }
      // fetch wrapper that attaches the bearer token; on 401 it tries a SILENT refresh ONCE and
      // retries, only falling back to the login screen if that fails.
      function authFetch(path, opts, _retried) {
        if (DEMO) {
          // A real patient's read (a linked ICU patient refreshing in the background) never gets a demo answer.
          var dpm = /[?&]patientId=([^&]+)/.exec(path);
          if (!dpm || isDemoPid(decodeURIComponent(dpm[1]))) return demoFetch(path);
        }
        opts = opts || {};
        opts.headers = opts.headers || {};
        var t = getToken();
        if (t) opts.headers['Authorization'] = 'Bearer ' + t; else delete opts.headers['Authorization'];
        return fetch(PROXY + path, opts).then(function (r) {
          if (r.status === 401) {
            if (_retried) { setToken(''); _connected = false; dot(false); showScreen('setup'); throw new Error('login_required'); }
            return ghisSilentRefresh().then(function (nt) {
              if (nt) return authFetch(path, opts, true);   // fresh session → retry once (Authorization re-set from the new token)
              setToken(''); _connected = false; dot(false); showScreen('setup'); throw new Error('login_required');
            });
          }
          return r.json();
        });
      }
    
      function dot(on) {
        var d = document.getElementById('ghisConnDot');
        if (!d) return;
        d.className = 'ghis-dot ' + (on ? 'ghis-dot-on' : 'ghis-dot-off');
      }
    
      function showScreen(name) {
        var el;
        if ((el = document.getElementById('ghisHospital')))    el.style.display = name === 'hospital'    ? '' : 'none';
        if ((el = document.getElementById('ghisAddHospital'))) el.style.display = name === 'addhospital' ? '' : 'none';
        document.getElementById('ghisSetup').style.display = name === 'setup' ? '' : 'none';
        document.getElementById('ghisWard').style.display  = name === 'ward'  ? '' : 'none';
        if (name === 'hospital') {
          try { ghisRenderConnectHospitals(); } catch (e) {}
          try { ghisRenderAdapterHospitals(); } catch (e) {}
          try { if (typeof ghisRenderWardSynqHospitals === 'function') ghisRenderWardSynqHospitals(); } catch (e) {}
        }
      }
      window.showGhisScreen = showScreen;
      // Setup-screen "Load Demo: Test Hospital" button (demo-hospital.js). No GHIS login,
      // no network call — 25 fictional patients across 5 branches, real-shaped labs.
      window.ghisLoadDemoHospital = function () {
        if (window.SMD_TEST_HOSPITAL && window.GHIS && window.GHIS.loadDemoHospital) GHIS.loadDemoHospital(window.SMD_TEST_HOSPITAL);
        else alert('Demo dataset not loaded yet: try again in a moment.');
      };
      // Hospital picker actions (multi-hospital: the choice is recorded in the canonical
      // registry so per-doctor stores stay isolated per hospital via SMD_HOSPITALS.getStoreId).
      window.ghisSelectHospital = function (id) {
        /* ONLY THE ID 'stewardmd' IS THE DEMO. Anything else this picker does not know is a WardSynQ
         * hospital the server confirmed, or a refusal. It is never the demo patients. */
        if (id !== 'gimsr' && id !== 'stewardmd') {
          clearDemo();
          var opened = WSQ.open(id);
          if (opened !== 'ok') { showScreen('hospital'); try { if (window.toast) window.toast(opened === 'noward' ? WSQ.message('noward') : 'This hospital is not linked to your account.'); } catch (e) {} }
          return;
        }
        try { if (window.SMD_HOSPITALS && SMD_HOSPITALS.setActive) SMD_HOSPITALS.setActive(id); } catch (e) {}
        if (id === 'gimsr') {
          clearDemo();
          // GIMSR keeps its legacy GHIS login path. An approved GIMSR adapter, when one exists,
          // stays launchable from its own listed button (openAdapterHospital flow, untouched);
          // the picker still lands on setup, preserving existing GIMSR functionality.
          showScreen('setup');
        }
        else window.ghisLoadDemoHospital();
      };
      // Connect platform: open the self-service EMR console (falls back to the request form if not loaded).
      window.ghisOpenConnectConsole = function () { try { if (window.SMD_openConnectEmr) window.SMD_openConnectEmr(); else showScreen('addhospital'); } catch (e) {} };
      // List the doctor's CONNECTED hospitals (Connect platform) in the picker, next to GIMSR. Tapping one
      // closes Ward Sync and opens the Connect patient pull (search -> pull -> ICU) for that hospital. Only
      // appears when the doctor actually has connected hospitals, so GIMSR-only users see no change.
      function ghisRenderConnectHospitals() {
        var box = document.getElementById('ghisConnectHosp'); if (!box) return;
        box.innerHTML = '';
        if (!window.SMD_CONNECT || !SMD_CONNECT.tenants) return;
        SMD_CONNECT.tenants().then(function (ts) {
          box = document.getElementById('ghisConnectHosp');
          ts = (ts || []).filter(function (t) { return !(window.__smdAdapterTenants || {})[t.tenantId]; });
          if (!box || !ts.length) { if (box) box.innerHTML = ''; return; }
          var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
          box.innerHTML = '<div class="ghis-setup-sub" style="margin:12px 0 4px">Your connected hospitals · tap to load today\'s ward list</div>' +
            ts.map(function (t) { return '<button class="ghis-connect-btn" style="margin-top:6px" data-conn-tid="' + esc(t.tenantId) + '" data-conn-name="' + esc(t.name || t.tenantId) + '">' + wIco('hospital') + ' ' + esc(t.name || t.tenantId) + '</button>'; }).join('');
          [].slice.call(box.querySelectorAll('[data-conn-tid]')).forEach(function (b) {
            b.onclick = function () {
              var tid = b.getAttribute('data-conn-tid'), nm = b.getAttribute('data-conn-name');
              if (window.ghisLoadConnectRoster) window.ghisLoadConnectRoster(tid, nm);   // load the connected hospital's ward roster
            };
          });
        }).catch(function () {});
      }
      // ── Connect Agent adapters as hospitals. An APPROVED adapter (Connect Hospital, deployment with an
      // activeVersionId) is listed as a real hospital button next to GIMSR. Tapping it: create a phone
      // session (the server reuses the active adapter), sign in inside the native ConnectBrowser, hand off,
      // then the phone runtime (connect-agent/phone/runtime.mjs) reads the ward list from the hospital's
      // own pages in the doctor's session. Cell text never leaves the phone.
      // Absolute on native (SMD_API_BASE), relative on the web: a bare /api path is dead on iOS's capacitor:// origin.
      var AGENT_BASE = (window.SMD_API_BASE || '') + '/api/connect/agent';
      var _agentApi = function (path, tid, opts) {
        var q = tid ? (path.indexOf('?') >= 0 ? '&' : '?') + 'tenant=' + encodeURIComponent(tid) : '';
        var tok;
        try { var u = window.SMD_AUTH && window.SMD_AUTH.currentUser; tok = (u && u.getIdToken) ? u.getIdToken() : Promise.resolve(null); } catch (e) { tok = Promise.resolve(null); }
        return tok.then(function (t) {
          var h = { 'content-type': 'application/json' };
          if (t) h.Authorization = 'Bearer ' + t;
          return fetch(AGENT_BASE + path + q, { method: (opts && opts.method) || 'GET', headers: h, body: (opts && opts.body) || null, cache: 'no-store' });
        }).then(function (r) {
          return r.text().then(function (t) { var d = null; try { d = t ? JSON.parse(t) : null; } catch (e) { d = { ok: false, error: 'bad-response' }; } return { s: r.status, d: d }; });
        }).catch(function () { return { s: 0, d: { ok: false, error: 'network' } }; });
      };
      function agentApi(path, tid, opts) { return _agentApi(path, tid, opts || {}); }
      function agentReason(r, what) {
        var d = r && r.d;
        if (r && r.s === 0) return 'Network error while trying to ' + what + '.';
        if (d && (d.detail || d.message || d.error)) return 'Could not ' + what + ': ' + (d.detail || d.message || d.error) + (r.s ? ' (HTTP ' + r.s + ')' : '') + '.';
        return 'Could not ' + what + ' (HTTP ' + (r && r.s) + ').';
      }
      function loadWardRuntime() {
        if (window.__SMD_WARD_RUNTIME_TEST__) return Promise.resolve(window.__SMD_WARD_RUNTIME_TEST__);
        try { return (new Function('p', 'return import(p)'))('/connect-agent/phone/runtime.mjs'); } catch (e) { return Promise.reject(e); }
      }
      function connectPlugin() { try { return window.Capacitor.Plugins.ConnectBrowser || null; } catch (e) { return null; } }
      /* THE ADAPTER ANSWERS THE GHIS PROXY. Every screen that reads a hospital (the lab and radiology
       * drawers here, the patient workspace and its Assess tab, medication review) fetches
       * PROXY + '/<endpoint>'. While an adapter session is fresh, those fetches are answered on the
       * phone from the adapter's own views in the proxy's exact JSON shapes
       * (connect-agent/phone/ghis-shim.mjs), so an agent-built adapter drives the same UI the
       * hand-built GHIS integration does. Patient views are read once per patient through the
       * native browser and cached for the session; nothing about a patient leaves the phone. */
      function loadWardShim() {
        if (window.__SMD_WARD_SHIM_TEST__) return Promise.resolve(window.__SMD_WARD_SHIM_TEST__);
        try { return (new Function('p', 'return import(p)'))('/connect-agent/phone/ghis-shim.mjs'); } catch (e) { return Promise.reject(e); }
      }
      /* EVERY READ ENDS. Each hospital request is bounded (adapter-runtime FETCH_TIMEOUT_MS); this bounds
       * the whole patient read, so a hospital that stops answering can never hold the drawer open for
       * 30 minutes again (owner's iPhone, 2026-09-15). */
      var ADAPTER_READ_DEADLINE_MS = 30000;
      var READ_TIMED_OUT = 'The hospital did not answer in time, so the reading was stopped. Try again.';
      var HIDDEN_REFUSED = 'This app version cannot read the hospital out of sight, so nothing was read. Update the app and try again.';
      function withDeadline(promise, ms) {
        return new Promise(function (resolve, reject) {
          var t = setTimeout(function () { reject(new Error(READ_TIMED_OUT)); }, ms);
          promise.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
        });
      }
      function adapterSections(patientId) {
        var ctx = _adapterCtx, plugin = connectPlugin();
        if (!ctx || !plugin) return Promise.reject(new Error('no adapter session'));
        ctx.sections = ctx.sections || {};
        if (ctx.sections[patientId]) return ctx.sections[patientId];
        var p = null;
        for (var i = 0; i < _patients.length; i++) if (String(_patients[i].patientId) === String(patientId)) p = _patients[i];
        ctx.sections[patientId] = withDeadline(loadWardRuntime().then(function (rt) {
          var reuse = ctx.browserOpen === true;
          ctx.browserOpen = true;
          var targetOrigin = ctx.origin;
          if (ctx.origins && ctx.origins.length) {
            for (var oi = 0; oi < ctx.origins.length; oi++) {
              if (/ghis\.gitam\.edu/i.test(ctx.origins[oi])) { targetOrigin = ctx.origins[oi]; break; }
            }
          }
          /* LAW III, ENFORCED HERE. The iPhone showed the hospital page over the whole screen during a
           * patient read although hidden was asked for (2026-09-15): a build can carry a plugin that
           * ignores the flag. The native side must confirm hidden, or nothing is read. */
          var opening = reuse
            ? Promise.resolve({ ok: true, hidden: true })
            : plugin.open({ url: targetOrigin, origins: ctx.origins, storeId: ctx.conn.deploymentId, title: ctx.host, initScript: '', hidden: true }).then(function (opened) {
                if (!opened || opened.hidden !== true) throw new Error(HIDDEN_REFUSED);
                return plugin.setMode({ mode: 'agent', banner: 'Reading ' + ctx.host + ' for this patient', origins: ctx.origins, hidden: true });
              });
          return opening.then(function (moded) {
            if (!moded || moded.hidden !== true) throw new Error(HIDDEN_REFUSED);
            /* READ FROM THE HOSPITAL, NOT FROM A BLANK TAB. plugin.open resolves when the hidden tab exists,
             * before its page has loaded; reading right away fired every request from about:blank and the
             * drawer said "Load failed" for labs, medicines and radiology with no page host at all (owner's
             * iPhone, 2026-09-17). The ward-list path waits for the page; this one now does too: up to
             * thirty seconds for the hospital host with the document complete. A login form there means
             * the session is gone, which is said as such. */
            var wantHost = targetOrigin.replace(/^https?:\/\//, '');
            var tries = 0;
            function landed() {
              return plugin.evaluate({ expression: "(function(){return (document.querySelector('input[type=\"password\"]')?'login':document.readyState)+' '+location.host})()" })
                .then(function (r) { return String((r && r.result) || '').split(' '); }, function () { return ['error', '']; })
                .then(function (v) {
                  if (v[0] === 'login') throw new Error('not signed in: ' + wantHost + ' answered its login page. Open Ward Sync again to sign in.');
                  if (v[0] === 'complete' && v[1] === wantHost) return true;
                  if (++tries >= 60) throw new Error('Could not reach ' + wantHost + ' in the in-app browser (the page did not load). Check the connection and try again.');
                  return new Promise(function (res) { setTimeout(res, 500); }).then(landed);
                });
            }
            return landed().then(function () {
              return rt.readPatientDetails({ plugin: plugin, origin: targetOrigin, replay: ctx.replay, patient: p || { patientId: patientId } });
            });
          });
        }), window.__SMD_ADAPTER_DEADLINE_MS__ || ADAPTER_READ_DEADLINE_MS).then(function (sections) {
          /* The browser stays open and signed in for the next patient (one session, as the hand-built
           * adapter keeps its cookie jar). */
          ctx.at = Date.now();
          return sections;
        }, function (e) {
          /* A read that failed or hung leaves the browser in an unknown state: close it so the next
           * read opens afresh, and say when the session itself is gone. */
          adapterCloseBrowser(ctx, plugin);
          if (/not signed in/i.test(String(e && e.message))) ctx.signedOut = String(e.message);
          delete ctx.sections[patientId];
          throw e;
        });
        return ctx.sections[patientId];
      }
      function adapterServe(path, init) {
        var method = (init && init.method) || 'GET';
        return loadWardShim().then(function (shim) {
          var pid = shim.patientIdOf(path) || (_adapterCtx && _adapterCtx.lastPatientId) || (GHIS._selectedPatient && GHIS._selectedPatient.patientId) || '';
          if (!shim.needsPatientSections(path)) return shim.serveGhisProxy({ method: method, path: path, patients: _patients });
          if (!pid) return { status: 400, body: { error: 'no_patient' } };
          if (_adapterCtx) _adapterCtx.lastPatientId = pid;
          var patient = null;
          for (var i = 0; i < _patients.length; i++) if (String(_patients[i].patientId) === String(pid)) patient = _patients[i];
          return adapterSections(pid).then(function (sections) {
            return shim.serveGhisProxy({ method: method, path: path, patients: _patients, sections: sections, patient: patient || { patientId: pid, episodeId: pid } });
          }, function (e) { return { status: 502, body: { error: 'adapter_read_failed', detail: String(e && e.message || e) } }; });
        }).then(function (r) {
          if (!r) return null;
          return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
        });
      }
      /* ABSENT IS NOT NEGATIVE: a section the adapter could not read says why, never "none found". */
      function notReadHtml(j) {
        var why = j && (j.unreadable || (j.error === 'adapter_read_failed' ? (j.detail || 'The hospital could not be read.') : ''));
        return why ? '<div class="ghis-lab-empty">' + esc(why) + '</div>' : '';
      }
      (function installAdapterProxy() {
        if (window.__smdAdapterProxyInstalled) return;
        window.__smdAdapterProxyInstalled = true;
        var real = window.fetch;
        if (typeof real !== 'function') return;
        var abs = null; try { abs = new URL(PROXY, location.href).href; } catch (e) {}
        window.fetch = function (input, init) {
          try {
            var u = typeof input === 'string' ? input : (input && input.url) || '';
            var rel = null;
            if (u.indexOf(PROXY + '/') === 0) rel = u.slice(PROXY.length);
            else if (u === PROXY) rel = '/';
            else if (abs && u.indexOf(abs + '/') === 0) rel = u.slice(abs.length);
            else if (abs && u === abs) rel = '/';
            else {
              var m = u.match(/(?:\/api\/ghis|https?:\/\/[^\/]+\/api\/ghis)(?:(\/.*)|$)/);
              if (m) rel = m[1] || '/';
            }
            if (rel && adapterSessionFresh()) {
              var args = arguments;
              return adapterServe(rel, init).then(function (res) { return res || real.apply(window, args); });
            }
          } catch (e) { /* fall through to the network */ }
          return real.apply(window, arguments);
        };
        /* GOLD AUDIT (verification only, connect-agent/phone/gold-audit.mjs): the same proxy paths answered
         * twice for the same patients, once by the hand-built GHIS proxy (the doctor's own GHIS sign-in in
         * this app) and once by the approved adapter. Returns counts and names, never a value. Needs an
         * adapter session open (the Connect Agent hospital's ward list loaded) and a GHIS sign-in. */
        GHIS.goldAudit = function (opts) {
          if (!_adapterCtx || !_adapterCtx.replay) return Promise.reject(new Error(_adapterCtx ? 'the Connect Agent ward list is still loading; wait for it, then run the audit' : 'open the Connect Agent hospital ward list first'));
          var viaGold = function (path) {
            var t = getToken();
            if (!t) return Promise.reject(new Error('sign in to GHIS in Ward Sync first'));
            return real.call(window, PROXY + path, { headers: { 'Authorization': 'Bearer ' + t } }).then(function (r) { return r.json(); });
          };
          var viaAdapter = function (path) { return adapterServe(path, { method: 'GET' }).then(function (r) { return r ? r.json() : null; }); };
          return (new Function('p', 'return import(p)'))('/connect-agent/phone/gold-audit.mjs').then(function (m) {
            return m.runGoldAudit({ replay: _adapterCtx.replay, gold: viaGold, adapter: viaAdapter, patientIds: (opts && opts.patientIds) || [] });
          });
        };
      })();
      var _adapterConns = {};
      // The registry feed: every deployment with an active version across the doctor's tenants.
      function ghisRenderAdapterHospitals() {
        var box = document.getElementById('ghisAdapterHosp'); if (!box) return;
        box.innerHTML = '';
        Promise.all([loadWardRuntime(), agentApi('/tenants', '')]).then(function (res) {
          var rt = res[0], r = res[1];
          var tenants = (r.s === 200 && r.d && r.d.tenants) || [];
          return Promise.all(tenants.map(function (t) {
            return agentApi('/connections', t.tenantId).then(function (c) {
              return ((c.s === 200 && c.d && c.d.connections) || []).filter(function (cn) {
                var o = (cn.origins || [])[0];
                return cn.activeVersionId && o;
              }).map(function (cn) {
                var lb = rt.hospitalLabel(t.name, cn.origins[0]);
                /* GIMSR has its own built-in button above. Its approved adapter is still listed, labelled
                 * so the two never read as one: the doctor can see which path they are taking. */
                var gim = rt.isGimsrOrigin(cn.origins[0]);
                return { tid: t.tenantId, tenantName: t.name || '', conn: cn, name: gim ? lb.name + ' (adapter)' : lb.name, subtitle: gim ? lb.subtitle + ' · read through the approved adapter' : lb.subtitle };
              });
            });
          })).then(function (lists) { return [].concat.apply([], lists); });
        }).then(function (items) {
          box = document.getElementById('ghisAdapterHosp'); if (!box) return;
          _adapterConns = {};
          /* A tenant with an approved adapter is served by it. The older "Your connected hospitals"
           * list (FHIR feeds) offered the SAME hospital a second time under a near-identical name, and
           * the owner tapped that one and read "No FHIR connection on this hospital yet" as the adapter
           * failing (2026-09-12). One hospital, one button. */
          window.__smdAdapterTenants = {};
          items.forEach(function (it) { window.__smdAdapterTenants[it.tid] = true; });
          box.innerHTML = items.map(function (it) {
            _adapterConns[it.conn.deploymentId] = it;
            return '<button class="ghis-connect-btn" data-adapter-dep="' + esc(it.conn.deploymentId) + '">' + wIco('hospital') + ' ' + esc(it.name) + '</button>' +
              '<div class="ghis-setup-sub" style="margin:10px 0 4px">' + esc(it.subtitle) + '</div>';
          }).join('');
          [].slice.call(box.querySelectorAll('[data-adapter-dep]')).forEach(function (b) {
            b.onclick = function () { window.ghisOpenAdapterHospital(b.getAttribute('data-adapter-dep')); };
          });
          ghisRenderConnectHospitals();   // redraw the older list without the hospitals now served by an adapter
        }).catch(function () {});
      }
      // The person's own WardSynQ hospitals, as the server confirms them now. Tapping one opens its real ward.
      var _wsqGen = 0;
      function ghisRenderWardSynqHospitals() {
        var box = document.getElementById('ghisWardSynqHosp'); if (!box) return;
        var gen = ++_wsqGen, note = function (t) { return '<div class="ghis-setup-sub" style="margin:2px 0 8px">' + t + '</div>'; };
        box.innerHTML = note('Checking your hospitals…');
        WSQ.hospitals().then(function (r) {
          box = document.getElementById('ghisWardSynqHosp'); if (!box || gen !== _wsqGen) return;
          var retry = ' <button type="button" class="ghis-retry" onclick="ghisRenderWardSynqHospitals()">Try again</button>';
          if (r.state !== 'ok') { box.innerHTML = note(esc(WSQ.message(r.state)) + (r.state === 'offline' ? retry : '')); return; }
          box.innerHTML = r.orgs.map(function (o) {
            return '<button class="ghis-connect-btn" style="margin-bottom:4px" data-ws-hosp="' + esc(o.id) + '">' + wIco('hospital') + ' ' + esc(o.name) + '</button>' +
              note('Opens the ward' + (o.code ? ' &middot; ' + esc(o.code) : ''));
          }).join('') + (r.partial ? note('Some hospitals could not be checked.' + retry) : '') +
            (!r.orgs.length && !r.partial ? note('None yet. Your hospital admin can add you to one.') : '');
          [].slice.call(box.querySelectorAll('[data-ws-hosp]')).forEach(function (b) {
            b.onclick = function () { window.ghisSelectHospital(b.getAttribute('data-ws-hosp')); };
          });
        });
      }
      window.ghisRenderWardSynqHospitals = ghisRenderWardSynqHospitals;
      window.ghisRenderAdapterHospitals = ghisRenderAdapterHospitals;
      /* ONE CHECK'S VERDICT while the approved adapter waits for the doctor to sign in.
       * s = { state: 'login' | 'ok' | 'blank' | 'error', quiet, polls }. A pure function so the rule can be
       * tested on its own (test/ghis-adapter-signin.test.mjs extracts it between the markers). */
      /*SIGNIN_VERDICT_START*/
      function ghisSignInVerdict(s) {
        if (s.quiet >= 2) return 'resolve';           // two quiet looks without a password box: signed in
        if (s.state === 'login') return 'wait-login'; // the doctor's turn, however long it takes
        if (s.polls < 40) return 'wait-load';         // the page is still arriving
        return 'fail';                                // ~28 s of a page that never became usable
      }
      /*SIGNIN_VERDICT_END*/
      function adapterFail(msg) {
        var el = document.getElementById('ghisPatientList');
        if (el) el.innerHTML = '<div class="ghis-empty">' + esc(msg) + '</div>';
        try { if (_adapterCtx && _adapterCtx.browserOpen) adapterCloseBrowser(_adapterCtx, connectPlugin()); } catch (e) {}
      }
      /* READ-TIME SELF-REPAIR. An approved adapter that reads zero rows is not the end: the browser
       * goes back to the doctor with one ask in its header, the screen they show is captured (labels
       * and selectors, never cells), read at once so THEY see their patients now, and posted as a
       * corrected candidate for the owner to approve so the next doctor is never asked. */
      function ghisSelfRepair(ctx, plugin, rt, err) {
        var el = document.getElementById('ghisPatientList');
        if (el) el.innerHTML = '<div class="ghis-loading">The adapter could not find your patients on ' + esc(ctx.host) + '. In the hospital screen, show me the list of all your patients, then tap Done.</div>';
        return new Promise(function (resolve, reject) {
          function off() { ctx.listeners.forEach(function (l) { try { l.remove(); } catch (e) {} }); ctx.listeners = []; }
          try {
            ctx.listeners.push(plugin.addListener('loggedIn', function () { off(); resolve(); }));
            ctx.listeners.push(plugin.addListener('guideSkip', function () { off(); reject(new Error('You said ' + ctx.host + ' has no patient list screen. ' + err.message)); }));
            ctx.listeners.push(plugin.addListener('stopped', function () { off(); reject(err); }));
          } catch (e) {}
          try { plugin.setMode({ mode: 'guide', banner: rt.REPAIR_ASK, origins: ctx.origins }); } catch (e) { reject(err); }
        }).then(function () {
          if (el) el.innerHTML = '<div class="ghis-loading">Reading the screen you showed me...</div>';
          /* LAW III COVERS THE REPAIR READ TOO: the screen the doctor showed is read out of sight or
           * not at all, exactly as adapterSections requires. */
          return Promise.resolve(plugin.setMode({ mode: 'agent', banner: 'Reading ' + ctx.host + ' for your ward list', origins: ctx.origins, hidden: true })).then(function (moded) {
            if (!moded || moded.hidden !== true) throw new Error(HIDDEN_REFUSED);
            return rt.captureWorklist({ plugin: plugin });
          });
        }).then(function (view) {
          return rt.reproveWorklist({ plugin: plugin, origin: ctx.origin, view: view }).then(function (proven) {
            if (!proven) {
              throw new Error('I could not find a data request behind your patient list on ' + ctx.host + '. This hospital needs a fresh Connect Hospital run so the agent can learn it. ' + err.message);
            }
            return rt.readWorklist({ plugin: plugin, origin: ctx.origin, replay: [proven] }).then(function (patients) {
              if (!patients.length) throw new Error('The request I learned from that screen returned no patients. ' + err.message);
              agentApi('/versions/' + encodeURIComponent(ctx.versionId) + '/repair', ctx.tid, { method: 'POST', body: JSON.stringify({ sessionId: ctx.sessionId, view: proven }) }).then(function (r) {
                if (r.s === 200 && r.d && r.d.ok !== false) { try { if (window.toast) window.toast('Thanks. A corrected adapter was sent for approval.'); } catch (e) {} }
              });
              return patients;
            });
          });
        });
      }
      // Login gate + reuse + read. Each failure names its reason.
      window.ghisOpenAdapterHospital = function (depId) {
        var it = _adapterConns[depId]; if (!it) return;
        var conn = it.conn, origin = conn.origins[0], host = origin.replace(/^https?:\/\//, '');
        var el = document.getElementById('ghisPatientList');
        clearDemo();
        _connectCtx = null; _patients = []; _listGen++;
        try { showScreen('ward'); } catch (e) {}
        if (el) el.innerHTML = '<div class="ghis-loading">Signing in to ' + esc(host) + '...</div>';
        var plugin = connectPlugin();
        if (!plugin) { adapterFail('The in-app hospital browser is not available on this device (ConnectBrowser plugin missing).'); return; }
        var ctx = { tid: it.tid, conn: conn, label: it.name, origin: origin, host: host, listeners: [], browserOpen: false };
        _adapterCtx = ctx;
        var rt;
        function selfRepair(err) { return ghisSelfRepair(ctx, plugin, rt, err); }
        loadWardRuntime().then(function (m) {
          rt = m;
          return agentApi('/sessions', it.tid, { method: 'POST', body: JSON.stringify({ emrUrl: origin, consent: { agreed: true }, runner: 'phone', purpose: 'read' }) });
        }).then(function (r) {
          if (r.s !== 200 || !r.d || r.d.ok === false) throw new Error(agentReason(r, 'start a session with ' + host));
          if (!r.d.reuse || !r.d.deployment || !r.d.deployment.activeVersionId) throw new Error('The server did not reuse the approved adapter for ' + host + ' (reuse=' + String(!!r.d.reuse) + ', activeVersionId=' + String(r.d.deployment && r.d.deployment.activeVersionId) + ').');
          ctx.sessionId = r.d.sessionId; ctx.versionId = r.d.deployment.activeVersionId; ctx.origins = r.d.deployment.origins || conn.origins;
          return new Promise(function (resolve, reject) {
            function off() { ctx.listeners.forEach(function (l) { try { l.remove(); } catch (e) {} }); ctx.listeners = []; }
            try {
              ctx.listeners.push(plugin.addListener('loggedIn', function () { off(); resolve(); }));
              ctx.listeners.push(plugin.addListener('stopped', function () { off(); reject(new Error('Sign in to ' + host + ' was cancelled.')); }));
            } catch (e) {}
            ctx.browserOpen = true;
            plugin.open({ url: origin, origins: ctx.origins, storeId: conn.deploymentId, title: host, initScript: '' })
              .then(function () {
                /* STILL SIGNED IN FROM LAST TIME: the hospital skips its login form (cookies live in
                 * the native browser), so no password field ever appears and the auto sign-in
                 * detection has nothing to see. Two quiet polls without a password field, after the
                 * page has had time to load, count as signed in; the doctor never taps Done again
                 * inside the thirty-minute window. */
                var quiet = 0, polls = 0, lastState = '';
                function look() {
                  if (!ctx.listeners.length || _adapterCtx !== ctx) return;   // resolved, rejected, or the doctor moved on
                  /* 'interactive' IS USABLE. The check used to need readyState 'complete', which waits for every
                   * image and frame. A hospital page that keeps a frame or a slow resource loading - as GHIS does
                   * in the Android WebView - never gets there, so a signed-in doctor was never recognised. */
                  plugin.evaluate({ expression: "(function(){return (document.querySelector('input[type=\"password\"]')?'login':(document.readyState!=='loading'?'ok':'blank'))+' '+location.host})()" })
                    .then(function (r) { var v = String((r && r.result) || '').split(' '); lastState = v[0] || ''; if (v[0] === 'ok') quiet += (v[1] && v[1] !== host) ? 2 : 1; else quiet = 0; }, function () { lastState = 'error'; quiet = 0; })
                    .then(function () {
                      /* THE LOGIN FORM HAS NO DEADLINE, AND NEITHER DOES OUR WATCH. After forty checks with the
                       * password box still on screen this used to STOP checking and wait only for the native
                       * "loggedIn" event. A doctor still typing at ~28 s, on a phone whose event never came
                       * (Android, owner 2026-09-24), then signed in and was left on the hospital's logged-in
                       * page for ever. Keep looking while the form is up; the page-load budget restarts once
                       * it is gone, so a slow landing after sign-in is not failed for time spent typing. */
                      polls = lastState === 'login' ? 0 : polls + 1;
                      if (!ctx.listeners.length) return;
                      var verdict = ghisSignInVerdict({ state: lastState, quiet: quiet, polls: polls });
                      if (verdict === 'resolve') { off(); resolve(); return; }
                      if (verdict === 'wait-login') { setTimeout(look, 1500); return; }
                      if (verdict === 'wait-load') { setTimeout(look, 700); return; }
                      /* OUT OF POLLS IS AN ANSWER, NOT A WAIT: the hospital page never loaded. adapterFail closes
                       * the browser so the doctor sees this rather than a frozen page. */
                      off(); reject(new Error('Could not reach ' + host + ' in the in-app browser (the page did not load). Check the connection and try again.'));
                    });
                }
                setTimeout(look, 1200);
              })
              .catch(function (e) { off(); reject(new Error('Could not open ' + host + ' in the in-app browser: ' + (e && e.message || e))); });
          });
        }).then(function () {
          /* LET THE SIGN-IN LAND BEFORE READING. The plugin reports loggedIn the moment the password
           * field disappears, which on GHIS is mid-redirect: the login host has accepted the password
           * but the EMR host has not yet been handed the session. Reading then gets an empty, signed-out
           * worklist that looks like a hospital with no patients (owner, 2026-09-12). Wait until the
           * browser sits on a page without a password field, for up to fifteen seconds. */
          var until = Date.now() + 15000;
          function settled() {
            return plugin.evaluate({ expression: "(function(){return document.querySelector('input[type=\"password\"]')?'login':'ok'})()" })
              .then(function (r) { return !(r && String(r.result).indexOf('login') >= 0); }, function () { return false; });
          }
          function waitSignedIn() {
            return settled().then(function (ok) {
              if (ok) return new Promise(function (res) { setTimeout(res, 600); });   // quick beat for landing page
              if (Date.now() > until) return;
              return new Promise(function (res) { setTimeout(res, 600); }).then(waitSignedIn);
            });
          }
          return waitSignedIn();
        }).then(function () {
          if (el) el.innerHTML = '<div class="ghis-loading">Reading ' + esc(host) + ' for your ward list...</div>';
          return Promise.resolve(plugin.setMode({ mode: 'agent', banner: 'Reading ' + host + ' for your ward list', origins: ctx.origins, hidden: true })).then(function (moded) {
            if (!moded || moded.hidden !== true) { ctx.browserOpen = false; try { plugin.close(); } catch (x) {} throw new Error(HIDDEN_REFUSED); }
            return agentApi('/sessions/' + encodeURIComponent(ctx.sessionId) + '/handoff', it.tid, { method: 'POST', body: JSON.stringify({ visitedOrigins: [origin] }) });
          });
        }).then(function (r) {
          if (r.s !== 200 || !r.d || r.d.ok === false) throw new Error(agentReason(r, 'confirm the sign in with ' + host));
          return agentApi('/versions/' + encodeURIComponent(ctx.versionId), it.tid);
        }).then(function (r) {
          if (r.s !== 200 || !r.d) throw new Error(agentReason(r, 'load the approved adapter'));
          ctx.replay = r.d.replay || [];
          if (!ctx.replay.length) throw new Error('The approved adapter for ' + host + ' has no replay views (version ' + ctx.versionId + ').');
          return rt.readWorklist({ plugin: plugin, origin: origin, replay: ctx.replay }).catch(function (e) {
            if (!/no patient rows found/.test(String(e && e.message))) throw e;
            return selfRepair(e);
          });
        }).then(function (patients) {
          if (_adapterCtx !== ctx) { adapterCloseBrowser(ctx, plugin); return; }
          ctx.at = Date.now();
          adapterStartKeepAlive(ctx, plugin, rt);
          _connected = true; try { dot(true); } catch (e) {}
          _patients = patients;
          populateFilterOptions();
          ghisApplyFilters();
          /* THE BROWSER NEVER LINGERS. The ward list is on screen and the session stays open for
           * reads, so re-assert hidden agent mode now that the list has landed: on Pixel 9 the
           * full-screen dialog stayed over the live dashboard after sign-in (2026-09-18). The
           * browser is hidden, never closed - closing it would sign the hospital out. */
          if (_adapterCtx === ctx && ctx.browserOpen) {
            try { plugin.setMode({ mode: 'agent', banner: 'Reading ' + host + ' for your ward list', origins: ctx.origins, hidden: true }); } catch (e) {}
          }
        }).catch(function (e) {
          if (_adapterCtx !== ctx) return;
          adapterFail(e && e.message ? e.message : 'Could not read the ward list from ' + host + '.');
        });
      };
      // "My Ward" tab — open the StewardMD ward dashboard (the ICU dashboard tuned for ward patients:
      // ventilator hidden, "Ward" labels, own patient list; Treatment / instructions / deep review /
      // imaging / discharge reused). The Ward Sync panel (z 18000) sits ABOVE the dashboard (z 10000),
      // so close it first, then open the dashboard full-screen.
      window.ghisOpenMyWard = function () {
        try {
          // Open the unit picker (hospital -> ICU/Ward -> unit type). The Ward Sync panel (z 18000)
          // sits ABOVE the dashboard (z 10000), so close it first, then open full-screen.
          if (window.ICU && ICU.openUnits) { if (window.closeGHIS) window.closeGHIS(); ICU.openUnits(); }
          else if (window.ICU && ICU.openWard) { if (window.closeGHIS) window.closeGHIS(); ICU.openWard(); }
          else if (window.INF && INF.openDashboard) { if (window.closeGHIS) window.closeGHIS(); INF.openDashboard(); }
          else if (window.toast) window.toast('Ward dashboard loading…');
        } catch (e) {}
      };
      window.ghisSubmitHospitalRequest = function () {
        var g = function (i) { var e = document.getElementById(i); return e ? String(e.value || '').trim() : ''; };
        var st = document.getElementById('ghReqStatus');
        var hosp = g('ghReqHosp');
        if (!hosp) { if (st) { st.style.color = '#ef4444'; st.textContent = 'Please enter your hospital name.'; } return; }
        var payload = { hospital: hosp, emr: g('ghReqEmr'), name: g('ghReqName'), email: g('ghReqEmail'), msg: g('ghReqMsg') };
        if (st) { st.style.color = ''; st.textContent = 'Sending…'; }
        fetch('/api/hospital-request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
          .then(function (r) { return r.ok ? r.json() : r.json().then(function (j) { throw new Error(j.error || 'failed'); }); })
          .then(function () { if (st) { st.style.color = 'var(--teal,#0e6e63)'; st.innerHTML = wIco("check") + ' Sent: we’ll be in touch. Thank you!'; } })
          .catch(function () {
            // Fallback: open the mail composer with the request pre-filled.
            var body = 'Hospital: ' + payload.hospital + '\nEMR/HIS: ' + payload.emr + '\nName: ' + payload.name + '\nEmail: ' + payload.email + '\nNotes: ' + payload.msg;
            var href = 'mailto:drmanojkurmana@gmail.com?subject=' + encodeURIComponent('StewardMD Ward Sync request: ' + payload.hospital) + '&body=' + encodeURIComponent(body);
            if (st) { st.style.color = ''; st.innerHTML = 'Could not send automatically. <a href="' + href + '" style="color:var(--teal,#0e6e63);font-weight:700">Tap to email us instead</a>.'; }
          });
      };
    
      // Ward Sync redesign styles (owner 2026-11-22): injected once, scoped to #ghisPanel, app colour tokens throughout.
      function _ensureWardCss() {
        if (document.getElementById('ghisWardCss')) return;
        var st = document.createElement('style'); st.id = 'ghisWardCss';
        st.textContent = "#ghisPanel .ghis-filter-row{display:flex;gap:8px;align-items:center;margin:0}#ghisPanel .ghis-filter-input{flex:1;min-width:0;height:46px;border-radius:12px;font-size:16px}#ghisPanel .ghis-ftoggle{display:inline-flex;align-items:center;gap:6px;height:46px;padding:0 14px;border-radius:12px;border:1px solid var(--line,#e2e8f0);background:var(--panel,#fff);color:var(--ink,#0f172a);font:700 14.5px var(--sans,system-ui);cursor:pointer;flex:0 0 auto}#ghisPanel .ghis-ftoggle[aria-expanded=true]{border-color:var(--teal,#0F766E);color:var(--teal,#0F766E)}#ghisPanel .ghis-ftoggle b{min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:var(--teal,#0F766E);color:#fff;font-size:12px;display:inline-flex;align-items:center;justify-content:center}#ghisPanel .ghis-ftoggle b[hidden]{display:none}#ghisPanel .ghis-logout-btn{height:46px;width:46px;flex:0 0 auto}#ghisPanel .ghis-fpanel{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px;margin:10px 0 2px;padding:12px;border:1px solid var(--line,#e2e8f0);border-radius:14px;background:var(--panel,#fff)}#ghisPanel .ghis-fpanel[hidden]{display:none}#ghisPanel .ghis-fl{display:flex;flex-direction:column;gap:5px;min-width:0;font:700 11.5px var(--sans,system-ui);letter-spacing:.05em;text-transform:uppercase;color:var(--slate,#5a7184)}#ghisPanel .ghis-fl select{width:100%;min-width:0;height:44px;margin:0}#ghisPanel .ghis-fclear{grid-column:1/-1;min-height:42px;border:none;background:none;color:var(--teal,#0F766E);font:700 14.5px var(--sans,system-ui);cursor:pointer}#ghisPanel .ghis-activef{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}#ghisPanel .ghis-activef:empty{display:none}#ghisPanel .ghis-achip{display:inline-flex;align-items:center;gap:4px;min-height:34px;padding:0 10px 0 12px;border-radius:17px;border:1px solid var(--teal,#0F766E);background:rgba(15,118,110,.08);color:var(--teal,#0F766E);font:700 13px var(--sans,system-ui);cursor:pointer}#ghisPanel .ghis-achip span{font-weight:600;opacity:.8}#ghisPanel .ghis-achip b{font-size:17px;line-height:1;margin-left:2px}#ghisPanel .ghis-count{margin:10px 2px 0}#ghisPanel .ghis-grp-h{font:800 12px var(--sans,system-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--slate,#5a7184);padding:16px 4px 7px}#ghisPanel .ghis-grp-h span{font-weight:700;opacity:.85}#ghisPanel .ghis-grp{background:var(--panel,#fff);border:1px solid var(--line,#e2e8f0);border-radius:14px;overflow:hidden}#ghisPanel #ghisPatientList .ghis-pt-card.ghis-row{display:flex!important;align-items:center;gap:12px;margin:0!important;padding:10px 10px 10px 12px!important;min-height:64px;border:none!important;border-radius:0!important;box-shadow:none!important;background:transparent!important;position:relative;cursor:pointer}#ghisPanel .ghis-row+.ghis-row:before{content:'';position:absolute;left:64px;right:0;top:0;border-top:1px solid var(--line,#e2e8f0)}#ghisPanel .ghis-row:active{background:rgba(15,118,110,.06)!important}#ghisPanel .ghis-row:focus-visible{outline:2px solid var(--teal,#0F766E);outline-offset:-2px}#ghisPanel .ghis-bed{flex:0 0 auto;min-width:42px;height:42px;padding:0 5px;border-radius:12px;background:rgba(15,118,110,.10);color:var(--teal,#0F766E);display:flex;align-items:center;justify-content:center;font:800 12.5px var(--sans,system-ui);font-variant-numeric:tabular-nums;box-sizing:border-box}#ghisPanel .ghis-bed.none{color:var(--slate,#5a7184);background:rgba(90,113,132,.10)}#ghisPanel .ghis-row-t{flex:1;min-width:0}#ghisPanel .ghis-row-n{font:700 16px/1.25 var(--sans,system-ui);color:var(--ink,#0f172a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#ghisPanel .ghis-row-n .ghis-pt-status{font-size:10.5px;padding:2px 6px;vertical-align:2px}#ghisPanel .ghis-row-m{font:500 13.5px/1.3 var(--sans,system-ui);color:var(--slate,#5a7184);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}#ghisPanel .ghis-add{position:relative;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;min-width:58px;height:34px;padding:0 10px;border-radius:17px;border:1px solid var(--line,#e2e8f0);color:var(--teal,#0F766E);font:700 12.5px var(--sans,system-ui);cursor:pointer}#ghisPanel .ghis-add input{position:absolute;inset:0;opacity:0;margin:0;cursor:pointer}#ghisPanel .ghis-add.on{background:var(--teal,#0F766E);border-color:var(--teal,#0F766E);color:#fff}#ghisPanel .ghis-chev{flex:0 0 auto;width:18px;height:18px;fill:none;stroke:var(--slate,#9aa8b2);stroke-width:2;stroke-linecap:round;stroke-linejoin:round;opacity:.7}#ghisPanel .ghis-row .ghis-pt-select{flex:0 0 auto;min-height:38px;padding:0 16px;border-radius:19px}#ghisPanel .ghis-empty{display:grid;gap:6px;justify-items:center;text-align:center;padding:28px 12px;color:var(--slate,#5a7184)}#ghisPanel .ghis-empty b{color:var(--ink,#0f172a);font-size:15.5px}#ghisPanel .ghis-empty .ghis-fclear{grid-column:auto}#ghisPanel .ghis-pv-h{padding:2px 2px 12px}#ghisPanel .ghis-pv-n{font:800 21px/1.2 var(--sans,system-ui);color:var(--ink,#0f172a)}#ghisPanel .ghis-pv-m{font:500 13.5px/1.4 var(--sans,system-ui);color:var(--slate,#5a7184);margin-top:3px}#ghisPanel .ghis-acts{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:8px;margin:0 0 14px}#ghisPanel .ghis-act{position:relative;min-height:66px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:6px 4px;border:1px solid var(--line,#e2e8f0);border-radius:14px;background:var(--panel,#fff);color:var(--teal,#0F766E);font:700 12.5px/1.2 var(--sans,system-ui);text-align:center;cursor:pointer;box-shadow:0 1px 0 var(--line,#e2e8f0)}#ghisPanel .ghis-act:active{transform:translateY(1px)}#ghisPanel .ghis-act.pri{background:var(--teal,#0F766E);border-color:var(--teal,#0F766E);color:#fff}#ghisPanel .ghis-act.on{background:rgba(15,118,110,.10);border-color:var(--teal,#0F766E)}#ghisPanel .ghis-act input{position:absolute;inset:0;opacity:0;margin:0;cursor:pointer}#ghisPanel .ghis-act svg{width:20px;height:20px}#ghisPanel .ghis-act:focus-visible,#ghisPanel .ghis-act:focus-within{outline:2px solid var(--teal,#0F766E);outline-offset:2px}#ghisPanel .ghis-sec{background:var(--panel,#fff);border:1px solid var(--line,#e2e8f0);border-radius:14px;overflow:hidden;margin:0 0 14px}#ghisPanel .ghis-sec-h{display:flex;justify-content:space-between;gap:8px;padding:11px 12px 7px;font:800 12px var(--sans,system-ui);letter-spacing:.05em;text-transform:uppercase;color:var(--slate,#5a7184)}#ghisPanel .ghis-sec-h span+span{text-transform:none;letter-spacing:0;font-weight:600}#ghisPanel .ghis-tr{display:grid;grid-template-columns:minmax(0,1fr) 72px 58px 46px;gap:10px;align-items:center;padding:9px 12px;border-top:1px solid var(--line,#e2e8f0);font:500 14px var(--sans,system-ui);color:var(--ink,#0f172a)}#ghisPanel .ghis-tr-n{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#ghisPanel .ghis-tr-n small{display:block;font-size:11.5px;color:var(--slate,#5a7184);margin-top:1px}#ghisPanel .ghis-flag{justify-self:end}#ghisPanel .ghis-tr-v{font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}#ghisPanel .ghis-tr-v small{font-weight:500;color:var(--slate,#5a7184);font-size:11.5px}#ghisPanel .ghis-tr-v.bad{color:#B4231C}#ghisPanel .ghis-spark{width:72px;height:22px;fill:none;stroke:var(--teal,#0F766E);stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;overflow:visible}#ghisPanel .ghis-spark .band{fill:var(--teal,#0F766E);opacity:.12;stroke:none}#ghisPanel .ghis-spark circle{fill:var(--teal,#0F766E);stroke:none}#ghisPanel .ghis-spark.bad path{stroke:#B4231C}#ghisPanel .ghis-spark.bad circle{fill:#B4231C}#ghisPanel .ghis-spark.none{display:inline-block}#ghisPanel .ghis-flag{font:800 10.5px var(--sans,system-ui);padding:3px 6px;border-radius:6px;text-transform:uppercase;letter-spacing:.03em}#ghisPanel .ghis-flag.hi,#ghisPanel .ghis-flag.lo{background:#FCECEA;color:#B4231C}#ghisPanel .ghis-flag.ok{background:rgba(15,118,110,.10);color:var(--teal,#0F766E)}body.dark #ghisPanel .ghis-tr-v.bad,body.v3-dark #ghisPanel .ghis-tr-v.bad{color:#F08A7E}body.dark #ghisPanel .ghis-spark.bad path,body.v3-dark #ghisPanel .ghis-spark.bad path{stroke:#F08A7E}body.dark #ghisPanel .ghis-spark.bad circle,body.v3-dark #ghisPanel .ghis-spark.bad circle{fill:#F08A7E}body.dark #ghisPanel .ghis-flag.hi,body.dark #ghisPanel .ghis-flag.lo,body.v3-dark #ghisPanel .ghis-flag.hi,body.v3-dark #ghisPanel .ghis-flag.lo{background:rgba(240,138,126,.16);color:#F08A7E}#ghisPanel .ghis-grp-h{display:flex;align-items:center;justify-content:space-between;gap:8px}#ghisPanel .ghis-grp-h i{font-style:normal;font-weight:700;opacity:.85}#ghisPanel .ghis-grp-sel{flex:0 0 auto;min-height:32px;padding:0 12px;border-radius:16px;border:1px solid var(--line,#e2e8f0);background:var(--panel,#fff);color:var(--teal,#0F766E);font:700 12.5px var(--sans,system-ui);letter-spacing:0;text-transform:none;cursor:pointer}#ghisPanel .ghis-grp-sel[aria-pressed=true]{background:var(--teal,#0F766E);border-color:var(--teal,#0F766E);color:#fff}#ghisPanel .ghis-grp-sel[hidden]{display:none}#ghisPanel .ghis-selhint{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:12px 0 0;padding:10px 12px;border-radius:12px;background:rgba(15,118,110,.07);color:var(--ink,#0f172a);font:500 13.5px/1.35 var(--sans,system-ui)}#ghisPanel .ghis-selbox{position:relative;flex:0 0 auto;width:44px;height:44px;margin:-6px -6px -6px -8px;display:flex;align-items:center;justify-content:center;cursor:pointer}#ghisPanel .ghis-selbox input{position:absolute;inset:0;opacity:0;margin:0;cursor:pointer}#ghisPanel .ghis-selbox span,#ghisPanel .ghis-selbox.in{width:24px;height:24px;border-radius:50%;border:2px solid var(--slate,#9aa8b2);display:flex;align-items:center;justify-content:center;box-sizing:border-box}#ghisPanel .ghis-selbox.in{margin:0 4px 0 2px;border:none;background:rgba(15,118,110,.14);color:var(--teal,#0F766E)}#ghisPanel .ghis-selbox svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;opacity:0}#ghisPanel .ghis-selbox.in svg{opacity:1}#ghisPanel .ghis-selbox input:checked+span{background:var(--teal,#0F766E);border-color:var(--teal,#0F766E);color:#fff}#ghisPanel .ghis-selbox input:checked+span svg{opacity:1}#ghisPanel .ghis-selbox input:focus-visible+span{outline:2px solid var(--teal,#0F766E);outline-offset:2px}#ghisPanel #ghisPatientList .ghis-pt-card.ghis-row.sel{background:rgba(15,118,110,.07)!important}#ghisPanel .ghis-row+.ghis-row:before{left:100px}#ghisPanel .ghis-inunit{flex:0 0 auto;font:700 11.5px var(--sans,system-ui);color:var(--teal,#0F766E);background:rgba(15,118,110,.10);padding:4px 8px;border-radius:8px}#ghisPanel .ghis-selbar{position:fixed;left:0;right:0;bottom:0;z-index:5;display:flex;align-items:center;gap:10px;padding:12px max(16px,env(safe-area-inset-right,0px)) calc(12px + env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px));background:var(--panel,#fff);border-top:1px solid var(--line,#e2e8f0);box-shadow:0 -6px 18px rgba(16,32,40,.10)}#ghisPanel .ghis-selbar[hidden]{display:none}#ghisPanel .ghis-selbar #ghisSelTxt{flex:1 0 auto;white-space:nowrap;font:600 15px var(--sans,system-ui);color:var(--ink,#0f172a)}#ghisPanel .ghis-selclear{min-height:44px;padding:0 14px;border:none;background:none;color:var(--slate,#5a7184);font:700 14.5px var(--sans,system-ui);cursor:pointer}#ghisPanel .ghis-seladd{min-height:46px;padding:0 18px;border:none;border-radius:12px;background:var(--teal,#0F766E);color:#fff;font:800 15px/18px var(--sans,system-ui);cursor:pointer;min-width:0;overflow-wrap:anywhere}#ghisPanel .ghis-selbar.busy .ghis-seladd,#ghisPanel .ghis-selbar.busy .ghis-selclear{opacity:.5;pointer-events:none}#ghisPanel #ghisWard.ghis-has-sel{padding-bottom:96px}#ghisPanel .ghis-header{background:var(--paper,#F5F8F6);border-bottom:none}#ghisPanel .ghis-title{gap:8px}#ghisPanel .ghis-title > svg{display:none}#ghisPanel .ghis-ttl{display:flex;flex-direction:column;min-width:0}#ghisPanel .ghis-ttl b{font:800 22px/1.1 var(--sans,system-ui);color:var(--ink,#14211B);letter-spacing:-.01em}#ghisPanel .ghis-ttl small{font:600 12.5px/1.3 var(--sans,system-ui);color:var(--slate,#617068);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#ghisPanel .ghis-ttl small:empty{display:none}#ghisPanel .ghis-back,#ghisPanel .ghis-refresh-btn{width:40px;height:40px;border-radius:11px;border:1px solid var(--line,#E2E8E4);background:var(--panel,#fff);color:var(--ink,#14211B)}#ghisPanel .ghis-sbox{display:flex;align-items:center;gap:8px;height:46px;margin:0;padding:0 12px;border-radius:12px;border:1px solid var(--line,#E2E8E4);background:var(--panel,#fff);color:var(--slate,#617068);cursor:text}#ghisPanel .ghis-sbox .ghis-filter-input{flex:1;min-width:0;height:44px;border:none!important;background:transparent!important;padding:0!important;font-size:16px;outline:none;color:var(--ink,#14211B)}#ghisPanel .ghis-sbox:focus-within{border-color:var(--teal,#0F766E)}#ghisPanel .ghis-chips{display:flex;gap:8px;overflow-x:auto;margin:10px -16px 0;padding:0 16px 2px;scrollbar-width:none}#ghisPanel .ghis-chips::-webkit-scrollbar{display:none}#ghisPanel .ghis-chip{flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:18px;border:1px solid var(--line,#E2E8E4);background:var(--panel,#fff);color:var(--ink,#14211B);font:700 14px var(--sans,system-ui);cursor:pointer;white-space:nowrap}#ghisPanel .ghis-chip.on,#ghisPanel .ghis-chip[aria-expanded=true]{background:var(--teal,#0F766E);border-color:var(--teal,#0F766E);color:#fff}#ghisPanel .ghis-chip b{min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:var(--teal,#0F766E);color:#fff;font-size:12px;display:inline-flex;align-items:center;justify-content:center}#ghisPanel .ghis-chip[aria-expanded=true] b{background:#fff;color:var(--teal,#0F766E)}#ghisPanel .ghis-chip b[hidden]{display:none}#ghisPanel .ghis-fav-hint{display:none}#ghisPanel .ghis-signout{grid-column:1/-1;min-height:42px;border:1px solid var(--line,#E2E8E4);border-radius:10px;background:none;color:var(--slate,#617068);font:600 13.5px var(--sans,system-ui);cursor:pointer}#ghisPanel #ghisPatientList .ghis-pt-card.ghis-row{align-items:center;min-height:74px;padding:11px 10px 11px 12px!important}#ghisPanel .ghis-row-n{white-space:normal!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:15.5px!important;line-height:1.25!important}#ghisPanel .ghis-row-m{font-size:13px!important;margin-top:3px!important}#ghisPanel .ghis-row-m+.ghis-row-m{margin-top:1px!important}#ghisPanel .ghis-bed{align-self:flex-start;margin-top:2px}#ghisPanel .ghis-lab-header{background:var(--paper,#F5F8F6);border-bottom:none}#ghisPanel .ghis-back-sm{width:40px;height:40px;justify-content:center;border-radius:11px;border:1px solid var(--line,#E2E8E4);background:var(--panel,#fff);color:var(--ink,#14211B);font-size:0;padding:0}#ghisPanel .ghis-back-sm svg{width:20px;height:20px}#ghisPanel .ghis-lab-title{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}#ghisPanel .ghis-sec-t{font:800 12px var(--sans,system-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--slate,#617068);padding:4px 4px 7px}#ghisPanel .ghis-sec .ghis-lab-order{margin:0;padding:12px;border:none;border-top:1px solid var(--line,#E2E8E4);border-radius:0;background:transparent}#ghisPanel .ghis-sec .ghis-lab-order.open{background:rgba(15,118,110,.05)}#ghisPanel .ghis-sec .ghis-lab-order-head{align-items:center}#ghisPanel .ghis-sec .ghis-lab-order-name{flex:1;min-width:0;font:600 14.5px/1.3 var(--sans,system-ui)}#ghisPanel .ghis-sec .ghis-lab-order-dept{font:500 12.5px var(--sans,system-ui);color:var(--slate,#617068);text-align:right}#ghisPanel .ghis-sec .ghis-lab-group-name{display:none}#ghisPanel .ghis-sec.ghis-lab-group{margin-bottom:12px}@media (min-width:900px){#ghisPanel #ghisLabBody > *{max-width:760px;margin-left:auto;margin-right:auto}}@media (prefers-reduced-motion:reduce){#ghisPanel .ghis-act:active{transform:none}}";
        document.head.appendChild(st);
      }
      // "21-NOV-2026 07:51", ISO, or anything Date.parse reads; 0 when unknown so it sorts first.
      var _MON = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
      function _whenMs(s) {
        var m = /^(\d{1,2})[-\/ ]([A-Za-z]{3})[-\/ ](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(String(s || '').trim());
        if (m && _MON[m[2].toUpperCase()] != null) return new Date(+m[3], _MON[m[2].toUpperCase()], +m[1], +(m[4] || 0), +(m[5] || 0)).getTime();
        var t = Date.parse(String(s || '')); return isNaN(t) ? 0 : t;
      }
      /*LABPICK_START*/
      /* STRICT lab date, for choosing the newest result of one test. Dates used to be compared as text, so
       * "31-JAN-2026" beat "03-JUL-2026". Returns ms, or null when the text does not name one certain day:
       * 03/07/2026 is March or July depending on the reader, so it is refused, not guessed. */
      function labDateMs(s) {
        s = String(s == null ? '' : s).trim();
        var MON = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 }, y, mo, d;
        var TIME = '(?:[T ,]+(\\d{1,2}):(\\d{2})(?::(\\d{2})(?:\\.\\d+)?)?\\s*(AM|PM)?)?\\s*(Z|[+-]\\d{2}:?\\d{2})?$';
        var m = new RegExp('^(\\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ,]+(\\d{4})' + TIME, 'i').exec(s);
        if (m) { d = +m[1]; mo = MON[m[2].toUpperCase()]; y = +m[3]; }
        else if ((m = new RegExp('^(\\d{4})-(\\d{2})-(\\d{2})' + TIME, 'i').exec(s))) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; }
        else if ((m = new RegExp('^(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{4})' + TIME, 'i').exec(s))) {
          if (+m[1] <= 12 && +m[2] <= 12 && +m[1] !== +m[2]) return null;
          if (+m[2] > 12) { mo = +m[1] - 1; d = +m[2]; } else { d = +m[1]; mo = +m[2] - 1; }
          y = +m[3];
        }
        if (!m || mo == null) return null;
        var hh = +(m[4] || 0), mi = +(m[5] || 0), ss = +(m[6] || 0), ap = String(m[7] || '').toUpperCase(), tz = m[8];
        if (ap === 'PM' && hh < 12) hh += 12; else if (ap === 'AM' && hh === 12) hh = 0;
        if (hh > 23 || mi > 59 || ss > 59) return null;
        var chk = new Date(y, mo, d);
        if (chk.getFullYear() !== y || chk.getMonth() !== mo || chk.getDate() !== d) return null;   // 31 February
        if (tz) {
          var u = Date.UTC(y, mo, d, hh, mi, ss);
          if (!/^z$/i.test(tz)) { var t = tz.replace(':', ''); u -= (t.charAt(0) === '-' ? -1 : 1) * ((+t.slice(1, 3)) * 60 + (+t.slice(3, 5))) * 60000; }
          return u;
        }
        return new Date(y, mo, d, hh, mi, ss).getTime();
      }
      /* SERUM CREATININE IN mg/dL, OR null. It fills the Calvert (carboplatin) calculator, so anything
       * uncertain is "no value" and the doctor types it.
       * Conversion: 1 mg/dL = 88.4 umol/L (KDIGO 2012 CKD guideline, conversion factors table).
       * needs clinician sign-off: the factor's use here, and the limits marked below. */
      var UMOL_PER_MGDL = 88.4;
      function isSerumCreatinine(r) {
        var t = String(r.test || ''), all = [t, r.order, r.specimen, r.group].map(function (x) { return String(x || ''); }).join(' | ');
        if (!/creatinine|creatinin\b/i.test(t)) return false;
        if (/ratio|clearance|e?gfr|filtration|albumin|protein|\bacr\b|\bpcr\b|[:\/]\s*(?:\w+\W+)?creat|creat\w*\s*[:\/]\s*\w/i.test(t)) return false;
        return !/urin|\b24\s*-?\s*h|clearance|\bspot\b|fluid|ascit|pleural|periton|synovial|pericardial|\bcsf\b|cerebrospinal|\bdrain|dialysa|amniotic/i.test(all);
      }
      function creatinineMgDl(r) {
        var m = /^\s*(\d{1,4}(?:\.\d+)?)\s*([a-z\u00b5\u03bc][a-z\u00b5\u03bc]*\s*\/\s*[a-z]+)?\s*(?:\(?[HL]\)?|\*)?\s*$/i.exec(String(r.result == null ? '' : r.result));
        if (!m) return null;                                  // "<0.5", "1,2", "see note"
        var v = parseFloat(m[1]), u = String(r.units || m[2] || '').toLowerCase().replace(/[\s.]+/g, ''), hi = parseFloat(r.high), mg;
        if (r.units && m[2] && String(m[2]).toLowerCase().replace(/\s+/g, '') !== u) return null;   // two units that disagree
        if (/^mgs?\/(dl|100ml)$/.test(u) || u === 'mg%') mg = v;
        else if (/^([\u00b5\u03bcu]mol|micromol|micromoles?|mcmol)\/l(it(er|re))?$/.test(u)) mg = v / UMOL_PER_MGDL;
        else if (!u && hi >= 0.5 && hi <= 2) mg = v;          // no unit, but the lab's own upper limit is a mg/dL one (needs clinician sign-off)
        else return null;
        // Outside this range the unit or the row is more likely wrong than the patient (needs clinician sign-off).
        if (!(mg >= 0.1 && mg <= 25)) return null;
        return Math.round(mg * 100) / 100;
      }
      /* rows: [{ test, result, units, high, order, specimen, date }]; rows.failed / failedDates = reports not read.
       * -> { value, date } or { reason }. The NEWEST serum creatinine or nothing: never an older one in
       * place of a newer one that could not be read. */
      function pickCreatinine(rows, now) {
        var c = (rows || []).filter(isSerumCreatinine).filter(function (r) { return /\d/.test(String(r.result == null ? '' : r.result)); });
        var missed = (rows && rows.failedDates) || [];
        if (!c.length) return { reason: rows && (rows.failed || missed.length) ? 'unread' : 'none' };
        var best = null, bestT = -Infinity, clash = false;
        function drawn(r) { var x = labDateMs(r.collected); return x == null ? -Infinity : x; }   // two draws under one order date
        for (var i = 0; i < c.length; i++) {
          var t = labDateMs(c[i].date);
          if (t == null || t > now + 86400000) return { reason: 'undated' };
          if (t > bestT || (t === bestT && drawn(c[i]) > drawn(best))) { best = c[i]; bestT = t; clash = false; }
          else if (t === bestT && drawn(c[i]) === drawn(best) && creatinineMgDl(c[i]) !== creatinineMgDl(best)) clash = true;
        }
        // A report that did not load and may be newer could hold a newer creatinine.
        var day = new Date(bestT); day = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
        if (missed.some(function (d) { var x = labDateMs(d); return x == null || x >= day; })) return { reason: 'unread' };
        if (clash) return { reason: 'conflict' };
        var v = creatinineMgDl(best);
        return v == null ? { reason: 'unit' } : { value: v, date: String(best.date).trim() };
      }
      /*LABPICK_END*/
      /* A LAB READ THAT FAILED IS NOT "NO LABS". A detail reply counts as read only when it carries a tests list. */
      function labDetailMissed(d) { return !d || !!d.error || !!d.unreadable || Object.prototype.toString.call(d.tests) !== '[object Array]'; }
      function labListMissed(j) { return !j || !!j.error || !!j.unreadable || Object.prototype.toString.call(j.orders) !== '[object Array]'; }
      // miss = { list: true when the order list itself failed, n: reports that failed, of: reports asked for }
      function labMissText(miss) {
        if (miss.list) return 'Labs could not be loaded. Try again.';
        return miss.n ? miss.n + ' of ' + miss.of + ' lab reports could not be loaded. Try again.' : '';
      }
      // Trend line for one lab (needs two points): normal range as a faint band, latest point marked.
      function _spark(it) {
        var pts = it.pts.slice(-8);
        if (pts.length < 2) return '<span class="ghis-spark none"></span>';
        var vals = pts.map(function(p) { return p.v; });
        if (!isNaN(it.low)) vals.push(it.low);
        if (!isNaN(it.high)) vals.push(it.high);
        var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), W = 72, H = 22, pad = 3;
        if (mx === mn) { mx += 1; mn -= 1; }
        function y(v) { return (H - pad - (v - mn) / (mx - mn) * (H - 2 * pad)).toFixed(1); }
        var step = (W - 2 * pad) / (pts.length - 1);
        var d = pts.map(function(p, i) { return (i ? 'L' : 'M') + (pad + i * step).toFixed(1) + ' ' + y(p.v); }).join(' ');
        var band = (!isNaN(it.low) && !isNaN(it.high)) ? '<rect x="0" y="' + y(it.high) + '" width="' + W + '" height="' + Math.max(1, (y(it.low) - y(it.high))).toFixed(1) + '" class="band"/>' : '';
        var lx = (pad + (pts.length - 1) * step).toFixed(1), ly = y(pts[pts.length - 1].v);
        return '<svg class="ghis-spark' + (it.flag ? ' bad' : '') + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' + band + '<path d="' + d + '"/><circle cx="' + lx + '" cy="' + ly + '" r="2.4"/></svg>';
      }
      function statusBadge(status) {
        var cls = 'ghis-status-other', label = status || 'Unknown';
        if (!status) return '<span class="ghis-pt-status ghis-status-other">—</span>';
        var s = status.toLowerCase();
        if (s.indexOf('occupied') !== -1) cls = 'ghis-status-occupied';
        else if (s.indexOf('bed') !== -1)  cls = 'ghis-status-bed';
        else if (s.indexOf('discharge') !== -1) cls = 'ghis-status-discharge';
        return '<span class="ghis-pt-status ' + cls + '">' + esc(label) + '</span>';
      }
    
      function esc(s) {
        return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
      }
      // Privacy mode (privacy-mode.js): wrap a patient identifier so it can be masked on screen; plain esc() without it.
      function phi(kind, v, html) { var P = window.SMD_PRIVACY_MODE; return P ? P.wrap(kind, v, html) : (html == null ? esc(v) : html); }
      function pv(kind, v) { var P = window.SMD_PRIVACY_MODE; return P ? P.screenText(kind, v) : String(v == null ? '' : v); }
      // Ward-Sync lab/culture reports arrive from GHIS as raw HTML (styled <div>/<span>,
      // &nbsp; runs, &quot;/&ldquo; entities). We NEVER render that HTML — we flatten it to
      // clean, readable text: block tags → line breaks, then DOMParser strips tags + decodes
      // entities inertly (no resource loads, never inserted into the live DOM), then collapse
      // &nbsp;/whitespace runs and blank lines. Plain values pass through untouched.
      function htmlToText(s) {
        s = String(s == null ? '' : s);
        if (!/[<&]/.test(s)) return s.trim();
        s = s.replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/\s*(div|p|li|tr|h[1-6])\s*>/gi, '\n');
        var txt;
        try { var doc = new DOMParser().parseFromString(s, 'text/html'); txt = (doc && doc.body && doc.body.textContent) || ''; }
        catch (e) { txt = s.replace(/<[^>]*>/g, ''); }
        txt = txt.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ");
        var lines = txt.split('\n').map(function (l) { return l.trim(); }), out = [];
        for (var i = 0; i < lines.length; i++) { if (lines[i] || (out.length && out[out.length - 1])) out.push(lines[i]); }
        return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      }
      // A result is a NARRATIVE report (culture/Truenat/histopath) rather than a discrete value
      // when it carries HTML markup or is long — those render full-width, not in the value chip.
      function isNarrativeResult(v) { v = String(v == null ? '' : v); return /<[a-z!/]/i.test(v) || v.length > 140; }
      // Safe for a value embedded in a single-quoted JS string inside an HTML
      // attribute (e.g. onclick="fn('<here>')"). Backslash-escape \ and ' so they
      // survive HTML-decoding of the attribute, then HTML-escape & < > " for the
      // attribute context. Prevents names like O'Brien / D'Souza from breaking the
      // inline handler.
      function jsq(s) {
        return String(s == null ? '' : s)
          .replace(/\\/g, '\\\\').replace(/'/g, "\\'")
          .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      }
    
      // Map a raw GHIS IPWorkList patient → the ICU/Ward patient record. Imports ALL available
      // fields — MR# (patientId), treating doctor, department — as their OWN fields; does NOT
      // overload Diagnosis (left blank for the clinician). Shared by loadIntoICU + addToDashboard.
      function demoFromPatient(p) {
        var dem = { hospital: 'GHIS Ward', status: 'ward' };
        if (!p) return dem;
        if (p.patientFirstName) dem.name = p.patientFirstName;
        if (p.gender) dem.sex = p.gender;
        if (p.bedName) dem.bed = p.bedName;
        if (p.patientId != null && p.patientId !== '') dem.mrn = String(p.patientId);
        var doc = (p.employeeFirstName || '').trim();
        if (doc && doc.toLowerCase() !== 'dr' && doc.toLowerCase() !== 'dr.') dem.doctor = doc;
        if (p.deptDescription) dem.dept = p.deptDescription;
        var a = parseInt(p.dob, 10); if (!isNaN(a) && a > 0 && a < 130) dem.age = a;
        // The name travels with the patient into every ICU list, unit and share, so the mark is on it.
        if (isDemoPid(p.patientId)) { dem.name = 'DEMO ' + (dem.name || 'patient'); dem.hospital = 'DEMO'; }
        return dem;
      }
      // "Adding to: <unit> ▾" bar — reflects/switches the dashboard's active unit so ticks file into
      // the right ICU/Ward unit (resolves "can't select units after sign-in"). Fed by ICU.unitList().
      function renderAddTarget() {
        var el = document.getElementById('ghisAddTarget'); if (!el) return;
        if (!(window.ICU && ICU.unitList)) { el.style.display = 'none'; return; }
        // ensureUnits() starts the live group subscription (units load async, even when the ICU
        // dashboard was never opened) AND registers this fn to re-render as units arrive — so a
        // just-created ward shows up here instead of only the first-loaded unit.
        var units = [];
        try { units = (ICU.ensureUnits ? ICU.ensureUnits(renderAddTarget) : ICU.unitList()) || []; } catch (e) {}
        el.style.display = 'flex';
        if (!units.length) {
          el.innerHTML = '<span style="font:700 12px var(--sans,system-ui);color:var(--slate,#5a7184)">Adding to dashboard</span>' +
            '<button onclick="if(window.ICU&&ICU.openUnits)ICU.openUnits()" style="margin-left:auto;background:none;border:none;color:var(--teal,#0e6e63);font:700 12px var(--sans,system-ui);cursor:pointer">Set up a unit ›</button>';
          return;
        }
        var opts = units.map(function (u) { return '<option value="' + esc(u.key) + '"' + (u.active ? ' selected' : '') + '>' + esc(u.label) + '</option>'; }).join('');
        el.innerHTML = '<span style="font:700 12px var(--sans,system-ui);color:var(--slate,#5a7184);flex:0 0 auto">Adding to</span>' +
          '<select onchange="GHIS.setAddTarget(this.value)" style="flex:1;min-width:0;margin-left:8px;padding:7px 8px;border:1px solid var(--line,#e4eae8);border-radius:8px;font:600 13px var(--sans,system-ui);background:var(--panel,#fff);color:var(--ink,#0f172a)">' + opts + '</select>';
      }
      /* Ward list (owner 2026-11-22, variant A): grouped one-line rows, bed badge first, so ~9 patients fit a phone screen.
       * Tap a row to open the patient (Assess, Call, Lab Watch and trends live there). The Add toggle stays on the row
       * for bulk-adding to a dashboard unit, and Select replaces it while another module is picking a patient. */
      // Bed number for the badge: the trailing number part ("Ward25-5" -> "25-5", "GM-1" -> "GM-1" kept when short).
      function _bedBadge(b) {
        var t = String(b || '').trim();
        if (!t) return '';
        if (t.length <= 5) return t;
        var m = /(\d+[A-Za-z]?(?:[-\/ ]\d+[A-Za-z]?)?)\s*$/.exec(t);
        return m ? m[1] : t.slice(-5);
      }
      // Rosters arrive in capitals ("Mr. BEHARA ANNAJI RAO"); show them in normal capitals for reading, initials kept.
      function _nameCase(n) {
        var t = String(n || '').trim();
        if (!t || t !== t.toUpperCase()) return t;
        return t.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, function(m, a, b) { return a + b.toUpperCase(); });
      }
      function _docName(d) {
        var t = String(d || '').trim().replace(/^(dr\.?\s*)+/i, '');
        return t ? 'Dr. ' + _nameCase(t) : '';
      }
      function _hospitalName() {
        if (DEMO) return 'DEMO: StewardMD Hospital';
        if (_connectCtx && _connectCtx.name) return _connectCtx.name;
        if (_adapterCtx && (_adapterCtx.label || _adapterCtx.name)) return _adapterCtx.label || _adapterCtx.name;
        return 'GIMSR';
      }
      var _lastGroups = [], _lastShown = [];
      function _unitLabel() { try { return (window.ICU && ICU.currentUnitLabel && ICU.currentUnitLabel()) || 'the unit'; } catch (e) { return 'the unit'; } }
      // Bottom bar for multi-select: "N selected", Clear, "Add N to <unit>". Hidden while nothing is ticked or while picking one.
      function renderSelBar() {
        var ward = document.getElementById('ghisWard'); if (!ward) return;
        var bar = document.getElementById('ghisSelBar');
        if (!bar) {
          bar = document.createElement('div'); bar.id = 'ghisSelBar'; bar.className = 'ghis-selbar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Selected patients');
          ward.appendChild(bar);
        }
        var n = Object.keys(GHIS._sel || {}).length;
        if (!n || GHIS._pickCb || !GHIS._selMode) { bar.hidden = true; ward.classList.remove('ghis-has-sel'); return; }
        if (bar.classList.contains('busy')) return;
        bar.hidden = false; ward.classList.add('ghis-has-sel');
        bar.innerHTML = '<span id="ghisSelTxt" aria-live="polite"><b>' + n + '</b> selected</span>' +
          '<button type="button" class="ghis-selclear" onclick="GHIS.clearSel()">Clear</button>' +
          '<button type="button" class="ghis-seladd" onclick="GHIS.addSelected()">Add ' + n + ' to ' + esc(_unitLabel()) + '</button>';
      }
      function renderGroupButtons() {
        Array.prototype.forEach.call(document.querySelectorAll('#ghisPatientList .ghis-grp-sel'), function(b) {
          var gi = b.getAttribute('data-gi'), g = gi === 'all' ? { items: _lastShown } : _lastGroups[+gi];
          var pending = g ? g.items.filter(function(p) { return !_addedPids[p.patientId]; }) : [];
          var all = pending.length && pending.every(function(p) { return GHIS._sel[p.patientId]; });
          b.hidden = !pending.length;
          b.textContent = all ? 'Clear' : (gi === 'all' ? 'Select all ' + pending.length + ' shown' : 'Select all');
          b.setAttribute('aria-pressed', all ? 'true' : 'false');
        });
      }
      function syncSelBoxes() {
        Array.prototype.forEach.call(document.querySelectorAll('#ghisPatientList input[data-sel-pid]'), function(i) {
          i.checked = !!GHIS._sel[i.getAttribute('data-sel-pid')];
          var r = i.closest ? i.closest('.ghis-row') : null; if (r) r.classList.toggle('sel', i.checked);
        });
      }
      function renderPatients(list, groupBy) {
        var el = document.getElementById('ghisPatientList');
        if (!el) return;
        _ensureWardCss();
        if (!list || list.length === 0) {
          el.innerHTML = '<div class="ghis-empty"><b>No patients match.</b><span>Clear a filter or the search to see more.</span>' +
            '<button type="button" class="ghis-fclear" onclick="ghisClearFilters();var s=document.getElementById(\'ghisSearchPt\');if(s){s.value=\'\';ghisApplyFilters();}">Show all patients</button></div>';
          return;
        }
        renderAddTarget();
        var picking = !!GHIS._pickCb;
        // The unit bar matters only while adding (Select mode); the plain list and module picks hide it.
        try { var at = document.getElementById('ghisAddTarget'); if (at && (picking || !GHIS._selMode)) at.style.display = 'none'; } catch (e) {}
        var keyOf = groupBy === 'dept' ? function(p) { return String(p.deptDescription || '').trim() || 'Other'; }
          : groupBy === 'ward' ? function(p) { return _wardOf(p) || 'No ward'; }
          : groupBy === 'floor' ? function(p) { return _floorOf(p) || 'No floor'; }
          : groupBy === 'doctor' ? function(p) { var d = String(p.employeeFirstName || '').trim(); return d && !/^dr\.?$/i.test(d) ? 'Dr. ' + d : 'No doctor'; } : null;
        function row(p) {
          var nm = (p.patientFirstName && String(p.patientFirstName).trim()) ? _nameCase(p.patientFirstName) : '(no name)';
          var docN = _docName(p.employeeFirstName);
          var sx = String(p.gender || '').trim().charAt(0).toUpperCase();
          var added = !!_addedPids[p.patientId];
          var open = 'GHIS.onPatient(\'' + jsq(p.episodeId) + '\',\'' + jsq(p.patientId) + '\',\'' + jsq(p.patientFirstName) + '\')';
          var meta = [[esc(p.dob || ''), sx].filter(Boolean).join(' '), (p.bedName ? 'Bed ' + esc(String(p.bedName).trim()) : ''), (p.queueStatus ? esc(String(p.queueStatus).trim()) : '')].filter(Boolean).join(' · ');
          var meta2 = [esc(docN), phi('id', p.patientId, esc(p.patientId))].filter(Boolean).join(' · ');
          var bed = _bedBadge(p.bedName);
          var selOn = !!GHIS._sel[p.patientId];
          var lead = (picking || !GHIS._selMode) ? '' : (added
            ? '<span class="ghis-selbox in" title="Already in ' + esc(_unitLabel()) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>'
            : '<label class="ghis-selbox" onclick="event.stopPropagation()"><input type="checkbox" data-sel-pid="' + esc(p.patientId) + '"' + (selOn ? ' checked' : '') +
                ' aria-label="Select ' + esc(nm) + '" onchange="this.closest(\'.ghis-row\').classList.toggle(\'sel\',this.checked);GHIS.toggleSel(\'' + jsq(p.episodeId) + '\',\'' + jsq(p.patientId) + '\',\'' + jsq(p.patientFirstName) + '\',this.checked)">' +
                '<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span></label>');
          var tail = picking
            ? '<button class="ghis-pt-call ghis-pt-select" type="button" onclick="event.stopPropagation();' + open + '">Select</button>'
            : (added ? '<span class="ghis-inunit">In unit</span>' : '') + '<svg class="ghis-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
          return '<div class="ghis-pt-card ghis-row' + (selOn ? ' sel' : '') + '" role="button" tabindex="0" data-pid="' + esc(p.patientId) + '" onclick="' + open + '" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();' + open + '}">' + lead +
            '<span class="ghis-bed' + (bed ? '' : ' none') + '" aria-label="' + (bed ? 'Bed ' + esc(p.bedName) : 'No bed') + '">' + (bed ? esc(bed) : '&middot;') + '</span>' +
            '<div class="ghis-row-t"><div class="ghis-row-n">' + phi('name', p.patientFirstName, esc(nm)) + '</div>' +
              '<div class="ghis-row-m">' + meta + '</div>' + (meta2 ? '<div class="ghis-row-m">' + meta2 + '</div>' : '') + '</div>' + tail + '</div>';
        }
        var html = picking ? '<div class="ghis-pick-banner">Tap <b>Select</b> on the patient you want.</div>'
          : !GHIS._selMode ? ''
          : '<div class="ghis-selhint"><span>Tick patients to add to <b>' + esc(_unitLabel()) + '</b>, or a whole group.</span><button type="button" class="ghis-grp-sel" data-gi="all" onclick="GHIS.selectGroup(\'all\')">Select all shown</button></div>';
        var groups = [];
        if (keyOf) {
          var idx = {};
          list.forEach(function(p) { var k = keyOf(p); if (!(k in idx)) { idx[k] = groups.length; groups.push({ k: k, items: [] }); } groups[idx[k]].items.push(p); });
          html += groups.map(function(g, gi) {
            return '<div class="ghis-grp-h"><span>' + esc(g.k) + ' <i>&middot; ' + g.items.length + '</i></span>' +
              ((picking || !GHIS._selMode) ? '' : '<button type="button" class="ghis-grp-sel" data-gi="' + gi + '" onclick="GHIS.selectGroup(' + gi + ')">Select all</button>') + '</div>' +
              '<div class="ghis-grp">' + g.items.map(row).join('') + '</div>';
          }).join('');
        } else {
          html += '<div class="ghis-grp">' + list.map(row).join('') + '</div>';
        }
        _lastGroups = groups; _lastShown = list;
        el.innerHTML = html;
        renderGroupButtons(); renderSelBar();
      }

      function abnormalClass(t) {
        // numeric result outside [low, high] → abnormal
        if (t.critical && String(t.critical).trim() && String(t.critical) !== '0') return ' abnormal';
        var v = parseFloat(t.result), lo = parseFloat(t.low), hi = parseFloat(t.high);
        if (!isNaN(v)) {
          if (!isNaN(lo) && v < lo) return ' abnormal';
          if (!isNaN(hi) && v > hi) return ' abnormal';
        }
        return '';
      }
    
      function renderLabDetail(d) {
        if (d.error === 'session_expired') return '<div class="ghis-lab-empty">Session expired: reconnect in the Ward panel.</div>';
        if (labDetailMissed(d)) return '<div class="ghis-lab-detail-empty">This report could not be loaded. Close it and try again.</div>';
        var tests = d.tests || [];
        if (tests.length === 0) return '<div class="ghis-lab-detail-empty">No values recorded for this order.</div>';
        /* WHEN WAS THIS DRAWN. Both adapters already answer with the sample's own timestamps
         * (collected / reported) and the drawer threw them away, so an opened panel showed values with
         * no time against them. On a renal panel repeated through the day that is the difference
         * between a rising creatinine and a duplicate row. */
        /* The agent's adapter answers collected and reported with the SAME value when the hospital's
         * list carries one date column (ghis-shim detailFor), so print it once rather than as
         * "Collected X · Reported X". */
        var when = [];
        if (d.collected && d.reported && String(d.collected) === String(d.reported)) when.push(esc(d.collected));
        else {
          if (d.collected) when.push('Collected ' + esc(d.collected));
          if (d.reported) when.push('Reported ' + esc(d.reported));
        }
        var html = when.length ? '<div class="ghis-rad-meta">' + when.join(' · ') + '</div>' : '';
        tests.forEach(function(t) {
          var cls = abnormalClass(t);
          var antibiogram = t.antibiogram && String(t.antibiogram).trim();
          var testLbl = '<div class="ghis-lab-test">' + esc(t.test || '') + (t.method ? ' <span style="color:var(--slate);font-weight:400;font-size:11px">(' + esc(t.method) + ')</span>' : '') + '</div>';
          if (isNarrativeResult(t.result)) {
            // Culture / Truenat / histopath narrative — flatten HTML to clean text and show it
            // FULL-WIDTH (never squeezed into the value chip, never as raw markup).
            html += '<div class="ghis-lab-row" style="display:block">' + testLbl +
              '<div class="ghis-rad-report" style="margin-top:4px">' + esc(htmlToText(t.result)).replace(/\n/g, '<br>') + '</div>' +
            '</div>';
          } else {
            html += '<div class="ghis-lab-row">' + testLbl +
              '<div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px">' +
                '<div class="ghis-lab-val' + cls + '">' + esc(htmlToText(t.result) || '—') + (t.units ? ' <span style="font-weight:400;color:var(--slate)">' + esc(t.units) + '</span>' : '') + '</div>' +
                (t.range ? '<div class="ghis-lab-date">ref ' + esc(t.range) + '</div>' : '') +
              '</div>' +
            '</div>';
          }
          if (antibiogram) {
            html += '<div class="ghis-lab-abx">' + esc(antibiogram).replace(/\n/g, '<br>') + '</div>';
          }
        });
        return html;
      }
    
      Object.assign(GHIS, {
        __setAgentApi: function (fn) { _agentApi = fn; },
        _patientId: null,
        // The patient currently opened in the ward drawer, used by the Drug-Interactions
        // "Fetch from Ward Sync" import to know whose medication history to pull. Kept
        // deliberately minimal (id + first name only) — never MRN/UHID/bed/clinician.
        _selectedPatient: null,
        // Public getter for the currently-selected Ward-Sync patient. Returns null when
        // none is selected (import stays disabled). name is display-only, id is required.
        getSelectedPatient: function() { return GHIS._selectedPatient ? { patientId: GHIS._selectedPatient.patientId, name: GHIS._selectedPatient.name, episodeId: GHIS._selectedPatient.episodeId || '' } : null; },
        // Bearer token for authorized GHIS proxy calls (used by GHISMEDS medication fetch).
        getToken: function() { return getToken(); },
        // Offline demo dataset (demo-hospital.js), for a live meeting with no GHIS login
        // needed. Flattens branches -> _patients (same raw shape ghisLoadPatients expects)
        // and reuses it unmodified: authFetch()'s demoFetch() branch answers every /patients,
        // /lab, /lab-detail call from this data, so ICU bridging, filters, search, and
        // calculator auto-fill all run through the exact real-GHIS code path. ghisDisconnect
        // clears DEMO, so signing out cleanly returns to the real GHIS sign-in screen.
        loadDemoHospital: function (dataset) {
          _connectCtx = null;
          var flat = [], labsById = {}, imgById = {}, imgByResult = {}, vitalsById = {};
          (dataset && dataset.branches || []).forEach(function (b) {
            (b.patients || []).forEach(function (p) {
              flat.push({ patientId: p.patientId, episodeId: p.episodeId, patientFirstName: p.name,
                gender: p.gender, bedName: p.bed, employeeFirstName: p.doctor, deptDescription: b.dept, wardName: p.ward || b.ward || '', floorName: p.floor || b.floor || '',
                dob: String(p.age) });
              labsById[p.patientId] = p.labs || [];
              imgById[p.patientId] = p.imaging || [];
              (p.imaging || []).forEach(function (im) { imgByResult[im.resultid] = im; });
              if (p.vitals) vitalsById[p.patientId] = p.vitals;
            });
          });
          DEMO = { patients: flat, labsByPatientId: labsById, imagingByPatientId: imgById,
            imagingByResultId: imgByResult, vitalsByPatientId: vitalsById };
          _connected = true; try { dot(true); } catch (e) {}
          renderDemoBanner();
          showScreen('ward');
          ghisLoadPatients();

          // Pre-populate a real, named ICU unit board with its 5 patients, fully filled (labs
          // trends + vitals baked into each saved snapshot) — so opening ICU shows an active,
          // populated unit immediately, not one-at-a-time bridging from Ward Sync.
          try {
            if (window.ICU && ICU.selectUnitByKey && ICU.addWardPatientToRoster) {
              var micuPatients = flat.filter(function (p) { return p.deptDescription === 'StewardMD MICU'; });
              if (micuPatients.length) {
                var demoUnit = 'DEMO StewardMD MICU';
                Promise.resolve(ICU.selectUnitByKey('s:icu:' + encodeURIComponent(demoUnit))).then(function () {
                  // Only ever into the demo's own unit. If another unit (a shared one) is still active, add nobody.
                  if (!DEMO || !ICU.currentUnitLabel || String(ICU.currentUnitLabel()).indexOf(demoUnit) !== 0) return;
                  micuPatients.forEach(function (p) {
                    Promise.resolve(ICU.addWardPatientToRoster({
                      patient: demoFromPatient(p), patientId: p.patientId, episodeId: p.episodeId, source: 'Ward Sync demo',
                      labs: labsById[p.patientId] || [], vitals: vitalsById[p.patientId] || []
                    })).catch(function () {});
                  });
                }).catch(function () {});
              }
            }
          } catch (e) {}
        },
        // Persist a token another module obtained via the SAME /login proxy (e.g. the OPD
        // queue's sign-in) so the whole app shares ONE GHIS session — sign in once, everywhere.
        // Empty string signs out everywhere. Scoped per Firebase uid like every GHIS token here.
        setToken: function(t) { if (t) clearDemo(); setToken(t || ''); _connected = !!t; try { dot(!!t); } catch (e) {} },
        // Programmatic login for device-local Auto-fetch (autofetch.js): silently sign in with a
        // credential the doctor stored in the OS Keychain/Keystore ON THIS DEVICE. Same /login as
        // the manual form; resolves true on success. Never persists the password anywhere here.
        loginWith: function(userId, password) {
          if (!userId || !password) return Promise.resolve(false);
          return fbToken().then(function(jwt){
            var h = { 'Content-Type': 'application/json' }; if (jwt) h['Authorization'] = 'Bearer ' + jwt;
            return fetch(PROXY + '/login', { method: 'POST', headers: h, body: JSON.stringify({ userId: userId, password: password }) });
          })
            .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, d: d }; }); })
            .then(function(res) { if (res.ok && res.d && res.d.token) { clearDemo(); setToken(res.d.token); _connected = true; try { dot(true); } catch (e) {} return true; } return false; })
            .catch(function() { return false; });
        },
        // NON-UI session check: resolves true if a live session is ready (silently refreshed, or
        // re-logged-in from a remembered device credential), false otherwise. Opens NO panel — the
        // caller decides the UI (the OPD queue shows its own gate; ensureSession opens Ward Sync).
        checkSession: checkSession,
        // Proactively verify the persisted GHIS session BEFORE a workflow needs it (e.g. the app was
        // reopened straight into OPD). Same as checkSession but opens the Ward Sync login on failure so
        // the doctor re-signs in UP FRONT instead of hitting a wall mid-load.
        ensureSession: function() {
          return checkSession().then(function(ok) { if (!ok) { try { window.openGHIS && window.openGHIS(); } catch (e) {} } return ok; });
        },
        // Proxy base so GHISMEDS uses the SAME endpoint origin as the ward panel.
        getProxyBase: function() { return PROXY; },
        // Clear the selection + any GHIS import draft (called on disconnect / patient-switch).
        clearSelectedPatient: function() {
          GHIS._selectedPatient = null; GHIS._patientId = null; GHIS._drawerCache = null;
          try { if (window.GHISMEDS && window.GHISMEDS.clearDraft) window.GHISMEDS.clearDraft(); } catch (e) {}
          try { if (window.SMD_WARD_ASKMAIK && SMD_WARD_ASKMAIK.onClosePatient) SMD_WARD_ASKMAIK.onClosePatient(); } catch (e) {}
        },
        // Deep-link target from a background lab-watch push (/?ghisRef=<ref>, resolved to a real
        // patientId first — see SMD_WATCH.resolveRef): open Ward Sync, wait for the ward list to
        // load, then open that patient's lab drawer. If the patient isn't in the current ward list
        // (e.g. discharged), prefill the search with the id.
        openPatientById: function(patientId) {
          if (!patientId) return;
          var pid = String(patientId);
          if (DEMO && !isDemoPid(pid)) clearDemo();   // an alert about a real patient never searches the demo list
          try { window.openGHIS && window.openGHIS(); } catch (e) {}
          var tries = 0;
          (function waitAndOpen() {
            if (_connected && _patients && _patients.length) {
              var p = null;
              for (var i = 0; i < _patients.length; i++) { if (String(_patients[i].patientId) === pid) { p = _patients[i]; break; } }
              if (p) { try { GHIS.openLab(p.episodeId, p.patientId, p.patientFirstName); } catch (e) {} return; }
              var s = document.getElementById('ghisSearchPt'); if (s) { s.value = pid; try { window.ghisApplyFilters(); } catch (e) {} }
              return;
            }
            if (++tries > 40) return;   // ~20s for auto-connect + patient fetch
            setTimeout(waitAndOpen, 500);
          })();
        },
        openLab: function(episodeId, patientId, name) {
          var drawer = document.getElementById('ghisLabDrawer');
          var title  = document.getElementById('ghisLabTitle');
          var body   = document.getElementById('ghisLabBody');
          if (!drawer) return;
          // Patient switch: if a different patient was selected before, clear the old import draft.
          if (GHIS._selectedPatient && String(GHIS._selectedPatient.patientId) !== String(patientId)) {
            try { if (window.GHISMEDS && window.GHISMEDS.clearDraft) window.GHISMEDS.clearDraft(); } catch (e) {}
          }
          // episodeId is the GHIS VISIT this selection belongs to. Store it: an Initial-Assessment
          // write attaches to a visit, and without it the assessment GET returns a blank doc_id 0
          // form and the write is (correctly) refused. SMD_WATCH below already read
          // _selectedPatient.episodeId, which was always undefined until now.
          GHIS._selectedPatient = { patientId: patientId, name: name, episodeId: episodeId || '' };
          GHIS._patientId = patientId;
          GHIS._drawerCache = { patientId: String(patientId), labs: null, imaging: null, meds: null };
          title.innerHTML = phi('name', name, esc(name)) + ' (' + phi('id', patientId, esc(patientId)) + ')';
          var lwOk = !!(window.ICU && ICU.openLabWatch && (!ICU.labWatchOn || ICU.labWatchOn()));
          // Background (closed-app) alerts via native push — only for signed-in doctors, and only
          // when the watch-lab client + a verifiable account are present (SMD_WATCH is consent-gated).
          var bgOk = !!(window.SMD_WATCH && window.SMD_AUTH && window.SMD_AUTH.currentUser);
          // Compact single header: one Lab Watch control (opens the unified sheet — in-app now, with
          // "turn on 24/7" inside). Adding to the dashboard is done via the list checkbox; auto-fetch
          // lives in the dashboard (removed here).
          /* Patient screen (owner 2026-11-22, variant A + B's trend lines): who, four actions, then the latest results
           * with a trend line each (normal range shaded), then medications, imaging and every lab order as before. */
          _ensureWardCss();
          var pr = null, ros = _patients || [];
          for (var pi = 0; pi < ros.length; pi++) { if (String(ros[pi].patientId) === String(patientId)) { pr = ros[pi]; break; } }
          var pdoc = pr && String(pr.employeeFirstName || '').trim(), psx = pr ? String(pr.gender || '').trim().charAt(0).toUpperCase() : '';
          var pmeta = pr ? [[esc(pr.dob || ''), psx].filter(Boolean).join(' '), (pr.bedName ? 'Bed ' + esc(pr.bedName) : ''), esc(String(pr.deptDescription || '').trim()),
            (pdoc && !/^dr\.?$/i.test(pdoc) ? 'Dr. ' + esc(pdoc) : '')].filter(Boolean).join(' &middot; ') : '';
          var padded = !!_addedPids[patientId], q3 = '\'' + jsq(episodeId) + '\',\'' + jsq(patientId) + '\',\'' + jsq(name) + '\'';
          body.innerHTML =
            '<div class="ghis-pv-h"><div class="ghis-pv-n">' + phi('name', name, esc(name)) + '</div><div class="ghis-pv-m">' + (pmeta ? pmeta + ' &middot; ' : '') + phi('id', patientId, esc(patientId)) + '</div></div>' +
            '<div class="ghis-acts">' +
              '<button type="button" class="ghis-act pri ghis-pt-assess" title="Initial assessment" onclick="event.stopPropagation();GHIS.openAssessment(' + q3 + ')">' + '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 15h6"/><path d="M12 12v6"/></svg>' + '<span>Assess</span></button>' +
              '<button type="button" class="ghis-act" onclick="GHIS.callPatient(\'' + jsq(patientId) + '\',this)">' + '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.81.36 1.6.68 2.34a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.74-1.24a2 2 0 0 1 2.11-.45c.74.32 1.53.55 2.34.68A2 2 0 0 1 22 16.92z"/></svg>' + '<span>Call</span></button>' +
              (lwOk ? '<button type="button" class="ghis-act" onclick="GHIS.watchLabs(\'' + jsq(patientId) + '\')">' + wIco("bell") + '<span>Lab Watch</span></button>' : '') +
              '<label class="ghis-act' + (padded ? ' on' : '') + '" title="Add to the current dashboard unit"><input type="checkbox"' + (padded ? ' checked' : '') + ' onchange="this.parentNode.classList.toggle(\'on\',this.checked);GHIS.toggleAdd(' + q3 + ',this)">' + '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>' + '<span>' + (padded ? 'Added' : 'Add to unit') + '</span></label>' +
            '</div>' +
            '<div id="ghisTrendSection"><div class="ghis-loading">Loading latest results\u2026</div></div>' +
            '<div id="ghisMedSection"></div><div id="ghisRadSection"></div><div id="ghisLabSection"><div class="ghis-loading">Loading lab orders\u2026</div></div>';
          drawer.style.display = '';
          // Open at the TOP. The drawer is position:absolute; inset:0 inside #ghisWard, which is a
          // scrolled container (the patient list). If the list is scrolled down when a patient is
          // tapped, the drawer's inset:0 top sits above the visible area, so the detail appears
          // mid-way and the user has to scroll up. Remember the list position, then reset the list
          // + the drawer's own scroll so the detail opens like a fresh screen from its header.
          try {
            var ward = document.getElementById('ghisWard');
            // iPad landscape (ipad-hospital.css): the drawer is the right pane beside the list, so the list
            // keeps its place and the tapped card is marked as the open patient. Phones are unchanged.
            var split = document.documentElement.classList.contains('smd-tablet') && window.innerWidth >= 1000;
            GHIS._listScroll = ward ? ward.scrollTop : 0;
            if (ward && !split) ward.scrollTop = 0;
            drawer.scrollTop = 0;
            if (split) {
              var lb = document.getElementById('ghisLabBody'); if (lb) lb.scrollTop = 0;
              Array.prototype.forEach.call(document.querySelectorAll('#ghisPatientList .ghis-pt-card'), function (c) {
                c.classList.toggle('ghis-pt-sel', c.getAttribute('data-pid') === String(patientId));
              });
            }
          } catch (e) {}
          GHIS.loadMedications(patientId);
          GHIS.loadRadiology(patientId);
          GHIS.loadLabs(patientId);
          GHIS.renderTrends(patientId);
          try { if (window.SMD_WARD_ASKMAIK && SMD_WARD_ASKMAIK.onOpenPatient) SMD_WARD_ASKMAIK.onOpenPatient(patientId); } catch (e) {}
        },
        // Latest value of every numeric lab with its trend line (normal range shaded when the lab gives one).
        // Abnormal results first. Values are only shown and flagged, never interpreted.
        renderTrends: function(patientId) {
          var box = document.getElementById('ghisTrendSection');
          if (!box || !GHIS.fetchLabTests) { if (box) box.innerHTML = ''; return; }
          function missNote(t) { return '<div class="ghis-lab-empty" role="alert">' + esc(t) + ' <button type="button" class="ghis-retry" onclick="GHIS.renderTrends(\'' + jsq(patientId) + '\')">Retry</button></div>'; }
          var labP = GHIS.fetchLabTests(patientId);
          if (GHIS._drawerCache && GHIS._drawerCache.patientId === String(patientId)) GHIS._drawerCache.labs = labP;
          labP.then(function(rows) {
            if (String(GHIS._patientId) !== String(patientId)) return;   // the doctor already opened someone else
            var missed = rows && rows.failed ? missNote(labMissText({ n: rows.failed, of: rows.asked })) : '';
            var by = {}, keys = [];
            (rows || []).forEach(function(r) {
              var v = parseFloat(String(r.result == null ? '' : r.result).replace(/[^\d.\-]/g, ''));
              var nm = String(r.test || '').trim();
              if (isNaN(v) || !nm) return;
              var k = nm.toLowerCase();
              if (!by[k]) { by[k] = { name: nm, units: r.units || '', pts: [], low: NaN, high: NaN }; keys.push(k); }
              by[k].pts.push({ v: v, t: _whenMs(r.date), d: r.date || '' });
              var lo = parseFloat(r.low), hi = parseFloat(r.high);
              if (!isNaN(lo)) by[k].low = lo;
              if (!isNaN(hi)) by[k].high = hi;
            });
            var items = keys.map(function(k) {
              var it = by[k];
              it.pts.sort(function(a, b) { return a.t - b.t; });
              it.last = it.pts[it.pts.length - 1];
              it.flag = (!isNaN(it.high) && it.last.v > it.high) ? 'High' : (!isNaN(it.low) && it.last.v < it.low) ? 'Low' : '';
              return it;
            });
            if (!items.length) { box.innerHTML = missed; return; }
            items.sort(function(a, b) { return ((b.flag ? 1 : 0) - (a.flag ? 1 : 0)) || (b.last.t - a.last.t); });
            var newest = items.reduce(function(m, it) { return it.last.t > m.t ? it.last : m; }, items[0].last);
            box.innerHTML = missed + '<div class="ghis-sec"><div class="ghis-sec-h"><span>Latest results</span><span>' + esc(newest.d || '') + '</span></div>' +
              items.slice(0, 12).map(function(it) {
                var fl = it.flag ? '<span class="ghis-flag ' + (it.flag === 'High' ? 'hi' : 'lo') + '">' + it.flag + '</span>' : '<span class="ghis-flag ok">OK</span>';
                if (isNaN(it.low) && isNaN(it.high)) fl = '';
                return '<div class="ghis-tr"><span class="ghis-tr-n">' + esc(it.name) + (it.units ? '<small>' + esc(it.units) + '</small>' : '') + '</span>' + _spark(it) +
                  '<b class="ghis-tr-v' + (it.flag ? ' bad' : '') + '">' + esc(String(it.last.v)) + '</b>' + (fl || '<span></span>') + '</div>';
              }).join('') + '</div>';
          }).catch(function() { if (String(GHIS._patientId) === String(patientId)) box.innerHTML = missNote('Labs could not be loaded.'); });
        },
        // Bridge a ward patient into the ICU dashboard. Transfers DEMOGRAPHICS only
        // (name/age/sex/bed/dept) — structured lab auto-import is deliberately NOT done
        // here: mapping GHIS test names to typed analytes must be clinician-verified
        // against the hospital's live schema before any value enters a clinical view.
        // Open Lab Watch (ICU dashboard, Phase 1 in-app) for this ward patient — loads the
        // patient into ICU first, then opens the Lab Watch setup once the sync has landed.
        watchLabs: function(patientId) {
          if (!window.ICU || !ICU.openLabWatch) { alert('ICU dashboard not loaded.'); return; }
          if (ICU.labWatchOn && !ICU.labWatchOn()) { alert('Lab Watch is turned off.'); return; }
          GHIS.loadIntoICU(patientId, function () { try { ICU.openLabWatch(); } catch (e) {} });
        },
        // Background (closed-app) lab alerts via native push (consent-gated). SMD_WATCH opens the
        // consent sheet (stores the doctor's GHIS login server-side, AES-GCM, 30-day auto-delete,
        // revocable) then registers a per-account server-side watch. Also registers this device
        // for native push if not already. Signed-in doctors only; account derived server-side
        // from the verified Firebase token, never a client-supplied uid.
        watchBackground: function(patientId, name) {
          if (!(window.SMD_WATCH && window.SMD_AUTH && window.SMD_AUTH.currentUser)) { alert('Sign in with your Google/Apple account to use background lab alerts.'); return; }
          try { if (window.SMD_enableNativePush) window.SMD_enableNativePush(); } catch (e) {}
          try {
            window.SMD_WATCH.enableWithConsent({ patientId: patientId, episodeId: (GHIS._selectedPatient && GHIS._selectedPatient.episodeId) || undefined, name: name })
              .catch(function () {});
          } catch (e) {}
        },
        loadIntoICU: function(patientId, after, opts) {
          opts = opts || {};   // opts.silent → background ingest only: no panel change, no navigation, no toast (auto-sync)
          if (!window.ICU || !ICU.ingestFromWard) { if (!opts.silent) alert('ICU dashboard not loaded.'); return; }
          var p = null, list = (typeof _patients !== 'undefined' && _patients) || [];
          for (var i = 0; i < list.length; i++) { if (String(list[i].patientId) === String(patientId)) { p = list[i]; break; } }
          var dem = demoFromPatient(p);
          var pnl = document.getElementById('ghisPanel');
          var body = pnl ? pnl.querySelector('.ghis-body') : null;
          if (!opts.silent && body) body.innerHTML = '<div class="ghis-loading">Syncing labs into ICU dashboard…</div>';
          GHIS._patientId = patientId;
          // The labs arrive seconds later. Remember who was open in ICU now, and which request this is:
          // a late answer must never land in a patient the doctor opened in the meantime. A background
          // refresh may only update the patient already open.
          var expect = opts.silent ? 'same' : (ICU.importToken ? ICU.importToken() : undefined);
          if (!opts.silent) GHIS._icuLoadSeq = (GHIS._icuLoadSeq || 0) + 1;
          var mySeq = GHIS._icuLoadSeq || 0, hosp = feedHospital();
          var refused = function (r) {
            try { if (typeof opts.onRefused === 'function') opts.onRefused(r); } catch (e) {}
            if (opts.silent) return;
            var m = (r && r.message) || 'This patient could not be opened in ICU. Please try again.';
            if (body) { var box = document.createElement('div'); box.className = 'ghis-lab-empty'; box.textContent = m; body.innerHTML = ''; body.appendChild(box); }
            try { if (window.toast) toast(m); } catch (e) {}
          };
          // Fetch recent lab panels and flatten to test/result/ref rows for ICU's safe mapper.
          var labs = [], miss = { list: false, n: 0, of: 0 };
          authFetch('/lab?patientId=' + encodeURIComponent(patientId)).then(function (j) {
            var orders = ((j && j.orders) || []).slice(0, 25);
            miss.list = labListMissed(j); miss.of = orders.length;
            return Promise.all(orders.map(function (o) {
              return authFetch('/lab-detail?renderId=' + encodeURIComponent(o.renderId) + '&episodeId=' + encodeURIComponent(o.episodeId) + '&patientId=' + encodeURIComponent(patientId))
                .then(function (d) { if (labDetailMissed(d)) miss.n++; (d && d.tests || []).forEach(function (t) { labs.push({ test: t.test, result: t.result, units: t.units, low: t.low, high: t.high, date: labWhen(d, o) }); }); }).catch(function () { miss.n++; });
            }));
          }).catch(function () { miss.list = true; }).then(function () {
            if (!opts.silent && mySeq !== GHIS._icuLoadSeq) return null;   // a newer patient was picked: this answer is out of date
            if (feedHospital() !== hosp) return { ok: false, message: 'The hospital was changed while this patient was loading, so nothing was added. Open the patient again.' };
            // Preserve the per-report time series (ICU Trends) when available; fall back to the
            // latest-only path on older builds. (Returns a promise while icu.js is still lazy-loading.)
            return ICU.ingestWardHistory
              ? ICU.ingestWardHistory({ patient: dem, patientId: patientId, hospitalId: hosp, source: 'Ward Sync', labs: labs, expect: expect })
              : ICU.ingestFromWard({ patient: dem, patientId: patientId, hospitalId: hosp, source: 'Ward Sync', labs: labs, expect: expect });
          }).then(function (res) {
            if (res === null) { try { if (typeof opts.onRefused === 'function') opts.onRefused(res); } catch (e) {} return; }
            if (res && res.ok === false) { refused(res); return; }
            // Demo Test Hospital only: real GHIS never supplies a vitals monitor feed (there is no
            // such source), so this never fires for a real patient. Replays a multi-day vitals
            // timeline (HR/BP/RR/temp/GCS/SpO2/urine/lactate) through the SAME ingestMonitor() a
            // clinician's manual entry uses, one ICU.ingestMonitor() call per recorded reading.
            if (DEMO && DEMO.vitalsByPatientId && DEMO.vitalsByPatientId[patientId] && ICU.ingestMonitor) {
              DEMO.vitalsByPatientId[patientId].forEach(function (v) { ICU.ingestMonitor(v); });
            }
            // Open the dashboard IMMEDIATELY after the lab sync — imaging must never block it.
            // AUTO-SYNC (opts.silent): ingest in the BACKGROUND only — never close the Ward Sync panel,
            // navigate to the dashboard, or toast. This is what stops auto-sync from yanking the user into
            // the ICU dashboard while they're on a calculator / home. A user-initiated load (Lab Watch)
            // still opens the workspace + toasts. Either way the reactive ICU state repaints if it's open.
            if (!opts.silent) { try { if (pnl) pnl.classList.remove('open'); } catch (e) {} ICU.open('overview'); }
            try { if (typeof after === 'function') after(); } catch (e) {}
            try { if (!opts.silent && window.toast) { var np = (res && (res.points != null ? res.points : res.mappedLabs)) || 0, nr = (res && res.reports) || 0; toast('ICU synced: ' + np + ' value' + (np === 1 ? '' : 's') + (nr > 1 ? ' across ' + nr + ' reports' : '') + ' from Ward Sync' + (res && res.conflicts ? ' · ' + res.conflicts + ' to review' : '') + (res && res.message ? '. ' + res.message : '') + (labMissText(miss) ? '. ' + labMissText(miss) : '')); } } catch (e) {}
            // Radiology (TEXT only) streams in ASYNCHRONOUSLY when the feature is on. The ICU state
            // subscription repaints the Imaging tab when records arrive; a slow/failed/hung fetch
            // can never stall the dashboard (which already opened above).
            if (ICU.ingestWardImaging && (!ICU.imagingOn || ICU.imagingOn())) {
              GHIS.fetchImaging(patientId).then(function (records) {
                var ir = feedHospital() !== hosp ? null : ICU.ingestWardImaging({ patientId: patientId, hospitalId: hosp, source: 'Ward Sync', imaging: records, expect: 'same' });
                try { if (!opts.silent && window.toast && ir && ir.added) toast(ir.added + ' imaging report' + (ir.added === 1 ? '' : 's') + ' imported'); } catch (e) {}
              }).catch(function () {});
            }
          }).catch(function (e) { if (!opts.silent && body) body.innerHTML = '<div class="ghis-lab-empty">Couldn’t load labs right now. Please try again.</div>'; });
        },
        // Tick-to-add: build FULL demographics + fetch labs, then file the patient into the CURRENTLY
        // selected unit's board WITHOUT navigating (ICU.addWardPatientToRoster). Supports multi-add.
        addToDashboard: function(episodeId, patientId, name, quiet) {
          if (!window.ICU || !ICU.addWardPatientToRoster) { if (!quiet) alert('Dashboard not loaded.'); return Promise.reject(new Error('no_dashboard')); }
          var p = null, list = (typeof _patients !== 'undefined' && _patients) || [];
          for (var i = 0; i < list.length; i++) { if (String(list[i].patientId) === String(patientId)) { p = list[i]; break; } }
          var dem = demoFromPatient(p), labs = [], hosp = feedHospital(), miss = { list: false, n: 0, of: 0 };
          return authFetch('/lab?patientId=' + encodeURIComponent(patientId)).then(function (j) {
            var orders = ((j && j.orders) || []).slice(0, 25);
            miss.list = labListMissed(j); miss.of = orders.length;
            return Promise.all(orders.map(function (o) {
              return authFetch('/lab-detail?renderId=' + encodeURIComponent(o.renderId) + '&episodeId=' + encodeURIComponent(o.episodeId) + '&patientId=' + encodeURIComponent(patientId))
                .then(function (d) { if (labDetailMissed(d)) miss.n++; (d && d.tests || []).forEach(function (t) { labs.push({ test: t.test, result: t.result, units: t.units, low: t.low, high: t.high, date: labWhen(d, o) }); }); }).catch(function () { miss.n++; });
            }));
          }).catch(function () { miss.list = true; }).then(function () {
            var moved = feedHospital() !== hosp;   // the ward list was switched to another hospital meanwhile
            return (moved ? Promise.reject(new Error('hospital_changed')) : Promise.resolve(ICU.addWardPatientToRoster({ patient: dem, patientId: patientId, hospitalId: hosp, episodeId: episodeId, source: 'Ward Sync', labs: labs }))).then(function () {
              _addedPids[patientId] = true;
              if (!quiet) { try { if (window.toast) toast('Added ' + (dem.name ? pv('name', dem.name) : 'patient') + ' to ' + (ICU.currentUnitLabel ? ICU.currentUnitLabel() : 'dashboard') + (labMissText(miss) ? '. ' + labMissText(miss) : '')); } catch (e) {} }
              return { labMiss: miss };
            }, function (err) {
              delete _addedPids[patientId];
              if (!quiet) { try { if (window.toast) toast(moved ? 'The hospital was changed while adding, so nothing was added. Tap Add again.' : 'Couldn’t add: open the dashboard and choose a unit first.'); } catch (e) {} if (typeof ghisApplyFilters === 'function') ghisApplyFilters(); }
              throw err || new Error('add_failed');
            });
          });
        },
        // Checkbox handler (list). Tick = add to the dashboard, untick = remove it (a real toggle).
        // `el` is the checkbox, or null when called from a header button.
        toggleAdd: function(episodeId, patientId, name, el) {
          if (el && el.type === 'checkbox' && !el.checked) {
            // Untick -> remove from the dashboard/unit. Optimistic; re-tick + revert label on failure.
            delete _addedPids[patientId];
            var sp0 = (el.parentNode) ? el.parentNode.querySelector('span') : null; if (sp0) sp0.textContent = 'Add';
            if (window.ICU && ICU.removeWardPatientFromRoster) {
              Promise.resolve(ICU.removeWardPatientFromRoster(patientId, { hospitalId: feedHospital() })).then(function () {
                try { if (window.toast) toast('Removed from dashboard'); } catch (e) {}
              }, function () {
                _addedPids[patientId] = true; el.checked = true; if (sp0) sp0.textContent = 'Added';
                try { if (window.toast) toast('Could not remove. Open the dashboard to manage it.'); } catch (e) {}
              });
            }
            return;
          }
          _addedPids[patientId] = true;
          if (el && el.parentNode) { var sp = el.parentNode.querySelector('span'); if (sp) sp.textContent = 'Added'; }
          GHIS.addToDashboard(episodeId, patientId, name);
        },
        // "Adding to: <unit>" dropdown → switch the dashboard's active unit (no navigation).
        setAddTarget: function(key) {
          try { if (window.ICU && ICU.selectUnitByKey) ICU.selectUnitByKey(key); } catch (e) {}
          try { renderAddTarget(); } catch (e) {}
        },
        // Fetch this patient's radiology reports (TEXT only) with the FULL field set — pulled
        // straight from /radiology + /radiology-report (not the lossy importPatientReports shape,
        // which drops resultid/date). Returns a Promise of raw records for ICU.ingestWardImaging.
        // Scoped by the current GHIS session; never fetches another patient's studies.
        fetchImaging: function(patientId) {
          return authFetch('/radiology?patientId=' + encodeURIComponent(patientId)).then(function(j) {
            var orders = ((j && j.orders) || []).slice(0, 20);
            return Promise.all(orders.map(function(o) {
              return authFetch('/radiology-report?resultid=' + encodeURIComponent(o.resultid) + '&type=' + encodeURIComponent(o.printType || 'manual'))
                .then(function(d) {
                  if (d && d.error) return null;   // session_expired / parse — skip this one
                  return { reportId: o.resultid, studyName: o.description || (d && d.testName) || 'Imaging', date: o.date, printType: o.printType,
                    report: (d && d.report) || '', reported: d && d.reported, enteredBy: d && d.enteredBy, testName: d && d.testName, doctor: d && d.doctor };
                }).catch(function(){ return null; });
            })).then(function(arr){ return arr.filter(Boolean); });
          }).catch(function(){ return []; });
        },
        // ICU "Fetch Imaging" button entry — re-pull imaging for the linked ward patient.
        fetchImagingIntoICU: function(patientId) {
          if (!window.ICU || !ICU.ingestWardImaging) { if (window.toast) toast('ICU dashboard not loaded.'); return; }
          patientId = patientId || GHIS._patientId;
          if (!patientId) { try { window.openGHIS && window.openGHIS(); } catch (e) {} return; }
          GHIS._patientId = patientId;
          // Only ever into the patient on screen: the hospital list may have been changed since they were opened.
          var expect = 'same', hosp = feedHospital();
          GHIS.fetchImaging(patientId).then(function(records) {
            var res = ICU.ingestWardImaging({ patientId: patientId, hospitalId: hosp, source: 'Ward Sync', imaging: records, expect: expect });
            if (res && res.ok === false) { if (window.toast) toast(res.message); return; }
            try { if (window.toast) toast(res && res.added ? ('Imported ' + res.added + ' imaging report' + (res.added === 1 ? '' : 's') + (res.duplicates ? ' · ' + res.duplicates + ' already present' : '')) : 'No new imaging reports for this patient.'); } catch (e) {}
          }).catch(function(){ if (window.toast) toast('Couldn’t load imaging right now. Please try again.'); });
        },
        // Patient-card click dispatcher: normal browse -> lab drawer; import mode
        // (launched from Dx My Patient -> Import Patient) -> pull reports into the engine.
        /* Initial assessment for an ADMITTED patient.
         *
         * Ward Sync already lists exactly the patients who have one - GetIPWL is the admitted
         * roster - and each row already carries its IPMR visit as episodeId. So there is nothing
         * to look up: hand the ids straight to the assessment workspace the OPD queue already uses.
         * Verified against the live server (docs/ghis/captured-initial-assessment-write.md): an
         * admitted patient activates with the same <MR>-<visit> recordNo as an out-patient, and
         * the Initial assessment tab is the same form.
         *
         * visitId mirrors episodeId because for an in-patient the admission IS the visit. */
        openAssessment: function(episodeId, patientId, name) {
          if (!patientId) { try { window.toast && window.toast('This patient has no hospital record number.'); } catch (e) {} return; }
          if (!episodeId) { try { window.toast && window.toast('No admission visit on this row, so an assessment cannot be filed against it.'); } catch (e) {} return; }
          if (!(window.OPDEMR && window.OPDEMR.openProfile)) { try { window.toast && window.toast('The patient workspace is still loading.'); } catch (e) {} return; }
          try { var pnl = document.getElementById('ghisPanel'); if (pnl) pnl.classList.remove('open'); } catch (e) {}
          window.OPDEMR.openProfile({
            name: name || '', patientId: patientId,
            episodeId: episodeId, visitId: episodeId,
            source: 'ghis', tab: 'assess'
          });
        },

        onPatient: function(episodeId, patientId, name) {
          // One-shot "pick a patient for another module" handoff (see pickPatient below). Checked
          // first (before FHIR hospitals, import and lab paths) so the caller gets the tap instead of the ward drawer.
          if (GHIS._pickCb) {
            var cb = GHIS._pickCb; GHIS._pickCb = null; GHIS._pickCancel = null;
            try { var pk = document.getElementById('ghisPanel'); if (pk) pk.classList.remove('open'); } catch (e) {}
            try { cb({ episodeId: episodeId, patientId: patientId, name: name }); } catch (e) {}
            return;
          }
          if (_connectCtx) {   // Connect-hospital roster: tap -> pull this patient from the FHIR EMR into ICU
            try { var pnl = document.getElementById('ghisPanel'); if (pnl) pnl.classList.remove('open'); } catch (e) {}
            if (window.SMD_openConnectPatient) window.SMD_openConnectPatient(_connectCtx.tid, patientId, _connectCtx.cid, name);
            return;
          }
          if (GHIS._importMode) { GHIS._importMode = false; GHIS.importPatientReports(patientId, name); }
          else { GHIS.openLab(episodeId, patientId, name); }
        },
        // Entry point for Dx My Patient -> Import Patient. Opens the ward picker in
        // import mode; selecting a patient assembles their reports and hands them to DX.
        startImport: function() { GHIS._importMode = true; try { window.openGHIS(); } catch (e) {} },
        /* Generic one-shot patient picker for another module (SURGX notes uses it).
         * Opens THIS roster - which already has the search, filters and sign-in handling - and
         * calls cb({episodeId, patientId, name}) once, on the next patient tap. Rebuilding a
         * second ward list inside another module would duplicate all of that and drift from it.
         * The callback is cleared before firing, so a stale handoff can never hijack a later tap;
         * cancel() drops it if the doctor backs out instead. */
        pickPatient: function(cb, opts) {
          GHIS._pickCb = (typeof cb === 'function') ? cb : null;
          GHIS._pickCancel = (opts && typeof opts.onCancel === 'function') ? opts.onCancel : null;
          GHIS._importMode = false;
          if (!document.getElementById('ghisPickCss')) {
            var st = document.createElement('style'); st.id = 'ghisPickCss';
            st.textContent = '#ghisPanel .ghis-pick-banner{margin:0 0 10px;padding:11px 12px;border-radius:10px;background:rgba(15,118,110,.10);color:var(--teal,#0F766E);font:600 14px/1.35 var(--sans,system-ui)}' +
              '#ghisPanel .ghis-pt-call.ghis-pt-select{background:var(--teal,#0F766E);border-color:var(--teal,#0F766E);color:#fff;font-weight:700;min-width:84px;justify-content:center}';
            document.head.appendChild(st);
          }
          try { window.openGHIS(); } catch (e) {}
          // Already connected with a roster (signed in, or the demo hospital): show the patients to pick from, with Select.
          try { if (_connected && _patients && _patients.length) { showScreen('ward'); if (window.ghisApplyFilters) window.ghisApplyFilters(); } } catch (e) {}
        },
        cancelPick: function() { GHIS._pickCb = null; },
        isPicking: function() { return !!GHIS._pickCb; },
        /* Multi-select for adding to ICU or a unit (owner 2026-11-22): tick patients, or a whole department, ward, floor
         * or doctor group, then one "Add N" button adds them all. Ticking selects only; nothing is added until Add. */
        _sel: {},
        toggleSel: function(episodeId, patientId, name, on) {
          if (on) GHIS._sel[patientId] = { episodeId: episodeId, patientId: patientId, name: name };
          else delete GHIS._sel[patientId];
          renderSelBar(); renderGroupButtons();
        },
        selectGroup: function(gi) {
          var g = gi === 'all' ? { items: _lastShown } : _lastGroups[gi]; if (!g) return;
          var pending = g.items.filter(function(p) { return !_addedPids[p.patientId]; });
          var all = pending.length && pending.every(function(p) { return GHIS._sel[p.patientId]; });
          pending.forEach(function(p) {
            if (all) delete GHIS._sel[p.patientId];
            else GHIS._sel[p.patientId] = { episodeId: p.episodeId, patientId: p.patientId, name: p.patientFirstName };
          });
          syncSelBoxes(); renderSelBar(); renderGroupButtons();
        },
        clearSel: function() { GHIS._sel = {}; syncSelBoxes(); renderSelBar(); renderGroupButtons(); },
        // Select mode: the plain list (variant A) until the doctor taps Select; adding to ICU or a unit opens in it.
        _selMode: false,
        toggleSelMode: function(on) {
          GHIS._selMode = (typeof on === 'boolean') ? on : !GHIS._selMode;
          if (!GHIS._selMode) GHIS._sel = {};
          var c = document.getElementById('ghisChipSel');
          if (c) { c.textContent = GHIS._selMode ? 'Done' : 'Select'; c.classList.toggle('on', GHIS._selMode); c.setAttribute('aria-pressed', GHIS._selMode ? 'true' : 'false'); }
          if (typeof window.ghisApplyFilters === 'function') window.ghisApplyFilters();
        },
        openForAdd: function() {
          GHIS._pickCb = null;
          try { window.openGHIS(); } catch (e) {}
          GHIS.toggleSelMode(true);
        },
        addSelected: function() {
          var items = Object.keys(GHIS._sel).map(function(k) { return GHIS._sel[k]; });
          if (!items.length) return;
          if (!window.ICU || !ICU.addWardPatientToRoster) { try { if (window.toast) toast('Open the ICU dashboard and choose a unit first.'); } catch (e) {} return; }
          var done = 0, ok = 0, short = 0, bar = document.getElementById('ghisSelBar');
          if (bar) bar.classList.add('busy');
          function progress() { var t = document.getElementById('ghisSelTxt'); if (t) t.textContent = 'Adding ' + (done + 1) + ' of ' + items.length + '\u2026'; }
          items.reduce(function(chain, it) {
            return chain.then(function() {
              progress();
              return GHIS.addToDashboard(it.episodeId, it.patientId, it.name, true).then(function(r) { ok++; if (r && r.labMiss && (r.labMiss.list || r.labMiss.n)) short++; }, function() {});
            }).then(function() { done++; });
          }, Promise.resolve()).then(function() {
            GHIS._sel = {};
            if (bar) bar.classList.remove('busy');
            var unit = (window.ICU && ICU.currentUnitLabel) ? ICU.currentUnitLabel() : 'the dashboard';
            try { if (window.toast) toast((ok === items.length ? 'Added ' + ok + (ok === 1 ? ' patient' : ' patients') + ' to ' + unit : 'Added ' + ok + ' of ' + items.length + '. Open the dashboard to check the rest.') + (short ? ' Some labs did not load for ' + short + (short === 1 ? ' patient' : ' patients') + '. Add them again to retry.' : '')); } catch (e) {}
            if (typeof window.ghisApplyFilters === 'function') window.ghisApplyFilters(); else renderSelBar();
          });
        },
        /* QA BUG-018: newest lab values for one ward patient, for modules that only need a few numbers
         * (the oncology Calvert calculator wants creatinine + demographics). Resolves
         * { patient:{age,sex,name,weightKg?}, labs:{creatinine (mg/dL),creatinineDate} }, or labs.creatinineReason
         * when no value is safe to fill (pickCreatinine). Rejects when the labs could not be read at all.
         * PHI stays in memory on this device. */
        latestLabsFor: function(patientId) {
          var list = (typeof _patients !== 'undefined' && _patients) || [], p = null;
          for (var i = 0; i < list.length; i++) { if (String(list[i].patientId) === String(patientId)) { p = list[i]; break; } }
          var dem = demoFromPatient(p);
          // fetchLabTests reads whichever hospital this list came from (GHIS, an adapter or a FHIR feed).
          return GHIS.fetchLabTests(patientId).then(function (rows) {
            var c = pickCreatinine(rows, Date.now()), labs = { labsFailed: rows.failed || 0 };
            if (c.value != null) { labs.creatinine = c.value; labs.creatinineUnit = 'mg/dL'; labs.creatinineDate = c.date; }
            else labs.creatinineReason = c.reason;   // 'none' | 'unread' | 'undated' | 'conflict' | 'unit'
            return { patient: dem, labs: labs };
          });
        },
        // Assemble a ward patient's labs + imaging + culture and load into the reasoning
        // workspace (display + suggest-with-confirm — DX never auto-ticks findings).
        importPatientReports: function(patientId, name) {
          if (!window.DX || !DX.importPatient) { alert('Dx workspace not loaded.'); return; }
          var list = (typeof _patients !== 'undefined' && _patients) || [], pObj = null;
          for (var i = 0; i < list.length; i++) { if (String(list[i].patientId) === String(patientId)) { pObj = list[i]; break; } }
          var pnl = document.getElementById('ghisPanel');
          var prevBody = pnl ? pnl.querySelector('.ghis-body') : null;
          if (prevBody) prevBody.innerHTML = '<div class="ghis-loading">Importing reports for ' + (name ? phi('name', name) : phi('id', patientId, esc(patientId))) + '…</div>';
          GHIS._patientId = patientId;
          var labs = [], culture = [], radiology = [], miss = { list: false, n: 0, of: 0 };
          // 1) lab orders -> lab-detail for each recent order
          authFetch('/lab?patientId=' + encodeURIComponent(patientId)).then(function(j) {
            var orders = ((j && j.orders) || []).slice(0, 25);
            miss.list = labListMissed(j); miss.of = orders.length;
            return Promise.all(orders.map(function(o) {
              return authFetch('/lab-detail?renderId=' + encodeURIComponent(o.renderId) + '&episodeId=' + encodeURIComponent(o.episodeId) + '&patientId=' + encodeURIComponent(patientId))
                .then(function(d) {
                  if (labDetailMissed(d)) miss.n++;
                  (d && d.tests || []).forEach(function(t) {
                    labs.push({ test: t.test, result: t.result, units: t.units, low: t.low, high: t.high, critical: t.critical });
                    if (t.antibiogram && String(t.antibiogram).trim()) culture.push({ name: (o.serviceName || 'Culture') + ': ' + (t.test || ''), detail: String(t.antibiogram) });
                    // ENH-01: capture a blood-culture organism/result even without an antibiogram block,
                    // so it auto-populates the workup from Ward Sync instead of manual entry.
                    else if (/blood\s*culture|bactec|blood\s*c\/s/i.test((o.serviceName || '') + ' ' + (t.test || '')) && t.result && String(t.result).trim()) culture.push({ name: (o.serviceName || 'Blood culture') + (t.test ? ': ' + t.test : ''), detail: String(t.result), bloodCulture: true });
                  });
                  if (/culture|sensitivit/i.test(o.serviceName || '') && (!d || !(d.tests || []).length)) culture.push({ name: o.serviceName, detail: '(open in Ward Sync for full report)' });
                }).catch(function(){ miss.n++; });
            }));
          }).catch(function(){ miss.list = true; }).then(function() {
            // 2) radiology orders -> reports
            return authFetch('/radiology?patientId=' + encodeURIComponent(patientId)).then(function(j) {
              var orders = ((j && j.orders) || []).slice(0, 12);
              return Promise.all(orders.map(function(o) {
                return authFetch('/radiology-report?resultid=' + encodeURIComponent(o.resultid) + '&type=' + encodeURIComponent(o.printType || 'manual'))
                  .then(function(d) { radiology.push({ name: o.description || 'Imaging', report: (d && d.report) || 'No report text.' }); }).catch(function(){});
              }));
            }).catch(function(){});
          }).then(function() {
            var age = pObj ? parseInt(pObj.dob, 10) : NaN;
            DX.importPatient({ patientName: name || (pObj && pObj.patientFirstName) || '', age: (!isNaN(age) && age > 0 && age < 130) ? age : null, sex: pObj && pObj.gender, labs: labs, radiology: radiology, culture: culture, mrn: (pObj && pObj.patientId) || '' });
            try { if (pnl) pnl.classList.remove('open'); } catch (e) {}
            try { if (labMissText(miss) && window.toast) toast(labMissText(miss)); } catch (e) {}
          });
        },
        loadMedications: function(patientId) {
          var sec = document.getElementById('ghisMedSection');
          if (!sec) return;
          // Medications sit LAST in the drawer and fold shut: a 166-item chart pushed labs and imaging
          // off the screen (owner, 2026-09-15). Labs and imaging are what the doctor opened this for.
          try { if (sec.parentNode && sec.parentNode.lastElementChild !== sec) sec.parentNode.appendChild(sec); } catch (e) {}
          var medP = authFetch('/medications?patientId=' + encodeURIComponent(patientId));
          if (GHIS._drawerCache && GHIS._drawerCache.patientId === String(patientId)) {
            GHIS._drawerCache.meds = medP.then(function(j) {
              if (!j || j.error || notReadHtml(j)) return { rows: [], failed: true };
              return { rows: j.rows || [], failed: false };
            }).catch(function() { return { rows: [], failed: true }; });
          }
          medP
            .then(function(j) {
              var nr = notReadHtml(j);
              if (nr) { sec.innerHTML = nr; return; }
              var rows = (j && j.rows) || [];
              if (rows.length === 0) { sec.innerHTML = ''; return; }
              var html = '<details class="ghis-med-fold"><summary class="ghis-lab-section-title" style="cursor:pointer;list-style:none">' + wIco("pills") + ' Medications · ' + rows.length + ' item' + (rows.length === 1 ? '' : 's') + ' <span style="font-weight:400;opacity:.6">(tap to expand)</span></summary>';
              rows.forEach(function(m) {
                var title = m.drugText || m.genericName || 'Medication';
                var sub = [m.dosage, m.route, m.frequency, m.duration].filter(Boolean).join(' · ');
                html += '<div class="ghis-lab-order">' +
                  '<div class="ghis-lab-order-head">' +
                    '<div class="ghis-lab-order-name">' + esc(title) + '</div>' +
                    (m.dateTime ? '<div class="ghis-lab-order-dept">' + esc(m.dateTime) + '</div>' : '') +
                  '</div>' +
                  (sub ? '<div class="ghis-pt-meta" style="margin-top:4px">' + esc(sub) + '</div>' : '') +
                '</div>';
              });
              html += '</details><div class="ghis-rad-divider"></div>';
              sec.innerHTML = html;
            })
            .catch(function() { sec.innerHTML = ''; });
        },
        loadLabs: function(patientId) {
          var body = document.getElementById('ghisLabSection');
          if (!body) return;
          authFetch('/lab?patientId=' + encodeURIComponent(patientId))
            .then(function(j) {
              if (j && j.error === 'session_expired') {
                body.innerHTML = '<div class="ghis-lab-empty">Your session expired: sign in again in the Ward panel.</div>';
                return;
              }
              var nr = notReadHtml(j);
              if (nr) { body.innerHTML = nr; return; }
              if (labListMissed(j)) { body.innerHTML = '<div class="ghis-lab-empty">Couldn’t load labs right now: please try again.</div>'; return; }
              var orders = (j && j.orders) || [];
              if (orders.length === 0) {
                body.innerHTML = '<div class="ghis-lab-empty">No lab orders found for this patient.</div>';
                return;
              }
              // Group orders by date (most recent first)
              var byDate = {};
              var dateOrder = [];
              orders.forEach(function(o) {
                var day = String(o.orderDate || '').trim().split(/\s+/)[0] || 'Undated';
                if (!byDate[day]) { byDate[day] = []; dateOrder.push(day); }
                byDate[day].push(o);
              });
              var html = '<div class="ghis-sec-t">All lab orders · ' + orders.length + '</div>';
              dateOrder.forEach(function(day) {
                html += '<div class="ghis-sec ghis-lab-group"><div class="ghis-sec-h"><span>' + esc(day) + '</span><span>' + byDate[day].length + (byDate[day].length === 1 ? ' order' : ' orders') + '</span></div>';
                byDate[day].forEach(function(o) {
                  html += '<div class="ghis-lab-order" onclick="GHIS.toggleOrder(this,\'' + jsq(o.renderId) + '\',\'' + jsq(o.episodeId) + '\')">' +
                    '<div class="ghis-lab-order-head">' +
                      '<div class="ghis-lab-order-name">' + esc(o.serviceName || o.department || 'Lab order') + '</div>' +
                      /* THE DATE BELONGS ON THE ORDER, not only on the group heading above it. A renal
                       * panel repeated four times down the drawer is four different draws, and the
                       * doctor was reading Urea 161 and Urea 158 with nothing to say which came first
                       * (owner, live ward, 2026-09-19). The heading only carries a date when the
                       * adapter filled orderDate AND the grouping held; the card always can. */
                      '<div class="ghis-lab-order-dept">' + esc([o.orderDate, o.department].filter(Boolean).join(' · ')) + '</div>' + '<svg class="ghis-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>' +
                    '</div>' +
                    '<div class="ghis-lab-detail" style="display:none"></div>' +
                  '</div>';
                });
                html += '</div>';
              });
              body.innerHTML = html;
            })
            .catch(function(e) {
              body.innerHTML = '<div class="ghis-lab-empty">Couldn’t load labs right now: please try again.</div>';
            });
        },
        loadRadiology: function(patientId) {
          var sec = document.getElementById('ghisRadSection');
          if (!sec) return;
          authFetch('/radiology?patientId=' + encodeURIComponent(patientId))
            .then(function(j) {
              var nr = notReadHtml(j);
              if (nr) { sec.innerHTML = nr; return; }
              var orders = (j && j.orders) || [];
              if (orders.length === 0) { sec.innerHTML = ''; return; }
              var html = '<div class="ghis-sec-t">Imaging · ' + orders.length + '</div><div class="ghis-sec ghis-rad-card">';
              orders.forEach(function(o) {
                html += '<div class="ghis-lab-order ghis-rad-order" onclick="GHIS.toggleRad(this,\'' + jsq(o.resultid) + '\',\'' + jsq(o.printType) + '\')">' +
                  '<div class="ghis-lab-order-head">' +
                    '<div class="ghis-lab-order-name">' + esc(o.description || 'Study') + '</div>' +
                    '<div class="ghis-lab-order-dept">' + esc(o.date || '') + '</div>' + '<svg class="ghis-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>' +
                  '</div>' +
                  '<div class="ghis-lab-detail" style="display:none"></div>' +
                '</div>';
              });
              html += '</div>';
              sec.innerHTML = html;
            })
            .catch(function() { sec.innerHTML = ''; });
        },
        // Structured radiology report: the adapter splits IMPRESSION / FINDINGS into
        // sections; the Impression (the answer) leads, the rest follows in order. A flat
        // report (no sections, e.g. hand-built GHIS) renders as one block exactly as before.
        renderRadReport: function(d) {
          d = d || {};
          var meta = [];
          if (d.reported) meta.push('Reported ' + esc(d.reported));
          if (d.enteredBy) meta.push(esc(d.enteredBy));
          var h = meta.length ? '<div class="ghis-rad-meta">' + meta.join(' · ') + '</div>' : '';
          var secs = (d.sections && d.sections.length) ? d.sections : null;
          if (!secs) return h + '<div class="ghis-rad-report">' + esc(d.report || 'No report text.') + '</div>';
          var imp = null, rest = [];
          secs.forEach(function(s) { if (!imp && s && s.heading === 'Impression') imp = s; else if (s && s.body) rest.push(s); });
          if (imp) h += '<div class="ghis-lab-group-name">Impression</div><div class="ghis-lab-abx">' + esc(imp.body) + '</div>';
          rest.forEach(function(s) {
            h += '<div class="ghis-lab-group-name">' + esc(s.heading) + '</div>' +
              '<div class="ghis-rad-report" style="margin-bottom:8px">' + esc(s.body) + '</div>';
          });
          return h;
        },
        toggleRad: function(el, resultid, type) {
          var det = el.querySelector('.ghis-lab-detail');
          if (!det) return;
          if (det.getAttribute('data-loaded') === '1') {
            det.style.display = det.style.display === 'none' ? '' : 'none';
            el.classList.toggle('open');
            return;
          }
          det.style.display = '';
          el.classList.add('open');
          det.innerHTML = '<div class="ghis-loading" style="padding:8px 0">Loading report…</div>';
          authFetch('/radiology-report?resultid=' + encodeURIComponent(resultid) + '&type=' + encodeURIComponent(type))
            .then(function(d) {
              if (d && d.error === 'session_expired') { det.innerHTML = '<div class="ghis-lab-detail-empty">Session expired: reconnect.</div>'; return; }
              det.innerHTML = GHIS.renderRadReport(d);
              det.setAttribute('data-loaded', '1');
            })
            .catch(function(e) { det.innerHTML = '<div class="ghis-lab-detail-empty">Error: ' + esc(e.message) + '</div>'; });
        },
        toggleOrder: function(el, renderId, episodeId) {
          var det = el.querySelector('.ghis-lab-detail');
          if (!det) return;
          // collapse if already open
          if (det.style.display !== 'none' && det.getAttribute('data-loaded') === '1') {
            det.style.display = det.style.display === 'none' ? '' : 'none';
            el.classList.toggle('open');
            return;
          }
          det.style.display = '';
          el.classList.add('open');
          if (det.getAttribute('data-loaded') === '1') return;
          det.innerHTML = '<div class="ghis-loading" style="padding:8px 0">Loading values…</div>';
          authFetch('/lab-detail?renderId=' + encodeURIComponent(renderId) +
                '&episodeId=' + encodeURIComponent(episodeId) +
                '&patientId=' + encodeURIComponent(GHIS._patientId || ''))
            .then(function(d) {
              det.innerHTML = renderLabDetail(d);
              if (!labDetailMissed(d)) det.setAttribute('data-loaded', '1');   // a failed read is asked for again on the next tap
            })
            .catch(function(e) {
              det.innerHTML = '<div class="ghis-lab-detail-empty">Error: ' + esc(e.message) + '</div>';
            });
        },
        // ── exposed for Clinical Calculators auto-fill (gold136) ──────────────
        // Read-only accessors + a lab fetch that flattens a patient's recent
        // panels to raw test rows {test,result,units,low,high,range,order,date}
        // for the calculators' analyte extractor. No auto-mapping happens here —
        // the extractor + the clinician's verification stay the source of truth.
        isConnected: function() { return !!_connected; },
        getPatients: function() { return (_patients || []).slice(); },
        // Best-effort: the patient's registered mobile from GHIS demographics (Searchnew page), by MR number.
        // Resolves to '' (never rejects) if not connected / not found / GHIS denies — callers pre-fill only if set.
        // Best-effort demographics for enrolment prefill: the patient's mobile + a short address/locality
        // snippet (`region`) used ONLY for deterministic language detection. Never rejects.
        fetchDemographics: function(patientId) {
          try {
            if (!_connected || !patientId) return Promise.resolve({ phone: '', region: '' });
            var list = _patients || [], p = null;
            for (var i = 0; i < list.length; i++) { if (String(list[i].patientId) === String(patientId)) { p = list[i]; break; } }
            if (!p || !p.episodeId) return Promise.resolve({ phone: '', region: '' });
            var recordNo = p.patientId + '-' + p.episodeId;
            return authFetch('/demographics?recordNo=' + encodeURIComponent(recordNo))
              .then(function(d) { return { phone: (d && d.phone) || '', region: (d && d.region) || '' }; }, function() { return { phone: '', region: '' }; });
          } catch (e) { return Promise.resolve({ phone: '', region: '' }); }
        },
        fetchPhone: function(patientId) {
          return this.fetchDemographics(patientId).then(function(d) { return (d && d.phone) || ''; });
        },
        // Call the patient: pull their number from GHIS (never shown/stored), then dial via tel:.
        callPatient: function(patientId, btn) {
          if (btn) { try { btn.disabled = true; } catch (e) {} }
          function done() { if (btn) { try { btn.disabled = false; } catch (e) {} } }
          return GHIS.fetchPhone(patientId).then(function(ph) {
            done();
            ph = String(ph || '').replace(/[^0-9+]/g, '');
            if (!ph) { try { if (window.toast) toast('No phone number on record for this patient.'); } catch (e) {} return; }
            try { window.location.href = 'tel:' + ph; } catch (e) {}
          }, function() { done(); try { if (window.toast) toast('Could not fetch the number.'); } catch (e) {} });
        },
        fetchLabTests: function(patientId) {
          // Any hospital: Connect Agent EMRs answer /lab and /lab-detail through the adapter proxy below;
          // FHIR hospitals return Observations, mapped to the same row shape (newest first).
          if (_connectCtx && window.SMD_CONNECT && SMD_CONNECT.pullContext) {
            return SMD_CONNECT.pullContext({ tenantId: _connectCtx.tid, patientRef: patientId, connectionId: _connectCtx.cid }).then(function(r) {
              var obs = (r && r.ok && r.bundle && r.bundle.observations) || [];
              var rows = obs.filter(function(o) { return o && o.category !== 'vital-signs'; }).map(function(o) {
                var v = o.value || {}, rr = o.referenceRange || {};
                return { test: (o.code && o.code.text) || '', result: v.value != null ? v.value : (v.text != null ? v.text : ''), units: v.unit || '',
                  low: rr.low && rr.low.value, high: rr.high && rr.high.value, order: '', date: o.effectiveDateTime || '' };
              }).filter(function(x) { return x.test && x.result !== ''; });
              rows.sort(function(a, b) { return (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0); });
              return rows;
            });
          }
          return authFetch('/lab?patientId=' + encodeURIComponent(patientId)).then(function(j) {
            if (labListMissed(j)) throw new Error('labs_unread');   // rejects: callers already say the read failed
            var all = j.orders.slice(), failed = 0, failedDates = [];
            // The newest 25, whatever order the hospital listed them in (left as listed when a date is unclear).
            if (all.every(function(o) { return labDateMs(o.orderDate || o.date) != null; })) all = all.map(function(o, i) { return { o: o, i: i, t: labDateMs(o.orderDate || o.date) }; }).sort(function(a, b) { return (b.t - a.t) || (a.i - b.i); }).map(function(x) { return x.o; });
            // Not in date order and too many to read all: the newest may be among those left out, so they count as not read.
            else all.slice(25).forEach(function(o) { failedDates.push(o.orderDate || o.date || ''); });
            var orders = all.slice(0, 25);
            function missedOne(o) { failed++; failedDates.push(o.orderDate || o.date || ''); }
            var per = [];
            return Promise.all(orders.map(function(o, oi) {
              return authFetch('/lab-detail?renderId=' + encodeURIComponent(o.renderId) + '&episodeId=' + encodeURIComponent(o.episodeId) + '&patientId=' + encodeURIComponent(patientId))
                .then(function(d) { if (labDetailMissed(d)) missedOne(o); per[oi] = (d && d.tests || []).map(function(t) { return { test: t.test, result: t.result, units: t.units, low: t.low, high: t.high, range: t.range, critical: t.critical, antibiogram: t.antibiogram, method: t.method, collected: d && d.collected, reported: d && d.reported, order: o.serviceName, specimen: (d && d.sampleType) || '', group: (d && d.group) || '', date: o.orderDate || o.date || '', _oi: oi }; }); })
                .catch(function() { missedOne(o); });
            })).then(function() {
              // Newest first, whatever order the replies came back in: callers (calculator fill) take the first hit as the latest value.
              var rows = [].concat.apply([], per.filter(Boolean));
              rows.sort(function(a, b) { return (_whenMs(b.date) - _whenMs(a.date)) || (a._oi - b._oi); });
              rows.failed = failed; rows.failedDates = failedDates; rows.asked = orders.length;   // how many reports did not load (an array property: callers that only read rows are unchanged)
              return rows;
            });
          });
        },
        getPatientRecord: function(patientId) {
          var list = _patients || [], p = null;
          for (var i = 0; i < list.length; i++) {
            if (String(list[i].patientId) === String(patientId)) { p = list[i]; break; }
          }
          if (!p) return null;
          var copy = Object.assign({}, p);
          copy.hospital = _hospitalName();
          try { if (typeof location !== 'undefined' && location.hostname) copy.host = location.hostname; } catch (e) {}
          return copy;
        },
        fetchMedications: function(patientId) {
          return authFetch('/medications?patientId=' + encodeURIComponent(patientId))
            .then(function(j) {
              if (!j || j.error || notReadHtml(j)) return { rows: [], failed: true };
              return { rows: j.rows || [], failed: false };
            }).catch(function() { return { rows: [], failed: true }; });
        },
        getDrawerCache: function(patientId) {
          if (GHIS._drawerCache && String(GHIS._drawerCache.patientId) === String(patientId)) return GHIS._drawerCache;
          return null;
        }
      });
    
      window.openGHIS = function() {
        document.getElementById('ghisPanel').classList.add('open');
        // If an adapter session is fresh and patients are loaded, resume straight to the ward!
        if (adapterSessionFresh() && _patients && _patients.length) {
          _connected = true; try { dot(true); } catch (e) {}
          showScreen('ward');
          return;
        }
        // No saved login? Ask which hospital first (GIMSR → GHIS login; others → request form).
        // The demo is never resumed by a hospital sign-in: ask again.
        if (DEMO || !getToken()) { showScreen('hospital'); return; }
        // Have a saved login? Verify the token and go straight to the ward.
        fetch(PROXY + '/status', { headers: { 'Authorization': 'Bearer ' + getToken() } })
          .then(function(r) { return r.json(); })
          .then(function(s) {
            if (s.connected) { _connected = true; dot(true); showScreen('ward'); ghisLoadPatients(); }
            else { setToken(''); showScreen('hospital'); }
          })
          .catch(function() { showScreen('hospital'); });
      };
    
      window.closeGHIS = function() {
        document.getElementById('ghisPanel').classList.remove('open');
        // Leaving Ward Sync without Select cancels a pending pick; the caller can restore its own screen.
        var pc = GHIS._pickCb ? GHIS._pickCancel : null;
        GHIS._pickCb = null; GHIS._pickCancel = null;
        if (pc) { try { pc(); } catch (e) {} }
        // If the Drug Interactions overlay is open behind us, refresh it so the
        // Ward Sync card + patient pill reflect the patient just selected here.
        try {
          var mi = document.getElementById('miOverlay');
          if (mi && mi.classList.contains('on')) {
            if (window.MEDDRUGS && window.MEDDRUGS.updatePatientPill) window.MEDDRUGS.updatePatientPill();
            if (window.MEDLIST && window.MEDLIST._rerender) window.MEDLIST._rerender();
          }
        } catch (e) {}
      };
    
      window.closeLabDrawer = function() {
        try { if (window.SMD_WARD_ASKMAIK && SMD_WARD_ASKMAIK.onClosePatient) SMD_WARD_ASKMAIK.onClosePatient(); } catch (e) {}
        GHIS._drawerCache = null;
        document.getElementById('ghisLabDrawer').style.display = 'none';
        try { Array.prototype.forEach.call(document.querySelectorAll('#ghisPatientList .ghis-pt-sel'), function (c) { c.classList.remove('ghis-pt-sel'); }); } catch (e) {}
        // Restore the patient-list scroll position saved when the drawer opened (openLab reset it
        // to 0 so the detail opened from its top) — back returns you where you were in the list.
        try { var ward = document.getElementById('ghisWard'); if (ward && window.GHIS && GHIS._listScroll != null) ward.scrollTop = GHIS._listScroll; } catch (e) {}
      };

      // iPad turned upright with a patient open: the drawer stops being the right pane and covers the list from the list's
      // own top again, so a list that was scrolled down left the patient's header above the screen (see openLab).
      var _ghisWide = window.innerWidth >= 1000;
      if (window.addEventListener) window.addEventListener('resize', function() {
        var wide = window.innerWidth >= 1000, was = _ghisWide; _ghisWide = wide;
        if (!was || wide) return;
        var dr = document.getElementById('ghisLabDrawer'), wd = document.getElementById('ghisWard');
        if (!dr || !wd || dr.style.display === 'none' || !wd.scrollTop) return;
        if (window.GHIS) GHIS._listScroll = wd.scrollTop;
        wd.scrollTop = 0;
      });

      // Escape closes the lab drawer first (back to list), then the whole panel —
      // a keyboard/hardware-back escape hatch in addition to the header buttons.
      document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        if (window.SMD_WARD_ASKMAIK && SMD_WARD_ASKMAIK.isOpen && SMD_WARD_ASKMAIK.isOpen()) return;
        var panel = document.getElementById('ghisPanel');
        if (!panel || !panel.classList.contains('open')) return;
        var drawer = document.getElementById('ghisLabDrawer');
        if (drawer && drawer.style.display !== 'none') window.closeLabDrawer();
        else window.closeGHIS();
      });
    
      window.ghisConnect = function() {
        var userId = (document.getElementById('ghisUserId').value || '').trim();
        var password = document.getElementById('ghisPassword').value || '';
        var errEl = document.getElementById('ghisSetupError');
        if (!userId || !password) { errEl.textContent = 'Enter your GHIS ID and password.'; return; }
        errEl.textContent = 'Signing in…';
        fbToken().then(function(jwt){
          var h = { 'Content-Type': 'application/json' }; if (jwt) h['Authorization'] = 'Bearer ' + jwt;
          return fetch(PROXY + '/login', { method: 'POST', headers: h, body: JSON.stringify({ userId: userId, password: password }) });
        })
        .then(function(r) { return r.json().then(function(d){ return { ok: r.ok, s: r.status, d: d }; }); })
        .then(function(res) {
          if (res.s === 402 || (res.d && res.d.needsPro)) {
            errEl.textContent = '';
            // The server now says WHY (unverified / free week over). Let the shared explainer pick
            // the wording and the button; going straight to the paywall told an unverified doctor
            // to pay for something verification would have unlocked for free.
            try { if (window.SMD_PRO_NOTICE && SMD_PRO_NOTICE.handle(res.d || {}, 'ward-sync')) return; } catch (e) {}
            try { if (window.SMD_PRO && SMD_PRO.openPaywall) { SMD_PRO.openPaywall('wardsync'); return; } } catch (e) {}
            errEl.textContent = 'Ward Sync is a StewardMD Pro feature.';
            return;
          }
          if (res.ok && res.d.token) {
            clearDemo();
            setToken(res.d.token);
            document.getElementById('ghisPassword').value = '';
            _connected = true; dot(true);
            errEl.textContent = '';
            showScreen('ward');
            ghisLoadPatients();
          } else {
            errEl.textContent = res.d.error === 'bad_credentials' ? 'Wrong GHIS ID or password.' : ('Sign-in failed: ' + (res.d.error || 'unknown error'));
          }
        })
        .catch(function() { errEl.textContent = 'Server not reachable. Try again.'; });
      };
    
      window.ghisDisconnect = function() {
        if (_adapterCtx) { var actx = _adapterCtx; _adapterCtx = null; adapterCloseBrowser(actx); _patients = []; _listGen++; try { GHIS.clearSelectedPatient(); } catch (e) {} showScreen('hospital'); return; }
        clearDemo();
        var t = getToken();
        if (t) { fetch(PROXY + '/logout', { method: 'POST', headers: { 'Authorization': 'Bearer ' + t } }).catch(function(){}); }
        setToken('');
        _connected = false;
        dot(false);
        _patients = []; _listGen++;
        // Patient-scoped privacy: drop the selected patient + any GHIS medication-import draft.
        try { GHIS.clearSelectedPatient(); } catch (e) {}
        showScreen('setup');
      };
    
      window.ghisRefresh = function() {
        if (_adapterCtx) { window.ghisOpenAdapterHospital(_adapterCtx.conn.deploymentId); return; }
        if (_connectCtx) { window.ghisLoadConnectRoster(_connectCtx.tid, _connectCtx.name); return; }
        if (_connected) ghisLoadPatients();
      };
    
      // ── Connected (Connect EMR / FHIR) hospital roster — the source-neutral equivalent of GHIS /patients.
      // Loads today's inpatients from a connected hospital into the SAME ward list; tapping a card pulls that
      // patient into ICU via the Connect patient pull (labs/vitals/imaging/meds), mirroring the GHIS path.
      window.ghisLoadConnectRoster = function (tid, hospName) {
        var el = document.getElementById('ghisPatientList');
        clearDemo();
        var gen = ++_listGen;
        try { showGhisScreen('ward'); } catch (e) {}
        if (el) el.innerHTML = '<div class="ghis-loading">Loading ' + esc(hospName || 'hospital') + ' ward list…</div>';
        if (!window.SMD_CONNECT || !SMD_CONNECT.connections) { if (el) el.innerHTML = '<div class="ghis-empty">Connect is unavailable.</div>'; return; }
        SMD_CONNECT.connections(tid).then(function (conns) {
          var fhir = (conns || []).filter(function (c) { return c && c.connectionId; })[0];
          if (!fhir) { if (el) el.innerHTML = '<div class="ghis-empty">No FHIR connection on this hospital yet. Add one in Connect EMR.</div>'; return; }
          return SMD_CONNECT.worklist({ tenantId: tid, connectionId: fhir.connectionId }).then(function (r) {
            if (gen !== _listGen) return;
            if (!r || r.error) { if (el) el.innerHTML = '<div class="ghis-empty">Could not load the ward list: ' + esc((r && r.error) || 'error') + '</div>'; return; }
            _connectCtx = { tid: tid, cid: fhir.connectionId, name: hospName || '' };
            _patients = (r.rows || []);
            populateFilterOptions();
            ghisApplyFilters();
          });
        }).catch(function () { if (el) el.innerHTML = '<div class="ghis-empty">Network error loading the ward list.</div>'; });
      };
      function ghisLoadPatients() {
        _connectCtx = null; _adapterCtx = null;   // a GHIS roster load clears any Connect-hospital context
        var el = document.getElementById('ghisPatientList'), gen = ++_listGen;
        if (el) el.innerHTML = '<div class="ghis-loading">Loading ward patients…</div>';
        authFetch('/patients')
          .then(function(raw) {
            if (gen !== _listGen) return;
            var data;
            try { data = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch(e) { data = []; }
            _patients = Array.isArray(data) ? data : [];
            populateFilterOptions();
            ghisApplyFilters();
          })
          .catch(function(e) {
            if (el && gen === _listGen) el.innerHTML = '<div class="ghis-empty">Error: ' + esc(e.message) + '</div>';
          });
      }
    
      // ── patient list: combined search + branch/doctor/gender filters + sort ──
      function _val(id) { var e = document.getElementById(id); return e ? e.value : ''; }
      // natural compare so "Bed 2" sorts before "Bed 10"
      function _cmp(a, b) { return String(a == null ? '' : a).localeCompare(String(b == null ? '' : b), undefined, { numeric: true, sensitivity: 'base' }); }
      function _distinct(vals) {
        var seen = {}, out = [];
        vals.forEach(function(v) { v = String(v || '').trim(); if (v && !seen[v]) { seen[v] = 1; out.push(v); } });
        out.sort(function(a, b) { return _cmp(a, b); });
        return out;
      }
      function _fillSelect(id, values) {
        var sel = document.getElementById(id); if (!sel) return;
        var cur = sel.value;
        var head = sel.querySelector('option'); head = head ? head.outerHTML : '';  // keep the "All …" option
        sel.innerHTML = head + values.map(function(v) {
          return '<option value="' + esc(v).replace(/"/g, '&quot;') + '">' + esc(v) + '</option>';
        }).join('');
        if (cur && values.indexOf(cur) !== -1) sel.value = cur;   // preserve selection across refresh
      }
      /* Floor and ward are read from whatever the hospital's roster carries (names differ by HIS); a filter shows
       * only when the roster has at least two values for it, so nothing is invented. */
      function _floorOf(p) { return String((p && (p.floorName || p.floorDescription || p.floor)) || '').trim(); }
      function _wardOf(p) { return String((p && (p.wardName || p.wardDescription || p.ward)) || '').trim(); }
      function populateFilterOptions() {
        var sets = {
          ghisFFloor: _distinct(_patients.map(_floorOf)),
          ghisFWard: _distinct(_patients.map(_wardOf)),
          ghisFBranch: _distinct(_patients.map(function(p) { return p.deptDescription; })),
          ghisFDoctor: _distinct(_patients.map(function(p) { return p.employeeFirstName; })),
          ghisFStatus: _distinct(_patients.map(function(p) { return p.queueStatus; }))
        };
        Object.keys(sets).forEach(function(id) {
          _fillSelect(id, sets[id]);
          var lab = document.querySelector('#ghisFilterPanel [data-fl="' + id + '"]');
          if (lab) lab.style.display = sets[id].length >= 2 ? '' : 'none';
        });
      }
      var FILTER_NAMES = { ghisFFloor: 'Floor', ghisFWard: 'Ward', ghisFBranch: 'Department', ghisFDoctor: 'Doctor', ghisFStatus: 'Status', ghisFGender: 'Gender' };
      function renderActiveFilters() {
        var box = document.getElementById('ghisActiveF'), badge = document.getElementById('ghisFCount');
        var on = Object.keys(FILTER_NAMES).filter(function(id) { return _val(id); });
        if (badge) { badge.hidden = !on.length; badge.textContent = on.length ? String(on.length) : ''; }
        if (!box) return;
        box.innerHTML = on.map(function(id) {
          var el = document.getElementById(id), txt = el && el.options[el.selectedIndex] ? el.options[el.selectedIndex].text : _val(id);
          return '<button type="button" class="ghis-achip" onclick="ghisClearFilter(\'' + id + '\')" aria-label="Remove ' + esc(FILTER_NAMES[id]) + ' filter">' +
            '<span>' + esc(FILTER_NAMES[id]) + ':</span> ' + esc(txt) + ' <b aria-hidden="true">&times;</b></button>';
        }).join('');
      }
      window.ghisToggleFilters = function() {
        var pnl = document.getElementById('ghisFilterPanel'), btn = document.getElementById('ghisFToggle');
        if (!pnl) return;
        pnl.hidden = !pnl.hidden;
        if (btn) btn.setAttribute('aria-expanded', pnl.hidden ? 'false' : 'true');
      };
      window.ghisClearFilter = function(id) { var el = document.getElementById(id); if (el) el.value = ''; window.ghisApplyFilters(); };
      window.ghisClearFilters = function() { Object.keys(FILTER_NAMES).forEach(function(id) { var el = document.getElementById(id); if (el) el.value = ''; }); window.ghisApplyFilters(); };
      function _genderMatch(g, sel) {
        if (!sel) return true;
        return String(g || '').trim().toLowerCase().charAt(0) === sel;   // 'm' / 'f'
      }
      window.ghisApplyFilters = function() {
        var q = (_val('ghisSearchPt') || '').toLowerCase().trim();
        var br = _val('ghisFBranch'), dr = _val('ghisFDoctor'), gn = _val('ghisFGender'), sort = _val('ghisFSort');
        var fl = _val('ghisFFloor'), wd = _val('ghisFWard'), stt = _val('ghisFStatus');
        var list = _patients.filter(function(p) {
          if (q && String(p.patientFirstName || '').toLowerCase().indexOf(q) === -1 &&
                   String(p.patientId || '').toLowerCase().indexOf(q) === -1 &&
                   String(p.bedName || '').toLowerCase().indexOf(q) === -1) return false;
          if (fl && _floorOf(p) !== fl) return false;
          if (wd && _wardOf(p) !== wd) return false;
          if (stt && String(p.queueStatus || '') !== stt) return false;
          if (br && String(p.deptDescription || '') !== br) return false;
          if (dr && String(p.employeeFirstName || '') !== dr) return false;
          if (!_genderMatch(p.gender, gn)) return false;
          return true;
        });
        var key = sort === 'name' ? 'patientFirstName' : sort === 'branch' ? 'deptDescription'
                : sort === 'doctor' ? 'employeeFirstName' : sort === 'bed' ? 'bedName' : null;
        if (key) list = list.slice().sort(function(a, b) { return _cmp(a[key], b[key]); });
        else if (sort === 'ward') list = list.slice().sort(function(a, b) { return _cmp(_wardOf(a), _wardOf(b)) || _cmp(a.bedName, b.bedName); });
        else if (sort === 'floor') list = list.slice().sort(function(a, b) { return _cmp(_floorOf(a), _floorOf(b)) || _cmp(a.bedName, b.bedName); });
        renderPatients(list, !sort ? 'dept' : (sort === 'ward' ? 'ward' : sort === 'floor' ? 'floor' : sort === 'doctor' ? 'doctor' : ''));
        renderActiveFilters();
        try {
          var tt = document.getElementById('ghisTtl'), st = document.getElementById('ghisSubTtl'), ca = document.getElementById('ghisChipAll');
          if (tt) tt.textContent = 'Ward';
          if (st) st.textContent = _hospitalName() + ' · ' + _patients.length + (_patients.length === 1 ? ' patient' : ' patients');
          var anyF = !!(q || Object.keys(FILTER_NAMES).some(function(id) { return _val(id); }));
          if (ca) { ca.textContent = 'All ' + _patients.length; ca.classList.toggle('on', !anyF); }
        } catch (e) {}
        try { renderFavs(); } catch (e) {}
        var cnt = document.getElementById('ghisCount');
        // The header already says how many; this line only appears when filters or search narrow the list.
        if (cnt) cnt.textContent = (_patients.length && list.length !== _patients.length)
          ? (list.length + (list.length === 1 ? ' patient' : ' patients') + ' of ' + _patients.length) : '';
      };
      // legacy alias — older inline handlers / callers still reference this name
      window.ghisFilterLocal = window.ghisApplyFilters;

      // ── Favourites: star a doctor or ward/branch to pin it as a one-tap quick-filter chip at the top.
      // Personal + device-local (localStorage). Self-contained: injects its own host div + CSS so it does
      // not touch the static panel markup. (Requested by Sri Harsha, 18/8.)
      var FAV_STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.85 5.78 6.38.93-4.62 4.5 1.09 6.35L12 17.6l-5.7 3.0 1.09-6.35-4.62-4.5 6.38-.93z"/></svg>';
      function _favKey() { return 'smd_ward_favs'; }
      function favLoad() { try { return JSON.parse(localStorage.getItem(_favKey()) || '{}') || {}; } catch (e) { return {}; } }
      function favSave(o) { try { localStorage.setItem(_favKey(), JSON.stringify(o)); } catch (e) {} }
      function _favList(o, type) { return (o && o[type]) || []; }
      function _attr(v) { return esc(String(v == null ? '' : v)).replace(/"/g, '&quot;'); }
      function _ensureFavCss() {
        if (document.getElementById('ghisFavsCss')) return;
        var s = document.createElement('style'); s.id = 'ghisFavsCss';
        s.textContent = '.ghis-favs{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:0 0 8px}'
          + '.ghis-fav-chip{display:inline-flex;align-items:center;gap:5px;background:var(--panel,#f8fafc);border:1px solid var(--line,#e2e8f0);border-radius:999px;padding:5px 6px 5px 11px;font-size:12.5px;font-weight:600;color:var(--ink,#0f172a);cursor:pointer}'
          + '.ghis-fav-chip svg{width:12px;height:12px;color:var(--teal,#14b8a6);fill:currentColor;flex:0 0 auto}'
          + '.ghis-fav-chip.active{border-color:var(--teal,#14b8a6);background:rgba(20,184,166,.12);color:var(--teal,#14b8a6)}'
          + '.ghis-fav-chip .x{border:none;background:none;color:var(--slate,#94a3b8);font-size:16px;line-height:1;cursor:pointer;padding:0 2px}'
          + '.ghis-fav-add{display:inline-flex;align-items:center;gap:5px;background:none;border:1px dashed var(--teal,#14b8a6);color:var(--teal,#14b8a6);border-radius:999px;padding:5px 12px;font-size:12.5px;font-weight:700;cursor:pointer}'
          + '.ghis-fav-add svg{width:12px;height:12px;fill:currentColor}'
          + '.ghis-fav-hint{font-size:12px;color:var(--slate,#94a3b8)}';
        document.head.appendChild(s);
      }
      function _ensureFavHost() {
        var h = document.getElementById('ghisFavs'); if (h) return h;
        var row2 = document.querySelector('#ghisWard .ghis-filter-row2'); if (!row2 || !row2.parentNode) return null;
        h = document.createElement('div'); h.id = 'ghisFavs'; h.className = 'ghis-favs';
        row2.parentNode.insertBefore(h, row2);
        h.addEventListener('click', function (e) {
          var rm = e.target.closest && e.target.closest('[data-fav-remove]');
          if (rm) { e.stopPropagation(); window.ghisFavRemove(rm.getAttribute('data-fav-remove'), rm.getAttribute('data-fav-val')); return; }
          var ap = e.target.closest && e.target.closest('[data-fav-apply]');
          if (ap) { window.ghisFavApply(ap.getAttribute('data-fav-apply'), ap.getAttribute('data-fav-val')); return; }
          if (e.target.closest && e.target.closest('[data-fav-star]')) window.ghisFavStar();
        });
        return h;
      }
      function _favChip(type, val, active, label) {
        var a = _attr(val);
        return '<span class="ghis-fav-chip' + (active ? ' active' : '') + '" data-fav-apply="' + type + '" data-fav-val="' + a + '">'
          + FAV_STAR + '<span>' + esc(label) + '</span>'
          + '<button class="x" data-fav-remove="' + type + '" data-fav-val="' + a + '" aria-label="Remove favourite">×</button></span>';
      }
      function renderFavs() {
        _ensureFavCss();
        var host = _ensureFavHost(); if (!host) return;
        var favs = favLoad(), dr = _val('ghisFDoctor'), br = _val('ghisFBranch'), out = [];
        _favList(favs, 'branch').forEach(function (v) { out.push(_favChip('branch', v, br === v, v)); });
        _favList(favs, 'doctor').forEach(function (v) { out.push(_favChip('doctor', v, dr === v, 'Dr ' + v)); });
        var canStar = (dr && _favList(favs, 'doctor').indexOf(dr) === -1) || (br && _favList(favs, 'branch').indexOf(br) === -1);
        if (canStar) out.push('<button class="ghis-fav-add" data-fav-star="1">' + FAV_STAR + 'Star current</button>');
        else if (!out.length) out.push('<span class="ghis-fav-hint">Pick a doctor or ward, then tap Star to pin it here.</span>');
        host.innerHTML = out.join('');
      }
      window.ghisFavApply = function (type, val) {
        var sel = document.getElementById(type === 'doctor' ? 'ghisFDoctor' : 'ghisFBranch'); if (!sel) return;
        sel.value = val;
        if (sel.value !== val) { var o = document.createElement('option'); o.value = val; o.textContent = val; sel.appendChild(o); sel.value = val; }
        if (window.ghisApplyFilters) window.ghisApplyFilters();
      };
      window.ghisFavRemove = function (type, val) {
        var o = favLoad(); o[type] = _favList(o, type).filter(function (x) { return x !== val; }); favSave(o); renderFavs();
      };
      window.ghisFavStar = function () {
        var dr = _val('ghisFDoctor'), br = _val('ghisFBranch'), o = favLoad(), n = 0;
        if (dr) { o.doctor = _favList(o, 'doctor'); if (o.doctor.indexOf(dr) === -1) { o.doctor.push(dr); n++; } }
        if (br) { o.branch = _favList(o, 'branch'); if (o.branch.indexOf(br) === -1) { o.branch.push(br); n++; } }
        if (!n) { try { if (window.toast) toast('Pick a doctor or ward first, then tap Star.'); } catch (e) {} return; }
        favSave(o); renderFavs();
        try { if (window.toast) toast('Pinned to favourites'); } catch (e) {}
      };

      // ── react to Google account switch / sign-out ────────────────────────────
      // The GHIS token is scoped per Firebase uid; when the signed-in account
      // changes we must drop the previous account's in-memory ward view and
      // re-resolve against THIS account's own stored token (if any). Firebase is
      // lazy-loaded, so keep trying to attach until it's ready. Guard on the
      // owner actually changing so a same-user token refresh never wipes the view.
      (function watchGhisAuth() {
        var lastOwner = ghisOwner(), tries = 0;
        function onAuth() {
          var now = ghisOwner();
          if (now === lastOwner) return;      // same account (e.g. token refresh) — leave as-is
          lastOwner = now;
          _connected = false; _patients = []; _connectCtx = null; _listGen++; dot(false);
          var panel = document.getElementById('ghisPanel');
          if (panel && panel.classList.contains('open')) {
            // Panel is open during the switch → re-run the normal entry logic so it
            // auto-connects with the new account's saved token or shows the login.
            try { window.openGHIS(); } catch (e) { showScreen('setup'); }
          } else {
            showScreen('setup');
          }
        }
        function attach() {
          try {
            var a = window.SMD_AUTH || (window.firebase && firebase.auth && firebase.auth());
            if (a && a.onAuthStateChanged) { a.onAuthStateChanged(onAuth); return true; }
          } catch (e) {}
          return false;
        }
        if (attach()) return;
        var iv = setInterval(function () { if (attach() || ++tries > 60) clearInterval(iv); }, 500);
      })();

      // Background lab-watch notification deep link: /?ghisRef=<ref> → open that patient.
      // `ref` is opaque (see functions/api/watch/[[path]].js) — never the real patientId — so it
      // must be resolved through SMD_WATCH.resolveRef() (the doctor's own authenticated session)
      // before GHIS.openPatientById can be called with a real id.
      (function () {
        try {
          var m = (location.search || "").match(/[?&]ghisRef=([^&]+)/);
          if (!m || !m[1]) return;
          var ref = decodeURIComponent(m[1]);
          (function waitForWatch(tries) {
            if (window.SMD_WATCH && window.SMD_WATCH.resolveRef) {
              window.SMD_WATCH.resolveRef(ref).then(function (pid) {
                if (pid) { try { window.GHIS && GHIS.openPatientById(pid); } catch (e) {} }
              });
            } else if (tries < 40) {
              setTimeout(function () { waitForWatch(tries + 1); }, 250);   // watch-lab.js not loaded yet
            }
          })(0);
        } catch (e) {}
      })();

    })();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject);
  else inject();
})();
