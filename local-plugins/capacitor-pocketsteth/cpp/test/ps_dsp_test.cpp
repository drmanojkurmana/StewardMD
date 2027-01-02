#include "ps_dsp.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <limits>
#include <thread>
#include <atomic>
#include <vector>

namespace {

constexpr double kPi = 3.14159265358979323846;

int g_failures = 0;

void check(bool cond, const char *msg) {
    if (!cond) {
        std::fprintf(stderr, "FAIL: %s\n", msg);
        ++g_failures;
    }
}

double measure_tone_db(double fs, int filter, double freq_hz) {
    const size_t settle = static_cast<size_t>(fs * 1.0);
    const size_t meas = static_cast<size_t>(fs * 0.5);
    const size_t total = settle + meas;
    std::vector<float> in(total);
    std::vector<float> out(total);
    for (size_t i = 0; i < total; ++i) {
        in[i] = static_cast<float>(0.5 * std::sin(2.0 * kPi * freq_hz * static_cast<double>(i) / fs));
    }
    ps_dsp_filter_offline(fs, filter, in.data(), out.data(), total);

    double in_sq = 0.0;
    double out_sq = 0.0;
    for (size_t i = settle; i < total; ++i) {
        in_sq += static_cast<double>(in[i]) * static_cast<double>(in[i]);
        out_sq += static_cast<double>(out[i]) * static_cast<double>(out[i]);
    }
    const double ratio = std::sqrt(out_sq / std::max(in_sq, 1.0e-18));
    return 20.0 * std::log10(std::max(ratio, 1.0e-12));
}

void test_filter_band(double fs, int filter, const char *name, double f_lo, double f_hi) {
    const double f_mid = std::sqrt(f_lo * f_hi);
    const double db_mid = measure_tone_db(fs, filter, f_mid);
    const double db_lo = measure_tone_db(fs, filter, f_lo);
    const double db_hi = measure_tone_db(fs, filter, f_hi);
    const double db_stop_lo = measure_tone_db(fs, filter, f_lo * 0.5);
    const double db_stop_hi = measure_tone_db(fs, filter, f_hi * 2.0);

    std::printf("  [%s @ %.0f Hz] mid(%.1f)=%.2f dB  lo(%.0f)=%.2f dB  hi(%.0f)=%.2f dB  stopLo=%.2f dB  stopHi=%.2f dB\n",
                name, fs, f_mid, db_mid, f_lo, db_lo, f_hi, db_hi, db_stop_lo, db_stop_hi);

    check(std::fabs(db_mid) <= 1.0, "pass-band centre within 1 dB of 0");
    check(db_lo >= -4.2 && db_lo <= -2.0, "low corner about -3 dB");
    check(db_hi >= -4.2 && db_hi <= -2.0, "high corner about -3 dB");
    check(db_stop_lo <= -20.0, "low stop-band octave below at least 20 dB down");
    check(db_stop_hi <= -20.0, "high stop-band octave above at least 20 dB down");
}

void test_filters() {
    std::printf("test_filters\n");
    const double rates[] = {44100.0, 48000.0};
    for (double fs : rates) {
        test_filter_band(fs, PS_FILTER_BELL, "bell", 25.0, 300.0);
        test_filter_band(fs, PS_FILTER_DIAPHRAGM, "diaphragm", 170.0, 850.0);
        test_filter_band(fs, PS_FILTER_WIDE, "wide", 60.0, 1400.0);
    }
}

uint32_t next_rand(uint32_t &state) {
    state ^= state << 13;
    state ^= state >> 17;
    state ^= state << 5;
    return state;
}

float rand_signed(uint32_t &state) {
    return (static_cast<float>(next_rand(state)) / 4294967295.0f) * 2.0f - 1.0f;
}

void test_limiter_ceiling_and_knock_release() {
    std::printf("test_limiter_ceiling_and_knock_release\n");
    const double fs = 48000.0;
    const float ceil = static_cast<float>(PS_LIMITER_CEILING_LINEAR);
    const size_t n = 48000; // 1.0 s

    ps_dsp_t *dsp = ps_dsp_create(fs, PS_FILTER_WIDE, 60.0);
    std::vector<float> in(n), out(n);

    // 1. Full-scale bursts
    for (size_t i = 0; i < n; ++i) {
        const bool burst = (i % 12000) < 2000;
        in[i] = burst ? static_cast<float>(std::sin(2.0 * kPi * 120.0 * static_cast<double>(i) / fs)) : 0.0f;
    }
    ps_dsp_process(dsp, in.data(), out.data(), n);
    float peak_burst = 0.0f;
    for (float s : out) peak_burst = std::max(peak_burst, std::fabs(s));
    std::printf("  burst peak = %.6f (ceil %.6f)\n", peak_burst, ceil);
    check(peak_burst <= ceil + 1.0e-6f, "burst never exceeds -6 dBFS ceiling");

    // 2. Full-scale square wave
    ps_dsp_reset(dsp);
    for (size_t i = 0; i < n; ++i) {
        in[i] = ((i / 120) % 2 == 0) ? 1.0f : -1.0f;
    }
    ps_dsp_process(dsp, in.data(), out.data(), n);
    float peak_sq = 0.0f;
    double late_rms_sq = 0.0;
    for (size_t i = 0; i < n; ++i) {
        peak_sq = std::max(peak_sq, std::fabs(out[i]));
        if (i >= 24000) late_rms_sq += static_cast<double>(out[i]) * static_cast<double>(out[i]);
    }
    late_rms_sq = std::sqrt(late_rms_sq / 24000.0);
    std::printf("  square peak = %.6f, sustained tail rms = %.6f\n", peak_sq, late_rms_sq);
    check(peak_sq <= ceil + 1.0e-6f, "square wave never exceeds -6 dBFS ceiling");
    check(late_rms_sq > 0.05, "knock guard releases on sustained loud square wave (no endless mute)");

    // 3. Full-scale white noise at 60 dB gain
    ps_dsp_reset(dsp);
    uint32_t rng = 0x12345678u;
    for (size_t i = 0; i < n; ++i) in[i] = rand_signed(rng);
    ps_dsp_process(dsp, in.data(), out.data(), n);
    float peak_noise = 0.0f;
    double tail_noise_rms = 0.0;
    for (size_t i = 0; i < n; ++i) {
        peak_noise = std::max(peak_noise, std::fabs(out[i]));
        if (i >= 24000) tail_noise_rms += static_cast<double>(out[i]) * static_cast<double>(out[i]);
    }
    tail_noise_rms = std::sqrt(tail_noise_rms / 24000.0);
    std::printf("  noise peak = %.6f, sustained tail rms = %.6f\n", peak_noise, tail_noise_rms);
    check(peak_noise <= ceil + 1.0e-6f, "noise never exceeds -6 dBFS ceiling");
    check(tail_noise_rms > 0.05, "knock guard releases on sustained loud noise");

    ps_dsp_destroy(dsp);
}

void test_knock_guard_timing() {
    std::printf("test_knock_guard_timing\n");
    const double fs = 48000.0;
    const size_t n = 24000; // 0.5 s
    ps_dsp_t *dsp = ps_dsp_create(fs, PS_FILTER_RAW, 18.0);
    std::vector<float> in(n, 0.01f), out(n, 0.0f);
    // Impulse knock at t = 0.05 s
    for (size_t i = 2400; i < 2500; ++i) {
        in[i] = (i % 2 == 0) ? 1.0f : -1.0f;
    }
    ps_dsp_process(dsp, in.data(), out.data(), n);

    double hold_peak = 0.0;
    for (size_t i = 2800; i < 9000; ++i) {
        hold_peak = std::max(hold_peak, static_cast<double>(std::fabs(out[i])));
    }
    double recovered_peak = 0.0;
    for (size_t i = 18000; i < 23000; ++i) {
        recovered_peak = std::max(recovered_peak, static_cast<double>(std::fabs(out[i])));
    }
    std::printf("  hold_peak=%.6f recovered_peak=%.6f\n", hold_peak, recovered_peak);
    check(hold_peak < 1.0e-4, "knock guard mutes during 150 ms hold");
    check(recovered_peak > 0.05, "knock guard returns after hold and ramp");
    ps_dsp_destroy(dsp);
}

void test_knock_guard_heartbeat_60db() {
    std::printf("test_knock_guard_heartbeat_60db\n");
    const double fs = 48000.0;
    const double period = 60.0 / 72.0; // 0.83333 s
    const size_t n = static_cast<size_t>(fs * 20.0); // 20 s
    const double s1_raw_amp = 0.01; // -40 dBFS
    const double s2_raw_amp = 0.01 * 0.70; // 30% lower than S1

    ps_dsp_t *dsp = ps_dsp_create(fs, PS_FILTER_BELL, 60.0);
    std::vector<float> in(n, 0.0f), out(n, 0.0f);
    for (size_t i = 0; i < n; ++i) {
        const double t = static_cast<double>(i) / fs;
        const double ph = std::fmod(t, period);
        const double s1 = s1_raw_amp * std::exp(-std::pow((ph - 0.06) / 0.024, 2.0)) * std::sin(2.0 * kPi * 55.0 * ph);
        const double s2 = s2_raw_amp * std::exp(-std::pow((ph - 0.34) / 0.020, 2.0)) * std::sin(2.0 * kPi * 80.0 * ph);
        in[i] = static_cast<float>(s1 + s2);
    }

    // First pass: 20 s clean heartbeat at 60 dB gain.
    const size_t chunk = 480; // 10 ms
    int muted_after_half_sec = 0;
    for (size_t pos = 0; pos < n; pos += chunk) {
        const size_t len = std::min(chunk, n - pos);
        ps_dsp_process(dsp, in.data() + pos, out.data() + pos, len);
        if (pos >= static_cast<size_t>(fs * 0.5) && ps_dsp_is_knock_muted(dsp)) {
            ++muted_after_half_sec;
        }
    }
    int beats_checked = 0;
    int s2_present = 0;
    for (double beat_t = 0.0; beat_t + 0.50 < 20.0; beat_t += period) {
        if (beat_t < 0.5) continue;
        const size_t a = static_cast<size_t>((beat_t + 0.28) * fs);
        const size_t b = static_cast<size_t>((beat_t + 0.44) * fs);
        float pk = 0.0f;
        for (size_t i = a; i < b && i < n; ++i) {
            pk = std::max(pk, std::fabs(out[i]));
        }
        ++beats_checked;
        if (pk > 0.1f) ++s2_present;
    }
    std::printf("  heartbeat 60dB: muted_chunks=%d beats=%d s2_present=%d\n",
                muted_after_half_sec, beats_checked, s2_present);
    check(muted_after_half_sec == 0, "heartbeat at 60 dB gain never triggers knock mute after 0.5 s");
    check(beats_checked > 20 && s2_present == beats_checked, "S2 is present in every beat at 60 dB gain");

    // Second pass: full-scale knock in the middle (t = 10.0 s) is muted, next beat is heard.
    ps_dsp_reset(dsp);
    const size_t knock_start = static_cast<size_t>(10.0 * fs);
    for (size_t i = knock_start; i < knock_start + 120; ++i) {
        in[i] = ((i - knock_start) % 2 == 0) ? 1.0f : -1.0f;
    }
    ps_dsp_process(dsp, in.data(), out.data(), n);
    float during_knock_mute = 0.0f;
    for (size_t i = knock_start + 1200; i < knock_start + 6000; ++i) {
        during_knock_mute = std::max(during_knock_mute, std::fabs(out[i]));
    }
    const double next_beat_t = std::ceil(10.25 / period) * period;
    float next_beat_peak = 0.0f;
    for (size_t i = static_cast<size_t>(next_beat_t * fs); i < static_cast<size_t>((next_beat_t + 0.15) * fs) && i < n; ++i) {
        next_beat_peak = std::max(next_beat_peak, std::fabs(out[i]));
    }
    std::printf("  knock mid-heartbeat: mute_peak=%.6f next_beat_peak=%.6f\n",
                during_knock_mute, next_beat_peak);
    check(during_knock_mute < 1.0e-4f, "full-scale knock in middle of heartbeat is muted");
    check(next_beat_peak > 0.1f, "next beat after knock is heard");

    ps_dsp_destroy(dsp);
}

void test_ring_start_underrun_stall() {
    std::printf("test_ring_start_underrun_stall\n");
    const double fs = 48000.0;
    const double target_ms = 20.0; // 960 samples
    const uint32_t block = 240; // 5 ms
    ps_ring_t *ring = ps_ring_create(16384u, fs, target_ms);
    std::vector<float> out(block, 1.0f);

    // 1. Starts empty: outputs silence until target reached, 0 underruns.
    ps_ring_pop_resampled(ring, out.data(), block);
    float empty_pk = 0.0f;
    for (float s : out) empty_pk = std::max(empty_pk, std::fabs(s));
    std::printf("  start empty: peak=%.6f underruns=%llu\n",
                empty_pk, static_cast<unsigned long long>(ps_ring_get_underruns(ring)));
    check(empty_pk == 0.0f, "ring outputs silence while priming");
    check(ps_ring_get_underruns(ring) == 0, "priming does not count as underrun");

    // Push 10 ms (still below 20 ms target) -> still silence, 0 underruns.
    std::vector<float> half(480, 0.5f);
    ps_ring_push(ring, half.data(), 480);
    ps_ring_pop_resampled(ring, out.data(), block);
    float half_pk = 0.0f;
    for (float s : out) half_pk = std::max(half_pk, std::fabs(s));
    check(half_pk == 0.0f, "ring stays silent below target fill");
    check(ps_ring_get_underruns(ring) == 0, "still zero underruns while priming");

    // Push another 15 ms (total 25 ms >= 20 ms) -> starts playing.
    std::vector<float> more(720, 0.5f);
    ps_ring_push(ring, more.data(), 720);
    ps_ring_pop_resampled(ring, out.data(), block);
    check(std::fabs(out[block - 1] - 0.5f) < 1.0e-4f, "ring outputs audio once target fill reached");
    check(ps_ring_get_underruns(ring) == 0, "still zero underruns on start");

    // 2. Real underrun: drain empty across several blocks -> counts ONE underrun, re-primes silently.
    for (int b = 0; b < 8; ++b) {
        ps_ring_pop_resampled(ring, out.data(), block);
    }
    std::printf("  after drain: underruns=%llu\n",
                static_cast<unsigned long long>(ps_ring_get_underruns(ring)));
    check(ps_ring_get_underruns(ring) == 1, "real underrun counts once per event, not per sample");
    check(out[0] == 0.0f && out[block - 1] == 0.0f, "ring stays silent while re-priming after underrun");

    // Re-prime with 25 ms (total 25 ms >= 20 ms) -> resumes.
    std::vector<float> reprime(1200, 0.25f);
    ps_ring_push(ring, reprime.data(), 1200);
    ps_ring_pop_resampled(ring, out.data(), block);
    check(std::fabs(out[block - 1] - 0.25f) < 1.0e-4f, "ring resumes after re-priming");

    // 3. Stall (> 3x target = 60 ms): push 100 ms, drops once to target with 5 ms crossfade, counts 1 overrun.
    std::vector<float> burst(4800, 0.4f);
    for (size_t i = 0; i < burst.size(); ++i) burst[i] = static_cast<float>(0.4 * std::sin(2.0 * kPi * 100.0 * static_cast<double>(i) / fs));
    ps_ring_push(ring, burst.data(), static_cast<uint32_t>(burst.size()));
    ps_ring_pop_resampled(ring, out.data(), block);
    const double after_drop_fill = ps_ring_get_fill_ms(ring);
    const uint64_t stall_over = ps_ring_get_overruns(ring);
    std::printf("  after stall: fill_ms=%.3f overruns=%llu\n",
                after_drop_fill, static_cast<unsigned long long>(stall_over));
    check(stall_over == 1, "stall drop counts as one event");
    check(after_drop_fill >= 10.0 && after_drop_fill <= 30.0, "stall drop brings fill back to target");

    ps_ring_destroy(ring);
}

void test_take_limiting() {
    std::printf("test_take_limiting\n");
    const double fs = 48000.0;
    const size_t n = 4800; // 100 ms
    ps_dsp_t *dsp = ps_dsp_create(fs, PS_FILTER_RAW, 12.0);
    std::vector<float> in(n, 0.0f), out(n, 0.0f);

    // Quiet signal: 0.01 * 3.98 = 0.0398 (well below -10 dBFS knee start).
    for (size_t i = 0; i < n; ++i) {
        in[i] = static_cast<float>(0.01 * std::sin(2.0 * kPi * 100.0 * static_cast<double>(i) / fs));
    }
    ps_dsp_process(dsp, in.data(), out.data(), n);
    const double q_red = ps_dsp_take_limiting(dsp);
    std::printf("  quiet red=%.3f dB\n", q_red);
    check(q_red < 0.01, "quiet signal reports ~0 dB reduction");

    // Loud signal: 0.5 * 3.98 = 1.99 -> > 11 dB reduction.
    for (size_t i = 0; i < n; ++i) {
        in[i] = static_cast<float>(0.5 * std::sin(2.0 * kPi * 100.0 * static_cast<double>(i) / fs));
    }
    ps_dsp_process(dsp, in.data(), out.data(), n);
    const double l_red = ps_dsp_take_limiting(dsp);
    const double reset_red = ps_dsp_take_limiting(dsp);
    std::printf("  loud red=%.3f dB, after reset=%.3f dB\n", l_red, reset_red);
    check(l_red > 6.0, "loud signal reports substantial limiter reduction");
    check(reset_red == 0.0, "take_limiting resets max reduction to 0");

    ps_dsp_destroy(dsp);
}

void test_ring_concurrent_spsc() {
    std::printf("test_ring_concurrent_spsc\n");
    const double fs = 48000.0;
    ps_ring_t *ring = ps_ring_create(16384u, fs, 20.0);
    std::atomic<bool> done{false};
    constexpr uint32_t kBlock = 128; // < 5 ms so stall crossfade spans multiple blocks
    constexpr int kBlocks = 4000;

    std::thread producer([&]() {
        std::vector<float> buf(kBlock * 4, 0.0f);
        for (int b = 0; b < kBlocks; ++b) {
            // Deliberately cause occasional stalls to exercise crossfade across blocks.
            const uint32_t n = (b % 250 == 120) ? (kBlock * 3) : kBlock;
            for (uint32_t i = 0; i < n; ++i) {
                buf[i] = static_cast<float>(0.2 * std::sin(2.0 * kPi * 90.0 * static_cast<double>(b * kBlock + i) / fs));
            }
            ps_ring_push(ring, buf.data(), n);
            if (b % 16 == 0) std::this_thread::yield();
        }
        done.store(true, std::memory_order_release);
    });

    std::thread consumer([&]() {
        std::vector<float> out(kBlock, 0.0f);
        while (!done.load(std::memory_order_acquire)) {
            ps_ring_pop_resampled(ring, out.data(), kBlock);
            for (float s : out) {
                check(std::isfinite(s), "concurrent ring output is finite");
            }
        }
        ps_ring_pop_resampled(ring, out.data(), kBlock);
    });

    producer.join();
    consumer.join();
    std::printf("  concurrent done: underruns=%llu overruns=%llu\n",
                static_cast<unsigned long long>(ps_ring_get_underruns(ring)),
                static_cast<unsigned long long>(ps_ring_get_overruns(ring)));
    ps_ring_destroy(ring);
}

void test_no_pumping_quiet_gap() {
    std::printf("test_no_pumping_quiet_gap\n");
    const double fs = 48000.0;
    const double gain_db = 12.0; // ~3.981x
    const double expected_lin = std::pow(10.0, gain_db / 20.0);
    const size_t n = 48000; // 1.0 s

    ps_dsp_t *dsp = ps_dsp_create(fs, PS_FILTER_WIDE, gain_db);
    std::vector<float> in(n, 0.0f), out(n, 0.0f);
    const float quiet_amp = 0.002f;
    // Steady quiet tone everywhere except a loud beat in [0.20, 0.28] s that triggers limiting.
    for (size_t i = 0; i < n; ++i) {
        const double t = static_cast<double>(i) / fs;
        float amp = quiet_amp;
        if (t >= 0.20 && t < 0.28) {
            amp = 0.25f; // * 3.981 = ~1.0 -> exceeds -6 dBFS ceiling, triggers limiter
        }
        in[i] = static_cast<float>(amp * std::sin(2.0 * kPi * 150.0 * t));
    }
    ps_dsp_process(dsp, in.data(), out.data(), n);

    double before_sq = 0.0, after_sq = 0.0;
    size_t count = 0;
    for (size_t i = 4800; i < 8000; ++i) {
        before_sq += static_cast<double>(out[i]) * static_cast<double>(out[i]);
        ++count;
    }
    for (size_t i = 24000; i < 24000 + count; ++i) {
        after_sq += static_cast<double>(out[i]) * static_cast<double>(out[i]);
    }
    const double rms_before = std::sqrt(before_sq / static_cast<double>(count));
    const double rms_after = std::sqrt(after_sq / static_cast<double>(count));
    const double in_rms = quiet_amp / std::sqrt(2.0);
    const double gain_before = rms_before / in_rms;
    const double gain_after = rms_after / in_rms;
    const double diff_db = 20.0 * std::log10(std::max(gain_after, 1e-12) / std::max(gain_before, 1e-12));

    std::printf("  gain_before=%.4f gain_after=%.4f expected=%.4f diff=%.4f dB\n",
                gain_before, gain_after, expected_lin, diff_db);
    check(std::fabs(diff_db) < 0.05, "quiet gap after loud beat keeps exact same gain (no pumping)");
    ps_dsp_destroy(dsp);
}

void test_filter_switch_no_click() {
    std::printf("test_filter_switch_no_click\n");
    const double fs = 48000.0;
    const size_t n = 24000;
    ps_dsp_t *dsp = ps_dsp_create(fs, PS_FILTER_BELL, 0.0);
    std::vector<float> in(n), out(n);
    for (size_t i = 0; i < n; ++i) {
        in[i] = static_cast<float>(0.3 * std::sin(2.0 * kPi * 220.0 * static_cast<double>(i) / fs));
    }
    double max_in_step = 0.0;
    for (size_t i = 1; i < n; ++i) {
        max_in_step = std::max(max_in_step, static_cast<double>(std::fabs(in[i] - in[i - 1])));
    }

    // Warm up then switch bell -> diaphragm mid-stream.
    ps_dsp_process(dsp, in.data(), out.data(), 10000);
    ps_dsp_set_filter(dsp, PS_FILTER_DIAPHRAGM);
    ps_dsp_process(dsp, in.data() + 10000, out.data() + 10000, 14000);

    double max_out_step = 0.0;
    for (size_t i = 9999; i < 14000; ++i) {
        max_out_step = std::max(max_out_step, static_cast<double>(std::fabs(out[i] - out[i - 1])));
    }
    std::printf("  max_in_step=%.6f max_out_step=%.6f\n", max_in_step, max_out_step);
    check(max_out_step <= max_in_step * 1.15, "filter switch crossfade produces no step bigger than signal's own");
    ps_dsp_destroy(dsp);
}

void test_nan_inf_recovery() {
    std::printf("test_nan_inf_recovery\n");
    const double fs = 48000.0;
    ps_dsp_t *dsp = ps_dsp_create(fs, PS_FILTER_BELL, 12.0);
    std::vector<float> in(4800, 0.0f), out(4800, 0.0f);
    for (size_t i = 0; i < in.size(); ++i) {
        in[i] = static_cast<float>(0.05 * std::sin(2.0 * kPi * 100.0 * static_cast<double>(i) / fs));
    }
    in[500] = std::numeric_limits<float>::quiet_NaN();
    in[501] = std::numeric_limits<float>::infinity();
    in[502] = -std::numeric_limits<float>::infinity();
    ps_dsp_process(dsp, in.data(), out.data(), in.size());

    bool all_finite = true;
    for (float s : out) {
        if (!std::isfinite(s)) all_finite = false;
    }
    double tail_rms = 0.0;
    for (size_t i = 3000; i < 4800; ++i) {
        tail_rms += static_cast<double>(out[i]) * static_cast<double>(out[i]);
    }
    tail_rms = std::sqrt(tail_rms / 1800.0);
    std::printf("  all_finite=%d tail_rms=%.6f\n", all_finite ? 1 : 0, tail_rms);
    check(all_finite, "NaN/Inf input never produces NaN/Inf output");
    check(tail_rms > 0.01, "DSP state remains healthy after NaN/Inf input");
    ps_dsp_destroy(dsp);
}

void test_ring_drift_30min() {
    std::printf("test_ring_drift_30min\n");
    const double fs = 48000.0;
    const double target_ms = 20.0;
    ps_ring_t *ring = ps_ring_create(16384u, fs, target_ms);

    // Pre-fill to target.
    const uint32_t prefill = static_cast<uint32_t>(target_ms * 0.001 * fs);
    std::vector<float> zero_prefill(prefill, 0.0f);
    ps_ring_push(ring, zero_prefill.data(), prefill);

    // Simulate 30 minutes (1800 s) with +200 ppm clock mismatch (producer runs 1.0002x faster).
    const uint32_t block = 240; // 5 ms
    const double total_sec = 1800.0;
    const uint64_t total_blocks = static_cast<uint64_t>(total_sec * fs / block);
    std::vector<float> in(block + 16, 0.1f);
    std::vector<float> out(block, 0.0f);

    double prod_acc = 0.0;
    double max_abs_drift_ms = 0.0;
    for (uint64_t b = 0; b < total_blocks; ++b) {
        prod_acc += static_cast<double>(block) * 1.0002;
        const uint32_t n_push = static_cast<uint32_t>(std::floor(prod_acc));
        prod_acc -= static_cast<double>(n_push);
        ps_ring_push(ring, in.data(), n_push);
        ps_ring_pop_resampled(ring, out.data(), block);
        const double d = std::fabs(ps_ring_get_delay_drift_ms(ring));
        if (d > max_abs_drift_ms) max_abs_drift_ms = d;
    }

    const uint64_t under = ps_ring_get_underruns(ring);
    const uint64_t over = ps_ring_get_overruns(ring);
    const double end_fill = ps_ring_get_fill_ms(ring);
    const double last_step = ps_ring_get_last_step(ring);
    std::printf("  30min +200ppm: underruns=%llu overruns=%llu max_drift=%.3f ms end_fill=%.3f ms step=%.6f\n",
                static_cast<unsigned long long>(under),
                static_cast<unsigned long long>(over),
                max_abs_drift_ms, end_fill, last_step);

    check(under == 0, "zero underruns over 30 minutes at +200 ppm");
    check(over == 0, "zero overruns over 30 minutes at +200 ppm");
    check(max_abs_drift_ms < 20.0, "delay drift stays under 20 ms over 30 minutes");
    check(std::fabs(last_step - 1.0) <= 0.00501, "resampling ratio stays within +/-0.5%");

    ps_ring_destroy(ring);
}

void test_quality_detector() {
    std::printf("test_quality_detector\n");
    const double fs = 48000.0;
    const size_t n = static_cast<size_t>(fs * 4.5); // 4.5 s
    std::vector<float> buf(n, 0.0f);
    ps_quality_t q = {};
    uint32_t rng = 0xCAFEBABEu;

    // 1. Synthetic heartbeat (72 bpm: period 0.833 s, S1 at 0.00 s, S2 at 0.28 s) in light noise.
    {
        ps_dsp_t *dsp = ps_dsp_create(fs, PS_FILTER_BELL, 0.0);
        const double period = 60.0 / 72.0;
        for (size_t i = 0; i < n; ++i) {
            const double t = static_cast<double>(i) / fs;
            const double ph = std::fmod(t, period);
            double s1 = std::exp(-std::pow((ph - 0.06) / 0.028, 2.0)) * std::sin(2.0 * kPi * 55.0 * ph);
            double s2 = 0.65 * std::exp(-std::pow((ph - 0.34) / 0.022, 2.0)) * std::sin(2.0 * kPi * 80.0 * ph);
            double noise = 0.004 * static_cast<double>(rand_signed(rng));
            buf[i] = static_cast<float>(0.18 * (s1 + s2) + noise);
        }
        ps_dsp_process(dsp, buf.data(), nullptr, n);
        ps_dsp_compute_quality(dsp, &q);
        std::printf("  heartbeat: state=%s score=%.3f band_rms=%.5f\n", ps_quality_state_name(q.state), q.score, q.band_rms);
        check(q.state == PS_QUALITY_GOOD, "synthetic heartbeat in light noise scores good");
        ps_dsp_destroy(dsp);
    }

    // 2. White noise
    {
        ps_dsp_t *dsp = ps_dsp_create(fs, PS_FILTER_BELL, 0.0);
        for (size_t i = 0; i < n; ++i) buf[i] = 0.15f * rand_signed(rng);
        ps_dsp_process(dsp, buf.data(), nullptr, n);
        ps_dsp_compute_quality(dsp, &q);
        std::printf("  white noise: state=%s score=%.3f band_rms=%.5f\n", ps_quality_state_name(q.state), q.score, q.band_rms);
        check(q.state != PS_QUALITY_GOOD, "white noise is not good");
        ps_dsp_destroy(dsp);
    }

    // 3. Silence
    {
        ps_dsp_t *dsp = ps_dsp_create(fs, PS_FILTER_BELL, 0.0);
        std::fill(buf.begin(), buf.end(), 0.0f);
        ps_dsp_process(dsp, buf.data(), nullptr, n);
        ps_dsp_compute_quality(dsp, &q);
        std::printf("  silence: state=%s score=%.3f band_rms=%.5f\n", ps_quality_state_name(q.state), q.score, q.band_rms);
        check(q.state != PS_QUALITY_GOOD, "silence is not good");
        ps_dsp_destroy(dsp);
    }

    // 4. Steady 80 Hz tone
    {
        ps_dsp_t *dsp = ps_dsp_create(fs, PS_FILTER_BELL, 0.0);
        for (size_t i = 0; i < n; ++i) {
            buf[i] = static_cast<float>(0.15 * std::sin(2.0 * kPi * 80.0 * static_cast<double>(i) / fs));
        }
        ps_dsp_process(dsp, buf.data(), nullptr, n);
        ps_dsp_compute_quality(dsp, &q);
        std::printf("  steady tone: state=%s score=%.3f band_rms=%.5f\n", ps_quality_state_name(q.state), q.score, q.band_rms);
        check(q.state != PS_QUALITY_GOOD, "steady tone is not good");
        ps_dsp_destroy(dsp);
    }
}

void test_trace_and_wav() {
    std::printf("test_trace_and_wav\n");
    const double fs = 48000.0;
    ps_dsp_t *dsp = ps_dsp_create(fs, PS_FILTER_BELL, 24.0);
    std::vector<float> in(24000), out(24000);
    for (size_t i = 0; i < in.size(); ++i) {
        in[i] = static_cast<float>(0.05 * std::sin(2.0 * kPi * 100.0 * static_cast<double>(i) / fs));
    }
    ps_dsp_process(dsp, in.data(), out.data(), in.size());

    int batches = 0;
    float max_trace = 0.0f;
    ps_trace_batch_t b = {};
    while (ps_dsp_pop_trace_batch(dsp, &b)) {
        ++batches;
        check(b.rate_hz == 200, "trace batch rate is 200");
        check(b.count == 10, "trace batch has 10 pairs");
        for (uint32_t i = 0; i < b.count; ++i) {
            max_trace = std::max(max_trace, std::fabs(b.max_vals[i]));
            max_trace = std::max(max_trace, std::fabs(b.min_vals[i]));
        }
    }
    std::printf("  batches=%d max_trace=%.4f (pre-gain input=0.05)\n", batches, max_trace);
    check(batches == 10, "0.5 s yields 10 batches at 20 Hz");
    check(max_trace > 0.03f && max_trace < 0.08f, "trace is pre-gain filtered signal");

    uint8_t header[44];
    ps_wav_write_header(header, 48000u, 300u);
    check(header[0] == 'R' && header[1] == 'I' && header[2] == 'F' && header[3] == 'F', "WAV RIFF header");
    check(header[34] == 24 && header[35] == 0, "WAV 24-bit");

    const float src[4] = {-1.0f, -0.25f, 0.25f, 0.9999f};
    uint8_t enc[12];
    float dec[4];
    ps_wav_encode_i24(src, enc, 4);
    ps_wav_decode_i24(enc, dec, 4);
    for (int i = 0; i < 4; ++i) {
        check(std::fabs(src[i] - dec[i]) < 1.0e-5f, "24-bit WAV roundtrip accurate");
    }

    ps_dsp_destroy(dsp);
}

// Medium clean: gaps get quieter, beats and a murmur between beats stay, and the known danger (a continuous murmur) is on record.
static double level_db(const std::vector<float> &x, double from, double to) {
    double sum = 0.0;
    size_t count = 0;
    for (size_t i = static_cast<size_t>(from * 48000.0); i < static_cast<size_t>(to * 48000.0); ++i, ++count) {
        sum += static_cast<double>(x[i]) * static_cast<double>(x[i]);
    }
    return 10.0 * std::log10(sum / static_cast<double>(count) + 1.0e-20);
}

static void expect_clean(bool good, const char *what, double value) {
    std::printf("  clean: %s = %.1f dB\n", what, value);
    if (!good) {
        std::printf("  FAILED: %s\n", what);
        ++g_failures;
    }
}

static void test_clean() {
    std::printf("test_clean\n");
    const size_t n = 48000 * 12;
    unsigned seed = 7;
    std::vector<float> noise(n), heart(n, 0.0f), murmur(n, 0.0f), out(n);
    for (auto &v : noise) {
        seed = seed * 1664525u + 1013904223u;
        v = 0.004f * (static_cast<float>(seed >> 8) / 8388608.0f - 1.0f);
    }
    for (double t = 0.3; t < 11.0; t += 0.8) {
        for (int i = 0; i < 4800; ++i) {
            const double w = std::sin(kPi * i / 4800.0);
            heart[static_cast<size_t>(t * 48000.0) + static_cast<size_t>(i)] += static_cast<float>(0.02 * w * w * std::sin(2.0 * kPi * 60.0 * i / 48000.0));
        }
        for (int i = 0; i < 12000; ++i) {
            murmur[static_cast<size_t>((t + 0.4) * 48000.0) + static_cast<size_t>(i)] = static_cast<float>(0.002 * std::sin(kPi * i / 12000.0) * std::sin(2.0 * kPi * 130.0 * i / 48000.0));
        }
    }
    std::vector<float> x(n), plain(n);
    for (size_t i = 0; i < n; ++i) x[i] = heart[i] + noise[i];
    ps_dsp_filter_offline(48000.0, PS_FILTER_BELL, x.data(), plain.data(), n);
    ps_dsp_filter_offline(48000.0, PS_FILTER_CLEAN, x.data(), out.data(), n);
    const double gap = level_db(plain, 5.60, 5.80) - level_db(out, 5.60, 5.80);
    const double beat = level_db(plain, 5.92, 5.98) - level_db(out, 5.92, 5.98);
    expect_clean(gap > 5.0, "gap made quieter by", gap);
    expect_clean(std::fabs(beat) < 1.5, "beat changed by", beat);
    for (size_t i = 0; i < n; ++i) x[i] = heart[i] + noise[i] + murmur[i];
    ps_dsp_filter_offline(48000.0, PS_FILTER_BELL, x.data(), plain.data(), n);
    ps_dsp_filter_offline(48000.0, PS_FILTER_CLEAN, x.data(), out.data(), n);
    const double kept = level_db(plain, 5.58, 5.68) - level_db(out, 5.58, 5.68);
    expect_clean(kept < 2.5, "murmur between beats loses", kept);
    for (size_t i = 0; i < n; ++i) x[i] = heart[i] + noise[i] + static_cast<float>(0.002 * std::sin(2.0 * kPi * 130.0 * static_cast<double>(i) / 48000.0));
    ps_dsp_filter_offline(48000.0, PS_FILTER_BELL, x.data(), plain.data(), n);
    ps_dsp_filter_offline(48000.0, PS_FILTER_CLEAN, x.data(), out.data(), n);
    const double lost = level_db(plain, 5.58, 5.68) - level_db(out, 5.58, 5.68);
    expect_clean(lost > 5.0, "continuous murmur loses (why the screen warns)", lost);
    if (ps_filter_from_name("clean") != PS_FILTER_CLEAN) ++g_failures;
}

} // namespace

int main() {
#ifdef PS_RING_TSAN_ONLY
    test_ring_start_underrun_stall();
    test_ring_concurrent_spsc();
#else
    test_filters();
    test_limiter_ceiling_and_knock_release();
    test_knock_guard_timing();
    test_knock_guard_heartbeat_60db();
    test_take_limiting();
    test_no_pumping_quiet_gap();
    test_filter_switch_no_click();
    test_nan_inf_recovery();
    test_ring_start_underrun_stall();
    test_ring_concurrent_spsc();
    test_ring_drift_30min();
    test_quality_detector();
    test_trace_and_wav();
    test_clean();
#endif

    if (g_failures > 0) {
        std::fprintf(stderr, "TOTAL FAILURES: %d\n", g_failures);
        return 1;
    }
    std::printf("ALL PS_DSP TESTS PASSED\n");
    return 0;
}
