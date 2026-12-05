import Foundation
import CoreGraphics
#if canImport(PencilKit)
import PencilKit
#endif
#if canImport(UIKit)
import UIKit
public typealias StudyNativeColor = UIColor
#elseif canImport(AppKit)
import AppKit
public typealias StudyNativeColor = NSColor
#endif

// MARK: - Brand & Ink Palettes (shared with study-ink.js & study-insert.js)

public enum StudyPalette {
    /// GoodNotes-style top toolbar navy and gold accent chosen for Study.
    public static let toolbarNavyHex = "#3e4c72"
    public static let toolbarGoldHex = "#c9a227"
    /// Paper dark mode uses the fixed PrepNucleus dark green canvas.
    public static let darkPaperHex = "#0D1D23"
    public static let darkGridAccentHex = "#42CDB5"

    /// Exact match to PEN_COLORS in study-ink.js.
    public static let penColors: [String] = [
        "#111111", "#1a56db", "#d11a2a", "#168038", "#7b1fa2", "#ea580c",
        "#0e7490", "#b45309", "#be185d", "#334155", "#42cdb5", "#f5f0e6"
    ]

    /// Exact match to HL_COLORS in study-ink.js.
    public static let hlColors: [String] = [
        "#ffe14d", "#a7f3a0", "#6fdc6f", "#ff8fc8", "#ffb3d9", "#60a5fa",
        "#93c5fd", "#c084fc", "#fdba74", "#fde68a", "#5eead4", "#fca5a5"
    ]

    /// Exact match to LASER_COLORS in study-insert.js.
    public static let laserColors: [String] = [
        "#ff2d55", "#22c55e", "#3b82f6"
    ]

    public static let penWidthPresets: [Double] = [0.0016, 0.0032, 0.0064]
    public static let hlWidthPresets: [Double] = [0.014, 0.024, 0.038]
}

// MARK: - Hex / Color Utilities

public enum StudyColorCodec {
    public static func clamp(_ v: Double, _ lo: Double, _ hi: Double) -> Double {
        return Swift.max(lo, Swift.min(hi, v))
    }

    public static func parseHex(_ hex: String) -> (r: CGFloat, g: CGFloat, b: CGFloat)? {
        var s = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.hasPrefix("#") { s.removeFirst() }
        if s.count == 3 {
            let chars = Array(s)
            s = String([chars[0], chars[0], chars[1], chars[1], chars[2], chars[2]])
        }
        guard s.count == 6, let val = UInt64(s, radix: 16) else { return nil }
        let r = CGFloat((val >> 16) & 0xff) / 255.0
        let g = CGFloat((val >> 8) & 0xff) / 255.0
        let b = CGFloat(val & 0xff) / 255.0
        return (r, g, b)
    }

    public static func formatHex(r: CGFloat, g: CGFloat, b: CGFloat) -> String {
        let ri = Int(round(clamp(Double(r), 0, 1) * 255.0))
        let gi = Int(round(clamp(Double(g), 0, 1) * 255.0))
        let bi = Int(round(clamp(Double(b), 0, 1) * 255.0))
        return String(format: "#%02x%02x%02x", ri, gi, bi)
    }

    public static func normalizedHex(_ hex: String, fallback: String = "#111111") -> String {
        guard let c = parseHex(hex) else { return fallback }
        return formatHex(r: c.r, g: c.g, b: c.b)
    }

    #if canImport(UIKit) || canImport(AppKit)
    public static func nativeColor(hex: String, alpha: CGFloat = 1.0) -> StudyNativeColor {
        let rgb = parseHex(hex) ?? (0.067, 0.067, 0.067)
        if let srgb = CGColorSpace(name: CGColorSpace.sRGB),
           let cg = CGColor(colorSpace: srgb, components: [rgb.r, rgb.g, rgb.b, alpha]) {
            #if canImport(UIKit)
            return UIColor(cgColor: cg)
            #else
            return NSColor(cgColor: cg) ?? NSColor(srgbRed: rgb.r, green: rgb.g, blue: rgb.b, alpha: alpha)
            #endif
        }
        #if canImport(UIKit)
        return UIColor(red: rgb.r, green: rgb.g, blue: rgb.b, alpha: alpha)
        #else
        return NSColor(srgbRed: rgb.r, green: rgb.g, blue: rgb.b, alpha: alpha)
        #endif
    }

