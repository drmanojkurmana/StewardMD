import Foundation
import UIKit
import Capacitor

/**
 * Native PencilKit + PDFKit editor plugin for Study Studio on iOS / iPadOS.
 * Exposed to JS as `Capacitor.Plugins.StudyEditor`.
 *
 * Methods:
 *   open({ docId, title, kind, pdfBase64?, pages, strokes, initialPage?, pencilSeen? }) -> { opened: true, pageCount }
 *   close() -> { closed: Bool }
 *
 * Events emitted:
 *   "strokes" <- { docId, action, put: [...], gone: [...] }
 *   "closed"  <- { docId, reason: "back" | "more" | "dismiss", page: Int, pencilSeen: Bool }
 */
@objc(StudyEditorPlugin)
public class StudyEditorPlugin: CAPPlugin, CAPBridgedPlugin, StudyEditorEventDelegate {
    public let identifier = "StudyEditorPlugin"
    public let jsName = "StudyEditor"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise)
    ]

    private weak var activeEditor: StudyEditorViewController?

    @objc func open(_ call: CAPPluginCall) {
        let docId = call.getString("docId") ?? ""
        guard !docId.isEmpty else {
            call.reject("Missing docId")
            return
        }
        let title = call.getString("title") ?? "Document"
        let kind = (call.getString("kind") ?? "pdf") == "nb" ? "nb" : "pdf"
        let pdfBase64 = call.getString("pdfBase64")
        let initialPage = max(1, call.getInt("initialPage") ?? 1)
        let pencilSeen = call.getBool("pencilSeen") ?? false
        let rawPages = (call.getArray("pages") as? [[String: Any]]) ?? []
        let rawStrokes = (call.getArray("strokes") as? [[String: Any]]) ?? []

        guard let built = StudyDocumentBuilder.build(
            kind: kind,
            pdfBase64: pdfBase64,
            rawPages: rawPages
        ) else {
            call.reject("Could not load \(kind) document")
            return
        }

        let fallbackPageKey = built.pages.first?.pageKey ?? 1
        var strokesByPageKey: [Int: [StudyStrokeRecord]] = [:]
        for item in rawStrokes {
            guard let rec = StudyStrokeRecord(
                json: item,
                defaultDoc: docId,
                defaultPage: fallbackPageKey
            ), !rec.gone else { continue }
            strokesByPageKey[rec.page, default: []].append(rec)
        }

        let payload = StudyEditorPayload(
            docId: docId,
            title: title,
            kind: kind,
            initialPage: initialPage,
            pencilSeen: pencilSeen,
            pages: built.pages,
            pdfDocument: built.document,
            strokesByPageKey: strokesByPageKey
        )

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            guard let rootVC = self.bridge?.viewController else {
                call.reject("No active view controller")
                return
            }

            if let existing = self.activeEditor {
                existing.dismiss(animated: false)
                self.activeEditor = nil
            }

            let editor = StudyEditorViewController(payload: payload)
            editor.eventDelegate = self
            self.activeEditor = editor

            var top = rootVC
            while let presented = top.presentedViewController {
                top = presented
            }
            top.present(editor, animated: !UIAccessibility.isReduceMotionEnabled) {
                call.resolve([
                    "opened": true,
                    "pageCount": built.pages.count
                ])
            }
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let editor = self?.activeEditor else {
                call.resolve(["closed": false])
                return
            }
            editor.closeEditor(reason: "dismiss")
            call.resolve(["closed": true])
        }
    }

    // MARK: - StudyEditorEventDelegate

    public func studyEditor(
        _ editor: StudyEditorViewController,
        didEmitStrokes docId: String,
        action: String,
        put: [[String: Any]],
        gone: [String]
    ) {
        notifyListeners("strokes", data: [
            "docId": docId,
            "action": action,
            "put": put,
            "gone": gone
        ])
    }

    public func studyEditor(
        _ editor: StudyEditorViewController,
        didClose docId: String,
        reason: String,
        page: Int,
        pencilSeen: Bool
    ) {
        if activeEditor === editor {
            activeEditor = nil
        }
        notifyListeners("closed", data: [
            "docId": docId,
            "reason": reason,
            "page": page,
            "pencilSeen": pencilSeen
        ])
    }
}
