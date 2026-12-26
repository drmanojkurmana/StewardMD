import Foundation

/// One tap counter for breaths, a newborn's heartbeat and drops (items 011, 031, 016). Same rules as shift-core.js.
/// Rate = 60 x (taps - 1) / (last - first).
public struct TapRate: Sendable {
    public enum Use: String, Sendable, CaseIterable { case respiratory, newborn, drip }

    public let use: Use
    public private(set) var taps: [TimeInterval] = []

    public init(_ use: Use) { self.use = use }

    /// An accidental double tap is dropped below this gap. A limit of the finger, not of the patient.
    var minGap: TimeInterval { switch use { case .respiratory: return 0.25; case .newborn: return 0.15; case .drip: return 0.12 } }
    var minTaps: Int { use == .respiratory ? 4 : 6 }
    /// Newborn: only the latest taps count, so a change shows; a gap of 3 s starts again.
    var latest: Int? { use == .newborn ? 16 : nil }
    public static let fullRespiratoryCount: TimeInterval = 60

    private var used: ArraySlice<TimeInterval> { latest.map { taps.suffix($0) } ?? taps[...] }

    @discardableResult
    public mutating func tap(at t: TimeInterval) -> Bool {
        if let last = taps.last {
            if t - last < minGap { return false }
            if use == .newborn, t - last > 3 { taps = [] }
        }
        taps.append(t)
        return true
    }
    public mutating func undo() { _ = taps.popLast() }
    public mutating func reset() { taps = [] }

    public var tapsNeeded: Int { max(0, minTaps - taps.count) }
    public var observed: TimeInterval { guard let a = used.first, let b = used.last else { return 0 }; return b - a }
    public func sinceFirst(now: TimeInterval) -> TimeInterval { taps.first.map { now - $0 } ?? 0 }
    public var rate: Double? {
        guard taps.count >= minTaps, observed > 0 else { return nil }
        return 60 * Double(used.count - 1) / observed
    }
}

/// Newborn bands from Neonatal Resuscitation, AHA and AAP 2025, Part 5: it acts on 60 and on 100 per minute.
public enum NewbornBand: Sendable, Equatable {
    case below60, below100, atLeast100
    public init(rate: Double) { self = rate < 60 ? .below60 : rate < 100 ? .below100 : .atLeast100 }
    public var title: String {
        switch self {
        case .below60: return "Below 60 per minute"
        case .below100: return "60 to 99 per minute"
        case .atLeast100: return "100 per minute or more"
        }
    }
    public static let reference = "AHA and AAP 2025, Part 5"
}

public enum DripRate: Sendable {
    /// Printed on the set's packet; the user chooses it and there is no default.
    public static let factors = [10, 15, 20, 60]
    public static func millilitresPerHour(dropsPerMinute: Double, factor: Int) -> Double { dropsPerMinute * 60 / Double(factor) }
}
