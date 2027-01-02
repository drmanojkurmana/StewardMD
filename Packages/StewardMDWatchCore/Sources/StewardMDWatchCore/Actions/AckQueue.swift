import Foundation

/// Serializes acknowledgement actions: optimistic locally, synced when online.
/// Idempotent by `Ack.id`; persists pending acks so they survive relaunch and
/// reconcile on reconnect (design §12). One `flush()` attempts each pending ack
/// once; the caller schedules retries (on reconnect / app active).
public actor AckQueue {
    public typealias ScopedSend = @Sendable (Ack, String) async -> Bool
    private let scopedSend: ScopedSend?
    private var flushing: Int?
    public private(set) var confirmedLabIDs: Set<String> = []
    public var pendingLabIDs: Set<String> { Set(pending.map(\.labId)) }

    private let store: AckStore
    private let sender: AckSender
    private var accountID: String?
    private var requiresAccount: Bool
    private var generation = 0
    private var pending: [Ack]

    public init(store: AckStore = UserDefaultsAckStore(),
                sender: AckSender = LoggingAckSender(),
                accountID: String? = nil, scopedSend: ScopedSend? = nil) {
        self.scopedSend = scopedSend
        self.store = store
        self.sender = sender
        let resolvedAccount = UserDefaultsAckStore.normalizedAccountID(accountID)
            ?? (store as? UserDefaultsAckStore)?.accountID
        self.accountID = resolvedAccount
        if let scoped = store as? AccountScopedAckStore {
            self.requiresAccount = true
            self.pending = resolvedAccount.map { scoped.load(for: $0) } ?? []
        } else {
            self.requiresAccount = resolvedAccount != nil
            self.pending = store.load()
        }
    }

    public var currentAccountID: String? { accountID }
    public var pendingCount: Int { pending.count }

    /// Switch the active account and load only that account's persisted acks.
    /// Increments generation so any in-flight flush for the prior account stops.
    public func setAccount(_ newAccountID: String?) {
        guard let normalized = UserDefaultsAckStore.normalizedAccountID(newAccountID) else {
            reset()
            return
        }
        guard normalized != accountID else { return }
        generation += 1
        confirmedLabIDs.removeAll()
        accountID = normalized
        requiresAccount = true
        if let scoped = store as? AccountScopedAckStore {
            pending = scoped.load(for: normalized)
        } else {
            pending = []
        }
    }

    /// Clear in-memory and persisted acks on logout and stop any in-flight flush.
    public func reset(clearAll: Bool = false) {
        generation += 1
        confirmedLabIDs.removeAll()
        let previousAccount = accountID
        accountID = nil
        requiresAccount = true
        pending = []
        if let scoped = store as? AccountScopedAckStore {
            if clearAll {
                scoped.clearAll()
            } else if let previousAccount {
                scoped.clear(for: previousAccount)
            }
        } else {
            store.save([])
        }
    }

    private func savePending() {
        if let scoped = store as? AccountScopedAckStore {
            guard let accountID else { return }
            scoped.save(pending, for: accountID)
        } else {
            store.save(pending)
        }
    }

    /// Records an ack (dedup by id) and persists it. The caller flushes (the UI
    /// updates optimistically regardless, so recording must never block on the
    /// network).
    @discardableResult
    public func enqueue(_ ack: Ack) -> Bool {
        guard !requiresAccount || accountID != nil else { return false }
        guard !pending.contains(where: { $0.id == ack.id }) else { return true }
        pending.append(ack)
        savePending()
        return true
    }

    /// Records an ack only when `expectedAccountID` still matches the active account.
    @discardableResult
    public func enqueue(_ ack: Ack, for expectedAccountID: String) -> Bool {
        guard let expected = UserDefaultsAckStore.normalizedAccountID(expectedAccountID),
              accountID == expected else { return false }
        return enqueue(ack)
    }

    /// Attempts to send every currently-pending ack once; keeps failures for a
    /// later retry. Reentrancy-safe: an `enqueue` during an `await send` is not
    /// lost, and an account switch or reset aborts before sending or saving.
    public func flush() async {
        guard !requiresAccount || accountID != nil else { return }
        guard flushing != generation else { return }
        let flushGeneration = generation
        flushing = generation
        defer { if flushing == flushGeneration { flushing = nil } }
        let flushAccountID = accountID
        let batch = pending
        guard !batch.isEmpty else { return }
        for ack in batch {
            guard generation == flushGeneration, accountID == flushAccountID else { return }
            let sent: Bool
            if let scopedSend, let flushAccountID {
                sent = await scopedSend(ack, flushAccountID)
            } else {
                sent = await sender.send(ack)
            }
            // Drop mutations if account changed or logged out during send.
            guard generation == flushGeneration, accountID == flushAccountID else { return }
            if sent {
                confirmedLabIDs.insert(ack.labId)
                pending.removeAll { $0.id == ack.id }
                savePending()
            }
        }
    }

    /// Flushes only when `expectedAccountID` still matches the active account.
    public func flush(for expectedAccountID: String) async {
        guard let expected = UserDefaultsAckStore.normalizedAccountID(expectedAccountID),
              accountID == expected else { return }
        await flush()
    }
}
