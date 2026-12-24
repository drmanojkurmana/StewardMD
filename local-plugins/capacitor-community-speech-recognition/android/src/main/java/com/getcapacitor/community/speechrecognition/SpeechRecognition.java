package com.getcapacitor.community.speechrecognition;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognitionSupport;
import android.speech.RecognitionSupportCallback;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.locks.ReentrantLock;
import org.json.JSONArray;

@CapacitorPlugin(
    permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = SpeechRecognition.SPEECH_RECOGNITION) }
)
public class SpeechRecognition extends Plugin implements Constants {

    public static final String TAG = "SpeechRecognition";
    private static final String LISTENING_EVENT = "listeningState";
    static final String SPEECH_RECOGNITION = "speechRecognition";

    private Receiver languageReceiver;
    private SpeechRecognizer speechRecognizer;

    private final ReentrantLock lock = new ReentrantLock();
    private boolean listening = false;

    private JSONArray previousPartialResults = new JSONArray();

    // ---- Continuous dictation (MaiK Scribe) --------------------------------
    // Android's SpeechRecognizer is a single-utterance engine: it fires
    // onEndOfSpeech/onResults/onError the moment it detects a pause and would
    // otherwise end the session after ~1s. For streaming (partialResults=true)
    // we keep the session alive by re-arming the recognizer on each endpoint,
    // accumulating text across utterances, and only finalizing when the JS
    // side explicitly calls stop().
    private boolean commandMode = false;
    private boolean streaming = false; // true while a continuous dictation is active
    private boolean userStopped = false; // set by stop(): suppress further auto-restarts
    private Intent activeIntent = null; // recognizer config, reused on every restart
    private PluginCall streamCall = null; // the resolved start() call (events flow to it)
    private final StringBuilder accumulated = new StringBuilder(); // finalized text so far
    private String lastEmitted = ""; // dedupe repeated partial emissions
    private SpeechRecognitionListener currentListener = null; // stale-callback guard

    // ---- On-device recognition (StewardMD Edge A1.2, opt-in per start() call) ----------------
    // Android's default SpeechRecognizer may send audio to Google's servers. start({onDevice}) asks
    // for the on-device recognizer instead: "off" (default, unchanged behaviour), "prefer" (on-device
    // when the phone has it, else the default recognizer), "require" (on-device or a clear
    // ON_DEVICE_UNAVAILABLE rejection, never the cloud). The mode that actually runs is reported in a
    // "recognitionMode" event {onDevice, how, reason} so the app can label it truthfully.
    private String onDeviceMode = "off";
    private boolean onDeviceActive = false;
    private String modeReason = "";
    // An on-device session reports its mode once the recognizer is ready, not at start(): the
    // on-device model may lack the language and fail first, and the label must not say "On-device"
    // for a session that never ran on the device.
    private boolean modePending = false;

    @Override
    public void load() {
        super.load();
        bridge
            .getWebView()
            .post(() -> {
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(bridge.getActivity());
                SpeechRecognitionListener listener = new SpeechRecognitionListener();
                speechRecognizer.setRecognitionListener(listener);
                Logger.info(getLogTag(), "Instantiated SpeechRecognizer in load()");
            });
    }

    @PluginMethod
    public void available(PluginCall call) {
        Logger.info(getLogTag(), "Called for available(): " + isSpeechRecognitionAvailable());
        boolean onDev = onDeviceSupported();
        JSObject result = new JSObject();
        result.put("available", isSpeechRecognitionAvailable() || onDev);
        result.put("commandFinal", true);
        result.put("onDevice", onDev);
        result.put("onDeviceHow", onDev ? "createOnDeviceSpeechRecognizer" : (Build.VERSION.SDK_INT < 31 ? "needs Android 12" : "not installed on this phone"));
        String lang = call.getString("language", null);
        if (!onDev || lang == null || lang.isEmpty() || Build.VERSION.SDK_INT < 33) {
            call.resolve(result);
            return;
        }
        checkLanguage(lang, result, call);
    }

