import Foundation
import AVFoundation
import Capacitor
import CoreImage
import UIKit

/**
 * Endoscopy Clinical Reporting: frames from an external video capture device.
 * Exposed to JS as `Capacitor.Plugins.EndoCapture`.
 *
 * What it does: lists external video devices (USB video class capture adapters that the system itself
 * recognises) and streams small JPEG frames from one of them to the app's capture pipeline, which keeps
 * the 30-second buffer and picks photographs. Nothing is written to disk or sent off the device here.
 *
 * What it does NOT claim: Apple documents external cameras for iPadOS 17 and later. Whether a given
 * iPhone, adapter and endoscopy tower work together is unknown until tested on that hardware; `sources`
 * is empty when the system offers nothing, and the app then says so. No vendor SDK, RTSP or HDMI
 * decoding lives here.
 *
 * NOT COMPILED in the environment where it was written (no Xcode). It must be built and tested on a
 * Mac and a device before use; see docs/ENDOSCOPY_CLINICAL_REPORTING_VALIDATION.md.
 *
 * Methods (Promises):
 *   listSources()                         -> { supported, sources: [{ id, name }] }
 *   start({ id?, maxWidth?, fps? })       -> { ok, width, height }      (+ endoFrame events)
 *   stop()                                -> { ok }
 *   clockNow()                            -> { uptimeMs }
 * Events: endoFrame { jpeg (base64), width, height, uptimeMs }, endoState { state, reason? }.
 */
@objc(EndoCapturePlugin)
public class EndoCapturePlugin: CAPPlugin, CAPBridgedPlugin, AVCaptureVideoDataOutputSampleBufferDelegate {
    public let identifier = "EndoCapturePlugin"
    public let jsName = "EndoCapture"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "listSources", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clockNow", returnType: CAPPluginReturnPromise)
    ]

    private let queue = DispatchQueue(label: "in.stewardmd.endocapture", qos: .userInitiated)
    private var session: AVCaptureSession?
    private let ci = CIContext(options: [.useSoftwareRenderer: false])
    private var maxWidth: CGFloat = 960
    private var minGap: Double = 1.0 / 6.0
    private var lastSent: Double = 0
    private var observers: [NSObjectProtocol] = []

    // MARK: - Discovery

    private func externalDevices() -> [AVCaptureDevice] {
        if #available(iOS 17.0, *) {
            return AVCaptureDevice.DiscoverySession(deviceTypes: [.external], mediaType: .video, position: .unspecified).devices
        }
        return []
    }

    @objc func listSources(_ call: CAPPluginCall) {
        var supported = false
        if #available(iOS 17.0, *) { supported = true }
        let list = externalDevices().map { ["id": $0.uniqueID, "name": $0.localizedName] }
        call.resolve(["supported": supported, "sources": list])
    }

    @objc func clockNow(_ call: CAPPluginCall) {
        call.resolve(["uptimeMs": ProcessInfo.processInfo.systemUptime * 1000.0])
    }

    // MARK: - Capture

    @objc func start(_ call: CAPPluginCall) {
        let wanted = call.getString("id")
        maxWidth = CGFloat(max(320, min(1920, call.getInt("maxWidth") ?? 960)))
        minGap = 1.0 / Double(max(1, min(15, call.getInt("fps") ?? 6)))
        let devices = externalDevices()
        guard let dev = devices.first(where: { wanted == nil ? devices.count == 1 : $0.uniqueID == wanted }) else {
            call.reject("No external video device is connected.", "no-device"); return
        }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: begin(dev, call)
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { ok in
                DispatchQueue.main.async { ok ? self.begin(dev, call) : call.reject("Camera permission is off.", "permission") }
            }
        default: call.reject("Camera permission is off.", "permission")
        }
    }

    private func begin(_ dev: AVCaptureDevice, _ call: CAPPluginCall) {
        queue.async {
            self.teardown()
            let s = AVCaptureSession()
            s.beginConfiguration()
            guard let input = try? AVCaptureDeviceInput(device: dev), s.canAddInput(input) else {
                s.commitConfiguration(); call.reject("The capture device could not be opened.", "open"); return
            }
            s.addInput(input)
            let out = AVCaptureVideoDataOutput()
            out.alwaysDiscardsLateVideoFrames = true
            out.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
            out.setSampleBufferDelegate(self, queue: self.queue)
            guard s.canAddOutput(out) else { s.commitConfiguration(); call.reject("The capture device gave no video output.", "output"); return }
            s.addOutput(out)
            s.commitConfiguration()
            self.session = s
            self.lastSent = 0
            self.watch(s, device: dev)
            s.startRunning()
            let dims = CMVideoFormatDescriptionGetDimensions(dev.activeFormat.formatDescription)
            call.resolve(["ok": s.isRunning, "width": Int(dims.width), "height": Int(dims.height)])
            self.notifyListeners("endoState", data: ["state": s.isRunning ? "live" : "error"])
        }
    }

    private func watch(_ s: AVCaptureSession, device: AVCaptureDevice) {
        let nc = NotificationCenter.default
        observers.append(nc.addObserver(forName: .AVCaptureSessionRuntimeError, object: s, queue: nil) { [weak self] _ in
            self?.notifyListeners("endoState", data: ["state": "lost", "reason": "runtime-error"])
        })
        observers.append(nc.addObserver(forName: .AVCaptureDeviceWasDisconnected, object: device, queue: nil) { [weak self] _ in
            self?.notifyListeners("endoState", data: ["state": "lost", "reason": "disconnected"])
        })
    }

    @objc func stop(_ call: CAPPluginCall) {
        queue.async { self.teardown(); call.resolve(["ok": true]) }
    }

    private func teardown() {
        observers.forEach { NotificationCenter.default.removeObserver($0) }
        observers.removeAll()
        if let s = session { if s.isRunning { s.stopRunning() } }
        session = nil
    }

    // Downscale and send at most `fps` frames a second. Frames that arrive faster are dropped here,
    // not queued, so the bridge never falls behind the scope.
    public func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        let t = ProcessInfo.processInfo.systemUptime
        if t - lastSent < minGap { return }
        guard let px = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        var img = CIImage(cvPixelBuffer: px)
        let w = img.extent.width
        if w > maxWidth {
            let k = maxWidth / w
            img = img.transformed(by: CGAffineTransform(scaleX: k, y: k))
        }
        guard let cg = ci.createCGImage(img, from: img.extent),
              let data = UIImage(cgImage: cg).jpegData(compressionQuality: 0.8) else { return }
        lastSent = t
        // Sample time of the frame on the same uptime clock, when the buffer carries one.
        let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
        let ms = pts.isValid ? CMTimeGetSeconds(pts) * 1000.0 : t * 1000.0
        notifyListeners("endoFrame", data: ["jpeg": data.base64EncodedString(), "width": cg.width, "height": cg.height, "uptimeMs": ms])
    }

    deinit { teardown() }
}
