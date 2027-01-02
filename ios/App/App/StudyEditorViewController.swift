import Foundation
import UIKit
import PDFKit
import PencilKit

// MARK: - Passive Hold-to-Straighten & Pencil Observer Gesture (N3, N6)

private final class StudyPassiveTouchMonitor: UIGestureRecognizer, UIGestureRecognizerDelegate {
    var onTouchBegan: ((UITouch, UIView) -> Void)?
    var onTouchMoved: ((UITouch, UIView) -> Void)?
    var onTouchEnded: ((UITouch, UIView) -> Void)?
    var onPencilSeen: (() -> Void)?

    override init(target: Any?, action: Selector?) {
        super.init(target: target, action: action)
        cancelsTouchesInView = false
        delaysTouchesBegan = false
        delaysTouchesEnded = false
        requiresExclusiveTouchType = false
        delegate = self
    }

    override func canPrevent(_ preventedGestureRecognizer: UIGestureRecognizer) -> Bool {
        return false
    }

    override func canBePrevented(by preventingGestureRecognizer: UIGestureRecognizer) -> Bool {
        return false
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        super.touchesBegan(touches, with: event)
        guard let v = view, let t = touches.first else { return }
        if t.type == .pencil { onPencilSeen?() }
        onTouchBegan?(t, v)
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        super.touchesMoved(touches, with: event)
        guard let v = view, let t = touches.first else { return }
        if t.type == .pencil { onPencilSeen?() }
        onTouchMoved?(t, v)
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        super.touchesEnded(touches, with: event)
        if let v = view, let t = touches.first {
            onTouchEnded?(t, v)
        }
        state = .failed
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        super.touchesCancelled(touches, with: event)
        if let v = view, let t = touches.first {
            onTouchEnded?(t, v)
        }
        state = .failed
    }

    func gestureRecognizer(
        _ gestureRecognizer: UIGestureRecognizer,
        shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
    ) -> Bool {
        return true
    }
}

// MARK: - Document-Level Undo Entry (N8)

private struct StudyUndoEntry {
    let pageKey: Int
    let beforeEntries: [StudyTrackedStroke]
    let afterEntries: [StudyTrackedStroke]
    let added: [StudyTrackedStroke]
    let removed: [StudyTrackedStroke]
}

// MARK: - Main Editor Controller (N1 - N8, N10)

public struct StudyEditorPayload {
    public let docId: String
    public let title: String
    public let kind: String
    public let initialPage: Int
    public let pencilSeen: Bool
    public let pages: [StudyPageMeta]
    public let pdfDocument: PDFDocument
    public let strokesByPageKey: [Int: [StudyStrokeRecord]]
}

public protocol StudyEditorEventDelegate: AnyObject {
    func studyEditor(
        _ editor: StudyEditorViewController,
        didEmitStrokes docId: String,
        action: String,
        put: [[String: Any]],
        gone: [String]
    )
    func studyEditor(
        _ editor: StudyEditorViewController,
        didClose docId: String,
        reason: String,
        page: Int,
        pencilSeen: Bool
    )
}

public final class StudyEditorViewController: UIViewController {
    private let payload: StudyEditorPayload
    public weak var eventDelegate: StudyEditorEventDelegate?

    private let toolbar = StudyToolbarView()
    private let pdfView = PDFView()
    private let insertsChipButton = UIButton(type: .system)

    // Per-page state keyed by `meta.pageKey`
    private var metaByKey: [Int: StudyPageMeta] = [:]
    private var keyByPDFPageId: [ObjectIdentifier: Int] = [:]
    private var overlayByKey: [Int: StudyPageOverlayContainer] = [:]
    private var trackerByKey: [Int: StudyPageStrokeTracker] = [:]

    // Active tool & styling state
    private var currentTool: StudyEditorTool = .pen
    private var previousTool: StudyEditorTool = .highlighter
    private var previousNonEraserTool: StudyEditorTool = .pen
    private var penColorHex: String = StudyPalette.penColors[0]
    private var hlColorHex: String = StudyPalette.hlColors[0]
    private var laserColorHex: String = StudyPalette.laserColors[0]
    private var penWidthRatio: Double = 0.0032
    private var hlWidthRatio: Double = 0.024
    private var eraserMode: StudyEraserMode = .wholeStroke
    private var eraserWidth: CGFloat = 18.0
    private var laserMode: StudyLaserMode = .fade5s

