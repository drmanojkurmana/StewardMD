import Foundation
import CoreGraphics
import PencilKit

private var passCount = 0
private var failCount = 0

private func check(_ cond: @autoclosure () -> Bool, _ msg: String) {
    if cond() {
        passCount += 1
        print("PASS \(msg)")
    } else {
        failCount += 1
        fputs("FAIL \(msg)\n", stderr)
    }
}

private func near(_ a: Double, _ b: Double, _ tol: Double = 0.002) -> Bool {
    return abs(a - b) <= tol
}

@main
struct StudyStrokeCodecTestRunner {
    static func main() {
        let pageSize = CGSize(width: 600, height: 848)

        // 1. JSON <-> StudyStrokeRecord <-> PKStroke round-trip preserving unknown fields & N7 formula
        let inputJSON: [String: Any] = [
            "id": "st_orig_1",
            "doc": "doc_nb_1",
            "page": 3,
            "tool": "pen",
            "color": "#1a56db",
            "w": 0.005, // 0.005 * 600 = 3.0 pt
            "pts": [
                [0.10, 0.20, 0.35],
                [0.40, 0.50, 0.65],
                [0.80, 0.75, 0.90]
            ],
            "gone": false,
            "t": Int64(1733260000123),
            // Unknown / JS-specific fields that must survive round-trips intact:
            "style": "fountain",
            "sens": 0.5,
            "tip": 0.7,
            "recT": 4200,
            "customMeta": ["source": "prep159", "flags": [1, 2]]
        ]

        guard let rec = StudyStrokeRecord(json: inputJSON) else {
            check(false, "decode inputJSON")
            exit(1)
        }
        let pkStroke = StudyStrokeCodec.toPKStroke(record: rec, pageSize: pageSize)
        check(pkStroke.ink.inkType == .pen, "N7: pen maps to PKInk.pen")
        check(StudyColorCodec.hexString(from: pkStroke.ink.color) == "#1a56db", "N7: hex color round-trips via sRGB")
        check(pkStroke.path.count == 3, "N7: PKStroke keeps all 3 points")
        check(near(Double(pkStroke.path[0].location.x), 60.0, 0.1), "N7: x denormalized to 0.1 * 600 = 60")
        check(near(Double(pkStroke.path[1].location.y), 424.0, 0.1), "N7: y denormalized to 0.5 * 848 = 424")
        check(near(Double(pkStroke.path[1].size.width), 3.0, 0.01), "N7: w * pageWidth = 3.0pt")

        let decoded = StudyStrokeCodec.fromPKStroke(
            pkStroke,
            docId: rec.doc,
            pageId: rec.page,
            pageSize: pageSize,
            id: rec.id,
            existingExtras: rec.extras,
            timestampMs: rec.t,
            gone: rec.gone
        )
        let outJSON = decoded.toJSONDictionary()
        check(outJSON["id"] as? String == "st_orig_1", "N7: id preserved")
        check(outJSON["doc"] as? String == "doc_nb_1", "N7: doc preserved")
        check(outJSON["page"] as? Int == 3, "N7: page preserved")
        check(outJSON["tool"] as? String == "pen", "N7: tool preserved")
        check(outJSON["color"] as? String == "#1a56db", "N7: color preserved")
        check(near(outJSON["w"] as? Double ?? 0, 0.005, 0.0001), "N7: w = inkWidth / pageWidth preserved")
        check(outJSON["gone"] as? Bool == false, "N7: gone preserved")
        check(outJSON["t"] as? Int64 == 1733260000123, "N7: timestamp preserved")
        check(outJSON["style"] as? String == "fountain", "N7: unknown field 'style' preserved")
        check(outJSON["recT"] as? Int == 4200, "N7: unknown field 'recT' preserved")
        let meta = outJSON["customMeta"] as? [String: Any]
        check(meta?["source"] as? String == "prep159", "N7: nested unknown dict preserved")

        let outPts = outJSON["pts"] as? [[Double]] ?? []
        check(outPts.count == 3, "N7: out pts count == 3")
        if outPts.count == 3 {
            check(near(outPts[0][0], 0.10) && near(outPts[0][1], 0.20) && near(outPts[0][2], 0.35), "N7: pt[0] normalized & pressure preserved")
            check(near(outPts[2][0], 0.80) && near(outPts[2][1], 0.75) && near(outPts[2][2], 0.90), "N7: pt[2] normalized & pressure preserved")
        }

        // 2. Highlighter round-trip & transformed PKStroke (Lasso move)
        let hlRec = StudyStrokeRecord(
            id: "hl_1",
            doc: "doc_pdf_1",
            page: 1,
            tool: "hl",
            color: "#ffe14d",
            w: 0.03,
            pts: [[0.2, 0.2, 0.5], [0.5, 0.2, 0.5]],
            gone: false,
            t: 1733260001000
        )
        var pkHl = StudyStrokeCodec.toPKStroke(record: hlRec, pageSize: pageSize)
        check(pkHl.ink.inkType == .marker, "N7: hl maps to PKInk.marker")
        pkHl.transform = CGAffineTransform(translationX: 60, y: 84.8) // +0.1 X, +0.1 Y
        let movedHl = StudyStrokeCodec.fromPKStroke(pkHl, docId: "doc_pdf_1", pageId: 1, pageSize: pageSize)
        check(movedHl.tool == "hl", "N7: marker decodes back to hl")
        check(movedHl.color == "#ffe14d", "N7: hl color decodes to #ffe14d")
        check(near(movedHl.w, 0.03, 0.0005), "N7: hl width ratio round-trips")
        check(near(movedHl.pts[0][0], 0.3, 0.002) && near(movedHl.pts[0][1], 0.3, 0.002), "N7: stroke.transform translation applied on export")

        // 3. Tracker & erase diffing (never deletes, preserves untouched unknown metadata)
        let tracker = StudyPageStrokeTracker()
        let initialPK = tracker.seed(records: [rec, hlRec], pageSize: pageSize)
        check(initialPK.count == 2, "Tracker: seeds 2 live strokes")

        // User draws one new stroke
        let thirdRec = StudyStrokeRecord(
            id: "temp_ignore",
            doc: "doc_nb_1",
            page: 3,
            tool: "pen",
            color: "#d11a2a",
            w: 0.004,
            pts: [[0.1, 0.1, 0.5], [0.2, 0.2, 0.6]],
            t: 1733260002000
        )
        let thirdPK = StudyStrokeCodec.toPKStroke(record: thirdRec, pageSize: pageSize)
        var nextIdCounter = 0
        let diffAdd = tracker.applyNewDrawing(
            initialPK + [thirdPK],
            docId: "doc_nb_1",
            pageId: 3,
            pageSize: pageSize,
            idGenerator: { nextIdCounter += 1; return "gen_\(nextIdCounter)" },
            nowMs: { 1733260003000 }
        )
        check(diffAdd.added.count == 1 && diffAdd.removed.isEmpty, "Tracker: add detects 1 new stroke, 0 gone")
        check(tracker.entries[0].record.extras["recT"] as? Int == 4200, "Tracker: untouched stroke still holds original unknown fields")

        // User erases hlRec (whole stroke erase) -> gone contains "hl_1"
        let diffErase = tracker.applyNewDrawing(
            [initialPK[0], thirdPK],
            docId: "doc_nb_1",
            pageId: 3,
            pageSize: pageSize,
            idGenerator: { nextIdCounter += 1; return "gen_\(nextIdCounter)" },
            nowMs: { 1733260004000 }
        )
        check(diffErase.added.isEmpty && diffErase.goneIDs == ["hl_1"], "Tracker: whole erase puts hl_1 in gone, nothing added")

        // 4. Hold-to-straighten shape recognizer (N6)
        // Line
        let shakyLine: [[Double]] = (0...10).map { i in
            let frac = Double(i) / 10.0
            let wobble = (i % 2 == 0 ? 0.004 : -0.004)
            return [0.1 + 0.6 * frac, 0.2 + wobble, 0.5]
        }
        let lineShape = StudyShapeRecognizer.recognize(pts: shakyLine, pageSize: pageSize)
        check(lineShape?.kind == .line, "N6: open shaky stroke recognized as straight line")
        check(near(lineShape?.pts.first?[0] ?? 0, 0.1) && near(lineShape?.pts.last?[0] ?? 0, 0.7), "N6: snapped line preserves endpoints")

        // Rectangle
        var rectPts: [[Double]] = []
        for i in 0..<8 { rectPts.append([0.2 + Double(i) * 0.05, 0.2, 0.5]) }
        for i in 0..<8 { rectPts.append([0.6, 0.2 + Double(i) * 0.04, 0.5]) }
        for i in 0..<8 { rectPts.append([0.6 - Double(i) * 0.05, 0.52, 0.5]) }
        for i in 0...8 { rectPts.append([0.2, 0.52 - Double(i) * 0.04, 0.5]) }
        let rectShape = StudyShapeRecognizer.recognize(pts: rectPts, pageSize: pageSize)
        check(rectShape?.kind == .rect, "N6: closed 4-edge stroke recognized as rect")

        // Ellipse / Circle
        let circlePts: [[Double]] = (0...40).map { i in
            let theta = Double(i) / 40.0 * Double.pi * 2.0
            return [0.5 + 0.18 * cos(theta), 0.5 + 0.12 * sin(theta), 0.5]
        }
        let circleShape = StudyShapeRecognizer.recognize(pts: circlePts, pageSize: pageSize)
        check(circleShape?.kind == .ellipse, "N6: closed circular stroke recognized as ellipse")

        // Tiny dot/short jitter rejected
        let tiny = StudyShapeRecognizer.recognize(pts: [[0.5, 0.5, 0.5], [0.502, 0.501, 0.5], [0.503, 0.5, 0.5]], pageSize: pageSize)
        check(tiny == nil, "N6: tiny stroke under 18pt is not snapped")

        // 5. Paper styles (N2)
        let ruled = StudyPaperSpec.make(style: "ruled", width: 600, height: 848)
        check(ruled.lines.count > 10 && ruled.backgroundHex == "#ffffff", "N2: ruled paper light lines generated")
        let cornellDark = StudyPaperSpec.make(style: "cornell-dark", width: 600, height: 848)
        check(cornellDark.isDark && cornellDark.backgroundHex == "#0D1D23" && cornellDark.lines.count > 10, "N2: cornell-dark paper uses #0D1D23 and margin lines")
        let dotGrid = StudyPaperSpec.make(style: "dotgrid", width: 600, height: 848)
        check(dotGrid.dots.count > 100 && dotGrid.lines.isEmpty, "N2: dotgrid paper generates dot array")

        print("Swift Codec Summary: \(passCount) passed, \(failCount) failed")
        if failCount > 0 { exit(1) }
    }
}