    public static func hexString(from color: StudyNativeColor) -> String {
        if let srgb = CGColorSpace(name: CGColorSpace.sRGB),
           let converted = color.cgColor.converted(to: srgb, intent: .defaultIntent, options: nil),
           let comps = converted.components {
            if comps.count >= 3 {
                return formatHex(r: comps[0], g: comps[1], b: comps[2])
            } else if comps.count >= 1 {
                return formatHex(r: comps[0], g: comps[0], b: comps[0])
            }
        }
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        #if canImport(UIKit)
        if color.getRed(&r, green: &g, blue: &b, alpha: &a) {
            return formatHex(r: r, g: g, b: b)
        }
        #else
        if let rgb = color.usingColorSpace(.sRGB) {
            rgb.getRed(&r, green: &g, blue: &b, alpha: &a)
            return formatHex(r: r, g: g, b: b)
        }
        #endif
        return "#111111"
    }
    #endif
}

// MARK: - Stored Stroke DTO (N7)

/// Pure DTO mirroring JS IndexedDB stroke format:
/// `{id, doc, page, tool, color, w, pts:[[x,y,pressure]], gone, t, ...unknownFields}`.
public struct StudyStrokeRecord {
    public static let coreKeys: Set<String> = [
        "id", "doc", "page", "tool", "color", "w", "pts", "gone", "t"
    ]

    public var id: String
    public var doc: String
    public var page: Int
    public var tool: String
    public var color: String
    public var w: Double
    public var pts: [[Double]]
    public var gone: Bool
    public var t: Int64
    /// Unknown/extra fields from the incoming JS object preserved across native round-trips.
    public var extras: [String: Any]

    public init(
        id: String,
        doc: String,
        page: Int,
        tool: String,
        color: String,
        w: Double,
        pts: [[Double]],
        gone: Bool = false,
        t: Int64 = 0,
        extras: [String: Any] = [:]
    ) {
        self.id = id
        self.doc = doc
        self.page = page
        self.tool = tool == "hl" ? "hl" : "pen"
        self.color = StudyColorCodec.normalizedHex(color)
        self.w = w
        self.pts = pts
        self.gone = gone
        self.t = t
        self.extras = extras
    }

    public init?(json: [String: Any], defaultDoc: String = "", defaultPage: Int = 1) {
        guard let rawId = json["id"] as? String, !rawId.isEmpty else { return nil }
        let doc = (json["doc"] as? String) ?? defaultDoc
        let page: Int
        if let pInt = json["page"] as? Int {
            page = pInt
        } else if let pNum = json["page"] as? NSNumber {
            page = pNum.intValue
        } else {
            page = defaultPage
        }
        let toolRaw = (json["tool"] as? String) ?? "pen"
        let tool = (toolRaw == "hl") ? "hl" : "pen"
        let color = StudyColorCodec.normalizedHex((json["color"] as? String) ?? "#111111")
        let w = (json["w"] as? NSNumber)?.doubleValue ?? (tool == "hl" ? 0.024 : 0.0032)
        let gone = (json["gone"] as? Bool) ?? false
        let t = (json["t"] as? NSNumber)?.int64Value ?? 0

        var parsedPts: [[Double]] = []
        if let rawPts = json["pts"] as? [[Any]] {
            parsedPts.reserveCapacity(rawPts.count)
            for p in rawPts {
                guard p.count >= 2,
                      let nx = (p[0] as? NSNumber)?.doubleValue,
                      let ny = (p[1] as? NSNumber)?.doubleValue else { continue }
                let np = (p.count >= 3 ? (p[2] as? NSNumber)?.doubleValue : nil) ?? 0.5
                parsedPts.append([
                    StudyStrokeCodec.round5(StudyColorCodec.clamp(nx, 0.0, 1.0)),
                    StudyStrokeCodec.round5(StudyColorCodec.clamp(ny, 0.0, 1.0)),
                    StudyStrokeCodec.round5(StudyColorCodec.clamp(np, 0.0, 1.0))
                ])
            }
        } else if let rawNumPts = json["pts"] as? [[Double]] {
            parsedPts = rawNumPts.map { p in
                let nx = p.count > 0 ? p[0] : 0
                let ny = p.count > 1 ? p[1] : 0
                let np = p.count > 2 ? p[2] : 0.5
                return [
                    StudyStrokeCodec.round5(StudyColorCodec.clamp(nx, 0.0, 1.0)),
                    StudyStrokeCodec.round5(StudyColorCodec.clamp(ny, 0.0, 1.0)),
                    StudyStrokeCodec.round5(StudyColorCodec.clamp(np, 0.0, 1.0))
                ]
            }
        }

        var extraMap: [String: Any] = [:]
        for (k, v) in json where !StudyStrokeRecord.coreKeys.contains(k) {
            extraMap[k] = v
        }

        self.id = rawId
        self.doc = doc
        self.page = page
        self.tool = tool
        self.color = color
        self.w = StudyStrokeCodec.round5(w)
        self.pts = parsedPts
        self.gone = gone
        self.t = t
        self.extras = extraMap
    }

