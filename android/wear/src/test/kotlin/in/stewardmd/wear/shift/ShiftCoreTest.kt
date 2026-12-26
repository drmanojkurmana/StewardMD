package `in`.stewardmd.wear.shift

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class ShiftCoreTest {
    @Test fun countersMatchAMetronome() {
        for (use in TapUse.entries) for (bpm in listOf(20, 60, 120, 180)) {
            if (use == TapUse.Newborn && bpm == 20) continue
            val c = TapRate(use); val r = java.util.Random(7)
            for (i in 0..maxOf(20, bpm)) c.tap(1000 + (i * 60000.0 / bpm + (r.nextDouble() - 0.5) * 60).toLong())
            assertTrue("$use $bpm ${c.rate}", abs(c.rate!! - bpm) <= 2)
        }
    }

    @Test fun noNumberTooEarlyDoubleTapAndUndo() {
        val c = TapRate(TapUse.Respiratory)
        listOf(0L, 100L, 3000L, 6000L).forEach { c.tap(it) }
        assertEquals(3, c.count); assertNull(c.rate); assertEquals(1, c.needed)
        c.tap(9000); assertEquals(20.0, c.rate!!, 1e-9); c.undo(); assertNull(c.rate)
    }

    @Test fun bandsAndDrip() {
        assertEquals(NewbornBand.Below60, NewbornBand.of(59.9)); assertEquals(NewbornBand.Below100, NewbornBand.of(60.0)); assertEquals(NewbornBand.AtLeast100, NewbornBand.of(100.0))
        assertEquals(60.0, Drip.mlPerHour(20.0, 20), 1e-9)
    }

    @Test fun timers() {
        var t = emptyList<WardTimer>(); repeat(9) { t = WardTimers.add(t, "Bed $it", 60, 0) }
        assertEquals(8, t.size); t = WardTimers.add(WardTimers.remove(t, 3), "x", 30, 0)
        assertEquals(listOf(3), WardTimers.due(t, 30000).map { it.number }); assertEquals(8, WardTimers.due(t, 60000).size)
        assertEquals("Timer 2 is due", t.first { it.number == 2 }.notice); assertEquals(90000L, WardTimers.restart(t, 3, 60000).first { it.number == 3 }.endMs)
    }
}
