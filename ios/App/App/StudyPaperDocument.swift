import Foundation
import UIKit
import PDFKit
import PencilKit

// MARK: - Page Metadata

public struct StudyPageMeta {
    public let index: Int        // 0-based PDF index
    public let pageNumber: Int   // 1-based page position
    public let pageKey: Int      // Internal storage key (PDF: pageNumber; NB: doc.ord[index])
    public let size: CGSize      // Canonical page size in points (upright)
    public let style: String     // Blank / ruled / grid / dotgrid / cornell / mcq (+ -dark)
    public let hasInserts: Bool
    public let itemsOverlayImage: UIImage?
}

// MARK: - Notebook Vector Paper Page (N2)

/// Renders crisp vector notebook paper lines, dots, Cornell layout, or MCQ bubbles at any zoom level.
public final class StudyPaperPage: PDFPage {
    public let meta: StudyPageMeta
    private let pageRect: CGRect

    public init(meta: StudyPageMeta) {
        self.meta = meta
        self.pageRect = CGRect(origin: .zero, size: meta.size)
        super.init()
    }

    override public func bounds(for box: PDFDisplayBox) -> CGRect {
        return pageRect
    }

    override public func draw(with box: PDFDisplayBox, to context: CGContext) {
        let W = pageRect.width
        let H = pageRect.height
        let spec = StudyPaperSpec.make(style: meta.style, width: W, height: H)

        context.saveGState()
        // PDF contexts are bottom-left origin; flip into top-left paper coordinates matching JS `drawBg`.
        context.translateBy(x: 0, y: H)
        context.scaleBy(x: 1, y: -1)

        // Background
        context.setFillColor(StudyColorCodec.nativeColor(hex: spec.backgroundHex, alpha: 1.0).cgColor)
        context.fill(CGRect(origin: .zero, size: pageRect.size))

        // Ruled / grid / Cornell / margin strokes
        let strokeColor = StudyColorCodec.nativeColor(hex: spec.strokeHex, alpha: spec.strokeAlpha).cgColor
        context.setStrokeColor(strokeColor)
        context.setLineWidth(spec.lineWidth)

        if !spec.lines.isEmpty {
            context.beginPath()
            for line in spec.lines {
                context.move(to: CGPoint(x: line.x1, y: line.y1))
                context.addLine(to: CGPoint(x: line.x2, y: line.y2))
            }
            context.strokePath()
        }

        // Dotgrid dots
        if !spec.dots.isEmpty {
            let dotSize = max(1.0, W / 400.0)
            context.setFillColor(StudyColorCodec.nativeColor(hex: spec.dotHex, alpha: spec.dotAlpha).cgColor)
            for pt in spec.dots {
                context.fill(CGRect(x: pt.x, y: pt.y, width: dotSize, height: dotSize))
            }
        }

        // MCQ rectangles & answer bubbles
        if !spec.mcqRects.isEmpty {
            for r in spec.mcqRects {
                context.stroke(r)
            }
        }
        if !spec.mcqCircles.isEmpty {
            for c in spec.mcqCircles {
                context.strokeEllipse(in: c)
            }
        }

        context.restoreGState()
    }
}

// MARK: - Document Builder

public enum StudyDocumentBuilder {
    public struct BuildResult {
        public let document: PDFDocument
        public let pages: [StudyPageMeta]
    }