    // Pencil & finger input policy (N3)
    private var pencilSeen: Bool
    private var fingerDraws: Bool

    // Document-wide Undo / Redo stacks (one user action = one entry)
    private var undoStack: [StudyUndoEntry] = []
    private var redoStack: [StudyUndoEntry] = []
    private var isApplyingProgrammaticDrawing = false

    // Hold-to-straighten (N6)
    private var holdPageKey: Int?
    private var holdRawNormalizedPts: [[Double]] = []
    private var holdAnchorPoint: CGPoint = .zero
    private var holdTimer: Timer?
    private var armedSnapShapeByPageKey: [Int: StudyRecognizedShape] = [:]

    // Lifecycle & layout tracking
    private var currentPageNumber: Int = 1
    private var didJumpToInitialPage = false
    private var hasDismissed = false
    private var previousOrientationMask: UIInterfaceOrientationMask?
    private var pencilInteraction: UIPencilInteraction?
    private var currentInsertsChipHeightConstraint: NSLayoutConstraint?

    public init(payload: StudyEditorPayload) {
        self.payload = payload
        self.pencilSeen = payload.pencilSeen
        self.fingerDraws = !payload.pencilSeen
        self.currentPageNumber = max(1, min(payload.pages.count, payload.initialPage))
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen

        for meta in payload.pages {
            metaByKey[meta.pageKey] = meta
            if let page = payload.pdfDocument.page(at: meta.index) {
                keyByPDFPageId[ObjectIdentifier(page)] = meta.pageKey
            }
            let tracker = StudyPageStrokeTracker()
            let initialRecords = payload.strokesByPageKey[meta.pageKey] ?? []
            _ = tracker.seed(records: initialRecords, pageSize: meta.size)
            trackerByKey[meta.pageKey] = tracker
        }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    deinit {
        holdTimer?.invalidate()
        NotificationCenter.default.removeObserver(self)
    }

    override public func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = StudyColorCodec.nativeColor(hex: "#071318")

        // iPad allows landscape + portrait inside the editor; restore on close.
        if UIDevice.current.userInterfaceIdiom == .pad {
            previousOrientationMask = AppDelegate.orientationMask
            AppDelegate.orientationMask = .allButUpsideDown
        }

        setupToolbar()
        setupInsertsChip()
        setupPDFView()
        setupPencilInteraction()

        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handlePDFPageChanged),
            name: .PDFViewPageChanged,
            object: pdfView
        )

        syncHeaderMetadata()
        toolbar.selectTool(currentTool)
        toolbar.setInputPolicy(fingerDraws: fingerDraws, pencilSeen: pencilSeen)
        toolbar.setUndoRedoState(canUndo: false, canRedo: false)
    }

    override public func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        updatePDFZoomBounds()

        if !didJumpToInitialPage,
           currentPageNumber > 1,
           let page = payload.pdfDocument.page(at: currentPageNumber - 1) {
            didJumpToInitialPage = true
            DispatchQueue.main.async { [weak self] in
                guard let self = self else { return }
                self.pdfView.go(to: page)
                self.syncHeaderMetadata()
            }
        } else {
            didJumpToInitialPage = true
        }
    }

    override public func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        if isBeingDismissed || isMovingFromParent {
            restoreOrientationMaskIfNeeded()
        }
    }

    // MARK: - Setup

    private func setupToolbar() {
        toolbar.delegate = self
        toolbar.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(toolbar)

        NSLayoutConstraint.activate([
            toolbar.topAnchor.constraint(equalTo: view.topAnchor),
            toolbar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            toolbar.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
    }

    private func setupInsertsChip() {
        insertsChipButton.translatesAutoresizingMaskIntoConstraints = false
        insertsChipButton.setTitle("  Has inserts - open in classic view  ", for: .normal)
        insertsChipButton.setImage(UIImage(systemName: "square.on.square"), for: .normal)
        insertsChipButton.tintColor = StudyColorCodec.nativeColor(hex: StudyPalette.toolbarGoldHex)
        insertsChipButton.setTitleColor(.white, for: .normal)
        insertsChipButton.titleLabel?.font = .preferredFont(forTextStyle: .footnote)
        insertsChipButton.titleLabel?.adjustsFontForContentSizeCategory = true
        insertsChipButton.backgroundColor = StudyColorCodec.nativeColor(hex: StudyPalette.darkPaperHex)
        insertsChipButton.layer.cornerRadius = 12
        insertsChipButton.layer.borderWidth = 1
        insertsChipButton.layer.borderColor = StudyColorCodec.nativeColor(hex: StudyPalette.toolbarGoldHex).cgColor
        insertsChipButton.contentEdgeInsets = UIEdgeInsets(top: 8, left: 14, bottom: 8, right: 14)
        insertsChipButton.isHidden = true
        insertsChipButton.accessibilityLabel = "This page has inserts. Open in classic view to edit inserts."
        insertsChipButton.addTarget(self, action: #selector(onOpenClassicForInserts), for: .touchUpInside)
        view.addSubview(insertsChipButton)

        NSLayoutConstraint.activate([
            insertsChipButton.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            insertsChipButton.topAnchor.constraint(equalTo: toolbar.bottomAnchor, constant: 8),
            insertsChipButton.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)
        ])
    }

    private func setupPDFView() {
        pdfView.translatesAutoresizingMaskIntoConstraints = false
        pdfView.displayMode = .singlePageContinuous
        pdfView.displayDirection = .vertical
        pdfView.displaysPageBreaks = true
        pdfView.pageBreakMargins = UIEdgeInsets(top: 10, left: 10, bottom: 10, right: 10)
        pdfView.autoScales = true
        pdfView.backgroundColor = StudyColorCodec.nativeColor(hex: "#071318")
        pdfView.pageOverlayViewProvider = self
        pdfView.isInMarkupMode = true
        view.insertSubview(pdfView, belowSubview: insertsChipButton)

        NSLayoutConstraint.activate([
            pdfView.topAnchor.constraint(equalTo: toolbar.bottomAnchor),
            pdfView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            pdfView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            pdfView.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])

        pdfView.document = payload.pdfDocument
    }

    private func setupPencilInteraction() {
        let interaction = UIPencilInteraction()
        interaction.delegate = self
        view.addInteraction(interaction)
        self.pencilInteraction = interaction
    }

    private func updatePDFZoomBounds() {
        let fit = max(0.25, pdfView.scaleFactorForSizeToFit)
        pdfView.minScaleFactor = fit
        pdfView.maxScaleFactor = fit * 5.0
        if pdfView.scaleFactor < fit * 0.99 {
            pdfView.scaleFactor = fit
        }
    }

    private func syncHeaderMetadata() {
        if let cur = pdfView.currentPage {
            let idx = payload.pdfDocument.index(for: cur)
            if idx != NSNotFound {
                currentPageNumber = idx + 1
            }
        }
        toolbar.setDocumentTitle(
            payload.title,
            currentPage: currentPageNumber,
            totalPages: max(1, payload.pages.count)
        )
        let currentIdx = max(0, min(payload.pages.count - 1, currentPageNumber - 1))
        let hasInserts = payload.pages.indices.contains(currentIdx) ? payload.pages[currentIdx].hasInserts : false
        insertsChipButton.isHidden = !hasInserts
    }

    @objc private func handlePDFPageChanged() {
        syncHeaderMetadata()
    }

    private func restoreOrientationMaskIfNeeded() {
        if let prev = previousOrientationMask {
            AppDelegate.orientationMask = prev
            previousOrientationMask = nil
        }
    }

    // MARK: - Tool Application

    private func currentPKTool(forPageWidth pageWidth: CGFloat) -> PKTool {
        switch currentTool {
        case .pen:
            let w = StudyStrokeCodec.inkWidth(widthRatio: penWidthRatio, pageSize: CGSize(width: pageWidth, height: pageWidth))
            return PKInkingTool(.pen, color: StudyColorCodec.nativeColor(hex: penColorHex), width: w)
        case .highlighter:
            let w = StudyStrokeCodec.inkWidth(widthRatio: hlWidthRatio, pageSize: CGSize(width: pageWidth, height: pageWidth))
            return PKInkingTool(.marker, color: StudyColorCodec.nativeColor(hex: hlColorHex), width: w)
        case .eraser:
            if eraserMode == .wholeStroke {
                return PKEraserTool(.vector)
            } else {
                if #available(iOS 16.4, *) {
                    return PKEraserTool(.bitmap, width: eraserWidth)
                }
                return PKEraserTool(.bitmap)
            }
        case .lasso:
            return PKLassoTool()
        case .laser:
            let w = StudyStrokeCodec.inkWidth(widthRatio: penWidthRatio, pageSize: CGSize(width: pageWidth, height: pageWidth))
            return PKInkingTool(.pen, color: StudyColorCodec.nativeColor(hex: penColorHex), width: w)
        }
    }

    private func effectiveDrawingPolicy() -> PKCanvasViewDrawingPolicy {
        return fingerDraws ? .anyInput : .pencilOnly
    }

    private func applyStateToAllOverlays(clearLaserIfLeaving: Bool = false) {
        let isLaser = (currentTool == .laser)
        let policy = effectiveDrawingPolicy()
        for (_, overlay) in overlayByKey {
            if clearLaserIfLeaving {
                overlay.ephemeralOverlay.clearAll()
            }
            overlay.ephemeralOverlay.laserColorHex = laserColorHex
            overlay.ephemeralOverlay.laserMode = laserMode
            overlay.ephemeralOverlay.isLaserInteractionActive = isLaser
            overlay.canvasView.isUserInteractionEnabled = !isLaser
            overlay.canvasView.drawingPolicy = policy
            overlay.canvasView.tool = currentPKTool(forPageWidth: overlay.meta.size.width)
        }
    }

    private func markPencilSeen() {
        guard !pencilSeen else { return }
        pencilSeen = true
        fingerDraws = false
        toolbar.setInputPolicy(fingerDraws: fingerDraws, pencilSeen: pencilSeen)
        applyStateToAllOverlays()
    }

    // MARK: - Hold-to-Straighten Tracking (N6)

    private func cancelHoldTimer() {
        holdTimer?.invalidate()
        holdTimer = nil
    }

    private func handleHoldTouchBegan(_ touch: UITouch, on container: StudyPageOverlayContainer) {
        guard currentTool == .pen || currentTool == .highlighter else { return }
        if !fingerDraws && touch.type != .pencil { return }
        cancelHoldTimer()
        let pageKey = container.meta.pageKey
        armedSnapShapeByPageKey.removeValue(forKey: pageKey)
        holdPageKey = pageKey
        holdRawNormalizedPts.removeAll(keepingCapacity: true)
        let pt = touch.location(in: container.canvasView)
        holdAnchorPoint = pt
        let normForce = touch.maximumPossibleForce > 0
            ? min(1.0, max(0.0, touch.force / touch.maximumPossibleForce))
            : 0.5
        holdRawNormalizedPts.append(StudyStrokeCodec.normalizePoint(pt, pressure: normForce, pageSize: container.meta.size))
        scheduleHoldTimer(for: container)
    }

    private func handleHoldTouchMoved(_ touch: UITouch, on container: StudyPageOverlayContainer) {
        guard holdPageKey == container.meta.pageKey,
              (currentTool == .pen || currentTool == .highlighter) else { return }
        let pt = touch.location(in: container.canvasView)
        let normForce = touch.maximumPossibleForce > 0
            ? min(1.0, max(0.0, touch.force / touch.maximumPossibleForce))
            : 0.5
        holdRawNormalizedPts.append(StudyStrokeCodec.normalizePoint(pt, pressure: normForce, pageSize: container.meta.size))

        let dist = hypot(pt.x - holdAnchorPoint.x, pt.y - holdAnchorPoint.y)
        if dist > 6.5 {
            holdAnchorPoint = pt
            armedSnapShapeByPageKey.removeValue(forKey: container.meta.pageKey)
            scheduleHoldTimer(for: container)
        }
    }

    private func handleHoldTouchEnded(_ touch: UITouch, on container: StudyPageOverlayContainer) {
        cancelHoldTimer()
        if holdPageKey == container.meta.pageKey {
            holdPageKey = nil
        }
    }

    private func scheduleHoldTimer(for container: StudyPageOverlayContainer) {
        cancelHoldTimer()
        let pageKey = container.meta.pageKey
        holdTimer = Timer.scheduledTimer(withTimeInterval: 0.50, repeats: false) { [weak self, weak container] _ in
            guard let self = self, let container = container, self.holdPageKey == pageKey else { return }
            guard let recognized = StudyShapeRecognizer.recognize(
                pts: self.holdRawNormalizedPts,
                pageSize: container.meta.size
            ) else { return }

            self.armedSnapShapeByPageKey[pageKey] = recognized
            container.ephemeralOverlay.flashSnapPreview(pts: recognized.pts)
            let gen = UIImpactFeedbackGenerator(style: .light)
            gen.impactOccurred()
        }
    }

    // MARK: - Undo / Redo & Closing (N8, N10)

    private func performUndo() {
        guard let entry = undoStack.popLast() else { return }
        redoStack.append(entry)
        applyUndoRedo(entry: entry, undoing: true)
    }

    private func performRedo() {
        guard let entry = redoStack.popLast() else { return }
        undoStack.append(entry)
        applyUndoRedo(entry: entry, undoing: false)
    }

    private func applyUndoRedo(entry: StudyUndoEntry, undoing: Bool) {
        guard let tracker = trackerByKey[entry.pageKey],
              let meta = metaByKey[entry.pageKey] else { return }

        let targetEntries = undoing ? entry.beforeEntries : entry.afterEntries
        tracker.restore(entries: targetEntries)

        if let container = overlayByKey[entry.pageKey] {
            isApplyingProgrammaticDrawing = true
            container.canvasView.drawing = PKDrawing(strokes: targetEntries.map { $0.stroke })
            container.canvasView.undoManager?.removeAllActions()
            isApplyingProgrammaticDrawing = false
        }

        let putJSONs = (undoing ? entry.removed : entry.added).map { $0.record.toJSONDictionary() }
        let goneIDs = (undoing ? entry.added : entry.removed).map { $0.record.id }

        if let page = payload.pdfDocument.page(at: meta.index),
           !pdfView.visiblePages.contains(page) {
            pdfView.go(to: page)
        }

        toolbar.setUndoRedoState(canUndo: !undoStack.isEmpty, canRedo: !redoStack.isEmpty)
        eventDelegate?.studyEditor(
            self,
            didEmitStrokes: payload.docId,
            action: undoing ? "undo" : "redo",
            put: putJSONs,
            gone: goneIDs
        )
    }

    public func closeEditor(reason: String) {
        guard !hasDismissed else { return }
        hasDismissed = true
        cancelHoldTimer()

        // Final flush delta across any canvas with unsent changes (safety guard).
        var flushPut: [[String: Any]] = []
        var flushGone: [String] = []
        for (pageKey, container) in overlayByKey {
            guard let tracker = trackerByKey[pageKey] else { continue }
            let diff = tracker.applyNewDrawing(
                container.canvasView.drawing.strokes,
                docId: payload.docId,
                pageId: pageKey,
                pageSize: container.meta.size
            )
            flushPut.append(contentsOf: diff.putJSONs)
            flushGone.append(contentsOf: diff.goneIDs)
        }
        if !flushPut.isEmpty || !flushGone.isEmpty {
            eventDelegate?.studyEditor(
                self,
                didEmitStrokes: payload.docId,
                action: "flush",
                put: flushPut,
                gone: flushGone
            )
        }

        restoreOrientationMaskIfNeeded()
        let pageOut = currentPageNumber
        let seenOut = pencilSeen
        let docIdOut = payload.docId
        dismiss(animated: !UIAccessibility.isReduceMotionEnabled) { [weak self] in
            guard let self = self else { return }
            self.eventDelegate?.studyEditor(
                self,
                didClose: docIdOut,
                reason: reason,
                page: pageOut,
                pencilSeen: seenOut
            )
        }
    }

    @objc private func onOpenClassicForInserts() {
        closeEditor(reason: "more")
    }

    // MARK: - Testing / Inspection Helpers

    public func simulateToolSelect(_ tool: StudyEditorTool) {
        toolbar.selectTool(tool)
        toolbar(toolbar, didSelectTool: tool)
    }
}

