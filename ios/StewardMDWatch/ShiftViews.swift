import SwiftUI
import Combine
import CryptoKit
import HealthKit
import Security
import WatchKit
import StewardMDWatchCore

/// On shift (vault/plans/Accessory-Features-Mac-Plan.md, package B): tap counters, ward timers, a spoken note, pulse practice,
/// a hand hygiene coach and one duty's own numbers. The rules are in StewardMDWatchCore (TapRate, ShiftModels) with tests.
/// Content is a draft until a specialist checks it.
struct ShiftHubView: View {
    @ObservedObject private var bridge = WatchConnectivityManager.shared

    private var rows: [(ShiftRoute, String, String)] {
        var r: [(ShiftRoute, String, String)] = []
        if bridge.flag("smd_watch_shift", default: true) {
            r += [(.respiratory, "Respiratory rate", "lungs.fill"), (.newborn, "Newborn heart rate", "heart.fill"), (.drip, "Drip counter", "drop.fill"),
                  (.timers, "Ward timers", "timer"), (.note, "Speak a note", "mic.fill"), (.pulse, "Guess the pulse", "waveform.path.ecg"),
                  (.hands, "Hand hygiene", "hands.sparkles.fill")]
        }
        if bridge.flag("smd_duty_wrapped", default: true) { r.append((.duty, "Duty", "figure.walk")) }
        return r
    }

    var body: some View {
        List(rows, id: \.0) { row in
            NavigationLink(value: row.0) { Label(row.1, systemImage: row.2).frame(minHeight: 48) }
        }
        .navigationTitle("On shift")
    }
}

struct ShiftRouteView: View {
    let route: ShiftRoute
    var body: some View {
        switch route {
        case .hub: ShiftHubView()
        case .respiratory: TapCountView(use: .respiratory)
        case .newborn: TapCountView(use: .newborn)
        case .drip: TapCountView(use: .drip)
        case .timers: WardTimersView()
        case .note: WatchNoteView()
        case .pulse: PulsePracticeView()
        case .hands: HandHygieneView()
        case .duty: DutyView()
        }
    }
}

// MARK: - Tap counters

struct TapCountView: View {
    let use: TapRate.Use
    @State private var counter: TapRate
    @State private var now = Date().timeIntervalSinceReferenceDate
    @State private var doneAt: TimeInterval?
    @State private var factor: Int?
    private let ticker = Timer.publish(every: 0.5, on: .main, in: .common).autoconnect()

    init(use: TapRate.Use) { self.use = use; _counter = State(initialValue: TapRate(use)) }

    private var clock: TimeInterval { Date().timeIntervalSinceReferenceDate }
    private var title: String { switch use { case .respiratory: return "Breaths"; case .newborn: return "Newborn HR"; case .drip: return "Drops" } }
    private var seconds: TimeInterval { counter.sinceFirst(now: doneAt ?? now) }

    var body: some View {
        ScrollView {
            VStack(spacing: 6) {
                if use == .drip { factorPicker }
                Button(action: tap) {
                    VStack(spacing: 2) {
                        Text(counter.rate.map { "\(Int($0.rounded()))" } ?? "--")
                            .font(.system(size: 46, weight: .bold, design: .rounded)).monospacedDigit()
                        Text("per minute").font(.caption2).foregroundStyle(SMDPalette.text2.color)
                        Text(status).font(.caption2).multilineTextAlignment(.center)
                    }
                    .frame(maxWidth: .infinity, minHeight: 112)
                    .background(SMDPalette.surface.color, in: RoundedRectangle(cornerRadius: 20))
                }
                .buttonStyle(.plain)
                .modifier(DoubleTapToCount())
                .accessibilityLabel("Tap once for each \(use == .respiratory ? "breath" : use == .newborn ? "heartbeat" : "drop")")
                .accessibilityValue(counter.rate.map { "\(Int($0.rounded())) per minute" } ?? status)
                result
                HStack {
                    Button("Undo") { counter.undo(); doneAt = nil }.disabled(counter.taps.isEmpty)
                    Button("Again") { counter.reset(); doneAt = nil }
                }
                .font(.caption).frame(minHeight: 48)
            }
            .padding(.horizontal, 4)
        }
        .navigationTitle(title)
        .onReceive(ticker) { _ in
            now = clock
            if use == .respiratory, doneAt == nil, !counter.taps.isEmpty, seconds >= TapRate.fullRespiratoryCount {
                doneAt = now
                HapticManager.play(.success)
            }
        }
    }