    public static func build(
        kind: String,
        pdfBase64: String?,
        rawPages: [[String: Any]]
    ) -> BuildResult? {
        if kind == "nb" {
            let doc = PDFDocument()
            var metas: [StudyPageMeta] = []
            let specs: [[String: Any]] = rawPages.isEmpty
                ? [["n": 1, "pageKey": 1, "w": 600.0, "h": 848.0, "style": "ruled"]]
                : rawPages

            for (idx, p) in specs.enumerated() {
                let pageNum = (p["n"] as? NSNumber)?.intValue ?? (idx + 1)
                let pageKey = (p["pageKey"] as? NSNumber)?.intValue ?? pageNum
                let w = max(120.0, (p["w"] as? NSNumber)?.doubleValue ?? 600.0)
                let h = max(160.0, (p["h"] as? NSNumber)?.doubleValue ?? 848.0)
                let style = (p["style"] as? String) ?? "ruled"
                let hasInserts = (p["hasInserts"] as? Bool) ?? false
                let overlayImg = decodePngBase64(p["itemsOverlayPngBase64"] as? String)

                let meta = StudyPageMeta(
                    index: idx,
                    pageNumber: pageNum,
                    pageKey: pageKey,
                    size: CGSize(width: w, height: h),
                    style: style,
                    hasInserts: hasInserts,
                    itemsOverlayImage: overlayImg
                )
                let page = StudyPaperPage(meta: meta)
                doc.insert(page, at: idx)
                metas.append(meta)
            }
            return BuildResult(document: doc, pages: metas)
        }

        // Imported PDF
        guard let b64 = pdfBase64, !b64.isEmpty,
              let data = Data(base64Encoded: b64, options: .ignoreUnknownCharacters),
              let doc = PDFDocument(data: data),
              doc.pageCount > 0 else {
            return nil
        }

        var metaByIndex: [Int: [String: Any]] = [:]
        for (idx, p) in rawPages.enumerated() {
            let pageNum = (p["n"] as? NSNumber)?.intValue ?? (idx + 1)
            metaByIndex[pageNum - 1] = p
        }

        var metas: [StudyPageMeta] = []
        metas.reserveCapacity(doc.pageCount)
        for idx in 0..<doc.pageCount {
            guard let pdfPage = doc.page(at: idx) else { continue }
            var box = pdfPage.bounds(for: .cropBox)
            if box.width <= 0 || box.height <= 0 {
                box = pdfPage.bounds(for: .mediaBox)
            }
            let rot = ((pdfPage.rotation % 360) + 360) % 360
            let canonicalSize: CGSize = (rot == 90 || rot == 270)
                ? CGSize(width: box.height, height: box.width)
                : box.size

            let pInfo = metaByIndex[idx] ?? [:]
            let pageKey = (pInfo["pageKey"] as? NSNumber)?.intValue ?? (idx + 1)
            let hasInserts = (pInfo["hasInserts"] as? Bool) ?? false
            let overlayImg = decodePngBase64(pInfo["itemsOverlayPngBase64"] as? String)

            metas.append(StudyPageMeta(
                index: idx,
                pageNumber: idx + 1,
                pageKey: pageKey,
                size: canonicalSize,
                style: "blank",
                hasInserts: hasInserts,
                itemsOverlayImage: overlayImg
            ))
        }
        return BuildResult(document: doc, pages: metas)
    }

    private static func decodePngBase64(_ dataUrl: String?) -> UIImage? {
        guard var raw = dataUrl, !raw.isEmpty else { return nil }
        if let comma = raw.firstIndex(of: ",") {
            raw = String(raw[raw.index(after: comma)...])
        }
        guard let data = Data(base64Encoded: raw, options: .ignoreUnknownCharacters) else { return nil }
        return UIImage(data: data)
    }
}

// MARK: - Ephemeral Laser & Hold-to-Straighten Overlay (N5, N6)

public enum StudyLaserMode: String {
    case fade5s = "fade5"
    case keep = "keep"
}

public struct StudyLaserPath {
    public var points: [CGPoint] // normalized 0..1
    public var colorHex: String
    public var mode: StudyLaserMode
    public var createdAt: CFTimeInterval
    public var endedAt: CFTimeInterval?
}

/// Non-persistent overlay drawn above PKCanvasView for Laser trails/dots and Hold-to-Straighten feedback.
/// Never writes into PencilKit drawing or IndexedDB strokes.
public final class StudyEphemeralOverlayView: UIView {
    public var referenceSize: CGSize = CGSize(width: 600, height: 848)
    private var completedPaths: [StudyLaserPath] = []
    private var activePath: StudyLaserPath?
    private var displayLink: CADisplayLink?
    public var onRequestToolChangeClear: (() -> Void)?

    // Brief preview flash when hold-to-straighten snaps a shape
    private var snapPulsePath: UIBezierPath?
    private var snapPulseUntil: CFTimeInterval = 0

    public var isLaserInteractionActive: Bool = false {
        didSet {
            isUserInteractionEnabled = isLaserInteractionActive
        }
    }

    public var laserColorHex: String = StudyPalette.laserColors[0]
    public var laserMode: StudyLaserMode = .fade5s
    public var onLaserTouchSeenPencil: (() -> Void)?

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .clear
        isOpaque = false
        isUserInteractionEnabled = false
        isMultipleTouchEnabled = false
        contentMode = .redraw
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    deinit {
        displayLink?.invalidate()
    }

