/* codeblue-voice.js: voice input during a live Code Blue.
 *
 * Why this exists: Code Blue had voice OUTPUT only (spoken prompts in
 * codeblue-audio.js). Nothing in codeblue-live.js ever called SMD_VOICE, so
 * speaking during CPR did nothing — there was no mic, no listener, no parser.
 * Mic/speech permissions and the native speech plugin were already in the
 * store builds (MaiK Scribe uses them); only this wiring was missing.
 *
 * How it works, without touching the live-code engine:
 * - A Mic button is added to the running code's status row (next to Sound).
 *   The row re-renders every tick, so a MutationObserver re-adds the button.
 * - Tap Mic, speak one command, it logs through the SAME tiles a finger taps
 *   (data-act clicks), so counts, undo toast, watch sync and the log all
 *   behave exactly as a manual tap. Nothing is logged by a second path.
 * - voice.js is lazy-loaded (its stub has openDialog only, no listen), so
 *   the first tap loads the voice module before listening.
 * - Spoken prompts + metronome are muted while listening so the app does
 *   not hear itself ("Epinephrine due" must never log epinephrine), then
 *   restored to exactly their previous mute state.
 * - Unrecognised speech is saved as a note, never guessed into a drug/shock.
 *   Every voice-logged event shows the normal Undo toast.
 *
 * Commands: "epinephrine/adrenaline given", "amiodarone", "lidocaine",
 * "shock delivered", "pause compressions", "resume compressions",
 * "rhythm check", "ROSC / pulse back", "note <anything>".
 */
