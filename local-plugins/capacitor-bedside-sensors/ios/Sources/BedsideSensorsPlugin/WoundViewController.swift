import ARKit
import UIKit

/// Freeze one depth frame, draw around the wound with a finger, and add up the surface inside the outline (DepthArea).
/// The picture and the depth stay in memory and go when the screen closes.
@available(iOS 15.0, *)
final class WoundViewController: UIViewController, ARSessionDelegate {
    private let session = ARSession()
    private let picture = UIImageView()
    private let ink = CAShapeLayer()
    private let label = UILabel()
    private let mainButton = UIButton(type: .system)
    private let closeButton = UIButton(type: .system)
    private var frozen: ARFrame?
    private var line: [CGPoint] = []
    private var busy = false
    private let context = CIContext()
    private let heading: String
    private let done: (Double?) -> Void
    private var finished = false

    init(heading: String, done: @escaping (Double?) -> Void) {
        self.heading = heading
        self.done = done
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
    }

    required init?(coder: NSCoder) { nil }

    static var supported: Bool { ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth) }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        picture.contentMode = .scaleAspectFit
        picture.isUserInteractionEnabled = true
        ink.strokeColor = UIColor.systemYellow.cgColor
        ink.fillColor = UIColor.systemYellow.withAlphaComponent(0.2).cgColor
        ink.lineWidth = 3
        picture.layer.addSublayer(ink)
        picture.addGestureRecognizer(UIPanGestureRecognizer(target: self, action: #selector(draw(_:))))
        label.textColor = .white
        label.numberOfLines = 0
        label.textAlignment = .center
        label.font = .preferredFont(forTextStyle: .headline)
        label.text = heading + "\nHold 20 to 40 cm away, straight on, then freeze."
        for (button, title, action) in [(mainButton, "Freeze", #selector(nextStep)), (closeButton, "Close", #selector(cancel))] {
            button.setTitle(title, for: .normal)
            button.titleLabel?.font = .preferredFont(forTextStyle: .title3)
            button.backgroundColor = UIColor(white: 0.15, alpha: 1)
            button.tintColor = .white
            button.layer.cornerRadius = 14
            button.addTarget(self, action: action, for: .touchUpInside)
        }
        [picture, label, mainButton, closeButton].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; view.addSubview($0) }
        let g = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            label.topAnchor.constraint(equalTo: g.topAnchor, constant: 8),
            label.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 16),
            label.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -16),
            picture.topAnchor.constraint(equalTo: label.bottomAnchor, constant: 8),
            picture.leadingAnchor.constraint(equalTo: g.leadingAnchor),
            picture.trailingAnchor.constraint(equalTo: g.trailingAnchor),
            picture.bottomAnchor.constraint(equalTo: mainButton.topAnchor, constant: -12),
            closeButton.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 16),
            closeButton.bottomAnchor.constraint(equalTo: g.bottomAnchor, constant: -12),
            closeButton.heightAnchor.constraint(equalToConstant: 54),
            mainButton.leadingAnchor.constraint(equalTo: closeButton.trailingAnchor, constant: 12),
            mainButton.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -16),
            mainButton.bottomAnchor.constraint(equalTo: closeButton.bottomAnchor),
            mainButton.heightAnchor.constraint(equalToConstant: 54),
            mainButton.widthAnchor.constraint(equalTo: closeButton.widthAnchor)
        ])
        session.delegate = self
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        run()
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        session.pause()
    }

    private func run() {
        let c = ARWorldTrackingConfiguration()
        c.frameSemantics = .sceneDepth
        session.run(c)
    }

    private func image(_ frame: ARFrame) -> UIImage? {
        let ci = CIImage(cvPixelBuffer: frame.capturedImage)
        guard let cg = context.createCGImage(ci, from: ci.extent) else { return nil }
        return UIImage(cgImage: cg, scale: 1, orientation: .right) // the camera picture lies on its side in portrait
    }

    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        guard frozen == nil, !busy else { return }
        busy = true
        picture.image = image(frame)
        busy = false
    }

    @objc private func nextStep() {
        if frozen == nil {
            guard let f = session.currentFrame, f.sceneDepth != nil else { label.text = "No depth yet. Move a little and try again."; return }
            frozen = f
            session.pause()
            label.text = "Draw around the edge with one finger."
            mainButton.setTitle("Measure", for: .normal)
            return
        }
        guard line.count > 8, let f = frozen, let r = measure(f) else { label.text = "Draw the whole edge first."; return }
        guard r.missing <= 0.2 else {
            label.text = "Too little depth inside the outline. Freeze again, closer and without shine."
            frozen = nil
            line = []
            ink.path = nil
            mainButton.setTitle("Freeze", for: .normal)
            run()
            return
        }
        finish(r.cm2)
    }

    @objc private func cancel() { finish(nil) }

    private func finish(_ cm2: Double?) {
        guard !finished else { return }
        finished = true
        dismiss(animated: true) { self.done(cm2) }
    }

    @objc private func draw(_ g: UIPanGestureRecognizer) {
        guard frozen != nil else { return }
        if g.state == .began { line = [] }
        line.append(g.location(in: picture))
        let p = UIBezierPath()
        line.enumerated().forEach { $0.offset == 0 ? p.move(to: $0.element) : p.addLine(to: $0.element) }
        if g.state == .ended { p.close() }
        ink.path = p.cgPath
    }

    private func measure(_ f: ARFrame) -> DepthArea.Result? {
        guard let depth = f.sceneDepth else { return nil }
        let map = depth.depthMap
        CVPixelBufferLockBaseAddress(map, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(map, .readOnly) }
        let w = CVPixelBufferGetWidth(map), h = CVPixelBufferGetHeight(map), row = CVPixelBufferGetBytesPerRow(map)
        guard let base = CVPixelBufferGetBaseAddress(map) else { return nil }
        var values = [Float](repeating: 0, count: w * h)
        for y in 0..<h {
            let line = base.advanced(by: y * row).assumingMemoryBound(to: Float32.self)
            for x in 0..<w { values[y * w + x] = line[x] }
        }
        if let trust = depth.confidenceMap {
            CVPixelBufferLockBaseAddress(trust, .readOnly)
            defer { CVPixelBufferUnlockBaseAddress(trust, .readOnly) }
            if let b = CVPixelBufferGetBaseAddress(trust), CVPixelBufferGetWidth(trust) == w, CVPixelBufferGetHeight(trust) == h {
                let r = CVPixelBufferGetBytesPerRow(trust)
                for y in 0..<h {
                    let line = b.advanced(by: y * r).assumingMemoryBound(to: UInt8.self)
                    for x in 0..<w where Int(line[x]) == ARConfidenceLevel.low.rawValue { values[y * w + x] = 0 }
                }
            }
        }
        // From the picture on screen (portrait, aspect fit) to the depth picture (on its side).
        let size = f.camera.imageResolution, view = picture.bounds.size
        let scale = min(view.width / size.height, view.height / size.width)
        let shown = CGSize(width: size.height * scale, height: size.width * scale)
        let left = (view.width - shown.width) / 2, top = (view.height - shown.height) / 2
        let outline = line.map { p -> (Double, Double) in
            let u = (p.y - top) / shown.height, v = 1 - (p.x - left) / shown.width
            return (Double(u) * Double(w), Double(v) * Double(h))
        }
        let k = f.camera.intrinsics, sx = Double(w) / Double(size.width), sy = Double(h) / Double(size.height)
        let lens = DepthArea.Lens(fx: Double(k[0][0]) * sx, fy: Double(k[1][1]) * sy, cx: Double(k[2][0]) * sx, cy: Double(k[2][1]) * sy)
        return DepthArea.area(depth: values, width: w, height: h, lens: lens, outline: outline)
    }
}
