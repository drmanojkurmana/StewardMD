import Foundation
#if canImport(JavaScriptCore)
import JavaScriptCore
#endif
#if canImport(WatchConnectivity)
import WatchConnectivity

/// Owns the phone-side `WCSession` and pushes the latest bridged state to the
/// watch via `updateApplicationContext` (coalesced, latest-wins — ideal for a
/// "current session + favorites" snapshot). No-ops if the paired watch or the
/// framework is unavailable, so it can never block the phone app.
final class WatchConnectivityRelay: NSObject, WCSessionDelegate {
    private var latest: [String: Any] = [:]

    override init() {
        super.init()
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    private let lock = NSLock()
    private let defaults = UserDefaults.standard

    func receiptStatus() -> [String: Any] {
        lock.lock()
        defer { lock.unlock() }
        return defaults.dictionary(forKey: "watch.receipt") ?? [:]
    }

    private func receive(_ info: [String: Any]) {
        lock.lock()
        defer { lock.unlock() }
        guard let id = info["receiptID"] as? String,
              id == defaults.string(forKey: "watch.expected") else { return }
        var status = defaults.dictionary(forKey: "watch.receipt") ?? [:]
        guard status["waiting"] as? Bool == true else { return }
        status["waiting"] = false
        let now = Date().timeIntervalSince1970 * 1000
        status["received"] = now
        if info["complete"] as? Bool == true { status["clinical"] = now }
        status["cleared"] = info["cleared"] as? Bool ?? false
        status["pending"] = info["pending"] as? Int ?? 0
        status["version"] = info["version"] as? String ?? ""
        var history = status["history"] as? [Double] ?? []
        history.insert(now, at: 0)
        status["history"] = Array(history.prefix(5))
        defaults.set(status, forKey: "watch.receipt")
    }

    @discardableResult
    func updateContext(_ input: [String: Any]) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        var dict = input
        let id = UUID().uuidString
        let revision = max(Date().timeIntervalSince1970 * 1000, defaults.double(forKey: "watch.revision") + 1)
        defaults.set(revision, forKey: "watch.revision")
        dict["revision"] = revision
        dict["receiptID"] = id
        defaults.set(id, forKey: "watch.expected")
        var status = defaults.dictionary(forKey: "watch.receipt") ?? [:]
        if dict["cleared"] as? Bool == true { status = [:] }
        status["waiting"] = true
        status["failed"] = false
        defaults.set(status, forKey: "watch.receipt")
        latest = dict
        guard WCSession.isSupported() else { return false }
        let s = WCSession.default
        guard s.activationState == .activated else { return true }
        return submit(s)
    }

    private func submit(_ session: WCSession) -> Bool {
        do {
            try session.updateApplicationContext(latest)
            latest = [:]
            return true
        } catch {
            var status = defaults.dictionary(forKey: "watch.receipt") ?? [:]
            status["failed"] = true
            status["waiting"] = false
            defaults.set(status, forKey: "watch.receipt")
            return false
        }
    }

    /// Phone to watch, now if it is awake, else queued.
    func send(_ info: [String: Any]) {
        guard WCSession.isSupported() else { return }
        let s = WCSession.default
        guard s.activationState == .activated, s.isPaired, s.isWatchAppInstalled else { return }
        if s.isReachable { s.sendMessage(info, replyHandler: nil, errorHandler: { _ in s.transferUserInfo(info) }) }
        else { s.transferUserInfo(info) }
    }

    // MARK: WCSessionDelegate
    func session(_ session: WCSession,
                 activationDidCompleteWith activationState: WCSessionActivationState,
                 error: Error?) {
        // Flush any state queued before activation completed.
        lock.lock()
        defer { lock.unlock() }
        if activationState == .activated, !latest.isEmpty {
            _ = submit(session)
        }
    }

    func sessionDidBecomeInactive(_ session: WCSession) {}

    func sessionDidDeactivate(_ session: WCSession) {
        // Reactivate for the newly-paired watch (per Apple guidance).
        WCSession.default.activate()
    }