    public func toJSONDictionary() -> [String: Any] {
        var out = extras
        out["id"] = id
        out["doc"] = doc
        out["page"] = page
        out["tool"] = tool
        out["color"] = color
        out["w"] = StudyStrokeCodec.round5(w)
        out["pts"] = pts
        out["gone"] = gone
        out["t"] = t
        return out
    }
}

// MARK: - Stroke Conversion (N7)

public enum StudyStrokeCodec {
    public static func round5(_ value: Double) -> Double {
        return (value * 100000.0).rounded() / 100000.0
    }

    public static func normalizePoint(_ point: CGPoint, pressure: CGFloat, pageSize: CGSize) -> [Double] {
        let w = pageSize.width > 0 ? pageSize.width : 1
        let h = pageSize.height > 0 ? pageSize.height : 1
        let nx = StudyColorCodec.clamp(Double(point.x / w), 0.0, 1.0)
        let ny = StudyColorCodec.clamp(Double(point.y / h), 0.0, 1.0)
        let pNorm: Double
        if pressure <= 0 || pressure.isNaN {
            pNorm = 0.5
        } else {
            pNorm = StudyColorCodec.clamp(Double(pressure), 0.0, 1.0)
        }
        return [round5(nx), round5(ny), round5(pNorm)]
    }

    public static func denormalizePoint(_ normalized: [Double], pageSize: CGSize) -> (point: CGPoint, force: CGFloat) {
        let nx = normalized.count > 0 ? StudyColorCodec.clamp(normalized[0], 0.0, 1.0) : 0.0
        let ny = normalized.count > 1 ? StudyColorCodec.clamp(normalized[1], 0.0, 1.0) : 0.0
        let np = normalized.count > 2 ? StudyColorCodec.clamp(normalized[2], 0.0, 1.0) : 0.5
        let pt = CGPoint(x: CGFloat(nx) * pageSize.width, y: CGFloat(ny) * pageSize.height)
        return (pt, CGFloat(np))
    }

    public static func widthRatio(inkWidth: CGFloat, pageSize: CGSize) -> Double {
        guard pageSize.width > 0 else { return 0.0032 }
        return round5(max(0.0002, Double(inkWidth / pageSize.width)))
    }

    public static func inkWidth(widthRatio: Double, pageSize: CGSize) -> CGFloat {
        let w = pageSize.width > 0 ? pageSize.width : 600
        return max(0.5, CGFloat(widthRatio) * w)
    }

    /// Generates an ID compatible with JS `uid()` style, guaranteed ASCII.
    public static func generateStrokeId() -> String {
        let ms = Int64(Date().timeIntervalSince1970 * 1000)
        let rand = UUID().uuidString.replacingOccurrences(of: "-", with: "").prefix(8).lowercased()
        return "n\(String(ms, radix: 36))\(rand)"
    }

