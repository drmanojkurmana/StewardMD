package `in`.stewardmd.wear.codeblue

/**
 * Single owner of the live code state, shared by [CodeBlueService] (sensor + timer) and the
 * Compose UI (actions). Pure Kotlin, no Android dependencies, so the UI can act without binding.
 * The service republishes [CodeBlueService.state] every second, which is also when snapshots save.
 */
object CodeBlueController {
    @Volatile
    var model: CodeBlueModel = CodeBlueModel()
        private set

    @Volatile
    var analyzer: CompressionAnalyzer = CompressionAnalyzer()
        private set

    private var pauseLogged = false
    private var clockAt: Pair<Long, Long>? = null   // (code ms, wall ms) of the last clock tick

    /** Called with each clock tick so a sensor event between ticks gets its own time. */
    fun clockTick(nowMs: Long) {
        clockAt = model.elapsedSeconds * 1000L to nowMs
    }

    private fun liveMs(nowMs: Long): Long {
        val (code, wall) = clockAt ?: return model.elapsedSeconds * 1000L
        return code + (nowMs - wall).coerceAtLeast(0L)
    }

    /** One accelerometer sample. Logs a pause at the last compression and a resume at the next. */
    @Synchronized
    fun onSample(sample: Double, sensorSeconds: Double?, nowMs: Long) {
        val a = analyzer
        a.add(sample, sensorSeconds)
        val ago = a.secondsSinceLastCompression ?: return
        val lastMs = liveMs(nowMs) - (ago * 1000).toLong()
        if (a.paused && !pauseLogged && a.started) {
            pauseLogged = true
            model.recordPauseAt(lastMs)
        } else if (!a.paused && pauseLogged) {
            pauseLogged = false
            model.recordResumeAt(lastMs)
        }
    }

    private fun resetSensing() {
        analyzer = CompressionAnalyzer()
        pauseLogged = false
        clockAt = null
    }

    fun startNew(mode: CodeMode) {
        model = CodeBlueModel(mode)
        resetSensing()
    }

    fun restore(snap: SessionSnapshot, nowWallClock: Long): Boolean {
        val fresh = CodeBlueModel()
        if (!fresh.restoreFrom(snap, nowWallClock)) return false
        model = fresh
        resetSensing()
        return true
    }

    fun discard() {
        model = CodeBlueModel()
        resetSensing()
    }
}