// MARK: - PDFPageOverlayViewProvider (N2)

extension StudyEditorViewController: PDFPageOverlayViewProvider {
    public func pdfView(_ view: PDFView, overlayViewFor page: PDFPage) -> UIView? {
        guard let pageKey = keyByPDFPageId[ObjectIdentifier(page)],
              let meta = metaByKey[pageKey] else { return nil }

        if let cached = overlayByKey[pageKey] {
            return cached
        }

        let container = StudyPageOverlayContainer(meta: meta)
        let cv = container.canvasView
        cv.delegate = self
        cv.drawingPolicy = effectiveDrawingPolicy()
        cv.tool = currentPKTool(forPageWidth: meta.size.width)

        if let tracker = trackerByKey[pageKey], !tracker.entries.isEmpty {
            isApplyingProgrammaticDrawing = true
            cv.drawing = PKDrawing(strokes: tracker.entries.map { $0.stroke })
            cv.undoManager?.removeAllActions()
            isApplyingProgrammaticDrawing = false
        }

        container.ephemeralOverlay.laserColorHex = laserColorHex
        container.ephemeralOverlay.laserMode = laserMode
        container.ephemeralOverlay.isLaserInteractionActive = (currentTool == .laser)
        cv.isUserInteractionEnabled = (currentTool != .laser)
        container.ephemeralOverlay.onLaserTouchSeenPencil = { [weak self] in
            self?.markPencilSeen()
        }

        let holdMonitor = StudyPassiveTouchMonitor()
        holdMonitor.onPencilSeen = { [weak self] in
            self?.markPencilSeen()
        }
        holdMonitor.onTouchBegan = { [weak self, weak container] touch, _ in
            guard let self = self, let container = container else { return }
            self.handleHoldTouchBegan(touch, on: container)
        }
        holdMonitor.onTouchMoved = { [weak self, weak container] touch, _ in
            guard let self = self, let container = container else { return }
            self.handleHoldTouchMoved(touch, on: container)
        }
        holdMonitor.onTouchEnded = { [weak self, weak container] touch, _ in
            guard let self = self, let container = container else { return }
            self.handleHoldTouchEnded(touch, on: container)
        }
        cv.addGestureRecognizer(holdMonitor)

        overlayByKey[pageKey] = container
        return container
    }

