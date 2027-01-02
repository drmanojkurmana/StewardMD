import Foundation
import Capacitor

/**
 * On-device Whisper speech-to-text for MaiK Scribe "Clinical Dictation".
 * Exposed to JS as `Capacitor.Plugins.Whisper`.
 *
 * Audio is captured, resampled and transcribed ENTIRELY on the device (whisper.cpp + Metal);
 * nothing is uploaded. Only the ggml MODEL file is downloaded (once), from a StewardMD-hosted
 * mirror with a pinned SHA-256. Raw audio never touches disk and is released after each session.
 *
 * Methods (all return a Promise):
 *   isModelInstalled({ model })                         -> { installed, path?, bytes }
 *   downloadModel({ model, url, sha256 })               -> { path }        (+ whisperDownloadProgress events)
 *   deleteModel({ model })                              -> { ok }
 *   startTranscribe({ model, language?, initialPrompt?, silenceEndpointMs?, windowPad? }) -> { ok }  (+ whisperState)
 *     silenceEndpointMs > 0 auto-stops the turn once the speaker goes quiet that long (MaiK Ask).
 *   stopTranscribe()                                    -> { ok }         (+ whisperFinal / whisperError)
 *   flushTranscribe()                                   -> { ok }         (+ whisperFlush)
 *     CONTINUOUS CAPTURE: transcribe what has been captured so far WITHOUT stopping the mic.
 *   cancel()                                            -> { ok }
 *
 * Events (notifyListeners): whisperState {state}, whisperPartial {text}, whisperFinal {text},
 *   whisperFlush {text},
 *   whisperError {code, message}, whisperDownloadProgress {progress}.
 */
