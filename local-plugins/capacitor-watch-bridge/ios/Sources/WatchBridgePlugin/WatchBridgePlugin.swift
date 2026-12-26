import Foundation
import Combine
import Capacitor
import SwiftUI
import UserNotifications
import StewardMDWatchCore
#if canImport(WidgetKit)
import WidgetKit
#endif
#if canImport(WatchConnectivity)
import WatchConnectivity
#endif

/**
 * WatchBridge — publishes the signed-in session and favorites/recents to the
 * paired Apple Watch (StewardMD watchOS app + widgets).
 *
 * Exposed to JS as `Capacitor.Plugins.WatchBridge.publish({...})` / `.clear()`.
 * Called only from `native-watch.js`, which is `SMD_IS_NATIVE`-gated and no-ops
 * on the web build — so this plugin never affects the existing web/native flows.
 *
 * Transport is dual, for reliability:
 *   1. Shared App Group `UserDefaults` (group.in.stewardmd.app) — read by the
 *      watch app AND the WidgetKit extension. Persists across launches.
 *   2. `WCSession.updateApplicationContext` — pushes the latest state to the
 *      watch immediately when it is reachable (coalesced, latest-wins).
 *
 * Keys written to the App Group match `AppGroupStore` in StewardMDWatchCore
 * ("smd.session", "smd.favorites") so the watch decodes them directly.
 */