    private func tap() {
        guard doneAt == nil else { return }
        if counter.tap(at: clock) { WKInterfaceDevice.current().play(.click) }
        now = clock
    }

    private var status: String {
        if counter.taps.isEmpty { return "Tap to start" }
        if counter.rate == nil { return "\(counter.tapsNeeded) more taps" }
        if use == .respiratory { return doneAt != nil ? "Full 60 s count" : "\(Int(seconds)) s, estimate until 60 s" }
        return "\(counter.taps.count) taps, \(Int(counter.observed)) s"
    }

    private var factorPicker: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Drops per mL (on the packet)").font(.caption2)
            HStack(spacing: 4) {
                ForEach(DripRate.factors, id: \.self) { f in
                    Button("\(f)") { factor = f }
                        .buttonStyle(.bordered).tint(factor == f ? SMDPalette.teal.color : SMDPalette.text2.color)
                        .frame(minHeight: 48).accessibilityAddTraits(factor == f ? .isSelected : [])
                }
            }
        }
    }

    @ViewBuilder private var result: some View {
        switch use {
        case .respiratory: EmptyView()
        case .drip:
            if let r = counter.rate {
                Text(factor.map { String(format: "%.0f mL/h", DripRate.millilitresPerHour(dropsPerMinute: r, factor: $0)) } ?? "Choose the drop factor for mL/h")
                    .font(factor == nil ? .caption : .title3.bold())
            }
            Text("A count of your taps, not a pump.").font(.caption2).foregroundStyle(SMDPalette.text2.color)
        case .newborn:
            if let r = counter.rate {
                let band = NewbornBand(rate: r)
                Text(band.title).font(.headline)
                    .foregroundStyle(band == .atLeast100 ? SMDPalette.success.color : band == .below100 ? SMDPalette.warning.color : SMDPalette.critical.color)
            }
            Text("ECG is fast and accurate. Use ECG once compressions start.").font(.caption).multilineTextAlignment(.center)
            Text("Reference: \(NewbornBand.reference)").font(.caption2).foregroundStyle(SMDPalette.text2.color)
        }
    }
}

// MARK: - Ward timers

@MainActor
final class WardTimersModel: ObservableObject {
    @Published private(set) var timers = WardTimers()
    private let key = "smd.wardTimers"
    init() { if let d = UserDefaults.standard.data(forKey: key), let t = try? JSONDecoder().decode(WardTimers.self, from: d) { timers = t } }
    private func save() { UserDefaults.standard.set(try? JSONEncoder().encode(timers), forKey: key) }
    private func arm(_ t: WardTimer) {
        ResusAlerts.requestAuth()
        // The label never leaves the watch: the alert says only the number.
        ResusAlerts.schedule(id: t.notificationId, after: t.end.timeIntervalSinceNow, title: "StewardMD", body: WardTimer.notice(t.number))
    }
    func add(_ label: String, minutes: Double) { if let t = timers.add(label: label, seconds: minutes * 60, now: Date()) { arm(t); save() } }
    func remove(_ t: WardTimer) { ResusAlerts.cancel([t.notificationId]); timers.remove(t.number); save() }
    func restart(_ t: WardTimer) { ResusAlerts.cancel([t.notificationId]); if let n = timers.restart(t.number, now: Date()) { arm(n); save() } }
}

struct WardTimersView: View {
    @StateObject private var model = WardTimersModel()
    @State private var label = ""
    @State private var minutes = 15.0

