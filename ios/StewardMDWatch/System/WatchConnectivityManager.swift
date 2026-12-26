import Foundation
import Combine
import StewardMDWatchCore
#if canImport(WatchConnectivity)
import WatchConnectivity
#endif

/// The WATCH-SIDE WatchConnectivity receiver — the other half of the bridge.
///
/// App Group `UserDefaults` is per-device and does NOT cross the iPhone↔Watch
/// boundary, so the ONLY transport is WatchConnectivity. The iPhone plugin sends
/// the session/favorites/relayed-state via `updateApplicationContext`; this
/// receives it, persists into the WATCH's own App Group (so the watch app + its
/// widgets can read it), and refreshes the UI. It can also ask the phone for a
/// fresh Firebase token when the current one is missing/expired.
@MainActor
final class WatchConnectivityManager: NSObject, ObservableObject {
    static let shared = WatchConnectivityManager()

    @Published private(set) var lastReceived: Date?
    /// The clinician's role in the shared unit (relayed) — gates task visibility.
    @Published private(set) var role: String?
    /// Whether the paired iPhone is currently reachable (drives the "not connected"
    /// banner + gates phone-side compute / task write-back).
    @Published private(set) var isReachable: Bool = false
    private let store = WatchServices.store

    /// A code started on the iPhone that the watch has not joined yet. The watch never
    /// auto-starts: Code Blue shows a "Join" prompt for it (CodeBlueView).
    struct PhoneCodeRequest: Equatable { let startedAt: Date; let mode: CodeMode }
    @Published private(set) var phoneCode: PhoneCodeRequest?
    private var lastPhoneStartMs: Double = 0

    /// Phone relay for a code started or ended on the phone (live message or queued user info).
    func handlePhoneCode(_ info: [String: Any]) {
        switch info["kind"] as? String {
        case "phoneCodeStart":
            guard let ms = info["startedAtMs"] as? Double, ms != lastPhoneStartMs else { return }
            let started = Date(timeIntervalSince1970: ms / 1000)
            let age = Date().timeIntervalSince(started)
            guard age < 6 * 3600, age > -60 else { return }   // ignore stale or far-future requests
            lastPhoneStartMs = ms
            let mode = CodeMode(rawValue: (info["mode"] as? String) ?? "adult") ?? .adult
            phoneCode = PhoneCodeRequest(startedAt: started, mode: mode)
            HapticManager.play(.critical)
            ResusAlerts.requestAuth()
            ResusAlerts.schedule(id: "phone-code", after: 1, title: "Code Blue",
                                 body: "Code started on iPhone. Open to join.", repeats: false)
            NotificationCenter.default.post(name: .smdPhoneCodeStart, object: nil)
        case "phoneCodeEnd":
            phoneCode = nil
            ResusAlerts.cancel(["phone-code"])
        case "codeTeam":
            // This doctor's place in a Code Blue team, set on their own iPhone. Watches never talk to each other.
            let on = info["active"] as? Bool ?? false
            codeTeam = CodeTeam(active: on, role: on ? CodeTeamRole(rawValue: info["role"] as? String ?? "") : nil,
                                drill: info["drill"] as? Bool ?? false, prompts: info["prompts"] as? Bool ?? false,
                                fatigue: info["fatigue"] as? Bool ?? false)
        case "watchShiftKept":
            if let id = info["id"] as? String { ShiftOutbox.shared.delivered(id) }
        default:
            break
        }
    }

    struct CodeTeam: Equatable { var active = false; var role: CodeTeamRole?; var drill = false; var prompts = false; var fatigue = false }
    @Published private(set) var codeTeam = CodeTeam()
    /// New Code Blue event kinds the paired phone said it can read.
    var phoneReads: Set<String> { Set(UserDefaults.standard.stringArray(forKey: "smd.codeKinds") ?? []) }
    /// The phone's accessory flags (accessory-flags.js). On until the phone says otherwise, as there.
    func flag(_ key: String, default on: Bool) -> Bool { (UserDefaults.standard.dictionary(forKey: "smd.accFlags")?[key] as? Bool) ?? on }
    func sendShift(_ message: [String: Any]) { relaySend(message) }