@objc(WatchBridgePlugin)
public class WatchBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WatchBridgePlugin"
    public let jsName = "WatchBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "publish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openCodeBlue", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clinicalActivityUpsert", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clinicalActivityEnd", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioBegin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioEnd", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioConfigure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioMutes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioMetronome", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioBreaths", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioTone", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioSpeak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioSetCues", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "codeBlueGetState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "codeBlueLog", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "codeBlueNotifyWatch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "codeTeam", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "watchShiftKept", returnType: CAPPluginReturnPromise)
    ]

    private let suiteName = "group.in.stewardmd.app"
    private let sessionKey = "smd.session"
    private let favoritesKey = "smd.favorites"
    private let recentsKey = "smd.recents"
    private let notifPrefsKey = "smd.notifPrefs"
    private let glanceKey = "smd.glance"
    private let watchlistKey = "smd.watchlist"
    private let criticalsKey = "smd.criticals"
    private let tasksKey = "smd.tasks"
    private let calcsKey = "smd.calcs"

    private lazy var relay = WatchConnectivityRelay()
    /// Last Code Blue running state emitted to JS — so `codeBlueActive` fires only on change.
    private var lastCodeBlueRunning: Bool?
    /// Streams every merged Code Blue state (watch frames + phone scribe entries) to JS as `codeBlueState`.
    private var codeBlueStateObserver: AnyCancellable?

    override public func load() {
        // Force the WCSession to activate at plugin load so getStatus() is reliable.
        _ = relay
        // Start the phone-side Code Blue live mirror so it ingests + persists even
        // before the Command Center screen is opened.
        DispatchQueue.main.async { [weak self] in
            CodeBlueLiveModel.shared.begin()
            self?.codeBlueStateObserver = CodeBlueLiveModel.shared.$state.dropFirst().sink { [weak self] st in
                self?.notifyListeners("codeBlueState", data: Self.codeBlueDict(st, receivedAt: CodeBlueLiveModel.shared.lastWatchUpdate))
            }
        }
        // Start the Sepsis/Procedure Live Activity driver (listens for the watch's timerActivity relay).
        DispatchQueue.main.async { TimerActivityManager.shared.begin() }
        // Tell the web layer when a code goes active/inactive (drives the on-screen
        // "CODE BLUE" alert banner). Fires only on a running-state change.
        NotificationCenter.default.addObserver(
            forName: WatchConnectivityRelay.codeBlueReceived, object: nil, queue: .main
        ) { [weak self] note in
            guard let self = self,
                  let data = note.userInfo?["state"] as? Data,
                  let state = try? JSONDecoder().decode(CodeBlueState.self, from: data) else { return }
            if self.lastCodeBlueRunning != state.running {
                self.lastCodeBlueRunning = state.running
                self.notifyListeners("codeBlueActive", data: ["running": state.running])
                // Local alert so the phone notifies even when the app is closed/backgrounded
                // (WatchConnectivity woke it to deliver this). Cleared when the code ends.
                if state.running { self.postCodeBlueAlert() } else { self.clearCodeBlueAlert() }
            }
        }
        // Reset from the watch → dismiss the on-screen alert + re-arm for the next code.
        NotificationCenter.default.addObserver(
            forName: WatchConnectivityRelay.codeBlueReset, object: nil, queue: .main
        ) { [weak self] _ in
            self?.lastCodeBlueRunning = false
            self?.notifyListeners("codeBlueActive", data: ["running": false])
            self?.clearCodeBlueAlert()
        }
        // When the watch asks for a fresh token, re-emit to JS so native-watch.js
        // republishes. Decoupled via a string-keyed notification (same pattern as
        // AppOrientationPlugin) so the plugin owns no cross-module symbols.
        #if canImport(WatchConnectivity)
        NotificationCenter.default.addObserver(
            forName: WatchConnectivityRelay.tokenRequested, object: nil, queue: .main
        ) { [weak self] _ in
            self?.notifyListeners("tokenRequested", data: [:])
        }
        // Watch → phone: a spoken note or one duty's own numbers (shift-tools.js keeps them, then answers watchShiftKept).
        NotificationCenter.default.addObserver(
            forName: WatchConnectivityRelay.watchShiftReceived, object: nil, queue: .main
        ) { [weak self] note in
            self?.notifyListeners("watchShift", data: (note.userInfo as? [String: Any]) ?? [:], retainUntilConsumed: true)
        }
        // Watch → phone task-status write-back → JS (SMD_ICU_GROUPS.setTaskStatus).
        NotificationCenter.default.addObserver(
            forName: WatchConnectivityRelay.taskStatusRequested, object: nil, queue: .main
        ) { [weak self] note in
            self?.notifyListeners("taskStatus", data: (note.userInfo as? [String: Any]) ?? [:])
        }
        // Watch → phone APNs token → JS (POST /api/push/register-native, platform "watch").
        NotificationCenter.default.addObserver(
            forName: WatchConnectivityRelay.watchTokenReceived, object: nil, queue: .main
        ) { [weak self] note in
            self?.notifyListeners("watchPushToken", data: (note.userInfo as? [String: Any]) ?? [:])
        }
        // Watch → phone critical-ack → JS (SMD_ICU_GROUPS.addTimelineEvent).
        NotificationCenter.default.addObserver(
            forName: WatchConnectivityRelay.labAckRequested, object: nil, queue: .main
        ) { [weak self] note in
            self?.notifyListeners("labAck", data: (note.userInfo as? [String: Any]) ?? [:])
        }
        #endif
    }

    /// Live WCSession state for the Settings → Apple Watch page (auto-detects
    /// pairing). iOS-only properties; on any other platform returns supported:false.
    @objc func getStatus(_ call: CAPPluginCall) {
        #if canImport(WatchConnectivity)
        guard WCSession.isSupported() else { call.resolve(["supported": false]); return }
        let s = WCSession.default
        call.resolve([
            "supported": true,
            "receipt": relay.receiptStatus(),
            "paired": s.isPaired,
            "watchAppInstalled": s.isWatchAppInstalled,
            "complicationEnabled": s.isComplicationEnabled,
            "reachable": s.isReachable,
            "activationState": s.activationState.rawValue
        ])
        #else
        call.resolve(["supported": false])
        #endif
    }

    @objc func publish(_ call: CAPPluginCall) {
        // Session — encode {uid, idToken, expiresAt, doctorName, hospital} exactly as
        // StewardMDWatchCore.Session. doctorName/hospital are optional (only added when
        // present) so an older web payload without them stays backward-compatible.
        var session: [String: Any] = [:]
        if let uid = call.getString("uid") { session["uid"] = uid }
        if let token = call.getString("idToken") { session["idToken"] = token }
        if let exp = call.getDouble("expiresAt") { session["expiresAt"] = exp }
        if let name = call.getString("doctorName") { session["doctorName"] = name }
        if let hospital = call.getString("hospital") { session["hospital"] = hospital }

        // JSArray elements are already JSON-compatible (String/NSNumber/NSNull/…).
        let favorites: [Any] = call.getArray("favorites") ?? []
        let recents: [Any] = call.getArray("recents") ?? []
        let notifPrefs = call.getObject("notifPrefs")
        // glance (census/counts) + watchlist are OPTIONAL — only forwarded when the
        // caller provides them, so a session-only publish never wipes the watch's
        // last-known census/patient list.
        let glance = call.getObject("glance")
        let watchlist = call.getArray("watchlist")
        let criticals = call.getArray("criticals")
        let tasks = call.getArray("tasks")
        let role = call.getString("role")
        let calcDefs = call.getArray("calcDefs")

        let sessionData = try? JSONSerialization.data(withJSONObject: session)
        let favData = try? JSONSerialization.data(withJSONObject: favorites)
        let recentsData = try? JSONSerialization.data(withJSONObject: recents)
        let notifData = notifPrefs.flatMap { try? JSONSerialization.data(withJSONObject: $0) }
        let glanceData = glance.flatMap { try? JSONSerialization.data(withJSONObject: $0) }
        let watchlistData = watchlist.flatMap { try? JSONSerialization.data(withJSONObject: $0) }
        let criticalsData = criticals.flatMap { try? JSONSerialization.data(withJSONObject: $0) }
        let tasksData = tasks.flatMap { try? JSONSerialization.data(withJSONObject: $0) }
        let calcDefsData = calcDefs.flatMap { try? JSONSerialization.data(withJSONObject: $0) }

        if let d = UserDefaults(suiteName: suiteName) {
            d.set(sessionData, forKey: sessionKey)
            d.set(favData, forKey: favoritesKey)
            d.set(recentsData, forKey: recentsKey)
            if let n = notifData { d.set(n, forKey: notifPrefsKey) }
            if let g = glanceData { d.set(g, forKey: glanceKey) }
            if let w = watchlistData { d.set(w, forKey: watchlistKey) }
            if let c = criticalsData { d.set(c, forKey: criticalsKey) }
            if let t = tasksData { d.set(t, forKey: tasksKey) }
            if let c = calcDefsData { d.set(c, forKey: calcsKey) }
        }

        var context: [String: Any] = [:]
        if let s = sessionData { context["session"] = s }
        if let f = favData { context["favorites"] = f }
        if let r = recentsData { context["recents"] = r }
        if let n = notifData { context["notifPrefs"] = n }
        if let g = glanceData { context["glance"] = g }
        if let w = watchlistData { context["watchlist"] = w }
        if let c = criticalsData { context["criticals"] = c }
        if let t = tasksData { context["tasks"] = t }
        if let r = role { context["role"] = r }
        if let c = calcDefsData { context["calcDefs"] = c }
        if let f = call.getObject("accessoryFlags"), let d = try? JSONSerialization.data(withJSONObject: f) { context["accessoryFlags"] = d }
        if let k = call.getArray("codeKinds") as? [String] { context["codeKinds"] = k }

        context["snapshotReady"] = call.getBool("snapshotReady") ?? false
        context["privateMode"] = call.getBool("privateMode") ?? false
        context["homeTool"] = call.getString("homeTool") ?? "calculators"
        guard relay.updateContext(context) else { call.reject("Watch transfer failed"); return }

        // Refresh the iOS home-screen widgets promptly when a fresh glance is published (otherwise they
        // wait for the 30-min timeline floor). No-op when no widgets are installed.
        #if canImport(WidgetKit)
        if glanceData != nil { WidgetCenter.shared.reloadAllTimelines() }
        #endif

        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        if let d = UserDefaults(suiteName: suiteName) {
            d.removeObject(forKey: sessionKey)
            d.removeObject(forKey: favoritesKey)
            d.removeObject(forKey: recentsKey)
            d.removeObject(forKey: notifPrefsKey)
            d.removeObject(forKey: glanceKey)
            d.removeObject(forKey: watchlistKey)
            d.removeObject(forKey: criticalsKey)
            d.removeObject(forKey: tasksKey)
            d.removeObject(forKey: calcsKey)
        }
        // Privacy: clear the on-device Code Blue log on sign-out (design §10).
        DispatchQueue.main.async { CodeBlueLiveModel.shared.clearLocal() }
        guard relay.updateContext(["cleared": true]) else { call.reject("Watch clear failed"); return }
        call.resolve()
    }

    private static let codeBlueAlertId = "smd-codeblue-alert"

    /// Post an immediate local notification when a code starts, so the clinician is
    /// alerted even with the app closed/backgrounded. Tapping it opens the app, where
    /// the on-screen "CODE BLUE" banner is already showing to enter the Command Center.
    private func postCodeBlueAlert() {
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound]) { _, _ in }
        let content = UNMutableNotificationContent()
        content.title = "CODE BLUE"
        content.body = "A code is active. Tap to open the Command Center."
        content.sound = .default
        content.userInfo = ["smdCodeBlue": true]
        let req = UNNotificationRequest(identifier: Self.codeBlueAlertId, content: content, trigger: nil)
        center.add(req, withCompletionHandler: nil)
    }

    private func clearCodeBlueAlert() {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [Self.codeBlueAlertId])
        center.removeDeliveredNotifications(withIdentifiers: [Self.codeBlueAlertId])
    }

    /// Present the native SwiftUI Code Blue Command Center full-screen from the web
    /// home card (design §4.1). Export taps are relayed to JS via `codeBlueExport`.
    /// Phone-app Live Activities (live-activities.js). See ClinicalActivityBridge.
    @objc func clinicalActivityUpsert(_ call: CAPPluginCall) { ClinicalActivityBridge.upsert(call) }
    @objc func clinicalActivityEnd(_ call: CAPPluginCall) { ClinicalActivityBridge.end(call) }

    /// JSON-safe snapshot of the merged Code Blue state for the web screen. `elapsed` is the
    /// watch clock at `receivedAtMs` (epoch ms on this phone), so JS can add the time since.
    static func codeBlueDict(_ s: CodeBlueState, receivedAt: Date?) -> [String: Any] {
        var out = baseCodeBlueDict(s, receivedAt: receivedAt)
        if let first = s.firstCompressionAt { out["firstCompressionAt"] = first }
        return out
    }
    private static func baseCodeBlueDict(_ s: CodeBlueState, receivedAt: Date?) -> [String: Any] {
        [
            "running": s.running, "paused": s.paused, "rosc": s.rosc,
            "elapsed": s.elapsed,
            "receivedAtMs": (receivedAt ?? Date()).timeIntervalSince1970 * 1000,
            "mode": (s.mode ?? .adult).rawValue,
            "cycle": s.cycle, "shockCount": s.shockCount, "adrenalineCount": s.adrenalineCount,
            "events": s.events.map { e -> [String: Any] in
                ["id": e.id, "elapsed": e.elapsed, "kind": e.kind.rawValue, "label": e.label, "source": e.sourceDeviceId]
            }
        ]
    }

    /// Current merged state, so the web screen can join a watch code that started before it opened.
    @objc func codeBlueGetState(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let m = CodeBlueLiveModel.shared
            call.resolve(Self.codeBlueDict(m.state, receivedAt: m.lastWatchUpdate))
        }
    }

    /// Scribe an event from the web screen into the same record the watch feeds
    /// (kind: shock | drug | rhythm | rosc). Ignored unless a code is running.
    @objc func codeBlueLog(_ call: CAPPluginCall) {
        guard let kind = call.getString("kind") else { call.reject("kind required"); return }
        let label = String((call.getString("label") ?? "").prefix(80))
        DispatchQueue.main.async {
            let m = CodeBlueLiveModel.shared
            switch kind {
            case "shock": m.logShock(energyJ: call.getInt("energyJ"))
            case "drug": m.logDrug(label)
            case "rhythm": m.logRhythm(label)
            case "rosc": m.logROSC()
            default: call.reject("unknown kind"); return
            }
            call.resolve()
        }
    }

    /// This phone's place in a Code Blue team, for its own watch: which cues to speak, and if it is a drill.
    @objc func codeTeam(_ call: CAPPluginCall) {
        relay.send(["kind": "codeTeam", "role": call.getString("role") ?? "", "drill": call.getBool("drill") ?? false,
                    "active": call.getBool("active") ?? false, "prompts": call.getBool("prompts") ?? false,
                    "fatigue": call.getBool("fatigue") ?? false])
        call.resolve()
    }

    /// The web layer has kept a watch note or a duty: the watch may delete its copy.
    @objc func watchShiftKept(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.isEmpty else { call.reject("id required"); return }
        relay.send(["kind": "watchShiftKept", "id": id])
        call.resolve()
    }

    /// A code started (or ended) on the phone: tell the paired watch so it can offer to join. The
    /// watch never auto-starts a code; it shows a prompt. Sent live when reachable and as a queued
    /// transferUserInfo so a sleeping watch app still gets it (the watch dedupes by startedAtMs).
    @objc func codeBlueNotifyWatch(_ call: CAPPluginCall) {
        #if canImport(WatchConnectivity)
        guard WCSession.isSupported() else { call.resolve(["sent": false]); return }
        let s = WCSession.default
        guard s.activationState == .activated, s.isPaired, s.isWatchAppInstalled else { call.resolve(["sent": false]); return }
        let running = call.getBool("running") ?? false
        var msg: [String: Any] = ["kind": running ? "phoneCodeStart" : "phoneCodeEnd"]
        if running {
            let mode = call.getString("mode") ?? "adult"
            msg["mode"] = ["adult", "paediatric", "neonatal"].contains(mode) ? mode : "adult"
            msg["startedAtMs"] = call.getDouble("startedAtMs") ?? Date().timeIntervalSince1970 * 1000
        }
        if s.isReachable { s.sendMessage(msg, replyHandler: nil, errorHandler: nil) }
        s.transferUserInfo(msg)
        call.resolve(["sent": true])
        #else
        call.resolve(["sent": false])
        #endif
    }

    // Native Code Blue cues that keep playing with the screen locked (CodeBlueAudioEngine).
    @objc func audioBegin(_ call: CAPPluginCall) {
        call.resolve(["active": CodeBlueAudioEngine.shared.begin()])
    }
    @objc func audioEnd(_ call: CAPPluginCall) {
        CodeBlueAudioEngine.shared.end(); call.resolve()
    }
    @objc func audioConfigure(_ call: CAPPluginCall) {
        CodeBlueAudioEngine.shared.configure(bpm: call.getInt("bpm"), voiceRate: call.getDouble("voiceRate"), lowAlert: call.getBool("lowAlert"))
        call.resolve()
    }
    @objc func audioMutes(_ call: CAPPluginCall) {
        CodeBlueAudioEngine.shared.setMutes(voice: call.getBool("voice"), metronome: call.getBool("metronome"), breaths: call.getBool("breaths"))
        call.resolve()
    }
    @objc func audioMetronome(_ call: CAPPluginCall) {
        CodeBlueAudioEngine.shared.setMetronome(on: call.getBool("on") ?? false); call.resolve()
    }
    @objc func audioBreaths(_ call: CAPPluginCall) {
        CodeBlueAudioEngine.shared.setBreaths(on: call.getBool("on") ?? false, intervalSeconds: call.getDouble("intervalSeconds") ?? 6)
        call.resolve()
    }
    @objc func audioTone(_ call: CAPPluginCall) {
        guard let kind = call.getString("kind") else { call.reject("kind required"); return }
        if kind == "resetOverdue" { CodeBlueAudioEngine.shared.resetOverdue() } else { CodeBlueAudioEngine.shared.playTone(kind) }
        call.resolve()
    }
    @objc func audioSpeak(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else { call.reject("text required"); return }
        CodeBlueAudioEngine.shared.speak(text); call.resolve()
    }
    @objc func audioSetCues(_ call: CAPPluginCall) {
        let raw = call.getArray("cues", JSObject.self) ?? []
        let cues = raw.compactMap { o -> CodeBlueAudioEngine.Cue? in
            guard let at = o["atMs"] as? Double ?? (o["atMs"] as? Int).map(Double.init) else { return nil }
            return CodeBlueAudioEngine.Cue(atMs: at, speak: o["speak"] as? String, tone: o["tone"] as? String)
        }
        CodeBlueAudioEngine.shared.setCues(cues); call.resolve()
    }

    @objc func openCodeBlue(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let presenter = self.bridge?.viewController else {
                call.reject("no-vc"); return
            }
            let uid = call.getString("uid") ?? ""
            let gid = call.getString("gid") ?? ""
            let pid = call.getString("pid") ?? ""
            let label = call.getString("chartLabel") ?? ""
            let root = CommandCenterView(
                chartLabel: label,
                onExport: { [weak self] detail in
                    self?.notifyListeners("codeBlueExport", data: ["detail": detail, "uid": uid,
                                                                    "gid": gid, "pid": pid, "chartLabel": label])
                },
                onClose: { presenter.presentedViewController?.dismiss(animated: true) }
            )
            let host = UIHostingController(rootView: root)
            host.modalPresentationStyle = .fullScreen
            presenter.present(host, animated: true)
            call.resolve()
        }
    }
}