    var body: some View {
        List {
            TimelineView(.periodic(from: .now, by: 1)) { context in
                VStack(spacing: 6) {
                    if model.timers.all.isEmpty { Text("No timers running").font(.caption).foregroundStyle(SMDPalette.text2.color) }
                    ForEach(model.timers.ordered) { t in
                        let left = t.remaining(now: context.date)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(t.number). \(t.label.isEmpty ? "Timer" : t.label)").font(.caption).privacySensitive()
                            Text(left > 0 ? TimeFormat.mmss(left) : "Due").font(.title3.bold()).monospacedDigit()
                                .foregroundStyle(left > 0 ? SMDPalette.text1.color : SMDPalette.critical.color)
                            HStack {
                                Button("Again") { model.restart(t) }
                                Button("Remove") { model.remove(t) }
                            }
                            .font(.caption).buttonStyle(.bordered).frame(minHeight: 48)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
            if model.timers.all.count < WardTimers.limit {
                Section("New timer") {
                    TextField("Bed or task", text: $label)
                    Stepper(value: $minutes, in: 1...240, step: minutes < 10 ? 1 : 5) { Text("\(Int(minutes)) min") }
                    Button("Start") { model.add(label, minutes: minutes); label = ""; HapticManager.play(.success) }.frame(minHeight: 48)
                }
            } else {
                Text("8 timers is the limit").font(.caption)
            }
        }
        .navigationTitle("Timers")
    }
}

// MARK: - Notes and duty waiting for the phone

/// What is waiting for the iPhone. Notes are sealed with a key kept in this watch's keychain, and are deleted once the phone has kept them.
@MainActor
final class ShiftOutbox: ObservableObject {
    static let shared = ShiftOutbox()
    @Published private(set) var waiting = 0
    private var queue: WatchNoteQueue
    private let noteKey = "smd.watchNotes", dutyKey = "smd.dutyWaiting"

    private init() {
        let d = UserDefaults.standard, k = "smd.watchNotes"
        queue = WatchNoteQueue(load: { d.data(forKey: k) }, save: { d.set($0, forKey: k) },
                               seal: { data in
                                   guard let c = try AES.GCM.seal(data, using: Self.key()).combined else { throw CocoaError(.coderInvalidValue) }
                                   return c
                               },
                               open: { try AES.GCM.open(AES.GCM.SealedBox(combined: $0), using: Self.key()) })
        waiting = queue.notes.count
    }

    nonisolated private static func key() throws -> SymmetricKey {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "in.stewardmd.watch", kSecAttrAccount as String: "notes"]
        var q = base, out: CFTypeRef?
        q[kSecReturnData as String] = true
        if SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data { return SymmetricKey(data: d) }
        let k = SymmetricKey(size: .bits256)
        var add = base
        add[kSecValueData as String] = k.withUnsafeBytes { Data($0) }
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        guard SecItemAdd(add as CFDictionary, nil) == errSecSuccess else { throw CocoaError(.coderInvalidValue) }
        return k
    }

    func add(_ text: String) -> Bool {
        let n = WatchNote(at: Date(), text: text)
        guard queue.add(n) else { return false }
        waiting = queue.notes.count
        WatchConnectivityManager.shared.sendShift(n.message)
        return true
    }
    func sendDuty(_ r: DutyResult) {
        UserDefaults.standard.set(try? JSONEncoder().encode(r), forKey: dutyKey)
        WatchConnectivityManager.shared.sendShift(r.message(id: "duty"))
    }
    func delivered(_ id: String) {
        if id == "duty" { UserDefaults.standard.removeObject(forKey: dutyKey) } else { queue.delivered(id); waiting = queue.notes.count }
    }
    /// The phone drops a repeat by its id, so sending again is safe.
    func resend() {
        queue.notes.forEach { WatchConnectivityManager.shared.sendShift($0.message) }
        if let d = UserDefaults.standard.data(forKey: dutyKey), let r = try? JSONDecoder().decode(DutyResult.self, from: d) {
            WatchConnectivityManager.shared.sendShift(r.message(id: "duty"))
        }
    }
}

struct WatchNoteView: View {
    @ObservedObject private var outbox = ShiftOutbox.shared
    @State private var text = ""
    @State private var said: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                TextField("Speak or type", text: $text).privacySensitive()
                Button("Send to iPhone") {
                    let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !t.isEmpty else { return }
                    if outbox.add(t) { text = ""; said = "Sent as a draft"; HapticManager.play(.success) } else { said = "Could not keep this note safely. Not saved." }
                }
                .frame(minHeight: 48).disabled(text.isEmpty)
                if let said { Text(said).font(.caption) }
                if outbox.waiting > 0 { Text("\(outbox.waiting) waiting for the iPhone").font(.caption2) }
                Text("A draft. On the iPhone, open Bedside tools, then Watch notes, to review it into MaiK Scribe.")
                    .font(.caption2).foregroundStyle(SMDPalette.text2.color).multilineTextAlignment(.center)
            }
        }
        .navigationTitle("Note")
        .onAppear { outbox.resend() }
    }
}

