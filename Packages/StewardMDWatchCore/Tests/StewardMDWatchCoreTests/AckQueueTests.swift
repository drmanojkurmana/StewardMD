import XCTest
@testable import StewardMDWatchCore

private final class MemAckStore: AckStore, @unchecked Sendable {
    var acks: [Ack] = []
    func load() -> [Ack] { acks }
    func save(_ a: [Ack]) { acks = a }
}

/// Sender that fails its first `failFor` attempts, then succeeds. Records calls.
private actor FlakySender: AckSender {
    private var remainingFailures: Int
    private(set) var attempts = 0
    init(failFor: Int) { remainingFailures = failFor }
    func send(_ ack: Ack) async -> Bool {
        attempts += 1
        if remainingFailures > 0 { remainingFailures -= 1; return false }
        return true
    }
    func attemptCount() -> Int { attempts }
}

final class AckQueueTests: XCTestCase {
    private func ack(_ id: String) -> Ack {
        Ack(id: id, labId: "L\(id)", patientLabel: "Bed 12", ackedAt: 1)
    }

    func testEnqueueDedupesSameID() async {
        let q = AckQueue(store: MemAckStore(), sender: FlakySender(failFor: 99))
        await q.enqueue(ack("a"))
        await q.enqueue(ack("a"))
        let n = await q.pendingCount
        XCTAssertEqual(n, 1)
    }

    func testFlushKeepsPendingWhenSenderFails() async {
        let q = AckQueue(store: MemAckStore(), sender: FlakySender(failFor: 99))
        await q.enqueue(ack("a"))
        await q.flush()
        let n = await q.pendingCount
        XCTAssertEqual(n, 1)
    }

    func testFlushDrainsWhenSenderSucceeds() async {
        let q = AckQueue(store: MemAckStore(), sender: FlakySender(failFor: 0))
        await q.enqueue(ack("a"))
        await q.enqueue(ack("b"))
        await q.flush()
        let n = await q.pendingCount
        XCTAssertEqual(n, 0)
    }

    func testRetryAfterTransientFailure() async {
        let sender = FlakySender(failFor: 1)
        let q = AckQueue(store: MemAckStore(), sender: sender)
        await q.enqueue(ack("a"))
        await q.flush()                              // first attempt fails
        let afterFirst = await q.pendingCount
        XCTAssertEqual(afterFirst, 1)
        await q.flush()                              // second attempt succeeds
        let afterSecond = await q.pendingCount
        XCTAssertEqual(afterSecond, 0)
    }

    func testReentrantEnqueueDuringFlushIsNotLost() async {
        // Sender that, while sending "a", enqueues "b" into the same queue.
        actor Reenter: AckSender {
            var queue: AckQueue?
            func bind(_ q: AckQueue) { queue = q }
            func send(_ ack: Ack) async -> Bool {
                if ack.id == "a", let q = queue {
                    await q.enqueue(Ack(id: "b", labId: "Lb", patientLabel: nil, ackedAt: 2))
                }
                return true   // "a" succeeds
            }
        }
        let sender = Reenter()
        let q = AckQueue(store: MemAckStore(), sender: sender)
        await sender.bind(q)
        await q.enqueue(ack("a"))
        await q.flush()
        // "a" was sent; "b" was enqueued mid-flush and must survive (not wiped).
        let n = await q.pendingCount
        XCTAssertEqual(n, 1)
    }

    func testPersistsAcrossReload() async {
        let store = MemAckStore()
        let q1 = AckQueue(store: store, sender: FlakySender(failFor: 99))
        await q1.enqueue(ack("a"))
        // A fresh queue backed by the same store sees the pending ack.
        let q2 = AckQueue(store: store, sender: FlakySender(failFor: 99))
        let n = await q2.pendingCount
        XCTAssertEqual(n, 1)
    }

    func testUserDefaultsAckStoreIsolatesAccountsAndClearsLegacyKey() {
        let suite = "test.smd.ack.\(UUID().uuidString)"
        defer { UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite) }

        let defaults = UserDefaults(suiteName: suite)!
        defaults.set(Data("legacy".utf8), forKey: UserDefaultsAckStore.baseKey)

        let store = UserDefaultsAckStore(suite: suite)
        // Nil-account default store does not read legacy data or persist unscoped acks.
        XCTAssertTrue(store.load().isEmpty)
        store.save([ack("unscoped")])
        XCTAssertTrue(store.load().isEmpty)

        // Punctuation keys stay distinct (base64url encoded).
        store.save([ack("a1")], for: "user.a")
        store.save([ack("a2")], for: "user_a")
        XCTAssertEqual(store.load(for: "user.a").map(\.id), ["a1"])
        XCTAssertEqual(store.load(for: "user_a").map(\.id), ["a2"])

        store.save([], for: "user.a")
        XCTAssertNil(defaults.data(forKey: UserDefaultsAckStore.key(for: "user.a")!))

