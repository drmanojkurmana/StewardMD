import Foundation
import AVFoundation
import WhisperObjC
import Speech

/// Live voice (owner 2026-12-08: "like live voice mode on Claude or Gemini, where people converse normally").
///
/// One full-duplex audio engine:
///  - Apple's voice processing on the mic (echo cancelling, noise suppression, AGC), so the mic can stay open while
///    the app talks and the user can interrupt it;
///  - the app's own speech (Phonon PCM from JS, or the system voice rendered to buffers) played THROUGH this engine,
///    so the echo canceller has the exact signal it must remove, out of the loud speaker (never the earpiece);
///  - Apple's on-device streaming recogniser (SpeechAnalyzer + SpeechTranscriber, iOS 26+) listening the whole time,
///    reporting words as they are spoken (volatile) and again when settled (final). No model download of ours; the
///    system's English asset is fetched once by iOS if missing. Nothing leaves the phone.
@available(iOS 26.0, *)
final class LiveVoiceEngine {
    var onText: ((String, Bool) -> Void)?
    var onState: ((String) -> Void)?
    var onError: ((String, String) -> Void)?
    var onLevel: ((Float) -> Void)?

    private var engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private let pitch = AVAudioUnitTimePitch()
    private let synth = AVSpeechSynthesizer()
    private var analyzer: SpeechAnalyzer?
    private var transcriber: SpeechTranscriber?
    private var feed: AsyncStream<AnalyzerInput>.Continuation?
    private var resultsTask: Task<Void, Never>?
    private var anaFormat: AVAudioFormat?
    private var monoFormat: AVAudioFormat?
    private var converter: AVAudioConverter?
    private(set) var running = false
    private var starting = false
    private var gen = 0                                   // a stop, or a newer start, makes an older start give up
    private var lastLevelAt: CFAbsoluteTime = 0
    private var nextId = 0
    private var pending: [Int: () -> Void] = [:]          // completions of speech still queued on the player
    private var observers: [NSObjectProtocol] = []
    private var savedCategory: AVAudioSession.Category?
    private var savedMode: AVAudioSession.Mode?
    private var savedOptions: AVAudioSession.CategoryOptions?
    let playFormat = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 24000, channels: 1, interleaved: false)!

    static var available: Bool { SpeechTranscriber.isAvailable }

    // MARK: - Start / stop

    func start(locale: String) {
        guard !running, !starting else { if running { onState?("listening") }; return }
        starting = true
        gen += 1; let g = gen
        Task { @MainActor in
            do {
                try await self.requestPermissions()
                guard g == self.gen else { return }
                try await self.prepareRecogniser(locale: locale)
                guard g == self.gen, self.starting else { if g == self.gen { self.teardown() }; return }      // stopped while preparing
                try self.startAudio()
                self.running = true; self.starting = false
                self.observe()
                self.onState?("listening")
            } catch let e as LiveError {
                guard g == self.gen else { return }
                self.starting = false; self.teardown()
                self.onError?(e.code, e.detail)
            } catch {
                guard g == self.gen else { return }
                self.starting = false; self.teardown()
                self.onError?("start-failed", "\(error)")
            }
        }
    }

    func stop() {
        let was = running || starting
        gen += 1
        starting = false; running = false
        teardown()
        if was { onState?("idle") }
    }

    private func requestPermissions() async throws {
        let mic: Bool = await withCheckedContinuation { c in AVAudioApplication.requestRecordPermission { c.resume(returning: $0) } }
        guard mic else { throw LiveError("mic-permission-denied") }
        // SpeechAnalyzer itself does not need speech authorisation, but ask once so the system prompt is the usual one.
        if SFSpeechRecognizer.authorizationStatus() == .notDetermined {
            _ = await withCheckedContinuation { (c: CheckedContinuation<SFSpeechRecognizerAuthorizationStatus, Never>) in
                SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) }
            }
        }
    }

    private func prepareRecogniser(locale: String) async throws {
        var loc = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: locale))
        if loc == nil { loc = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: "en-US")) }
        guard let use = loc else { throw LiveError("locale-unsupported", locale) }
        let tr = SpeechTranscriber(locale: use, transcriptionOptions: [], reportingOptions: [.volatileResults, .fastResults], attributeOptions: [])
        if let req = try await AssetInventory.assetInstallationRequest(supporting: [tr]) {
            onState?("downloading")
            try await req.downloadAndInstall()
        }
        guard let fmt = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [tr]) else { throw LiveError("no-format") }
        let (stream, cont) = AsyncStream<AnalyzerInput>.makeStream()
        let an = SpeechAnalyzer(modules: [tr])
        try await an.prepareToAnalyze(in: fmt)
        try await an.start(inputSequence: stream)
        transcriber = tr; analyzer = an; feed = cont; anaFormat = fmt
        resultsTask = Task { [weak self] in
            do {
                for try await r in tr.results {
                    let text = String(r.text.characters)
                    let fin = r.isFinal
                    await MainActor.run { self?.onText?(text, fin) }
                }
            } catch {
                await MainActor.run { if self?.running == true { self?.onError?("recogniser-failed", "\(error)") } }
            }
        }
    }

    private func startAudio() throws {
        let s = AVAudioSession.sharedInstance()
        savedCategory = s.category; savedMode = s.mode; savedOptions = s.categoryOptions
        do {
            try s.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetoothA2DP, .duckOthers])
            try s.setActive(true, options: [])
        } catch { throw LiveError("session", "\(error)") }
        speakerIfBuiltIn()
        engine = AVAudioEngine()
        let input = engine.inputNode
        do { try input.setVoiceProcessingEnabled(true) } catch { throw LiveError("voice-processing", "\(error)") }
        // Other app audio (a lesson clip) stays near full volume instead of being pushed right down.
        input.voiceProcessingOtherAudioDuckingConfiguration = AVAudioVoiceProcessingOtherAudioDuckingConfiguration(enableAdvancedDucking: true, duckingLevel: .min)
        engine.attach(player); engine.attach(pitch)
        engine.connect(player, to: pitch, format: playFormat)
        engine.connect(pitch, to: engine.mainMixerNode, format: playFormat)
        try installTap()
        engine.prepare()
        do { try engine.start() } catch { input.removeTap(onBus: 0); throw LiveError("engine", "\(error)") }
    }

    /// The tap takes the mic in its hardware format, keeps channel 0, and converts it to the recogniser's format.
    private func installTap() throws {
        let input = engine.inputNode
        let hw = input.outputFormat(forBus: 0)
        guard hw.sampleRate > 0, hw.channelCount > 0, let target = anaFormat,
              let mono = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: hw.sampleRate, channels: 1, interleaved: false),
              let conv = AVAudioConverter(from: mono, to: target) else { throw LiveError("no-input") }
        monoFormat = mono; converter = conv
        var err: NSError?
        guard SMDCatch({ input.installTap(onBus: 0, bufferSize: 2048, format: hw) { [weak self] buf, _ in self?.ingest(buf) } }, &err)
        else { throw LiveError("tap", err?.localizedDescription ?? "") }
    }

    private func ingest(_ buf: AVAudioPCMBuffer) {
        guard running, let mono = monoFormat, let conv = converter, let target = anaFormat,
              let src = buf.floatChannelData, buf.frameLength > 0,
              let one = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: buf.frameLength) else { return }
        let n = Int(buf.frameLength)
        one.frameLength = buf.frameLength
        memcpy(one.floatChannelData![0], src[0], n * MemoryLayout<Float>.size)
        // Loudness for the waves, about 12 times a second.
        let now = CFAbsoluteTimeGetCurrent()
        if now - lastLevelAt > 0.08 {
            lastLevelAt = now
            var sum: Float = 0; let p = src[0]
            for i in 0..<n { sum += p[i] * p[i] }
            let rms = (sum / Float(n)).squareRoot()
            DispatchQueue.main.async { [weak self] in self?.onLevel?(rms) }
        }
        let cap = AVAudioFrameCount((Double(n) * target.sampleRate / mono.sampleRate).rounded(.up)) + 256
        guard let out = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: cap) else { return }
        var given = false; var err: NSError?
        let st = conv.convert(to: out, error: &err) { _, status in
            if given { status.pointee = .noDataNow; return nil }
            given = true; status.pointee = .haveData; return one
        }
        guard st != .error, out.frameLength > 0 else { return }
        feed?.yield(AnalyzerInput(buffer: out))
    }

    private func speakerIfBuiltIn() {
        let s = AVAudioSession.sharedInstance()
        let outs = s.currentRoute.outputs.map { $0.portType }
        if outs.contains(.builtInReceiver) { try? s.overrideOutputAudioPort(.speaker) }
    }

    /// Route changes (headphones in or out) and interruptions (a call) rebuild the audio side; recognition carries on.
    private func observe() {
        let nc = NotificationCenter.default
        observers.append(nc.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: .main) { [weak self] n in
            guard let self = self, self.running, (n.object as? AVAudioEngine) === self.engine else { return }
            self.restartAudio()
        })
        observers.append(nc.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self = self, self.running else { return }
            self.speakerIfBuiltIn()
        })
        observers.append(nc.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
            guard let self = self, self.running, let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
            if type == .began { self.hush(); self.onState?("interrupted") }
            else { try? AVAudioSession.sharedInstance().setActive(true, options: []); self.restartAudio(); self.onState?("listening") }
        })
    }

    private func restartAudio() {
        hush()
        engine.inputNode.removeTap(onBus: 0)
        if engine.isRunning { engine.stop() }
        do {
            speakerIfBuiltIn()
            try installTap()
            engine.prepare()
            try engine.start()
        } catch { onError?("engine-restart", "\(error)") }
    }

    private func teardown() {
        hush()
        observers.forEach { NotificationCenter.default.removeObserver($0) }; observers = []
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        try? engine.inputNode.setVoiceProcessingEnabled(false)
        if player.engine != nil { engine.detach(player) }      // a fresh engine is built on the next start
        if pitch.engine != nil { engine.detach(pitch) }
        feed?.finish(); feed = nil
        resultsTask?.cancel(); resultsTask = nil
        if let an = analyzer { Task { await an.cancelAndFinishNow() } }
        analyzer = nil; transcriber = nil; converter = nil
        guard savedCategory != nil else { return }
        let s = AVAudioSession.sharedInstance()
        try? s.setActive(false, options: [.notifyOthersOnDeactivation])
        if let c = savedCategory { try? s.setCategory(c, mode: savedMode ?? .default, options: savedOptions ?? []) }
        savedCategory = nil; savedMode = nil; savedOptions = nil
    }

    // MARK: - Speech out (through the echo-cancelled engine)

    /// Plays 16-bit mono PCM (Phonon renders 24 kHz). `done` runs when it has been heard, or when hush() cuts it.
    func play(pcm16: Data, sampleRate: Double, rate: Float, done: @escaping () -> Void) {
        guard running else { done(); return }
        let frames = pcm16.count / 2
        guard frames > 0, let src = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: sampleRate, channels: 1, interleaved: false),
              let buf = AVAudioPCMBuffer(pcmFormat: src, frameCapacity: AVAudioFrameCount(frames)) else { done(); return }
        buf.frameLength = AVAudioFrameCount(frames)
        let dst = buf.floatChannelData![0]
        pcm16.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
            let s = raw.bindMemory(to: Int16.self)
            for i in 0..<frames { dst[i] = Float(Int16(littleEndian: s[i])) / 32768 }
        }
        schedule(convert(buf) ?? buf, rate: rate, done: done)
    }

    /// The system voice, rendered to buffers and played through the same engine. `rate` speeds it the same way.
    func say(text: String, lang: String, rate: Float, done: @escaping () -> Void) {
        guard running else { done(); return }
        let u = AVSpeechUtterance(string: text)
        u.voice = Self.bestVoice(lang)
        u.rate = AVSpeechUtteranceDefaultSpeechRate
        var parts: [AVAudioPCMBuffer] = []
        var finished = false
        synth.write(u) { [weak self] b in
            guard let self = self, !finished else { return }
            guard let pcm = b as? AVAudioPCMBuffer, pcm.frameLength > 0 else {
                finished = true
                DispatchQueue.main.async {
                    if parts.isEmpty { done(); return }
                    for (i, p) in parts.enumerated() { self.schedule(p, rate: rate, done: i == parts.count - 1 ? done : nil) }
                }
                return
            }
            if let c = self.convert(pcm) { parts.append(c) }
        }
    }

    /// Stops speech at once (the user started talking, or Stop). Every queued completion runs.
    func hush() {
        synth.stopSpeaking(at: .immediate)
        if player.engine != nil { player.stop() }
        let all = pending; pending = [:]
        all.values.forEach { $0() }
    }

    private func schedule(_ buf: AVAudioPCMBuffer, rate: Float, done: (() -> Void)?) {
        guard running, player.engine != nil else { done?(); return }
        pitch.rate = max(0.5, min(2.0, rate))
        nextId += 1; let id = nextId
        if let d = done { pending[id] = d }
        player.scheduleBuffer(buf, completionCallbackType: .dataPlayedBack) { [weak self] _ in
            DispatchQueue.main.async { if let d = self?.pending.removeValue(forKey: id) { d() } }
        }
        if !player.isPlaying { player.play() }
    }

    /// Any buffer to the player's 24 kHz mono float format.
    private func convert(_ b: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        if b.format == playFormat { return b }
        guard let conv = AVAudioConverter(from: b.format, to: playFormat) else { return nil }
        let cap = AVAudioFrameCount((Double(b.frameLength) * playFormat.sampleRate / b.format.sampleRate).rounded(.up)) + 256
        guard let out = AVAudioPCMBuffer(pcmFormat: playFormat, frameCapacity: cap) else { return nil }
        var given = false; var err: NSError?
        let st = conv.convert(to: out, error: &err) { _, status in
            if given { status.pointee = .endOfStream; return nil }
            given = true; status.pointee = .haveData; return b
        }
        return st == .error ? nil : out
    }

    static func bestVoice(_ lang: String) -> AVSpeechSynthesisVoice? {
        let want = lang.isEmpty ? "en-IN" : lang
        let vs = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix(String(want.prefix(2))) }
        func score(_ v: AVSpeechSynthesisVoice) -> Int {
            var s = 0
            switch v.quality { case .premium: s += 300; case .enhanced: s += 200; default: s += 0 }
            if v.language == want { s += 30 } else if v.language == "en-GB" { s += 20 } else if v.language == "en-US" { s += 10 }
            return s
        }
        return vs.max { score($0) < score($1) } ?? AVSpeechSynthesisVoice(language: want)
    }
}

struct LiveError: Error {
    let code: String; let detail: String
    init(_ code: String, _ detail: String = "") { self.code = code; self.detail = detail }
}
