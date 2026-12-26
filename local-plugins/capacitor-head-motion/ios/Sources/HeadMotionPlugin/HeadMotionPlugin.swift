import Foundation
import Capacitor
import CoreMotion
import AVFoundation
import UIKit

/**
 * AirPods motion for StewardMD (iOS only), as `Capacitor.Plugins.HeadMotion`. JS side: head-motion.js.
 *
 * status() -> { supported, permission, active }. Support is asked of the system each time, never from a list of models.
 * start({ hz }) streams "motion": { t, g: gravity, r: rotation rate, q: attitude quaternion, where: "left" | "right" | "unknown" }.
 * The system sets the real rate (about 25 a second); hz only thins it. "connection": { connected, reason } reports a bud taken out,
 * a call or another sound session, and the app going to the background. After any of these the stream is off until start() is called again.
 * Nothing is stored and nothing leaves the phone.
 */
@objc(HeadMotionPlugin)
public class HeadMotionPlugin: CAPPlugin, CAPBridgedPlugin, CMHeadphoneMotionManagerDelegate {
    public let identifier = "HeadMotionPlugin"
    public let jsName = "HeadMotion"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    private let manager = CMHeadphoneMotionManager()
    private let queue = OperationQueue()
    private var streaming = false
    private var lastSent: TimeInterval = 0
    private var gap: TimeInterval = 0
    private var observers: [NSObjectProtocol] = []

    override public func load() {
        queue.maxConcurrentOperationCount = 1
        manager.delegate = self
    }

    deinit { observers.forEach { NotificationCenter.default.removeObserver($0) } }

    @objc func status(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let permission: String
            switch CMHeadphoneMotionManager.authorizationStatus() {
            case .authorized: permission = "granted"
            case .denied, .restricted: permission = "denied"
            default: permission = "prompt"
            }
            call.resolve(["supported": self.manager.isDeviceMotionAvailable, "permission": permission, "active": self.streaming])
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        let hz = min(100, max(5, call.getDouble("hz") ?? 50))
        DispatchQueue.main.async {
            guard self.manager.isDeviceMotionAvailable else { call.reject("AirPods motion is not available", "unsupported"); return }
            let auth = CMHeadphoneMotionManager.authorizationStatus()
            guard auth != .denied && auth != .restricted else { call.reject("Motion access is off", "denied"); return }
            self.gap = 1.0 / hz * 0.8
            self.lastSent = 0
            self.streaming = true
            self.watch()
            self.manager.startDeviceMotionUpdates(to: self.queue) { [weak self] motion, error in
                guard let self else { return }
                if error != nil { DispatchQueue.main.async { self.end("error") }; return }
                guard let m = motion, m.timestamp - self.lastSent >= self.gap else { return }
                self.lastSent = m.timestamp
                let q = m.attitude.quaternion
                let side: String
                switch m.sensorLocation {
                case .headphoneLeft: side = "left"
                case .headphoneRight: side = "right"
                default: side = "unknown"
                }
                self.notifyListeners("motion", data: [
                    "t": m.timestamp,
                    "g": ["x": m.gravity.x, "y": m.gravity.y, "z": m.gravity.z],
                    "r": ["x": m.rotationRate.x, "y": m.rotationRate.y, "z": m.rotationRate.z],
                    "q": ["w": q.w, "x": q.x, "y": q.y, "z": q.z],
                    "where": side
                ])
            }
            call.resolve()
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.quiet(); call.resolve() }
    }

    private func quiet() {
        manager.stopDeviceMotionUpdates()
        streaming = false
        observers.forEach { NotificationCenter.default.removeObserver($0) }
        observers = []
    }

    private func end(_ reason: String) {
        guard streaming else { return }
        quiet()
        notifyListeners("connection", data: ["connected": false, "reason": reason])
    }

    private func watch() {
        guard observers.isEmpty else { return }
        let c = NotificationCenter.default
        observers.append(c.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
            let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            if raw == AVAudioSession.InterruptionType.began.rawValue { self?.end("interrupted") }
        })
        observers.append(c.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
            self?.end("background")
        })
    }

    public func headphoneMotionManagerDidConnect(_ manager: CMHeadphoneMotionManager) {
        DispatchQueue.main.async { if self.streaming { self.notifyListeners("connection", data: ["connected": true, "reason": "connected"]) } }
    }

    public func headphoneMotionManagerDidDisconnect(_ manager: CMHeadphoneMotionManager) {
        DispatchQueue.main.async { self.end("disconnected") }
    }
}