    #if canImport(PencilKit)
    public static func toPKStroke(record: StudyStrokeRecord, pageSize: CGSize) -> PKStroke {
        let inkType: PKInk.InkType = (record.tool == "hl") ? .marker : .pen
        let color = StudyColorCodec.nativeColor(hex: record.color, alpha: 1.0)
        let ink = PKInk(inkType, color: color)
        let baseWidth = inkWidth(widthRatio: record.w, pageSize: pageSize)

        let sourcePts = record.pts.isEmpty ? [[0.5, 0.5, 0.5]] : record.pts
        var pkPts: [PKStrokePoint] = []
        pkPts.reserveCapacity(sourcePts.count)

        for (idx, item) in sourcePts.enumerated() {
            let (pt, force) = denormalizePoint(item, pageSize: pageSize)
            let pSize = CGSize(width: baseWidth, height: baseWidth)
            let strokePt = PKStrokePoint(
                location: pt,
                timeOffset: TimeInterval(idx) * 0.004,
                size: pSize,
                opacity: 1.0,
                force: force,
                azimuth: 0.0,
                altitude: .pi / 2.0
            )
            pkPts.append(strokePt)
        }

        // Duplicate single-point taps so PencilKit renders a visible dot.
        if pkPts.count == 1, let only = pkPts.first {
            let endPt = PKStrokePoint(
                location: CGPoint(x: only.location.x + 0.1, y: only.location.y + 0.1),
                timeOffset: 0.004,
                size: only.size,
                opacity: only.opacity,
                force: only.force,
                azimuth: only.azimuth,
                altitude: only.altitude
            )
            pkPts.append(endPt)
        }

        let path = PKStrokePath(controlPoints: pkPts, creationDate: Date(timeIntervalSince1970: Double(record.t) / 1000.0))
        return PKStroke(ink: ink, path: path)
    }

    public static func fromPKStroke(
        _ stroke: PKStroke,
        docId: String,
        pageId: Int,
        pageSize: CGSize,
        id: String? = nil,
        existingExtras: [String: Any] = [:],
        timestampMs: Int64? = nil,
        gone: Bool = false
    ) -> StudyStrokeRecord {
        let tool = (stroke.ink.inkType == .marker) ? "hl" : "pen"
        let color = StudyColorCodec.hexString(from: stroke.ink.color)

        let xf = stroke.transform
        let scaleFactor = max(0.01, hypot(xf.a, xf.b))

        var pts: [[Double]] = []
        pts.reserveCapacity(stroke.path.count)
        var widthSum: CGFloat = 0
        for i in 0..<stroke.path.count {
            let sp = stroke.path[i]
            let transformedLoc = sp.location.applying(xf)
            pts.append(normalizePoint(transformedLoc, pressure: sp.force, pageSize: pageSize))
            widthSum += sp.size.width * scaleFactor
        }

        let meanWidth: CGFloat = stroke.path.count > 0 ? (widthSum / CGFloat(stroke.path.count)) : 2.0
        let ratio = widthRatio(inkWidth: meanWidth, pageSize: pageSize)
        let nowMs = timestampMs ?? Int64(stroke.path.creationDate.timeIntervalSince1970 * 1000)

        return StudyStrokeRecord(
            id: id ?? generateStrokeId(),
            doc: docId,
            page: pageId,
            tool: tool,
            color: color,
            w: ratio,
            pts: pts,
            gone: gone,
            t: nowMs,
            extras: existingExtras
        )
    }

    public static func fingerprint(_ stroke: PKStroke) -> String {
        let count = stroke.path.count
        let colorHex = StudyColorCodec.hexString(from: stroke.ink.color)
        let kind = stroke.ink.inkType.rawValue
        let xf = stroke.transform
        let xfTag = String(format: "%.3f,%.3f,%.3f,%.3f,%.2f,%.2f", xf.a, xf.b, xf.c, xf.d, xf.tx, xf.ty)
        let creation = Int64((stroke.path.creationDate.timeIntervalSince1970 * 1000).rounded())
        var sampleTag = ""
        if count > 0 {
            let indices = [0, count / 2, count - 1]
            for idx in indices {
                let p = stroke.path[idx]
                sampleTag += String(format: "|%.2f,%.2f,%.2f,%.2f", p.location.x, p.location.y, p.size.width, p.force)
            }
        }
        return "\(kind)|\(colorHex)|\(count)|\(stroke.randomSeed)|\(creation)|\(xfTag)\(sampleTag)"
    }
    #endif
}

// MARK: - Erase & Incremental Diff Tracker (N7, N8)

#if canImport(PencilKit)
public struct StudyTrackedStroke {
    public let record: StudyStrokeRecord
    public let fingerprint: String
    public let stroke: PKStroke

    public init(record: StudyStrokeRecord, fingerprint: String, stroke: PKStroke) {
        self.record = record
        self.fingerprint = fingerprint
        self.stroke = stroke
    }
}