    public func pdfView(_ pdfView: PDFView, willEndDisplayingOverlayView overlayView: UIView, for page: PDFPage) {
        // Keep `overlayByKey` cached or sync any pending drawing on recycle so scrolling never drops state.
        guard let pageKey = keyByPDFPageId[ObjectIdentifier(page)],
              let container = overlayView as? StudyPageOverlayContainer else { return }
        _ = trackerByKey[pageKey]
        container.ephemeralOverlay.clearAll()
    }
}

// MARK: - PKCanvasViewDelegate (N3, N6, N7, N8)

extension StudyEditorViewController: PKCanvasViewDelegate {
    public func canvasViewDrawingDidChange(_ canvasView: PKCanvasView) {
        guard !isApplyingProgrammaticDrawing else { return }
        guard let pair = overlayByKey.first(where: { $0.value.canvasView === canvasView }) else { return }
        let pageKey = pair.key
        let container = pair.value
        guard let tracker = trackerByKey[pageKey] else { return }

        let beforeEntries = tracker.entries
        var candidateStrokes = canvasView.drawing.strokes

        // Hold-to-straighten (N6): if hold timer armed a shape, replace the just-added freehand stroke cleanly.
        if let snapped = armedSnapShapeByPageKey.removeValue(forKey: pageKey),
           candidateStrokes.count > beforeEntries.count {
            let toolStr = (currentTool == .highlighter) ? "hl" : "pen"
            let colorStr = (currentTool == .highlighter) ? hlColorHex : penColorHex
            let wRatio = (currentTool == .highlighter) ? hlWidthRatio : penWidthRatio
            let snappedRecord = StudyStrokeRecord(
                id: StudyStrokeCodec.generateStrokeId(),
                doc: payload.docId,
                page: pageKey,
                tool: toolStr,
                color: colorStr,
                w: wRatio,
                pts: snapped.pts,
                gone: false,
                t: Int64(Date().timeIntervalSince1970 * 1000)
            )
            let snappedPK = StudyStrokeCodec.toPKStroke(record: snappedRecord, pageSize: container.meta.size)
            candidateStrokes[candidateStrokes.count - 1] = snappedPK
            isApplyingProgrammaticDrawing = true
            canvasView.drawing = PKDrawing(strokes: candidateStrokes)
            canvasView.undoManager?.removeAllActions()
            isApplyingProgrammaticDrawing = false
        } else {
            canvasView.undoManager?.removeAllActions()
        }

        let diff = tracker.applyNewDrawing(
            candidateStrokes,
            docId: payload.docId,
            pageId: pageKey,
            pageSize: container.meta.size
        )
        guard !diff.isEmpty else { return }

        let undoEntry = StudyUndoEntry(
            pageKey: pageKey,
            beforeEntries: beforeEntries,
            afterEntries: diff.nextEntries,
            added: diff.added,
            removed: diff.removed
        )
        undoStack.append(undoEntry)
        if undoStack.count > 200 { undoStack.removeFirst() }
        redoStack.removeAll()
        toolbar.setUndoRedoState(canUndo: !undoStack.isEmpty, canRedo: !redoStack.isEmpty)

        let actionKind: String
        if !diff.added.isEmpty && diff.removed.isEmpty {
            actionKind = "stroke"
        } else if diff.added.isEmpty && !diff.removed.isEmpty {
            actionKind = "erase"
        } else {
            actionKind = "split"
        }

        eventDelegate?.studyEditor(
            self,
            didEmitStrokes: payload.docId,
            action: actionKind,
            put: diff.putJSONs,
            gone: diff.goneIDs
        )
    }
}

