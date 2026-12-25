package in.stewardmd.pocketsteth;

import android.Manifest;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.media.AudioAttributes;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.media.PlaybackParams;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.AutomaticGainControl;
import android.media.audiofx.NoiseSuppressor;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.view.WindowManager;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileInputStream;
import android.util.Base64;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name = "PocketSteth", permissions = {
    @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
})
public class PocketStethPlugin extends Plugin {
    // Not in a static block: a failed load there stops the whole app at launch. From the constructor,
    // Capacitor drops only this plugin and the screen says PocketSteth is not available.
    public PocketStethPlugin() {
        System.loadLibrary("pocketsteth_jni");
    }

    private native int nativeStart(boolean isRecord, boolean monitor, int inDeviceId, int outDeviceId,
                                   String source, String filter, double gainDb, String wavPath);
    private native int[] nativeGetStreamDevices();
    private native int nativeGetSessionId();
    private native double[] nativeGetStartInfo();
    private native String nativeStop();
    private native void nativeSetMuted(boolean muted);
    private native void nativeSetFilter(String filter);
    private native void nativeSetGain(double gainDb);
    private native float[] nativePopTraceBatch();
    private native String nativeComputeQuality();
    private native double[] nativeGetStats();
    private native double[] nativeOpenPlayback(String path, String filter, double gainDb,
                                               boolean loop, double fromSec);
    private native int nativeReadPlaybackSamples(float[] outBuf, int maxFrames);
    private native void nativeStopPlayback();
    private native double[] nativeGetPlaybackState();

    private final Object stateLock = new Object();
    private PocketStethStore store;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private AutomaticGainControl agc;
    private NoiseSuppressor ns;
    private AcousticEchoCanceler aec;

    private ScheduledExecutorService scheduler;
    private ScheduledFuture<?> eventTask;
    private ScheduledFuture<?> playTask;
    private AudioTrack playTrack;
    private Thread playThread;
    private volatile boolean playStopRequested = false;

    private volatile boolean running = false;
    private volatile boolean monitoring = false;
    private boolean sharePendingCleanup = false;
    private String activeRecordingId;
    private JSObject currentMeta;
    private String activeInputName = "";
    private boolean activeInputBuiltin = false;
    private int pinnedOutDeviceId = -1;
    private String lastOutputSignature = "";
    private double activeSampleRate = 48000.0;
    private long lastWatchdogFrames = 0L;
    private long lastInputProgressMs = 0L;
    private double maxSeconds = 0.0;
    private int qualityTick = 0;
    private int statsTick = 0;
    private String playRecordingId;