public struct StudyStrokeDiff {
    public let added: [StudyTrackedStroke]
    public let removed: [StudyTrackedStroke]
    public let nextEntries: [StudyTrackedStroke]

    public var isEmpty: Bool { added.isEmpty && removed.isEmpty }
    public var putJSONs: [[String: Any]] { added.map { $0.record.toJSONDictionary() } }
    public var goneIDs: [String] { removed.map { $0.record.id } }
}

/// Diffs successive `PKDrawing.strokes` snapshots while guaranteeing:
/// 1. Untouched strokes keep their original `id` and every unknown JSON field intact.
/// 2. Erased or replaced strokes move to `removed` (`gone: true`), never hard-deleted.
public final class StudyPageStrokeTracker {
    public private(set) var entries: [StudyTrackedStroke] = []

    public init() {}

    public func seed(records: [StudyStrokeRecord], pageSize: CGSize) -> [PKStroke] {
        var next: [StudyTrackedStroke] = []
        var pkList: [PKStroke] = []
        for rec in records where !rec.gone {
            let pk = StudyStrokeCodec.toPKStroke(record: rec, pageSize: pageSize)
            let fp = StudyStrokeCodec.fingerprint(pk)
            next.append(StudyTrackedStroke(record: rec, fingerprint: fp, stroke: pk))
            pkList.append(pk)
        }
        entries = next
        return pkList
    }

    public func restore(entries newEntries: [StudyTrackedStroke]) {
        entries = newEntries
    }

    public func applyNewDrawing(
        _ newStrokes: [PKStroke],
        docId: String,
        pageId: Int,
        pageSize: CGSize,
        idGenerator: () -> String = StudyStrokeCodec.generateStrokeId,
        nowMs: () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000) }
    ) -> StudyStrokeDiff {
        var remainingByFP: [String: [StudyTrackedStroke]] = [:]
        for entry in entries {
            remainingByFP[entry.fingerprint, default: []].append(entry)
        }

        var next: [StudyTrackedStroke] = []
        var added: [StudyTrackedStroke] = []
        var matchedIDs: Set<String> = []

        for pk in newStrokes {
            let fp = StudyStrokeCodec.fingerprint(pk)
            if var bucket = remainingByFP[fp], !bucket.isEmpty {
                let kept = bucket.removeFirst()
                remainingByFP[fp] = bucket
                matchedIDs.insert(kept.record.id)
                next.append(kept)
            } else {
                let rec = StudyStrokeCodec.fromPKStroke(
                    pk,
                    docId: docId,
                    pageId: pageId,
                    pageSize: pageSize,
                    id: idGenerator(),
                    existingExtras: [:],
                    timestampMs: nowMs(),
                    gone: false
                )
                let created = StudyTrackedStroke(record: rec, fingerprint: fp, stroke: pk)
                added.append(created)
                next.append(created)
            }
        }

        let removed = entries.filter { !matchedIDs.contains($0.record.id) }
        entries = next
        return StudyStrokeDiff(added: added, removed: removed, nextEntries: next)
    }
}
#endif

// MARK: - Hold-to-Straighten Shape Recognizer (N6)

public enum StudyRecognizedShapeKind: String {
    case line
    case rect
    case ellipse
}

public struct StudyRecognizedShape {
    public let kind: StudyRecognizedShapeKind
    public let pts: [[Double]]
}

