import XCTest
@testable import StewardMDWatchCore

private final class MemAckStore2: AckStore, @unchecked Sendable {
    var acks: [Ack] = []
    func load() -> [Ack] { acks }
    func save(_ a: [Ack]) { acks = a }
}

@MainActor
final class CriticalLabsModelTests: XCTestCase {
    private func alert(_ id: String, _ sev: String, ts: Double) -> LabAlert {
        LabAlert(id: id, analyte: "K", value: "6.8", units: "mmol/L", refRange: nil,
                 patientLabel: "Bed \(id)", severity: sev, ts: ts)
    }

    func testSnapshotReplacementPreservesPushAndRejectsStaleActions() async {
        let m = CriticalLabsModel(ackQueue: AckQueue(store: MemAckStore2(), sender: LoggingAckSender()))
        let push = alert("push", "critical", ts: 1)
        let derived = alert("icu-review-1", "critical", ts: 2)
        let lab = alert("icu-result-2", "critical", ts: 3)
        m.ingest(push)
        m.replaceSnapshot([derived, lab])
        await m.acknowledge(derived)
        XCTAssertFalse(m.isAcknowledged(derived.id))
        m.replaceSnapshot([])
        XCTAssertEqual(m.labs, [push])
        await m.acknowledge(lab)
        XCTAssertFalse(m.isAcknowledged(lab.id))
        m.replaceSnapshot([lab])
        await m.acknowledge(lab)
        XCTAssertTrue(m.confirmedIDs.contains(lab.id))
        m.resetSnapshot()
        XCTAssertTrue(m.labs.isEmpty)
        XCTAssertTrue(m.confirmedIDs.isEmpty)
    }

    func testRanksCriticalFirstThenRecency() {
        let ranked = CriticalLabsModel.rank([
            alert("a", "warning", ts: 100),
            alert("b", "critical", ts: 50),
            alert("c", "critical", ts: 90),
            alert("d", "info", ts: 200)
        ])
        XCTAssertEqual(ranked.map(\.id), ["c", "b", "a", "d"])
    }

    func testIngestSortsAndDedupes() {
        let m = CriticalLabsModel(ackQueue: AckQueue(store: MemAckStore2(), sender: LoggingAckSender()))
        m.ingest(alert("a", "warning", ts: 100))
        m.ingest(alert("b", "critical", ts: 50))
        m.ingest(alert("b", "critical", ts: 50))     // duplicate id
        XCTAssertEqual(m.labs.map(\.id), ["b", "a"])
        XCTAssertEqual(m.unacknowledgedCount, 2)
    }

    func testAcknowledgeReducesUnacknowledgedCount() async {
        let m = CriticalLabsModel(ackQueue: AckQueue(store: MemAckStore2(), sender: LoggingAckSender()))
        m.ingest(alert("b", "critical", ts: 50))
        m.ingest(alert("a", "warning", ts: 100))
        await m.acknowledge(m.labs[0])
        XCTAssertEqual(m.unacknowledgedCount, 1)
        XCTAssertTrue(m.isAcknowledged("b"))
    }

    func testAcknowledgeIdempotent() async {
        let m = CriticalLabsModel(ackQueue: AckQueue(store: MemAckStore2(), sender: LoggingAckSender()))
        m.ingest(alert("b", "critical", ts: 50))
        await m.acknowledge(m.labs[0])
        await m.acknowledge(m.labs[0])
        XCTAssertEqual(m.unacknowledgedCount, 0)
    }

    func testAcknowledgeFiresOnAcknowledgeForTimelineRelay() async {
        let m = CriticalLabsModel(ackQueue: AckQueue(store: MemAckStore2(), sender: LoggingAckSender()))
        m.ingest(alert("b", "critical", ts: 50))
        var relayed: LabAlert?
        m.onAcknowledge = { relayed = $0 }
        await m.acknowledge(m.labs[0])
        XCTAssertEqual(relayed?.id, "b")            // relayed once, with the alert
        // idempotent: a second ack must NOT re-fire the relay
        relayed = nil
        await m.acknowledge(m.labs[0])
        XCTAssertNil(relayed)
    }

    func testSetAccountClearsLabsAndSwitchesQueue() async {
        let suite = "test.smd.labs.switch.\(UUID().uuidString)"
        defer { UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite) }

        actor FailSender: AckSender {
            func send(_ ack: Ack) async -> Bool { false }
        }
        let store = UserDefaultsAckStore(suite: suite)
        let queue = AckQueue(store: store, sender: FailSender(), accountID: "acct-a")
        let m = CriticalLabsModel(ackQueue: queue, accountID: "acct-a")

        m.ingest(alert("a1", "critical", ts: 100))
        await m.acknowledge(m.labs[0])
        XCTAssertEqual(m.labs.count, 1)
        XCTAssertTrue(m.isAcknowledged("a1"))
        let pendingA = await queue.pendingCount
        XCTAssertEqual(pendingA, 1)

        // Same account is a no-op and preserves state.
        await m.setAccount("acct-a")
        XCTAssertEqual(m.labs.count, 1)
        XCTAssertTrue(m.isAcknowledged("a1"))

        await m.setAccount("acct-b")
        XCTAssertTrue(m.labs.isEmpty)
        XCTAssertTrue(m.acknowledgedIDs.isEmpty)
        let pendingB = await queue.pendingCount
        XCTAssertEqual(pendingB, 0)
        XCTAssertEqual(store.load(for: "acct-a").map(\.id), ["ack-a1"])
    }

    func testResetClearsLabsAndBlocksWritesWhileSignedOut() async {
        let suite = "test.smd.labs.reset.\(UUID().uuidString)"
        defer { UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite) }

        actor FailSender: AckSender {
            func send(_ ack: Ack) async -> Bool { false }
        }
        let store = UserDefaultsAckStore(suite: suite)
        let queue = AckQueue(store: store, sender: FailSender(), accountID: "acct-a")
        let m = CriticalLabsModel(ackQueue: queue, accountID: "acct-a")

        m.ingest(alert("a1", "critical", ts: 100))
        await m.acknowledge(m.labs[0])
        await m.reset()

        XCTAssertTrue(m.labs.isEmpty)
        XCTAssertTrue(m.acknowledgedIDs.isEmpty)
        XCTAssertNil(m.accountID)
        XCTAssertTrue(store.load(for: "acct-a").isEmpty)

        m.ingest(alert("after-logout", "critical", ts: 200))
        XCTAssertTrue(m.labs.isEmpty)
    }

    func testAcknowledgeAccountSwitchPreventsCrossAccountFlush() async {
        let suite = "test.smd.labs.cross.\(UUID().uuidString)"
        defer { UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite) }

        actor SpySender: AckSender {
            var sent: [String] = []
            func send(_ ack: Ack) async -> Bool {
                sent.append(ack.id)
                return true
            }
            func sentIDs() -> [String] { sent }
        }

        let store = UserDefaultsAckStore(suite: suite)
        let sender = SpySender()
        let queue = AckQueue(store: store, sender: sender, accountID: "acct-a")
        let m = CriticalLabsModel(ackQueue: queue, accountID: "acct-a")
        let aAlert = alert("a1", "critical", ts: 100)
        m.ingest(aAlert)

        // Simulate the queue having moved to acct-b before acct-a's ack runs.
        await queue.setAccount("acct-b")
        await m.acknowledge(aAlert)

        let sent = await sender.sentIDs()
        XCTAssertTrue(sent.isEmpty)
        XCTAssertTrue(store.load(for: "acct-b").isEmpty)
    }
}