    private final AudioDeviceCallback deviceCallback = new AudioDeviceCallback() {
        @Override
        public void onAudioDevicesAdded(AudioDeviceInfo[] addedDevices) {
            onRouteChange();
        }

        @Override
        public void onAudioDevicesRemoved(AudioDeviceInfo[] removedDevices) {
            onRouteChange();
        }
    };

    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (!AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) return;
            nativeSetMuted(true);
            JSObject rec = null;
            boolean wasMonitorRun = false;
            JSObject playStopped = null;
            synchronized (stateLock) {
                if (running && monitoring) {
                    wasMonitorRun = true;
                    rec = stopLocked();
                } else {
                    playStopped = stopPlaybackLocked();
                }
            }
            if (playStopped != null) notifyListeners("playback", playStopped);
            if (wasMonitorRun) emitInterrupted("headphones_removed", rec, null);
        }
    };

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        // Notification ducking must never stop a run or claim a call.
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            return;
        }
        if (focusChange != AudioManager.AUDIOFOCUS_LOSS
            && focusChange != AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            return;
        }
        nativeSetMuted(true);
        boolean isRealCall = false; // another app taking the sound for good is not a call
        if (audioManager != null) {
            int mode = audioManager.getMode();
            isRealCall = (mode == AudioManager.MODE_IN_CALL || mode == AudioManager.MODE_RINGTONE);
        }
        String reason = isRealCall ? "call" : "other";
        JSObject rec = null;
        boolean wasRunning = false;
        JSObject playStopped = null;
        synchronized (stateLock) {
            if (running) {
                wasRunning = true;
                rec = stopLocked();
            } else {
                playStopped = stopPlaybackLocked();
            }
        }
        if (playStopped != null) notifyListeners("playback", playStopped);
        if (wasRunning) emitInterrupted(reason, rec, null);
    };

    @Override
    public void load() {
        super.load();
        store = new PocketStethStore(getContext());
        store.cleanupShareCache();
        audioManager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        scheduler = Executors.newSingleThreadScheduledExecutor();
        if (audioManager != null) {
            audioManager.registerAudioDeviceCallback(deviceCallback, null);
        }
        IntentFilter noisyFilter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) {
            getContext().registerReceiver(noisyReceiver, noisyFilter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getContext().registerReceiver(noisyReceiver, noisyFilter);
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (sharePendingCleanup && store != null) {
            sharePendingCleanup = false;
            store.cleanupShareCache();
        }
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        JSObject rec = null;
        boolean wasRunning = false;
        JSObject playStopped = null;
        synchronized (stateLock) {
            if (running) {
                wasRunning = true;
                rec = stopLocked();
            } else {
                playStopped = stopPlaybackLocked();
            }
        }
        if (playStopped != null) notifyListeners("playback", playStopped);
        if (wasRunning) emitInterrupted("background", rec, null);
    }

    @Override
    protected void handleOnDestroy() {
        JSObject rec = null;
        boolean wasRunning = false;
        JSObject playStopped = null;
        synchronized (stateLock) {
            if (running) {
                wasRunning = true;
                rec = stopLocked();
            } else {
                playStopped = stopPlaybackLocked();
            }
        }
        if (playStopped != null) notifyListeners("playback", playStopped);
        if (wasRunning) emitInterrupted("background", rec, null);
        if (store != null) store.cleanupShareCache();
        try {
            if (audioManager != null) audioManager.unregisterAudioDeviceCallback(deviceCallback);
        } catch (Exception ignored) {
        }
        try {
            getContext().unregisterReceiver(noisyReceiver);
        } catch (Exception ignored) {
        }
        if (scheduler != null) {
            scheduler.shutdownNow();
            scheduler = null;
        }
        super.handleOnDestroy();
    }

    private AudioDeviceInfo findInputDeviceById(int id) {
        if (audioManager == null || id <= 0) return null;
        for (AudioDeviceInfo d : audioManager.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
            if (d.getId() == id) return d;
        }
        return null;
    }

    private AudioDeviceInfo findOutputDeviceById(int id) {
        if (audioManager == null || id <= 0) return null;
        for (AudioDeviceInfo d : audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            if (d.getId() == id) return d;
        }
        return null;
    }

    private String formatInputName(AudioDeviceInfo d) {
        if (d == null) return "";
        CharSequence pName = d.getProductName();
        String label = (pName != null && pName.length() > 0) ? pName.toString() : "Microphone " + d.getId();
        if (d.getType() == AudioDeviceInfo.TYPE_BUILTIN_MIC
            && Build.VERSION.SDK_INT >= 28
            && d.getAddress() != null
            && !d.getAddress().isEmpty()) {
            label = label + " (" + d.getAddress() + ")";
        }
        return label;
    }

    private boolean isHeadphoneOutputDevice(AudioDeviceInfo d) {
        if (d == null) return false;
        int type = d.getType();
        if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET
            || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
            || type == AudioDeviceInfo.TYPE_LINE_ANALOG
            || type == AudioDeviceInfo.TYPE_LINE_DIGITAL
            || type == AudioDeviceInfo.TYPE_USB_DEVICE
            || type == AudioDeviceInfo.TYPE_USB_HEADSET
            || type == AudioDeviceInfo.TYPE_USB_ACCESSORY
            || type == AudioDeviceInfo.TYPE_HEARING_AID
            || type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP) {
            return true;
        }
        // BLE_SPEAKER and BLE_BROADCAST are NOT headphones.
        if (Build.VERSION.SDK_INT >= 31 && type == AudioDeviceInfo.TYPE_BLE_HEADSET) {
            return true;
        }
        return false;
    }

    private AudioDeviceInfo findBestMonitorOutputDevice() {
        if (audioManager == null) return null;
        for (AudioDeviceInfo d : audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            if (isHeadphoneOutputDevice(d)) return d;
        }
        return null;
    }

    private void onRouteChange() {
        // Mute output immediately before inspecting the new route.
        nativeSetMuted(true);
        JSObject out = buildOutputInfo();
        String newSig = out.optString("type", "none") + "|" + out.optString("name", "None") + "|" + out.optBoolean("canMonitor", false);
        JSObject routePayload = new JSObject();
        JSObject interruptedRec = null;
        String interruptReason = null;

        synchronized (stateLock) {
            if (running) {
                int[] devs = nativeGetStreamDevices();
                AudioDeviceInfo realIn = (devs != null && devs.length > 0) ? findInputDeviceById(devs[0]) : null;
                activeInputBuiltin = (realIn != null && realIn.getType() == AudioDeviceInfo.TYPE_BUILTIN_MIC);
                if (realIn != null) activeInputName = formatInputName(realIn);

                if (!monitoring) {
                    if (!newSig.equals(lastOutputSignature) || !activeInputBuiltin) {
                        interruptReason = "other";
                        interruptedRec = stopLocked();
                    }
                } else {
                    AudioDeviceInfo realOut = (devs != null && devs.length > 1) ? findOutputDeviceById(devs[1]) : null;
                    boolean outSafe = (realOut != null
                        && realOut.getId() == pinnedOutDeviceId
                        && isHeadphoneOutputDevice(realOut));
                    if (!outSafe) {
                        interruptReason = "headphones_removed";
                        interruptedRec = stopLocked();
                    } else if (!activeInputBuiltin) {
                        interruptReason = "other";
                        interruptedRec = stopLocked();
                    } else {
                        // Re-verified pinned headphone output and built-in mic; safe to unmute.
                        nativeSetMuted(false);
                    }
                }
            }
            lastOutputSignature = newSig;
            routePayload.put("output", out);
            routePayload.put("activeInput", activeInputName);
            routePayload.put("activeInputBuiltin", activeInputBuiltin);
            routePayload.put("monitoring", monitoring);
        }

        notifyListeners("routeChanged", routePayload);
        if (interruptReason != null) {
            emitInterrupted(interruptReason, interruptedRec, null);
        }
    }

    private void emitInterrupted(String reason, JSObject rec, String errorCode) {
        JSObject payload = new JSObject();
        payload.put("reason", reason);
        payload.put("recording", rec == null ? JSObject.NULL : rec);
        if (errorCode != null) {
            payload.put("error", errorCode);
        }
        notifyListeners("interrupted", payload);
    }

    private String edgeFromDevice(AudioDeviceInfo info) {
        String addr = "";
        if (Build.VERSION.SDK_INT >= 28) {
            addr = info.getAddress() == null ? "" : info.getAddress().toLowerCase();
        }
        if (addr.contains("bottom")) return "bottom";
        if (addr.contains("top")) return "top";
        if (addr.contains("front")) return "front";
        if (addr.contains("back")) return "back";
        return "unknown";
    }

    private JSObject buildOutputInfo() {
        JSObject out = new JSObject();
        out.put("name", "None");
        out.put("type", "none");
        out.put("canMonitor", false);
        if (audioManager == null) return out;
        AudioDeviceInfo[] devs = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
        // Prefer headphone-class routes over speaker if multiple outputs are reported.
        AudioDeviceInfo best = null;
        String bestType = "none";
        boolean bestCanMon = false;
        for (AudioDeviceInfo d : devs) {
            String t = "none";
            boolean canMon = false;
            int type = d.getType();
            if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET
                || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
                || type == AudioDeviceInfo.TYPE_LINE_ANALOG
                || type == AudioDeviceInfo.TYPE_LINE_DIGITAL) {
                t = "wired";
                canMon = true;
            } else if (type == AudioDeviceInfo.TYPE_USB_DEVICE
                || type == AudioDeviceInfo.TYPE_USB_HEADSET
                || type == AudioDeviceInfo.TYPE_USB_ACCESSORY) {
                t = "usb";
                canMon = true;
            } else if (type == AudioDeviceInfo.TYPE_HEARING_AID) {
                t = "hearing";
                canMon = true;
            } else if (type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP
                || (Build.VERSION.SDK_INT >= 31 && type == AudioDeviceInfo.TYPE_BLE_HEADSET)) {
                t = "bluetooth";
                canMon = true;
            } else if (Build.VERSION.SDK_INT >= 31 && (type == AudioDeviceInfo.TYPE_BLE_SPEAKER
                || type == AudioDeviceInfo.TYPE_BLE_BROADCAST)) {
                // BLE speakers and broadcasts are not headphones.
                t = "speaker";
                canMon = false;
            } else if (type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) {
                // Never monitor over SCO; it switches the mic away from the phone.
                t = "bluetooth";
                canMon = false;
            } else if (type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
                || type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) {
                t = "speaker";
                canMon = false;
            }
            if (canMon && !bestCanMon) {
                best = d; bestType = t; bestCanMon = true;
            } else if (best == null && !"none".equals(t)) {
                best = d; bestType = t; bestCanMon = canMon;
            }
        }
        if (best != null) {
            CharSequence pName = best.getProductName();
            out.put("name", pName != null && pName.length() > 0 ? pName.toString() : bestType);
            out.put("type", bestType);
            out.put("canMonitor", bestCanMon);
        }
        return out;
    }

    private boolean isUnprocessedSupported() {
        if (audioManager == null) return false;
        String val = audioManager.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED);
        return "true".equalsIgnoreCase(val);
    }

    private String appVersion() {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            return info.versionName == null ? "1.0" : info.versionName;
        } catch (Exception e) {
            return "1.0";
        }
    }

    private Object nullableLatencyMs(double val) {
        return (Double.isFinite(val) && val > 0.0) ? val : JSObject.NULL;
    }

    private double computePipelineMs(boolean isMonitoring, double ioBufferMs) {
        double ringMs = isMonitoring ? 20.0 : 0.0;
        double lookaheadMs = 2.0;
        double ioMs = (Double.isFinite(ioBufferMs) && ioBufferMs > 0.0) ? ioBufferMs : 0.0;
        return ringMs + lookaheadMs + ioMs;
    }

    @PluginMethod
    public void listInputs(PluginCall call) {
        JSArray inputs = new JSArray();
        if (audioManager != null) {
            for (AudioDeviceInfo d : audioManager.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
                if (d.getType() != AudioDeviceInfo.TYPE_BUILTIN_MIC) {
                    continue;
                }
                JSObject obj = new JSObject();
                obj.put("id", String.valueOf(d.getId()));
                obj.put("name", formatInputName(d));
                obj.put("edge", edgeFromDevice(d));
                obj.put("kind", "builtin");
                inputs.put(obj);
            }
        }
        if (inputs.length() == 0) {
            JSObject fallback = new JSObject();
            fallback.put("id", "");
            fallback.put("name", "Phone microphone");
            fallback.put("edge", "unknown");
            fallback.put("kind", "builtin");
            inputs.put(fallback);
        }
        JSArray sources = new JSArray();
        sources.put(new JSObject().put("id", "unprocessed").put("supported", isUnprocessedSupported()));
        sources.put(new JSObject().put("id", "voice_recognition").put("supported", true));
        sources.put(new JSObject().put("id", "default").put("supported", true));
        sources.put(new JSObject().put("id", "measurement").put("supported", false));

        JSObject res = new JSObject();
        res.put("inputs", inputs);
        res.put("sources", sources);
        res.put("model", Build.MANUFACTURER + " " + Build.MODEL);
        res.put("os", "Android " + Build.VERSION.RELEASE);
        call.resolve(res);
    }

    // Android lists connected headphones without claiming them, so there is nothing to prepare or release.
    @PluginMethod
    public void prepareOutput(PluginCall call) {
        call.resolve(buildOutputInfo());
    }

    @PluginMethod
    public void releaseOutput(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void showOutputPicker(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(android.provider.Settings.ACTION_BLUETOOTH_SETTINGS));
            call.resolve();
        } catch (Exception e) {
            call.reject("Bluetooth settings could not be opened.", "ENGINE");
        }
    }

    @PluginMethod
    public void getOutput(PluginCall call) {
        call.resolve(buildOutputInfo());
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            call.resolve(new JSObject().put("granted", true));
            return;
        }
        requestPermissionForAlias("microphone", call, "micPermissionCallback");
    }

    @PermissionCallback
    private void micPermissionCallback(PluginCall call) {
        boolean granted = getPermissionState("microphone") == PermissionState.GRANTED;
        call.resolve(new JSObject().put("granted", granted));
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("Microphone permission is required.", "NO_PERMISSION");
            return;
        }

        String mode = call.getString("mode", "record");
        boolean isRecord = "record".equals(mode);
        boolean wantMonitor = "live".equals(mode) || Boolean.TRUE.equals(call.getBoolean("monitor", false));
        String inputIdStr = call.getString("inputId", "");
        int requestedInId = 0;
        if (inputIdStr != null && !inputIdStr.isEmpty()) {
            try {
                requestedInId = Integer.parseInt(inputIdStr);
            } catch (NumberFormatException ignored) {
                requestedInId = 0;
            }
        }
        String source = call.getString("source", isUnprocessedSupported() ? "unprocessed" : "voice_recognition");
        if ("unprocessed".equals(source) && !isUnprocessedSupported()) {
            source = "voice_recognition";
        }
        String filter = call.getString("filter", "wide");
        double rawGain = call.getDouble("gainDb", 0.0);
        double steppedGain = Math.round(Math.max(0.0, Math.min(60.0, rawGain)) / 6.0) * 6.0;
        double reqMaxSeconds = Math.max(0.0, call.getDouble("maxSeconds", 0.0));

        JSObject res = null;
        String errCode = null;
        String errMsg = null;
        JSObject playStopped = null;

        synchronized (stateLock) {
            if (running) {
                call.reject("PocketSteth is already running.", "BUSY");
                return;
            }
            AudioDeviceInfo chosenOut = findBestMonitorOutputDevice();
            JSObject out = buildOutputInfo();
            boolean canMon = chosenOut != null && out.optBoolean("canMonitor", false);
            if ("live".equals(mode) && !canMon) {
                call.reject("Connect headphones before listening live.", "NO_HEADPHONES");
                return;
            }
            if (isRecord && !store.hasSufficientStorage()) {
                call.reject("Not enough free storage on this phone.", "STORAGE_FULL");
                return;
            }

            int chosenInId = 0;
            if (audioManager != null) {
                for (AudioDeviceInfo d : audioManager.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
                    if (d.getType() != AudioDeviceInfo.TYPE_BUILTIN_MIC) continue;
                    if (requestedInId > 0 && d.getId() == requestedInId) {
                        chosenInId = d.getId();
                        break;
                    }
                    if (chosenInId == 0) chosenInId = d.getId();
                }
            }

            boolean actualMonitor = wantMonitor && canMon;
            int outDevId = actualMonitor && chosenOut != null ? chosenOut.getId() : 0;

            playStopped = stopPlaybackLocked();
            requestAudioFocus();

            String wavPath = "";
            String recId = null;
            if (isRecord) {
                recId = store.newRecordingId();
                wavPath = store.wavFile(recId).getAbsolutePath();
            }

            int rc = nativeStart(isRecord, actualMonitor, chosenInId, outDevId, source, filter, steppedGain, wavPath);
            if (rc != 0) {
                abandonAudioFocus();
                errCode = "ENGINE";
                errMsg = "Audio engine failed to start (code " + rc + ").";
            } else {
                // Verify real input is a built-in mic and real output matches the pinned headphone device.
                int[] devs = nativeGetStreamDevices();
                AudioDeviceInfo realIn = (devs != null && devs.length > 0) ? findInputDeviceById(devs[0]) : null;
                boolean inIsBuiltin = (realIn != null && realIn.getType() == AudioDeviceInfo.TYPE_BUILTIN_MIC);
                if (!inIsBuiltin) {
                    nativeSetMuted(true);
                    nativeStop();
                    abandonAudioFocus();
                    errCode = "INPUT_UNAVAILABLE";
                    errMsg = "Built-in microphone is unavailable.";
                } else if (actualMonitor) {
                    AudioDeviceInfo realOut = (devs != null && devs.length > 1) ? findOutputDeviceById(devs[1]) : null;
                    boolean outIsSafe = (realOut != null && realOut.getId() == outDevId && isHeadphoneOutputDevice(realOut));
                    if (!outIsSafe) {
                        nativeSetMuted(true);
                        nativeStop();
                        abandonAudioFocus();
                        errCode = "NO_HEADPHONES";
                        errMsg = "Output did not route to the selected headphones.";
                    }
                }

                if (errCode == null) {
                    disableEffectsOnSession(nativeGetSessionId());
                    double[] info = nativeGetStartInfo();
                    double sampleRate = info != null && info.length > 0 ? info[0] : 48000.0;
                    double inLat = info != null && info.length > 1 ? info[1] : -1.0;
                    double outLat = info != null && info.length > 2 ? info[2] : -1.0;
                    double ioBufMs = info != null && info.length > 3 ? info[3] : 0.0;

                    activeRecordingId = recId;
                    activeInputName = formatInputName(realIn);
                    activeInputBuiltin = true;
                    pinnedOutDeviceId = actualMonitor ? outDevId : -1;
                    lastOutputSignature = out.optString("type", "none") + "|" + out.optString("name", "None") + "|" + out.optBoolean("canMonitor", false);
                    activeSampleRate = sampleRate > 0 ? sampleRate : 48000.0;
                    maxSeconds = reqMaxSeconds;
                    lastWatchdogFrames = 0L;
                    lastInputProgressMs = SystemClock.elapsedRealtime();
                    monitoring = actualMonitor;
                    running = true;
                    qualityTick = 0;
                    statsTick = 0;

                    if (isRecord && recId != null) {
                        JSObject metaIn = call.getObject("meta", new JSObject());
                        JSObject m = new JSObject();
                        m.put("id", recId);
                        m.put("createdAt", store.isoNow());
                        m.put("durationSec", 0.0);
                        m.put("sampleRate", Math.round(activeSampleRate));
                        m.put("bits", 24);
                        m.put("model", Build.MANUFACTURER + " " + Build.MODEL);
                        m.put("os", "Android " + Build.VERSION.RELEASE);
                        m.put("input", activeInputName);
                        m.put("source", source);
                        m.put("filter", filter);
                        m.put("gainDb", steppedGain);
                        m.put("site", metaIn.optString("site", ""));
                        m.put("posture", metaIn.optString("posture", ""));
                        m.put("sessionId", metaIn.optString("sessionId", ""));
                        m.put("quality", "checking");
                        m.put("clippedPct", 0.0);
                        m.put("appVersion", appVersion());
                        m.put("bytes", 44L);
                        currentMeta = m;
                        try {
                            store.saveMeta(recId, m);
                        } catch (Exception ignored) {
                        }
                    } else {
                        currentMeta = null;
                    }

                    // Unmute only after input and pinned headphone output are verified.
                    if (actualMonitor) {
                        nativeSetMuted(false);
                    }

                    setKeepScreenOn(true);
                    startEventLoop();

                    res = new JSObject();
                    res.put("running", true);
                    res.put("recordingId", recId == null ? JSObject.NULL : recId);
                    res.put("sampleRate", Math.round(activeSampleRate));
                    res.put("inputLatencyMs", nullableLatencyMs(inLat));
                    res.put("outputLatencyMs", nullableLatencyMs(outLat));
                    res.put("pipelineMs", computePipelineMs(actualMonitor, ioBufMs));
                    res.put("activeInput", activeInputName);
                    res.put("activeInputBuiltin", activeInputBuiltin);
                    res.put("monitoring", actualMonitor);
                }
            }
        }

        if (playStopped != null) notifyListeners("playback", playStopped);
        if (errCode != null) {
            call.reject(errMsg, errCode);
        } else {
            call.resolve(res);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        JSObject rec;
        synchronized (stateLock) {
            rec = stopLocked();
        }
        call.resolve(new JSObject().put("recording", rec == null ? JSObject.NULL : rec));
    }

    private JSObject stopLocked() {
        nativeSetMuted(true);
        if (!running) return null;
        running = false;
        monitoring = false;
        pinnedOutDeviceId = -1;
        if (eventTask != null) {
            eventTask.cancel(false);
            eventTask = null;
        }
        String summary = nativeStop();
        releaseEffects();
        abandonAudioFocus();
        setKeepScreenOn(false);

        JSObject result = null;
        if (currentMeta != null && activeRecordingId != null) {
            if (summary != null) {
                String[] parts = summary.split("\\|");
                if (parts.length >= 4) {
                    try { currentMeta.put("bytes", Long.parseLong(parts[0])); } catch (Exception ignored) {}
                    try { currentMeta.put("durationSec", Double.parseDouble(parts[1])); } catch (Exception ignored) {}
                    try { currentMeta.put("clippedPct", Double.parseDouble(parts[2])); } catch (Exception ignored) {}
                    currentMeta.put("quality", parts[3]);
                }
            }
            try {
                store.saveMeta(activeRecordingId, currentMeta);
            } catch (Exception ignored) {
            }
            result = currentMeta;
        }
        currentMeta = null;
        activeRecordingId = null;
        return result;
    }

    @PluginMethod
    public void setFilter(PluginCall call) {
        nativeSetFilter(call.getString("filter", "wide"));
        call.resolve();
    }

    @PluginMethod
    public void setGain(PluginCall call) {
        double raw = call.getDouble("gainDb", 0.0);
        double stepped = Math.round(Math.max(0.0, Math.min(60.0, raw)) / 6.0) * 6.0;
        nativeSetGain(stepped);
        call.resolve();
    }

    @PluginMethod
    public void listRecordings(PluginCall call) {
        String activeId;
        synchronized (stateLock) {
            activeId = activeRecordingId;
        }
        JSArray arr = new JSArray();
        for (JSObject rec : store.listRecordings(activeId)) {
            arr.put(rec);
        }
        call.resolve(new JSObject().put("recordings", arr));
    }

    @PluginMethod
    public void getTrace(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.reject("Missing recording id.", "ENGINE");
            return;
        }
        String filter = call.getString("filter", "raw");
        int points = call.getInt("points", 800);
        JSObject res = store.getTrace(id, filter, points);
        if (res == null) {
            call.reject("Recording not found.", "ENGINE");
            return;
        }
        call.resolve(res);
    }

    // Raw mono samples for on-device analysis (murmur check). Capped at 60 s so a
    // long bench recording can never flood the JS bridge. Int16 little-endian, base64.
    // Stored WAV is 24-bit mono with a 44-byte header (PocketStethStore).
    @PluginMethod
    public void getSamples(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.reject("Missing recording id.", "ENGINE");
            return;
        }
        File wav = store.wavFile(id);
        if (!wav.exists() || wav.length() <= 44) {
            call.reject("Recording not found.", "ENGINE");
            return;
        }
        try (FileInputStream fis = new FileInputStream(wav)) {
            byte[] header = new byte[44];
            if (fis.read(header) < 44) {
                call.reject("Recording not found.", "ENGINE");
                return;
            }
            int sampleRate = (header[24] & 0xff) | ((header[25] & 0xff) << 8)
                    | ((header[26] & 0xff) << 16) | ((header[27] & 0xff) << 24);
            if (sampleRate <= 0) sampleRate = 48000;
            int maxFrames = sampleRate * 60;
            long dataBytes = wav.length() - 44;
            int frames = (int) Math.min(maxFrames, dataBytes / 3);
            byte[] raw = new byte[frames * 3];
            int read = 0;
            while (read < raw.length) {
                int n = fis.read(raw, read, raw.length - read);
                if (n < 0) break;
                read += n;
            }
            frames = read / 3;
            byte[] pcm16 = new byte[frames * 2];
            for (int i = 0; i < frames; i++) {
                int v = (raw[i * 3] & 0xff) | ((raw[i * 3 + 1] & 0xff) << 8)
                        | ((raw[i * 3 + 2] & 0xff) << 16);
                if (v >= 0x800000) v -= 0x1000000;
                int s16 = v >> 8;
                pcm16[i * 2] = (byte) (s16 & 0xff);
                pcm16[i * 2 + 1] = (byte) ((s16 >> 8) & 0xff);
            }
            JSObject res = new JSObject();
            res.put("sampleRate", sampleRate);
            res.put("encoding", "int16-base64");
            res.put("durationSec", frames / (double) sampleRate);
            res.put("data", Base64.encodeToString(pcm16, Base64.NO_WRAP));
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Could not read recording.", "ENGINE");
        }
    }

    @PluginMethod
    public void play(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.reject("Missing recording id.", "ENGINE");
            return;
        }
        File wav = store.wavFile(id);
        if (!wav.exists()) {
            call.reject("Recording not found.", "ENGINE");
            return;
        }
        String filter = call.getString("filter", "raw");
        double gainDb = call.getDouble("gainDb", 0.0);
        double rate = call.getDouble("rate", 1.0);
        boolean loop = Boolean.TRUE.equals(call.getBoolean("loop", false));
        double fromSec = call.getDouble("fromSec", 0.0);

        JSObject prevStopped;
        String errMsg = null;
        synchronized (stateLock) {
            if (running) {
                call.reject("Stop recording or listening before playback.", "BUSY");
                return;
            }
            prevStopped = stopPlaybackLocked();
            requestAudioFocus();
            double[] openInfo = nativeOpenPlayback(wav.getAbsolutePath(), filter, gainDb, loop, fromSec);
            if (openInfo == null || openInfo.length < 2) {
                abandonAudioFocus();
                errMsg = "Playback failed to open recording.";
            } else {
                int sr = Math.max(8000, (int) Math.round(openInfo[0]));
                int minBuf = AudioTrack.getMinBufferSize(sr, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT);
                int bufBytes = Math.max(minBuf, 4096 * 4);
                try {
                    AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_UNKNOWN)
                        .build();
                    AudioFormat fmt = new AudioFormat.Builder()
                        .setSampleRate(sr)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                        .build();
                    AudioTrack track = new AudioTrack.Builder()
                        .setAudioAttributes(attrs)
                        .setAudioFormat(fmt)
                        .setTransferMode(AudioTrack.MODE_STREAM)
                        .setBufferSizeInBytes(bufBytes)
                        .build();
                    float speed = rate <= 0.75 ? 0.5f : 1.0f;
                    // Time-stretch AFTER filtering/gain at native sample rate, preserving pitch.
                    PlaybackParams pp = new PlaybackParams().setSpeed(speed).setPitch(1.0f);
                    track.setPlaybackParams(pp);
                    track.play();

                    playTrack = track;
                    playRecordingId = id;
                    playStopRequested = false;

                    final AudioTrack localTrack = track;
                    playThread = new Thread(() -> {
                        float[] chunk = new float[1024];
                        long total = 0;
                        while (!playStopRequested) {
                            int n = nativeReadPlaybackSamples(chunk, chunk.length);
                            if (n <= 0) break;
                            int written = 0;
                            while (written < n && !playStopRequested) {
                                int w = localTrack.write(chunk, written, n - written, AudioTrack.WRITE_BLOCKING);
                                if (w <= 0) break;
                                written += w;
                                total += w;
                            }
                        }
                        // Let the buffered tail play out; pollPlayback ends playback when this thread finishes.
                        long giveUp = SystemClock.elapsedRealtime() + 2000L;
                        while (!playStopRequested && SystemClock.elapsedRealtime() < giveUp
                            && (localTrack.getPlaybackHeadPosition() & 0xFFFFFFFFL) < total) {
                            SystemClock.sleep(10);
                        }
                    }, "PocketStethPlayback");
                    playThread.start();
                    playTask = scheduler.scheduleAtFixedRate(this::pollPlayback, 100, 100, TimeUnit.MILLISECONDS);
                } catch (Exception e) {
                    nativeStopPlayback();
                    abandonAudioFocus();
                    errMsg = "Playback failed to start: " + e.getMessage();
                }
            }
        }
        if (prevStopped != null) notifyListeners("playback", prevStopped);
        if (errMsg != null) {
            call.reject(errMsg, "ENGINE");
        } else {
            call.resolve();
        }
    }

    @PluginMethod
    public void stopPlayback(PluginCall call) {
        JSObject ev;
        synchronized (stateLock) {
            ev = stopPlaybackLocked();
        }
        if (ev != null) notifyListeners("playback", ev);
        call.resolve();
    }

    private JSObject stopPlaybackLocked() {
        playStopRequested = true;
        if (playTask != null) {
            playTask.cancel(false);
            playTask = null;
        }
        if (playTrack != null) {
            try { playTrack.pause(); } catch (Exception ignored) {}
            try { playTrack.flush(); } catch (Exception ignored) {}
            try { playTrack.stop(); } catch (Exception ignored) {}
        }
        if (playThread != null) {
            try { playThread.join(500); } catch (InterruptedException ignored) {}
            playThread = null;
        }
        if (playTrack != null) {
            try { playTrack.release(); } catch (Exception ignored) {}
            playTrack = null;
        }
        double[] st = nativeGetPlaybackState();
        double lastPos = (st != null && st.length > 0) ? st[0] : 0.0;
        nativeStopPlayback();
        if (!running) abandonAudioFocus();
        JSObject ev = null;
        if (playRecordingId != null) {
            ev = new JSObject();
            ev.put("id", playRecordingId);
            ev.put("positionSec", lastPos);
            ev.put("playing", false);
            playRecordingId = null;
        }
        return ev;
    }

    private void pollPlayback() {
        JSObject ev = null;
        synchronized (stateLock) {
            if (playRecordingId == null) return;
            double[] st = nativeGetPlaybackState();
            if (st == null || st.length < 3) return;
            boolean threadDead = (playThread == null || !playThread.isAlive());
            if (st[1] < 0.5 || threadDead) {
                ev = stopPlaybackLocked();
            } else {
                ev = new JSObject();
                ev.put("id", playRecordingId);
                ev.put("positionSec", st[0]);
                ev.put("playing", true);
            }
        }
        if (ev != null) notifyListeners("playback", ev);
    }

    @PluginMethod
    public void share(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.reject("Missing recording id.", "ENGINE");
            return;
        }
        String filter = call.getString("filter", "raw");
        try {
            File[] files = store.prepareShareFiles(id, filter);
            String authority = getContext().getPackageName() + ".fileprovider";
            ArrayList<Uri> uris = new ArrayList<>();
            for (File f : files) {
                uris.add(FileProvider.getUriForFile(getContext(), authority, f));
            }
            Intent share = new Intent(Intent.ACTION_SEND_MULTIPLE);
            share.setType("*/*");
            share.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
            share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(share, "Share recording");
            sharePendingCleanup = true;
            getActivity().runOnUiThread(() -> getActivity().startActivity(chooser));
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to share recording: " + e.getMessage(), "ENGINE");
        }
    }

    @PluginMethod
    public void deleteRecording(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.reject("Missing recording id.", "ENGINE");
            return;
        }
        if (!store.deleteRecording(id)) {
            call.reject("Failed to delete recording files.", "DELETE_FAILED");
            return;
        }
        call.resolve();
    }

    private void startEventLoop() {
        if (scheduler == null) return;
        eventTask = scheduler.scheduleAtFixedRate(this::drainEvents, 50, 50, TimeUnit.MILLISECONDS);
    }

    private void drainEvents() {
        List<JSObject> traces = new ArrayList<>();
        JSObject qualityEv = null;
        JSObject statsEv = null;
        String interruptReason = null;
        String interruptError = null;
        JSObject interruptRec = null;

        synchronized (stateLock) {
            if (!running) return;
            float[] packed;
            while ((packed = nativePopTraceBatch()) != null) {
                if (packed.length < 4) continue;
                int count = Math.round(packed[3]);
                if (packed.length < 4 + count * 2) continue;
                JSArray mins = new JSArray();
                JSArray maxs = new JSArray();
                for (int i = 0; i < count; i++) {
                    try {
                        mins.put((double) packed[4 + i]);
                        maxs.put((double) packed[4 + count + i]);
                    } catch (org.json.JSONException ignored) {
                        mins.put(0);
                        maxs.put(0);
                    }
                }
                JSObject ev = new JSObject();
                ev.put("t", (double) packed[0]);
                ev.put("rate", Math.round(packed[1]));
                ev.put("min", mins);
                ev.put("max", maxs);
                ev.put("rawPeak", (double) packed[2]);
                traces.add(ev);
            }

            double[] st = nativeGetStats();
            long framesTotal = (st != null && st.length > 9) ? Math.round(st[9]) : 0L;
            boolean streamErr = (st != null && st.length > 10 && st[10] > 0.5);
            boolean writeFailed = (st != null && st.length > 11 && st[11] > 0.5);

            if (writeFailed) {
                interruptReason = "other";
                interruptError = "STORAGE_FULL";
                interruptRec = stopLocked();
            } else if (streamErr) {
                interruptReason = "other";
                interruptRec = stopLocked();
            } else {
                long nowMs = SystemClock.elapsedRealtime();
                if (framesTotal > lastWatchdogFrames) {
                    lastWatchdogFrames = framesTotal;
                    lastInputProgressMs = nowMs;
                } else if ((nowMs - lastInputProgressMs) >= 1000L) {
                    interruptReason = "other";
                    interruptRec = stopLocked();
                }
            }

            if (interruptReason == null) {
                qualityTick++;
                if (qualityTick >= 10) {
                    qualityTick = 0;
                    String q = nativeComputeQuality();
                    String[] parts = q == null ? new String[]{"checking", "0"} : q.split("\\|");
                    qualityEv = new JSObject();
                    qualityEv.put("state", parts[0]);
                    try { qualityEv.put("score", Double.parseDouble(parts.length > 1 ? parts[1] : "0")); } catch (Exception e) { qualityEv.put("score", 0.0); }
                }

                double secs = framesTotal / Math.max(1.0, activeSampleRate);
                statsTick++;
                if (statsTick >= 20) {
                    statsTick = 0;
                    double inLat = (st != null && st.length > 6) ? st[6] : -1.0;
                    double outLat = (st != null && st.length > 7) ? st[7] : -1.0;
                    double ioBufMs = (st != null && st.length > 8) ? st[8] : 0.0;
                    double limRedDb = (st != null && st.length > 5) ? st[5] : 0.0;
                    statsEv = new JSObject();
                    statsEv.put("seconds", secs);
                    statsEv.put("underruns", st != null ? Math.round(st[0]) : 0);
                    statsEv.put("overruns", st != null ? Math.round(st[1]) : 0);
                    statsEv.put("ringFillMs", st != null ? st[2] : 0.0);
                    statsEv.put("delayDriftMs", st != null ? st[3] : 0.0);
                    statsEv.put("limiterHits", st != null ? Math.round(st[4]) : 0);
                    statsEv.put("limiting", limRedDb > 1.0);
                    statsEv.put("inputLatencyMs", nullableLatencyMs(inLat));
                    statsEv.put("outputLatencyMs", nullableLatencyMs(outLat));
                    statsEv.put("pipelineMs", computePipelineMs(monitoring, ioBufMs));
                    statsEv.put("activeInput", activeInputName);
                    statsEv.put("activeInputBuiltin", activeInputBuiltin);
                    statsEv.put("activeOutput", buildOutputInfo().optString("name", "None"));
                }

                if (maxSeconds > 0 && secs >= maxSeconds) {
                    interruptReason = "completed";
                    interruptRec = stopLocked();
                }
            }
        }

        for (JSObject tr : traces) notifyListeners("trace", tr);
        if (qualityEv != null) notifyListeners("quality", qualityEv);
        if (statsEv != null) notifyListeners("stats", statsEv);
        if (interruptReason != null) emitInterrupted(interruptReason, interruptRec, interruptError);
    }

    private void disableEffectsOnSession(int sessionId) {
        releaseEffects();
        if (sessionId <= 0) return;
        try {
            if (AutomaticGainControl.isAvailable()) {
                agc = AutomaticGainControl.create(sessionId);
                if (agc != null) agc.setEnabled(false);
            }
        } catch (Exception ignored) {}
        try {
            if (NoiseSuppressor.isAvailable()) {
                ns = NoiseSuppressor.create(sessionId);
                if (ns != null) ns.setEnabled(false);
            }
        } catch (Exception ignored) {}
        try {
            if (AcousticEchoCanceler.isAvailable()) {
                aec = AcousticEchoCanceler.create(sessionId);
                if (aec != null) aec.setEnabled(false);
            }
        } catch (Exception ignored) {}
    }

    private void releaseEffects() {
        if (agc != null) { try { agc.release(); } catch (Exception ignored) {} agc = null; }
        if (ns != null) { try { ns.release(); } catch (Exception ignored) {} ns = null; }
        if (aec != null) { try { aec.release(); } catch (Exception ignored) {} aec = null; }
    }

    private void requestAudioFocus() {
        if (audioManager == null) return;
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_UNKNOWN)
            .build();
        focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(attrs)
            .setOnAudioFocusChangeListener(focusListener)
            .build();
        audioManager.requestAudioFocus(focusRequest);
    }

    private void abandonAudioFocus() {
        if (audioManager != null && focusRequest != null) {
            audioManager.abandonAudioFocusRequest(focusRequest);
            focusRequest = null;
        }
    }

    private void setKeepScreenOn(boolean on) {
        Activity activity = getActivity();
        if (activity == null) return;
        activity.runOnUiThread(() -> {
            if (on) {
                activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } else {
                activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }
        });
    }
}
