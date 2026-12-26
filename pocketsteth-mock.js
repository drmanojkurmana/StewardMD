/* pocketsteth-mock.js - Test-only mock implementing the PocketSteth Capacitor plugin contract.
 * Never bundled into www/ (excluded in scripts/build-www.sh).
 * Loaded by test/pocketsteth.test.mjs and injected into headless browser by test/run-pocketsteth-ui.mjs. */
(function (G) {
  "use strict";

  function makeSyntheticWave(points, seed) {
    var min = [], max = [], i, t, phase, env, v;
    var s = seed || 1;
    for (i = 0; i < points; i++) {
      t = i / points;
      phase = ((t * 16 + s * 0.13) % 1);
      // Simple synthetic pulse envelope for display testing only.
      env = Math.exp(-Math.pow((phase - 0.15) * 18, 2)) * 0.65 +
            Math.exp(-Math.pow((phase - 0.42) * 20, 2)) * 0.42 +
            0.03;
      v = env * (0.75 + 0.25 * Math.sin(i * 0.9 + s));
      min.push(Number((-v).toFixed(4)));
      max.push(Number((v).toFixed(4)));
    }
    return { min: min, max: max };
  }

  function rejectCode(code, message) {
    var e = new Error(message || code);
    e.code = code;
    return Promise.reject(e);
  }

  function createMock(opts) {
    opts = opts || {};
    var listeners = {};
    var calls = [];
    var running = false;
    var runTimer = null;
    var statsTimer = null;
    var runSec = 0;
    var activeRun = null;
    var pbTimer = null;
    var pbState = { id: null, positionSec: 0, playing: false, rate: 1, loop: false, dur: 20 };

    var cfg = {
      permission: opts.permission !== undefined ? opts.permission : true,
      model: opts.model || "Test Phone (Mock)",
      os: opts.os || "iOS 19.0",
      inputLatencyMs: Object.prototype.hasOwnProperty.call(opts, "inputLatencyMs") ? opts.inputLatencyMs : 12,
      outputLatencyMs: Object.prototype.hasOwnProperty.call(opts, "outputLatencyMs") ? opts.outputLatencyMs : 18,
      pipelineMs: Object.prototype.hasOwnProperty.call(opts, "pipelineMs") ? opts.pipelineMs : 32,
      activeInput: Object.prototype.hasOwnProperty.call(opts, "activeInput") ? opts.activeInput : null,
      activeInputBuiltin: Object.prototype.hasOwnProperty.call(opts, "activeInputBuiltin") ? opts.activeInputBuiltin : true,
      limiting: !!opts.limiting,
      startDelayMs: opts.startDelayMs || 0,
      failStartCode: opts.failStartCode || null,
      failDeleteIds: (opts.failDeleteIds || []).slice(),
      qualityState: opts.qualityState || "good",
      qualityScore: opts.qualityScore != null ? opts.qualityScore : 0.86,
      rawPeakBase: opts.rawPeakBase != null ? opts.rawPeakBase : 0.22,
      autoEmit: opts.autoEmit !== false,
      inputs: opts.inputs || [
        { id: "mic-bottom", name: "Bottom microphone", edge: "bottom", kind: "builtin" },
        { id: "mic-front", name: "Front microphone", edge: "front", kind: "builtin" },
        { id: "mic-back", name: "Back microphone", edge: "back", kind: "builtin" }
      ],
      sources: opts.sources || [
        { id: "measurement", supported: true },
        { id: "unprocessed", supported: false },
        { id: "voice_recognition", supported: false },
        { id: "default", supported: false }
      ],
      output: opts.output || { name: "AirPods Pro", type: "bluetooth", canMonitor: true }
    };

    var recordings = (opts.recordings || [
      {
        id: "rec-1",
        createdAt: "2026-12-25T09:10:00.000Z",
        durationSec: 20,
        sampleRate: 48000,
        bits: 24,
        model: cfg.model,
        os: cfg.os,
        input: "mic-bottom",
        source: "measurement",
        filter: "bell",
        gainDb: 18,
        site: "mitral",
        posture: "supine",
        sessionId: "sess-a1b2c3",
        quality: "good",
        clippedPct: 0.0,
        appVersion: "0.0.1-mock",
        bytes: 2880044
      },
      {
        id: "rec-2",
        createdAt: "2026-12-25T09:12:00.000Z",
        durationSec: 20,
        sampleRate: 48000,
        bits: 24,
        model: cfg.model,
        os: cfg.os,
        input: "mic-bottom",
        source: "measurement",
        filter: "diaphragm",
        gainDb: 18,
        site: "aortic",
        posture: "sitting",
        sessionId: "sess-a1b2c3",
        quality: "weak",
        clippedPct: 0.0,
        appVersion: "0.0.1-mock",
        bytes: 2880044
      },
      {
        id: "rec-3",
        createdAt: "2026-12-24T15:30:00.000Z",
        durationSec: 18,
        sampleRate: 48000,
        bits: 24,
        model: cfg.model,
        os: cfg.os,
        input: "mic-front",
        source: "measurement",
        filter: "wide",
        gainDb: 12,
        site: "tricuspid",
        posture: "supine",
        sessionId: "sess-d4e5f6",
        quality: "good",
        clippedPct: 0.1,
        appVersion: "0.0.1-mock",
        bytes: 2592044
      }
    ]).slice();

    var seq = 4;

    function rec(name, arg) {
      calls.push({ name: name, arg: arg === undefined ? null : JSON.parse(JSON.stringify(arg)) });
    }

    function emit(ev, payload) {
      var list = listeners[ev] || [];
      for (var i = 0; i < list.length; i++) {
        try { list[i](payload); } catch (e) {}
      }
    }

    function clearRunTimers() {
      if (runTimer) { clearInterval(runTimer); runTimer = null; }
      if (statsTimer) { clearInterval(statsTimer); statsTimer = null; }
    }

    function buildRecording(run, durSec) {
      var meta = (run && run.meta) || {};
      return {
        id: run.recordingId,
        createdAt: new Date().toISOString(),
        durationSec: Number(durSec.toFixed(1)),
        sampleRate: 48000,
        bits: 24,
        model: cfg.model,
        os: cfg.os,
        input: run.inputId || cfg.inputs[0].id,
        source: run.source || "measurement",
        filter: run.filter || "bell",
        gainDb: typeof run.gainDb === "number" ? run.gainDb : 0,
        site: meta.site || "mitral",
        posture: meta.posture || "supine",
        sessionId: meta.sessionId || "sess-mock",
        quality: cfg.qualityState,
        clippedPct: cfg.qualityState === "clipping" ? 3.2 : 0.0,
        appVersion: "0.0.1-mock",
        bytes: Math.round(Math.max(1, durSec) * 48000 * 3)
      };
    }

    var plugin = {
      listInputs: function () {
        rec("listInputs");
        var builtin = cfg.inputs.filter(function (x) { return x && x.kind === "builtin"; });
        return Promise.resolve({
          inputs: JSON.parse(JSON.stringify(builtin)),
          sources: JSON.parse(JSON.stringify(cfg.sources)),
          model: cfg.model,
          os: cfg.os
        });
      },
      prepareOutput: function () {
        rec("prepareOutput");
        if (cfg.idleEarphones) cfg.output = cfg.idleEarphones; // connected, but only visible once claimed
        return Promise.resolve(JSON.parse(JSON.stringify(cfg.output)));
      },
      releaseOutput: function () { rec("releaseOutput"); return Promise.resolve(); },
      showOutputPicker: function () { rec("showOutputPicker"); return Promise.resolve(); },
      getOutput: function () {
        rec("getOutput");
        return Promise.resolve(JSON.parse(JSON.stringify(cfg.output)));
      },
      requestPermission: function () {
        rec("requestPermission");
        return Promise.resolve({ granted: !!cfg.permission });
      },
      start: function (args) {
        rec("start", args);
        if (!cfg.permission) return rejectCode("NO_PERMISSION", "Microphone permission denied");
        if (cfg.failStartCode) return rejectCode(cfg.failStartCode, "Mock error: " + cfg.failStartCode);
        if (args.mode === "live" && !cfg.output.canMonitor) return rejectCode("NO_HEADPHONES", "Connect headphones for live listening");
        if (running) return rejectCode("BUSY", "Already running");
        function finishStart() {
          running = true;
          runSec = 0;
          var isRecord = args.mode === "record";
          var id = isRecord ? "rec-" + (seq++) : null;
          var realInput = cfg.activeInput != null ? cfg.activeInput : (args.inputId || (cfg.inputs[0] && cfg.inputs[0].id) || "");
          var realBuiltin = cfg.activeInputBuiltin !== false;
          activeRun = {
            mode: args.mode,
            recordingId: id,
            inputId: args.inputId,
            activeInput: realInput,
            activeInputBuiltin: realBuiltin,
            source: args.source,
            filter: args.filter || "bell",
            gainDb: typeof args.gainDb === "number" ? args.gainDb : 0,
            maxSeconds: args.maxSeconds || 0,
            meta: args.meta || {},
            monitoring: args.mode === "live" || !!args.monitor,
            limiterHits: 0
          };
          if (cfg.autoEmit && typeof setInterval === "function") {
            var batchTick = 0;
            runTimer = setInterval(function () {
              if (!running) return;
              batchTick++;
              runSec += 0.05;
              var w = makeSyntheticWave(10, batchTick * 0.2);
              var peak = cfg.rawPeakBase + (batchTick % 7 === 0 ? 0.14 : 0);
              emit("trace", {
                t: Number(runSec.toFixed(2)),
                rate: 200,
                min: w.min,
                max: w.max,
                rawPeak: Number(Math.min(1, peak).toFixed(3))
              });
              if (batchTick % 10 === 0) {
                emit("quality", { state: cfg.qualityState, score: cfg.qualityScore });
              }
              if (activeRun && activeRun.maxSeconds > 0 && runSec >= activeRun.maxSeconds) {
                var doneRec = activeRun.recordingId ? buildRecording(activeRun, activeRun.maxSeconds) : null;
                if (doneRec) recordings.unshift(doneRec);
                clearRunTimers();
                running = false;
                activeRun = null;
                emit("interrupted", { reason: "completed", recording: doneRec });
              }
            }, 50);
            statsTimer = setInterval(function () {
              if (!running) return;
              emit("stats", {
                seconds: Math.floor(runSec),
                underruns: 0,
                overruns: 0,
                ringFillMs: 42,
                delayDriftMs: 0.4,
                limiterHits: activeRun ? activeRun.limiterHits : 0,
                limiting: !!cfg.limiting,
                inputLatencyMs: typeof cfg.inputLatencyMs === "number" ? cfg.inputLatencyMs : null,
                outputLatencyMs: typeof cfg.outputLatencyMs === "number" ? cfg.outputLatencyMs : null,
                pipelineMs: typeof cfg.pipelineMs === "number" ? cfg.pipelineMs : null,
                activeInput: activeRun ? activeRun.activeInput : "",
                activeInputBuiltin: activeRun ? activeRun.activeInputBuiltin : true,
                activeOutput: cfg.output.name
              });
            }, 1000);
          }
          return {
            running: true,
            recordingId: id,
            sampleRate: 48000,
            inputLatencyMs: typeof cfg.inputLatencyMs === "number" ? cfg.inputLatencyMs : null,
            outputLatencyMs: typeof cfg.outputLatencyMs === "number" ? cfg.outputLatencyMs : null,
            pipelineMs: typeof cfg.pipelineMs === "number" ? cfg.pipelineMs : null,
            activeInput: realInput,
            activeInputBuiltin: realBuiltin,
            monitoring: activeRun.monitoring
          };
        }
        if (cfg.startDelayMs > 0) {
          return new Promise(function (resolve) {
            setTimeout(function () { resolve(finishStart()); }, cfg.startDelayMs);
          });
        }
        return Promise.resolve(finishStart());
      },
      stop: function () {
        rec("stop");
        clearRunTimers();
        var saved = null;
        if (running && activeRun && activeRun.recordingId) {
          saved = buildRecording(activeRun, Math.max(0.5, runSec || 6));
          recordings.unshift(saved);
        }
        running = false;
        activeRun = null;
        return Promise.resolve({ recording: saved });
      },
      setFilter: function (args) {
        rec("setFilter", args);
        if (activeRun && args && args.filter) activeRun.filter = args.filter;
        return Promise.resolve({ filter: args && args.filter });
      },
      setGain: function (args) {
        rec("setGain", args);
        if (activeRun && args && typeof args.gainDb === "number") activeRun.gainDb = args.gainDb;
        return Promise.resolve({ gainDb: args && args.gainDb });
      },
      listRecordings: function () {
        rec("listRecordings");
        return Promise.resolve({ recordings: JSON.parse(JSON.stringify(recordings)) });
      },
      getTrace: function (args) {
        rec("getTrace", args);
        var pts = Math.max(60, Math.min(2000, (args && args.points) || 320));
        var seed = args && args.filter === "raw" ? 2.1 : args && args.filter === "diaphragm" ? 3.4 : args && args.filter === "wide" ? 4.7 : 1.0;
        var w = makeSyntheticWave(pts, seed);
        var r = null;
        for (var i = 0; i < recordings.length; i++) {
          if (recordings[i].id === (args && args.id)) { r = recordings[i]; break; }
        }
        return Promise.resolve({ min: w.min, max: w.max, durationSec: r ? r.durationSec : 20 });
      },
      getSamples: function (args) {
        rec("getSamples", args);
        var sr = 48000, dur = 12, n = sr * dur, i;
        var bytes = new Uint8Array(n * 2);
        for (i = 0; i < n; i++) {
          var t = i / sr;
          var beat = Math.exp(-Math.pow((t % 0.85) - 0.1, 2) / 0.002);
          var v = Math.round(12000 * beat * Math.sin(2 * Math.PI * 55 * t));
          bytes[i * 2] = v & 0xff;
          bytes[i * 2 + 1] = (v >> 8) & 0xff;
        }
        var bin = "", CH = 0x8000;
        for (i = 0; i < bytes.length; i += CH) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
        }
        var b64 = (typeof btoa !== "undefined") ? btoa(bin)
          : Buffer.from(bytes).toString("base64");
        return Promise.resolve({
          sampleRate: sr, encoding: "int16-base64", durationSec: dur, data: b64
        });
      },
      play: function (args) {
        rec("play", args);
        if (pbTimer) { clearInterval(pbTimer); pbTimer = null; }
        var r = null;
        for (var i = 0; i < recordings.length; i++) {
          if (recordings[i].id === (args && args.id)) { r = recordings[i]; break; }
        }
        pbState = {
          id: args && args.id,
          positionSec: (args && args.fromSec) || 0,
          playing: true,
          rate: (args && args.rate) || 1,
          loop: !!(args && args.loop),
          dur: r ? r.durationSec : 20
        };
        emit("playback", { id: pbState.id, positionSec: pbState.positionSec, playing: true });
        if (cfg.autoEmit && typeof setInterval === "function") {
          pbTimer = setInterval(function () {
            if (!pbState.playing) return;
            pbState.positionSec += 0.1 * pbState.rate;
            if (pbState.positionSec >= pbState.dur) {
              if (pbState.loop) pbState.positionSec = 0;
              else {
                pbState.positionSec = pbState.dur;
                pbState.playing = false;
                clearInterval(pbTimer); pbTimer = null;
              }
            }
            emit("playback", { id: pbState.id, positionSec: Number(pbState.positionSec.toFixed(2)), playing: pbState.playing });
          }, 100);
        }
        return Promise.resolve({ playing: true });
      },
      stopPlayback: function () {
        rec("stopPlayback");
        if (pbTimer) { clearInterval(pbTimer); pbTimer = null; }
        if (pbState.playing) {
          pbState.playing = false;
          emit("playback", { id: pbState.id, positionSec: pbState.positionSec, playing: false });
        }
        return Promise.resolve({ playing: false });
      },
      share: function (args) {
        rec("share", args);
        return Promise.resolve({ shared: true });
      },
      deleteRecording: function (args) {
        rec("deleteRecording", args);
        var id = args && args.id;
        if (cfg.failDeleteIds && cfg.failDeleteIds.indexOf(id) >= 0) {
          return rejectCode("DELETE_FAILED", "Could not delete recording " + id);
        }
        recordings = recordings.filter(function (x) { return x.id !== id; });
        return Promise.resolve({ deleted: true });
      },
      addListener: function (ev, fn) {
        if (!listeners[ev]) listeners[ev] = [];
        listeners[ev].push(fn);
        return Promise.resolve({
          remove: function () {
            var arr = listeners[ev] || [];
            var i = arr.indexOf(fn);
            if (i >= 0) arr.splice(i, 1);
            return Promise.resolve();
          }
        });
      },
      // Test harness helpers (not part of native contract).
      _mock: {
        calls: calls,
        clearCalls: function () { calls.length = 0; },
        setConfig: function (patch) {
          for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) cfg[k] = patch[k];
        },
        setOutput: function (out) {
          cfg.output = out;
          emit("routeChanged", {
            output: out,
            activeInput: activeRun ? activeRun.activeInput : (cfg.activeInput != null ? cfg.activeInput : (cfg.inputs[0] && cfg.inputs[0].id) || ""),
            activeInputBuiltin: activeRun ? activeRun.activeInputBuiltin : (cfg.activeInputBuiltin !== false),
            monitoring: !!(activeRun && activeRun.monitoring)
          });
        },
        setRecordings: function (list) { recordings = list.slice(); },
        emit: emit,
        emitInterrupt: function (reason, errorCode) {
          clearRunTimers();
          var saved = null;
          if (running && activeRun && activeRun.recordingId) {
            saved = buildRecording(activeRun, Math.max(0.5, runSec || 5));
            recordings.unshift(saved);
          }
          running = false;
          activeRun = null;
          var payload = { reason: reason, recording: saved };
          if (errorCode) payload.error = errorCode;
          emit("interrupted", payload);
        },
        emitTrace: function (batch) { emit("trace", batch); },
        emitQuality: function (q) { emit("quality", q); },
        emitStats: function (st) { emit("stats", st); },
        destroy: function () {
          clearRunTimers();
          if (pbTimer) { clearInterval(pbTimer); pbTimer = null; }
        }
      }
    };

    return plugin;
  }

  var API = { createMock: createMock, makeSyntheticWave: makeSyntheticWave };
  if (typeof window !== "undefined") window.SMD_POCKETSTETH_MOCK = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
