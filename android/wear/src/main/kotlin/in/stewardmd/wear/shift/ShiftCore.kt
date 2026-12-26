package `in`.stewardmd.wear.shift

import kotlinx.serialization.Serializable

/**
 * Tap counter for breaths, a newborn's heartbeat and drops, and the ward timers. Same rules as shift-core.js and the Swift
 * package (TapRate, WardTimers). Rate = 60 x (taps - 1) / (last - first). Pure Kotlin.
 */
enum class TapUse(val minGapMs: Long, val minTaps: Int, val latest: Int?) {
    // minGapMs drops an accidental double tap; it is a limit of the finger, not of the patient.
    Respiratory(250, 4, null),
    Newborn(150, 6, 16),
    Drip(120, 6, null),
}

class TapRate(val use: TapUse) {
    private val taps = ArrayList<Long>()
    val count: Int get() = taps.size
    val needed: Int get() = (use.minTaps - taps.size).coerceAtLeast(0)
    private val used: List<Long> get() = use.latest?.let { taps.takeLast(it) } ?: taps
    val observedSeconds: Double get() = used.let { if (it.size > 1) (it.last() - it.first()) / 1000.0 else 0.0 }

    fun tap(ms: Long): Boolean {
        taps.lastOrNull()?.let { last ->
            if (ms - last < use.minGapMs) return false
            if (use == TapUse.Newborn && ms - last > 3000) taps.clear()
        }
        return taps.add(ms)
    }
    fun undo() { if (taps.isNotEmpty()) taps.removeAt(taps.size - 1) }
    fun reset() = taps.clear()
    fun sinceFirst(now: Long): Double = taps.firstOrNull()?.let { (now - it) / 1000.0 } ?: 0.0
    val rate: Double? get() = if (taps.size < use.minTaps || observedSeconds <= 0) null else 60 * (used.size - 1) / observedSeconds

    companion object { const val FULL_RESPIRATORY_SECONDS = 60 }
}

/** Newborn bands: Neonatal Resuscitation, AHA and AAP 2025, Part 5, acts on 60 and on 100 per minute. */
enum class NewbornBand(val title: String) {
    Below60("Below 60 per minute"), Below100("60 to 99 per minute"), AtLeast100("100 per minute or more");
    companion object {
        const val REFERENCE = "AHA and AAP 2025, Part 5"
        fun of(rate: Double) = if (rate < 60) Below60 else if (rate < 100) Below100 else AtLeast100
    }
}

object Drip {
    /** Printed on the set's packet; the user chooses and there is no default. */
    val FACTORS = listOf(10, 15, 20, 60)
    fun mlPerHour(dropsPerMinute: Double, factor: Int) = dropsPerMinute * 60 / factor
}

/** End times, never counters, so a restart loses nothing. The label stays on this watch. */
@Serializable
data class WardTimer(val number: Int, val label: String, val endMs: Long, val seconds: Long) {
    val notice: String get() = "Timer $number is due"
}

object WardTimers {
    const val LIMIT = 8
    fun add(all: List<WardTimer>, label: String, seconds: Long, nowMs: Long): List<WardTimer> {
        if (all.size >= LIMIT || seconds <= 0) return all
        val n = (1..LIMIT).first { k -> all.none { it.number == k } }
        return all + WardTimer(n, label.take(40), nowMs + seconds * 1000, seconds)
    }
    fun remove(all: List<WardTimer>, number: Int) = all.filter { it.number != number }
    fun restart(all: List<WardTimer>, number: Int, nowMs: Long) =
        all.map { if (it.number == number) it.copy(endMs = nowMs + it.seconds * 1000) else it }
    fun due(all: List<WardTimer>, nowMs: Long) = all.filter { it.endMs <= nowMs }
}
