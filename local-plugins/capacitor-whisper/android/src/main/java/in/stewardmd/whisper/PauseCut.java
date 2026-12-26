package in.stewardmd.whisper;

import java.util.Arrays;

/**
 * Where to cut the sound not yet written down, so a piece ends in a pause and not in the middle of a word.
 * The same rule as PauseCut.swift; test/whisper-pause-cut.test.mjs checks that the two agree.
 */
final class PauseCut {
    static final int FRAME = 480;                        // 30 ms at 16 kHz
    static final int LO = 167, HI = 500;                 // frames: 5 s before the first cut, 15 s at most
    static final int MIN_PAUSE = 10, LONG_PAUSE = 24;    // frames: .3 s, .72 s

    private PauseCut() {}

    /** {cut, from, to} in samples: drop everything before cut, write down from..to (from == to: no speech). null: wait. */
    static int[] find(float[] a) { return find(a, LO, HI, LONG_PAUSE); }

    /** The same rule with its own limits, in frames: live dictation cuts sooner so the words appear while the doctor talks. */
    static int[] find(float[] a, int lo, int hi, int longPause) {
        int n = a.length > FRAME ? (a.length - 1) / FRAME : 0;
        if (n < lo) return null;
        float[] e = new float[n];
        for (int f = 0; f < n; f++) {
            float s = 0f;
            for (int i = f * FRAME; i < (f + 1) * FRAME; i++) s += a[i] * a[i];
            e[f] = (float) Math.sqrt(s / FRAME);
        }
        float[] srt = e.clone();
        Arrays.sort(srt);
        // Follows the room, but stays under half the loud level: with few pauses or steady noise the quiet tenth is speech too,
        // and a limit above the speech would throw it away.
        float top = srt[Math.min(n - 1, n * 95 / 100)];
        float th = Math.max(.004f, Math.min(top * .5f, Math.max(srt[n / 10] * 2.5f, top * .07f)));
        int cut = -1, best = MIN_PAUSE - 1;
        for (int i = 0; i < n; ) {
            if (e[i] > th) { i++; continue; }
            int j = i;
            while (j < n && e[j] <= th) j++;
            if (i + j >= 2 * lo && j - i > best) { best = j - i; cut = (i + j) / 2; }   // the longest pause wins
            i = j;
        }
        if (n < hi && best < longPause) return null;                 // only a short pause so far: a longer one may come
        if (cut < 0) {
            float low = Float.MAX_VALUE;
            for (int f = hi * 8 / 15; f < n - 2; f++) {                // no pause for 15 s: the quietest moment
                float m = e[f - 2] + e[f - 1] + e[f] + e[f + 1] + e[f + 2];
                if (m < low) { low = m; cut = f; }
            }
        }
        int first = -1, last = -1, loud = 0;
        for (int f = 0; f < cut; f++) if (e[f] > th) { if (first < 0) first = f; last = f; loud++; }
        if (loud < 4) return new int[] { cut * FRAME, 0, 0 };
        return new int[] { cut * FRAME, Math.max(0, first * FRAME - 1920), Math.min(cut * FRAME, (last + 1) * FRAME + 2400) };
    }
}
