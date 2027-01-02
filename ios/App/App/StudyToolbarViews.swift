import Foundation
import UIKit
import PDFKit

// MARK: - Active Tool State

public enum StudyEditorTool: String {
    case pen
    case highlighter
    case eraser
    case lasso
    case laser
}

public enum StudyEraserMode: String {
    case wholeStroke = "stroke"
    case partial = "partial"
}

// MARK: - Swatch Button (44x44 tap target enclosing crisp color circle)

private final class StudySwatchButton: UIButton {
    let colorHex: String
    private let dotView = UIView()
    private let ringLayer = CAShapeLayer()

    init(colorHex: String) {
        self.colorHex = colorHex
        super.init(frame: CGRect(x: 0, y: 0, width: 44, height: 44))
        backgroundColor = .clear
        accessibilityLabel = "Color \(colorHex)"

        dotView.isUserInteractionEnabled = false
        dotView.backgroundColor = StudyColorCodec.nativeColor(hex: colorHex)
        dotView.layer.cornerRadius = 12
        dotView.layer.borderWidth = 1
        dotView.layer.borderColor = UIColor.white.withAlphaComponent(0.4).cgColor
        addSubview(dotView)

        ringLayer.fillColor = UIColor.clear.cgColor
        ringLayer.strokeColor = StudyColorCodec.nativeColor(hex: StudyPalette.toolbarGoldHex).cgColor
        ringLayer.lineWidth = 2.5
        ringLayer.isHidden = true
        layer.addSublayer(ringLayer)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    override var intrinsicContentSize: CGSize {
        return CGSize(width: 44, height: 44)
    }

    override var isSelected: Bool {
        didSet {
            ringLayer.isHidden = !isSelected
            accessibilityTraits = isSelected ? [.button, .selected] : [.button]
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let dotSize: CGFloat = 24
        dotView.frame = CGRect(
            x: (bounds.width - dotSize) / 2,
            y: (bounds.height - dotSize) / 2,
            width: dotSize,
            height: dotSize
        )
        let ringRect = dotView.frame.insetBy(dx: -4, dy: -4)
        ringLayer.path = UIBezierPath(ovalIn: ringRect).cgPath
    }
}

// MARK: - Navy/Gold Toolbar Container (N4, N5, N10)

public protocol StudyToolbarDelegate: AnyObject {
    func toolbarDidTapBack(_ toolbar: StudyToolbarView)
    func toolbarDidTapUndo(_ toolbar: StudyToolbarView)
    func toolbarDidTapRedo(_ toolbar: StudyToolbarView)
    func toolbarDidTapThumbnails(_ toolbar: StudyToolbarView)
    func toolbarDidTapMore(_ toolbar: StudyToolbarView)
    func toolbar(_ toolbar: StudyToolbarView, didSelectTool tool: StudyEditorTool)
    func toolbar(_ toolbar: StudyToolbarView, didSelectColorHex hex: String, for tool: StudyEditorTool)
    func toolbar(_ toolbar: StudyToolbarView, didChangeWidthRatio ratio: Double, for tool: StudyEditorTool)
    func toolbar(_ toolbar: StudyToolbarView, didSelectEraserMode mode: StudyEraserMode)
    func toolbar(_ toolbar: StudyToolbarView, didChangeEraserWidth width: CGFloat)
    func toolbar(_ toolbar: StudyToolbarView, didSelectLaserMode mode: StudyLaserMode)
    func toolbarDidTapClearLaser(_ toolbar: StudyToolbarView)
    func toolbarDidToggleFingerDrawing(_ toolbar: StudyToolbarView)
}

public final class StudyToolbarView: UIView {
    public weak var delegate: StudyToolbarDelegate?

    private let navyColor = StudyColorCodec.nativeColor(hex: StudyPalette.toolbarNavyHex)
    private let goldColor = StudyColorCodec.nativeColor(hex: StudyPalette.toolbarGoldHex)
    private let darkInkColor = StudyColorCodec.nativeColor(hex: "#141c33")
    private let borderHairline = UIColor.white.withAlphaComponent(0.16)

    // Row 1 controls
    private let backButton = UIButton(type: .system)
    private let undoButton = UIButton(type: .system)
    private let redoButton = UIButton(type: .system)
    private let titleLabel = UILabel()
    private let pagePillButton = UIButton(type: .system)
    private let inputPolicyButton = UIButton(type: .system)
    private let thumbsButton = UIButton(type: .system)
    private let moreButton = UIButton(type: .system)

    // Row 2 tool strip & contextual strip
    private let row2Scroll = UIScrollView()
    private let row2Stack = UIStackView()
    private var toolButtons: [StudyEditorTool: UIButton] = [:]
    private let contextStack = UIStackView()
    private let widthSlider = UISlider()
    private let widthReadout = UILabel()
    private var swatchButtons: [StudySwatchButton] = []
    private var eraserModeButtons: [StudyEraserMode: UIButton] = [:]
    private var laserModeButtons: [StudyLaserMode: UIButton] = [:]
    private let clearLaserButton = UIButton(type: .system)

    // Exposed for PencilKit double-tap color/attributes actions (N4)
    public private(set) var activeTool: StudyEditorTool = .pen
    private var penColorHex: String = StudyPalette.penColors[0]
    private var hlColorHex: String = StudyPalette.hlColors[0]
    private var laserColorHex: String = StudyPalette.laserColors[0]
    private var penWidthRatio: Double = 0.0032
    private var hlWidthRatio: Double = 0.024
    private var eraserMode: StudyEraserMode = .wholeStroke
    private var eraserWidth: CGFloat = 18.0
    private var laserMode: StudyLaserMode = .fade5s

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = navyColor
        buildUI()
        rebuildContextStrip()
        syncToolSelectionUI()
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    private func buildUI() {
        let rootStack = UIStackView()
        rootStack.axis = .vertical
        rootStack.spacing = 0
        rootStack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(rootStack)

        NSLayoutConstraint.activate([
            rootStack.topAnchor.constraint(equalTo: safeAreaLayoutGuide.topAnchor),
            rootStack.leadingAnchor.constraint(equalTo: safeAreaLayoutGuide.leadingAnchor),
            rootStack.trailingAnchor.constraint(equalTo: safeAreaLayoutGuide.trailingAnchor),
            rootStack.bottomAnchor.constraint(equalTo: bottomAnchor)
        ])

        // Row 1: Navigation & document controls
        let row1 = UIView()
        row1.translatesAutoresizingMaskIntoConstraints = false
        row1.heightAnchor.constraint(equalToConstant: 52).isActive = true
        rootStack.addArrangedSubview(row1)

        configureNavButton(backButton, symbol: "chevron.left", title: nil, a11y: "Back to library", action: #selector(onBack))
        configureNavButton(undoButton, symbol: "arrow.uturn.backward", title: nil, a11y: "Undo", action: #selector(onUndo))
        configureNavButton(redoButton, symbol: "arrow.uturn.forward", title: nil, a11y: "Redo", action: #selector(onRedo))
        configureNavButton(thumbsButton, symbol: "square.grid.2x2", title: nil, a11y: "Page thumbnails", action: #selector(onThumbs))
        configureNavButton(moreButton, symbol: "ellipsis", title: nil, a11y: "More options and classic view", action: #selector(onMore))

        inputPolicyButton.translatesAutoresizingMaskIntoConstraints = false
        inputPolicyButton.layer.cornerRadius = 10
        inputPolicyButton.layer.borderWidth = 1
        inputPolicyButton.layer.borderColor = borderHairline.cgColor
        inputPolicyButton.titleLabel?.font = .preferredFont(forTextStyle: .caption1)
        inputPolicyButton.titleLabel?.adjustsFontForContentSizeCategory = true
        inputPolicyButton.contentEdgeInsets = UIEdgeInsets(top: 6, left: 10, bottom: 6, right: 10)
        inputPolicyButton.addTarget(self, action: #selector(onToggleInputPolicy), for: .touchUpInside)
        inputPolicyButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        inputPolicyButton.heightAnchor.constraint(equalToConstant: 44).isActive = true

        titleLabel.font = .preferredFont(forTextStyle: .headline)
        titleLabel.adjustsFontForContentSizeCategory = true
        titleLabel.textColor = .white
        titleLabel.lineBreakMode = .byTruncatingTail
        titleLabel.textAlignment = .center
        titleLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)

        pagePillButton.translatesAutoresizingMaskIntoConstraints = false
        pagePillButton.setTitleColor(.white, for: .normal)
        pagePillButton.backgroundColor = UIColor.black.withAlphaComponent(0.22)
        pagePillButton.layer.cornerRadius = 10
        pagePillButton.titleLabel?.font = .monospacedDigitSystemFont(ofSize: 13, weight: .semibold)
        pagePillButton.contentEdgeInsets = UIEdgeInsets(top: 6, left: 10, bottom: 6, right: 10)
        pagePillButton.addTarget(self, action: #selector(onThumbs), for: .touchUpInside)
        pagePillButton.accessibilityLabel = "Current page"
        pagePillButton.accessibilityHint = "Opens page thumbnails"
        pagePillButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 48).isActive = true
        pagePillButton.heightAnchor.constraint(equalToConstant: 44).isActive = true

        let leftStack = UIStackView(arrangedSubviews: [backButton, undoButton, redoButton])
        leftStack.axis = .horizontal
        leftStack.spacing = 8
        leftStack.alignment = .center

        let centerStack = UIStackView(arrangedSubviews: [titleLabel, pagePillButton])
        centerStack.axis = .horizontal
        centerStack.spacing = 8
        centerStack.alignment = .center

        let rightStack = UIStackView(arrangedSubviews: [inputPolicyButton, thumbsButton, moreButton])
        rightStack.axis = .horizontal
        rightStack.spacing = 8
        rightStack.alignment = .center

        for v in [leftStack, centerStack, rightStack] {
            v.translatesAutoresizingMaskIntoConstraints = false
            row1.addSubview(v)
        }

        NSLayoutConstraint.activate([
            leftStack.leadingAnchor.constraint(equalTo: row1.leadingAnchor, constant: 10),
            leftStack.centerYAnchor.constraint(equalTo: row1.centerYAnchor),

            rightStack.trailingAnchor.constraint(equalTo: row1.trailingAnchor, constant: -10),
            rightStack.centerYAnchor.constraint(equalTo: row1.centerYAnchor),

            centerStack.centerYAnchor.constraint(equalTo: row1.centerYAnchor),
            centerStack.centerXAnchor.constraint(equalTo: row1.centerXAnchor).withPriority(.defaultLow),
            centerStack.leadingAnchor.constraint(greaterThanOrEqualTo: leftStack.trailingAnchor, constant: 8),
            centerStack.trailingAnchor.constraint(lessThanOrEqualTo: rightStack.leadingAnchor, constant: -8)
        ])

        // Hairline separator between top nav row and tool strip
        let sep = UIView()
        sep.backgroundColor = borderHairline
        sep.heightAnchor.constraint(equalToConstant: 1 / UIScreen.main.scale).isActive = true
        rootStack.addArrangedSubview(sep)

        // Row 2: Scrollable GoodNotes-style tool + attribute strip
        row2Scroll.showsHorizontalScrollIndicator = false
        row2Scroll.alwaysBounceHorizontal = true
        row2Scroll.translatesAutoresizingMaskIntoConstraints = false
        row2Scroll.heightAnchor.constraint(equalToConstant: 54).isActive = true
        rootStack.addArrangedSubview(row2Scroll)

        row2Stack.axis = .horizontal
        row2Stack.spacing = 8
        row2Stack.alignment = .center
        row2Stack.translatesAutoresizingMaskIntoConstraints = false
        row2Scroll.addSubview(row2Stack)

        NSLayoutConstraint.activate([
            row2Stack.topAnchor.constraint(equalTo: row2Scroll.contentLayoutGuide.topAnchor),
            row2Stack.bottomAnchor.constraint(equalTo: row2Scroll.contentLayoutGuide.bottomAnchor),
            row2Stack.leadingAnchor.constraint(equalTo: row2Scroll.contentLayoutGuide.leadingAnchor, constant: 12),
            row2Stack.trailingAnchor.constraint(equalTo: row2Scroll.contentLayoutGuide.trailingAnchor, constant: -12),
            row2Stack.heightAnchor.constraint(equalTo: row2Scroll.frameLayoutGuide.heightAnchor)
        ])

        let toolDefs: [(StudyEditorTool, String, String)] = [
            (.pen, "pencil.tip", "Pen"),
            (.highlighter, "highlighter", "Highlighter"),
            (.eraser, "eraser.fill", "Eraser"),
            (.lasso, "lasso", "Lasso"),
            (.laser, "smallcircle.filled.circle", "Laser")
        ]
        for (idx, item) in toolDefs.enumerated() {
            let btn = UIButton(type: .system)
            btn.translatesAutoresizingMaskIntoConstraints = false
            btn.layer.cornerRadius = 10
            btn.widthAnchor.constraint(equalToConstant: 44).isActive = true
            btn.heightAnchor.constraint(equalToConstant: 44).isActive = true
            let cfg = UIImage.SymbolConfiguration(pointSize: 18, weight: .semibold)
            btn.setImage(UIImage(systemName: item.1, withConfiguration: cfg), for: .normal)
            btn.accessibilityLabel = item.2
            btn.tag = idx
            btn.addTarget(self, action: #selector(onToolButton(_:)), for: .touchUpInside)
            toolButtons[item.0] = btn
            row2Stack.addArrangedSubview(btn)
        }

        let vDiv = UIView()
        vDiv.backgroundColor = borderHairline
        vDiv.translatesAutoresizingMaskIntoConstraints = false
        vDiv.widthAnchor.constraint(equalToConstant: 1).isActive = true
        vDiv.heightAnchor.constraint(equalToConstant: 28).isActive = true
        row2Stack.addArrangedSubview(vDiv)

        contextStack.axis = .horizontal
        contextStack.spacing = 8
        contextStack.alignment = .center
        row2Stack.addArrangedSubview(contextStack)

        // Bottom hairline
        let bottomLine = UIView()
        bottomLine.backgroundColor = UIColor.black.withAlphaComponent(0.25)
        bottomLine.heightAnchor.constraint(equalToConstant: 1 / UIScreen.main.scale).isActive = true
        rootStack.addArrangedSubview(bottomLine)
    }

    private func configureNavButton(
        _ btn: UIButton,
        symbol: String,
        title: String?,
        a11y: String,
        action: Selector
    ) {
        btn.translatesAutoresizingMaskIntoConstraints = false
        let cfg = UIImage.SymbolConfiguration(pointSize: 17, weight: .semibold)
        btn.setImage(UIImage(systemName: symbol, withConfiguration: cfg), for: .normal)
        if let t = title {
            btn.setTitle(" " + t, for: .normal)
            btn.titleLabel?.font = .preferredFont(forTextStyle: .subheadline)
        }
        btn.tintColor = .white
        btn.layer.cornerRadius = 10
        btn.accessibilityLabel = a11y
        btn.widthAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        btn.heightAnchor.constraint(equalToConstant: 44).isActive = true
        btn.addTarget(self, action: action, for: .touchUpInside)
    }

    // MARK: - Public Sync API

    public func setDocumentTitle(_ title: String, currentPage: Int, totalPages: Int) {
        titleLabel.text = title
        pagePillButton.setTitle("\(currentPage) / \(max(1, totalPages))", for: .normal)
        pagePillButton.accessibilityValue = "Page \(currentPage) of \(max(1, totalPages))"
    }

    public func setUndoRedoState(canUndo: Bool, canRedo: Bool) {
        undoButton.isEnabled = canUndo
        undoButton.alpha = canUndo ? 1.0 : 0.38
        redoButton.isEnabled = canRedo
        redoButton.alpha = canRedo ? 1.0 : 0.38
    }

    public func setInputPolicy(fingerDraws: Bool, pencilSeen: Bool) {
        let sym = fingerDraws ? "hand.draw" : "applepencil"
        let cfg = UIImage.SymbolConfiguration(pointSize: 15, weight: .semibold)
        let img = UIImage(systemName: sym, withConfiguration: cfg)
            ?? UIImage(systemName: "pencil.and.outline", withConfiguration: cfg)
        inputPolicyButton.setImage(img, for: .normal)
        let compact = traitCollection.horizontalSizeClass == .compact
        inputPolicyButton.setTitle(compact ? nil : (fingerDraws ? " Touch" : " Pencil"), for: .normal)
        if fingerDraws {
            inputPolicyButton.backgroundColor = UIColor.white.withAlphaComponent(0.14)
            inputPolicyButton.tintColor = .white
            inputPolicyButton.setTitleColor(.white, for: .normal)
        } else {
            inputPolicyButton.backgroundColor = goldColor
            inputPolicyButton.tintColor = darkInkColor
            inputPolicyButton.setTitleColor(darkInkColor, for: .normal)
        }
        inputPolicyButton.accessibilityLabel = fingerDraws ? "Touch draws ink" : "Apple Pencil only"
        inputPolicyButton.accessibilityHint = pencilSeen ? "Tap to allow or disable finger drawing" : "Tap to switch Pencil-only mode"
    }

    public func selectTool(_ tool: StudyEditorTool) {
        activeTool = tool
        syncToolSelectionUI()
        rebuildContextStrip()
    }

    public func setCurrentColorHex(_ hex: String, for tool: StudyEditorTool) {
        switch tool {
        case .pen: penColorHex = hex
        case .highlighter: hlColorHex = hex
        case .laser: laserColorHex = hex
        default: break
        }
        for sb in swatchButtons {
            sb.isSelected = (sb.colorHex.caseInsensitiveCompare(hex) == .orderedSame)
        }
    }

    public func setWidthRatio(_ ratio: Double, for tool: StudyEditorTool) {
        if tool == .pen { penWidthRatio = ratio }
        if tool == .highlighter { hlWidthRatio = ratio }
        if activeTool == tool {
            widthSlider.value = Float(ratio)
            widthReadout.text = formatWidthLabel(ratio)
        }
    }

    public func highlightAttributesForPencilAction() {
        let targetX = widthSlider.frame.midX
        if targetX > 0 {
            let pt = widthSlider.convert(CGPoint(x: widthSlider.bounds.midX, y: widthSlider.bounds.midY), to: row2Scroll)
            let desiredX = max(0, min(row2Scroll.contentSize.width - row2Scroll.bounds.width, pt.x - row2Scroll.bounds.width / 2))
            row2Scroll.setContentOffset(CGPoint(x: desiredX, y: 0), animated: !UIAccessibility.isReduceMotionEnabled)
        }
        guard !UIAccessibility.isReduceMotionEnabled else { return }
        UIView.animate(withDuration: 0.14, animations: {
            self.contextStack.transform = CGAffineTransform(scaleX: 1.04, y: 1.04)
        }) { _ in
            UIView.animate(withDuration: 0.14) {
                self.contextStack.transform = .identity
            }
        }
    }

    // MARK: - Context Strip

    private func syncToolSelectionUI() {
        for (tool, btn) in toolButtons {
            let on = (tool == activeTool)
            btn.backgroundColor = on ? goldColor : UIColor.white.withAlphaComponent(0.10)
            btn.tintColor = on ? darkInkColor : .white
            btn.accessibilityTraits = on ? [.button, .selected] : [.button]
        }
    }

    private func rebuildContextStrip() {
        contextStack.arrangedSubviews.forEach { v in
            contextStack.removeArrangedSubview(v)
            v.removeFromSuperview()
        }
        swatchButtons.removeAll()
        eraserModeButtons.removeAll()
        laserModeButtons.removeAll()

        switch activeTool {
        case .pen, .highlighter:
            let colors = (activeTool == .pen) ? StudyPalette.penColors : StudyPalette.hlColors
            let selected = (activeTool == .pen) ? penColorHex : hlColorHex
            for hex in colors {
                let sb = StudySwatchButton(colorHex: hex)
                sb.isSelected = (hex.caseInsensitiveCompare(selected) == .orderedSame)
                sb.addTarget(self, action: #selector(onSwatchTap(_:)), for: .touchUpInside)
                swatchButtons.append(sb)
                contextStack.addArrangedSubview(sb)
            }

            widthSlider.translatesAutoresizingMaskIntoConstraints = false
            widthSlider.minimumTrackTintColor = goldColor
            widthSlider.maximumTrackTintColor = UIColor.white.withAlphaComponent(0.28)
            widthSlider.thumbTintColor = .white
            if activeTool == .pen {
                widthSlider.minimumValue = 0.0012
                widthSlider.maximumValue = 0.012
                widthSlider.value = Float(penWidthRatio)
            } else {
                widthSlider.minimumValue = 0.008
                widthSlider.maximumValue = 0.055
                widthSlider.value = Float(hlWidthRatio)
            }
            widthSlider.accessibilityLabel = "Stroke width"
            widthSlider.removeTarget(nil, action: nil, for: .valueChanged)
            widthSlider.addTarget(self, action: #selector(onInkWidthChanged(_:)), for: .valueChanged)
            widthSlider.widthAnchor.constraint(equalToConstant: 108).isActive = true
            widthSlider.heightAnchor.constraint(equalToConstant: 44).isActive = true
            contextStack.addArrangedSubview(widthSlider)

            widthReadout.textColor = .white
            widthReadout.font = .monospacedDigitSystemFont(ofSize: 12, weight: .medium)
            widthReadout.text = formatWidthLabel(Double(widthSlider.value))
            widthReadout.widthAnchor.constraint(greaterThanOrEqualToConstant: 36).isActive = true
            contextStack.addArrangedSubview(widthReadout)

        case .eraser:
            let modes: [(StudyEraserMode, String)] = [
                (.wholeStroke, "Stroke"),
                (.partial, "Partial")
            ]
            for (m, label) in modes {
                let btn = makePillButton(label: label, active: eraserMode == m)
                btn.tag = (m == .wholeStroke) ? 0 : 1
                btn.addTarget(self, action: #selector(onEraserModeTap(_:)), for: .touchUpInside)
                eraserModeButtons[m] = btn
                contextStack.addArrangedSubview(btn)
            }
            widthSlider.translatesAutoresizingMaskIntoConstraints = false
            widthSlider.minimumTrackTintColor = goldColor
            widthSlider.maximumTrackTintColor = UIColor.white.withAlphaComponent(0.28)
            widthSlider.thumbTintColor = .white
            widthSlider.minimumValue = 6
            widthSlider.maximumValue = 36
            widthSlider.value = Float(eraserWidth)
            widthSlider.accessibilityLabel = "Eraser size"
            widthSlider.removeTarget(nil, action: nil, for: .valueChanged)
            widthSlider.addTarget(self, action: #selector(onEraserWidthChanged(_:)), for: .valueChanged)
            widthSlider.widthAnchor.constraint(equalToConstant: 96).isActive = true
            widthSlider.heightAnchor.constraint(equalToConstant: 44).isActive = true
            contextStack.addArrangedSubview(widthSlider)

        case .lasso:
            let lbl = UILabel()
            lbl.text = "Circle ink to move, resize, or delete"
            lbl.font = .preferredFont(forTextStyle: .footnote)
            lbl.adjustsFontForContentSizeCategory = true
            lbl.textColor = UIColor.white.withAlphaComponent(0.88)
            contextStack.addArrangedSubview(lbl)

        case .laser:
            for hex in StudyPalette.laserColors {
                let sb = StudySwatchButton(colorHex: hex)
                sb.isSelected = (hex.caseInsensitiveCompare(laserColorHex) == .orderedSame)
                sb.addTarget(self, action: #selector(onSwatchTap(_:)), for: .touchUpInside)
                swatchButtons.append(sb)
                contextStack.addArrangedSubview(sb)
            }
            let fadeBtn = makePillButton(label: "Fade in 5 s", active: laserMode == .fade5s)
            fadeBtn.tag = 0
            fadeBtn.addTarget(self, action: #selector(onLaserModeTap(_:)), for: .touchUpInside)
            laserModeButtons[.fade5s] = fadeBtn
            contextStack.addArrangedSubview(fadeBtn)

            let keepBtn = makePillButton(label: "Keep", active: laserMode == .keep)
            keepBtn.tag = 1
            keepBtn.addTarget(self, action: #selector(onLaserModeTap(_:)), for: .touchUpInside)
            laserModeButtons[.keep] = keepBtn
            contextStack.addArrangedSubview(keepBtn)

            clearLaserButton.translatesAutoresizingMaskIntoConstraints = false
            clearLaserButton.setTitle("Clear", for: .normal)
            clearLaserButton.setTitleColor(.white, for: .normal)
            clearLaserButton.backgroundColor = UIColor.white.withAlphaComponent(0.14)
            clearLaserButton.layer.cornerRadius = 10
            clearLaserButton.titleLabel?.font = .preferredFont(forTextStyle: .caption1)
            clearLaserButton.contentEdgeInsets = UIEdgeInsets(top: 6, left: 12, bottom: 6, right: 12)
            clearLaserButton.heightAnchor.constraint(equalToConstant: 44).isActive = true
            clearLaserButton.addTarget(self, action: #selector(onClearLaserTap), for: .touchUpInside)
            contextStack.addArrangedSubview(clearLaserButton)
        }
    }

    private func makePillButton(label: String, active: Bool) -> UIButton {
        let btn = UIButton(type: .system)
        btn.translatesAutoresizingMaskIntoConstraints = false
        btn.setTitle(label, for: .normal)
        btn.titleLabel?.font = .systemFont(ofSize: 13, weight: .semibold)
        btn.layer.cornerRadius = 10
        btn.contentEdgeInsets = UIEdgeInsets(top: 6, left: 12, bottom: 6, right: 12)
        btn.heightAnchor.constraint(equalToConstant: 44).isActive = true
        btn.widthAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        stylePill(btn, active: active)
        return btn
    }

    private func stylePill(_ btn: UIButton, active: Bool) {
        btn.backgroundColor = active ? goldColor : UIColor.white.withAlphaComponent(0.12)
        btn.setTitleColor(active ? darkInkColor : .white, for: .normal)
        btn.accessibilityTraits = active ? [.button, .selected] : [.button]
    }

    private func formatWidthLabel(_ ratio: Double) -> String {
        let pt = ratio * 600.0
        return String(format: "%.1fpt", pt)
    }

    // MARK: - Actions

    @objc private func onBack() { delegate?.toolbarDidTapBack(self) }
    @objc private func onUndo() { delegate?.toolbarDidTapUndo(self) }
    @objc private func onRedo() { delegate?.toolbarDidTapRedo(self) }
    @objc private func onThumbs() { delegate?.toolbarDidTapThumbnails(self) }
    @objc private func onMore() { delegate?.toolbarDidTapMore(self) }
    @objc private func onToggleInputPolicy() { delegate?.toolbarDidToggleFingerDrawing(self) }
    @objc private func onClearLaserTap() { delegate?.toolbarDidTapClearLaser(self) }

    @objc private func onToolButton(_ sender: UIButton) {
        let order: [StudyEditorTool] = [.pen, .highlighter, .eraser, .lasso, .laser]
        guard sender.tag >= 0, sender.tag < order.count else { return }
        let tool = order[sender.tag]
        selectTool(tool)
        delegate?.toolbar(self, didSelectTool: tool)
    }

    @objc private func onSwatchTap(_ sender: StudySwatchButton) {
        setCurrentColorHex(sender.colorHex, for: activeTool)
        delegate?.toolbar(self, didSelectColorHex: sender.colorHex, for: activeTool)
    }

    @objc private func onInkWidthChanged(_ sender: UISlider) {
        let r = Double(sender.value)
        if activeTool == .pen { penWidthRatio = r }
        if activeTool == .highlighter { hlWidthRatio = r }
        widthReadout.text = formatWidthLabel(r)
        delegate?.toolbar(self, didChangeWidthRatio: r, for: activeTool)
    }

    @objc private func onEraserModeTap(_ sender: UIButton) {
        eraserMode = (sender.tag == 0) ? .wholeStroke : .partial
        for (m, b) in eraserModeButtons { stylePill(b, active: m == eraserMode) }
        delegate?.toolbar(self, didSelectEraserMode: eraserMode)
    }

    @objc private func onEraserWidthChanged(_ sender: UISlider) {
        eraserWidth = CGFloat(sender.value)
        delegate?.toolbar(self, didChangeEraserWidth: eraserWidth)
    }

    @objc private func onLaserModeTap(_ sender: UIButton) {
        laserMode = (sender.tag == 0) ? .fade5s : .keep
        for (m, b) in laserModeButtons { stylePill(b, active: m == laserMode) }
        delegate?.toolbar(self, didSelectLaserMode: laserMode)
    }
}

// MARK: - Page Thumbnails Modal (N4)

public final class StudyThumbnailsViewController: UIViewController, UICollectionViewDataSource, UICollectionViewDelegateFlowLayout {
    private let document: PDFDocument
    private let metas: [StudyPageMeta]
    private let currentPageNumber: Int
    private let onSelectPage: (Int) -> Void

    private var collectionView: UICollectionView!

    public init(
        document: PDFDocument,
        metas: [StudyPageMeta],
        currentPageNumber: Int,
        onSelectPage: @escaping (Int) -> Void
    ) {
        self.document = document
        self.metas = metas
        self.currentPageNumber = currentPageNumber
        self.onSelectPage = onSelectPage
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    override public func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = StudyColorCodec.nativeColor(hex: "#0D1D23")

        let header = UIView()
        header.backgroundColor = StudyColorCodec.nativeColor(hex: StudyPalette.toolbarNavyHex)
        header.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(header)

        let titleLbl = UILabel()
        titleLbl.text = "Pages (\(metas.count))"
        titleLbl.font = .preferredFont(forTextStyle: .headline)
        titleLbl.textColor = .white
        titleLbl.translatesAutoresizingMaskIntoConstraints = false
        header.addSubview(titleLbl)

        let closeBtn = UIButton(type: .system)
        closeBtn.setImage(UIImage(systemName: "xmark"), for: .normal)
        closeBtn.tintColor = .white
        closeBtn.accessibilityLabel = "Close pages"
        closeBtn.translatesAutoresizingMaskIntoConstraints = false
        closeBtn.addTarget(self, action: #selector(closeTapped), for: .touchUpInside)
        header.addSubview(closeBtn)

        let layout = UICollectionViewFlowLayout()
        layout.minimumInteritemSpacing = 12
        layout.minimumLineSpacing = 16
        layout.sectionInset = UIEdgeInsets(top: 16, left: 16, bottom: 24, right: 16)
        collectionView = UICollectionView(frame: .zero, collectionViewLayout: layout)
        collectionView.backgroundColor = .clear
        collectionView.dataSource = self
        collectionView.delegate = self
        collectionView.register(StudyThumbnailCell.self, forCellWithReuseIdentifier: StudyThumbnailCell.reuseId)
        collectionView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(collectionView)

        NSLayoutConstraint.activate([
            header.topAnchor.constraint(equalTo: view.topAnchor),
            header.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            header.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            header.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 52),

            titleLbl.centerXAnchor.constraint(equalTo: header.centerXAnchor),
            titleLbl.bottomAnchor.constraint(equalTo: header.bottomAnchor, constant: -14),

            closeBtn.trailingAnchor.constraint(equalTo: header.trailingAnchor, constant: -12),
            closeBtn.centerYAnchor.constraint(equalTo: titleLbl.centerYAnchor),
            closeBtn.widthAnchor.constraint(equalToConstant: 44),
            closeBtn.heightAnchor.constraint(equalToConstant: 44),

            collectionView.topAnchor.constraint(equalTo: header.bottomAnchor),
            collectionView.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            collectionView.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            collectionView.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
    }

    @objc private func closeTapped() {
        dismiss(animated: true)
    }

    public func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int {
        return metas.count
    }

    public func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell {
        let cell = collectionView.dequeueReusableCell(withReuseIdentifier: StudyThumbnailCell.reuseId, for: indexPath) as! StudyThumbnailCell
        let meta = metas[indexPath.item]
        let page = document.page(at: indexPath.item)
        let thumb = page?.thumbnail(of: CGSize(width: 240, height: 340), for: .cropBox)
        cell.configure(
            pageNumber: meta.pageNumber,
            image: thumb,
            isCurrent: meta.pageNumber == currentPageNumber
        )
        return cell
    }

    public func collectionView(_ collectionView: UICollectionView, didSelectItemAt indexPath: IndexPath) {
        let pageNum = metas[indexPath.item].pageNumber
        dismiss(animated: true) { [onSelectPage] in
            onSelectPage(pageNum)
        }
    }

    public func collectionView(_ collectionView: UICollectionView, layout collectionViewLayout: UICollectionViewLayout, sizeForItemAt indexPath: IndexPath) -> CGSize {
        let w = collectionView.bounds.width
        let cols: CGFloat = w >= 700 ? 4 : 2
        let spacing: CGFloat = 12 * (cols - 1) + 32
        let itemW = floor((w - spacing) / cols)
        return CGSize(width: itemW, height: itemW * 1.38 + 26)
    }
}

private final class StudyThumbnailCell: UICollectionViewCell {
    static let reuseId = "StudyThumbnailCell"
    private let imageView = UIImageView()
    private let badgeLabel = UILabel()

    override init(frame: CGRect) {
        super.init(frame: frame)
        imageView.contentMode = .scaleAspectFit
        imageView.backgroundColor = .white
        imageView.layer.cornerRadius = 8
        imageView.clipsToBounds = true
        imageView.layer.borderWidth = 2
        imageView.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(imageView)

        badgeLabel.font = .monospacedDigitSystemFont(ofSize: 13, weight: .semibold)
        badgeLabel.textColor = .white
        badgeLabel.textAlignment = .center
        badgeLabel.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(badgeLabel)

        NSLayoutConstraint.activate([
            imageView.topAnchor.constraint(equalTo: contentView.topAnchor),
            imageView.leadingAnchor.constraint(equalTo: contentView.leadingAnchor),
            imageView.trailingAnchor.constraint(equalTo: contentView.trailingAnchor),
            imageView.bottomAnchor.constraint(equalTo: badgeLabel.topAnchor, constant: -6),

            badgeLabel.leadingAnchor.constraint(equalTo: contentView.leadingAnchor),
            badgeLabel.trailingAnchor.constraint(equalTo: contentView.trailingAnchor),
            badgeLabel.bottomAnchor.constraint(equalTo: contentView.bottomAnchor),
            badgeLabel.heightAnchor.constraint(equalToConstant: 20)
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    func configure(pageNumber: Int, image: UIImage?, isCurrent: Bool) {
        imageView.image = image
        let gold = StudyColorCodec.nativeColor(hex: StudyPalette.toolbarGoldHex)
        imageView.layer.borderColor = isCurrent ? gold.cgColor : UIColor.white.withAlphaComponent(0.18).cgColor
        badgeLabel.text = "Page \(pageNumber)"
        badgeLabel.textColor = isCurrent ? gold : .white
    }
}

private extension NSLayoutConstraint {
    func withPriority(_ p: UILayoutPriority) -> NSLayoutConstraint {
        priority = p
        return self
    }
}
