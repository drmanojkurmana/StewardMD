import Foundation

/// Persists the pending-ack list (design §12: actions queue locally, survive
/// relaunch). Synchronous so the `AckQueue` actor can load on init.
public protocol AckStore: Sendable {
    func load() -> [Ack]
    func save(_ acks: [Ack])
}

/// Extends `AckStore` with per-account isolation so pending acks never cross accounts.
public protocol AccountScopedAckStore: AckStore {
    func load(for accountID: String) -> [Ack]
    func save(_ acks: [Ack], for accountID: String)
    func clear(for accountID: String)
    func clearAll()
}

/// Sends one ack to the backend. Returns `true` on durable acceptance. The real
/// HTTP sender targets `POST /api/watch/ack` — an additive endpoint added in
/// Phase 6; until then a `LoggingAckSender` keeps the flow complete offline.
public protocol AckSender: Sendable {
    func send(_ ack: Ack) async -> Bool
}

/// App Group-backed ack persistence keyed by account ID.
public struct UserDefaultsAckStore: AccountScopedAckStore {
    public static let baseKey = "smd.ackQueue"
    private let suite: String
    public let accountID: String?

    public init(suite: String = AppGroupStore.defaultSuite, accountID: String? = nil) {
        self.suite = suite
        self.accountID = Self.normalizedAccountID(accountID)
    }

    public static func key(for accountID: String) -> String? {
        guard let normalized = normalizedAccountID(accountID) else { return nil }
        return "\(baseKey).\(encodeKeyComponent(normalized))"
    }

    static func normalizedAccountID(_ accountID: String?) -> String? {
        guard let trimmed = accountID?.trimmingCharacters(in: .whitespacesAndNewlines),
              !trimmed.isEmpty else { return nil }
        return trimmed
    }

    // Base64url encoding avoids key collisions for punctuation in account IDs.
    private static func encodeKeyComponent(_ id: String) -> String {
        Data(id.utf8).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    public func load() -> [Ack] {
        guard let accountID else { return [] }
        return load(for: accountID)
    }

    public func save(_ acks: [Ack]) {
        guard let accountID else { return }
        save(acks, for: accountID)
    }

    public func load(for accountID: String) -> [Ack] {
        guard let d = UserDefaults(suiteName: suite),
              let key = Self.key(for: accountID),
              let data = d.data(forKey: key) else { return [] }
        return (try? JSONDecoder().decode([Ack].self, from: data)) ?? []
    }

    public func save(_ acks: [Ack], for accountID: String) {
        guard let d = UserDefaults(suiteName: suite),
              let key = Self.key(for: accountID) else { return }
        if acks.isEmpty {
            d.removeObject(forKey: key)
            return
        }
        guard let data = try? JSONEncoder().encode(acks) else { return }
        d.set(data, forKey: key)
    }

    public func clear(for accountID: String) {
        guard let d = UserDefaults(suiteName: suite),
              let key = Self.key(for: accountID) else { return }
        d.removeObject(forKey: key)
    }

    public func clearAll() {
        guard let d = UserDefaults(suiteName: suite) else { return }
        let prefix = "\(Self.baseKey)."
        for key in d.dictionaryRepresentation().keys where key == Self.baseKey || key.hasPrefix(prefix) {
            d.removeObject(forKey: key)
        }
    }
}

/// Offline-safe default: reports success so the queue drains locally when no
/// network sender is wired (e.g. previews / tests).
public struct LoggingAckSender: AckSender {
    public init() {}
    public func send(_ ack: Ack) async -> Bool { true }
}

/// Production sender — POSTs to `/api/watch/ack` (idempotent server-side).
/// Returns false on any failure so the `AckQueue` retries later.
public struct HTTPAckSender: AckSender {
    let api: AppAPI
    public init(api: AppAPI) { self.api = api }
    public func send(_ ack: Ack) async -> Bool {
        do { try await api.acknowledge(ack); return true } catch { return false }
    }
}