    /// The watch joined (or dismissed) the phone's code; stop prompting for it.
    func clearPhoneCode() { phoneCode = nil; ResusAlerts.cancel(["phone-code"]) }

    func activate() {
        lastReceived = UserDefaults.standard.object(forKey: "smd.clinicalAt") as? Date
        // Seed the UI from the last-known relayed data so it isn't empty on launch.
        WatchServices.watchlist.set(store.loadWatchlist())
        WatchServices.labs.ingest(store.loadCriticals())
        WatchServices.tasks.ingest(store.loadTasks())
        GlancePublisher.setOpenTasks(WatchServices.tasks.openCount)
        WatchServices.tasks.onAction = { [weak self] action in
            self?.enqueue(group: action.groupId, patient: action.patientId, task: action.taskId, status: action.status)
        }
        WatchServices.labs.onAcknowledge = { [weak self] alert in
            guard let group = alert.groupId, let patient = alert.patientId,
                  alert.id.hasPrefix("icu-result-") else { return }
            self?.enqueue(group: group, patient: patient, lab: alert.id,
                          title: "Acknowledged " + alert.analyte + " " + alert.value + " " + (alert.units ?? ""))
        }
        retryWrites()
        WatchServices.calcs.set(store.loadCalcs())
        #if canImport(WatchConnectivity)
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
        #endif
    }

    private let outboxKey = "smd.watch.writes.v1"
    private var writing = false
    @Published private(set) var pendingCount = 0
    @Published private(set) var blocked = false
    func pending(task: WatchTask) -> Bool {
        outbox.contains { $0["taskId"] == task.id && $0["patientId"] == task.patientId && $0["groupId"] == task.groupId }
    }

    func pending(lab: String) -> Bool { outbox.contains { $0["labId"] == lab } }

    private var outbox: [[String: String]] {
        get { UserDefaults.standard.array(forKey: outboxKey) as? [[String: String]] ?? [] }
        set {
            UserDefaults.standard.set(newValue, forKey: outboxKey)
            pendingCount = newValue.count
        }
    }

    private func enqueue(group: String, patient: String, task: String? = nil, status: String? = nil,
                         lab: String? = nil, title: String? = nil) {
        guard let uid = store.loadSession()?.uid, !group.isEmpty, !patient.isEmpty else { return }
        var row = ["groupId": group, "patientId": patient, "uid": uid,
                   "operationId": UUID().uuidString, "kind": task == nil ? "labAck" : "taskStatus"]
        row["taskId"] = task
        row["status"] = status
        row["labId"] = lab
        row["title"] = title
        outbox.append(row)
        retryWrites()
    }

    func retryWrites() {
        pendingCount = outbox.count
        guard !writing else { return }
        blocked = false
        writing = true
        Task {
            defer { writing = false }
            var attempted: Set<String> = []
            while let row = outbox.first(where: { !attempted.contains($0["operationId"] ?? "") }),
                  let session = store.loadSession(), session.uid == row["uid"],
                  let group = row["groupId"], let patient = row["patientId"], let id = row["operationId"] {
                attempted.insert(id)
                guard session.isValid, let token = session.idToken else { requestToken(); return }
                let api = AppAPI(client: APIClient(tokenProvider: WatchToken(value: token)))
                do {
                    if let task = row["taskId"], let status = row["status"] {
                        try await api.setTaskStatus(gid: group, pid: patient, taskId: task, status: status, operationId: id)
                    } else if let title = row["title"], let lab = row["labId"] {
                        try await api.appendTimeline(gid: group, pid: patient, title: title, detail: lab, operationId: id)
                    } else { return }
                    outbox.removeAll { $0 == row }
                } catch {
                    guard outbox.contains(row), store.loadSession()?.uid == row["uid"] else { return }
                    if case APIError.http(let code) = error, [400, 403, 404, 409].contains(code) {
                        blocked = true
                        continue
                    }
                    relaySend(row)
                }
            }
        }
    }