    /// Watch → phone: a request to mint a fresh ID token. Re-broadcast so
    /// `native-watch.js` (listening via the plugin) can publish an update.
    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        // sendMessage (immediate relay) — route by kind, same targets as transferUserInfo.
        switch message["kind"] as? String {
        case "snapshotReceipt": receive(message)
        case "taskStatus":
            NotificationCenter.default.post(name: WatchConnectivityRelay.taskStatusRequested, object: nil, userInfo: message)
        case "labAck":
            NotificationCenter.default.post(name: WatchConnectivityRelay.labAckRequested, object: nil, userInfo: message)
        case "codeBlueLive", "codeBlueSnapshot":
            NotificationCenter.default.post(name: WatchConnectivityRelay.codeBlueReceived, object: nil, userInfo: message)
        case "codeBlueReset":
            NotificationCenter.default.post(name: WatchConnectivityRelay.codeBlueReset, object: nil)
        case "timerActivity":
            NotificationCenter.default.post(name: WatchConnectivityRelay.timerActivityReceived, object: nil, userInfo: message)
        case "watchShift":
            NotificationCenter.default.post(name: WatchConnectivityRelay.watchShiftReceived, object: nil, userInfo: message)
        default:
            NotificationCenter.default.post(name: WatchConnectivityRelay.tokenRequested, object: nil)   // token-request (legacy)
        }
    }

    /// Watch → phone: a task-status change to write back to Firestore. Re-broadcast
    /// so the plugin can hand it to `native-watch.js` (→ SMD_ICU_GROUPS.setTaskStatus).
    /// `transferUserInfo` (used by the watch) is delivered here, guaranteed + FIFO.
    /// Watch → phone with a reply: run a relayed calculator's compute on the
    /// phone (iOS HAS JavaScriptCore; watchOS does NOT) and reply {v,u,i}/{err}.
    func session(_ session: WCSession, didReceiveMessage message: [String: Any],
                 replyHandler: @escaping ([String: Any]) -> Void) {
        guard (message["kind"] as? String) == "calcCompute", let src = message["src"] as? String else {
            replyHandler(["err": "bad-request"]); return
        }
        let values = (message["values"] as? [String: Any]) ?? [:]
        replyHandler(WatchConnectivityRelay.evalCalc(src: src, values: values))
    }

    /// Evaluate a compute(v) source with the calculators.js helper set, returning
    /// a plist-safe `{v,u,i}` (interp HTML stripped) or `{err}`.
    static func evalCalc(src: String, values: [String: Any]) -> [String: Any] {
        #if canImport(JavaScriptCore)
        guard let ctx = JSContext() else { return ["err": "no-js"] }
        ctx.evaluateScript(calcHelpers)
        ctx.setObject(values as NSDictionary, forKeyedSubscript: "__v" as NSString)
        ctx.exception = nil
        guard let r = ctx.evaluateScript("(\(src))(__v)"), ctx.exception == nil, !r.isUndefined, !r.isNull else {
            return ["err": "Couldn't compute."]
        }
        if let e = r.objectForKeyedSubscript("err"), !e.isUndefined, !e.isNull {
            return ["err": e.toString() ?? "Enter all required values."]
        }
        var out: [String: Any] = [:]
        if let v = r.objectForKeyedSubscript("v"), !v.isUndefined, !v.isNull { out["v"] = v.toString() ?? "" }
        if let u = r.objectForKeyedSubscript("u"), !u.isUndefined, !u.isNull { out["u"] = u.toString() ?? "" }
        if let i = r.objectForKeyedSubscript("i"), !i.isUndefined, !i.isNull { out["i"] = stripHTML(i.toString() ?? "") }
        return out
        #else
        return ["err": "no-js"]
        #endif
    }

    private static func stripHTML(_ s: String) -> String {
        var out = "", inTag = false
        for ch in s { if ch == "<" { inTag = true } else if ch == ">" { inTag = false } else if !inTag { out.append(ch) } }
        return out.replacingOccurrences(of: "&lt;", with: "<").replacingOccurrences(of: "&gt;", with: ">")
                  .replacingOccurrences(of: "&amp;", with: "&").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static let calcHelpers = """
    function ok(x){return typeof x==='number'&&!isNaN(x)&&isFinite(x);}
    function ln(x){return Math.log(x);}
    function r1(x){return Math.round(x*10)/10;}
    function r0(x){return Math.round(x);}
    function band(score,bands){for(var i=0;i<bands.length;i++)if(score<=bands[i][0])return bands[i][1];return bands[bands.length-1][1];}
    var ERR={err:'Enter all required values.'};
    """

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) {
        switch userInfo["kind"] as? String {
        case "snapshotReceipt": receive(userInfo)
        case "taskStatus":
            NotificationCenter.default.post(name: WatchConnectivityRelay.taskStatusRequested,
                                            object: nil, userInfo: userInfo)
        case "watchPushToken":
            NotificationCenter.default.post(name: WatchConnectivityRelay.watchTokenReceived,
                                            object: nil, userInfo: userInfo)
        case "labAck":
            NotificationCenter.default.post(name: WatchConnectivityRelay.labAckRequested,
                                            object: nil, userInfo: userInfo)
        case "codeBlueSnapshot":
            NotificationCenter.default.post(name: WatchConnectivityRelay.codeBlueReceived,
                                            object: nil, userInfo: userInfo)
        case "codeBlueReset":
            NotificationCenter.default.post(name: WatchConnectivityRelay.codeBlueReset, object: nil)
        case "timerActivity":
            NotificationCenter.default.post(name: WatchConnectivityRelay.timerActivityReceived, object: nil, userInfo: userInfo)
        case "watchShift":
            NotificationCenter.default.post(name: WatchConnectivityRelay.watchShiftReceived, object: nil, userInfo: userInfo)
        default:
            break
        }
    }

    /// Watch → phone application context (coalesced, survives phone relaunch). Used
    /// to recover the latest Code Blue snapshot after the phone app is restarted.
    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        if applicationContext["codeBlueReset"] != nil {
            NotificationCenter.default.post(name: WatchConnectivityRelay.codeBlueReset, object: nil)
        } else if let state = applicationContext["codeBlueSnapshot"] {
            NotificationCenter.default.post(name: WatchConnectivityRelay.codeBlueReceived, object: nil,
                                            userInfo: ["kind": "codeBlueSnapshot", "state": state])
        }
    }

    static let tokenRequested = Notification.Name("SMDWatchTokenRequested")
    static let taskStatusRequested = Notification.Name("SMDWatchTaskStatusRequested")
    static let watchTokenReceived = Notification.Name("SMDWatchPushTokenReceived")
    static let labAckRequested = Notification.Name("SMDWatchLabAckRequested")
    static let codeBlueReceived = Notification.Name("SMDCodeBlueReceived")
    static let codeBlueReset = Notification.Name("SMDCodeBlueReset")
    static let timerActivityReceived = Notification.Name("SMDTimerActivityReceived")
    static let watchShiftReceived = Notification.Name("SMDWatchShiftReceived")
}
#else
/// Non-iOS fallback so the package still compiles everywhere.
final class WatchConnectivityRelay {
    func receiptStatus() -> [String: Any] { [:] }
    func updateContext(_ input: [String: Any]) -> Bool { false }
    func send(_ info: [String: Any]) {}
}
#endif
