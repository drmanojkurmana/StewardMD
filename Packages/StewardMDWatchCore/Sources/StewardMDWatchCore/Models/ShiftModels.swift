import Foundation

/// Up to eight named ward timers (item 010). End times are stored, never counters, so a restart loses nothing.
/// The label stays on this watch: a notification says only the number.
public struct WardTimer: Codable, Equatable, Identifiable, Sendable {
    public let number: Int
    public let label: String
    public var end: Date
    public let seconds: TimeInterval
    public var id: Int { number }
    public func remaining(now: Date) -> TimeInterval { end.timeIntervalSince(now) }
    public static func notice(_ number: Int) -> String { "Timer \(number) is due" }
    public var notificationId: String { "ward-timer-\(number)" }
}

public struct WardTimers: Codable, Equatable, Sendable {
    public static let limit = 8
    public private(set) var all: [WardTimer] = []
    public init() {}

    public mutating func add(label: String, seconds: TimeInterval, now: Date) -> WardTimer? {
        guard all.count < Self.limit, seconds > 0,
              let n = (1...Self.limit).first(where: { n in !all.contains { $0.number == n } }) else { return nil }
        let t = WardTimer(number: n, label: String(label.prefix(40)), end: now.addingTimeInterval(seconds), seconds: seconds)
        all.append(t)
        return t
    }
    public mutating func remove(_ number: Int) { all.removeAll { $0.number == number } }
    public mutating func restart(_ number: Int, now: Date) -> WardTimer? {
        guard let i = all.firstIndex(where: { $0.number == number }) else { return nil }
        all[i].end = now.addingTimeInterval(all[i].seconds)
        return all[i]
    }
    public var ordered: [WardTimer] { all.sorted { $0.end < $1.end } }
    public func due(now: Date) -> [WardTimer] { all.filter { $0.end <= now } }
}

/// Pulse practice (item 134). Beat times in milliseconds, copied from the app's own ECG strips (codeblue-ecg.js describe),
/// so what the wrist feels is the strip the phone shows. test/shift-native-parity.test.mjs keeps the two the same.
public struct PulsePattern: Equatable, Identifiable, Sendable {
    public let id: String
    public let title: String
    public let beats: [Int]
    public static let all: [PulsePattern] = [
        PulsePattern(id: "normal", title: "Regular, normal rate",
                     beats: [0, 833, 1667, 2500, 3333, 4167, 5000, 5833, 6667, 7500, 8333, 9167, 10000, 10833]),
        PulsePattern(id: "slow", title: "Regular, slow",
                     beats: [0, 1333, 2667, 4000, 5333, 6667, 8000, 9333, 10667]),
        PulsePattern(id: "fast", title: "Regular, fast",
                     beats: [0, 462, 923, 1385, 1846, 2308, 2769, 3231, 3692, 4154, 4615, 5077, 5538, 6000, 6462, 6923, 7385, 7846, 8308, 8769, 9231, 9692, 10154, 10615, 11077, 11538]),
        PulsePattern(id: "irregular", title: "Irregularly irregular",
                     beats: [0, 356, 808, 1130, 1482, 1867, 2578, 2910, 3619, 4280, 4702, 5394, 6137, 6768, 7533, 7983, 8747, 9246, 9803, 10146, 10815, 11516]),
        PulsePattern(id: "ectopic", title: "Regular with ectopic beats",
                     beats: [0, 830, 1660, 2490, 2970, 4150, 4980, 5810, 6640, 7120, 8300, 9130, 9960, 10790, 11270]),
        PulsePattern(id: "grouped", title: "Regularly irregular",
                     beats: [0, 840, 1680, 3360, 4200, 5040, 6720, 7560, 8400, 10080, 10920]),
    ]
}

/// WHO hand rub and hand wash (item 142). WHO times the whole procedure, not each step, so the longer figure is shared out evenly.
public enum HandHygiene: String, CaseIterable, Sendable {
    case rub, wash
    public static let reference = "WHO, How to Handrub and How to Handwash"
    public var seconds: ClosedRange<TimeInterval> { self == .rub ? 20...30 : 40...60 }
    public var title: String { self == .rub ? "Hand rub, 20 to 30 s" : "Soap and water, 40 to 60 s" }
    private static let rubs = ["Palm to palm", "Right palm over back of left hand, fingers interlaced. Change hands",
                               "Palm to palm, fingers interlaced", "Backs of fingers to opposite palm, fingers interlocked",
                               "Left thumb turning in right palm. Change hands", "Right fingertips turning in left palm. Change hands"]
    public var steps: [String] {
        self == .rub ? ["Cover all surfaces with hand rub"] + Self.rubs + ["Let your hands dry"]
            : ["Wet hands, take enough soap"] + Self.rubs + ["Rinse", "Dry with a single-use towel", "Turn off the tap with the towel"]
    }
    public var stepSeconds: TimeInterval { seconds.upperBound / Double(steps.count) }
}

/// One duty's own numbers (item 017): nothing about patients or the hospital.
public struct DutyResult: Codable, Equatable, Sendable {
    public let start: Date
    public let end: Date
    public let steps: Int?
    public let floors: Int?
    public let maxHeartRate: Int?
    public init(start: Date, end: Date, steps: Int?, floors: Int?, maxHeartRate: Int?) {
        self.start = start; self.end = end; self.steps = steps; self.floors = floors; self.maxHeartRate = maxHeartRate
    }
    public func message(id: String) -> [String: Any] {
        var m: [String: Any] = ["kind": "watchShift", "what": "duty", "id": id, "start": start.timeIntervalSince1970 * 1000,
                                "end": end.timeIntervalSince1970 * 1000]
        if let steps { m["steps"] = steps }
        if let floors { m["floors"] = floors }
        if let maxHeartRate { m["maxHr"] = maxHeartRate }
        return m
    }
}

/// A note spoken on the watch (item 014), waiting for the phone.
public struct WatchNote: Codable, Equatable, Identifiable, Sendable {
    public let id: String
    public let at: Date
    public let text: String
    public init(id: String = UUID().uuidString, at: Date, text: String) { self.id = id; self.at = at; self.text = String(text.prefix(4000)) }
    public var message: [String: Any] { ["kind": "watchShift", "what": "note", "id": id, "at": at.timeIntervalSince1970 * 1000, "text": text] }
}

/// Notes are sealed at rest and removed only when the phone says it has kept them.
public struct WatchNoteQueue {
    private let load: () -> Data?
    private let save: (Data?) -> Void
    private let seal: (Data) throws -> Data
    private let open: (Data) throws -> Data
    public private(set) var notes: [WatchNote] = []

    public init(load: @escaping () -> Data?, save: @escaping (Data?) -> Void,
                seal: @escaping (Data) throws -> Data, open: @escaping (Data) throws -> Data) {
        self.load = load; self.save = save; self.seal = seal; self.open = open
        if let d = load(), let plain = try? open(d) { notes = (try? JSONDecoder().decode([WatchNote].self, from: plain)) ?? [] }
    }
    /// False when it could not be sealed: then nothing is kept, and the screen says so.
    public mutating func add(_ note: WatchNote) -> Bool {
        notes.append(note)
        if write() { return true }
        notes.removeLast(); return false
    }
    public mutating func delivered(_ id: String) { notes.removeAll { $0.id == id }; _ = write() }
    private func write() -> Bool {
        if notes.isEmpty { save(nil); return true }
        guard let plain = try? JSONEncoder().encode(notes), let sealed = try? seal(plain) else { return false }
        save(sealed); return true
    }
}