public enum StudyShapeRecognizer {
    /// Mirrors `recognizeShape(pts, W, H)` in `study-ink.js`.
    public static func recognize(pts: [[Double]], pageSize: CGSize) -> StudyRecognizedShape? {
        guard pts.count >= 3 else { return nil }
        let W = Double(pageSize.width > 0 ? pageSize.width : 600)
        let H = Double(pageSize.height > 0 ? pageSize.height : 848)

        let px = pts.map { CGPoint(x: $0[0] * W, y: $0[1] * H) }
        var totalLen = 0.0
        for i in 1..<px.count {
            let dx = Double(px[i].x - px[i - 1].x)
            let dy = Double(px[i].y - px[i - 1].y)
            totalLen += hypot(dx, dy)
        }
        guard totalLen >= 18.0 else { return nil }

        var minx = Double.infinity, miny = Double.infinity
        var maxx = -Double.infinity, maxy = -Double.infinity
        var pressureSum = 0.0
        for (idx, q) in px.enumerated() {
            minx = min(minx, Double(q.x))
            maxx = max(maxx, Double(q.x))
            miny = min(miny, Double(q.y))
            maxy = max(maxy, Double(q.y))
            let pVal = pts[idx].count >= 3 ? pts[idx][2] : 0.5
            pressureSum += pVal
        }
        let avgPressure = StudyStrokeCodec.round5(pressureSum / Double(pts.count))

        let bw = maxx - minx
        let bh = maxy - miny
        let diag = max(1.0, hypot(bw, bh))
        let a0 = px[0]
        let a1 = px[px.count - 1]
        let gap = hypot(Double(a1.x - a0.x), Double(a1.y - a0.y))

        func toRel(_ x: Double, _ y: Double) -> [Double] {
            return [
                StudyStrokeCodec.round5(StudyColorCodec.clamp(x / W, 0.0, 1.0)),
                StudyStrokeCodec.round5(StudyColorCodec.clamp(y / H, 0.0, 1.0)),
                avgPressure
            ]
        }

        func densify(_ vertices: [CGPoint], closed: Bool) -> [[Double]] {
            var out: [[Double]] = []
            let count = vertices.count
            let segCount = closed ? count : count - 1
            for j in 0..<segCount {
                let A = vertices[j]
                let B = vertices[(j + 1) % count]
                for k in 0..<8 {
                    let frac = Double(k) / 8.0
                    let x = Double(A.x) + (Double(B.x) - Double(A.x)) * frac
                    let y = Double(A.y) + (Double(B.y) - Double(A.y)) * frac
                    out.append(toRel(x, y))
                }
            }
            let last = closed ? vertices[0] : vertices[count - 1]
            out.append(toRel(Double(last.x), Double(last.y)))
            return out
        }

        let isClosed = gap < 0.22 * diag && totalLen > 2.2 * diag && min(bw, bh) > 14.0
        if !isClosed {
            return StudyRecognizedShape(kind: .line, pts: densify([a0, a1], closed: false))
        }

        let cx = (minx + maxx) / 2.0
        let cy = (miny + maxy) / 2.0
        let rx = max(1.0, bw / 2.0)
        let ry = max(1.0, bh / 2.0)
        let m = max(1.0, min(bw, bh))

        var eErr = 0.0
        var rErr = 0.0
        for q in px {
            let x = Double(q.x), y = Double(q.y)
            let dx = (x - cx) / rx
            let dy = (y - cy) / ry
            eErr += abs(hypot(dx, dy) - 1.0)
            rErr += min(abs(x - minx), abs(x - maxx), abs(y - miny), abs(y - maxy)) / m
        }
        eErr /= Double(px.count)
        rErr /= Double(px.count)

        guard min(eErr, rErr) <= 0.12 else { return nil }
        if rErr <= eErr {
            let corners = [
                CGPoint(x: minx, y: miny),
                CGPoint(x: maxx, y: miny),
                CGPoint(x: maxx, y: maxy),
                CGPoint(x: minx, y: maxy)
            ]
            return StudyRecognizedShape(kind: .rect, pts: densify(corners, closed: true))
        }

        var ellipsePts: [[Double]] = []
        ellipsePts.reserveCapacity(49)
        for i in 0...48 {
            let theta = Double(i) / 48.0 * Double.pi * 2.0
            ellipsePts.append(toRel(cx + cos(theta) * rx, cy + sin(theta) * ry))
        }
        return StudyRecognizedShape(kind: .ellipse, pts: ellipsePts)
    }
}

// MARK: - Paper Background Geometry (N2, matches study-library.js & study.js drawBg)

public struct StudyPaperLine: Equatable {
    public let x1: CGFloat
    public let y1: CGFloat
    public let x2: CGFloat
    public let y2: CGFloat
}

public struct StudyPaperSpec {
    public let style: String
    public let baseStyle: String
    public let isDark: Bool
    public let width: CGFloat
    public let height: CGFloat
    public let backgroundHex: String
    public let strokeHex: String
    public let strokeAlpha: CGFloat
    public let dotHex: String
    public let dotAlpha: CGFloat
    public let lineWidth: CGFloat
    public let lines: [StudyPaperLine]
    public let dots: [CGPoint]
    public let mcqRects: [CGRect]
    public let mcqCircles: [CGRect]

