import Foundation

/// Drills only (item 022). Compares a rescuer's compression rate with that same person's own first 30 s and says when to
/// consider switching: the rate has fallen steadily, or has become uneven. It only ever comes before the 2-minute switch
/// cue, which it never replaces or delays. It does not measure depth or tiredness, and the limits below are the app's own
/// starting points for practice, not values from a guideline.
public struct CodeFatigueWatch: Sendable {
    static let window: TimeInterval = 5
    static let baseline: TimeInterval = 30
    static let fallPerMinute = 10.0
    static let steps = 3
    static let unevenFactor = 2.0
    static let unevenFloor = 8.0
    static let latest: TimeInterval = 110   // after this the ordinary switch cue is about to come

    private var startedAt: TimeInterval?
    private var bin: [Double] = []
    private var binStart: TimeInterval = 0
    private var base: [Double] = []
    private var means: [Double] = []
    private var recent: [(at: TimeInterval, rate: Double)] = []
    private var fired = false

    public init() {}

    public mutating func newCompressor(at t: TimeInterval) { self = CodeFatigueWatch(); startedAt = t; binStart = t }

    static func mean(_ x: [Double]) -> Double { x.isEmpty ? 0 : x.reduce(0, +) / Double(x.count) }
    static func spread(_ x: [Double]) -> Double {
        guard x.count > 1 else { return 0 }
        let m = mean(x)
        return (x.map { ($0 - m) * ($0 - m) }.reduce(0, +) / Double(x.count - 1)).squareRoot()
    }

    /// Feed the measured rate. Returns true once per compressor, when the cue is due.
    public mutating func add(rate: Double, at t: TimeInterval) -> Bool {
        guard rate > 0 else { return false }
        if startedAt == nil { startedAt = t; binStart = t }
        guard let s = startedAt else { return false }
        let on = t - s
        if on < Self.baseline { base.append(rate); binStart = t; return false }
        if fired || on >= Self.latest || base.count < 5 { return false }
        recent.append((t, rate)); recent.removeAll { t - $0.at > 15 }
        bin.append(rate)
        guard t - binStart >= Self.window else { return false }
        means.append(Self.mean(bin)); bin = []; binStart = t
        let baseMean = Self.mean(base), last = Array(means.suffix(Self.steps))
        let falling = last.count == Self.steps && zip(last, last.dropFirst()).allSatisfy { $0 > $1 }
            && baseMean - last[last.count - 1] >= Self.fallPerMinute
        let sd = Self.spread(recent.map(\.rate))
        let uneven = on >= Self.baseline + 15 && sd >= Self.unevenFloor && sd >= Self.unevenFactor * Self.spread(base)
        fired = falling || uneven
        return fired
    }
}
