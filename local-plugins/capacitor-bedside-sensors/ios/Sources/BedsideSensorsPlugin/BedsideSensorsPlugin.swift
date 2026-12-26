import AVFoundation
import Capacitor
import CoreHaptics
import CoreML
import Foundation
import SoundAnalysis
import UIKit

/**
 * Research sensors for StewardMD (iOS only), as `Capacitor.Plugins.BedsideSensors`. All of its screens are behind flags that are off.
 *
 * vibrate({ ms, intensity, sharpness }) -> { model }   one fixed Core Haptics buzz; ms 0 is a silent trial (foot-vibration.js)
 * woundArea({ title }) -> { cm2, model }               outline on a frozen depth picture (wound-lidar.js)
 * alarmStatus() -> { model }                            true only when AlarmSounds.mlmodelc is in the app
 * alarmListen({ seconds }) -> { top: [{ label, confidence }] }
 * speechIn({ wav }) -> { speech }                       how sure Apple's own classifier is that a short clip has speech, 0 to 1
 * Sound and pictures stay on the phone.
 */
@objc(BedsideSensorsPlugin)
public class BedsideSensorsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BedsideSensorsPlugin"
    public let jsName = "BedsideSensors"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "vibrate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "woundArea", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "alarmStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "alarmListen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speechIn", returnType: CAPPluginReturnPromise)
    ]

    private var haptics: CHHapticEngine?
    private var listener: SoundListener?

    private static var deviceModel: String {
        var info = utsname()
        uname(&info)
        return withUnsafePointer(to: &info.machine) { $0.withMemoryRebound(to: CChar.self, capacity: 256) { String(cString: $0) } }
    }

    @objc func vibrate(_ call: CAPPluginCall) {
        let ms = call.getDouble("ms") ?? 1000
        let intensity = Float(min(1, max(0, call.getDouble("intensity") ?? 1)))
        let sharpness = Float(min(1, max(0, call.getDouble("sharpness") ?? 0.5)))
        DispatchQueue.main.async {
            guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { call.reject("No haptics on this device", "unsupported"); return }
            guard ms > 0 else { call.resolve(["model": Self.deviceModel]); return }
            do {
                let engine = try self.haptics ?? CHHapticEngine()
                self.haptics = engine
                engine.resetHandler = { [weak self] in self?.haptics = nil }
                try engine.start()
                let event = CHHapticEvent(eventType: .hapticContinuous, parameters: [
                    CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
                    CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness)
                ], relativeTime: 0, duration: min(5, ms / 1000))
                let player = try engine.makePlayer(with: CHHapticPattern(events: [event], parameters: []))
                try player.start(atTime: CHHapticTimeImmediate)
                call.resolve(["model": Self.deviceModel])
            } catch {
                self.haptics = nil
                call.reject("The buzz did not start", "failed", error)
            }
        }
    }

    @objc func woundArea(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? ""
        DispatchQueue.main.async {
            guard WoundViewController.supported else { call.reject("No depth sensor on this device", "unsupported"); return }
            guard let host = self.bridge?.viewController else { call.reject("No screen", "failed"); return }
            host.present(WoundViewController(heading: title) { cm2 in
                if let cm2 { call.resolve(["cm2": cm2, "model": Self.deviceModel]) } else { call.resolve([:]) }
            }, animated: true)
        }
    }

    private static func alarmModel() -> MLModel? {
        let bundles = [Bundle.main, Bundle(for: BedsideSensorsPlugin.self)] + Bundle.allBundles
        for b in bundles { if let u = b.url(forResource: "AlarmSounds", withExtension: "mlmodelc") { return try? MLModel(contentsOf: u) } }
        return nil
    }

    @objc func alarmStatus(_ call: CAPPluginCall) { call.resolve(["model": Self.alarmModel() != nil]) }

    @objc func alarmListen(_ call: CAPPluginCall) {
        let seconds = min(10, max(1, call.getDouble("seconds") ?? 4))
        DispatchQueue.main.async {
            guard let model = Self.alarmModel(), let request = try? SNClassifySoundRequest(mlModel: model) else { call.reject("No alarm model in the app", "unsupported"); return }
            guard self.listener == nil else { call.reject("Already listening", "busy"); return }
            let l = SoundListener()
            self.listener = l
            do { try l.start(request) } catch { self.listener = nil; call.reject("The microphone did not start", "failed", error); return }
            DispatchQueue.main.asyncAfter(deadline: .now() + seconds) {
                l.stop()
                self.listener = nil
                let top = l.best.sorted { $0.value > $1.value }.prefix(3).map { ["label": $0.key, "confidence": $0.value] as [String: Any] }
                call.resolve(["top": Array(top)])
            }
        }
    }

    @objc func speechIn(_ call: CAPPluginCall) {
        guard let text = call.getString("wav"), let data = Data(base64Encoded: text), data.count < 5_000_000 else { call.reject("No sound", "bad"); return }
        DispatchQueue.global(qos: .userInitiated).async {
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".wav")
            defer { try? FileManager.default.removeItem(at: url) }
            do {
                try data.write(to: url, options: .completeFileProtection)
                let reader = try SNAudioFileAnalyzer(url: url)
                let results = SoundResults()
                try reader.add(SNClassifySoundRequest(classifierIdentifier: .version1), withObserver: results)
                reader.analyze()
                call.resolve(["speech": results.best["speech"] ?? 0])
            } catch { call.reject("The clip was not read", "failed", error) }
        }
    }
}

final class SoundResults: NSObject, SNResultsObserving {
    private let lock = NSLock()
    private var values: [String: Double] = [:]
    var best: [String: Double] { lock.lock(); defer { lock.unlock() }; return values }

    func request(_ request: SNRequest, didProduce result: SNResult) {
        guard let r = result as? SNClassificationResult else { return }
        lock.lock()
        defer { lock.unlock() }
        for c in r.classifications.prefix(5) { values[c.identifier] = max(values[c.identifier] ?? 0, c.confidence) }
        if let s = r.classification(forIdentifier: "speech") { values["speech"] = max(values["speech"] ?? 0, s.confidence) }
    }
}

final class SoundListener {
    private let engine = AVAudioEngine()
    private let results = SoundResults()
    private var analyzer: SNAudioStreamAnalyzer?
    private let queue = DispatchQueue(label: "stewardmd.alarm.listen")
    var best: [String: Double] { results.best }

    func start(_ request: SNClassifySoundRequest) throws {
        try AVAudioSession.sharedInstance().setCategory(.playAndRecord, mode: .measurement, options: [.mixWithOthers, .defaultToSpeaker])
        try AVAudioSession.sharedInstance().setActive(true)
        let format = engine.inputNode.outputFormat(forBus: 0)
        let a = SNAudioStreamAnalyzer(format: format)
        try a.add(request, withObserver: results)
        analyzer = a
        engine.inputNode.installTap(onBus: 0, bufferSize: 8192, format: format) { [weak self] buffer, time in
            self?.queue.async { self?.analyzer?.analyze(buffer, atAudioFramePosition: time.sampleTime) }
        }
        try engine.start()
    }

    func stop() {
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        queue.sync { analyzer?.completeAnalysis(); analyzer = nil }
    }
}
