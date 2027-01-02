import XCTest
@testable import StewardMDWatchCore

/// A pause starts at the last compression, not when the detector notices it
/// (`pauseTimeout` later). Before this, every detected pause read about 3 s short.
@MainActor
final class PauseTimingTests: XCTestCase {
    private let interval = 60.0 / 110.0

    /// Drives the real analyzer and model from one clock: compressions only while `on(t)`,
    /// the screen clock once a second, sensor samples at 50 Hz.
    private func run(until end: Double, screenEvery: Double = 1,
                     on: (Double) -> Bool) -> CodeBlueModel {
        let t0 = Date(timeIntervalSince1970: 1_800_000_000)
        var now = t0
        let model = CodeBlueModel()
        model.clock = { now }
        model.startCode()
        var analyzer = CompressionAnalyzer()
        var nextScreen = screenEvery
        var i = 0
        while Double(i) / 50 < end {
            let t = Double(i) / 50
            now = t0.addingTimeInterval(t)
            if t >= nextScreen { _ = model.sync(to: t); nextScreen += screenEvery }
            let v = on(t) ? sin(2 * .pi * t / interval) : 0
            let tick = analyzer.ingest(CompressionSample(t: 7_000 + t, value: v))
            model.ingestForTest(state: analyzer.state, tick: tick)
            i += 1
        }
        return model
    }

    private func pause(_ m: CodeBlueModel) -> (start: Double, length: Double)? {
        guard let a = m.events.first(where: { $0.kind == .pauseStart }),
              let b = m.events.first(where: { $0.kind == .resume }) else { return nil }
        return (a.elapsed, b.elapsed - a.elapsed)
    }

    func test_tenSecondPauseReadsTenSeconds() throws {
        let m = run(until: 90) { $0 < 60 || $0 >= 70 }
        let p = try XCTUnwrap(pause(m))
        XCTAssertEqual(p.length, 10, accuracy: interval)
        XCTAssertEqual(p.start, 60, accuracy: interval)
    }

    /// Wrist down: the screen clock ticks rarely, the sensor keeps its own time.
    func test_slowScreenClockDoesNotMoveThePause() throws {
        let m = run(until: 90, screenEvery: 20) { $0 < 60 || $0 >= 70 }
        let p = try XCTUnwrap(pause(m))
        XCTAssertEqual(p.length, 10, accuracy: interval)
        XCTAssertEqual(p.start, 60, accuracy: interval)
    }

    func test_tickCarriesTheLastCompression() {
        var a = CompressionAnalyzer()
        var seen: AnalyzerTick?
        for i in 0..<600 {
            let t = Double(i) / 50
            let v = t < 6 ? sin(2 * .pi * t / interval) : 0
            let tick = a.ingest(CompressionSample(t: t, value: v))
            if tick.pauseStarted { seen = tick }
        }
        XCTAssertEqual(seen?.lastCompressionAt ?? 0, 6, accuracy: interval)
        XCTAssertEqual(seen?.pauseLag ?? 0, a.pauseTimeout, accuracy: 0.05)
    }

    func test_logStaysInTimeOrder_andClampsToTheCode() {
        let m = CodeBlueModel()
        m.startCode()
        m.tick(2)
        var tick = AnalyzerTick(); tick.pauseStarted = true; tick.at = 100; tick.lastCompressionAt = 95
        m.ingestForTest(state: CompressionState(), tick: tick)
        // Five seconds back would be before the code began.
        XCTAssertEqual(m.events.first { $0.kind == .pauseStart }?.elapsed ?? -1, 0, accuracy: 0.05)
        m.tick(60); m.recordShock()
        tick.at = 200; tick.lastCompressionAt = 197
        var resume = AnalyzerTick(); resume.resumed = true
        m.ingestForTest(state: CompressionState(), tick: resume)
        m.tick(10); m.recordShock()
        m.ingestForTest(state: CompressionState(), tick: tick)
        let times = m.events.map(\.elapsed)
        XCTAssertEqual(times, times.sorted())
        XCTAssertEqual(m.events.last?.kind, .shock)
    }

    /// One movement of the wrist before compressions is not a pause in compressions.
    func test_strayMovementBeforeCompressionsLogsNoPause() {
        let m = run(until: 20) { $0 > 1 && $0 < 1.4 }
        XCTAssertFalse(m.events.contains { $0.kind == .pauseStart })
    }

    func test_openPauseRunsToRosc() {
        func ev(_ t: Double, _ k: CodeEventKind) -> CodeEvent {
            CodeEvent(id: "\(k)-\(t)", elapsed: t, kind: k, label: "", sourceDeviceId: "watch")
        }
        let s = CodeSummary.build(events: [ev(0, .cprStart), ev(80, .pauseStart), ev(100, .rosc), ev(100, .cprEnd)],
                                  durationSeconds: 100, cycles: 1, totalCompressions: 0, averageRateCPM: 0)
        XCTAssertEqual(s.totalPauseSeconds, 20, accuracy: 0.001)
        XCTAssertEqual(s.compressionFractionPct, 80)
    }
}