        store.clearAll()
        XCTAssertNil(defaults.object(forKey: UserDefaultsAckStore.baseKey))
        XCTAssertTrue(store.load(for: "user_a").isEmpty)
    }

    func testAckQueueIsolatesAccountsAcrossSwitchAndReload() async {
        let suite = "test.smd.ack.switch.\(UUID().uuidString)"
        defer { UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite) }

        let store = UserDefaultsAckStore(suite: suite)
        let sender = RecordingAckSender(shouldSucceed: false)
        let q = AckQueue(store: store, sender: sender, accountID: "acct-a")

        await q.enqueue(ack("a1"))
        await q.setAccount("acct-b")
        let bCount = await q.pendingCount
        XCTAssertEqual(bCount, 0)
        await q.enqueue(ack("b1"))

        let reloadedA = AckQueue(store: store, sender: RecordingAckSender(shouldSucceed: true), accountID: "acct-a")
        let reloadedACount = await reloadedA.pendingCount
        XCTAssertEqual(reloadedACount, 1)

        await q.setAccount("acct-a")
        let aCount = await q.pendingCount
        XCTAssertEqual(aCount, 1)
    }

    func testAckQueueResetClearsLoggedOutAccountAndBlocksSignedOutWrites() async {
        let suite = "test.smd.ack.reset.\(UUID().uuidString)"
        defer { UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite) }

        let store = UserDefaultsAckStore(suite: suite)
        let sender = RecordingAckSender(shouldSucceed: false)
        let q = AckQueue(store: store, sender: sender, accountID: "acct-a")
        await q.enqueue(ack("a1"))
        store.save([ack("b1")], for: "acct-b")

        await q.reset()
        let countAfterReset = await q.pendingCount
        XCTAssertEqual(countAfterReset, 0)
        XCTAssertTrue(store.load(for: "acct-a").isEmpty)
        XCTAssertEqual(store.load(for: "acct-b").map(\.id), ["b1"])

        let accepted = await q.enqueue(ack("signed-out"))
        XCTAssertFalse(accepted)
        await q.flush()
        let sentIDs = await sender.sentIDs()
        XCTAssertTrue(sentIDs.isEmpty)

        await q.setAccount("acct-a")
        let countAfterRelogin = await q.pendingCount
        XCTAssertEqual(countAfterRelogin, 0)
    }

    func testAccountChangeMidFlushPreventsCrossAccountFlush() async {
        let suite = "test.smd.ack.midflush.\(UUID().uuidString)"
        defer { UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite) }

        let store = UserDefaultsAckStore(suite: suite)
        actor SwitchingSender: AckSender {
            var queue: AckQueue?
            var sent: [String] = []
            func bind(_ q: AckQueue) { queue = q }
            func send(_ ack: Ack) async -> Bool {
                sent.append(ack.id)
                if ack.id == "a1", let queue {
                    await queue.setAccount("acct-b")
                }
                return true
            }
            func sentIDs() -> [String] { sent }
        }

        let sender = SwitchingSender()
        let q = AckQueue(store: store, sender: sender, accountID: "acct-a")
        await sender.bind(q)
        store.save([ack("b1")], for: "acct-b")
        await q.enqueue(ack("a1"))
        await q.enqueue(ack("a2"))

        await q.flush()

        let sent = await sender.sentIDs()
        XCTAssertEqual(sent, ["a1"])
        let activeAccount = await q.currentAccountID
        XCTAssertEqual(activeAccount, "acct-b")
        let bPending = await q.pendingCount
        XCTAssertEqual(bPending, 1)
        XCTAssertEqual(store.load(for: "acct-b").map(\.id), ["b1"])
        XCTAssertEqual(store.load(for: "acct-a").map(\.id), ["a1", "a2"])
    }

    func testAccountCheckedEnqueueAndFlushRejectMismatch() async {
        let suite = "test.smd.ack.mismatch.\(UUID().uuidString)"
        defer { UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite) }

        let sender = RecordingAckSender(shouldSucceed: true)
        let q = AckQueue(store: UserDefaultsAckStore(suite: suite), sender: sender, accountID: "acct-a")
        let wrongEnqueue = await q.enqueue(ack("x"), for: "acct-b")
        XCTAssertFalse(wrongEnqueue)
        let rightEnqueue = await q.enqueue(ack("a1"), for: "acct-a")
        XCTAssertTrue(rightEnqueue)

        await q.flush(for: "acct-b")
        let sentAfterWrongFlush = await sender.sentIDs()
        XCTAssertTrue(sentAfterWrongFlush.isEmpty)

        await q.flush(for: "acct-a")
        let sentAfterRightFlush = await sender.sentIDs()
        XCTAssertEqual(sentAfterRightFlush, ["a1"])
    }
}

private actor RecordingAckSender: AckSender {
    private let shouldSucceed: Bool
    private var sent: [String] = []
    init(shouldSucceed: Bool) { self.shouldSucceed = shouldSucceed }
    func send(_ ack: Ack) async -> Bool {
        sent.append(ack.id)
        return shouldSucceed
    }
    func sentIDs() -> [String] { sent }
}
