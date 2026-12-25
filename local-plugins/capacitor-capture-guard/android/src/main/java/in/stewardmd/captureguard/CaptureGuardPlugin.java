package in.stewardmd.captureguard;

import android.app.Activity;
import android.os.Build;
import android.view.WindowManager;
import java.util.concurrent.Executors;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Screen-capture guard for StewardMD's realistic lesson images (Android).
 *
 * setSecure({secure}) sets or clears WindowManager.LayoutParams.FLAG_SECURE on the activity
 * window, so screenshots and recordings show black only while a realistic lesson image is on
 * screen; capture-guard.js turns it off again as soon as none is, so the rest of the app stays
 * screenshot-able. The state is re-applied on activity start in case the window was recreated.
 *
 * Daily allowance (owner 2026-12-23): 20 screenshots/day in PrepNucleus, 10/day in other
 * modules, admin-granted permission can raise/remove it. capture-guard.js keeps FLAG_SECURE
 * OFF while allowance remains and turns it ON once used up. Android 14+ ScreenCaptureCallback
 * reports each allowed screenshot as a `screenshot` event so JS can count it (it is not invoked
 * while FLAG_SECURE is set, which is exactly the blocked state). Older Android cannot report;
 * JS then relies on server counts synced at open. Exposed as `Capacitor.Plugins.CaptureGuard`.
 */
@CapacitorPlugin(name = "CaptureGuard")
public class CaptureGuardPlugin extends Plugin {

    private volatile boolean secure = false;
    private Activity.ScreenCaptureCallback captureCallback;

    @PluginMethod
    public void getState(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("captured", false);
        ret.put("secure", secure);
        ret.put("platform", "android");
        call.resolve(ret);
    }

    @PluginMethod
    public void setSecure(PluginCall call) {
        secure = Boolean.TRUE.equals(call.getBoolean("secure", false));
        applySecure();
        JSObject ret = new JSObject();
        ret.put("applied", true);
        ret.put("secure", secure);
        call.resolve(ret);
    }

    @Override
    protected void handleOnStart() {
        super.handleOnStart();
        if (secure) applySecure();
        registerCaptureCallback();
    }

    @Override
    protected void handleOnStop() {
        unregisterCaptureCallback();
        super.handleOnStop();
    }

    private void registerCaptureCallback() {
        if (Build.VERSION.SDK_INT < 34 || captureCallback != null) return;
        final Activity activity = getActivity();
        if (activity == null) return;
        captureCallback = () -> notifyListeners("screenshot", new JSObject());
        try {
            activity.registerScreenCaptureCallback(Executors.newSingleThreadExecutor(), captureCallback);
        } catch (Exception e) {
            captureCallback = null;
        }
    }

    private void unregisterCaptureCallback() {
        if (Build.VERSION.SDK_INT < 34 || captureCallback == null) return;
        final Activity activity = getActivity();
        if (activity != null) {
            try { activity.unregisterScreenCaptureCallback(captureCallback); } catch (Exception ignored) {}
        }
        captureCallback = null;
    }

    private void applySecure() {
        final Activity activity = getActivity();
        if (activity == null) return;
        final boolean on = secure;
        activity.runOnUiThread(() -> {
            if (on) activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        });
    }
}