    /**
     * API 33+: ask the on-device recognizer about THIS language. isOnDeviceRecognitionAvailable() only
     * says the service exists, so a language without an installed model used to read onDevice:true.
     * Adds onDeviceLanguage: "installed" | "downloading" | "downloadable" | "no" ("unknown" when the
     * check fails, which keeps the service-level answer).
     */
    private void checkLanguage(String lang, JSObject result, PluginCall call) {
        final AtomicBoolean done = new AtomicBoolean(false);
        final SpeechRecognizer[] sr = { null };
        final Handler main = new Handler(Looper.getMainLooper());
        final java.util.function.BiConsumer<RecognitionSupport, String> finish = (support, why) -> {
            if (!done.compareAndSet(false, true)) return;
            try { if (sr[0] != null) sr[0].destroy(); } catch (Throwable ignored) {}
            if (support == null) {
                result.put("onDeviceLanguage", "unknown");
                result.put("onDeviceCheck", why);
            } else {
                String st = languageStatus(lang, support);
                result.put("onDeviceLanguage", st);
                result.put("onDevice", "installed".equals(st));
                if (!"installed".equals(st)) {
                    result.put("onDeviceHow", "downloadable".equals(st) ? "on-device model for " + lang + " not installed"
                        : "downloading".equals(st) ? "on-device model for " + lang + " is downloading"
                        : lang + " not supported on-device");
                }
            }
            call.resolve(result);
        };
        main.post(() -> {
            try {
                sr[0] = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
                sr[0].checkRecognitionSupport(intent, getContext().getMainExecutor(), new RecognitionSupportCallback() {
                    @Override
                    public void onSupportResult(RecognitionSupport support) { finish.accept(support, ""); }
                    @Override
                    public void onError(int error) { finish.accept(null, "error " + error); }
                });
                main.postDelayed(() -> finish.accept(null, "timeout"), 3000);
            } catch (Throwable t) {
                finish.accept(null, String.valueOf(t.getMessage()));
            }
        });
    }

    /** Exact tag first ("en-IN"); a bare language ("hi") matches any region of it. */
    static String languageStatus(String lang, RecognitionSupport s) {
        if (matches(lang, s.getInstalledOnDeviceLanguages())) return "installed";
        if (matches(lang, s.getPendingOnDeviceLanguages())) return "downloading";
        if (matches(lang, s.getSupportedOnDeviceLanguages())) return "downloadable";
        return "no";
    }

    static boolean matches(String lang, List<String> tags) {
        if (tags == null) return false;
        String want = lang.replace('_', '-').toLowerCase(Locale.ROOT);
        boolean bare = want.indexOf('-') < 0;
        for (String t : tags) {
            String have = String.valueOf(t).replace('_', '-').toLowerCase(Locale.ROOT);
            if (have.equals(want) || (bare && have.startsWith(want + "-"))) return true;
        }
        return false;
    }

    /** True when this phone can recognise speech without sending audio off the device (API 31+). */
    private boolean onDeviceSupported() {
        if (Build.VERSION.SDK_INT < 31) return false;
        try {
            return SpeechRecognizer.isOnDeviceRecognitionAvailable(bridge.getContext());
        } catch (Throwable t) {
            return false;
        }
    }

    private SpeechRecognizer newRecognizer() {
        if (onDeviceActive && Build.VERSION.SDK_INT >= 31) {
            return SpeechRecognizer.createOnDeviceSpeechRecognizer(bridge.getActivity());
        }
        return SpeechRecognizer.createSpeechRecognizer(bridge.getActivity());
    }

    private void emitMode() {
        JSObject m = new JSObject();
        m.put("onDevice", onDeviceActive);
        m.put("how", onDeviceActive ? "createOnDeviceSpeechRecognizer" : "device speech service (may use Google servers)");
        m.put("reason", modeReason);
        notifyListeners("recognitionMode", m);
    }

