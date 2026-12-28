package in.stewardmd.app;

import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.view.animation.DecelerateInterpolator;
import android.widget.ImageView;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.community.speechrecognition.SpeechRecognition;
import in.stewardmd.captureguard.CaptureGuardPlugin;
import in.stewardmd.iap.IapPlugin;
import in.stewardmd.maikbook.MaikBookPlugin;
import in.stewardmd.prepsound.PrepSoundPlugin;
import in.stewardmd.whisper.WhisperPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SafePushNotificationsPlugin.class);
        registerPlugin(SafeFirebaseAuthenticationPlugin.class);
        registerPlugin(SpeechRecognition.class);
        registerPlugin(AppOrientationPlugin.class);
        registerPlugin(ConnectBrowserPlugin.class);
        registerPlugin(FundxDepthPlugin.class);
        // Built (native whisper.cpp JNI, gradle-wired), never registered - which is the whole
        // reason voice.js's whisperAvailable() gate has been silently false on every Android
        // device: Capacitor.Plugins.Whisper never existed. Owner decision 2026-08-14 (see
        // local-plugins/capacitor-whisper/package.json) is on-device Whisper as the production
        // ASR target on Android too, matching iOS.
        registerPlugin(WhisperPlugin.class);
        registerPlugin(NfcPlugin.class);
        // Lesson-image capture guard (FLAG_SECURE while a realistic lesson image is on screen).
        // Registered explicitly like Whisper so it exists even if capacitor.plugins.json is stale.
        registerPlugin(CaptureGuardPlugin.class);
        // Google Play Billing (ResearchMD plans); iap.js keeps it off unless smd_play_billing is on.
        registerPlugin(IapPlugin.class);
        // PrepNucleus Sound: background ambient service + Keystore secure storage.
        // Registered explicitly like CaptureGuard so it exists even if capacitor.plugins.json is stale.
        registerPlugin(PrepSoundPlugin.class);
        // MaiK offline book search in Rust (same core as iOS): the guideline book built in the WebView could run the phone out
        // of memory. Registered explicitly so it exists even if capacitor.plugins.json is stale.
        registerPlugin(MaikBookPlugin.class);
        // App-local power state (Battery Saver) + system haptics for the web layer (Premium-Feel
        // plan, owner decisions 2026-10-03).
        registerPlugin(SmdDevicePlugin.class);
        // PrepNucleus Focus app blocking (usage access + guard service), same JS surface as the iOS Screen Time plugin.
        registerPlugin(SmdFocusPlugin.class);
        super.onCreate(savedInstanceState);
        // Launch chain follows the system light/dark mode (owner decision 2026-10-03). The WebView
        // defaults to white and shows that until the HTML paints, which would flash white between
        // the dark system splash and the dark boot splash. capacitor.config.json no longer sets
        // android.backgroundColor, so this is the only color applied.
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(getColor(R.color.launch_background));
        }
        // Owner 2026-12-23: empty screen first, logo forms in the web splash. No native formed-logo overlay.
        // Patient privacy in recents (owner decision 2026-10-03): the app switcher thumbnail would
        // show the ward list or a note in full. API 33+ shows a placeholder card instead. Unlike FLAG_SECURE
        // this does not block the user's own screenshots, which is intended; the capture guard's
        // FLAG_SECURE path for lesson images is separate and unchanged.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            setRecentsScreenshotEnabled(false);
        }
        setupSafeAreaInsets();
        setupRenderProcessRecovery();
    }

    // Launch logo (owner 2026-12-07: "logo showing up on screen immediately on click"). The system splash shows the
    // logo centred from the tap (styles.xml launch_logo_splash); after it goes, the WebView stays blank for about 2 s
    // while Chromium starts. This view keeps the same logo over the WebView: it starts centred, where the system splash
    // left it, glides up to where the web boot splash draws its logo (107dp, 64.8dp above the WebView's centre), and is
    // removed when the web splash has painted that logo (SmdDevice.launchLogo({up: false})). setBootSplash({up: false})
    // and an 8 s timer also remove it, so it can never stay stuck. iOS twin: MainViewController.showLaunchLogo.
    private ImageView launchLogo;

    private void showLaunchLogo() {
        if (launchLogo != null || getBridge() == null) return;
        final WebView web = getBridge().getWebView();
        if (web == null) return;
        ViewParent parent = web.getParent();
        if (!(parent instanceof ViewGroup)) return;
        final float density = getResources().getDisplayMetrics().density;
        final int size = Math.round(107 * density);
        final float lift = 64.8f * density;
        final ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.launch_logo);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        logo.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        logo.setClickable(false);
        logo.setVisibility(View.INVISIBLE);   // until placed
        ((ViewGroup) parent).addView(logo, new ViewGroup.LayoutParams(size, size));
        logo.bringToFront();
        launchLogo = logo;
        final boolean[] placed = { false };
        web.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            @Override
            public void onLayoutChange(View v, int l, int t, int r, int b, int ol, int ot, int or, int ob) {
                if (launchLogo != logo) { web.removeOnLayoutChangeListener(this); return; }
                if (r - l <= 0 || b - t <= 0) return;
                float x = l + (r - l - size) / 2f;
                float centred = t + (b - t - size) / 2f;
                logo.setX(x);
                if (!placed[0]) {
                    placed[0] = true;
                    logo.setY(centred);
                    logo.setVisibility(View.VISIBLE);
                    logo.animate().y(centred - lift).setDuration(320).setInterpolator(new DecelerateInterpolator(1.6f)).start();
                } else {
                    logo.animate().cancel();
                    logo.setY(centred - lift);
                }
            }
        });
        web.requestLayout();
        logo.postDelayed(this::hideLaunchLogo, 8000);
    }

    void hideLaunchLogo() {
        runOnUiThread(() -> {
            ImageView logo = launchLogo;
            if (logo == null) return;
            launchLogo = null;
            logo.animate().cancel();
            ViewParent parent = logo.getParent();
            if (parent instanceof ViewGroup) ((ViewGroup) parent).removeView(logo);
        });
    }

    // Android reclaims the WebView RENDER process under memory pressure or after a long background.
    // If onRenderProcessGone is not overridden (or returns false), the framework CRASHES THE APP -
    // which shows up as the app "crashing"/going blank when reopened. We return true (we handled it)
    // and recreate the activity so the WebView + home reload cleanly instead of dying. Delegates all
    // normal navigation to Capacitor's BridgeWebViewClient. No effect on iOS/web.
    private void setupRenderProcessRecovery() {
        if (getBridge() == null) return;
        final WebView webView = getBridge().getWebView();
        if (webView == null) return;
        final Bridge bridge = getBridge();
        webView.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                boolean didCrash = detail != null && detail.didCrash();
                Log.w("StewardMD", "WebView render process gone (didCrash=" + didCrash + "); recovering by recreating the activity");
                try {
                    if (!isFinishing() && !isDestroyed()) {
                        runOnUiThread(() -> { try { recreate(); } catch (Exception e) { Log.e("StewardMD", "recreate failed", e); } });
                    }
                } catch (Exception e) {
                    Log.e("StewardMD", "render recovery failed", e);
                }
                return true;   // handled - prevents the framework from crashing the app
            }
        });
    }

    // Android 15+ (targetSdk 35+) forces edge-to-edge: the app draws BEHIND the status /
    // navigation bars. Chromium's env(safe-area-inset-*) only reflects the display cutout, NOT the
    // system bars, so headers collide with the status bar. Read the real system-bar + cutout insets
    // and publish them to the WebView as CSS variables (--sai-*, in CSS px) that the styles consume
    // as `var(--sai-top, env(safe-area-inset-top, 0px))`. Keeps the UI edge-to-edge (full-bleed
    // camera) while padding the chrome correctly. Re-applies on rotation / inset changes. No effect
    // on iOS/web, where the var is unset and env() is used.
    private void setupSafeAreaInsets() {
        if (getBridge() == null) return;
        final WebView webView = getBridge().getWebView();
        if (webView == null) return;
        final View root = getWindow().getDecorView();
        final float density = getResources().getDisplayMetrics().density;
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            final int top = Math.round(bars.top / density);
            final int right = Math.round(bars.right / density);
            final int bottom = Math.round(bars.bottom / density);
            final int left = Math.round(bars.left / density);
            final String js = "(function(){try{var s=document.documentElement.style;"
                + "s.setProperty('--sai-top','" + top + "px');"
                + "s.setProperty('--sai-right','" + right + "px');"
                + "s.setProperty('--sai-bottom','" + bottom + "px');"
                + "s.setProperty('--sai-left','" + left + "px');}catch(e){}})();";
            webView.post(() -> webView.evaluateJavascript(js, null));
            return insets;   // do NOT consume — keep edge-to-edge; CSS applies the padding
        });
        ViewCompat.requestApplyInsets(root);
    }
}
