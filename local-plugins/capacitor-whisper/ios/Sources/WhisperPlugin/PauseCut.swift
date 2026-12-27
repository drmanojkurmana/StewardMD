import Foundation

/// Where to cut the sound not yet written down, so a piece ends in a pause and not in the middle of a word.
/// The same rule as PauseCut.java; test/whisper-pause-cut.test.mjs checks that the two agree.
enum PauseCut {
    static let frame = 480                                // 30 ms at 16 kHz
    static let lo = 167, hi = 500                         // frames: 5 s before the first cut, 15 s at most
    static let minPause = 10, longPause = 24              // frames: .3 s, .72 s

    /// Drop everything before `cut`, write down `from..<to` (empty: no speech). nil: wait.
    /// The limits are in frames; live dictation passes lower ones so the words appear while the doctor talks.
    static func find(_ a: [Float], lo: Int = lo, hi: Int = hi, longPause: Int = longPause) -> (cut: Int, from: Int, to: Int)? {
        let n = a.count > frame ? (a.count - 1) / frame : 0
        guard n >= lo else { return nil }
        var e = [Float](repeating: 0, count: n)
        a.withUnsafeBufferPointer { b in
            for f in 0..<n {
                var s: Float = 0
                for i in (f * frame)..<((f + 1) * frame) { s += b[i] * b[i] }
                e[f] = Float(Double(s / Float(frame)).squareRoot())
            }
        }
        let srt = e.sorted()
        // Follows the room, but stays under half the loud level: with few pauses or steady noise the quiet tenth is speech too,
        // and a limit above the speech would throw it away.
        let top = srt[min(n - 1, n * 95 / 100)]
        let th: Float = max(0.004, min(top * 0.5, max(srt[n / 10] * 2.5, top * 0.07)))
        var cut = -1, best = minPause - 1, i = 0
        while i < n {
            if e[i] > th { i += 1; continue }
            var j = i
            while j < n && e[j] <= th { j += 1 }
            if i + j >= 2 * lo && j - i > best { best = j - i; cut = (i + j) / 2 }   // the longest pause wins
            i = j
        }
        if n < hi && best < longPause { return nil }      // only a short pause so far: a longer one may come
        if cut < 0 {
            var low = Float.greatestFiniteMagnitude
            for f in (hi * 8 / 15)..<(n - 2) {                // no pause for 15 s: the quietest moment
                let m = e[f - 2] + e[f - 1] + e[f] + e[f + 1] + e[f + 2]
                if m < low { low = m; cut = f }
            }
        }
        var first = -1, last = -1, loud = 0
        for f in 0..<cut where e[f] > th { if first < 0 { first = f }; last = f; loud += 1 }
        if loud < 4 { return (cut * frame, 0, 0) }
        return (cut * frame, max(0, first * frame - 1920), min(cut * frame, (last + 1) * frame + 2400))
    }
}