// MARK: - Guess the pulse

struct PulsePracticeView: View {
    @State private var pattern = PulsePattern.all.randomElement() ?? PulsePattern.all[0]
    @State private var answer: String?
    @State private var playing: Task<Void, Never>?

    var body: some View {
        List {
            Button(playing == nil ? "Feel the pulse" : "Stop") { playing == nil ? play() : stop() }.frame(minHeight: 48)
            if let answer {
                Text(answer == pattern.id ? "Correct" : "It was: \(pattern.title)").font(.headline)
                    .foregroundStyle(answer == pattern.id ? SMDPalette.success.color : SMDPalette.warning.color)
                Text("See the strip on the iPhone in Bedside tools").font(.caption2)
                Button("Next pulse") {
                    stop(); let old = pattern
                    pattern = PulsePattern.all.filter { $0 != old }.randomElement() ?? old; self.answer = nil
                }.frame(minHeight: 48)
            } else {
                ForEach(PulsePattern.all) { p in Button(p.title) { stop(); answer = p.id }.frame(minHeight: 48) }
            }
            Text("Rate and rhythm only, not the shape or volume of a pulse.").font(.caption2).foregroundStyle(SMDPalette.text2.color)
        }
        .navigationTitle("Pulse")
        .onDisappear { stop() }
    }

    private func stop() { playing?.cancel(); playing = nil }
    private func play() {
        let beats = pattern.beats
        playing = Task { @MainActor in
            var at = 0
            for b in beats {
                try? await Task.sleep(for: .milliseconds(b - at)); at = b
                if Task.isCancelled { return }
                WKInterfaceDevice.current().play(.click)
            }
            playing = nil
        }
    }
}

// MARK: - Hand hygiene

struct HandHygieneView: View {
    @State private var kind: HandHygiene?
    @State private var step = 0
    @State private var confirmed = 0
    @State private var started = Date()
    @State private var stepStarted = Date()
    @State private var total: TimeInterval = 0
    @State private var buzzed = false
    private let ticker = Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                if let kind {
                    if step < kind.steps.count {
                        Text("\(step + 1) of \(kind.steps.count)").font(.caption2)
                        Text(kind.steps[step]).font(.headline).multilineTextAlignment(.center)
                        Button("Done") { next(true) }.buttonStyle(.borderedProminent).frame(minHeight: 48)
                        Button("Skip") { next(false) }.frame(minHeight: 48)
                    } else {
                        Text("\(Int(total.rounded())) s").font(.system(size: 40, weight: .bold, design: .rounded))
                        Text("WHO time: \(Int(kind.seconds.lowerBound)) to \(Int(kind.seconds.upperBound)) s").font(.caption)
                            .foregroundStyle(total >= kind.seconds.lowerBound ? SMDPalette.success.color : SMDPalette.warning.color)
                        Text("Steps confirmed: \(confirmed) of \(kind.steps.count)").font(.caption)
                        Text("Counts time and steps. It cannot tell if hands are clean.").font(.caption2).multilineTextAlignment(.center)
                        Button("Again") { self.kind = nil }.frame(minHeight: 48)
                    }
                } else {
                    ForEach(HandHygiene.allCases, id: \.self) { k in Button(k.title) { begin(k) }.frame(minHeight: 48) }
                }
                Text("Reference: \(HandHygiene.reference)").font(.caption2).foregroundStyle(SMDPalette.text2.color).multilineTextAlignment(.center)
            }
        }
        .navigationTitle("Hands")
        .onReceive(ticker) { _ in
            guard let kind, step < kind.steps.count, !buzzed, Date().timeIntervalSince(stepStarted) >= kind.stepSeconds else { return }
            buzzed = true
            HapticManager.play(.success)
        }
    }
    private func begin(_ k: HandHygiene) { kind = k; step = 0; confirmed = 0; started = Date(); stepStarted = started; buzzed = false; HapticManager.play(.info) }
    private func next(_ done: Bool) {
        if done { confirmed += 1 }
        step += 1; stepStarted = Date(); buzzed = false; total = Date().timeIntervalSince(started); HapticManager.play(.info)
    }
}

