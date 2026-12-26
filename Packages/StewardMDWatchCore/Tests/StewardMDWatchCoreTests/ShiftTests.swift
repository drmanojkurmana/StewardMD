import XCTest
@testable import StewardMDWatchCore

final class ShiftTests: XCTestCase {
    func testCountersMatchAMetronome() {
        for use in TapRate.Use.allCases {
            for bpm in [20.0, 60, 120, 180] where !(use == .newborn && bpm == 20) {
                var c = TapRate(use), seed = 7
                for i in 0...max(20, Int(bpm)) {
                    seed = seed * 16807 % 2147483647
                    c.tap(at: 1 + Double(i) * 60 / bpm + (Double(seed) / 2147483647 - 0.5) * 0.06)
                }
                XCTAssertEqual(c.rate ?? 0, bpm, accuracy: 2, "\(use) \(bpm)")
            }
        }
    }
    func testNoNumberTooEarlyDoubleTapAndUndo() {
        var c = TapRate(.respiratory)
        [0, 0.1, 3, 6].forEach { c.tap(at: $0) }
        XCTAssertEqual(c.taps.count, 3); XCTAssertNil(c.rate); XCTAssertEqual(c.tapsNeeded, 1)
        c.tap(at: 9); XCTAssertEqual(c.rate, 20); c.undo(); XCTAssertNil(c.rate)
    }
    func testNewbornBandsAndDrip() {
        XCTAssertEqual(NewbornBand(rate: 59.9), .below60); XCTAssertEqual(NewbornBand(rate: 60), .below100)
        XCTAssertEqual(NewbornBand(rate: 100), .atLeast100)
        XCTAssertEqual(DripRate.millilitresPerHour(dropsPerMinute: 20, factor: 20), 60)
    }
    func testTimersSurviveARestartAndNeverLeakTheLabel() throws {
        var t = WardTimers(); let now = Date(timeIntervalSince1970: 1000)
        for i in 0..<8 { XCTAssertNotNil(t.add(label: "Bed \(i)", seconds: 60, now: now)) }
        XCTAssertNil(t.add(label: "ninth", seconds: 60, now: now))
        t.remove(3); XCTAssertEqual(t.add(label: "x", seconds: 30, now: now)?.number, 3)
        let back = try JSONDecoder().decode(WardTimers.self, from: JSONEncoder().encode(t))
        XCTAssertEqual(back.due(now: now.addingTimeInterval(30)).map(\.number), [3])
        XCTAssertEqual(back.due(now: now.addingTimeInterval(60)).count, 8)
        XCTAssertEqual(WardTimer.notice(2), "Timer 2 is due")
    }
    func testNotesAreSealedAndLeaveOnlyAfterDelivery() {
        var disk: Data?
        let flip: (Data) throws -> Data = { Data($0.map { $0 ^ 0x5A }) }
        var q = WatchNoteQueue(load: { disk }, save: { disk = $0 }, seal: flip, open: flip)
        XCTAssertTrue(q.add(WatchNote(id: "a", at: Date(), text: "potassium at six")))
        XCTAssertFalse(String(decoding: disk ?? Data(), as: UTF8.self).contains("potassium"))
        var again = WatchNoteQueue(load: { disk }, save: { disk = $0 }, seal: flip, open: flip)
        XCTAssertEqual(again.notes.map(\.id), ["a"]); again.delivered("a"); XCTAssertNil(disk)
        struct No: Error {}
        var broken = WatchNoteQueue(load: { nil }, save: { disk = $0 }, seal: { _ in throw No() }, open: flip)
        XCTAssertFalse(broken.add(WatchNote(at: Date(), text: "x"))); XCTAssertTrue(broken.notes.isEmpty); XCTAssertNil(disk)
    }
    func testHandHygieneAndPulses() {
        XCTAssertEqual(HandHygiene.rub.steps.count, 8); XCTAssertEqual(HandHygiene.wash.steps.count, 10)
        XCTAssertEqual(PulsePattern.all.count, 6); XCTAssertTrue(PulsePattern.all.allSatisfy { $0.beats.first == 0 && $0.beats.count > 3 })
    }

    // Code Blue team
    func testAnUnknownEventKindDecodesInsteadOfFailing() throws {
        let j = #"[{"id":"1","elapsed":1,"kind":"somethingNew","label":"x","sourceDeviceId":"w"},{"id":"2","elapsed":2,"kind":"shock","label":"","sourceDeviceId":"w"}]"#
        XCTAssertEqual(try JSONDecoder().decode([CodeEvent].self, from: Data(j.utf8)).map(\.kind), [.unknown, .shock])
    }
    func testANewKindGoesToAnOldPhoneAsANote() {
        let e = CodeEvent(id: "1", elapsed: 0, kind: .recognised, label: "", sourceDeviceId: "w")
        XCTAssertEqual(CodeKindSupport.outgoing([e], phoneReads: []).first?.kind, .note)
        XCTAssertEqual(CodeKindSupport.outgoing([e], phoneReads: ["recognised"]).first?.kind, .recognised)
    }
    @MainActor func testRecognisedThenFirstCompression() {
        let m = CodeBlueModel(); var now = Date(timeIntervalSince1970: 0); m.clock = { now }
        m.startCode(recognisedOnly: true); XCTAssertTrue(m.waitingForCompressions); XCTAssertNil(m.firstCompressionAt)
        now = Date(timeIntervalSince1970: 14); _ = m.sync(to: 14); m.markCompressionsStarted()
        XCTAssertFalse(m.waitingForCompressions); XCTAssertEqual(m.events.last?.kind, .cprStart); XCTAssertEqual(m.events.last?.elapsed, 14)
    }
    func testEachRoleHearsOnlyItsCues() {
        let all = CueEngine.cuesDue(mode: .adult, from: 0, to: 330, lastEpinephrineAt: 10)
        func texts(_ r: CodeTeamRole) -> Set<String> { Set(CueEngine.forRole(r, all).compactMap(\.text)) }
        XCTAssertEqual(texts(.airway), [CueEngine.twoBreathsText])
        XCTAssertEqual(texts(.drugs), [CueEngine.epinephrineDueText, CueEngine.epinephrineOverdueText])
        XCTAssertEqual(texts(.defib), [CueEngine.rhythmWarningText, CueEngine.rhythmCheckText])
        XCTAssertTrue(CueEngine.forRole(.comp1, all).contains { $0.kind == .metronome })
        XCTAssertFalse(CueEngine.forRole(.recorder, all).contains { $0.kind == .metronome })
        XCTAssertEqual(CueEngine.forRole(nil, all).count, all.count)
    }
    func testFatigueCueComesEarlyOnceAndNotForSteadyWork() {
        func run(_ rate: (Double) -> Double) -> [Double] {
            var w = CodeFatigueWatch(), at: [Double] = []
            for i in 0..<240 { let t = Double(i) / 2; if w.add(rate: rate(t), at: t) { at.append(t) } }
            return at
        }
        XCTAssertTrue(run { _ in 110 }.isEmpty)
        XCTAssertTrue(run { 110 + ($0.truncatingRemainder(dividingBy: 2) < 1 ? 3 : -3) }.isEmpty)
        let fall = run { $0 < 50 ? 112 : 112 - ($0 - 50) * 0.8 }
        XCTAssertEqual(fall.count, 1); XCTAssertLessThan(fall.first ?? 999, 110)
        XCTAssertEqual(run { $0 < 60 ? 110 : ($0.truncatingRemainder(dividingBy: 2) < 1 ? 130 : 90) }.count, 1)
    }
}
