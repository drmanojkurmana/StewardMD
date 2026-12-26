import Foundation
import AVFoundation
import WhisperObjC
import whisper   // whisper.cpp v1.9.1 prebuilt XCFramework (module `whisper`)

/// On-device Whisper capture + inference.
///
/// V1 is STOP-TO-TRANSCRIBE: capture a short utterance, then on stop run a single
/// `whisper_full()` over the whole 16 kHz mono buffer and emit the final text. No cloud, ever.
/// Raw audio lives only in `samples` and is released immediately after inference.
///
/// The whisper_context (~model) is loaded lazily and cached across sessions for the SAME model
/// (loading a ~60 MB model costs hundreds of ms); it is freed on model change / cancel-teardown /
/// deinit. AVAudioSession is a process-wide singleton, so we SAVE its category/mode/options before
/// recording and RESTORE them on stop — otherwise a later SFSpeech (Fast Dictation) session can
/// start in the wrong category and fail.
final class WhisperEngine {

    // Event sinks (wired by the plugin to notifyListeners). Called on arbitrary queues.
    var onState: ((String) -> Void)?
    var onPartial: ((String) -> Void)?
    /// Second argument: speech timing for this text (empty unless the session asked for timing).
    var onFinal: ((String, [String: Any]) -> Void)?
    /// A segment transcribed mid-recording by `flushAndTranscribe` (continuous capture). Distinct
    /// from `onFinal`: the mic is still open and more segments will follow.
    var onFlush: ((String, [String: Any]) -> Void)?
    var onError: ((WhisperErr, String) -> Void)?
    /// End-of-speech detected (opt-in, see `silenceEndpointMs`). The plugin turns this into the same
    /// stop-and-transcribe the JS "stop" would do. Fires at most once per recording.
    var onEndpoint: (() -> Void)?

    // MARK: - Endpointing (VAD)
    //
    // MaiK Ask used to keep the mic open for a fixed 14 s per question no matter how short the answer
    // was, which was most of the interview's wall-clock. When `silenceEndpointMs > 0` we watch the
    // captured frames and fire `onEndpoint` once the patient has clearly spoken and then gone quiet
    // for that long. OFF (0) by default, so the ambient Scribe's fixed 15 s chunking is unchanged.
    //
    // The threshold is MEASURED, not guessed. v1 used a hard-coded absolute floor (0.012) and failed
    // on device: a short "no" never counted as speech, so the silence countdown never started and the
    // turn ran to the hard cap. The session runs in `.measurement` mode, which disables input gain
    // processing, so absolute levels here are much lower than an AGC'd mic would produce - any fixed
    // number is a guess about a microphone and a room we cannot see.
    //
    // So: spend the first 0.4 s of each turn measuring the actual room noise, then require speech to
    // clear a multiple of THAT. Recalibrated per turn, so it tracks a ward round into a quiet office.
    // Fails safe: if it never fires, the hard cap still ends the turn (and the Done button always does).
    // ponytail: energy-only detector. Upgrade path if a noisy OPD hall defeats it is a real VAD
    // (WebRTC/Silero), not more constants.
    private var silenceEndpointMs: Int = 0
    private var vadSawSpeech = false
    private var vadFired = false
    private var vadLastVoiceAt: CFAbsoluteTime = 0
    private var vadNoiseFloor: Float = 0
    private var vadCalibSamples = 0
    private var vadCalibEnergy: Float = 0
    private var vadPeak: Float = 0                    // diagnostics: loudest frame seen this turn
    private let vadCalibSamplesNeeded = 6400          // 0.4 s @ 16 kHz
    private let vadSpeechFactor: Float = 2.5          // speech must exceed this * the measured floor
    private let vadAbsoluteFloor: Float = 0.0035      // ...and this, so a dead-silent room can't self-trigger
    private let vadFloorCap: Float = 0.02             // measured floor can never exceed this (see CLAMP below)