// MARK: - Duty

/// Reads the doctor's own steps, floors and highest heart rate for one duty. Permission is asked on first use only, and the
/// numbers go to the paired iPhone and nowhere else.
@MainActor
final class DutyModel: ObservableObject {
    @Published private(set) var start: Date? = UserDefaults.standard.object(forKey: "smd.dutyStart") as? Date
    @Published private(set) var result: DutyResult?
    @Published private(set) var busy = false
    private let store = HKHealthStore()
    private static let types: [HKQuantityType] = [HKQuantityType(.stepCount), HKQuantityType(.flightsClimbed), HKQuantityType(.heartRate)]

    func begin() {
        guard HKHealthStore.isHealthDataAvailable() else { return }
        store.requestAuthorization(toShare: [], read: Set(Self.types)) { _, _ in }
        result = nil; start = Date()
        UserDefaults.standard.set(start, forKey: "smd.dutyStart")
    }
    func end() {
        guard let s = start, !busy else { return }
        busy = true
        let e = Date()
        Task {
            let steps = await value(.stepCount, .cumulativeSum, .count(), s, e)
            let floors = await value(.flightsClimbed, .cumulativeSum, .count(), s, e)
            let hr = await value(.heartRate, .discreteMax, HKUnit.count().unitDivided(by: .minute()), s, e)
            let r = DutyResult(start: s, end: e, steps: steps, floors: floors, maxHeartRate: hr)
            result = r; start = nil; busy = false
            UserDefaults.standard.removeObject(forKey: "smd.dutyStart")
            ShiftOutbox.shared.sendDuty(r)
        }
    }
    private func value(_ id: HKQuantityTypeIdentifier, _ how: HKStatisticsOptions, _ unit: HKUnit, _ s: Date, _ e: Date) async -> Int? {
        await withCheckedContinuation { cont in
            let q = HKStatisticsQuery(quantityType: HKQuantityType(id), quantitySamplePredicate: HKQuery.predicateForSamples(withStart: s, end: e), options: how) { _, r, _ in
                let v = how == .discreteMax ? r?.maximumQuantity() : r?.sumQuantity()
                cont.resume(returning: v.map { Int($0.doubleValue(for: unit).rounded()) })
            }
            store.execute(q)
        }
    }
}

struct DutyView: View {
    @StateObject private var model = DutyModel()
    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                if let s = model.start {
                    Text("On duty since").font(.caption); Text(s, style: .time).font(.title2.bold())
                    Button("End duty") { model.end() }.buttonStyle(.borderedProminent).frame(minHeight: 48).disabled(model.busy)
                } else {
                    Button("Start duty") { model.begin() }.buttonStyle(.borderedProminent).frame(minHeight: 48)
                }
                if let r = model.result {
                    Text("\(r.steps.map(String.init) ?? "-") steps").font(.headline)
                    Text("\(r.floors.map(String.init) ?? "-") floors").font(.headline)
                    Text("Highest heart rate \(r.maxHeartRate.map(String.init) ?? "-")").font(.caption)
                    Text("The card is on your iPhone in Bedside tools.").font(.caption2)
                }
                Text("Your own numbers. They go to your iPhone only.").font(.caption2).foregroundStyle(SMDPalette.text2.color).multilineTextAlignment(.center)
            }
        }
        .navigationTitle("Duty")
    }
}

/// Double tap of the fingers counts too, on watchOS 11 and later. Older Watches keep the big button.
private struct DoubleTapToCount: ViewModifier {
    func body(content: Content) -> some View {
        if #available(watchOS 11.0, *) { content.handGestureShortcut(.primaryAction) } else { content }
    }
}