    /// Send a relay payload to the phone: `sendMessage` when reachable (immediate),
    /// else `transferUserInfo` (guaranteed, queued, delivered when reachable). The
    /// phone routes both by `kind`.
    private func relaySend(_ info: [String: Any]) {
        #if canImport(WatchConnectivity)
        let s = WCSession.default
        guard WCSession.isSupported() else { return }
        guard s.activationState == .activated else { return }
        if s.isReachable {
            s.sendMessage(info, replyHandler: nil, errorHandler: { _ in s.transferUserInfo(info) })
        } else {
            s.transferUserInfo(info)
        }
        #endif
    }

    /// Timer Live Activity → phone (Sepsis bundle / Procedure stopwatch). One message on start and one
    /// on stop; the phone renders the running clock natively from `startedAt`, so no per-second stream.
    /// type = "sepsis" | "procedure". targetSeconds = countdown length (sepsis) or 0 (procedure count-up).
    func sendTimerActivity(type: String, startedAt: Date, targetSeconds: Double, running: Bool, bundleDone: Int = 0) {
        relaySend([
            "kind": "timerActivity",
            "timerType": type,
            "startedAt": startedAt.timeIntervalSince1970,
            "targetSeconds": targetSeconds,
            "running": running,
            "bundleDone": bundleDone
        ])
    }

    /// Live Code Blue state → phone. `sendMessage` when reachable (immediate, for the
    /// live-feeling Command Center); silently dropped when unreachable — the periodic
    /// snapshot (below) guarantees eventual delivery + recovery.
    func streamCodeBlue(_ state: CodeBlueState) {
        #if canImport(WatchConnectivity)
        guard WCSession.isSupported(), let data = try? JSONEncoder().encode(state) else { return }
        let s = WCSession.default
        if s.activationState == .activated, s.isReachable {
            s.sendMessage(["kind": "codeBlueLive", "state": data], replyHandler: nil, errorHandler: nil)
        }
        #endif
    }

    /// Guaranteed snapshot → phone: `transferUserInfo` (queued, FIFO, background-safe)
    /// for auto-recovery after a disconnect, plus `updateApplicationContext` (coalesced,
    /// survives phone relaunch). Call periodically and on End/ROSC.
    func streamCodeBlueSnapshot(_ state: CodeBlueState) {
        #if canImport(WatchConnectivity)
        guard WCSession.isSupported(), let data = try? JSONEncoder().encode(state) else { return }
        let s = WCSession.default
        guard s.activationState == .activated else { return }
        s.transferUserInfo(["kind": "codeBlueSnapshot", "state": data])
        try? s.updateApplicationContext(["codeBlueSnapshot": data])
        #endif
    }

    /// Tell the phone to wipe its Code Blue records (Reset). Sent immediately + queued,
    /// and overwrites the app context so a phone relaunch never restores stale state.
    func sendCodeBlueReset() {
        #if canImport(WatchConnectivity)
        guard WCSession.isSupported() else { return }
        relaySend(["kind": "codeBlueReset"])
        let s = WCSession.default
        if s.activationState == .activated { try? s.updateApplicationContext(["codeBlueReset": true]) }
        #endif
    }

    /// Relay this watch's APNs device token to the phone, which registers it with
    /// the backend (`/api/push/register-native`, platform "watch").
    func sendWatchPushToken(_ token: String) {
        #if canImport(WatchConnectivity)
        guard WCSession.isSupported() else { return }
        WCSession.default.transferUserInfo(["kind": "watchPushToken", "token": token])
        #endif
    }

