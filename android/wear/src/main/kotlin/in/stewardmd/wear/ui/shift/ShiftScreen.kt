package `in`.stewardmd.wear.ui.shift

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.CompactChip
import androidx.wear.compose.material.ListHeader
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Text
import `in`.stewardmd.wear.shift.Drip
import `in`.stewardmd.wear.shift.NewbornBand
import `in`.stewardmd.wear.shift.TapRate
import `in`.stewardmd.wear.shift.TapUse
import `in`.stewardmd.wear.shift.WardTimerAlarms
import `in`.stewardmd.wear.shift.WardTimers
import `in`.stewardmd.wear.ui.SmdScaffold
import `in`.stewardmd.wear.ui.mmss
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

/** On shift: respiratory rate, newborn heart rate, drip counter and ward timers. Works with no phone and no sign-in. */
@Composable
fun ShiftScreen(onBack: () -> Unit) {
    var page by remember { mutableStateOf<String?>(null) }
    when (page) {
        "rr" -> TapScreen(TapUse.Respiratory) { page = null }
        "nhr" -> TapScreen(TapUse.Newborn) { page = null }
        "drip" -> TapScreen(TapUse.Drip) { page = null }
        "timers" -> TimersScreen { page = null }
        else -> Page("On shift", onBack) {
            listOf("rr" to "Respiratory rate", "nhr" to "Newborn heart rate", "drip" to "Drip counter", "timers" to "Ward timers").forEach { (id, title) ->
                item { WideChip(title) { page = id } }
            }
        }
    }
}

@Composable
private fun Page(title: String, onBack: () -> Unit, content: ScalingLazyListScope.() -> Unit) {
    val state = rememberScalingLazyListState()
    SmdScaffold(state) {
        ScalingLazyColumn(state = state, modifier = Modifier.fillMaxSize()) {
            item { ListHeader { Text(title) } }
            content()
            item { CompactChip(onClick = onBack, label = { Text("Back") }) }
        }
    }
}

@Composable
private fun WideChip(label: String, primary: Boolean = false, onClick: () -> Unit) = Chip(
    onClick = onClick, label = { Text(label) }, modifier = Modifier.fillMaxWidth(),
    colors = if (primary) ChipDefaults.primaryChipColors() else ChipDefaults.secondaryChipColors(),
)

@Composable
private fun Small(text: String) = Text(text, style = MaterialTheme.typography.caption2, textAlign = TextAlign.Center)

@Composable
private fun TapScreen(use: TapUse, onBack: () -> Unit) {
    val counter = remember { TapRate(use) }
    val haptic = LocalHapticFeedback.current
    var version by remember { mutableIntStateOf(0) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var done by remember { mutableStateOf(false) }
    var factor by remember { mutableStateOf<Int?>(null) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(500); now = System.currentTimeMillis()
            if (use == TapUse.Respiratory && !done && counter.count > 0 && counter.sinceFirst(now) >= TapRate.FULL_RESPIRATORY_SECONDS) {
                done = true; haptic.performHapticFeedback(HapticFeedbackType.LongPress)
            }
        }
    }
    val seen = version >= 0 // reading version redraws after each tap
    val rate = if (seen) counter.rate else null
    val status = when {
        counter.count == 0 -> "Tap to start"
        rate == null -> "${counter.needed} more taps"
        use == TapUse.Respiratory && done -> "Full 60 s count"
        use == TapUse.Respiratory -> "${counter.sinceFirst(now).toInt()} s, estimate until 60 s"
        else -> "${counter.count} taps, ${counter.observedSeconds.toInt()} s"
    }
    Page(if (use == TapUse.Respiratory) "Breaths" else if (use == TapUse.Newborn) "Newborn HR" else "Drops", onBack) {
        if (use == TapUse.Drip) {
            item { Small("Drops per mL (on the packet)") }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Drip.FACTORS.forEach { f ->
                        CompactChip(onClick = { factor = f }, label = { Text("$f") }, colors = if (factor == f) ChipDefaults.primaryChipColors() else ChipDefaults.secondaryChipColors())
                    }
                }
            }
        }
        item {
            Chip(
                onClick = { if (!done && counter.tap(System.currentTimeMillis())) haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove); now = System.currentTimeMillis(); version++ },
                label = { Text(rate?.roundToInt()?.toString() ?: "--", style = MaterialTheme.typography.display1) },
                secondaryLabel = { Text("per minute. $status") },
                modifier = Modifier.fillMaxWidth().heightIn(min = 96.dp),
            )
        }
        if (use == TapUse.Drip) {
            item { Text(rate?.let { r -> factor?.let { "%.0f mL/h".format(Drip.mlPerHour(r, it)) } ?: "Choose the drop factor" } ?: "") }
            item { Small("A count of your taps, not a pump.") }
        }
        if (use == TapUse.Newborn) {
            item { Text(rate?.let { NewbornBand.of(it).title } ?: "") }
            item { Small("ECG is fast and accurate. Use ECG once compressions start. Reference: ${NewbornBand.REFERENCE}") }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                CompactChip(onClick = { counter.undo(); done = false; version++ }, label = { Text("Undo") })
                CompactChip(onClick = { counter.reset(); done = false; version++ }, label = { Text("Again") })
            }
        }
    }
}

@Composable
private fun TimersScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    var all by remember { mutableStateOf(WardTimerAlarms.load(context)) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    LaunchedEffect(Unit) { while (true) { delay(1000); now = System.currentTimeMillis() } }
    fun set(next: List<`in`.stewardmd.wear.shift.WardTimer>) { all = next; WardTimerAlarms.save(context, next) }
    Page("Timers", onBack) {
        all.sortedBy { it.endMs }.forEach { t ->
            item {
                val left = ((t.endMs - now) / 1000).toInt()
                Chip(onClick = { set(WardTimers.restart(all, t.number, System.currentTimeMillis())) }, label = { Text("Timer ${t.number}: " + if (left > 0) mmss(left) else "Due") },
                    secondaryLabel = { Text("Tap to run again") }, colors = ChipDefaults.secondaryChipColors(), modifier = Modifier.fillMaxWidth())
            }
            item { CompactChip(onClick = { set(WardTimers.remove(all, t.number)) }, label = { Text("Remove ${t.number}") }) }
        }
        if (all.size < WardTimers.LIMIT) {
            item { Small("New timer") }
            listOf(5, 15, 30, 60).forEach { m ->
                item {
                    WideChip("$m min") {
                        if (Build.VERSION.SDK_INT >= 33) ask.launch(Manifest.permission.POST_NOTIFICATIONS)
                        set(WardTimers.add(all, "", m * 60L, System.currentTimeMillis()))
                    }
                }
            }
        } else item { Small("8 timers is the limit") }
        if (!WardTimerAlarms.exact(context)) item { Small("This watch may ring a few minutes late when idle.") }
    }
}
