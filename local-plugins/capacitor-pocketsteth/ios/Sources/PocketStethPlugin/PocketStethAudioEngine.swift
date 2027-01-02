import Foundation
import AVFoundation
import PocketStethDSP

enum PocketStethEngineError: Error {
    case code(String, String)
}

private struct SavedSessionState {
    let category: AVAudioSession.Category
    let mode: AVAudioSession.Mode
    let options: AVAudioSession.CategoryOptions
    let preferredSampleRate: Double
    let preferredIOBufferDuration: TimeInterval
    let hadOtherAudioPlaying: Bool
}

private final class WavWriter {
    private let url: URL
    private let sampleRate: UInt32
    private var fileHandle: FileHandle?
    private let ring: OpaquePointer
    private let queue = DispatchQueue(label: "in.stewardmd.pocketsteth.wavwriter", qos: .userInitiated)
    private let stopPtr = UnsafeMutablePointer<Int32>.allocate(capacity: 1)
    private let writeFailedPtr = UnsafeMutablePointer<Int32>.allocate(capacity: 1)
    private let group = DispatchGroup()
    private var dataBytesWritten: UInt64 = 0
    private var framesWritten: UInt64 = 0
    private let chunkFrames = 2048

    var hasWriteFailed: Bool {
        return ps_atomic_i32_load(writeFailedPtr) != 0
    }

    init(url: URL, sampleRate: UInt32, ring: OpaquePointer) throws {
        self.url = url
        self.sampleRate = sampleRate
        self.ring = ring
        stopPtr.initialize(to: 0)
        writeFailedPtr.initialize(to: 0)
        guard FileManager.default.createFile(atPath: url.path, contents: nil, attributes: nil) else {
            throw PocketStethEngineError.code("STORAGE_FULL", "Could not create recording file.")
        }
        let fh = try FileHandle(forWritingTo: url)
        var hdr = [UInt8](repeating: 0, count: 44)
        ps_wav_write_header(&hdr, sampleRate, 0)
        try fh.write(contentsOf: Data(hdr))
        self.fileHandle = fh
    }

    deinit {
        stopPtr.deallocate()
        writeFailedPtr.deallocate()
    }

    func start() {
        group.enter()
        queue.async { [weak self] in
            self?.runLoop()
            self?.group.leave()
        }
    }

    private func runLoop() {
        var floatBuf = [Float](repeating: 0, count: chunkFrames)
        var byteBuf = [UInt8](repeating: 0, count: chunkFrames * 3)
        while true {
            let stopping = ps_atomic_i32_load(stopPtr) != 0
            let read = Int(ps_ring_pop_raw(ring, &floatBuf, UInt32(chunkFrames)))
            if read > 0 {
                if ps_atomic_i32_load(writeFailedPtr) != 0 {
                    continue
                }
                ps_wav_encode_i24(&floatBuf, &byteBuf, read)
                if let fh = fileHandle {
                    let data = byteBuf.withUnsafeMutableBytes { raw -> Data in
                        return Data(bytesNoCopy: raw.baseAddress!, count: read * 3, deallocator: .none)
                    }
                    do {
                        try fh.write(contentsOf: data)
                        dataBytesWritten += UInt64(read * 3)
                        framesWritten += UInt64(read)
                    } catch {
                        ps_atomic_i32_store(writeFailedPtr, 1)
                        break
                    }
                }
            } else if stopping {
                break
            } else {
                usleep(10_000)
            }
        }
    }

    func finish() -> (bytes: Int64, durationSec: Double, writeFailed: Bool) {
        ps_atomic_i32_store(stopPtr, 1)
        group.wait()
        if let fh = fileHandle {
            var hdr = [UInt8](repeating: 0, count: 44)
            let clamped = UInt32(min(UInt64(UInt32.max - 36), dataBytesWritten))
            ps_wav_write_header(&hdr, sampleRate, clamped)
            do {
                try fh.seek(toOffset: 0)
                try fh.write(contentsOf: Data(hdr))
                try fh.synchronize()
            } catch {
                ps_atomic_i32_store(writeFailedPtr, 1)
            }
            try? fh.close()
            fileHandle = nil
        }
        let sr = sampleRate > 0 ? Double(sampleRate) : 48000.0
        return (Int64(44 + dataBytesWritten), Double(framesWritten) / sr, ps_atomic_i32_load(writeFailedPtr) != 0)
    }
}

private final class PlaybackCursor {
    var samples: UnsafeMutablePointer<Float>?
    var count: Int = 0
    var pos: Int = 0
    var loop: Bool = false
    let endedPtr = UnsafeMutablePointer<Int32>.allocate(capacity: 1)
    let dsp: OpaquePointer
    let inScratch: UnsafeMutablePointer<Float>
    let outScratch: UnsafeMutablePointer<Float>

    init(samples: [Float], startFrame: Int, loop: Bool, dsp: OpaquePointer) {
        self.count = samples.count
        self.pos = max(0, min(samples.count, startFrame))
        self.loop = loop
        self.dsp = dsp
        endedPtr.initialize(to: 0)
        let ptr = UnsafeMutablePointer<Float>.allocate(capacity: max(1, samples.count))
        if !samples.isEmpty {
            samples.withUnsafeBufferPointer { buf in
                ptr.initialize(from: buf.baseAddress!, count: samples.count)
            }
        } else {
            ptr.initialize(to: 0)
        }
        self.samples = ptr
        self.inScratch = UnsafeMutablePointer<Float>.allocate(capacity: 4096)
        self.outScratch = UnsafeMutablePointer<Float>.allocate(capacity: 4096)
    }

    deinit {
        endedPtr.deallocate()
        samples?.deallocate()
        inScratch.deallocate()
        outScratch.deallocate()
        ps_dsp_destroy(dsp)
    }
}

final class PocketStethAudioEngine {
    let store: PocketStethStore
    var onTrace: (([String: Any]) -> Void)?
    var onQuality: (([String: Any]) -> Void)?
    var onStats: (([String: Any]) -> Void)?
    var onRouteChanged: (([String: Any]) -> Void)?
    var onInterrupted: (([String: Any]) -> Void)?
    var onPlayback: (([String: Any]) -> Void)?

