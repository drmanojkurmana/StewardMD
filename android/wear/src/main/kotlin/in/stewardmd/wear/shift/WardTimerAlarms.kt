package `in`.stewardmd.wear.shift

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/** Keeps the ward timers and rings them with the wrist down. The notification says only the timer's number. */
object WardTimerAlarms {
    private const val PREFS = "smd_ward_timers"
    const val CHANNEL = "ward_timers"
    const val EXTRA_NUMBER = "number"

    fun load(c: Context): List<WardTimer> = runCatching {
        Json.decodeFromString<List<WardTimer>>(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("all", "[]") ?: "[]")
    }.getOrDefault(emptyList())

    fun save(c: Context, all: List<WardTimer>) {
        val before = load(c)
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("all", Json.encodeToString(all)).apply()
        before.filter { it !in all }.forEach { cancel(c, it.number) }
        all.filter { it !in before }.forEach { schedule(c, it) }
    }

    /** False when Android allows only inexact alarms: the screen then says that an alert can be late. */
    fun exact(c: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || c.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()

    private fun intent(c: Context, number: Int): PendingIntent = PendingIntent.getBroadcast(
        c, 7400 + number, Intent(c, WardTimerReceiver::class.java).putExtra(EXTRA_NUMBER, number),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun schedule(c: Context, t: WardTimer) {
        val m = c.getSystemService(AlarmManager::class.java)
        if (exact(c)) m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t.endMs, intent(c, t.number))
        else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t.endMs, intent(c, t.number))
    }

    private fun cancel(c: Context, number: Int) = c.getSystemService(AlarmManager::class.java).cancel(intent(c, number))

    /** Alarms are lost when the watch restarts; the end times are not. */
    fun rearm(c: Context) = load(c).filter { it.endMs > System.currentTimeMillis() }.forEach { schedule(c, it) }
}

class WardTimerReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action == Intent.ACTION_BOOT_COMPLETED) { WardTimerAlarms.rearm(c); return }
        val n = i.getIntExtra(WardTimerAlarms.EXTRA_NUMBER, 0)
        val t = WardTimerAlarms.load(c).firstOrNull { it.number == n } ?: return
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val nm = c.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(WardTimerAlarms.CHANNEL, "Ward timers", NotificationManager.IMPORTANCE_HIGH).apply { enableVibration(true) })
        nm.notify(
            7400 + n,
            NotificationCompat.Builder(c, WardTimerAlarms.CHANNEL).setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("StewardMD").setContentText(t.notice).setCategory(NotificationCompat.CATEGORY_ALARM).setAutoCancel(true).build(),
        )
    }
}