// MARK: - StudyToolbarDelegate (N4, N5, N10)

extension StudyEditorViewController: StudyToolbarDelegate {
    public func toolbarDidTapBack(_ toolbar: StudyToolbarView) {
        closeEditor(reason: "back")
    }

    public func toolbarDidTapUndo(_ toolbar: StudyToolbarView) {
        performUndo()
    }

    public func toolbarDidTapRedo(_ toolbar: StudyToolbarView) {
        performRedo()
    }

    public func toolbarDidTapThumbnails(_ toolbar: StudyToolbarView) {
        let vc = StudyThumbnailsViewController(
            document: payload.pdfDocument,
            metas: payload.pages,
            currentPageNumber: currentPageNumber
        ) { [weak self] selectedPage in
            guard let self = self,
                  let page = self.payload.pdfDocument.page(at: selectedPage - 1) else { return }
            self.pdfView.go(to: page)
            self.syncHeaderMetadata()
        }
        present(vc, animated: !UIAccessibility.isReduceMotionEnabled)
    }

    public func toolbarDidTapMore(_ toolbar: StudyToolbarView) {
        let sheet = UIAlertController(
            title: payload.title,
            message: "Open the classic view for AI study chips, inserts, search, and page tools.",
            preferredStyle: .actionSheet
        )
        sheet.addAction(UIAlertAction(title: "Open Classic View", style: .default) { [weak self] _ in
            self?.closeEditor(reason: "more")
        })
        sheet.addAction(UIAlertAction(title: "Page Thumbnails", style: .default) { [weak self] _ in
            guard let self = self else { return }
            self.toolbarDidTapThumbnails(self.toolbar)
        })
        if currentTool == .laser {
            sheet.addAction(UIAlertAction(title: "Clear Laser Marks", style: .default) { [weak self] _ in
                self?.toolbarDidTapClearLaser(toolbar)
            })
        }
        sheet.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        if let pop = sheet.popoverPresentationController {
            pop.sourceView = toolbar
            pop.sourceRect = CGRect(x: toolbar.bounds.maxX - 36, y: toolbar.bounds.minY + 32, width: 24, height: 24)
        }
        present(sheet, animated: !UIAccessibility.isReduceMotionEnabled)
    }

