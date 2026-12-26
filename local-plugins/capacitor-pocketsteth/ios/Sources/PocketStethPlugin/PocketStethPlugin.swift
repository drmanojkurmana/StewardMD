import Foundation
import AVFoundation
import AVKit
import UIKit
import Capacitor

@objc(PocketStethPlugin)
public class PocketStethPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PocketStethPlugin"
    public let jsName = "PocketSteth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "listInputs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getOutput", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepareOutput", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "releaseOutput", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showOutputPicker", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setFilter", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setGain", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listRecordings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getTrace", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSamples", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopPlayback", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteRecording", returnType: CAPPluginReturnPromise)
    ]

    private let store = PocketStethStore()
    private lazy var audioEngine = PocketStethAudioEngine(store: store)
    private var previousIdleTimerDisabled = false
    private var holdsIdleTimer = false

    public override func load() {
        super.load()
        store.cleanupShareCache()
        audioEngine.onTrace = { [weak self] data in self?.notifyListeners("trace", data: data) }
        audioEngine.onQuality = { [weak self] data in self?.notifyListeners("quality", data: data) }
        audioEngine.onStats = { [weak self] data in self?.notifyListeners("stats", data: data) }
        audioEngine.onRouteChanged = { [weak self] data in self?.notifyListeners("routeChanged", data: data) }
        audioEngine.onInterrupted = { [weak self] data in
            self?.restoreIdleTimer()
            self?.notifyListeners("interrupted", data: data)
        }
        audioEngine.onPlayback = { [weak self] data in self?.notifyListeners("playback", data: data) }

        NotificationCenter.default.addObserver(self, selector: #selector(appDidEnterBackground),
                                               name: UIApplication.didEnterBackgroundNotification, object: nil)
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        restoreIdleTimer()
    }

    @objc private func appDidEnterBackground() {
        audioEngine.handleBackground()
        restoreIdleTimer()
    }

    private func keepScreenAwake() {
        DispatchQueue.main.async {
            if !self.holdsIdleTimer {
                self.previousIdleTimerDisabled = UIApplication.shared.isIdleTimerDisabled
                self.holdsIdleTimer = true
            }
            UIApplication.shared.isIdleTimerDisabled = true
        }
    }

    private func restoreIdleTimer() {
        DispatchQueue.main.async {
            if self.holdsIdleTimer {
                UIApplication.shared.isIdleTimerDisabled = self.previousIdleTimerDisabled
                self.holdsIdleTimer = false
            }
        }
    }

    private func appVersion() -> String {
        return Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0"
    }

    @objc func listInputs(_ call: CAPPluginCall) {
        call.resolve(audioEngine.listInputs())
    }

    @objc func prepareOutput(_ call: CAPPluginCall) {
        call.resolve(audioEngine.prepareOutput())
    }

    @objc func releaseOutput(_ call: CAPPluginCall) {
        audioEngine.releaseOutput()
        call.resolve()
    }

    /// Opens the iPhone's own list of earphones and speakers.
    @objc func showOutputPicker(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let view = self.bridge?.viewController?.view else {
                call.reject("No screen to show the list on.", "ENGINE")
                return
            }
            let picker = AVRoutePickerView(frame: CGRect(x: view.bounds.midX, y: view.bounds.maxY - 80, width: 1, height: 1))
            picker.alpha = 0.02
            view.addSubview(picker)
            guard let button = picker.subviews.compactMap({ $0 as? UIButton }).first else {
                picker.removeFromSuperview()
                call.reject("The earphone list is not available.", "ENGINE")
                return
            }
            button.sendActions(for: .touchUpInside)
            DispatchQueue.main.asyncAfter(deadline: .now() + 60) { picker.removeFromSuperview() }
            call.resolve()
        }
    }

    @objc func getOutput(_ call: CAPPluginCall) {
        call.resolve(audioEngine.getOutput())
    }

    @objc func requestPermission(_ call: CAPPluginCall) {
        let session = AVAudioSession.sharedInstance()
        switch session.recordPermission {
        case .granted:
            call.resolve(["granted": true])
        case .denied:
            call.resolve(["granted": false])
        case .undetermined:
            session.requestRecordPermission { granted in
                call.resolve(["granted": granted])
            }
        @unknown default:
            call.resolve(["granted": false])
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        let mode = call.getString("mode") ?? "record"
        let inputId = call.getString("inputId") ?? ""
        let filter = call.getString("filter") ?? "wide"
        let gainDb = call.getDouble("gainDb") ?? 0.0
        let monitor = call.getBool("monitor") ?? false
        let maxSeconds = call.getDouble("maxSeconds") ?? 0.0
        let rawMeta = call.getObject("meta") ?? [:]
        var meta: [String: String] = [:]
        for (k, v) in rawMeta {
            if let s = v as? String { meta[k] = s }
        }
        do {
            let res = try audioEngine.start(mode: mode, inputId: inputId, filterName: filter,
                                            gainDb: gainDb, monitor: monitor, maxSeconds: maxSeconds,
                                            meta: meta, appVersion: appVersion())
            keepScreenAwake()
            call.resolve(res)
        } catch let PocketStethEngineError.code(code, message) {
            call.reject(message, code)
        } catch {
            call.reject(error.localizedDescription, "ENGINE")
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        let rec = audioEngine.stop()
        restoreIdleTimer()
        call.resolve(["recording": rec as Any])
    }

    @objc func setFilter(_ call: CAPPluginCall) {
        let filter = call.getString("filter") ?? "wide"
        audioEngine.setFilter(filter)
        call.resolve()
    }

    @objc func setGain(_ call: CAPPluginCall) {
        let raw = call.getDouble("gainDb") ?? 0.0
        let clamped = max(0.0, min(60.0, raw))
        let stepped = (clamped / 6.0).rounded() * 6.0
        audioEngine.setGainDb(stepped)
        call.resolve()
    }

    @objc func listRecordings(_ call: CAPPluginCall) {
        let items = store.listRecordings(excludingId: audioEngine.activeRecordingId).map { $0.asDict() }
        call.resolve(["recordings": items])
    }

    @objc func getTrace(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("Missing recording id.", "ENGINE")
            return
        }
        let filter = call.getString("filter") ?? "raw"
        let points = call.getInt("points") ?? 800
        do {
            let res = try store.getTrace(id: id, filterName: filter, points: points)
            call.resolve([
                "min": res.minVals,
                "max": res.maxVals,
                "durationSec": res.durationSec
            ])
        } catch {
            call.reject(error.localizedDescription, "ENGINE")
        }
    }

    // Raw mono samples for on-device analysis (murmur check). Capped at 60 s so a
    // long bench recording can never flood the JS bridge. Int16 little-endian, base64.
    @objc func getSamples(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("Missing recording id.", "ENGINE")
            return
        }
        do {
            let (samples, sampleRate) = try store.readWavSamples(id: id)
            let cap = Int(sampleRate * 60)
            let capped = samples.count > cap ? Array(samples.prefix(cap)) : samples
            var data = Data(capacity: capped.count * 2)
            for v in capped {
                let clamped = max(-1.0, min(1.0, v))
                var le = Int16(clamped * 32767.0).littleEndian
                withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
            }
            call.resolve([
                "sampleRate": sampleRate,
                "encoding": "int16-base64",
                "durationSec": Double(capped.count) / sampleRate,
                "data": data.base64EncodedString()
            ])
        } catch {
            call.reject(error.localizedDescription, "ENGINE")
        }
    }

    @objc func play(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("Missing recording id.", "ENGINE")
            return
        }
        let filter = call.getString("filter") ?? "raw"
        let gainDb = call.getDouble("gainDb") ?? 0.0
        let rate = Float(call.getDouble("rate") ?? 1.0)
        let loop = call.getBool("loop") ?? false
        let fromSec = call.getDouble("fromSec") ?? 0.0
        do {
            try audioEngine.play(id: id, filterName: filter, gainDb: gainDb, rate: rate, loop: loop, fromSec: fromSec)
            call.resolve()
        } catch let PocketStethEngineError.code(code, message) {
            call.reject(message, code)
        } catch {
            call.reject(error.localizedDescription, "ENGINE")
        }
    }

    @objc func stopPlayback(_ call: CAPPluginCall) {
        audioEngine.stopPlayback()
        call.resolve()
    }

    @objc func share(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("Missing recording id.", "ENGINE")
            return
        }
        let filter = call.getString("filter") ?? "raw"
        do {
            let urls = try store.prepareShareURLs(id: id, filterName: filter)
            DispatchQueue.main.async { [weak self] in
                guard let vc = self?.bridge?.viewController else {
                    call.reject("No view controller available for share sheet.", "ENGINE")
                    return
                }
                let activity = UIActivityViewController(activityItems: urls, applicationActivities: nil)
                activity.completionWithItemsHandler = { [weak self] _, _, _, _ in
                    self?.store.cleanupShareCache()
                }
                if let pop = activity.popoverPresentationController {
                    pop.sourceView = vc.view
                    pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.midY, width: 1, height: 1)
                }
                vc.present(activity, animated: true) {
                    call.resolve()
                }
            }
        } catch {
            call.reject(error.localizedDescription, "ENGINE")
        }
    }

    @objc func deleteRecording(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("Missing recording id.", "ENGINE")
            return
        }
        if !store.deleteRecording(id: id) {
            call.reject("Failed to delete recording files.", "DELETE_FAILED")
            return
        }
        call.resolve()
    }
}