    /// Generates vector paper lines & dots in page pixel coordinates `(width, height)`,
    /// matching `bgLines`/`drawBg` in `study.js` and `drawBgCanvas` in `study-library.js`.
    public static func make(style rawStyle: String, width: CGFloat, height: CGFloat) -> StudyPaperSpec {
        let style = rawStyle.isEmpty ? "ruled" : rawStyle
        let isDark = style.hasSuffix("-dark")
        let base = isDark ? String(style.dropLast(5)) : style
        let W = max(1, width)
        let H = max(1, height)
        let ratio = H / W

        let bgHex = isDark ? StudyPalette.darkPaperHex : "#ffffff"
        let lineHex = isDark ? StudyPalette.darkGridAccentHex : (base == "grid" ? "#cfd8e6" : "#b9c5d8")
        let lineAlpha: CGFloat = isDark ? 0.28 : 1.0
        let dotHex = isDark ? StudyPalette.darkGridAccentHex : "#7a8aa0"
        let dotAlpha: CGFloat = isDark ? 0.50 : 1.0
        let lineWidth = max(1.0, W / 900.0)

        var lines: [StudyPaperLine] = []
        var dots: [CGPoint] = []
        var mcqRects: [CGRect] = []
        var mcqCircles: [CGRect] = []

        if base == "ruled" || base == "cornell" {
            let s: CGFloat = 0.05
            let end = (base == "cornell") ? ratio * 0.8 : ratio
            var y = s * 2.0
            while y < end {
                lines.append(StudyPaperLine(x1: 0, y1: y * W, x2: W, y2: y * W))
                y += s
            }
            if base == "cornell" {
                lines.append(StudyPaperLine(x1: 0.3 * W, y1: s * 2.0 * W, x2: 0.3 * W, y2: end * W))
                lines.append(StudyPaperLine(x1: 0, y1: end * W, x2: W, y2: end * W))
            }
        } else if base == "ruled-wide" {
            let s: CGFloat = 0.10
            var y = s * 2.0
            while y < ratio {
                lines.append(StudyPaperLine(x1: 0, y1: y * W, x2: W, y2: y * W))
                y += s
            }
        } else if base == "grid" {
            let s: CGFloat = 0.05
            var y = s
            while y < ratio {
                lines.append(StudyPaperLine(x1: 0, y1: y * W, x2: W, y2: y * W))
                y += s
            }
            var x = s
            while x < 1.0 {
                lines.append(StudyPaperLine(x1: x * W, y1: 0, x2: x * W, y2: H))
                x += s
            }
        } else if base == "dotgrid" || base == "dots" {
            let dg: CGFloat = 0.06
            var y = dg * 1.5
            while y < ratio {
                var x = dg
                while x < 1.0 {
                    dots.append(CGPoint(x: x * W, y: y * W))
                    x += dg
                }
                y += dg
            }
        } else if base == "mcq" {
            let rowH: CGFloat = 0.045 * W
            let colW: CGFloat = W / 6.0
            let headerH = max(18.0, 0.07 * W)
            mcqRects.append(CGRect(x: 0.015 * W, y: 0.015 * W, width: W - 0.03 * W, height: headerH))
            let startY = 0.03 * W + headerH + 0.02 * W
            let bubbleD = max(10.0, 0.03 * W)
            for r in 0..<20 {
                let y0 = startY + CGFloat(r) * rowH
                if y0 + bubbleD + 0.015 * W > H { break }
                mcqRects.append(CGRect(x: 0.015 * W, y: y0, width: 0.05 * W, height: bubbleD))
                for c in 0..<5 {
                    let cx = 0.085 * W + CGFloat(c) * colW
                    mcqCircles.append(CGRect(x: cx, y: y0, width: bubbleD, height: bubbleD))
                }
            }
        }

        return StudyPaperSpec(
            style: style,
            baseStyle: base,
            isDark: isDark,
            width: W,
            height: H,
            backgroundHex: bgHex,
            strokeHex: lineHex,
            strokeAlpha: lineAlpha,
            dotHex: dotHex,
            dotAlpha: dotAlpha,
            lineWidth: lineWidth,
            lines: lines,
            dots: dots,
            mcqRects: mcqRects,
            mcqCircles: mcqCircles
        )
    }
}