(function (global) {
  "use strict";

  /* Pure parser — exported for tests. Returns {act, label} or null.
   * act is a data-act value already handled by codeblue-live.js, except
   * "note" which carries free text. Order matters: specific drugs and
   * ROSC before generic words; "resume" before "pause" is unnecessary
   * (disjoint), but "rhythm check" must beat a bare "check". */
  function parseCommand(raw) {
    var t = " " + String(raw || "").toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim() + " ";
    if (t.trim().length < 2) return null;
    var note = t.match(/^\s*note\s+(.+?)\s*$/);
    if (note) return { act: "note", label: note[1].slice(0, 280) };
    if (/\b(epinephrine|adrenaline|epi)\b/.test(t)) return { act: "tile-epi", label: "Epinephrine" };
    if (/\b(amiodarone|amio)\b/.test(t)) return { act: "drug-amio", label: "Amiodarone" };
    if (/\b(lidocaine|lignocaine|lido)\b/.test(t)) return { act: "drug-lido", label: "Lidocaine" };
    if (/\b(rosc|pulse (is )?back|return of spontaneous circulation)\b/.test(t)) return { act: "tile-rosc", label: "ROSC" };
    if (/\b(shock|defibrillat\w*|defib)\b/.test(t)) return { act: "tile-shock", label: "Shock delivered" };
    if (/\b(resume|restart|continue) (compressions|cpr)?\b/.test(t) && /\b(compressions|cpr|resume|restart)\b/.test(t) && !/\bpause\b/.test(t)) return { act: "tile-pause", label: "Compressions resumed", onlyIfPaused: true };
    if (/\b(pause|hold|stop) (compressions|cpr)\b/.test(t) || /^\s*pause\s*$/.test(t)) return { act: "tile-pause", label: "Pause started", onlyIfRunning: true };
    if (/\brhythm\b/.test(t)) return { act: "tile-rhythm", label: "Rhythm check" };
    return null;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { parseCommand: parseCommand };
  }
  if (typeof document === "undefined") return;

  var listening = false;
  var handle = null;
  var savedMutes = null;
  var statusEl = null;

  var MIC_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';

  function liveRoot() {
    /* The live screen root carries .on while open; status row exists in
     * idle too, so require the End button (running only). */
    var rows = document.querySelectorAll(".cbl-status");
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].querySelector('[data-act="end"]')) return rows[i];
    }
    return null;
  }

  function showStatus(msg) {
    var row = liveRoot();
    if (!row) return;
    if (!statusEl || !document.contains(statusEl)) {
      statusEl = document.createElement("div");
      statusEl.className = "cbl-voicestatus";
      statusEl.setAttribute("role", "status");
      statusEl.style.cssText = "position:absolute;left:12px;right:12px;top:56px;z-index:60;" +
        "background:#111c44;color:#fff;border-radius:12px;padding:10px 14px;" +
        "font:500 14px/1.35 Inter,Helvetica,Arial,sans-serif;text-align:center;" +
        "box-shadow:0 8px 24px rgba(0,0,0,.28)";
      var host = row.parentElement || document.body;
      if (getComputedStyle(host).position === "static") host.style.position = "relative";
      host.appendChild(statusEl);
    }
    statusEl.textContent = msg;
    statusEl.style.display = msg ? "" : "none";
    if (msg && !listening) {
      setTimeout(function () { if (!listening && statusEl) statusEl.style.display = "none"; }, 4200);
    }
  }

  function paintButton() {
    var btn = document.getElementById("cblVoiceBtn");
    if (!btn) return;
    btn.setAttribute("aria-pressed", listening ? "true" : "false");
    btn.setAttribute("aria-label", listening ? "Stop voice input" : "Voice input: tap and speak a command");
    var lab = btn.querySelector("span");
    /* Only when it changes: this runs from the page observer, and writing the text is itself a page change. Writing it
       every time made the observer call itself without end and froze the whole app once a code was running. */
    var word = listening ? "Listening" : "Voice";
    if (lab && lab.textContent !== word) lab.textContent = word;
    btn.style.color = listening ? "#c62828" : "";
  }

  function ensureButton() {
    var row = liveRoot();
    if (!row || document.getElementById("cblVoiceBtn")) { paintButton(); return; }
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "cblVoiceBtn";
    btn.className = "cbl-iconbtn";
    btn.innerHTML = MIC_SVG + "<span>Voice</span>";
    btn.addEventListener("click", function (e) {
      e.preventDefault(); e.stopPropagation();
      toggle();
    });
    var sound = row.querySelector('[data-act="audio"]');
    if (sound) row.insertBefore(btn, sound); else row.appendChild(btn);
    paintButton();
  }

  function muteCues(on) {
    var A = global.CodeBlueAudio;
    if (!A || !A.mutes || !A.setMuted) return;
    try {
      if (on) {
        savedMutes = A.mutes();
        A.setMuted("voice", true);
        A.setMuted("metronome", true);
        if (A.cancelSpeech) A.cancelSpeech();
      } else if (savedMutes) {
        A.setMuted("voice", !!savedMutes.voice);
        A.setMuted("metronome", !!savedMutes.metronome);
        savedMutes = null;
      }
    } catch (e) { /* audio must never block voice input */ }
  }

  function clickAct(act) {
    var el = document.querySelector('[data-act="' + act + '"]');
    if (!el) return false;
    el.click();
    return true;
  }

  function isPaused() {
    /* Pause tile label flips while paused; the vent cue / clock state is
     * internal, so read the tile the user sees. */
    var el = document.querySelector('[data-act="tile-pause"],[data-act="tile-paused"]');
    return !!(el && /resume/i.test(el.textContent || ""));
  }

  function applyCommand(text) {
    var cmd = parseCommand(text);
    if (!cmd) {
      /* Never guess a drug or shock from unclear speech: keep the words. */
      if (String(text || "").trim()) {
        if (clickAct("tile-note")) {
          setTimeout(function () {
            var inp = document.querySelector("#cblNoteIn");
            if (inp) { inp.value = String(text).trim().slice(0, 280); clickAct("note-add"); }
          }, 60);
        }
        showStatus("Heard: “" + String(text).trim().slice(0, 80) + "” — saved as a note. Say e.g. “epinephrine given”.");
      } else {
        showStatus("Did not hear that. Tap Voice and speak again.");
      }
      return;
    }
    if (cmd.act === "note") {
      if (clickAct("tile-note")) {
        setTimeout(function () {
          var inp = document.querySelector("#cblNoteIn");
          if (inp) { inp.value = cmd.label; clickAct("note-add"); }
        }, 60);
      }
      showStatus("Note saved.");
      return;
    }
    if (cmd.onlyIfPaused && !isPaused()) { showStatus("Compressions are already running — nothing logged."); return; }
    if (cmd.onlyIfRunning && isPaused()) { showStatus("Already paused — nothing logged."); return; }
    if (clickAct(cmd.act)) {
      showStatus("Logged: " + cmd.label + " (Undo is on the toast).");
    } else {
      showStatus("That button is not on this screen — nothing logged.");
    }
  }

  function finish() {
    listening = false;
    handle = null;
    muteCues(false);
    paintButton();
  }

  function startListening() {
    var V = global.SMD_VOICE;
    if (!V || !V.listen) {
      showStatus("Voice input is not available on this device. Check microphone permission in Settings.");
      return;
    }
    listening = true;
    paintButton();
    muteCues(true);
    showStatus("Listening… say “epinephrine given”, “shock delivered”, “pause compressions”…");
    var done = false;
    function onFinal(t) { if (done) return; done = true; finish(); applyCommand(t); }
    function onError() {
      if (done) return; done = true; finish();
      showStatus("Voice input stopped. Check microphone permission, then tap Voice again.");
    }
    try {
      handle = V.listen({
        language: "en",
        noCloud: true,
        onPartial: function (t) { if (t) showStatus("Listening… “" + String(t).slice(0, 80) + "”"); },
        onFinal: onFinal,
        onError: onError
      }) || null;
    } catch (e) { onError(); }
  }

  function toggle() {
    if (listening) {
      try { if (handle && handle.stop) handle.stop(); else if (global.SMD_VOICE && SMD_VOICE.stop) SMD_VOICE.stop(); } catch (e) {}
      /* onFinal/onError finishes; guard if neither fires. */
      setTimeout(function () { if (listening) { finish(); showStatus("Voice input stopped."); } }, 2500);
      return;
    }
    var V = global.SMD_VOICE;
    if (V && V.listen) { startListening(); return; }
    /* Lazy stub: only openDialog exists until voice.js loads. Load it. */
    var LB = global.SMD_LAZY_BOOT;
    if (LB && LB.load) {
      showStatus("Loading voice input…");
      LB.load("voice").then(function () { startListening(); }, function () {
        showStatus("Voice input could not load. Check connection, then tap Voice again.");
      });
    } else {
      startListening(); /* shows the plain unavailable message */
    }
  }

  new MutationObserver(ensureButton).observe(document.documentElement, { childList: true, subtree: true });
  ensureButton();

  global.CodeBlueVoice = { parseCommand: parseCommand, toggle: toggle, _apply: applyCommand };
})(typeof window !== "undefined" ? window : this);
