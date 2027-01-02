package com.stewardmd.endocapture

import android.os.SystemClock
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Android counterpart to EndoCapturePlugin.swift. NOT IMPLEMENTED: external USB video (UVC) capture on
 * Android needs a USB host permission flow and a UVC library, which this build does not include. Every
 * method answers honestly that no source is available, so the app offers the phone camera and network
 * video instead. The method names match iOS so a later implementation needs no JavaScript change.
 */
@CapacitorPlugin(name = "EndoCapture")
class EndoCapturePlugin : Plugin() {

    @PluginMethod
    fun listSources(call: PluginCall) {
        call.resolve(JSObject().put("supported", false).put("sources", JSArray()))
    }

    @PluginMethod
    fun start(call: PluginCall) {
        call.reject("External capture devices are not supported on Android in this build.", "unsupported")
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        call.resolve(JSObject().put("ok", true))
    }

    @PluginMethod
    fun clockNow(call: PluginCall) {
        call.resolve(JSObject().put("uptimeMs", SystemClock.uptimeMillis().toDouble()))
    }
}