    private var ctx: OpaquePointer?
    private var loadedModelPath: String?
    // BUG-13: serialize access to `ctx` — inference runs on `work`, but loadModel/deleteModel/deinit
    // can free it from another thread. Without this, tapping again after a Scribe error (or a model
    // reload) frees the context while whisper_full is still running → use-after-free → crash to home.
    private let ctxLock = NSLock()

    private var engine = AVAudioEngine()   // rebuilt per capture: a cached input format goes stale after the live engine runs
    private var converter: AVAudioConverter?
    private var recording = false
    private var cancelled = false

    private var samples: [Float] = []
    private let sampleLock = NSLock()

    // MARK: - Speech timing (opt-in, Endoscopy Clinical Reporting)
    //
    // When a session starts with `timing: true`, every whisperFinal / whisperFlush carries WHEN the
    // speech in that chunk happened, on the device's monotonic uptime clock (ms, the same clock as
    // ProcessInfo.systemUptime and mach_absolute_time, so it does not jump when the wall clock is
    // changed). JS maps it to its own clock with `clockNow`. OFF by default: Scribe and MaiK Ask
    // decode exactly as before (no_timestamps stays true for them).
    // `sampleOrigin` is the uptime (s) of sample index 0 of this recording; `consumedSamples` counts
    // the samples already handed to earlier flushes, so chunk N's first sample is at
    // sampleOrigin + consumedSamples / 16000. Both are guarded by sampleLock.
    private var wantTiming = false

    /// > 0 only for a model trained for it: listen to the speech plus this many 20 ms steps instead of
    /// a full 30 s. An untrained model repeats itself or drops words with a short window.
    private var windowPad = 0
    /// whisper.cpp reads its audio memory in blocks of 256 steps, so round up. 1500 steps = 30 s.
    static func shortWindow(samples: Int, pad: Int) -> Int32 {
        pad > 0 ? Int32(min(1500, (samples / 320 + pad + 255) / 256 * 256)) : 0   // 0 = whisper's full window
    }
    private var allowBluetooth = false
    private var preferredInputUID: String?
    private var sampleOrigin: Double = -1
    private var consumedSamples = 0
    private var captureSerial = 0              // changes per recording; JS treats a change as a new epoch
    private let work = DispatchQueue(label: "in.stewardmd.whisper.infer", qos: .userInitiated)

    // Saved AVAudioSession state (restored on stop).
    private var savedCategory: AVAudioSession.Category?
    private var savedMode: AVAudioSession.Mode?
    private var savedOptions: AVAudioSession.CategoryOptions?

    var isRecording: Bool { recording }

    // MARK: - Model

    /// Loads (and caches) the model at `path`. Returns false on failure.
    @discardableResult
    func loadModel(path: String) -> Bool {
        if ctx != nil, loadedModelPath == path { return true }
        freeContext()
        guard FileManager.default.fileExists(atPath: path) else { return false }
        var cparams = whisper_context_default_params()
        cparams.use_gpu = true            // Metal on device; whisper.cpp falls back to CPU if unavailable
        ctx = whisper_init_from_file_with_params(path, cparams)
        loadedModelPath = ctx != nil ? path : nil
        return ctx != nil
    }

    func freeContext() {
        ctxLock.lock()                              // BUG-13: wait for any in-flight whisper_full
        if let c = ctx { whisper_free(c) }
        ctx = nil; loadedModelPath = nil
        ctxLock.unlock()
    }

    // MARK: - Capture