    override public func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard isLaserInteractionActive, let t = touches.first else {
            super.touchesBegan(touches, with: event)
            return
        }
        if t.type == .pencil { onLaserTouchSeenPencil?() }
        beginLaser(at: t.location(in: self))
    }

    override public func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard isLaserInteractionActive, let t = touches.first else {
            super.touchesMoved(touches, with: event)
            return
        }
        moveLaser(to: t.location(in: self))
    }

    override public func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard isLaserInteractionActive else {
            super.touchesEnded(touches, with: event)
            return
        }
        endLaser()
    }

    override public func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard isLaserInteractionActive else {
            super.touchesCancelled(touches, with: event)
            return
        }
        endLaser()
    }

    public func clearAll() {
        completedPaths.removeAll()
        activePath = nil
        snapPulsePath = nil
        stopDisplayLinkIfIdle()
        setNeedsDisplay()
    }

    public func flashSnapPreview(pts: [[Double]]) {
        guard pts.count >= 2 else { return }
        let path = UIBezierPath()
        for (idx, p) in pts.enumerated() {
            let cg = CGPoint(x: CGFloat(p[0]) * bounds.width, y: CGFloat(p[1]) * bounds.height)
            if idx == 0 { path.move(to: cg) } else { path.addLine(to: cg) }
        }
        snapPulsePath = path
        snapPulseUntil = CACurrentMediaTime() + (UIAccessibility.isReduceMotionEnabled ? 0.15 : 0.35)
        ensureDisplayLink()
        setNeedsDisplay()
    }

    public func beginLaser(at pointInView: CGPoint) {
        let norm = normalize(pointInView)
        activePath = StudyLaserPath(
            points: [norm],
            colorHex: laserColorHex,
            mode: laserMode,
            createdAt: CACurrentMediaTime(),
            endedAt: nil
        )
        ensureDisplayLink()
        setNeedsDisplay()
    }

    public func moveLaser(to pointInView: CGPoint) {
        guard activePath != nil else { return }
        let norm = normalize(pointInView)
        if let last = activePath?.points.last {
            let dx = (norm.x - last.x) * bounds.width
            let dy = (norm.y - last.y) * bounds.height
            if hypot(dx, dy) < 1.5 { return }
        }
        activePath?.points.append(norm)
        setNeedsDisplay()
    }

    public func endLaser() {
        guard var p = activePath else { return }
        p.endedAt = CACurrentMediaTime()
        completedPaths.append(p)
        activePath = nil
        ensureDisplayLink()
        setNeedsDisplay()
    }

    private func normalize(_ pt: CGPoint) -> CGPoint {
        let w = max(1, bounds.width)
        let h = max(1, bounds.height)
        return CGPoint(
            x: max(0, min(1, pt.x / w)),
            y: max(0, min(1, pt.y / h))
        )
    }

    private func ensureDisplayLink() {
        guard displayLink == nil else { return }
        let link = CADisplayLink(target: self, selector: #selector(tick))
        link.add(to: .main, forMode: .common)
        displayLink = link
    }

    private func stopDisplayLinkIfIdle() {
        let now = CACurrentMediaTime()
        let hasFading = completedPaths.contains { $0.mode == .fade5s }
        let hasPulse = snapPulsePath != nil && now < snapPulseUntil
        if !hasFading && !hasPulse && activePath == nil {
            displayLink?.invalidate()
            displayLink = nil
        }
    }

    @objc private func tick() {
        let now = CACurrentMediaTime()
        // Remove finished 5s fade strokes (4.4 s hold + 0.6 s fade = 5.0 s total matching laserStrokeAlpha)
        completedPaths.removeAll { path in
            guard path.mode == .fade5s, let lift = path.endedAt else { return false }
            return (now - lift) >= 5.0
        }
        if now >= snapPulseUntil {
            snapPulsePath = nil
        }
        setNeedsDisplay()
        stopDisplayLinkIfIdle()
    }

    override public func draw(_ rect: CGRect) {
        let now = CACurrentMediaTime()
        var list = completedPaths
        if let active = activePath {
            list.append(active)
        }

        for item in list {
            let alpha: CGFloat
            if item.mode == .keep || item.endedAt == nil {
                alpha = 0.92
            } else {
                let age = now - (item.endedAt ?? now)
                if age >= 5.0 { continue }
                if age <= 4.4 {
                    alpha = 0.92
                } else {
                    alpha = CGFloat(max(0.0, (5.0 - age) / 0.6)) * 0.92
                }
            }
            drawLaserStroke(item, alpha: alpha)
        }

        if let pulse = snapPulsePath, now < snapPulseUntil {
            let remaining = CGFloat(max(0.0, (snapPulseUntil - now) / 0.35))
            StudyColorCodec.nativeColor(hex: StudyPalette.toolbarGoldHex, alpha: remaining * 0.55).setStroke()
            pulse.lineWidth = 4.0
            pulse.lineCapStyle = .round
            pulse.lineJoinStyle = .round
            pulse.stroke()
        }
    }

    private func drawLaserStroke(_ item: StudyLaserPath, alpha: CGFloat) {
        guard let first = item.points.first else { return }
        let path = UIBezierPath()
        let w = bounds.width
        let h = bounds.height
        let p0 = CGPoint(x: first.x * w, y: first.y * h)
        path.move(to: p0)
        if item.points.count == 1 {
            path.addLine(to: CGPoint(x: p0.x + 0.5, y: p0.y))
        } else {
            for pt in item.points.dropFirst() {
                path.addLine(to: CGPoint(x: pt.x * w, y: pt.y * h))
            }
        }
        path.lineCapStyle = .round
        path.lineJoinStyle = .round

        let coreColor = StudyColorCodec.nativeColor(hex: item.colorHex, alpha: alpha)
        let outerColor = StudyColorCodec.nativeColor(hex: item.colorHex, alpha: alpha * 0.28)

        outerColor.setStroke()
        path.lineWidth = max(8.0, w * 0.014)
        path.stroke()

        coreColor.setStroke()
        path.lineWidth = max(3.0, w * 0.0055)
        path.stroke()
    }
}