    /// Ask the iPhone to compute a relayed calculator (watchOS lacks JavaScriptCore).
    /// Returns a result when the phone is reachable, else a friendly error.
    func computeOnPhone(src: String, values: [String: Any]) async -> CalcOutput {
        #if canImport(WatchConnectivity)
        let s = WCSession.default
        guard WCSession.isSupported(), s.activationState == .activated, s.isReachable else {
            return CalcOutput(value: "—", unit: "", interp: "", error: "Open StewardMD on your iPhone (nearby) to compute this.")
        }
        return await withCheckedContinuation { cont in
            s.sendMessage(["kind": "calcCompute", "src": src, "values": values], replyHandler: { reply in
                if let e = reply["err"] as? String {
                    cont.resume(returning: CalcOutput(value: "—", unit: "", interp: "", error: e))
                } else {
                    cont.resume(returning: CalcOutput(value: reply["v"] as? String ?? "—",
                                                      unit: reply["u"] as? String ?? "",
                                                      interp: reply["i"] as? String ?? "", error: nil))
                }
            }, errorHandler: { _ in
                cont.resume(returning: CalcOutput(value: "—", unit: "", interp: "", error: "Couldn't reach iPhone."))
            })
        }
        #else
        return CalcOutput(value: "—", unit: "", interp: "", error: "unavailable")
        #endif
    }

    /// Ask the paired iPhone to mint + publish a fresh ID token.
    func requestToken() {
        #if canImport(WatchConnectivity)
        let s = WCSession.default
        guard s.activationState == .activated, s.isReachable else { return }
        s.sendMessage(["kind": WCMessageKind.tokenRequest.rawValue], replyHandler: nil, errorHandler: nil)
        #endif
    }