    /// Begin recording. `modelPath` must already be installed & verified.
    /// `silenceEndpointMs` > 0 enables end-of-speech auto-stop (see the VAD section above).
    /// `allowBluetooth` (opt-in) lets a Bluetooth headset microphone (AirPods and other hands-free
    /// headsets) be the input. Off by default because hands-free Bluetooth lowers playback quality
    /// for the whole phone while it is active. `preferredInputUID` picks one of `audioInputs()`.
    func start(modelPath: String, silenceEndpointMs: Int = 0, allowBluetooth: Bool = false,
               preferredInputUID: String? = nil, timing: Bool = false, windowPad: Int = 0) {
        guard !recording else { return }                       // duplicate-start guard
        cancelled = false
        self.allowBluetooth = allowBluetooth
        self.preferredInputUID = (preferredInputUID?.isEmpty ?? true) ? nil : preferredInputUID
        self.wantTiming = timing
        self.windowPad = windowPad
        self.silenceEndpointMs = max(0, silenceEndpointMs)
        vadSawSpeech = false; vadFired = false; vadNoiseFloor = 0
        vadCalibSamples = 0; vadCalibEnergy = 0; vadPeak = 0
        vadLastVoiceAt = CFAbsoluteTimeGetCurrent()

        let perm = AVAudioSession.sharedInstance().recordPermission
        if perm == .denied { onError?(.micPermissionDenied, ""); return }

        let begin = { [weak self] (granted: Bool) in
            guard let self = self else { return }
            guard granted else { self.onError?(.micPermissionDenied, ""); return }
            if !self.loadModel(path: modelPath) { self.onError?(.transcriptionFailure, "model load"); return }
            do {
                try self.startCapture()
                self.recording = true
                self.onState?("listening")
            } catch let e as WhisperError {
                self.teardownSession()
                self.onError?(e.code, e.detail)
            } catch {
                self.teardownSession()
                self.onError?(.recordingFailure, "start")
            }
        }

        if perm == .granted { begin(true) }
        else { AVAudioSession.sharedInstance().requestRecordPermission { g in DispatchQueue.main.async { begin(g) } } }
    }

    private func startCapture() throws {
        let session = AVAudioSession.sharedInstance()
        // SAVE current session state so Fast Dictation (SFSpeech) is unaffected afterwards.
        savedCategory = session.category
        savedMode = session.mode
        savedOptions = session.categoryOptions
        do {
            // Built-in mic by default. Bluetooth hands-free input only when the caller opts in: the
            // option was renamed across SDKs (allowBluetooth -> allowBluetoothHFP), so it is set by
            // its stable raw value 0x4, which both names share.
            var opts: AVAudioSession.CategoryOptions = [.duckOthers, .defaultToSpeaker]
            if allowBluetooth { opts.insert(AVAudioSession.CategoryOptions(rawValue: 0x4)) }
            try session.setCategory(.playAndRecord, mode: .measurement, options: opts)
            try session.setActive(true, options: [])
        } catch { throw WhisperError(.recordingFailure, "session") }
        // A chosen input that is no longer connected is not an error: the system route is used and
        // `inputName` in the timing payload says which microphone actually recorded.
        if let uid = preferredInputUID,
           let port = session.availableInputs?.first(where: { $0.uid == uid }) {
            try? session.setPreferredInput(port)
        }

        engine = AVAudioEngine()                                  // fresh: reads the current hardware format
        let input = engine.inputNode
        let inFormat = input.outputFormat(forBus: 0)             // must tap in the hardware format
        guard inFormat.sampleRate > 0, inFormat.channelCount > 0 else { throw WhisperError(.recordingFailure, "no input") }
        guard let target = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 16000, channels: 1, interleaved: false),
              let conv = AVAudioConverter(from: inFormat, to: target) else { throw WhisperError(.recordingFailure, "converter") }
        converter = conv

        sampleLock.lock()
        samples.removeAll(keepingCapacity: true)
        sampleOrigin = -1; consumedSamples = 0; captureSerial += 1
        sampleLock.unlock()