// MARK: - Per-Page PDFKit Overlay Container (N2, N3, N10)

/// Hosts optional read-only classic inserts underneath a vector `PKCanvasView` + laser overlay.
public final class StudyPageOverlayContainer: UIView {
    public let meta: StudyPageMeta
    public let canvasView: PKCanvasView
    public let itemsImageView: UIImageView
    public let ephemeralOverlay: StudyEphemeralOverlayView
    private var lastAppliedSize: CGSize = .zero

    public init(meta: StudyPageMeta) {
        self.meta = meta
        self.canvasView = PKCanvasView(frame: CGRect(origin: .zero, size: meta.size))
        self.itemsImageView = UIImageView(frame: CGRect(origin: .zero, size: meta.size))
        self.ephemeralOverlay = StudyEphemeralOverlayView(frame: CGRect(origin: .zero, size: meta.size))
        super.init(frame: CGRect(origin: .zero, size: meta.size))

        backgroundColor = .clear
        isOpaque = false
        clipsToBounds = false

        itemsImageView.backgroundColor = .clear
        itemsImageView.contentMode = .scaleToFill
        itemsImageView.isUserInteractionEnabled = false
        itemsImageView.image = meta.itemsOverlayImage
        itemsImageView.isHidden = (meta.itemsOverlayImage == nil)
        addSubview(itemsImageView)

        canvasView.backgroundColor = .clear
        canvasView.isOpaque = false
        canvasView.isScrollEnabled = false
        canvasView.showsVerticalScrollIndicator = false
        canvasView.showsHorizontalScrollIndicator = false
        canvasView.contentInsetAdjustmentBehavior = .never
        canvasView.bouncesZoom = false
        addSubview(canvasView)

        ephemeralOverlay.referenceSize = meta.size
        addSubview(ephemeralOverlay)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    override public func layoutSubviews() {
        super.layoutSubviews()
        let ref = meta.size
        guard ref.width > 0, ref.height > 0, bounds.width > 0, bounds.height > 0 else { return }

        itemsImageView.frame = bounds
        ephemeralOverlay.frame = bounds

        // Keep PKCanvasView internal stroke coordinates in canonical `meta.size` regardless of whether
        // PDFKit zooms via layer transform or resized bounds.
        let sx = bounds.width / ref.width
        let sy = bounds.height / ref.height
        if abs(sx - 1.0) < 0.005 && abs(sy - 1.0) < 0.005 {
            canvasView.transform = .identity
            canvasView.frame = bounds
        } else {
            canvasView.bounds = CGRect(origin: .zero, size: ref)
            canvasView.center = CGPoint(x: bounds.midX, y: bounds.midY)
            canvasView.transform = CGAffineTransform(scaleX: sx, y: sy)
        }
        lastAppliedSize = bounds.size
    }
}