    public func toolbar(_ toolbar: StudyToolbarView, didSelectTool tool: StudyEditorTool) {
        let leavingLaser = (currentTool == .laser && tool != .laser)
        if tool != currentTool {
            previousTool = currentTool
            if tool != .eraser {
                previousNonEraserTool = tool
            }
            currentTool = tool
        }
        applyStateToAllOverlays(clearLaserIfLeaving: leavingLaser)
    }

    public func toolbar(_ toolbar: StudyToolbarView, didSelectColorHex hex: String, for tool: StudyEditorTool) {
        switch tool {
        case .pen: penColorHex = hex
        case .highlighter: hlColorHex = hex
        case .laser: laserColorHex = hex
        default: break
        }
        applyStateToAllOverlays()
    }

    public func toolbar(_ toolbar: StudyToolbarView, didChangeWidthRatio ratio: Double, for tool: StudyEditorTool) {
        if tool == .pen { penWidthRatio = ratio }
        if tool == .highlighter { hlWidthRatio = ratio }
        applyStateToAllOverlays()
    }

    public func toolbar(_ toolbar: StudyToolbarView, didSelectEraserMode mode: StudyEraserMode) {
        eraserMode = mode
        applyStateToAllOverlays()
    }

    public func toolbar(_ toolbar: StudyToolbarView, didChangeEraserWidth width: CGFloat) {
        eraserWidth = width
        applyStateToAllOverlays()
    }

