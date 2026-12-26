# capacitor-pocketsteth

Native Capacitor plugin (`PocketSteth`) and shared C++17 DSP core (`cpp/`) for StewardMD PocketSteth.

- Shared C++17 core: `cpp/include/ps_dsp.h`, `cpp/src/ps_dsp.cpp`
- Host tests: `cpp/test/run.sh`
- iOS: `AVAudioEngine` with `AVAudioSinkNode` and `AVAudioSourceNode`, `.playAndRecord` / `.measurement`, `.allowBluetoothA2DP` only
- Android: Google Oboe 1.11.2 via prefab, full-duplex through the shared ring buffer
- Storage: 24-bit mono WAV + JSON sidecar excluded from backup