@objc(WhisperPlugin)
public class WhisperPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WhisperPlugin"
    public let jsName = "Whisper"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isModelInstalled", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "downloadModel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteModel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startTranscribe", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopTranscribe", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        // APPEND-ONLY: this list is positional. New methods go at the END, never in the middle.
        CAPPluginMethod(name: "flushTranscribe", returnType: CAPPluginReturnPromise),
        // Live voice (LiveVoiceEngine, iOS 26+): full duplex with echo cancelling and streaming recognition.
        CAPPluginMethod(name: "liveAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "liveStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "liveStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "livePlay", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "liveSay", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "liveHush", returnType: CAPPluginReturnPromise),
        // APPENDED for Endoscopy Clinical Reporting (positional: keep new methods last).
        CAPPluginMethod(name: "clockNow", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioInputs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "flushAtPause", returnType: CAPPluginReturnPromise)
    ]

    private let engine = WhisperEngine()
    private var downloader: ModelDownloader?          // strong ref while a download is in flight
    /// Models with a transfer in flight. Static so it survives the plugin object being recreated,
    /// and shared across calls - `downloader` above is a single slot and cannot serve as the guard.
    private static var inFlightModels = Set<String>()
    private var lastLanguage = "auto"
    private var lastPrompt = ""

    public override func load() {
        engine.onState = { [weak self] s in self?.notifyListeners("whisperState", data: ["state": s]) }
        engine.onPartial = { [weak self] t in self?.notifyListeners("whisperPartial", data: ["text": t]) }
        // Timing keys (only when the session asked for timing) ride alongside `text`; old callers
        // read `text` and ignore the rest.
        engine.onFinal = { [weak self] t, timing in
            var d: [String: Any] = timing; d["text"] = t
            self?.notifyListeners("whisperFinal", data: d)
        }
        engine.onFlush = { [weak self] t, timing in
            var d: [String: Any] = timing; d["text"] = t
            self?.notifyListeners("whisperFlush", data: d)
        }
        // End-of-speech (opt-in VAD): finish this turn exactly as an explicit stopTranscribe() would,
        // so the same language/prompt are used and whisperFinal is emitted on the normal path.
        engine.onEndpoint = { [weak self] in
            guard let self = self, self.engine.isRecording else { return }
            self.notifyListeners("whisperState", data: ["state": "endpoint"])
            self.engine.stopAndTranscribe(language: self.lastLanguage, initialPrompt: self.lastPrompt)
        }
        engine.onError = { [weak self] code, msg in
            self?.notifyListeners("whisperError", data: ["code": code.rawValue, "message": msg])
        }
    }

    // MARK: - Model management

    @objc func isModelInstalled(_ call: CAPPluginCall) {
        guard let model = call.getString("model") else { call.reject("Missing model", WhisperErr.badArguments.rawValue); return }
        let r = ModelStore.isInstalled(model)
        call.resolve(["installed": r.installed, "path": r.path as Any, "bytes": r.bytes])
    }

    @objc func downloadModel(_ call: CAPPluginCall) {
        guard let model = call.getString("model"),
              let urlStr = call.getString("url"), let url = URL(string: urlStr),
              let sha = call.getString("sha256"), !sha.isEmpty else {
            call.reject("Missing model/url/sha256", WhisperErr.badArguments.rawValue); return
        }
        // Already present & valid → resolve immediately.
        let existing = ModelStore.isInstalled(model)
        if existing.installed, let path = existing.path { call.resolve(["path": path]); return }

        // ONE transfer per model. Without this a second tap started a rival download AND clobbered
        // `self.downloader`, which is a single slot - so the first downloader lost its strong
        // reference while still writing the same staging file. Two writers, one file, progress
        // jumping between them: the duplicate-download bug reported for the voice models.
        // voice.js hides its Download button on tap, but renderModels() rebuilds the cards and
        // restores it mid-transfer, so the guard has to be here.
        if Self.inFlightModels.contains(model) {
            call.reject("already downloading", WhisperErr.modelDownloadFailed.rawValue); return
        }
        Self.inFlightModels.insert(model)

        let dl = ModelDownloader(
            model: model, expectedSha: sha,
            onProgress: { [weak self] p in self?.notifyListeners("whisperDownloadProgress", data: ["progress": p]) },
            completion: { [weak self] result in
                Self.inFlightModels.remove(model)
                self?.downloader = nil
                switch result {
                case .success(let path): call.resolve(["path": path])
                case .failure(let e): call.reject(e.detail.isEmpty ? e.code.rawValue : e.detail, e.code.rawValue)
                }
            })
        downloader = dl
        dl.start(url: url)
    }

    @objc func deleteModel(_ call: CAPPluginCall) {
        guard let model = call.getString("model") else { call.reject("Missing model", WhisperErr.badArguments.rawValue); return }
        engine.freeContext()          // don't keep a handle to a file we're deleting
        ModelStore.delete(model)
        call.resolve(["ok": true])
    }

    // MARK: - Transcription

    @objc func startTranscribe(_ call: CAPPluginCall) {
        guard let model = call.getString("model") else { call.reject("Missing model", WhisperErr.badArguments.rawValue); return }
        let installed = ModelStore.isInstalled(model)
        guard installed.installed, let path = installed.path else {
            call.reject("Model not installed", WhisperErr.modelMissing.rawValue); return
        }
        if engine.isRecording { call.reject("Already recording", WhisperErr.recordingFailure.rawValue); return }
        // The live engine holds the mic with echo cancellation on; two engines on one input abort the app.
        if #available(iOS 26.0, *), liveBox != nil {
            if Thread.isMainThread { live.stop() } else { DispatchQueue.main.sync { self.live.stop() } }
        }
        lastLanguage = call.getString("language") ?? "auto"
        lastPrompt = call.getString("initialPrompt") ?? ""
        engine.start(modelPath: path, silenceEndpointMs: call.getInt("silenceEndpointMs") ?? 0,
                     allowBluetooth: call.getBool("allowBluetooth") ?? false,
                     preferredInputUID: call.getString("inputUID"),
                     timing: call.getBool("timing") ?? false,
                     windowPad: call.getInt("windowPad") ?? 0)
        call.resolve(["ok": true])
    }

    @objc func stopTranscribe(_ call: CAPPluginCall) {
        // The final transcript arrives via the whisperFinal event, not this promise.
        engine.stopAndTranscribe(language: lastLanguage, initialPrompt: lastPrompt)
        call.resolve(["ok": true])
    }

    @objc func cancel(_ call: CAPPluginCall) {
        engine.cancel()
        call.resolve(["ok": true])
    }

    // APPENDED (registration is positional - keep new methods last).
    /// Continuous capture: transcribe the audio captured so far and keep the mic OPEN. The segment
    /// arrives as `whisperFlush {text}`; `whisperFinal` still fires once, on stopTranscribe().
    /// Same language/prompt as the running session, so a flushed segment decodes like a stopped one.
    @objc func flushTranscribe(_ call: CAPPluginCall) {
        engine.flushAndTranscribe(language: lastLanguage, initialPrompt: lastPrompt)
        call.resolve(["ok": true])
    }

    /// Like flushTranscribe, but only up to a pause, and only when there is one. Safe to call every second.
    @objc func flushAtPause(_ call: CAPPluginCall) {
        // Milliseconds in, 30 ms frames out. Kept sane whatever is sent: 1 s or more, and the longest piece above the shortest.
        let lo = min(PauseCut.hi - 33, max(33, ((call.getInt("minMs") ?? PauseCut.lo * 30) + 29) / 30))
        let hi = min(PauseCut.hi, max(lo + 33, (call.getInt("maxMs") ?? PauseCut.hi * 30) / 30))
        let pause = max(PauseCut.minPause, (call.getInt("pauseMs") ?? PauseCut.longPause * 30) / 30)
        engine.flushAtPause(language: lastLanguage, initialPrompt: lastPrompt, lo: lo, hi: hi, longPause: pause)
        call.resolve(["ok": true])
    }

    // MARK: - Live voice
    // Events: liveText {text, final}, liveState {state}, liveLevel {level}, liveError {code, message}.
    private var liveBox: AnyObject?
    @available(iOS 26.0, *)
    private var live: LiveVoiceEngine {
        if let l = liveBox as? LiveVoiceEngine { return l }
        let l = LiveVoiceEngine()
        l.onText = { [weak self] t, f in self?.notifyListeners("liveText", data: ["text": t, "final": f]) }
        l.onState = { [weak self] s in self?.notifyListeners("liveState", data: ["state": s]) }
        l.onLevel = { [weak self] v in self?.notifyListeners("liveLevel", data: ["level": v]) }
        l.onError = { [weak self] c, m in self?.notifyListeners("liveError", data: ["code": c, "message": m]) }
        liveBox = l
        return l
    }

    @objc func liveAvailable(_ call: CAPPluginCall) {
        if #available(iOS 26.0, *) { call.resolve(["available": LiveVoiceEngine.available]) } else { call.resolve(["available": false]) }
    }

    @objc func liveStart(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { call.reject("Needs iOS 26", "live-unavailable"); return }
        if engine.isRecording { engine.cancel() }      // one mic owner at a time
        let loc = call.getString("locale") ?? "en-IN"
        DispatchQueue.main.async { self.live.start(locale: loc); call.resolve(["ok": true]) }
    }

    @objc func liveStop(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { call.resolve(["ok": true]); return }
        DispatchQueue.main.async { if self.liveBox != nil { self.live.stop() }; call.resolve(["ok": true]) }
    }

    /// { pcm: base64 16-bit LE mono, sampleRate, rate } -> resolves when heard (or cut by liveHush).
    @objc func livePlay(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { call.reject("Needs iOS 26", "live-unavailable"); return }
        guard let b64 = call.getString("pcm"), let data = Data(base64Encoded: b64) else { call.reject("Missing pcm", "bad-arguments"); return }
        let sr = call.getDouble("sampleRate") ?? 24000, rate = Float(call.getDouble("rate") ?? 1)
        DispatchQueue.main.async { self.live.play(pcm16: data, sampleRate: sr, rate: rate) { call.resolve(["ok": true]) } }
    }

    /// { text, lang?, rate? } -> the system voice through the live engine; resolves when heard (or cut).
    @objc func liveSay(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { call.reject("Needs iOS 26", "live-unavailable"); return }
        let text = call.getString("text") ?? "", lang = call.getString("lang") ?? "en-IN", rate = Float(call.getDouble("rate") ?? 1)
        DispatchQueue.main.async { self.live.say(text: text, lang: lang, rate: rate) { call.resolve(["ok": true]) } }
    }

    @objc func liveHush(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { call.resolve(["ok": true]); return }
        DispatchQueue.main.async { if self.liveBox != nil { self.live.hush() }; call.resolve(["ok": true]) }
    }

    // MARK: - Endoscopy Clinical Reporting (appended)

    /// The uptime clock that whisperFinal / whisperFlush timing uses, in ms. JS reads it with its own
    /// clock before and after the call and keeps the reading only when the round trip was short.
    @objc func clockNow(_ call: CAPPluginCall) {
        call.resolve(["uptimeMs": ProcessInfo.processInfo.systemUptime * 1000.0, "clock": "uptime"])
    }

    /// { inputs: [{ uid, name, type, current }] } — microphones the system offers right now.
    @objc func audioInputs(_ call: CAPPluginCall) {
        call.resolve(["inputs": WhisperEngine.audioInputs()])
    }
}
