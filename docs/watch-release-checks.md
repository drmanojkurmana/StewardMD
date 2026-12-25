# StewardMD Watch release checks

Use synthetic charts in a separate test unit. Record the commit, phone and watch builds, OS versions, screen sizes, account roles, network conditions, expected outcome and observed outcome for each run. Keep patient information and credentials out of screenshots and logs.

## Paired simulator build

Use a clean iPhone and Apple Watch simulator pair. Install CMake and Xcode with both runtimes. From the repository root, run the following commands with the iPhone simulator UDID in `PHONE`. Review any Xcode package trust prompts before building.

```sh
npm ci
node tools/fetch-anatomotion-pack.mjs
npm run build:www
npx cap sync ios
PLATFORM=ios bash scripts/preflight.sh
git submodule update --init -- local-plugins/capacitor-llama/android/src/main/cpp/llama-cpp
bash scripts/build-llama-simulator.sh
SMD_LLAMA_SIMULATOR=1 xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -configuration Debug -destination "platform=iOS Simulator,id=$PHONE" \
  -derivedDataPath "$TMPDIR/StewardMD-pair" build
```

The simulator script compiles the pinned llama.cpp revision into the plugin’s ignored build directory. Leave `SMD_LLAMA_SIMULATOR` unset for device builds and archives. Install the iPhone app with its embedded Watch app, then launch the companion on the paired watch. Confirm that both devices report the latest sync before testing offline changes.

## Release order

1. Verify the API against an isolated Firestore and KV environment. Deploy the backwards-compatible API first. Keep older clients in the compatibility test matrix.
2. Verify the iPhone bridge, bundled scripts, watch and widgets as a matched build. A script-only update cannot install the native receipt handler. Older watches may never return a receipt.
3. Complete the paired-device and clinician checks below before offering the build for clinical use.

## Automated checks

Run from the StewardMD root with Playwright and Chrome available. The anatomy pack fetch uses the local StewardMD tool token.

```sh
node --test --experimental-test-module-mocks test/watch-*.test.mjs test/codeblue-*.test.mjs test/icu-*.test.mjs
node test/run-watch-center-ui.mjs
node test/run-codeblue-native-ui.mjs
swift test --package-path Packages/StewardMDWatchCore
node tools/fetch-anatomotion-pack.mjs
PLATFORM=ios bash scripts/preflight.sh
```

## Identity and synchronization

- Open chart A and start a Code Blue export. Switch to chart B before the callback. Verify neither timeline changes. Reopen with A and confirm the displayed name and bed before exporting once.
- Deliver two results with identical values and different observation IDs. Acknowledging the first must leave the second actionable. Repeat after restarting the watch. A derived alert without verifiable identity must stay review-only.
- Start disconnected. Change a task and acknowledge a result. Restart both apps. Restore connectivity, then replay the same operation through both routes. Verify one task change, one timeline entry per intended action, and no duplicate alerts.
- Interrupt the response after the Firestore commit. Retry the same operation. Repeat with changed content and verify the conflict is visible. Revoke unit membership and verify no further writes succeed.
- Distinguish a loading feed, listener failure, successful empty snapshot and stale cache. Delete the last task, discharge the last patient and clear the last alert. Verify the watch and widgets reflect each change.
- Sign out with automatic sync disabled. Switch accounts while a write is in flight. Inspect the watch, widgets, notifications, complication, history and pending actions. Verify no previous-account records appear. Confirm clearing after reconnection.
- Delay a snapshot receipt and send a newer update. The older receipt must never mark the newer snapshot confirmed. Test background, foreground, locked phone, expired token, power saving, airplane mode, Wi-Fi and cellular.

## Human review

- Use the smallest and largest supported watches, a small iPhone and an iPad. Exercise large text, VoiceOver, Reduce Motion, silent mode, low brightness, and one-handed use. Check units, result age and control labels without relying on colour.
- Simulate an emergency with two clinicians. Check timer accuracy against an independent clock, wrist-down behaviour, interruptions, reconnect, stale phone display, stop confirmation, event edits and summary export. Verify each supported mode with the responsible clinical team.
- Have clinicians independently review the calculations, reference content, prompt wording, timing, units and instruction workflow. Record discrepancies and sign-off before release.
- Measure cold launch, tap response, battery drain, wake-ups and transfer size on the same devices with the previous and candidate builds. Run a representative shift including a disconnected period. Resolve any missed events or unexplained regression.

## Data and compatibility notes

The acknowledgement API stores hashed references under one KV key per user and operation, with a 90-day expiry. Legacy acknowledgement arrays are consulted for retries. Verify the expiry and any reporting integrations with the deployment owner. The shared task and timeline records use the existing seven-day expiry convention. Verify Firestore TTL configuration for the new watchOps collection group.

Watch-issued instructions require an instructor role for that unit. Review this narrower watch workflow with the unit owner. The iPhone can still record a verbal instruction through its existing workflow. During an in-session account switch, the phone excludes unscoped local roster sources until relaunch. Shared-unit subscriptions restart for the new account.
