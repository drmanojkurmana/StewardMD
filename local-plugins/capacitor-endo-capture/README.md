# @stewardmd/capacitor-endo-capture

Frames from an external video capture device for Endoscopy Clinical Reporting.

- iOS/iPadOS 17 and later: lists `AVCaptureDevice` external video devices and sends downscaled JPEG frames
  (`endoFrame` events, at most `fps` per second, default 6) to the app's capture pipeline.
- Android: not implemented. Methods answer that no source is available.
- Not compiled where it was written. Build on a Mac with Xcode, then test with the actual capture adapter and
  endoscopy tower before anyone relies on it. Compatibility with any specific device is unknown until then.

The app only shows the "Capture device" source when this plugin is present and `listSources` returns a device.