    @PluginMethod
    public void start(PluginCall call) {
        String mode = call.getString("onDevice", "off");
        if (!"prefer".equals(mode) && !"require".equals(mode)) mode = "off";
        boolean onDev = !"off".equals(mode) && onDeviceSupported();
        if ("require".equals(mode) && (!onDev || call.getBoolean("popup", false))) {
            call.reject("On-device speech recognition is not available on this phone.", "ON_DEVICE_UNAVAILABLE");
            return;
        }
        if (!onDev && !isSpeechRecognitionAvailable()) {
            call.unavailable(NOT_AVAILABLE);
            return;
        }
        this.onDeviceMode = mode;
        this.onDeviceActive = onDev && !call.getBoolean("popup", false);
        this.modeReason = this.onDeviceActive ? "" : ("off".equals(mode) ? "not requested" : "not available on this phone");
        this.modePending = false;

        if (getPermissionState(SPEECH_RECOGNITION) != PermissionState.GRANTED) {
            call.reject(MISSING_PERMISSION);
            return;
        }

        String language = call.getString("language", Locale.getDefault().toString());
        int maxResults = call.getInt("maxResults", MAX_RESULTS);
        String prompt = call.getString("prompt", null);
        boolean partialResults = call.getBoolean("partialResults", false);
        boolean popup = call.getBoolean("popup", false);
        beginListening(language, maxResults, prompt, partialResults, popup, call);
    }

    @PluginMethod
    public void stop(final PluginCall call) {
        try {
            stopListening();
        } catch (Exception ex) {
            call.reject(ex.getLocalizedMessage());
        }
    }

