/* accessory-shell.js: one full-screen frame for the accessory tools (window.SMD_ACC): counters, timers, calipers, charts.
 * A tool registers with SMD_ACC.add({ id, title:[en,hi], sub:[en,hi], icon, flag, render(ctx), act(name, el, ctx), mounted(ctx), closed(ctx) }).
 * ctx: { el, opts, t(en,hi), lang, esc, refresh(), close(), say(text) }. Buttons carry data-a="name". The frame gives the title, Back,
 * the language switch, the draft mark and the list of tools. Files of a tool load on its first open (FILES). Flags: accessory-flags.js. */
(function (G) {
  "use strict";
  var D = G.document, V = "acc1-cvp1", tools = {}, order = [], root = null, cur = null, ctx = null, stack = [], loaded = {};
  /* Tool id -> flag, title, line under it and the files it needs, so the list can show before any tool file is loaded. */
  var EYE = ["screen-scale.js", "eye-exam-core.js", "eye-exam.js"];
  var LIST = [
    ["rr", "smd_watch_shift", ["Respiratory rate", "श्वसन दर"], ["Tap once for each breath", "हर सांस पर एक टैप"], ["shift-core.js", "shift-tools.js"]],
    ["nhr", "smd_watch_shift", ["Newborn heart rate", "नवजात की हृदय गति"], ["Tap along to the stethoscope", "स्टेथोस्कोप के साथ टैप करें"], ["shift-core.js", "shift-tools.js"]],
    ["drip", "smd_watch_shift", ["Drip counter", "ड्रिप काउंटर"], ["Tap once for each drop", "हर बूंद पर एक टैप"], ["shift-core.js", "shift-tools.js"]],
    ["timers", "smd_watch_shift", ["Ward timers", "वार्ड टाइमर"], ["Up to 8, each with its own name", "8 तक, हर एक का अपना नाम"], ["shift-core.js", "shift-tools.js"]],
    ["pulse", "smd_watch_shift", ["Guess the pulse", "नाड़ी पहचानें"], ["Feel it, answer, then see the strip", "महसूस करें, जवाब दें, फिर स्ट्रिप देखें"], ["codeblue-ecg.js", "shift-core.js", "shift-tools.js"]],
    ["hands", "smd_watch_shift", ["Hand hygiene coach", "हाथ की सफाई"], ["WHO steps with a timer", "WHO के चरण, टाइमर के साथ"], ["shift-core.js", "shift-tools.js"]],
    ["notes", "smd_watch_shift", ["Watch notes", "Watch नोट"], ["Notes you spoke on the Watch, waiting for review", "Watch पर बोले नोट, जांच के लिए"], ["shift-core.js", "shift-tools.js"]],
    ["duty", "smd_duty_wrapped", ["Duty Wrapped", "ड्यूटी सार"], ["Your own steps and floors for one duty", "एक ड्यूटी के आपके कदम और मंज़िलें"], ["shift-core.js", "shift-tools.js"]],
    ["footvib", "smd_vibration_foot", ["Foot vibration (research)", "पैर में कंपन (शोध)"], ["Phone buzz, 128 Hz fork and 10 g monofilament", "फ़ोन का कंपन, 128 Hz फ़ोर्क और 10 g मोनोफ़िलामेंट"], ["foot-vibration.js"]],
    ["acuity", "smd_eye_exam", ["Distance acuity", "दूर की दृष्टि"], ["6/6 letters at their true size", "सही आकार के 6/6 अक्षर"], EYE],
    ["nearva", "smd_eye_exam", ["Near vision", "पास की दृष्टि"], ["At 33 or 40 cm", "33 या 40 cm पर"], EYE],
    ["colourdots", "smd_eye_exam", ["Colour dots", "रंग बिंदु"], ["Screening aid, not validated", "स्क्रीनिंग सहायक, प्रमाणित नहीं"], EYE],
    ["colourplates", "smd_eye_exam", ["Colour vision plates", "रंग दृष्टि प्लेटें"], ["14 original plates, screening only", "14 मूल प्लेटें, केवल स्क्रीनिंग"], ["colour-plates-tool.js"]],
    ["contrast", "smd_eye_exam", ["Letter contrast", "अक्षर कॉन्ट्रास्ट"], ["Falling grey at 1 m", "1 m पर घटता ग्रे"], EYE],
    ["pupil", "smd_pupil", ["Pupil light response (research)", "पुतली की प्रतिक्रिया (शोध)"], ["Size as a part of the iris", "iris के हिस्से के रूप में आकार"], EYE],
    ["burn", "smd_burn_paint", ["Burn chart", "बर्न चार्ट"], ["Paint the body, get the percent", "शरीर पर रंगें, प्रतिशत पाएं"], ["burn-core.js", "burn-paint.js"]],
    ["calipers", "smd_ecg_calipers", ["ECG calipers", "ECG कैलिपर"], ["Measure a photo in ms and mV", "फ़ोटो को ms और mV में मापें"], ["ecg-calipers.js"]],
    ["timemachine", "smd_time_machine", ["72-hour ICU timeline", "72 घंटे की ICU टाइमलाइन"], ["The patient open in ICU, hour by hour", "ICU में खुला मरीज, घंटे दर घंटे"], ["icu-timeline.js", "icu-timeline-ui.js"]],
    ["wound", "smd_wound_lidar", ["Wound area (research)", "घाव का क्षेत्रफल (शोध)"], ["iPhone Pro depth sensor", "iPhone Pro का गहराई सेंसर"], ["wound-lidar.js"]],
    ["alarm", "smd_alarm_listen", ["Alarm sounds (research)", "अलार्म की आवाज़ (शोध)"], ["Record and name equipment alarms", "उपकरण के अलार्म रिकॉर्ड करें और पहचानें"], ["alarm-listen.js"]],
    ["glasses", "smd_glasses", ["Glasses photo (research)", "चश्मे की फ़ोटो (शोध)"], ["Monitor photo, checked, then spoken", "मॉनिटर की फ़ोटो, जांच, फिर आवाज़"], ["glasses-monitor.js"]]
  ];
  function flag(k) { return !!(G.SMD_ACC_FLAGS && G.SMD_ACC_FLAGS.on(k)); }
  function meta(id) { for (var i = 0; i < LIST.length; i++) if (LIST[i][0] === id) return LIST[i]; return null; }
  function lang() { try { return G.localStorage.getItem("smd_acc_lang") === "hi" ? "hi" : "en"; } catch (e) { return "en"; } }
  function t(en, hi) { return Array.isArray(en) ? t(en[0], en[1]) : lang() === "hi" && hi ? hi : en; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function js(src) {
    if (loaded[src]) return loaded[src];
    loaded[src] = new Promise(function (res, rej) {
      var s = D.createElement("script"); s.src = "/" + src + "?v=" + V; s.async = false; s.onload = function () { res(); };
      s.onerror = function () { loaded[src] = null; rej(new Error(src)); }; D.head.appendChild(s);
    });
    return loaded[src];
  }
  function css() { if (D.querySelector("link[data-acc]")) return; var l = D.createElement("link"); l.rel = "stylesheet"; l.href = "/accessory-shell.css?v=" + V; l.setAttribute("data-acc", "1"); D.head.appendChild(l); }
  function add(tool) { if (!tools[tool.id]) order.push(tool.id); tools[tool.id] = tool; }
  function load(id) {
    if (tools[id]) return Promise.resolve(tools[id]);
    var m = meta(id); if (!m) return Promise.reject(new Error("unknown " + id));
    return Promise.all(m[4].map(function (f) { return (/codeblue-ecg/.test(f) && G.CodeBlueECG) || (f === "icu-timeline.js" && G.ICU_TIMELINE) ? null : js(f); })).then(function () { if (!tools[id]) throw new Error("no tool " + id); return tools[id]; });
  }
  function frame() {
    css();
    if (!root) {
      root = D.createElement("div"); root.id = "smdAcc"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true");
      root.innerHTML = '<div class="acc-head"><button type="button" class="acc-back" data-acc="back"></button><h2></h2><button type="button" class="acc-lang" data-acc="lang"></button></div><div class="acc-body"></div><div class="acc-live" role="status" aria-live="polite"></div>';
      root.addEventListener("click", onClick); D.body.appendChild(root); D.addEventListener("keydown", onKey);
    }
  }
  function onKey(e) { if (e.key === "Escape" && root) { e.preventDefault(); back(); } }
  function head(title) {
    var hi = lang() === "hi"; root.querySelector("h2").textContent = title; root.setAttribute("aria-label", title);
    var b = root.querySelector(".acc-back"), l = root.querySelector(".acc-lang");
    b.textContent = "‹"; b.setAttribute("aria-label", t("Back", "वापस")); l.textContent = hi ? "EN" : "हिं"; l.setAttribute("aria-label", hi ? "English" : "Hindi"); root.lang = hi ? "hi" : "en";
  }
  function paint() {
    if (!root) return;
    var body = root.querySelector(".acc-body");
    if (!cur) {
      head(t("Bedside tools", "बेडसाइड टूल"));
      body.innerHTML = '<div class="acc-list">' + LIST.filter(function (m) { return flag(m[1]); }).map(function (m) {
        return '<button type="button" class="acc-row" data-open="' + m[0] + '"><b>' + esc(t(m[2])) + "</b><span>" + esc(t(m[3])) + "</span></button>";
      }).join("") + "</div>"; return;
    }
    head(t(cur.title)); body.innerHTML = cur.render(ctx) + (cur.draft === false ? "" : '<p class="acc-draft">' + t("Draft. Not yet checked by a specialist.", "ड्राफ़्ट। विशेषज्ञ ने अभी जांचा नहीं है।") + "</p>");
    if (cur.mounted) cur.mounted(ctx);
  }
  function show(tool, opts) {
    frame(); if (cur && cur.closed) cur.closed(ctx);
    cur = tool; ctx = { el: root.querySelector(".acc-body"), opts: opts || {}, t: t, esc: esc, get lang() { return lang(); }, refresh: paint, close: close, say: function (x) { var n = root && root.querySelector(".acc-live"); if (n) n.textContent = x; } };
    paint(); root.querySelector(".acc-body").scrollTop = 0;
  }
  /* open() shows the list; open("rr", opts) a tool. opts.direct (default) closes the frame on Back instead of showing the list. */
  function open(id, opts) {
    if (!id) { frame(); if (cur && cur.closed) cur.closed(ctx); cur = null; stack = []; paint(); return true; }
    var m = meta(id); if (!m || !flag(m[1])) return false;
    var fromList = !!(root && !cur);
    load(id).then(function (tool) { stack = fromList ? ["list"] : []; show(tool, opts); }, function () { if (G.toast) G.toast(t("Could not load. Try again.", "लोड नहीं हुआ। फिर कोशिश करें।")); });
    return true;
  }
  function close() { if (!root) return; if (cur && cur.closed) cur.closed(ctx); cur = null; ctx = null; root.remove(); root = null; D.removeEventListener("keydown", onKey); }
  function back() { if (!root) return false; if (cur && cur.back && cur.back(ctx)) return true; if (cur && stack.length) { if (cur.closed) cur.closed(ctx); cur = null; stack = []; paint(); return true; } close(); return true; }
  function onClick(e) {
    var o = e.target.closest ? e.target.closest("[data-open],[data-a],[data-acc]") : null; if (!o) return;
    var s = o.getAttribute("data-acc");
    if (s === "back") { back(); return; }
    if (s === "lang") { try { G.localStorage.setItem("smd_acc_lang", lang() === "hi" ? "en" : "hi"); } catch (x) {} paint(); return; }
    if (o.hasAttribute("data-open")) { open(o.getAttribute("data-open")); return; }
    if (cur && cur.act) cur.act(o.getAttribute("data-a"), o, ctx, e);
  }
  function enabled() { return LIST.some(function (m) { return flag(m[1]); }); }
  /* A buzz on the phone: the app's haptics when there, else the browser's, else nothing. */
  function buzz(kind) { try { var N = G.Capacitor && G.Capacitor.isNativePlatform && G.Capacitor.isNativePlatform(); if (N && G.SMD_HAPTICS) { G.SMD_HAPTICS[kind || "tap"](); return true; } if (G.navigator.vibrate) return G.navigator.vibrate(kind === "heavy" ? 60 : 25); } catch (e) {} return false; }
  /* A small encrypted store on this phone, per account, with the app's clinic-crypto.js (the same way Psychē keeps its list). It fails
     closed: with no WebCrypto nothing is written. The key sits beside the data, so it protects a backup, not an unlocked phone. */
  function uid() { try { var a = JSON.parse(G.localStorage.getItem("stewardmd_account") || "null"); return (a && (a.uid || a.email)) || "guest"; } catch (e) { return "guest"; } }
  function vault(name) {
    function box() {
      var C = G.SMD_CLINIC_CRYPTO, k = "smd_acc_k_" + uid(), sec = G.localStorage.getItem(k), salt = G.localStorage.getItem(k + "_s");
      if (!C || !G.crypto || !G.crypto.subtle) throw new Error("no crypto");
      if (!sec) { var a = G.crypto.getRandomValues(new Uint8Array(32)); sec = ""; for (var i = 0; i < 32; i++) sec += ("0" + a[i].toString(16)).slice(-2); G.localStorage.setItem(k, sec); }
      if (!salt) { salt = C.newSalt(); G.localStorage.setItem(k + "_s", salt); }
      return C.create(sec, salt);
    }
    var bad = false, key = function () { return "smd_acc_" + name + "_" + uid(); };
    return {
      get: function () { try { var raw = G.localStorage.getItem(key()); return raw ? Promise.resolve(box().decrypt(JSON.parse(raw))).then(function (v) { return typeof v === "string" ? JSON.parse(v) : v; }).then(null, function () { bad = true; return null; }) : Promise.resolve(null); } catch (e) { bad = true; return Promise.resolve(null); } },
      /* An unreadable store is never overwritten. */
      set: function (v) { if (bad) return Promise.resolve(false); try { return Promise.resolve(box().encrypt(JSON.stringify(v))).then(function (c) { G.localStorage.setItem(key(), JSON.stringify(c)); return true; }).then(null, function () { return false; }); } catch (e) { return Promise.resolve(false); } },
      clear: function () { try { G.localStorage.removeItem(key()); bad = false; } catch (e) {} }
    };
  }
  /* Save or share a file the doctor asked for: the phone's share sheet in the app, a download in a browser. */
  function share(blob, name) {
    var N = G.SMD_NATIVE, P = G.Capacitor && G.Capacitor.Plugins, fs = P && P.Filesystem;
    if (!(G.SMD_IS_NATIVE && fs && N && N.share)) { var a = D.createElement("a"), u = G.URL.createObjectURL(blob); a.href = u; a.download = name; a.click(); setTimeout(function () { G.URL.revokeObjectURL(u); }, 5000); return Promise.resolve(true); }
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(",")[1]); }; r.onerror = rej; r.readAsDataURL(blob); })
      .then(function (d) { return fs.writeFile({ path: "acc-out/" + name, data: d, directory: "CACHE", recursive: true }); })
      .then(function (r) { return N.share({ title: name, files: [r.uri], dialogTitle: "Share" }); }).then(function () { return true; }, function () { return false; });
  }
  /* adds text to the open MaiK Scribe notes box, as if typed; false when none is open. Nothing is filed until the doctor saves there. */
  function toScribe(text) { var b = D.getElementById("oeNotesEdit"); if (!b) return false; b.value = (b.value ? b.value.replace(/\s+$/, "") + "\n" : "") + text; b.dispatchEvent(new Event("input", { bubbles: true })); return true; }
  G.SMD_ACC = { toScribe: toScribe, vault: vault, share: share, add: add, open: open, close: close, back: back, isOpen: function () { return !!root; }, current: function () { return cur ? cur.id : null; }, enabled: enabled, LIST: LIST, load: load, js: js, t: t, esc: esc, lang: lang, flag: flag, buzz: buzz, V: V, _ctx: function () { return ctx; } };
})(window);
