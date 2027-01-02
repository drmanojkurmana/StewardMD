/* StewardMD — Settings ▸ Apple Watch.
 * ---------------------------------------------------------------------------
 * A self-contained settings page for the paired Apple Watch. Auto-detects
 * pairing via the WatchBridge native plugin (WCSession) and exposes connection,
 * sync, notification, widget/complication/Smart Stack/Siri, battery, offline,
 * version, capabilities, troubleshooting, diagnostics and (hidden) developer
 * information. Additive and defensive: on the web build (no plugin) it shows an
 * "available in the iOS app" state and never affects existing settings.
 *
 * Opened from the sidebar's Settings section (sidebar-redesign.js →
 * ACT.applewatch → SMD_APPLE_WATCH.open()).
 */
(function () {
  "use strict";

  var LS = {
    autosync: "smd_watch_autosync",
    lastSync: "smd_watch_last_sync",
    lowpower: "smd_watch_lowpower",
    nCritical: "smd_watch_notif_critical",
    nWarning: "smd_watch_notif_warning",
    nInfo: "smd_watch_notif_info"
  };

  function C() { return window.Capacitor; }
  function isNative() {
    var c = C();
    return !!(c && (typeof c.isNativePlatform === "function" ? c.isNativePlatform() : (c.platform && c.platform !== "web")));
  }
  function plugin() { var c = C(); return (c && c.Plugins && c.Plugins.WatchBridge) || null; }
  function get(k, def) { try { var v = localStorage.getItem(k); return v === null ? def : v === "1"; } catch (e) { return def; } }
  function set(k, on) { try { localStorage.setItem(k, on ? "1" : "0"); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function relTime(ms) {
    if (ms && Date.now() - ms > 7 * 86400000) return new Date(ms).toLocaleDateString();
    if (!ms) return "Never";
    var d = Date.now() - ms;
    if (d < 60000) return "Just now";
    if (d < 3600000) return Math.floor(d / 60000) + " min ago";
    if (d < 86400000) return Math.floor(d / 3600000) + " h ago";
    return Math.floor(d / 86400000) + " d ago";
  }

  async function status() {
    var p = plugin();
    if (!p || !p.getStatus) return { supported: false };
    try { return await p.getStatus(); } catch (e) { return { supported: false }; }
  }

  function injectCSS() {
    if (document.getElementById("smdaw-css")) return;
    var st = document.createElement("style"); st.id = "smdaw-css";
    st.textContent = [
      ".smdaw-ov.smdaw-ov{border:0;padding:0;margin:0;width:100%;height:100%;max-height:none;max-width:none}",
      ".smdaw-ov .smdaw-x,.smdaw-ov .smdaw-btn,.smdaw-ov select{min-height:44px;min-width:44px;font-size:1rem}",
      ".smdaw-ov select{background:transparent;color:inherit;border:1px solid currentColor;border-radius:9px;padding:0 8px;max-width:53%}",
      ".smdaw-ov .smdaw-sw:after{content:'';position:absolute;inset:-10px -3px}",
      ".smdaw-ov .smdaw-row{min-height:48px;overflow-wrap:anywhere}.smdaw-row>div+div{max-width:55%;text-align:right}",
      ".smdaw-ov .smdaw-t{font-size:1rem}.smdaw-ov .smdaw-s,.smdaw-ov .smdaw-note,.smdaw-ov .smdaw-v{font-size:.9rem}",
      ".smdaw-ov .smdaw-btn:not(.danger){background:#09685d;color:white}.smdaw-ov .smdaw-dot{box-shadow:none}",
      ".smdaw-ov :focus-visible{outline:3px solid currentColor;outline-offset:3px}",
      ".smdaw-ov details summary{font-weight:600;cursor:pointer;padding:14px 0}",
      "@media(prefers-reduced-motion:reduce){.smdaw-ov,.smdaw-ov *{animation:none!important;transition:none!important;transform:none!important}}",
      "body:is(.dark,.v3-dark) .smdaw-ov .smdaw-v{color:#c3d4dd}",
      "body:is(.dark,.v3-dark) .smdaw-ov .smdaw-btn.danger{color:#ffa6a6;border-color:#ffa6a6}",
      "body:is(.dark,.v3-dark) .smdaw-ov .smdaw-btn:not(.danger){background:#42CDB5;color:#071318}",
      "@keyframes smdawSlideIn{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}",
      ".smdaw-ov{position:fixed;inset:0;z-index:100000;background:var(--paper,#f6f7f5);color:var(--ink,#14202b);display:flex;flex-direction:column;font-family:var(--sans,system-ui,-apple-system,sans-serif);overflow:hidden;animation:smdawSlideIn .24s cubic-bezier(.22,1,.36,1) both}",
      ".smdaw-ov,.smdaw-ov *{box-sizing:border-box}",
      ".smdaw-hd{display:flex;align-items:center;gap:12px;padding:calc(14px + env(safe-area-inset-top,0px)) calc(16px + env(safe-area-inset-right,0px)) 12px calc(16px + env(safe-area-inset-left,0px));border-bottom:1px solid var(--line,#d7dee3);background:var(--panel,#fff)}",
      ".smdaw-hd h2{margin:0;font-size:18px;font-weight:700;flex:1;letter-spacing:-.01em}",
      ".smdaw-x{border:none;background:var(--paper,#eef2f0);width:34px;height:34px;border-radius:50%;font-size:18px;cursor:pointer;color:var(--ink,#14202b);display:flex;align-items:center;justify-content:center;touch-action:manipulation;transition:transform var(--smd-dur-press,120ms) ease-out,background var(--smd-dur-routine,160ms) ease-out}",
      ".smdaw-x:active{transform:scale(.94)}",
      ".smdaw-bd{flex:1;overflow-y:auto;padding:14px 16px 40px;-webkit-overflow-scrolling:touch;max-width:760px;margin:0 auto;width:100%}",
      ".smdaw-sec{font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--slate-soft,#5a7184);padding:14px 4px 6px}",
      ".smdaw-card{background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:14px;padding:12px 14px;margin-bottom:6px;box-shadow:0 1px 2px rgba(13,27,36,.03)}",
      ".smdaw-row{display:flex;align-items:center;gap:12px;padding:11px 0;border-bottom:1px solid var(--line,#eef1f3)}",
      ".smdaw-row:last-child{border-bottom:none}",
      ".smdaw-rl{flex:1;min-width:0}",
      ".smdaw-t{font-size:14.5px;font-weight:600;line-height:1.35}",
      ".smdaw-s{font-size:12.5px;color:var(--slate-soft,#5a7184);margin-top:2px;line-height:1.45}",
      ".smdaw-v{font-size:13px;font-weight:600;color:var(--slate-soft,#5a7184);font-variant-numeric:tabular-nums}",
      ".smdaw-dot{width:8px;height:8px;border-radius:50%;flex:0 0 auto}",
      ".smdaw-ok{background:#16a34a;box-shadow:0 0 0 3px rgba(22,163,74,.2)}",
      ".smdaw-warn{background:#d97706;box-shadow:0 0 0 3px rgba(217,119,6,.2)}",
      ".smdaw-off{background:#94a3b8}",
      ".smdaw-sw{position:relative;flex:0 0 auto;width:42px;height:24px;border:none;border-radius:999px;background:var(--line,#d7dee3);cursor:pointer;transition:background var(--smd-dur-routine,.16s) ease-out}",
      ".smdaw-sw.on{background:var(--teal,#0e6e63)}",
      ".smdaw-sw>span{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);transition:left var(--smd-dur-routine,.16s) ease-out}",
      ".smdaw-sw.on>span{left:21px}",
      ".smdaw-btn{display:block;width:100%;margin-top:8px;padding:10px 14px;border:1px solid var(--teal,#0e6e63);border-radius:10px;background:var(--teal,#0e6e63);color:#fff;font-size:13.5px;font-weight:600;cursor:pointer;touch-action:manipulation;transition:transform var(--smd-dur-press,120ms) ease-out,opacity var(--smd-dur-routine,160ms) ease-out}",
      ".smdaw-btn:active{transform:scale(.97)}",
      ".smdaw-btn.ghost{background:none;color:var(--teal,#0e6e63)}",
      ".smdaw-btn.danger{border-color:#dc2626;background:none;color:#dc2626}",
      ".smdaw-note{font-size:12px;line-height:1.5;color:var(--slate-soft,#5a7184);padding:6px 4px;max-width:65ch}",
      ".smdaw-pre{font:11px/1.5 ui-monospace,Menlo,monospace;background:#0d1117;color:#c9d1d9;border-radius:10px;padding:12px;overflow:auto;white-space:pre-wrap;word-break:break-word}",
      ".smdaw-cap{display:inline-block;font-size:11.5px;font-weight:600;background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);border-radius:6px;padding:4px 8px;margin:3px 4px 0 0}",
      "body.dark .smdaw-ov,body.v3-dark .smdaw-ov{background:#0d1b26;color:#e8edf2}",
      "body.dark .smdaw-hd,body.v3-dark .smdaw-hd{background:#132030;border-bottom-color:#233242}",
      "body.dark .smdaw-x,body.v3-dark .smdaw-x{background:#1e293b;color:#f8fafc}",
      "body.dark .smdaw-card,body.v3-dark .smdaw-card{background:#132030;border-color:#233242}",
      "body.dark .smdaw-row,body.v3-dark .smdaw-row{border-bottom-color:#1e293b}",
      "body.dark .smdaw-sw,body.v3-dark .smdaw-sw{background:#334155}",
      "body.dark .smdaw-sw.on,body.v3-dark .smdaw-sw.on{background:#0d9488}",
      "body.dark .smdaw-sec,body.v3-dark .smdaw-sec{color:#94a3b8}",
      "body.dark .smdaw-s,body.v3-dark .smdaw-s{color:#94a3b8}",
      "body.dark .smdaw-note,body.v3-dark .smdaw-note{color:#94a3b8}",
      "@media (prefers-reduced-motion: reduce){.smdaw-ov{animation:none}}",
      "@media (hover:hover){.smdaw-x:hover{filter:brightness(.95)}.smdaw-btn:hover{filter:brightness(.95)}}"
    ].join("");
    (document.head || document.documentElement).appendChild(st);
  }

  function swRow(title, sub, key, def, onChange) {
    var on = get(key, def);
    var wrap = document.createElement("div"); wrap.className = "smdaw-row";
    wrap.innerHTML = '<div class="smdaw-rl"><div class="smdaw-t">' + esc(title) + '</div>' +
      (sub ? '<div class="smdaw-s">' + esc(sub) + '</div>' : '') + '</div>' +
      '<button class="smdaw-sw' + (on ? " on" : "") + '" role="switch" aria-checked="' + on + '" aria-label="' + esc(title) + '"><span></span></button>';
    var sw = wrap.querySelector(".smdaw-sw");
    sw.addEventListener("click", function () {
      var nv = !sw.classList.contains("on");
      sw.classList.toggle("on", nv); sw.setAttribute("aria-checked", nv);
      set(key, nv);
      if (onChange) try { onChange(nv); } catch (e) {}
    });
    return wrap;
  }

  function infoRow(title, valueEl) {
    var r = document.createElement("div"); r.className = "smdaw-row";
    var l = document.createElement("div"); l.className = "smdaw-rl";
    l.innerHTML = '<div class="smdaw-t">' + esc(title) + '</div>';
    r.appendChild(l);
    r.appendChild(valueEl);
    return r;
  }
  function valueText(text, dotClass) {
    var v = document.createElement("div");
    v.style.display = "flex"; v.style.alignItems = "center"; v.style.gap = "7px";
    if (dotClass) { var d = document.createElement("span"); d.className = "smdaw-dot " + dotClass; v.appendChild(d); }
    var t = document.createElement("span"); t.className = "smdaw-v"; t.textContent = text; v.appendChild(t);
    return v;
  }

  function sectionTitle(t) { var d = document.createElement("div"); d.className = "smdaw-sec"; d.textContent = t; return d; }
  function card() { var d = document.createElement("div"); d.className = "smdaw-card"; return d; }

  var devTaps = 0;

  // "Connected" means the watch app is actually reachable right now — isWatchAppInstalled
  // alone stays true for a watch that is off, out of range or whose app is closed, which
  // read as a live connection that wasn't there.
  function connLabel(st) {
    var supported = !!(st && st.supported);
    var paired = supported && !!st.paired;
    var installed = paired && !!st.watchAppInstalled;
    var reachable = installed && !!st.reachable;
    return {
      text: !supported ? "Not supported"
        : !paired ? "No watch paired"
        : !installed ? "Paired: app not installed"
        : reachable ? "Connected"
        : "Not connected",
      dot: reachable ? "smdaw-ok" : (installed ? "smdaw-warn" : "smdaw-off")
    };
  }

  function render(bd, st) {
    bd.innerHTML = "";
    var native = isNative();

    if (!native) {
      var w = card();
      w.innerHTML = '<div class="smdaw-t">Apple Watch</div>' +
        '<div class="smdaw-s" style="margin-top:6px;line-height:1.5">The StewardMD Apple Watch app and its settings are available in the StewardMD app for iPhone. Install StewardMD from the App Store and open it on an iPhone paired with your Apple Watch.</div>';
      bd.appendChild(sectionTitle("Apple Watch"));
      bd.appendChild(w);
      return;
    }

    var supported = !!st.supported;
    var paired = supported && !!st.paired;
    var installed = supported && !!st.watchAppInstalled;

    // ── Connection ──────────────────────────────────────────────
    bd.appendChild(sectionTitle("Connection"));
    var conn = card();
    var reachable = supported && !!st.reachable;
    var conn0 = connLabel(st);
    var connText = conn0.text, connDot = conn0.dot;
    conn.appendChild(infoRow("StewardMD Watch", valueText(connText, connDot)));
    if (!installed) conn.appendChild(infoRow("Paired", valueText(paired ? "Yes" : "No", paired ? "smdaw-ok" : "smdaw-off")));
    if (!installed) conn.appendChild(infoRow("Watch app installed", valueText(installed ? "Yes" : "No", installed ? "smdaw-ok" : "smdaw-off")));
    var receipt = st.receipt || {};
    var clinical = infoRow("Last clinical update", valueText(relTime(receipt.clinical)));
    var pending = infoRow("Pending at last receipt", valueText(receipt.pending == null ? "Unknown" : String(receipt.pending)));
    conn.appendChild(clinical);
    conn.appendChild(pending);
    bd.appendChild(conn);
    if (!installed && paired) {
      bd.appendChild(Object.assign(document.createElement("div"), { className: "smdaw-note", textContent: "Open the Watch app on your iPhone ▸ StewardMD ▸ Install to add it to your watch." }));
    } else if (!paired) {
      bd.appendChild(Object.assign(document.createElement("div"), { className: "smdaw-note", textContent: supported ? "Pair a watch in the iPhone Watch app." : "Watch connectivity is unavailable on this device." }));
    } else if (!reachable) {
      bd.appendChild(Object.assign(document.createElement("div"), { className: "smdaw-note", textContent: "Open StewardMD on your watch to reconnect. Updates may arrive later." }));
    }

    var lastMs = 0;
    try { lastMs = Number(localStorage.getItem(LS.lastSync)) || 0; } catch (e) {}
    var message = document.createElement("div");
    message.className = "smdaw-note";
    message.setAttribute("role", "status");
    var history = document.createElement("details"), historyText = document.createElement("div");
    history.innerHTML = "<summary>Sync history</summary>";
    historyText.className = "smdaw-note";
    historyText.style.whiteSpace = "pre-line";
    history.appendChild(historyText);
    function showReceipt(r) {
      clinical.querySelector(".smdaw-v").textContent = relTime(r.clinical);
      pending.querySelector(".smdaw-v").textContent = r.pending == null ? "Unknown" : String(r.pending);
      message.textContent = r.failed ? "Transfer failed. Try again." : r.waiting ? "Waiting for the watch to confirm." :
        r.cleared ? "Watch data cleared." : r.received ? "Watch confirmed receipt. " + (r.clinical === r.received ? "" : "Clinical data was not refreshed.") :
        "No watch confirmation yet.";
      historyText.textContent = (r.history || []).map(function (ms) {
        return new Date(ms).toLocaleString() + " · Received";
      }).join("\n") || "No receipts recorded.";
    }
    showReceipt(receipt);
    var syncBtn = document.createElement("button");
    syncBtn.className = "smdaw-btn";
    syncBtn.textContent = "Sync now";
    syncBtn.disabled = !installed;
    var attempt = 0;
    async function syncNow() {
      var current = ++attempt;
      syncBtn.disabled = true;
      message.textContent = "Sending update…";
      var ok = false;
      try { ok = await window.SMD_APPLE_WATCH_SYNC(); } catch (e) {}
      if (current !== attempt) return;
      syncBtn.disabled = !installed;
      if (!ok) { message.textContent = "Could not send. Check your sign-in and try again."; return; }
      message.textContent = "Waiting for the watch to confirm.";
      refresh(current, 15);
    }
    async function refresh(current, left) {
      var next = await status();
      if (!bd.isConnected || current !== attempt) return;
      if (next.receipt) showReceipt(next.receipt);
      if (next.receipt && next.receipt.waiting && left > 0) setTimeout(function () { refresh(current, left - 1); }, 2000);
    }
    syncBtn.addEventListener("click", syncNow);
    conn.appendChild(syncBtn);
    conn.appendChild(message);
    conn.appendChild(history);
    if (receipt.waiting) refresh(attempt, 15);
    bd.appendChild(sectionTitle("Watch preferences"));
    var prefs = card(), tool = document.createElement("select");
    tool.setAttribute("aria-label", "Home shortcut");
    tool.innerHTML = '<option value="calculators">Calculators</option><option value="drugs">Drugs</option><option value="patients">Patients</option>';
    tool.value = localStorage.getItem("smd_watch_home") || "calculators";
    tool.addEventListener("change", function () { localStorage.setItem("smd_watch_home", tool.value); syncNow(); });
    prefs.appendChild(infoRow("Home shortcut", tool));
    prefs.appendChild(swRow("Hide patient lists", "Send empty patient, task and alert lists on sync. This does not change push notifications.", "smd_watch_private", false, syncNow));
    prefs.appendChild(swRow("Automatic sync", "Update the watch when data changes", LS.autosync, true));
    prefs.appendChild(swRow("Battery optimization", "Limit automatic updates to once every two hours", LS.lowpower, false));
    bd.appendChild(prefs);

    // ── Offline ─────────────────────────────────────────────────
    bd.appendChild(sectionTitle("Offline"));
    var off = card();
    off.appendChild(infoRow("Timers & built-in calculators", valueText("Always available")));
    off.appendChild(infoRow("Patient data", valueText("Cached · read-only")));
    off.innerHTML += '<div class="smdaw-note">Linked calculators need a reachable iPhone. Acknowledgements you make offline queue on the watch and sync when reconnected.</div>';
    bd.appendChild(off);

    // ── Notifications ───────────────────────────────────────────
    bd.appendChild(sectionTitle("Notifications"));
    var notif = card();
    notif.appendChild(swRow("Critical labs", "Get notified about critical results", LS.nCritical, true));
    notif.appendChild(swRow("Warnings", "Abnormal labs, sepsis nudges, overdue tasks", LS.nWarning, true));
    notif.appendChild(swRow("Informational", "Assignments, guideline updates", LS.nInfo, false));
    notif.insertAdjacentHTML("beforeend", '<div class="smdaw-note">Sync after changing alert preferences. Delivery also depends on your watch notification settings.</div>');
    bd.appendChild(notif);

    // ── Widgets, complications & Smart Stack ────────────────────
    bd.appendChild(sectionTitle("Widgets & complications"));
    var wid = card();
    wid.innerHTML =
      '<div class="smdaw-row"><div class="smdaw-rl"><div class="smdaw-t">Complications</div><div class="smdaw-s">Add StewardMD to your watch face: long-press the face ▸ Edit ▸ tap a complication ▸ StewardMD.</div></div></div>' +
      '<div class="smdaw-row"><div class="smdaw-rl"><div class="smdaw-t">Smart Stack</div><div class="smdaw-s">Turn the Crown up from the face; StewardMD widgets rise by relevance (criticals, rounds, shift).</div></div></div>' +
      '<div class="smdaw-row"><div class="smdaw-rl"><div class="smdaw-t">Complication enabled</div>' + (st.complicationEnabled ? '' : '<div class="smdaw-s">Add it on the watch (steps above): this flips to Yes automatically. Apple doesn’t allow apps to add complications for you.</div>') + '</div></div>';
    wid.querySelector(".smdaw-row:last-child").appendChild(valueText(st.complicationEnabled ? "Yes" : "No", st.complicationEnabled ? "smdaw-ok" : "smdaw-off"));
    bd.appendChild(wid);

    // ── Siri ────────────────────────────────────────────────────
    bd.appendChild(sectionTitle("Siri shortcuts"));
    var siri = card();
    siri.innerHTML = '<div class="smdaw-note">Say “Hey Siri, start code blue”, “start sepsis timer”, “critical labs”, “drug dose”, or “interpret an ABG”. Assign the Action button (Apple Watch Ultra) to Code Blue in Watch ▸ Action Button ▸ Shortcut ▸ StewardMD.</div>';
    bd.appendChild(siri);

    // ── About this watch ────────────────────────────────────────
    bd.appendChild(sectionTitle("About"));
    var about = card();
    var verRow = infoRow("Installed watch version", valueText(receipt.version || "Unknown"));
    verRow.style.cursor = "pointer";
    verRow.addEventListener("click", function () {
      devTaps++;
      if (devTaps >= 7) { devTaps = 0; renderDeveloper(bd, st); }
    });
    about.appendChild(verRow);
    var caps = document.createElement("div"); caps.className = "smdaw-row"; caps.style.display = "block";
    caps.innerHTML = '<div class="smdaw-t" style="margin-bottom:6px">Supported capabilities</div>' +
      ["Complications", "Smart Stack", "Siri & Shortcuts", "Always-On", "Ultra Action button", "Offline tools"]
        .map(function (c) { return '<span class="smdaw-cap">' + c + "</span>"; }).join("");
    about.appendChild(caps);
    bd.appendChild(about);

    // ── Troubleshooting ─────────────────────────────────────────
    bd.appendChild(sectionTitle("Troubleshooting"));
    var tr = card();
    tr.innerHTML = '<div class="smdaw-note">Not seeing data on your watch? 1) Ensure both devices are unlocked and nearby. 2) Tap “Sync now” above. 3) Reopen the StewardMD watch app. 4) If still stuck, reset the watch data below and sign in again on iPhone.</div>';
    var resetBtn = document.createElement("button"); resetBtn.className = "smdaw-btn danger"; resetBtn.textContent = "Reset watch data";
    resetBtn.disabled = !installed;
    resetBtn.addEventListener("click", async function () {
      if (!window.confirm("Clear watch data, including unsent actions, and turn off automatic sync?")) return;
      ++attempt;
      try {
        set(LS.autosync, false);
        await plugin().clear();
        localStorage.removeItem(LS.lastSync);
        render(bd, await status());
      } catch (e) { message.textContent = "Clear request failed. Try again."; }
    });
    tr.appendChild(resetBtn);
    bd.appendChild(tr);

    // ── Diagnostics ─────────────────────────────────────────────
    bd.appendChild(sectionTitle("Diagnostics"));
    var diag = card();
    var pre = document.createElement("pre"); pre.className = "smdaw-pre";
    pre.textContent = JSON.stringify({
      supported: st.supported, paired: st.paired, watchAppInstalled: st.watchAppInstalled,
      complicationEnabled: st.complicationEnabled, reachable: st.reachable,
      activationState: st.activationState, lastSync: lastMs || null
    }, null, 2);
    diag.appendChild(pre);
    bd.appendChild(diag);
  }

  function renderDeveloper(bd, st) {
    var sec = sectionTitle("Developer"); bd.appendChild(sec);
    var dev = card();
    var pre = document.createElement("pre"); pre.className = "smdaw-pre";
    var dump = { platform: (C() && C().getPlatform && C().getPlatform()) || "web", status: st };
    try {
      dump.localStorage = {};
      Object.keys(LS).forEach(function (k) { dump.localStorage[LS[k]] = localStorage.getItem(LS[k]); });
    } catch (e) {}
    pre.textContent = JSON.stringify(dump, null, 2);
    dev.appendChild(pre);
    bd.appendChild(dev);
    try { if (window.toast) window.toast("Developer info revealed"); } catch (e) {}
    bd.scrollTop = bd.scrollHeight;
  }

  function open() {
    injectCSS();
    var existing = document.getElementById("smdaw-ov"); if (existing) existing.remove();
    var ov = document.createElement("dialog"); ov.setAttribute("aria-label", "Apple Watch"); ov.className = "smdaw-ov"; ov.id = "smdaw-ov";
    ov.innerHTML = '<div class="smdaw-hd"><h2>Apple Watch</h2><button class="smdaw-x" aria-label="Close">×</button></div><div class="smdaw-bd"></div>';
    document.body.appendChild(ov);
    ov.addEventListener("close", function () { ov.remove(); });
    if (ov.showModal) ov.showModal();
    var bd = ov.querySelector(".smdaw-bd");
    ov.querySelector(".smdaw-x").addEventListener("click", function () { if (ov.close) ov.close(); else ov.remove(); });
    bd.innerHTML = '<div class="smdaw-note" style="padding:20px 4px">Loading…</div>';
    status().then(function (st) { render(bd, st); });
  }

  // status/connLabel/lastSync let Settings show "Connected" and the last sync on its row without opening this page.
  function lastSync() { try { return parseInt(localStorage.getItem(LS.lastSync) || "0", 10) || 0; } catch (e) { return 0; } }
  window.SMD_APPLE_WATCH = { open: open, status: status, connLabel: connLabel, lastSync: lastSync };
  if (typeof module !== "undefined" && module.exports) module.exports = { connLabel: connLabel };
})();