    @PluginMethod
    public void getSupportedLanguages(PluginCall call) {
        if (languageReceiver == null) {
            languageReceiver = new Receiver(call);
        }

        List<String> supportedLanguages = languageReceiver.getSupportedLanguages();
        if (supportedLanguages != null) {
            JSONArray languages = new JSONArray(supportedLanguages);
            call.resolve(new JSObject().put("languages", languages));
            return;
        }

        Intent detailsIntent = new Intent(RecognizerIntent.ACTION_GET_LANGUAGE_DETAILS);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            detailsIntent.setPackage("com.google.android.googlequicksearchbox");
        }
        bridge.getActivity().sendOrderedBroadcast(detailsIntent, null, languageReceiver, null, Activity.RESULT_OK, null, null);
    }

    @PluginMethod
    public void isListening(PluginCall call) {
        call.resolve(new JSObject().put("listening", SpeechRecognition.this.listening));
    }

    @ActivityCallback
    private void listeningResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }

        int resultCode = result.getResultCode();
        if (resultCode == Activity.RESULT_OK) {
            try {
                ArrayList<String> matchesList = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                JSObject resultObj = new JSObject();
                resultObj.put("matches", new JSArray(matchesList));
                call.resolve(resultObj);
            } catch (Exception ex) {
                call.reject(ex.getMessage());
            }
        } else {
            call.reject(Integer.toString(resultCode));
        }

        SpeechRecognition.this.lock.lock();
        SpeechRecognition.this.listening(false);
        SpeechRecognition.this.lock.unlock();
    }

    private boolean isSpeechRecognitionAvailable() {
        return SpeechRecognizer.isRecognitionAvailable(bridge.getContext());
    }

    private void listening(boolean value) {
        this.listening = value;
    }

    private void beginListening(
        String language,
        int maxResults,
        String prompt,
        final boolean partialResults,
        boolean showPopup,
        PluginCall call
    ) {
        Logger.info(getLogTag(), "Beginning to listen for audible speech");

        final Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, maxResults);
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, bridge.getActivity().getPackageName());
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, partialResults);
        JSArray hints = call.getArray("commandHints");
        this.commandMode = hints != null && hints.length() > 0 && partialResults;
        if (commandMode) {
            if (Build.VERSION.SDK_INT >= 33) {
                ArrayList<String> words = new ArrayList<>();
                for (int i = 0; i < hints.length(); i++) words.add(hints.optString(i));
                intent.putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, words);
            }
        } else {
            intent.putExtra("android.speech.extra.DICTATION_MODE", partialResults);
            // Added to prevent early timeout
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 5000L);
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2000L);
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2000L);
        }

        if (prompt != null) {
            intent.putExtra(RecognizerIntent.EXTRA_PROMPT, prompt);
        }
        // A hint only (the service may ignore it), so it never counts as on-device in emitMode().
        if (!"off".equals(this.onDeviceMode)) {
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        }
        if (this.onDeviceActive && !showPopup) this.modePending = true;   // reported from onReadyForSpeech
        else emitMode();

        if (showPopup) {
            startActivityForResult(call, intent, "listeningResult");
        } else {
            // Start (or, in streaming mode, keep alive) a recognizer session.
            this.streaming = partialResults;
            this.userStopped = false;
            this.activeIntent = intent;
            this.streamCall = call;
            this.accumulated.setLength(0);
            this.lastEmitted = "";
            this.previousPartialResults = new JSONArray();
            startRecognizer(call, partialResults);
            if (partialResults) {
                // Streaming: results arrive via the partialResults/listeningState
                // events, so resolve start() immediately (see native-bridge.js).
                call.resolve();
            }
        }
    }

    // (Re)creates the recognizer and begins listening with activeIntent. Called
    // on the initial start and on every auto-restart between utterances.
    private void startRecognizer(final PluginCall call, final boolean partialResults) {
        bridge
            .getWebView()
            .post(() -> {
                try {
                    SpeechRecognition.this.lock.lock();

                    if (speechRecognizer != null) {
                        speechRecognizer.cancel();
                        speechRecognizer.destroy();
                        speechRecognizer = null;
                    }

                    speechRecognizer = newRecognizer();
                    SpeechRecognitionListener listener = new SpeechRecognitionListener();
                    listener.setCall(call);
                    listener.setPartialResults(partialResults);
                    // Mark this listener active; callbacks from any prior (now
                    // destroyed) recognizer are ignored via isActive().
                    SpeechRecognition.this.currentListener = listener;
                    speechRecognizer.setRecognitionListener(listener);
                    speechRecognizer.startListening(SpeechRecognition.this.activeIntent);
                    SpeechRecognition.this.listening(true);
                } catch (Exception ex) {
                    Logger.error(getLogTag(), "startRecognizer failed: " + ex.getMessage(), ex);
                    if (!SpeechRecognition.this.streaming && call != null) {
                        call.reject(ex.getMessage());
                    }
                } finally {
                    SpeechRecognition.this.lock.unlock();
                }
            });
    }

    // Re-arm the recognizer after an utterance endpoint so continuous dictation
    // survives natural pauses. No-op once the user has stopped.
    private void scheduleRestart() {
        scheduleRestart(60);
    }

    // delayMs lets error-driven restarts back off (let the service settle / avoid a
    // RECOGNIZER_BUSY spin) while seamless end-of-utterance restarts stay snappy.
    private void scheduleRestart(long delayMs) {
        if (userStopped || activeIntent == null) return;
        bridge
            .getWebView()
            .postDelayed(
                () -> {
                    if (userStopped) return;
                    startRecognizer(streamCall, true);
                },
                delayMs
            );
    }

    private void emitStopped() {
        JSObject ret = new JSObject();
        ret.put("status", "stopped");
        notifyListeners(LISTENING_EVENT, ret);
    }

    // Emit the FULL running transcript (finalized utterances + the live partial)
    // as matches[0]; native-bridge.js keeps this as `last` for onPartial/onFinal.
    private void emitTranscript(String current) {
        String full = accumulated.toString();
        if (current != null && !current.isEmpty()) {
            full = full.isEmpty() ? current : full + " " + current;
        }
        if (full.isEmpty() || full.equals(lastEmitted)) return;
        lastEmitted = full;
        ArrayList<String> one = new ArrayList<>();
        one.add(full);
        JSObject ret = new JSObject();
        ret.put("matches", new JSArray(one));
        notifyListeners("partialResults", ret);
    }

    private void stopListening() {
        bridge
            .getWebView()
            .post(() -> {
                try {
                    SpeechRecognition.this.lock.lock();
                    SpeechRecognition.this.userStopped = true;
                    if (SpeechRecognition.this.listening && speechRecognizer != null) {
                        speechRecognizer.stopListening();
                        SpeechRecognition.this.listening(false);
                    }
                    if (SpeechRecognition.this.streaming) {
                        // Finalize the dictation for the JS side. A trailing
                        // onResults (if any) will refresh `last` before the JS
                        // 450ms finish timer fires; duplicate "stopped" is safe.
                        SpeechRecognition.this.emitStopped();
                    }
                } catch (Exception ex) {
                    Logger.error(getLogTag(), "stopListening failed: " + ex.getMessage(), ex);
                } finally {
                    SpeechRecognition.this.lock.unlock();
                }
            });
    }

    private class SpeechRecognitionListener implements RecognitionListener {

        private PluginCall call;
        private boolean partialResults;

        public void setCall(PluginCall call) {
            this.call = call;
        }

        public void setPartialResults(boolean partialResults) {
            this.partialResults = partialResults;
        }

        // Ignore callbacks from a recognizer we've already replaced during a
        // restart — only the newest listener drives state.
        private boolean isActive() {
            return SpeechRecognition.this.currentListener == this;
        }

        @Override
        public void onReadyForSpeech(Bundle params) {
            if (!isActive() || !SpeechRecognition.this.modePending) return;
            SpeechRecognition.this.modePending = false;
            SpeechRecognition.this.emitMode();
        }

        @Override
        public void onBeginningOfSpeech() {
            if (!isActive()) return;
            // Notify listeners that recording has started (ignored by JS; harmless
            // to re-emit on each restarted utterance).
            JSObject ret = new JSObject();
            ret.put("status", "started");
            SpeechRecognition.this.notifyListeners(LISTENING_EVENT, ret);
        }

        @Override
        public void onRmsChanged(float rmsdB) {}

        @Override
        public void onBufferReceived(byte[] buffer) {}

        @Override
        public void onEndOfSpeech() {
            if (!isActive()) return;
            // Streaming: do NOT end the session here — the recognizer endpoints on
            // every pause. onResults/onError decides whether to re-arm or finalize.
            if (SpeechRecognition.this.streaming) return;

            SpeechRecognition.this.listening(false);
            JSObject ret = new JSObject();
            ret.put("status", "stopped");
            SpeechRecognition.this.notifyListeners(LISTENING_EVENT, ret);
        }

        @Override
        public void onError(int error) {
            if (!isActive()) return;
            String errorMssg = getErrorText(error);
            Logger.error("Speech Recognition Error: " + errorMssg + " (Code: " + error + ")", null);

            if (SpeechRecognition.this.streaming) {
                if (SpeechRecognition.this.userStopped) {
                    // User asked to stop — finalize with whatever was accumulated.
                    SpeechRecognition.this.listening(false);
                    SpeechRecognition.this.emitStopped();
                    return;
                }
                // The dictation must keep running until the user taps stop. Only a
                // genuinely fatal condition ends it; everything else (silence,
                // busy, server-disconnected, network, client, audio glitches) is
                // transient — re-arm and carry on.
                // The on-device model may lack the language (Android 12+ codes 12/13). "prefer" falls
                // back to the default recognizer and SAYS so; "require" ends with a reason, never cloud.
                boolean langGone = error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED || error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE;
                if (langGone && SpeechRecognition.this.onDeviceActive) {
                    SpeechRecognition.this.modePending = false;
                    if ("prefer".equals(SpeechRecognition.this.onDeviceMode) && isSpeechRecognitionAvailable()) {
                        SpeechRecognition.this.onDeviceActive = false;
                        SpeechRecognition.this.modeReason = "language not available on-device";
                        SpeechRecognition.this.emitMode();
                        SpeechRecognition.this.scheduleRestart(300);
                        return;
                    }
                    SpeechRecognition.this.listening(false);
                    JSObject st = new JSObject();
                    st.put("status", "stopped");
                    st.put("error", "ON_DEVICE_LANGUAGE_UNAVAILABLE");
                    SpeechRecognition.this.notifyListeners(LISTENING_EVENT, st);
                    return;
                }
                boolean fatal =
                    error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ||
                    error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED ||
                    error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE;
                if (fatal) {
                    SpeechRecognition.this.listening(false);
                    SpeechRecognition.this.emitStopped();
                    return;
                }
                boolean silence = error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
                // Silence = a natural pause: restart snappily. Real errors: back off a
                // little so the recognition service can settle before we retry.
                SpeechRecognition.this.scheduleRestart(silence ? 60 : 300);
                return;
            }

            SpeechRecognition.this.stopListening();
            if (this.call != null) {
                call.reject(errorMssg);
            }
        }

        @Override
        public void onResults(Bundle results) {
            if (!isActive()) return;
            ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);

            if (SpeechRecognition.this.streaming) {
                String finalText = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
                if (finalText != null && !finalText.isEmpty()) {
                    if (commandMode) {
                        JSObject event = new JSObject();
                        event.put("commandFinal", true);
                        event.put("matches", new JSArray(matches));
                        SpeechRecognition.this.notifyListeners("partialResults", event);
                    } else {
                        if (SpeechRecognition.this.accumulated.length() > 0) {
                            SpeechRecognition.this.accumulated.append(" ");
                        }
                        SpeechRecognition.this.accumulated.append(finalText);
                    }
                }
                if (!commandMode) SpeechRecognition.this.emitTranscript("");
                if (SpeechRecognition.this.userStopped) {
                    SpeechRecognition.this.emitStopped();
                } else {
                    SpeechRecognition.this.scheduleRestart();
                }
                return;
            }

            try {
                JSArray jsArray = new JSArray(matches);
                if (this.call != null) {
                    this.call.resolve(new JSObject().put("status", "success").put("matches", jsArray));
                }
            } catch (Exception ex) {
                if (this.call != null) {
                    this.call.resolve(new JSObject().put("status", "error").put("message", ex.getMessage()));
                }
            }
        }

        @Override
        public void onPartialResults(Bundle partialResults) {
            if (!isActive()) return;
            ArrayList<String> matches = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (matches == null || matches.isEmpty()) return;

            if (SpeechRecognition.this.streaming) {
                // Emit finalized text + this segment's live partial as one transcript.
                if (!commandMode) SpeechRecognition.this.emitTranscript(matches.get(0));
                return;
            }

            JSArray matchesJSON = new JSArray(matches);
            try {
                if (!previousPartialResults.equals(matchesJSON)) {
                    previousPartialResults = matchesJSON;
                    JSObject ret = new JSObject();
                    ret.put("matches", previousPartialResults);
                    notifyListeners("partialResults", ret);
                }
            } catch (Exception ex) {}
        }

        @Override
        public void onEvent(int eventType, Bundle params) {}
    }

    private String getErrorText(int errorCode) {
        String message;
        switch (errorCode) {
            case SpeechRecognizer.ERROR_AUDIO:
                message = "Audio recording error";
                break;
            case SpeechRecognizer.ERROR_CLIENT:
                message = "Client side error";
                break;
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                message = "Insufficient permissions";
                break;
            case SpeechRecognizer.ERROR_NETWORK:
                message = "Network error";
                break;
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                message = "Network timeout";
                break;
            case SpeechRecognizer.ERROR_NO_MATCH:
                message = "No match";
                break;
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                message = "RecognitionService busy";
                break;
            case SpeechRecognizer.ERROR_SERVER:
                message = "error from server";
                break;
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                message = "No speech input";
                break;
            default:
                message = "Didn't understand, please try again.";
                break;
        }
        return message;
    }
}
