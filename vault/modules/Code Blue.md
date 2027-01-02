# Code Blue

Native iPhone Command Center paired with the Apple Watch CPR Assist. Entry routes in
`native-bridge.js` and `icu.js` call `WatchBridge.openCodeBlue`. This is not a web module;
client updates require a native rebuild, not an OTA web bundle update alone.

## UI refresh, 2026-09-06

`CodeBlueDashboard.swift` renders immutable snapshot inputs. `CommandCenterView.swift`
owns production model binding, log dialogs, share/export and clear confirmation.
Both live in `local-plugins/capacitor-watch-bridge/ios/Sources/WatchBridgePlugin/CodeBlue/`.

- Prominent elapsed timer and separate rhythm countdown reuse the shared CodeBlueTimer.
- Fixed logging dock: shock, medication, rhythm, ROSC. These record events; they do not
  control the watch session or recommend treatment. Existing drug/energy choices remain.
- Filterable event timeline, source labels, collapsible record, optional export/share.
- Clear records is offered only after the session ends. Existing watch controls are unchanged.
- Empty, active, paused, stale and ended displays; large-type dock changes to two columns.
- Motion estimates retain their labels and the existing quality/depth disclaimer.

`CodeBluePresentation` in the shared Core package is display-only. A snapshot is fresh
only when the watch is reachable and `lastWatchUpdate` is under 10 seconds old. This is
a UI freshness threshold, not a clinical threshold. Phone log events do not update that
timestamp. Timers/countdowns are never extrapolated from phone wall time. While stale,
the logging dock explicitly states that event times use the last received watch clock.

## Code sheet PDF (2026-12-06, FASTUP 3.4)
`codeblue-sheet.js` `buildDoc(state)` is the sheet as a Rust PDF maker document; `pdfAction` makes it with
`SMD_RUST_PDF_FROM_DOC` (native-bridge.js) first, so the whole timeline runs over pages with page numbers. jsPDF
(`buildPdfBytes`, one page, "+ N further events") only when Rust cannot or `smd_rust_pdf_make = "0"`.

## Pause timing (2026-12-26)
A detected pause starts at the last compression, not when the detector notices it. The Apple Watch waits 3 s and Wear OS 2 s
before calling a pause, and the log used to stamp that later moment, so each pause read about 3 s short and the compression
fraction read high. `AnalyzerTick.lastCompressionAt` carries the time and `CodeBlueModel` inserts the event there, in time order,
never before the code or the last resume. Sensor events between screen ticks add the wall time since the last tick.
- A pause that never resumed now runs to ROSC or the end of CPR. It used to be dropped.
- One stray wrist movement before compressions begin is not logged as a pause.
- Wear OS now logs pauses (it only showed them before), uses the sensor's own timestamps, and its code clock follows real time
  instead of adding up 1 s delays. `CodeEvent.atMs` holds the exact time and is absent on logged taps and old records.
- On the phone (`codeblue-live.js`) the code clock used to stop during a pause, so every pause logged there read 0 s and the
  compression fraction always read 100%. The clock now runs on; only the voice cues stop.
- The phone keeps tenths of a second for pause and resume (`eventTime` in `codeblue-live.js`).
- Tests: `PauseTimingTests.swift`, `PauseTimingTest.kt`. Not yet tried on a wrist. Figures stay "estimates".

## Validation

- `.github/workflows/watch-native.yml` runs the Swift package tests, an unsigned Apple Watch simulator build, the iPhone
  Code Blue typecheck and the Wear OS unit tests on every pull request that touches them.

- `swift test --package-path Packages/StewardMDWatchCore`
- `bash scripts/codeblue-ios-check.sh`: real views/model/sync compiled against the iOS SDK;
  only the unrelated Capacitor relay's notification-name constants are substituted.
- `bash scripts/codeblue-visual-check.sh`: actual SwiftUI dashboard rendered with NSHostingView
  on macOS for six synthetic states/size scenarios, written to `/tmp/stewardmd-codeblue-ux`.
- Set `DEVELOPER_DIR` to the installed full Xcode. This machine currently has no simulator
  runtime, so device pairing and full iPhone interaction testing remain separate checks.

Existing design and transport detail: `docs/CODE_BLUE_CPR_ASSIST.md`.

See also [[Accessories]] (added 2026-12-27) for the Watch, AirPods, Pencil, camera and timeline tools that open from this module.
