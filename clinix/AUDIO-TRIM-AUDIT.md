# CliniX audio voice trim audit 2026-12-29
- Audited all 159 clips (122 heart, 37 lung) with Whisper tiny.en, Silero VAD, spectral voice-band analysis, waveform/spectrogram.
- MR step_04: head voice fragment 0-0.2s separated by silence, faint tail after last beat. Trimmed 0.29-23.62s (23.76 -> 23.33s), murmur beats preserved.
- 63 clips trimmed (head fragment / leading silence / tail after last strong beat), 30ms fades, AAC mono 22.05kHz heart 40k lung 48k, renamed *_trim1.mp4 to bust phone/R2 cache.
- hs12/clip_01: ONLY voice "Please register and sign in to listen to these heart sounds" repeated, no murmur. Removed from lesson + index/drill. HOCM lesson now has no listen clip until a real recording is supplied. Do not re-add.
- hs13/clip_02 "ooh" = whoop murmur harmonics, kept. rs11 voice sounds = lesson content, kept untrimmed.
- Remaining clips: no intelligible speech found; VAD hits were breath/wheeze/murmur false positives.