    private var engine: AVAudioEngine?
    private var sinkNode: AVAudioSinkNode?
    private var sourceNode: AVAudioSourceNode?
    private var dsp: OpaquePointer?
    private var liveRing: OpaquePointer?
    private var recordRing: OpaquePointer?
    private var wavWriter: WavWriter?
    private var eventTimer: DispatchSourceTimer?
    private var playbackTimer: DispatchSourceTimer?
    private var savedSession: SavedSessionState?

    private var running = false
    private var mode: String = "record"
    private var monitoring = false
    private var maxSeconds: Double = 0
    private var activeInputId: String = ""
    private var activeInputBuiltin: Bool = false
    private var requestedInputId: String = ""
    private var activeSampleRate: Double = 48000.0
    private var currentFilterName: String = "wide"
    private var currentGainDb: Double = 0.0
    private var currentMeta: PocketStethRecordingMeta?
    private var lastQualityState: String = "checking"
    private var lastWatchdogFrames: Int64 = 0
    private var lastSampleProgressUptime: TimeInterval = 0
    private var statsTick: Int = 0
    private var qualityTick: Int = 0
    private var configChangeObserver: NSObjectProtocol?

    var activeRecordingId: String? {
        return stateQueue.sync { currentMeta?.id }
    }

    // Accessed from real-time render blocks via C atomics (no locks).
    private let outputMutedFlag = UnsafeMutablePointer<Int32>.allocate(capacity: 1)
    private let capturedSamplesPtr = UnsafeMutablePointer<Int64>.allocate(capacity: 1)
    private let renderScratch = UnsafeMutablePointer<Float>.allocate(capacity: 4096)
    private let renderOutScratch = UnsafeMutablePointer<Float>.allocate(capacity: 4096)

    // Offline playback engine for saved recordings (speaker allowed).
    private var playEngine: AVAudioEngine?
    private var playSourceNode: AVAudioSourceNode?
    private var playTimePitch: AVAudioUnitTimePitch?
    private var playCursor: PlaybackCursor?
    private var playRecordingId: String?
    private var playDurationSec: Double = 0.0
    private var playSampleRate: Double = 48000.0
    private var playLoop: Bool = false

    private let stateQueue = DispatchQueue(label: "in.stewardmd.pocketsteth.state")