        var tapErr: NSError?
        let tapped = SMDCatch({ input.installTap(onBus: 0, bufferSize: 4096, format: inFormat) { [weak self] buffer, when in
            guard let self = self, let conv = self.converter else { return }
            let ratio = target.sampleRate / inFormat.sampleRate
            let cap = AVAudioFrameCount((Double(buffer.frameLength) * ratio).rounded(.up)) + 1024
            guard let out = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: cap) else { return }
            var supplied = false
            var err: NSError?
            let status = conv.convert(to: out, error: &err) { _, outStatus in
                if supplied { outStatus.pointee = .noDataNow; return nil }
                supplied = true; outStatus.pointee = .haveData; return buffer
            }
            guard status != .error, let ch = out.floatChannelData, out.frameLength > 0 else { return }
            let n = Int(out.frameLength)
            self.sampleLock.lock()
            if self.sampleOrigin < 0 {
                // Uptime of THIS buffer's first sample: the buffer's host time when the system gives
                // one (mach_absolute_time base, same as systemUptime), else "now minus its length".
                if when.isHostTimeValid {
                    self.sampleOrigin = AVAudioTime.seconds(forHostTime: when.hostTime)
                } else {
                    self.sampleOrigin = ProcessInfo.processInfo.systemUptime - Double(n) / 16000.0
                }
            }
            self.samples.append(contentsOf: UnsafeBufferPointer(start: ch[0], count: n))
            self.sampleLock.unlock()
            self.checkEndpoint(ch[0], n)
        } }, &tapErr)
        if !tapped { converter = nil; throw WhisperError(.recordingFailure, "tap: \(tapErr?.localizedDescription ?? "")") }

        engine.prepare()
        do { try engine.start() } catch { input.removeTap(onBus: 0); throw WhisperError(.recordingFailure, "engine") }
    }

    /// Frame-level end-of-speech detection. No-op unless `silenceEndpointMs > 0`.
    private func checkEndpoint(_ buf: UnsafeMutablePointer<Float>, _ n: Int) {
        guard silenceEndpointMs > 0, !vadFired, recording, n > 0 else { return }
        var sum: Float = 0
        for i in 0..<n { let v = buf[i]; sum += v * v }
        let rms = (sum / Float(n)).squareRoot()
        if rms > vadPeak { vadPeak = rms }
        let now = CFAbsoluteTimeGetCurrent()

        // Phase 1 - measure the room. Never end a turn while still calibrating.
        if vadCalibSamples < vadCalibSamplesNeeded {
            vadCalibSamples += n
            vadCalibEnergy += sum
            if vadCalibSamples >= vadCalibSamplesNeeded {
                // CLAMP: if the patient starts answering during the calibration window we would
                // measure speech as "the room" and then nothing could ever clear the threshold -
                // the exact deadlock this whole fix exists to remove. Cap it at a level no quiet
                // room reaches, so a fast answerer degrades to a slightly deaf detector, never a
                // dead one.
                vadNoiseFloor = min((vadCalibEnergy / Float(vadCalibSamples)).squareRoot(), vadFloorCap)
                NSLog("[SV-vad] floor=%.5f thresh=%.5f", vadNoiseFloor,
                      max(vadNoiseFloor * vadSpeechFactor, vadAbsoluteFloor))
            }
            vadLastVoiceAt = now
            return
        }

        // Phase 2 - detect.
        if rms > max(vadNoiseFloor * vadSpeechFactor, vadAbsoluteFloor) {
            vadSawSpeech = true
            vadLastVoiceAt = now
            return
        }
        // Only ever end a turn the patient actually started - silence before any speech is just a
        // slow starter, and cutting there would drop the answer entirely.
        guard vadSawSpeech else { return }
        if (now - vadLastVoiceAt) * 1000.0 >= Double(silenceEndpointMs) {
            vadFired = true
            NSLog("[SV-vad] endpoint peak=%.5f floor=%.5f", vadPeak, vadNoiseFloor)
            DispatchQueue.main.async { [weak self] in self?.onEndpoint?() }
        }
    }

    // MARK: - Stop / cancel

    /// Stop recording and transcribe the captured audio (async). Emits `whisperFinal`.
    func stopAndTranscribe(language: String, initialPrompt: String) {
        guard recording else { return }
        if silenceEndpointMs > 0 && !vadFired {
            NSLog("[SV-vad] NO endpoint: peak=%.5f floor=%.5f sawSpeech=%d", vadPeak, vadNoiseFloor, vadSawSpeech ? 1 : 0)
        }
        recording = false
        stopCapture()
        teardownSession()
        if cancelled { return }
        onState?("transcribing")

        work.async { [weak self] in
            guard let self = self else { return }
            self.sampleLock.lock()
            let audio = self.samples; self.samples.removeAll(keepingCapacity: false)
            let mark = ChunkMark(origin: self.sampleOrigin, first: self.consumedSamples, serial: self.captureSerial)
            self.consumedSamples += audio.count
            self.sampleLock.unlock()
            self.transcribe(audio: audio, language: language, initialPrompt: initialPrompt, mark: mark)
        }
    }

    /// CONTINUOUS CAPTURE: transcribe everything captured so far WITHOUT stopping the mic.
    /// Snapshots `samples`, clears them (so the next flush sees only new audio) and runs inference on
    /// the snapshot; the tap keeps appending in the meantime, so no audio is lost at the seam — which
    /// is the whole point (the JS stop/re-arm loop drops a few hundred ms per boundary).
    /// Emits `onFlush`; `onFinal` still fires exactly once, from stopAndTranscribe.
    /// `work` is serial, so overlapping flushes (and a stop landing on top of one) queue rather than
    /// running two whisper_full calls against the same context.
    func flushAndTranscribe(language: String, initialPrompt: String) {
        guard recording, !cancelled else { return }
        work.async { [weak self] in
            guard let self = self else { return }
            self.sampleLock.lock()
            let audio = self.samples; self.samples.removeAll(keepingCapacity: true)
            let mark = ChunkMark(origin: self.sampleOrigin, first: self.consumedSamples, serial: self.captureSerial)
            self.consumedSamples += audio.count
            self.sampleLock.unlock()
            self.transcribe(audio: audio, language: language, initialPrompt: initialPrompt, flush: true, mark: mark)
        }
    }

    /// CONTINUOUS CAPTURE, cut at a pause: hands over the sound up to the last good pause and keeps the rest, or does
    /// nothing yet (see PauseCut). The cut is made here, not on the worker, so asking every second never piles up.
    func flushAtPause(language: String, initialPrompt: String, lo: Int, hi: Int, longPause: Int) {
        guard recording, !cancelled else { return }
        sampleLock.lock()
        guard let c = PauseCut.find(samples, lo: lo, hi: hi, longPause: longPause) else { sampleLock.unlock(); return }
        let piece = Array(samples[c.from..<c.to])
        let mark = ChunkMark(origin: sampleOrigin, first: consumedSamples + c.from, serial: captureSerial)
        samples.removeFirst(c.cut)
        consumedSamples += c.cut
        sampleLock.unlock()
        guard !piece.isEmpty else { return }              // nobody spoke
        work.async { [weak self] in
            self?.transcribe(audio: piece, language: language, initialPrompt: initialPrompt, flush: true, mark: mark)
        }
    }

    /// Abort: stop capture, restore session, drop the buffer. No transcription, no final event.
    func cancel() {
        cancelled = true
        recording = false
        stopCapture()
        teardownSession()
        sampleLock.lock(); samples.removeAll(keepingCapacity: false); sampleLock.unlock()
        onState?("idle")
    }

    private func stopCapture() {
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        converter = nil
    }

    /// Deactivate our session and RESTORE the caller's saved category/mode/options.
    private func teardownSession() {
        let session = AVAudioSession.sharedInstance()
        try? session.setActive(false, options: [.notifyOthersOnDeactivation])
        if let c = savedCategory {
            try? session.setCategory(c, mode: savedMode ?? .default, options: savedOptions ?? [])
        }
        savedCategory = nil; savedMode = nil; savedOptions = nil
    }

    // MARK: - Inference

    /// Where a chunk sits in its recording (see the timing section).
    struct ChunkMark { let origin: Double; let first: Int; let serial: Int }

    /// The microphones the system offers now (built-in, wired headset, Bluetooth headset, USB).
    /// Bluetooth headsets appear only while a session allows Bluetooth, so the list can grow once
    /// recording starts with `allowBluetooth`. Names are device names, never anything about a patient.
    static func audioInputs() -> [[String: Any]] {
        let s = AVAudioSession.sharedInstance()
        let current = s.currentRoute.inputs.first?.uid
        return (s.availableInputs ?? []).map { p in
            ["uid": p.uid, "name": p.portName, "type": p.portType.rawValue, "current": p.uid == current]
        }
    }

    /// Energy-based speech span inside one chunk, in sample indexes. The floor is measured from the
    /// chunk itself (its quietest tenth), so it follows the room. nil when nothing clears it.
    private func speechSpan(_ audio: [Float]) -> (Int, Int)? {
        let frame = 320                                    // 20 ms
        let count = audio.count / frame
        guard count > 2 else { return nil }
        var rms = [Float](repeating: 0, count: count)
        audio.withUnsafeBufferPointer { b in
            for f in 0..<count {
                var sum: Float = 0
                let base = f * frame
                for i in 0..<frame { let v = b[base + i]; sum += v * v }
                rms[f] = (sum / Float(frame)).squareRoot()
            }
        }
        let sorted = rms.sorted()
        let floor = min(sorted[max(0, count / 10)], vadFloorCap)
        let thresh = max(floor * vadSpeechFactor, vadAbsoluteFloor)
        guard let a = rms.firstIndex(where: { $0 > thresh }),
              let z = rms.lastIndex(where: { $0 > thresh }) else { return nil }
        return (a * frame, (z + 1) * frame)
    }

    /// Timing payload for one chunk, or [:] when timing is off or the origin is unknown.
    /// segs: whisper segment times in 10 ms units relative to the chunk start.
    private func timingPayload(_ audio: [Float], _ mark: ChunkMark?, _ segs: [(Int64, Int64, String)]) -> [String: Any] {
        guard wantTiming, let m = mark, m.origin >= 0 else { return [:] }
        let chunkStartMs = (m.origin + Double(m.first) / 16000.0) * 1000.0
        var out: [String: Any] = [
            "clock": "uptime",
            "epoch": "uptime-\(m.serial)",
            "chunkStartMs": chunkStartMs,
            "chunkEndMs": chunkStartMs + Double(audio.count) / 16.0,
            "inputName": AVAudioSession.sharedInstance().currentRoute.inputs.first?.portName ?? ""
        ]
        if let span = speechSpan(audio) {
            out["speechStartMs"] = chunkStartMs + Double(span.0) / 16.0
            out["speechEndMs"] = chunkStartMs + Double(span.1) / 16.0
        }
        if !segs.isEmpty {
            out["segments"] = segs.map { s in
                ["t0Ms": chunkStartMs + Double(s.0) * 10.0, "t1Ms": chunkStartMs + Double(s.1) * 10.0, "text": s.2]
            }
        }
        return out
    }

    /// Decode bytes[a..<z] after moving both ends off UTF-8 continuation bytes, so a character
    /// split across two whisper segments lands whole in the later one instead of as U+FFFD.
    private static func decodeAligned(_ bytes: [UInt8], _ a: Int, _ z: Int) -> String {
        var s = a, e = z
        while s < bytes.count && s < e && (bytes[s] & 0xC0) == 0x80 { s += 1 }
        while e < bytes.count && (bytes[e] & 0xC0) == 0x80 { e += 1 }
        guard s < e else { return "" }
        return String(decoding: bytes[s..<e], as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func transcribe(audio: [Float], language: String, initialPrompt: String, flush: Bool = false, mark: ChunkMark? = nil) {
        let emit: ((String, [String: Any]) -> Void)? = flush ? onFlush : onFinal
        guard let ctx = ctx else { onError?(.transcriptionFailure, "no ctx"); return }
        if cancelled { return }
        // Too short to be meaningful (< ~0.2 s at 16 kHz) → empty final, not an error.
        if audio.count < 3200 { if !flush { onState?("done") }; emit?("", [:]); return }

        // Beam-search decoding — noticeably more accurate than greedy for accented (Indian) English
        // and medical terms; a little slower, which is fine for short stop-to-transcribe clips.
        // beam_size 5 is whisper.cpp's default; higher = marginally better but slower/more memory.
        var params = whisper_full_default_params(WHISPER_SAMPLING_BEAM_SEARCH)
        params.beam_search.beam_size = 5
        params.print_realtime = false
        params.print_progress = false
        params.print_timestamps = false
        // Segment timestamps only when the caller asked for timing; everyone else decodes as before.
        params.no_timestamps = !wantTiming
        params.translate = false
        params.no_context = true                 // one-shot dictation, don't carry prior context
        params.suppress_blank = windowPad <= 0  // a model trained for the short window may answer with nothing; others only do worse
        params.audio_ctx = WhisperEngine.shortWindow(samples: audio.count, pad: windowPad)
        // Normal Telugu, Tamil and Kannada look repetitive to whisper.cpp, which then decodes the block up to 5 more times.
        if ["te", "ta", "kn"].contains(language) { params.entropy_thold = 1.8; params.temperature_inc = 0.6 }  // defaults 2.4, 0.2
        params.n_threads = Int32(max(1, min(6, ProcessInfo.processInfo.activeProcessorCount - 1)))

        // `language` / `initial_prompt` are `const char *` that must stay valid across whisper_full.
        let langC = strdup(language.isEmpty ? "auto" : language)
        let promptC: UnsafeMutablePointer<CChar>? = initialPrompt.isEmpty ? nil : strdup(initialPrompt)
        defer { free(langC); if let p = promptC { free(p) } }
        params.language = UnsafePointer(langC)
        params.detect_language = language.isEmpty
        if let p = promptC { params.initial_prompt = UnsafePointer(p) }

        // BUG-13: hold ctxLock across whisper_full + segment reads and re-check the live context, so a
        // concurrent freeContext() (model reload / cancel / deinit) cannot free it mid-call.
        ctxLock.lock()
        guard let liveCtx = self.ctx else { ctxLock.unlock(); if !cancelled { onError?(.transcriptionFailure, "ctx freed") }; return }
        let ret: Int32 = audio.withUnsafeBufferPointer { buf in
            whisper_full(liveCtx, params, buf.baseAddress, Int32(buf.count))
        }
        // MOJIBAKE FIX: accumulate the segments' RAW BYTES and decode ONCE at the end.
        // whisper.cpp emits byte-level BPE, so a multi-byte character (any Indic script — Telugu
        // హ is e0 b0 b9) can straddle a segment boundary: segment N ends with `e0 b0` and segment
        // N+1 begins with the bare continuation byte `b9`. Decoding EACH segment separately (the
        // old `text += String(cString: c)`) makes both halves individually invalid UTF-8, and
        // Swift's repairing initialiser replaces them with U+FFFD — the "◇?" wall in the OPD
        // Scribe VoiceNote. MEASURED: `whisper_full_get_segment_text` returned a leading `b9`
        // exactly where `e0 b0 b9` belonged. Android already does it this way (whisper_jni.cpp
        // accumulates into a std::string and calls NewStringUTF once); iOS now matches.
        var bytes: [UInt8] = []
        var segRanges: [(Int64, Int64, Int, Int)] = []     // t0, t1 (10 ms), byte start, byte end
        if ret == 0 {
            let n = whisper_full_n_segments(liveCtx)
            if n > 0 {
                for i in 0..<n {
                    let start = bytes.count
                    if let c = whisper_full_get_segment_text(liveCtx, i) {
                        var p = c
                        while p.pointee != 0 { bytes.append(UInt8(bitPattern: p.pointee)); p += 1 }
                    }
                    if wantTiming {
                        segRanges.append((whisper_full_get_segment_t0(liveCtx, i), whisper_full_get_segment_t1(liveCtx, i), start, bytes.count))
                    }
                }
            }
        }
        let text = String(decoding: bytes, as: UTF8.self)
        ctxLock.unlock()
        if cancelled { return }
        if ret != 0 { onError?(.transcriptionFailure, "whisper_full \(ret)"); return }
        let segs: [(Int64, Int64, String)] = segRanges.compactMap { r in
            let t = WhisperEngine.decodeAligned(bytes, r.2, r.3)
            return t.isEmpty ? nil : (r.0, r.1, t)
        }
        let timing = timingPayload(audio, mark, segs)
        if !flush { onState?("done") }
        emit?(text.trimmingCharacters(in: .whitespacesAndNewlines), timing)
    }

    deinit { stopCapture(); freeContext() }
}