    public func toolbar(_ toolbar: StudyToolbarView, didSelectLaserMode mode: StudyLaserMode) {
        laserMode = mode
        applyStateToAllOverlays()
    }

    public func toolbarDidTapClearLaser(_ toolbar: StudyToolbarView) {
        for (_, overlay) in overlayByKey {
            overlay.ephemeralOverlay.clearAll()
        }
    }

    public func toolbarDidToggleFingerDrawing(_ toolbar: StudyToolbarView) {
        fingerDraws.toggle()
        toolbar.setInputPolicy(fingerDraws: fingerDraws, pencilSeen: pencilSeen)
        applyStateToAllOverlays()
    }
}

// MARK: - UIPencilInteractionDelegate (N4)

extension StudyEditorViewController: UIPencilInteractionDelegate {
    public func pencilInteractionDidTap(_ interaction: UIPencilInteraction) {
        markPencilSeen()
        handlePencilPreferredAction(UIPencilInteraction.preferredTapAction)
    }

    @available(iOS 17.5, *)
    public func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveTap tap: UIPencilInteraction.Tap) {
        markPencilSeen()
        handlePencilPreferredAction(UIPencilInteraction.preferredTapAction)
    }

    @available(iOS 17.5, *)
    public func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveSqueeze squeeze: UIPencilInteraction.Squeeze) {
        guard squeeze.phase == .ended else { return }
        markPencilSeen()
        handlePencilPreferredAction(UIPencilInteraction.preferredSqueezeAction)
    }

    private func handlePencilPreferredAction(_ action: UIPencilPreferredAction) {
        switch action {
        case .switchEraser:
            let next: StudyEditorTool = (currentTool == .eraser) ? previousNonEraserTool : .eraser
            toolbar.selectTool(next)
            toolbar(toolbar, didSelectTool: next)
        case .switchPrevious:
            let next = previousTool
            toolbar.selectTool(next)
            toolbar(toolbar, didSelectTool: next)
        case .showColorPalette, .showInkAttributes, .showContextualPalette:
            if currentTool != .pen && currentTool != .highlighter {
                toolbar.selectTool(.pen)
                toolbar(toolbar, didSelectTool: .pen)
            }
            toolbar.highlightAttributesForPencilAction()
        case .runSystemShortcut:
            let next = previousTool
            toolbar.selectTool(next)
            toolbar(toolbar, didSelectTool: next)
        case .ignore:
            break
        @unknown default:
            let next: StudyEditorTool = (currentTool == .eraser) ? previousNonEraserTool : .eraser
            toolbar.selectTool(next)
            toolbar(toolbar, didSelectTool: next)
        }
    }
}