    init(store: PocketStethStore) {
        self.store = store
        outputMutedFlag.initialize(to: 1)
        capturedSamplesPtr.initialize(to: 0)
        NotificationCenter.default.addObserver(self, selector: #selector(handleRouteChange(_:)),
                                               name: AVAudioSession.routeChangeNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(handleInterruption(_:)),
                                               name: AVAudioSession.interruptionNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(handleMediaReset(_:)),
                                               name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        if let obs = configChangeObserver {
            NotificationCenter.default.removeObserver(obs)
            configChangeObserver = nil
        }
        outputMutedFlag.deallocate()
        capturedSamplesPtr.deallocate()
        renderScratch.deallocate()
        renderOutScratch.deallocate()
    }

    func listInputs() -> [String: Any] {
        return stateQueue.sync {
            let session = AVAudioSession.sharedInstance()
            var restoreNeeded = false
            let prevCat = session.category
            let prevMode = session.mode
            let prevOpts = session.categoryOptions

            // Read built-in inputs under a record-capable category without activating the session.
            if !self.running && self.playEngine == nil && prevCat != .playAndRecord && prevCat != .record {
                try? session.setCategory(.playAndRecord, mode: .measurement, options: [.allowBluetoothA2DP])
                restoreNeeded = true
            }
            let avail = session.availableInputs ?? []
            var inputs: [[String: Any]] = []
            for port in avail where port.portType == .builtInMic {
                if let dataSources = port.dataSources, !dataSources.isEmpty {
                    for ds in dataSources {
                        let id = "\(port.uid)::\(ds.dataSourceID)"
                        inputs.append([
                            "id": id,
                            "name": "\(port.portName) (\(ds.dataSourceName))",
                            "edge": self.edgeString(for: ds),
                            "kind": "builtin"
                        ])
                    }
                } else {
                    inputs.append([
                        "id": port.uid,
                        "name": port.portName,
                        "edge": "unknown",
                        "kind": "builtin"
                    ])
                }
            }
            if restoreNeeded {
                try? session.setCategory(prevCat, mode: prevMode, options: prevOpts)
            }
            if inputs.isEmpty {
                inputs.append([
                    "id": "",
                    "name": "Phone microphone",
                    "edge": "unknown",
                    "kind": "builtin"
                ])
            }
            let sources: [[String: Any]] = [
                ["id": "measurement", "supported": true],
                ["id": "unprocessed", "supported": false],
                ["id": "voice_recognition", "supported": false],
                ["id": "default", "supported": false]
            ]
            return [
                "inputs": inputs,
                "sources": sources,
                "model": self.deviceModelIdentifier(),
                "os": "iOS \(ProcessInfo.processInfo.operatingSystemVersionString)"
            ]
        }
    }

    func getOutput() -> [String: Any] {
        let session = AVAudioSession.sharedInstance()
        guard let port = session.currentRoute.outputs.first else {
            return ["name": "None", "type": "none", "canMonitor": false]
        }
        let info = classifyOutput(port: port)
        return ["name": port.portName, "type": info.type, "canMonitor": info.canMonitor]
    }

    /// Connected AirPods are often idle until an app claims them, so the route only shows them after our session is active.
    func prepareOutput() -> [String: Any] {
        return stateQueue.sync {
            if self.running { return self.getOutput() }
            self.stopPlaybackLocked()
            self.saveSessionIfNeeded()
            let session = AVAudioSession.sharedInstance()
            do {
                try session.setCategory(.playAndRecord, mode: .measurement, options: [.allowBluetoothA2DP])
                try session.setActive(true)
            } catch {
                self.restoreSession()
                return self.getOutput()
            }
            self.applyPreferredInput(session: session, requestedId: "")
            return self.waitForHeadphones()
        }
    }

    func releaseOutput() {
        stateQueue.sync { self.restoreSession() }
    }

    /// Bluetooth takes a moment to become the route.
    private func waitForHeadphones() -> [String: Any] {
        var out = getOutput()
        for _ in 0..<15 where (out["canMonitor"] as? Bool) != true {
            Thread.sleep(forTimeInterval: 0.1)
            out = getOutput()
        }
        return out
    }

    private func saveSessionIfNeeded() {
        guard savedSession == nil else { return }
        let session = AVAudioSession.sharedInstance()
        savedSession = SavedSessionState(
            category: session.category,
            mode: session.mode,
            options: session.categoryOptions,
            preferredSampleRate: session.preferredSampleRate,
            preferredIOBufferDuration: session.preferredIOBufferDuration,
            hadOtherAudioPlaying: session.isOtherAudioPlaying
        )
    }

    private func classifyOutput(port: AVAudioSessionPortDescription) -> (type: String, canMonitor: Bool) {
        let raw = port.portType.rawValue.lowercased()
        if raw.contains("hearing") {
            return ("hearing", true)
        }
        switch port.portType {
        case .headphones, .lineOut:
            return ("wired", true)
        case .usbAudio:
            return ("usb", true)
        case .bluetoothA2DP, .bluetoothLE:
            return ("bluetooth", true)
        case .bluetoothHFP:
            // Never monitor over hands-free Bluetooth; it switches the mic away from the phone.
            return ("bluetooth", false)
        case .builtInSpeaker, .builtInReceiver:
            return ("speaker", false)
        default:
            return ("none", false)
        }
    }

    private func edgeString(for ds: AVAudioSessionDataSourceDescription) -> String {
        if let orient = ds.orientation {
            switch orient {
            case .front: return "front"
            case .back: return "back"
            case .bottom: return "bottom"
            case .top: return "top"
            default: break
            }
        }
        if let loc = ds.location {
            switch loc {
            case .lower: return "bottom"
            case .upper: return "top"
            default: break
            }
        }
        return "unknown"
    }

    private func applyPreferredInput(session: AVAudioSession, requestedId: String) {
        guard let avail = session.availableInputs, !avail.isEmpty else { return }
        let builtinPorts = avail.filter { $0.portType == .builtInMic }
        guard !builtinPorts.isEmpty else { return }
        let parts = requestedId.components(separatedBy: "::")
        let portUID = parts.first ?? ""
        let dsId = parts.count > 1 ? Int(parts[1]) : nil

        let chosenPort = builtinPorts.first(where: { $0.uid == portUID }) ?? builtinPorts.first
        guard let port = chosenPort else { return }
        try? session.setPreferredInput(port)

        if let sources = port.dataSources, !sources.isEmpty {
            let chosenSource = (dsId != nil ? sources.first(where: { $0.dataSourceID.intValue == dsId }) : nil)
                ?? sources.first(where: { $0.supportedPolarPatterns?.contains(.omnidirectional) == true })
                ?? sources.first
            if let ds = chosenSource {
                if ds.supportedPolarPatterns?.contains(.omnidirectional) == true {
                    try? ds.setPreferredPolarPattern(.omnidirectional)
                }
                try? port.setPreferredDataSource(ds)
            }
        }
    }

    private func currentInputInfo(session: AVAudioSession) -> (name: String, isBuiltin: Bool) {
        guard let port = session.currentRoute.inputs.first else { return ("", false) }
        let name: String
        if let ds = port.selectedDataSource {
            name = "\(port.portName) (\(ds.dataSourceName))"
        } else {
            name = port.portName
        }
        return (name, port.portType == .builtInMic)
    }

    private func nullableLatencyMs(_ seconds: TimeInterval) -> Any {
        return (seconds.isFinite && seconds > 0) ? (seconds * 1000.0) : NSNull()
    }

    private func pipelineLatencyMs(session: AVAudioSession, monitoring: Bool) -> Double {
        let ringMs = monitoring ? 20.0 : 0.0
        let limiterLookaheadMs = 2.0
        let ioMs = (session.ioBufferDuration.isFinite && session.ioBufferDuration > 0)
            ? (session.ioBufferDuration * 1000.0) : 0.0
        return ringMs + limiterLookaheadMs + ioMs
    }

    func start(mode: String, inputId: String, filterName: String, gainDb: Double, monitor: Bool,
               maxSeconds: Double, meta: [String: String], appVersion: String) throws -> [String: Any] {
        var result: [String: Any]?
        var outError: Error?
        stateQueue.sync {
            do {
                result = try self.startLocked(mode: mode, inputId: inputId, filterName: filterName,
                                              gainDb: gainDb, monitor: monitor, maxSeconds: maxSeconds,
                                              meta: meta, appVersion: appVersion)
            } catch {
                outError = error
            }
        }
        if let err = outError { throw err }
        return result ?? [:]
    }

    private func startLocked(mode: String, inputId: String, filterName: String, gainDb: Double, monitor: Bool,
                             maxSeconds: Double, meta: [String: String], appVersion: String) throws -> [String: Any] {
        if running {
            throw PocketStethEngineError.code("BUSY", "PocketSteth is already running.")
        }
        stopPlaybackLocked()

        let session = AVAudioSession.sharedInstance()
        if session.recordPermission != .granted {
            throw PocketStethEngineError.code("NO_PERMISSION", "Microphone permission is required.")
        }
        let wantMonitor = (mode == "live") || monitor
        if mode == "record" && !store.hasSufficientStorage() {
            throw PocketStethEngineError.code("STORAGE_FULL", "Not enough free storage on this phone.")
        }

        saveSessionIfNeeded()

        do {
            // Only .allowBluetoothA2DP is allowed. Never HFP (.allowBluetooth).
            try session.setCategory(.playAndRecord, mode: .measurement, options: [.allowBluetoothA2DP])
            try session.setPreferredSampleRate(48000.0)
            try session.setPreferredIOBufferDuration(0.005)
            requestedInputId = inputId
            applyPreferredInput(session: session, requestedId: inputId)
            try session.setActive(true)
            // Re-apply after activation because iOS can reset the data source on category change.
            applyPreferredInput(session: session, requestedId: inputId)
        } catch {
            restoreSession()
            throw PocketStethEngineError.code("ENGINE", "Failed to configure audio session: \(error.localizedDescription)")
        }

        // Verify the active input port really is the built-in microphone.
        guard let inPort = session.currentRoute.inputs.first, inPort.portType == .builtInMic else {
            restoreSession()
            throw PocketStethEngineError.code("INPUT_UNAVAILABLE", "Built-in microphone is unavailable.")
        }

        let actualMonitor = wantMonitor && ((waitForHeadphones()["canMonitor"] as? Bool) ?? false)
        if mode == "live" && !actualMonitor {
            restoreSession()
            throw PocketStethEngineError.code("NO_HEADPHONES", "Connect headphones before listening live.")
        }

        let avEngine = AVAudioEngine()
        let inputNode = avEngine.inputNode
        let inputFormat = inputNode.outputFormat(forBus: 0)
        let inRate = inputFormat.sampleRate > 0 ? inputFormat.sampleRate : 48000.0
        let outFormat = avEngine.outputNode.outputFormat(forBus: 0)
        let outRate = outFormat.sampleRate > 0 ? outFormat.sampleRate : inRate

        activeSampleRate = inRate
        let filterId = ps_filter_from_name(filterName)
        let steppedGain = (max(0.0, min(60.0, gainDb)) / 6.0).rounded() * 6.0
        currentFilterName = String(cString: ps_filter_name(filterId))
        currentGainDb = steppedGain
        guard let newDsp = ps_dsp_create(actualMonitor ? outRate : inRate, filterId, steppedGain),
              let newLiveRing = ps_ring_create(16384, inRate, 20.0) else {
            restoreSession()
            throw PocketStethEngineError.code("ENGINE", "Failed to initialize DSP.")
        }
        dsp = newDsp
        liveRing = newLiveRing
        ps_atomic_i32_store(outputMutedFlag, actualMonitor ? 0 : 1)
        ps_atomic_i64_store(capturedSamplesPtr, 0)

        var recId: String? = nil
        if mode == "record" {
            guard let newRecRing = ps_ring_create(32768, inRate, 20.0) else {
                cleanupNativeHandles()
                restoreSession()
                throw PocketStethEngineError.code("ENGINE", "Failed to initialize recorder buffer.")
            }
            recordRing = newRecRing
            let id = store.newRecordingId()
            recId = id
            let wavUrl = store.wavURL(for: id)
            do {
                let writer = try WavWriter(url: wavUrl, sampleRate: UInt32(inRate.rounded()), ring: newRecRing)
                store.hardenFile(wavUrl)
                wavWriter = writer
                writer.start()
            } catch let PocketStethEngineError.code(c, msg) {
                cleanupNativeHandles()
                restoreSession()
                throw PocketStethEngineError.code(c, msg)
            } catch {
                cleanupNativeHandles()
                restoreSession()
                throw PocketStethEngineError.code("ENGINE", "Failed to open recording file: \(error.localizedDescription)")
            }

            let inInfoPre = currentInputInfo(session: session)
            let m = PocketStethRecordingMeta(
                id: id,
                createdAt: store.isoNow(),
                durationSec: 0,
                sampleRate: Int(inRate.rounded()),
                bits: 24,
                model: deviceModelIdentifier(),
                os: "iOS \(ProcessInfo.processInfo.operatingSystemVersionString)",
                input: inInfoPre.name,
                source: "measurement",
                filter: currentFilterName,
                gainDb: steppedGain,
                site: meta["site"] ?? "",
                posture: meta["posture"] ?? "",
                sessionId: meta["sessionId"] ?? "",
                quality: "checking",
                clippedPct: 0,
                appVersion: appVersion,
                bytes: 44
            )
            currentMeta = m
            try? store.saveMeta(m)
        } else {
            currentMeta = nil
        }

        attachGraphNodes(avEngine: avEngine, inputFormat: inputFormat, inRate: inRate, outRate: outRate,
                         actualMonitor: actualMonitor, capturedRecRing: recordRing,
                         capturedLiveRing: liveRing, capturedDsp: dsp)

        do {
            avEngine.prepare()
            try avEngine.start()
        } catch {
            if let writer = wavWriter {
                _ = writer.finish()
                wavWriter = nil
            }
            cleanupNativeHandles()
            restoreSession()
            throw PocketStethEngineError.code("ENGINE", "Audio engine failed to start: \(error.localizedDescription)")
        }

        // Read back the real input port after starting the engine.
        let realInInfo = currentInputInfo(session: session)
        if !realInInfo.isBuiltin {
            avEngine.stop()
            if let writer = wavWriter {
                _ = writer.finish()
                wavWriter = nil
            }
            cleanupNativeHandles()
            restoreSession()
            throw PocketStethEngineError.code("INPUT_UNAVAILABLE", "Built-in microphone is unavailable.")
        }

        engine = avEngine
        observeConfigChange(for: avEngine)
        self.mode = mode
        self.monitoring = actualMonitor
        self.maxSeconds = max(0, maxSeconds)
        self.activeInputId = realInInfo.name
        self.activeInputBuiltin = realInInfo.isBuiltin
        if var m = currentMeta {
            m.input = realInInfo.name
            currentMeta = m
            try? store.saveMeta(m)
        }
        self.running = true
        self.lastQualityState = "checking"
        self.lastWatchdogFrames = 0
        self.lastSampleProgressUptime = ProcessInfo.processInfo.systemUptime
        self.statsTick = 0
        self.qualityTick = 0

        startEventTimer()

        return [
            "running": true,
            "recordingId": recId as Any,
            "sampleRate": Int(inRate.rounded()),
            "inputLatencyMs": nullableLatencyMs(session.inputLatency),
            "outputLatencyMs": nullableLatencyMs(session.outputLatency),
            "pipelineMs": pipelineLatencyMs(session: session, monitoring: actualMonitor),
            "activeInput": activeInputId,
            "activeInputBuiltin": activeInputBuiltin,
            "monitoring": actualMonitor
        ]
    }

    private func attachGraphNodes(avEngine: AVAudioEngine, inputFormat: AVAudioFormat, inRate: Double,
                                  outRate: Double, actualMonitor: Bool, capturedRecRing: OpaquePointer?,
                                  capturedLiveRing: OpaquePointer?, capturedDsp: OpaquePointer?) {
        let inputNode = avEngine.inputNode
        let capturedSamples = capturedSamplesPtr
        // Low-delay capture via AVAudioSinkNode (never an inputNode tap).
        let sink = AVAudioSinkNode { (_, frameCount, audioBufferList) -> OSStatus in
            let frames = Int(frameCount)
            guard frames > 0 else { return noErr }
            let abl = audioBufferList.pointee
            guard let dataPtr = abl.mBuffers.mData else { return noErr }
            let samples = dataPtr.assumingMemoryBound(to: Float.self)
            ps_atomic_i64_add(capturedSamples, Int64(frames))
            if let rRing = capturedRecRing {
                ps_ring_push(rRing, samples, UInt32(frames))
            }
            if actualMonitor {
                if let lRing = capturedLiveRing {
                    ps_ring_push(lRing, samples, UInt32(frames))
                }
            } else if let d = capturedDsp {
                ps_dsp_process(d, samples, nil, frames)
            }
            return noErr
        }
        sinkNode = sink
        avEngine.attach(sink)
        avEngine.connect(inputNode, to: sink, format: inputFormat)

        if actualMonitor {
            let mutedPtr = outputMutedFlag
            let inScratch = renderScratch
            let outScratch = renderOutScratch
            let ratio = inRate / outRate
            let monoOutFormat = AVAudioFormat(standardFormatWithSampleRate: outRate, channels: 1)!
            let src = AVAudioSourceNode(format: monoOutFormat) { _, _, frameCount, audioBufferList -> OSStatus in
                let abl = UnsafeMutableAudioBufferListPointer(audioBufferList)
                let frames = Int(frameCount)
                if ps_atomic_i32_load(mutedPtr) != 0 || frames <= 0 {
                    for b in abl {
                        if let mData = b.mData {
                            memset(mData, 0, Int(b.mDataByteSize))
                        }
                    }
                    return noErr
                }
                guard let lRing = capturedLiveRing, let d = capturedDsp else {
                    for b in abl {
                        if let mData = b.mData {
                            memset(mData, 0, Int(b.mDataByteSize))
                        }
                    }
                    return noErr
                }
                var offset = 0
                while offset < frames {
                    let chunk = min(frames - offset, 4096)
                    ps_ring_pop_resampled_ratio(lRing, inScratch, UInt32(chunk), ratio)
                    ps_dsp_process(d, inScratch, outScratch, chunk)
                    for b in abl {
                        if let mData = b.mData {
                            let dst = mData.assumingMemoryBound(to: Float.self)
                            memcpy(dst.advanced(by: offset), outScratch, chunk * MemoryLayout<Float>.size)
                        }
                    }
                    offset += chunk
                }
                return noErr
            }
            sourceNode = src
            avEngine.attach(src)
            avEngine.connect(src, to: avEngine.mainMixerNode, format: monoOutFormat)
        }
    }

    private func observeConfigChange(for avEngine: AVAudioEngine) {
        removeConfigChangeObserver()
        configChangeObserver = NotificationCenter.default.addObserver(
            forName: .AVAudioEngineConfigurationChange,
            object: avEngine,
            queue: nil
        ) { [weak self, weak avEngine] _ in
            guard let self = self, let changedEngine = avEngine else { return }
            self.handleEngineConfigChange(changedEngine)
        }
    }

    private func removeConfigChangeObserver() {
        if let obs = configChangeObserver {
            NotificationCenter.default.removeObserver(obs)
            configChangeObserver = nil
        }
    }

    private func rebuildLiveEngineLocked() -> Bool {
        let session = AVAudioSession.sharedInstance()
        removeConfigChangeObserver()
        engine?.stop()
        engine = nil
        sinkNode = nil
        sourceNode = nil

        applyPreferredInput(session: session, requestedId: requestedInputId)
        let inInfo = currentInputInfo(session: session)
        let out = getOutput()
        let canMon = (out["canMonitor"] as? Bool) ?? false
        guard inInfo.isBuiltin && canMon else {
            return false
        }

        let avEngine = AVAudioEngine()
        let inputFormat = avEngine.inputNode.outputFormat(forBus: 0)
        let inRate = inputFormat.sampleRate > 0 ? inputFormat.sampleRate : 48000.0
        let outRate = avEngine.outputNode.outputFormat(forBus: 0).sampleRate
        let safeOutRate = outRate > 0 ? outRate : inRate

        if let oldRing = liveRing {
            ps_ring_destroy(oldRing)
            liveRing = nil
        }
        guard let newRing = ps_ring_create(16384, inRate, 20.0) else {
            return false
        }
        liveRing = newRing

        // The filter runs at the output rate, which differs between headphones, so always build it again.
        if let oldDsp = dsp { ps_dsp_destroy(oldDsp); dsp = nil }
        guard let newDsp = ps_dsp_create(safeOutRate, ps_filter_from_name(currentFilterName), currentGainDb) else {
            return false
        }
        dsp = newDsp

        attachGraphNodes(avEngine: avEngine, inputFormat: inputFormat, inRate: inRate, outRate: safeOutRate,
                         actualMonitor: true, capturedRecRing: nil, capturedLiveRing: liveRing, capturedDsp: dsp)
        do {
            avEngine.prepare()
            try avEngine.start()
        } catch {
            return false
        }

        let postIn = currentInputInfo(session: session)
        let postOut = getOutput()
        guard postIn.isBuiltin && ((postOut["canMonitor"] as? Bool) ?? false) else {
            avEngine.stop()
            return false
        }

        engine = avEngine
        observeConfigChange(for: avEngine)
        activeSampleRate = inRate
        activeInputId = postIn.name
        activeInputBuiltin = postIn.isBuiltin
        lastSampleProgressUptime = ProcessInfo.processInfo.systemUptime
        ps_atomic_i32_store(outputMutedFlag, 0)
        return true
    }

    private func handleEngineConfigChange(_ changedEngine: AVAudioEngine) {
        ps_atomic_i32_store(outputMutedFlag, 1)
        stateQueue.async { [weak self] in
            guard let self = self, self.running, self.engine === changedEngine else { return }
            let session = AVAudioSession.sharedInstance()
            if self.mode == "live" && self.monitoring {
                let out = self.getOutput()
                let canMon = (out["canMonitor"] as? Bool) ?? false
                self.applyPreferredInput(session: session, requestedId: self.requestedInputId)
                let inInfo = self.currentInputInfo(session: session)
                if canMon && inInfo.isBuiltin && self.rebuildLiveEngineLocked() {
                    self.onRouteChanged?([
                        "output": self.getOutput(),
                        "activeInput": self.activeInputId,
                        "activeInputBuiltin": self.activeInputBuiltin,
                        "monitoring": true
                    ])
                    return
                }
                let reason = canMon ? "other" : "headphones_removed"
                let rec = self.stopLocked()
                self.onInterrupted?(["reason": reason, "recording": rec as Any])
                return
            }
            // The new sample rate or buffer size can settle just after start. Nothing is lost that early, so carry on.
            let captured = Double(ps_atomic_i64_load(self.capturedSamplesPtr)) / max(1.0, self.activeSampleRate)
            if captured < 0.3, self.currentInputInfo(session: session).isBuiltin,
               abs(changedEngine.inputNode.outputFormat(forBus: 0).sampleRate - self.activeSampleRate) < 1.0,
               (try? changedEngine.start()) != nil {
                return
            }
            let rec = self.stopLocked()
            self.onInterrupted?(["reason": "other", "recording": rec as Any])
        }
    }

    func stop() -> [String: Any]? {
        return stateQueue.sync {
            return self.stopLocked()
        }
    }

    private func stopLocked() -> [String: Any]? {
        if !running {
            return nil
        }
        ps_atomic_i32_store(outputMutedFlag, 1)
        running = false
        stopEventTimer()
        removeConfigChangeObserver()

        engine?.stop()
        engine = nil
        sinkNode = nil
        sourceNode = nil

        var finalMeta: PocketStethRecordingMeta? = currentMeta
        if let writer = wavWriter {
            let stats = writer.finish()
            wavWriter = nil
            if var m = finalMeta {
                m.bytes = stats.bytes
                m.durationSec = stats.durationSec
                m.quality = lastQualityState
                if let d = dsp {
                    m.clippedPct = ps_dsp_get_clipped_pct(d)
                }
                try? store.saveMeta(m)
                finalMeta = m
            }
        }
        currentMeta = nil
        monitoring = false
        cleanupNativeHandles()
        restoreSession()
        return finalMeta?.asDict()
    }

    func handleBackground() {
        var rec: [String: Any]?
        var wasRunning = false
        stateQueue.sync {
            if self.running {
                wasRunning = true
                rec = self.stopLocked()
            } else {
                self.stopPlaybackLocked()
            }
        }
        if wasRunning {
            onInterrupted?(["reason": "background", "recording": rec as Any])
        }
    }

    func setFilter(_ filterName: String) {
        let fid = ps_filter_from_name(filterName)
        let canon = String(cString: ps_filter_name(fid))
        stateQueue.sync {
            self.currentFilterName = canon
            if let d = self.dsp {
                ps_dsp_set_filter(d, fid)
            }
            if let cur = self.playCursor {
                ps_dsp_set_filter(cur.dsp, fid)
            }
        }
    }

    func setGainDb(_ gainDb: Double) {
        let stepped = (max(0.0, min(60.0, gainDb)) / 6.0).rounded() * 6.0
        stateQueue.sync {
            self.currentGainDb = stepped
            if let d = self.dsp {
                ps_dsp_set_gain_db(d, stepped)
            }
            if let cur = self.playCursor {
                ps_dsp_set_gain_db(cur.dsp, stepped)
            }
        }
    }

    func play(id: String, filterName: String, gainDb: Double, rate: Float, loop: Bool, fromSec: Double) throws {
        var outError: Error?
        stateQueue.sync {
            do {
                try self.playLocked(id: id, filterName: filterName, gainDb: gainDb, rate: rate, loop: loop, fromSec: fromSec)
            } catch {
                outError = error
            }
        }
        if let err = outError { throw err }
    }

    private func playLocked(id: String, filterName: String, gainDb: Double, rate: Float, loop: Bool, fromSec: Double) throws {
        if running {
            throw PocketStethEngineError.code("BUSY", "Stop recording or listening before playback.")
        }
        stopPlaybackLocked()

        var (raw, sr) = try store.readWavSamples(id: id)
        guard !raw.isEmpty else {
            throw PocketStethEngineError.code("ENGINE", "Recording is empty.")
        }
        var filterId = ps_filter_from_name(filterName)
        if filterId == PS_FILTER_CLEAN {
            // Cleaning needs the whole recording, so do it first and play the result as it is.
            var cleaned = [Float](repeating: 0, count: raw.count)
            ps_dsp_filter_offline(sr, filterId, raw, &cleaned, raw.count)
            raw = cleaned
            filterId = PS_FILTER_RAW
        }
        let steppedGain = (max(0.0, min(60.0, gainDb)) / 6.0).rounded() * 6.0
        guard let pDsp = ps_dsp_create(sr, filterId, steppedGain) else {
            throw PocketStethEngineError.code("ENGINE", "Could not initialize playback DSP.")
        }

        let startFrame = min(raw.count - 1, Int(max(0.0, fromSec) * sr))
        let cursor = PlaybackCursor(samples: raw, startFrame: startFrame, loop: loop, dsp: pDsp)

        let session = AVAudioSession.sharedInstance()
        if savedSession == nil {
            savedSession = SavedSessionState(
                category: session.category,
                mode: session.mode,
                options: session.categoryOptions,
                preferredSampleRate: session.preferredSampleRate,
                preferredIOBufferDuration: session.preferredIOBufferDuration,
                hadOtherAudioPlaying: session.isOtherAudioPlaying
            )
        }
        try? session.setCategory(.playback, mode: .default, options: [])
        try? session.setActive(true)

        let pEngine = AVAudioEngine()
        let pitch = AVAudioUnitTimePitch()
        pitch.rate = (rate <= 0.75) ? 0.5 : 1.0

        let fmt = AVAudioFormat(standardFormatWithSampleRate: sr, channels: 1)!
        let src = AVAudioSourceNode(format: fmt) { _, _, frameCount, audioBufferList -> OSStatus in
            let abl = UnsafeMutableAudioBufferListPointer(audioBufferList)
            let frames = Int(frameCount)
            guard let buf = cursor.samples, frames > 0 else {
                for b in abl {
                    if let mData = b.mData { memset(mData, 0, Int(b.mDataByteSize)) }
                }
                return noErr
            }
            var offset = 0
            while offset < frames {
                let chunk = min(frames - offset, 4096)
                for i in 0..<chunk {
                    if cursor.pos < cursor.count {
                        cursor.inScratch[i] = buf[cursor.pos]
                        cursor.pos += 1
                    } else if cursor.loop && cursor.count > 0 {
                        cursor.pos = 0
                        cursor.inScratch[i] = buf[0]
                        cursor.pos = 1
                    } else {
                        cursor.inScratch[i] = 0
                        ps_atomic_i32_store(cursor.endedPtr, 1)
                    }
                }
                ps_dsp_process(cursor.dsp, cursor.inScratch, cursor.outScratch, chunk)
                for b in abl {
                    if let mData = b.mData {
                        let dst = mData.assumingMemoryBound(to: Float.self)
                        memcpy(dst.advanced(by: offset), cursor.outScratch, chunk * MemoryLayout<Float>.size)
                    }
                }
                offset += chunk
            }
            return noErr
        }

        pEngine.attach(src)
        pEngine.attach(pitch)
        pEngine.connect(src, to: pitch, format: fmt)
        pEngine.connect(pitch, to: pEngine.mainMixerNode, format: fmt)
        try pEngine.start()

        playEngine = pEngine
        playSourceNode = src
        playTimePitch = pitch
        playCursor = cursor
        playRecordingId = id
        playDurationSec = Double(raw.count) / sr
        playSampleRate = sr
        playLoop = loop

        let timer = DispatchSource.makeTimerSource(queue: stateQueue)
        timer.schedule(deadline: .now() + 0.1, repeating: 0.1)
        timer.setEventHandler { [weak self] in
            guard let self = self, let cur = self.playCursor, let recId = self.playRecordingId else { return }
            let pos = min(self.playDurationSec, Double(cur.pos) / max(1.0, self.playSampleRate))
            if ps_atomic_i32_load(cur.endedPtr) != 0 && !cur.loop {
                self.stopPlaybackLocked(emitFinalPos: self.playDurationSec)
                return
            }
            self.onPlayback?(["id": recId, "positionSec": pos, "playing": true])
        }
        playbackTimer = timer
        timer.resume()
    }

    func stopPlayback() {
        stateQueue.sync {
            self.stopPlaybackLocked()
        }
    }

    private func stopPlaybackLocked(emitFinalPos: Double? = nil) {
        playbackTimer?.cancel()
        playbackTimer = nil
        let oldId = playRecordingId
        let lastPos = emitFinalPos ?? playCursor.map { Double($0.pos) / max(1.0, playSampleRate) } ?? 0.0
        playEngine?.stop()
        playEngine = nil
        playSourceNode = nil
        playTimePitch = nil
        playCursor = nil
        playRecordingId = nil
        if !running {
            restoreSession()
        }
        if let id = oldId {
            onPlayback?(["id": id, "positionSec": lastPos, "playing": false])
        }
    }

    private func startEventTimer() {
        let timer = DispatchSource.makeTimerSource(queue: stateQueue)
        timer.schedule(deadline: .now() + 0.05, repeating: 0.05)
        timer.setEventHandler { [weak self] in
            self?.drainEventsLocked()
        }
        eventTimer = timer
        timer.resume()
    }

    private func stopEventTimer() {
        eventTimer?.cancel()
        eventTimer = nil
    }

    private func drainEventsLocked() {
        guard running, let d = dsp else { return }

        if let writer = wavWriter, writer.hasWriteFailed {
            let rec = stopLocked()
            onInterrupted?(["reason": "other", "error": "STORAGE_FULL", "recording": rec as Any])
            return
        }

        var batch = ps_trace_batch_t()
        while ps_dsp_pop_trace_batch(d, &batch) != 0 {
            let count = Int(batch.count)
            var mins: [Float] = []
            var maxs: [Float] = []
            mins.reserveCapacity(count)
            maxs.reserveCapacity(count)
            withUnsafePointer(to: &batch.min_vals) { p in
                let raw = UnsafeRawPointer(p).assumingMemoryBound(to: Float.self)
                for i in 0..<count { mins.append(raw[i]) }
            }
            withUnsafePointer(to: &batch.max_vals) { p in
                let raw = UnsafeRawPointer(p).assumingMemoryBound(to: Float.self)
                for i in 0..<count { maxs.append(raw[i]) }
            }
            onTrace?([
                "t": batch.t_sec,
                "rate": Int(batch.rate_hz),
                "min": mins,
                "max": maxs,
                "rawPeak": batch.raw_peak
            ])
        }

        qualityTick += 1
        if qualityTick >= 10 { // ~2 Hz
            qualityTick = 0
            var q = ps_quality_t()
            ps_dsp_compute_quality(d, &q)
            let stateName = String(cString: ps_quality_state_name(q.state))
            lastQualityState = stateName
            onQuality?([
                "state": stateName,
                "score": q.score
            ])
        }

        let capturedFrames = ps_atomic_i64_load(capturedSamplesPtr)
        let nowUptime = ProcessInfo.processInfo.systemUptime
        if capturedFrames > lastWatchdogFrames {
            lastWatchdogFrames = capturedFrames
            lastSampleProgressUptime = nowUptime
        } else if (nowUptime - lastSampleProgressUptime) >= 1.0 {
            let rec = stopLocked()
            onInterrupted?(["reason": "other", "recording": rec as Any])
            return
        }

        let secs = Double(capturedFrames) / max(1.0, activeSampleRate)
        statsTick += 1
        if statsTick >= 20 { // 1 Hz
            statsTick = 0
            let lr = liveRing
            let session = AVAudioSession.sharedInstance()
            let limRedDb = ps_dsp_take_limiting(d)
            onStats?([
                "seconds": secs,
                "underruns": lr != nil ? ps_ring_get_underruns(lr) : 0,
                "overruns": ps_ring_get_overruns(lr) + ps_ring_get_overruns(recordRing),
                "ringFillMs": lr != nil ? ps_ring_get_fill_ms(lr) : 0.0,
                "delayDriftMs": lr != nil ? ps_ring_get_delay_drift_ms(lr) : 0.0,
                "limiterHits": ps_dsp_get_limiter_hits(d),
                "limiting": limRedDb > 1.0,
                "inputLatencyMs": nullableLatencyMs(session.inputLatency),
                "outputLatencyMs": nullableLatencyMs(session.outputLatency),
                "pipelineMs": pipelineLatencyMs(session: session, monitoring: monitoring),
                "activeInput": activeInputId,
                "activeInputBuiltin": activeInputBuiltin,
                "activeOutput": getOutput()["name"] as? String ?? "None"
            ])
        }

        if maxSeconds > 0 && secs >= maxSeconds {
            let rec = stopLocked()
            onInterrupted?(["reason": "completed", "recording": rec as Any])
        }
    }

    private func cleanupNativeHandles() {
        if let d = dsp {
            ps_dsp_destroy(d)
            dsp = nil
        }
        if let lr = liveRing {
            ps_ring_destroy(lr)
            liveRing = nil
        }
        if let rr = recordRing {
            ps_ring_destroy(rr)
            recordRing = nil
        }
    }

    private func restoreSession() {
        guard !running && playEngine == nil else { return }
        guard let prev = savedSession else { return }
        savedSession = nil
        let session = AVAudioSession.sharedInstance()
        if !prev.hadOtherAudioPlaying {
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
        }
        try? session.setCategory(prev.category, mode: prev.mode, options: prev.options)
        try? session.setPreferredSampleRate(prev.preferredSampleRate)
        try? session.setPreferredIOBufferDuration(prev.preferredIOBufferDuration)
    }

    @objc private func handleRouteChange(_ note: Notification) {
        // Mute output immediately before inspecting the new route.
        ps_atomic_i32_store(outputMutedFlag, 1)

        let reasonRaw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
        let reason = reasonRaw.flatMap { AVAudioSession.RouteChangeReason(rawValue: $0) }

        var interruptReason: String? = nil
        var rec: [String: Any]?
        var routePayload: [String: Any]?

        stateQueue.sync {
            let session = AVAudioSession.sharedInstance()

            // Stop offline playback immediately if headphones are unplugged so sound never jumps to speaker.
            if !self.running && self.playEngine != nil && reason == .oldDeviceUnavailable {
                self.stopPlaybackLocked()
            }

            if self.running {
                if !self.monitoring {
                    // Only a real device change or losing the phone mic stops a recording. Our own setCategory in
                    // startLocked also posts .categoryChange, delivered here just after running becomes true.
                    if reason == .newDeviceAvailable || reason == .oldDeviceUnavailable
                        || !self.currentInputInfo(session: session).isBuiltin {
                        interruptReason = "other"
                        rec = self.stopLocked()
                    }
                } else {
                    self.applyPreferredInput(session: session, requestedId: self.requestedInputId)
                    let inInfo = self.currentInputInfo(session: session)
                    self.activeInputId = inInfo.name
                    self.activeInputBuiltin = inInfo.isBuiltin
                    let out = self.getOutput()
                    let canMon = (out["canMonitor"] as? Bool) ?? false

                    if !inInfo.isBuiltin {
                        interruptReason = "other"
                        rec = self.stopLocked()
                    } else if !canMon {
                        interruptReason = "headphones_removed"
                        rec = self.stopLocked()
                    } else {
                        ps_atomic_i32_store(self.outputMutedFlag, 0)
                    }
                }
            }

            let out = self.getOutput()
            routePayload = [
                "output": out,
                "activeInput": self.activeInputId,
                "activeInputBuiltin": self.activeInputBuiltin,
                "monitoring": self.monitoring
            ]
        }

        if let payload = routePayload {
            onRouteChanged?(payload)
        }
        if let r = interruptReason {
            onInterrupted?(["reason": r, "recording": rec as Any])
        }
    }

    @objc private func handleInterruption(_ note: Notification) {
        guard let info = note.userInfo,
              let typeVal = info[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: typeVal),
              type == .began else { return }
        ps_atomic_i32_store(outputMutedFlag, 1)
        var rec: [String: Any]?
        var wasRunning = false
        stateQueue.sync {
            if self.running {
                wasRunning = true
                rec = self.stopLocked()
            } else {
                self.stopPlaybackLocked()
            }
        }
        if wasRunning {
            onInterrupted?(["reason": "call", "recording": rec as Any])
        }
    }

    @objc private func handleMediaReset(_ note: Notification) {
        ps_atomic_i32_store(outputMutedFlag, 1)
        var rec: [String: Any]?
        var wasRunning = false
        stateQueue.sync {
            if self.running {
                wasRunning = true
                rec = self.stopLocked()
            } else {
                self.stopPlaybackLocked()
            }
        }
        if wasRunning {
            onInterrupted?(["reason": "other", "recording": rec as Any])
        }
    }

    private func deviceModelIdentifier() -> String {
        var sys = utsname()
        uname(&sys)
        return withUnsafePointer(to: &sys.machine) {
            $0.withMemoryRebound(to: CChar.self, capacity: 1) {
                String(cString: $0)
            }
        }
    }
}
