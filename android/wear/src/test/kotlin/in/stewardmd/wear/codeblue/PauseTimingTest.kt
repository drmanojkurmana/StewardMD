package `in`.stewardmd.wear.codeblue

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.sin

/** A pause starts at the last compression, not when the detector notices it. */
class PauseTimingTest {
    private val interval = 60.0 / 110.0

    /** Run the controller at [fs] with compressions only inside [on], ticking the clock each second. */
    private fun run(until: Double, fs: Double = 50.0, on: (Double) -> Boolean) {
        CodeBlueController.startNew(CodeMode.Adult)
        val wall0 = 5_000_000L
        CodeBlueController.clockTick(wall0)
        var second = 0
        var i = 0
        while (i / fs < until) {
            val t = i / fs
            while (second + 1 <= t) {
                second++
                CodeBlueController.model.tick(1)
                CodeBlueController.clockTick(wall0 + second * 1000L)
            }
            val v = if (on(t)) 0.3 * sin(2 * PI * t / interval) else 0.0
            CodeBlueController.onSample(v, 900.0 + t, wall0 + (t * 1000).toLong())
            i++
        }
    }

    @Test fun tenSecondPauseReadsTenSeconds() {
        run(90.0) { it < 60.0 || it >= 70.0 }
        val p = CodeBlueController.model.pauses()
        assertEquals(1, p.size)
        assertEquals(10.0, p[0].seconds, interval)
        assertEquals(60.0, p[0].start, interval)
    }

    @Test fun sampleRateDoesNotStretchTheClock() {
        run(90.0, fs = 62.0) { it < 60.0 || it >= 70.0 }
        assertEquals(10.0, CodeBlueController.model.pauses()[0].seconds, interval)
    }

    @Test fun logStaysInTimeOrder() {
        CodeBlueController.startNew(CodeMode.Adult)
        val m = CodeBlueController.model
        m.tick(62); m.recordShock(200)
        m.recordPauseAt(60_000)
        assertEquals(listOf(EventKind.Start, EventKind.PauseStart, EventKind.Shock), m.events.map { it.kind })
    }

    @Test fun pauseNeverStartsBeforeTheCodeOrTheLastResume() {
        val m = CodeBlueModel()
        m.tick(1); m.recordPauseAt(-2_000)
        assertEquals(0.0, m.events.last { it.kind == EventKind.PauseStart }.exactSeconds, 0.001)
        m.tick(9); m.recordResumeAt(10_000)
        m.tick(3); m.recordPauseAt(9_000)
        assertEquals(10.0, m.events.last { it.kind == EventKind.PauseStart }.exactSeconds, 0.001)
    }

    @Test fun openPauseRunsToRoscAndLowersTheFraction() {
        val m = CodeBlueModel()
        m.tick(80); m.recordPauseAt(80_000)
        m.tick(20); m.recordRosc(); m.end()
        assertEquals(20.0, m.pauses().single().seconds, 0.001)
        assertEquals(80, m.compressionFractionPct())
    }

    @Test fun oneWristMovementBeforeCompressionsIsNotAPause() {
        run(20.0) { it in 1.0..1.4 }
        assertTrue(CodeBlueController.model.pauses().isEmpty())
    }
}
