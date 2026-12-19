import Foundation
import Combine

/// Drives the Critical Labs screen (design §05): a severity-then-recency ranked
/// list of unacknowledged alerts, with an optimistic, offline-queued acknowledge.
@MainActor
public final class CriticalLabsModel: ObservableObject {
    @Published public private(set) var labs: [LabAlert] = []
    @Published public private(set) var acknowledgedIDs: Set<String> = []
    @Published public private(set) var accountID: String?

    @Published public private(set) var confirmedIDs: Set<String> = []

    public func syncAcknowledgements() async {
        let epoch = accountEpoch
        await ackQueue.flush()
        let confirmed = await ackQueue.confirmedLabIDs
        let pending = await ackQueue.pendingLabIDs
        guard epoch == accountEpoch else { return }
        acknowledgedIDs.formUnion(pending.union(confirmed).intersection(Set(labs.map(\.id))))
        confirmedIDs.formUnion(confirmed.intersection(acknowledgedIDs))
    }

    private let ackQueue: AckQueue
    private var accountEpoch = 0
    private var requiresAccount = false

    /// Called when an alert is acknowledged, so the app can also relay it to the
    /// phone to append an ICU-timeline event (for group-patient criticals).
    public var onAcknowledge: ((LabAlert) -> Void)?

    public init(ackQueue: AckQueue = AckQueue(), accountID: String? = nil) {
        self.ackQueue = ackQueue
        let normalized = UserDefaultsAckStore.normalizedAccountID(accountID)
        self.accountID = normalized
        self.requiresAccount = normalized != nil
    }

    /// Clear labs state on account change and switch the underlying ack queue.
    public func setAccount(_ newAccountID: String?) async {
        guard let normalized = UserDefaultsAckStore.normalizedAccountID(newAccountID) else {
            await reset()
            return
        }
        guard normalized != accountID else { return }
        accountEpoch += 1
        accountID = normalized
        requiresAccount = true
        labs = []
        acknowledgedIDs = []
        confirmedIDs = []
        await ackQueue.setAccount(normalized)
    }

    /// Clear labs state and reset the ack queue on logout.
    public func reset() async {
        accountEpoch += 1
        accountID = nil
        requiresAccount = true
        labs = []
        acknowledgedIDs = []
        confirmedIDs = []
        await ackQueue.reset()
    }

    /// Critical → warning → other; then most-recent first.
    public static func rank(_ alerts: [LabAlert]) -> [LabAlert] {
        alerts.sorted { lhs, rhs in
            let l = severityRank(lhs.severity), r = severityRank(rhs.severity)
            if l != r { return l < r }
            return (lhs.ts ?? 0) > (rhs.ts ?? 0)
        }
    }

    private static func severityRank(_ s: String) -> Int {
        switch s.lowercased() {
        case "critical": return 0
        case "warning", "abnormal": return 1
        default: return 2
        }
    }

    public func resetSnapshot() {
        labs = []
        acknowledgedIDs = []
        confirmedIDs = []
    }

    public func replaceSnapshot(_ incoming: [LabAlert]) {
        labs.removeAll { $0.id.hasPrefix("icu-") }
        ingest(incoming)
    }

    public func ingest(_ alert: LabAlert) { ingest([alert]) }

    public func ingest(_ incoming: [LabAlert]) {
        guard !requiresAccount || accountID != nil else { return }
        var byID = Dictionary(labs.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        for a in incoming { byID[a.id] = a }
        labs = Self.rank(Array(byID.values))
    }

    public var unacknowledgedCount: Int {
        labs.filter { !acknowledgedIDs.contains($0.id) }.count
    }

    public func isAcknowledged(_ id: String) -> Bool { acknowledgedIDs.contains(id) }

    /// Optimistically marks acknowledged, then queues the durable ack.
    public func acknowledge(_ alert: LabAlert, now: Date = Date()) async {
        guard !requiresAccount || accountID != nil else { return }
        guard !alert.id.hasPrefix("icu-review-") else { return }
        if alert.id.hasPrefix("icu-") {
            guard alert.id.hasPrefix("icu-result-"), labs.contains(alert) else { return }
        }
        guard !acknowledgedIDs.contains(alert.id) else { return }
        let expectedAccount = accountID
        let expectedEpoch = accountEpoch
        acknowledgedIDs.insert(alert.id)
        onAcknowledge?(alert)               // relay to the phone → ICU timeline
        let ack = Ack(id: "ack-\(alert.id)", labId: alert.id,
                      patientLabel: nil, ackedAt: now.timeIntervalSince1970)
        if let expectedAccount {
            guard await ackQueue.enqueue(ack, for: expectedAccount) else {
                if accountEpoch == expectedEpoch { acknowledgedIDs.remove(alert.id) }
                return
            }
            guard accountEpoch == expectedEpoch else { return }
            await syncAcknowledgements()
        } else {
            guard await ackQueue.enqueue(ack) else { return }
            guard accountEpoch == expectedEpoch else { return }
            await syncAcknowledgements()
        }
    }
}