    /// Decode a received context and fan it out to the App Group + shared models.
    fileprivate func apply(_ context: [String: Any]) async {
        let defaults = UserDefaults.standard
        let revision = context["revision"] as? Double ?? 0
        let last = defaults.double(forKey: "smd.watch.revision")
        guard last == 0 || revision > last else { return }
        let clear = context["cleared"] as? Bool == true
        let session = (context["session"] as? Data).flatMap { try? JSONDecoder().decode(Session.self, from: $0) }
        guard clear || session?.uid != nil else { return }
        let changed = session?.uid != store.loadSession()?.uid
        defaults.set(revision, forKey: "smd.watch.revision")
        if clear || changed {
            store.clear()
            outbox = []
            blocked = false
            WatchServices.calcs.set([])
            role = nil
            lastReceived = nil
            defaults.removeObject(forKey: "smd.clinicalAt")
        }
        let hidden = context["privateMode"] as? Bool == true
        if hidden {
            store.saveWatchlist([])
            store.saveTasks([])
            store.saveCriticals([])
            store.saveGlance(GlanceState())
        }
        if clear || changed || hidden {
            WatchServices.labs.resetSnapshot()
            WatchServices.tasks.replaceSnapshot([])
            WatchServices.watchlist.set([])
            GlancePublisher.setCritical(count: 0, top: nil)
        }
        if changed || clear || WatchServices.labs.accountID != session?.uid {
            await WatchServices.labs.setAccount(session?.uid)
            guard defaults.double(forKey: "smd.watch.revision") <= revision else { return }
        }
        if clear {
            receipt(context, complete: false)
            broadcast()
            return
        }
        guard let session else { return }
        store.saveSession(session)
        defaults.set(context["homeTool"] as? String, forKey: "smd.homeTool")
        defaults.set(hidden, forKey: "smd.privateMode")
        if let d = context["favorites"] as? Data, let f = try? JSONDecoder().decode([Favorite].self, from: d) {
            store.saveFavorites(f)
        }
        let complete = context["snapshotReady"] as? Bool == true
        if complete {
            let decoder = JSONDecoder()
            guard let wData = context["watchlist"] as? Data, let cData = context["criticals"] as? Data,
                  let tData = context["tasks"] as? Data,
                  let w = try? decoder.decode([WatchlistEntry].self, from: wData),
                  let c = try? decoder.decode([LabAlert].self, from: cData),
                  let t = try? decoder.decode([WatchTask].self, from: tData) else { broadcast(); return }
            store.saveWatchlist(w)
            store.saveCriticals(c)
            store.saveTasks(t)
            WatchServices.watchlist.set(w)
            WatchServices.labs.replaceSnapshot(c)
            WatchServices.tasks.replaceSnapshot(t)
            var glance = GlanceState()
            if let data = context["glance"] as? Data,
               let dict = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                glance = glance.merged(with: dict)
            }
            glance.tasksDue = WatchServices.tasks.openCount
            store.saveGlance(glance)
            GlancePublisher.setCritical(count: WatchServices.labs.unacknowledgedCount, top: nil)
            lastReceived = Date(timeIntervalSince1970: revision / 1000)
            defaults.set(lastReceived, forKey: "smd.clinicalAt")
        }
        if let s = context["role"] as? String {
            role = s
        }
        if let d = context["calcDefs"] as? Data, let c = try? JSONDecoder().decode([RelayedCalc].self, from: d) {
            store.saveCalcs(c)          // persist favorited calculators for offline use
            WatchServices.calcs.set(c)
        }
        if let d = context["accessoryFlags"] as? Data, let f = try? JSONDecoder().decode([String: Bool].self, from: d) {
            defaults.set(f, forKey: "smd.accFlags")
        }
        if let k = context["codeKinds"] as? [String] { defaults.set(k, forKey: "smd.codeKinds") }
        ShiftOutbox.shared.resend()
        if let d = context["notifPrefs"] as? Data, let p = try? JSONDecoder().decode([String: Bool].self, from: d) {
            store.saveNotifPrefs(p)
        }
        retryWrites()
        Task { await WatchServices.labs.syncAcknowledgements() }
        receipt(context, complete: complete)
        broadcast()
    }

    private func receipt(_ context: [String: Any], complete: Bool) {
        guard let id = context["receiptID"] as? String else { return }
        let pending = pendingCount
        Task {
            let count = await WatchServices.ackQueue.pendingCount
            relaySend(["kind": "snapshotReceipt", "receiptID": id, "pending": count + pending,
                       "complete": complete, "cleared": context["cleared"] as? Bool ?? false,
                       "version": WatchServices.appVersion])
        }
    }

    private func broadcast() {
        NotificationCenter.default.post(name: .smdWatchDataUpdated, object: nil)
    }
}

extension Notification.Name {
    /// Posted when bridged data (session/favorites/glance) is received or cleared.
    static let smdWatchDataUpdated = Notification.Name("smdWatchDataUpdated")
    /// Posted when the iPhone starts a Code Blue the watch can join.
    static let smdPhoneCodeStart = Notification.Name("smdPhoneCodeStart")
}

#if canImport(WatchConnectivity)
extension WatchConnectivityManager: WCSessionDelegate {
    // Delegate callbacks arrive off the main actor → hop back on.
    nonisolated func session(_ session: WCSession,
                             activationDidCompleteWith activationState: WCSessionActivationState,
                             error: Error?) {
        let ctx = session.receivedApplicationContext   // latest, even if sent pre-activation
        let reachable = session.isReachable
        Task { @MainActor in
            self.isReachable = reachable
            if !ctx.isEmpty { await self.apply(ctx) }
            self.retryWrites()
        }
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        Task { @MainActor in await self.apply(applicationContext) }
    }

    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        Task { @MainActor in self.handlePhoneCode(message) }
    }

    nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        Task { @MainActor in self.handlePhoneCode(userInfo) }
    }

    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        let reachable = session.isReachable
        Task { @MainActor in self.isReachable = reachable; if reachable { self.retryWrites() } }
    }
}
#endif
