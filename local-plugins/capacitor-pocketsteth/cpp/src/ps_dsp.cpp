#include "ps_dsp.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstring>
#include <new>
#include <vector>

namespace {

constexpr double kPi = 3.14159265358979323846;
constexpr double kButterworthQ1 = 0.54119610014619698;  // 1 / (2 cos(pi/8))
constexpr double kButterworthQ2 = 1.30656296487637653;  // 1 / (2 cos(3*pi/8))
constexpr double kDenormFloor = 1.0e-30;

constexpr double kCeilingDb = -6.0;
constexpr double kCeilingLin = PS_LIMITER_CEILING_LINEAR;
constexpr double kKneeHalfWidthDb = 4.0;      // knee spans -10 dBFS to -2 dBFS, capping smoothly at -6 dBFS
constexpr double kKnockThresholdDb = -12.0;   // sudden GR deeper than -12 dB triggers knock guard
constexpr double kKnockClearDb = -6.0;        // signal must stay calmer than this to re-arm after sustained loud audio
constexpr double kKnockMinRawPeak = 0.1;      // -20 dBFS minimum raw peak for knock detection
constexpr double kKnockJumpRatio = 10.0;      // +20 dB above previous 1.5 s raw peak hold
constexpr int    kKnockBucketCount = 30;      // 30 x 50 ms = 1.5 s peak history (no moving average)

constexpr double kMinGainDb = 0.0;
constexpr double kMaxGainDb = 60.0;

constexpr int kEnvRateHz = 100;
constexpr int kEnvCap = 400;                  // 4.0 s window at 100 Hz
constexpr int kEnvMinTicks = 200;             // 2.0 s before leaving "checking"
constexpr int kEnvMinLag = 33;                // 0.33 s at 100 Hz
constexpr int kEnvMaxLag = 150;               // 1.50 s at 100 Hz

constexpr size_t kMaxLookaheadSamples = 256;  // covers >= 2 ms up to 128 kHz

constexpr double kClipSampleThreshold = 0.999;

inline double sanitize_double(double x) {
    return std::isfinite(x) ? x : 0.0;
}

inline float sanitize_float(float x) {
    return std::isfinite(x) ? x : 0.0f;
}

inline float clamp_float(float x, float lo, float hi) {
    if (x < lo) return lo;
    if (x > hi) return hi;
    return x;
}

inline double clamp_double(double x, double lo, double hi) {
    if (x < lo) return lo;
    if (x > hi) return hi;
    return x;
}

struct Biquad {
    double b0 = 1.0, b1 = 0.0, b2 = 0.0;
    double a1 = 0.0, a2 = 0.0;
    double z1 = 0.0, z2 = 0.0;

    void reset() {
        z1 = 0.0;
        z2 = 0.0;
    }

    void set_lowpass(double fs, double fc, double q) {
        fc = clamp_double(fc, 1.0, 0.45 * fs);
        const double k = std::tan(kPi * fc / fs);
        const double k2 = k * k;
        const double norm = 1.0 / (1.0 + k / q + k2);
        b0 = k2 * norm;
        b1 = 2.0 * b0;
        b2 = b0;
        a1 = 2.0 * (k2 - 1.0) * norm;
        a2 = (1.0 - k / q + k2) * norm;
    }

    void set_highpass(double fs, double fc, double q) {
        fc = clamp_double(fc, 1.0, 0.45 * fs);
        const double k = std::tan(kPi * fc / fs);
        const double k2 = k * k;
        const double norm = 1.0 / (1.0 + k / q + k2);
        b0 = norm;
        b1 = -2.0 * norm;
        b2 = norm;
        a1 = 2.0 * (k2 - 1.0) * norm;
        a2 = (1.0 - k / q + k2) * norm;
    }

    double process(double x) {
        const double y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        if (std::fabs(z1) < kDenormFloor) z1 = 0.0;
        if (std::fabs(z2) < kDenormFloor) z2 = 0.0;
        if (!std::isfinite(y) || !std::isfinite(z1) || !std::isfinite(z2)) {
            reset();
            return 0.0;
        }
        return y;
    }
};

// 4th-order Butterworth high-pass cascaded with 4th-order Butterworth low-pass.
struct Bandpass8 {
    Biquad hp1, hp2, lp1, lp2;
    bool bypass = false;

    void reset() {
        hp1.reset();
        hp2.reset();
        lp1.reset();
        lp2.reset();
    }

    void configure_bypass() {
        bypass = true;
        reset();
    }

    void configure(double fs, double f_lo, double f_hi) {
        bypass = false;
        hp1.set_highpass(fs, f_lo, kButterworthQ1);
        hp2.set_highpass(fs, f_lo, kButterworthQ2);
        lp1.set_lowpass(fs, f_hi, kButterworthQ1);
        lp2.set_lowpass(fs, f_hi, kButterworthQ2);
        reset();
    }

    double process(double x) {
        if (bypass) return x;
        double y = hp1.process(x);
        y = hp2.process(y);
        y = lp1.process(y);
        y = lp2.process(y);
        return y;
    }
};

struct Highpass4 {
    Biquad hp1, hp2;

    void reset() {
        hp1.reset();
        hp2.reset();
    }

    void configure(double fs, double fc) {
        hp1.set_highpass(fs, fc, kButterworthQ1);
        hp2.set_highpass(fs, fc, kButterworthQ2);
        reset();
    }

    double process(double x) {
        return hp2.process(hp1.process(x));
    }
};

// Returns required limiter gain reduction in dB (<= 0) for peak amplitude p >= 0.
double soft_knee_gr_db(double p) {
    if (p <= 1.0e-9) return 0.0;
    const double p_db = 20.0 * std::log10(p);
    const double lo = kCeilingDb - kKneeHalfWidthDb;
    const double hi = kCeilingDb + kKneeHalfWidthDb;
    if (p_db <= lo) return 0.0;
    if (p_db >= hi) return kCeilingDb - p_db;
    const double d = p_db - lo;
    const double out_db = p_db - (d * d) / (4.0 * kKneeHalfWidthDb);
    return out_db - p_db;
}

enum KnockState {
    KNOCK_IDLE = 0,
    KNOCK_MUTE_RAMP = 1,
    KNOCK_HOLD = 2,
    KNOCK_RETURN_RAMP = 3,
    KNOCK_COOLDOWN = 4
};

struct DequeEntry {
    uint64_t idx;
    double abs_val;
};

struct TraceQueue {
    ps_trace_batch_t slots[PS_TRACE_QUEUE_CAP];
    std::atomic<uint32_t> write_idx{0};
    std::atomic<uint32_t> read_idx{0};

    void reset() {
        write_idx.store(0, std::memory_order_relaxed);
        read_idx.store(0, std::memory_order_relaxed);
    }

    void push(const ps_trace_batch_t &batch) {
        const uint32_t w = write_idx.load(std::memory_order_relaxed);
        const uint32_t r = read_idx.load(std::memory_order_acquire);
        if ((w - r) >= PS_TRACE_QUEUE_CAP) {
            return; // drop batch rather than blocking audio thread
        }
        slots[w & (PS_TRACE_QUEUE_CAP - 1)] = batch;
        write_idx.store(w + 1, std::memory_order_release);
    }

    bool pop(ps_trace_batch_t *out) {
        const uint32_t r = read_idx.load(std::memory_order_relaxed);
        const uint32_t w = write_idx.load(std::memory_order_acquire);
        if (r == w) return false;
        *out = slots[r & (PS_TRACE_QUEUE_CAP - 1)];
        read_idx.store(r + 1, std::memory_order_release);
        return true;
    }
};

void configure_filter_bank(Bandpass8 &bp, double fs, int filter) {
    switch (filter) {
        case PS_FILTER_RAW:
            bp.configure_bypass();
            break;
        case PS_FILTER_BELL:
            bp.configure(fs, 25.0, 300.0);
            break;
        case PS_FILTER_DIAPHRAGM:
            bp.configure(fs, 170.0, 850.0);
            break;
        case PS_FILTER_WIDE:
        default:
            bp.configure(fs, 60.0, 1400.0);
            break;
    }
}

uint32_t round_up_pow2(uint32_t v) {
    if (v < 256u) v = 256u;
    if (v > PS_RING_MAX_CAPACITY) v = PS_RING_MAX_CAPACITY;
    uint32_t p = 1u;
    while (p < v) p <<= 1;
    return p;
}

} // namespace

struct ps_dsp {
    double sample_rate = 48000.0;

    // Control targets written atomically from non-audio threads.
    std::atomic<int> target_filter{PS_FILTER_WIDE};
    std::atomic<double> target_gain_db{0.0};

    // All four filter banks stay warmed so rapid switches never click or step.
    Bandpass8 banks[PS_FILTER_COUNT];
    int active_filter = PS_FILTER_WIDE;
    double weights[PS_FILTER_COUNT] = {0.0, 0.0, 0.0, 1.0};
    double start_weights[PS_FILTER_COUNT] = {0.0, 0.0, 0.0, 1.0};
    double end_weights[PS_FILTER_COUNT] = {0.0, 0.0, 0.0, 1.0};
    int xfade_len = 960;
    int xfade_pos = 960;

    // User gain ramp (10 ms in dB, only active when user changes gain).
    double cur_gain_db = 0.0;
    double start_gain_db = 0.0;
    double end_gain_db = 0.0;
    double cur_gain_lin = 1.0;
    int gain_ramp_len = 480;
    int gain_ramp_pos = 480;
    double last_applied_gain = 1.0;

    // 2 ms look-ahead limiter with monotonic max deque.
    double delay_buf[kMaxLookaheadSamples] = {};
    DequeEntry max_deque[kMaxLookaheadSamples + 2] = {};
    size_t delay_len = 96;
    size_t delay_write = 0;
    size_t dq_head = 0;
    size_t dq_tail = 0;
    uint64_t sample_seq = 0;

    double lim_gain = 1.0;
    double lim_attack_coeff = 0.0;
    double lim_release_coeff = 0.0;
    bool lim_active = false;
    std::atomic<uint64_t> limiter_hits{0};
    std::atomic<uint32_t> max_lim_red_mdb{0};

    // Knock guard state machine with 1.5 s bucketed raw peak hold (no moving average).
    int knock_state = KNOCK_IDLE;
    int knock_counter = 0;
    int knock_mute_len = 96;       // 2 ms
    int knock_hold_len = 7200;     // 150 ms
    int knock_return_len = 2400;   // 50 ms
    int knock_rearm_len = 4800;    // 100 ms calm window after sustained loud sound
    double knock_gain = 1.0;
    double knock_start_gain = 1.0;
    std::atomic<int> knock_muted_flag{0};
    double knock_bucket_len = 2400.0; // 50 ms
    double knock_bucket_acc = 0.0;
    double knock_cur_bucket_peak = 0.0;
    double knock_pending_bucket_peak = 0.0; // 1-bucket delay prevents a knock rising edge polluting its own baseline
    double knock_peak_buckets[kKnockBucketCount] = {};
    int knock_bucket_idx = 0;
    double knock_baseline_peak = 0.0;
    double knock_recent_raw_peak = 0.0;
    int knock_recent_hold_len = 1200; // 25 ms peak hold for filter group delay alignment
    int knock_recent_hold_left = 0;

    // Trace decimator (200 min/max pairs/s, 10 pairs per batch).
    double samples_per_pair = 240.0;
    double pair_acc = 0.0;
    float cur_min = 0.0f;
    float cur_max = 0.0f;
    bool cur_has_sample = false;
    ps_trace_batch_t cur_batch = {};
    double batch_start_sec = 0.0;
    TraceQueue trace_queue;

    // Quality detector front-end (100 Hz IIR-smoothed envelope; autocorrelation runs off audio thread).
    Bandpass8 q_band;
    Highpass4 q_high;
    double q_band_env_sq = 0.0;
    double q_high_env_sq = 0.0;
    double q_env_alpha = 0.01;
    double q_samples_per_tick = 480.0;
    double q_tick_acc = 0.0;
    uint32_t q_tick_clips = 0;
    uint32_t q_tick_samples = 0;

    float q_band_ring[kEnvCap] = {};
    float q_high_ring[kEnvCap] = {};
    uint32_t q_clip_ring[kEnvCap] = {};
    uint32_t q_samp_ring[kEnvCap] = {};
    std::atomic<uint64_t> q_write_count{0};

    // Telemetry.
    std::atomic<uint64_t> total_samples{0};
    std::atomic<uint64_t> clipped_samples{0};

    void init_params(double fs, int initial_filter, double initial_gain_db) {
        sample_rate = clamp_double(fs, 8000.0, 96000.0);
        const int f = (initial_filter >= 0 && initial_filter < PS_FILTER_COUNT) ? initial_filter : PS_FILTER_WIDE;
        const double g = clamp_double(initial_gain_db, kMinGainDb, kMaxGainDb);

        target_filter.store(f, std::memory_order_relaxed);
        target_gain_db.store(g, std::memory_order_relaxed);

        xfade_len = std::max(1, static_cast<int>(std::llround(0.020 * sample_rate)));
        gain_ramp_len = std::max(1, static_cast<int>(std::llround(0.010 * sample_rate)));
        delay_len = std::clamp(static_cast<size_t>(std::llround(0.002 * sample_rate)), size_t(1), kMaxLookaheadSamples - 1);

        lim_attack_coeff = std::exp(-1.0 / std::max(1.0, 0.0003 * sample_rate));
        lim_release_coeff = std::exp(-1.0 / std::max(1.0, 0.015 * sample_rate));

        knock_mute_len = std::max(1, static_cast<int>(std::llround(0.002 * sample_rate)));
        knock_hold_len = std::max(1, static_cast<int>(std::llround(0.150 * sample_rate)));
        knock_return_len = std::max(1, static_cast<int>(std::llround(0.050 * sample_rate)));
        knock_rearm_len = std::max(1, static_cast<int>(std::llround(0.100 * sample_rate)));
        knock_bucket_len = std::max(1.0, 0.050 * sample_rate);
        knock_recent_hold_len = std::max(1, static_cast<int>(std::llround(0.025 * sample_rate)));

        samples_per_pair = sample_rate / static_cast<double>(PS_TRACE_RATE_HZ);
        q_samples_per_tick = sample_rate / static_cast<double>(kEnvRateHz);
        // Single-pole IIR low-pass (~15 Hz cutoff) for envelope energy without moving average.
        q_env_alpha = 1.0 - std::exp(-2.0 * kPi * 15.0 / sample_rate);

        reset_state(f, g);
    }

    void reset_state(int f, double g) {
        for (int i = 0; i < PS_FILTER_COUNT; ++i) {
            configure_filter_bank(banks[i], sample_rate, i);
            weights[i] = (i == f) ? 1.0 : 0.0;
            start_weights[i] = weights[i];
            end_weights[i] = weights[i];
        }
        active_filter = f;
        xfade_pos = xfade_len;

        cur_gain_db = g;
        start_gain_db = g;
        end_gain_db = g;
        cur_gain_lin = std::pow(10.0, g / 20.0);
        gain_ramp_pos = gain_ramp_len;
        last_applied_gain = cur_gain_lin;

        std::memset(delay_buf, 0, sizeof(delay_buf));
        delay_write = 0;
        dq_head = 0;
        dq_tail = 0;
        sample_seq = 0;

        lim_gain = 1.0;
        lim_active = false;
        limiter_hits.store(0, std::memory_order_relaxed);
        max_lim_red_mdb.store(0, std::memory_order_relaxed);

        knock_state = KNOCK_IDLE;
        knock_counter = 0;
        knock_gain = 1.0;
        knock_start_gain = 1.0;
        knock_muted_flag.store(0, std::memory_order_relaxed);
        knock_bucket_acc = 0.0;
        knock_cur_bucket_peak = 0.0;
        knock_pending_bucket_peak = 0.0;
        std::memset(knock_peak_buckets, 0, sizeof(knock_peak_buckets));
        knock_bucket_idx = 0;
        knock_baseline_peak = 0.0;
        knock_recent_raw_peak = 0.0;
        knock_recent_hold_left = 0;

        pair_acc = 0.0;
        cur_min = 0.0f;
        cur_max = 0.0f;
        cur_has_sample = false;
        std::memset(&cur_batch, 0, sizeof(cur_batch));
        cur_batch.rate_hz = PS_TRACE_RATE_HZ;
        batch_start_sec = 0.0;
        trace_queue.reset();

        q_band.configure(sample_rate, 25.0, 150.0);
        q_high.configure(sample_rate, 200.0);
        q_band_env_sq = 0.0;
        q_high_env_sq = 0.0;
        q_tick_acc = 0.0;
        q_tick_clips = 0;
        q_tick_samples = 0;
        std::memset(q_band_ring, 0, sizeof(q_band_ring));
        std::memset(q_high_ring, 0, sizeof(q_high_ring));
        std::memset(q_clip_ring, 0, sizeof(q_clip_ring));
        std::memset(q_samp_ring, 0, sizeof(q_samp_ring));
        q_write_count.store(0, std::memory_order_relaxed);

        total_samples.store(0, std::memory_order_relaxed);
        clipped_samples.store(0, std::memory_order_relaxed);
    }

    void begin_filter_xfade(int new_filter) {
        if (new_filter == active_filter) return;
        active_filter = new_filter;
        for (int i = 0; i < PS_FILTER_COUNT; ++i) {
            start_weights[i] = weights[i];
            end_weights[i] = (i == new_filter) ? 1.0 : 0.0;
        }
        xfade_pos = 0;
    }

    void begin_gain_ramp(double new_gain_db) {
        if (std::fabs(new_gain_db - end_gain_db) < 1.0e-9) return;
        start_gain_db = cur_gain_db;
        end_gain_db = new_gain_db;
        gain_ramp_pos = 0;
    }

    double push_lookahead_and_get_window_peak(double x, double &delayed_out) {
        const size_t cap = kMaxLookaheadSamples + 2;
        const uint64_t idx = sample_seq++;
        const double abs_x = std::fabs(x);

        // Evict entries older than delay_len + 1 samples so window covers [idx - delay_len, idx].
        while (dq_head != dq_tail) {
            const uint64_t oldest = max_deque[dq_head].idx;
            if (idx > oldest && (idx - oldest) > delay_len) {
                dq_head = (dq_head + 1) % cap;
            } else {
                break;
            }
        }
        while (dq_head != dq_tail) {
            const size_t back = (dq_tail + cap - 1) % cap;
            if (max_deque[back].abs_val <= abs_x) {
                dq_tail = back;
            } else {
                break;
            }
        }
        max_deque[dq_tail] = {idx, abs_x};
        dq_tail = (dq_tail + 1) % cap;

        const size_t read_pos = (delay_write + kMaxLookaheadSamples - delay_len) % kMaxLookaheadSamples;
        delayed_out = delay_buf[read_pos];
        delay_buf[delay_write] = x;
        delay_write = (delay_write + 1) % kMaxLookaheadSamples;

        return max_deque[dq_head].abs_val;
    }
};

struct ps_ring {
    float buf[PS_RING_MAX_CAPACITY] = {};
    uint32_t capacity = 16384;
    uint32_t mask = 16383;
    double sample_rate = 48000.0;
    double target_fill_samples = 960.0;

    std::atomic<uint64_t> write_idx{0};
    std::atomic<uint64_t> read_idx{0};
    uint64_t read_cursor = 0; // consumer-local read head (pinned behind xfade_old_r during stall drop)
    double frac = 0.0;
    bool priming = true;

    // 5 ms crossfade state for stall overfill drops (consumer thread only).
    bool xfade_active = false;
    uint32_t xfade_len = 240;
    uint32_t xfade_pos = 0;
    uint64_t xfade_old_r = 0;
    double xfade_old_frac = 0.0;

    // Drift corrector PI state (consumer thread only).
    double smoothed_err = 0.0;
    double integral_err = 0.0;
    double err_alpha = 0.00004;
    double kp = 1.3e-5;
    double ki = 4.3e-11;
    double last_step = 1.0;

    std::atomic<uint64_t> underruns{0};
    std::atomic<uint64_t> overruns{0};
    std::atomic<double> last_fill_ms{0.0};
    std::atomic<double> last_drift_ms{0.0};
    std::atomic<double> last_step_atomic{1.0};

    void init(uint32_t cap_pow2, double fs, double target_ms) {
        capacity = round_up_pow2(cap_pow2);
        mask = capacity - 1;
        sample_rate = clamp_double(fs, 8000.0, 96000.0);
        xfade_len = std::max<uint32_t>(1u, static_cast<uint32_t>(std::llround(0.005 * sample_rate)));
        set_target(target_ms);
        reset();
    }

    void set_target(double target_ms) {
        const double max_ms = (static_cast<double>(capacity) * 0.5) * 1000.0 / sample_rate;
        const double clamped_ms = clamp_double(target_ms, 2.0, std::max(2.0, max_ms));
        target_fill_samples = clamped_ms * 0.001 * sample_rate;
        // Gentle critically damped loop (~0.05 Hz natural frequency) so drift correction is inaudible.
        const double omega_n = 2.0 * kPi * 0.05 / sample_rate;
        kp = 2.0 * omega_n;
        ki = omega_n * omega_n;
        err_alpha = 1.0 - std::exp(-1.0 / (0.5 * sample_rate));
    }

    void reset() {
        std::memset(buf, 0, sizeof(buf));
        write_idx.store(0, std::memory_order_relaxed);
        read_idx.store(0, std::memory_order_relaxed);
        read_cursor = 0;
        frac = 0.0;
        priming = true;
        xfade_active = false;
        xfade_pos = 0;
        xfade_old_r = 0;
        xfade_old_frac = 0.0;
        smoothed_err = 0.0;
        integral_err = 0.0;
        last_step = 1.0;
        underruns.store(0, std::memory_order_relaxed);
        overruns.store(0, std::memory_order_relaxed);
        last_fill_ms.store(0.0, std::memory_order_relaxed);
        last_drift_ms.store(0.0, std::memory_order_relaxed);
        last_step_atomic.store(1.0, std::memory_order_relaxed);
    }
};

extern "C" {

ps_dsp_t *ps_dsp_create(double sample_rate, int initial_filter, double initial_gain_db) {
    ps_dsp_t *dsp = new (std::nothrow) ps_dsp();
    if (!dsp) return nullptr;
    dsp->init_params(sample_rate, initial_filter, initial_gain_db);
    return dsp;
}

void ps_dsp_destroy(ps_dsp_t *dsp) {
    delete dsp;
}

void ps_dsp_reset(ps_dsp_t *dsp) {
    if (!dsp) return;
    dsp->reset_state(dsp->target_filter.load(std::memory_order_relaxed),
                     dsp->target_gain_db.load(std::memory_order_relaxed));
}

void ps_dsp_set_filter(ps_dsp_t *dsp, int filter) {
    if (!dsp) return;
    if (filter < 0 || filter >= PS_FILTER_COUNT) return;
    dsp->target_filter.store(filter, std::memory_order_release);
}

int ps_dsp_get_filter(const ps_dsp_t *dsp) {
    if (!dsp) return PS_FILTER_WIDE;
    return dsp->target_filter.load(std::memory_order_acquire);
}

void ps_dsp_set_gain_db(ps_dsp_t *dsp, double gain_db) {
    if (!dsp) return;
    const double g = clamp_double(sanitize_double(gain_db), kMinGainDb, kMaxGainDb);
    dsp->target_gain_db.store(g, std::memory_order_release);
}

double ps_dsp_get_gain_db(const ps_dsp_t *dsp) {
    if (!dsp) return 0.0;
    return dsp->target_gain_db.load(std::memory_order_acquire);
}

void ps_dsp_process(ps_dsp_t *dsp, const float *in_samples, float *out_samples, size_t count) {
    if (!dsp || !in_samples || count == 0) return;

    const int desired_filter = dsp->target_filter.load(std::memory_order_acquire);
    if (desired_filter != dsp->active_filter) {
        dsp->begin_filter_xfade(desired_filter);
    }
    const double desired_gain_db = dsp->target_gain_db.load(std::memory_order_acquire);
    dsp->begin_gain_ramp(desired_gain_db);

    uint64_t total = dsp->total_samples.load(std::memory_order_relaxed);
    uint64_t clips = dsp->clipped_samples.load(std::memory_order_relaxed);
    uint64_t lim_hits = dsp->limiter_hits.load(std::memory_order_relaxed);
    uint64_t q_writes = dsp->q_write_count.load(std::memory_order_relaxed);
    double block_max_red_db = 0.0;

    for (size_t i = 0; i < count; ++i) {
        const double raw = sanitize_double(static_cast<double>(in_samples[i]));
        const double raw_abs = std::fabs(raw);

        const bool is_clip = (raw_abs >= kClipSampleThreshold);
        if (is_clip) {
            ++clips;
            ++dsp->q_tick_clips;
        }
        ++dsp->q_tick_samples;
        ++total;

        // Quality front-end bands on raw input.
        const double qb = dsp->q_band.process(raw);
        const double qh = dsp->q_high.process(raw);
        dsp->q_band_env_sq += dsp->q_env_alpha * (qb * qb - dsp->q_band_env_sq);
        dsp->q_high_env_sq += dsp->q_env_alpha * (qh * qh - dsp->q_high_env_sq);
        dsp->q_tick_acc += 1.0;
        if (dsp->q_tick_acc >= dsp->q_samples_per_tick) {
            dsp->q_tick_acc -= dsp->q_samples_per_tick;
            const size_t slot = static_cast<size_t>(q_writes % kEnvCap);
            dsp->q_band_ring[slot] = static_cast<float>(std::sqrt(std::max(0.0, dsp->q_band_env_sq)));
            dsp->q_high_ring[slot] = static_cast<float>(std::sqrt(std::max(0.0, dsp->q_high_env_sq)));
            dsp->q_clip_ring[slot] = dsp->q_tick_clips;
            dsp->q_samp_ring[slot] = dsp->q_tick_samples;
            dsp->q_tick_clips = 0;
            dsp->q_tick_samples = 0;
            ++q_writes;
        }

        // Advance filter bank crossfade (20 ms raised cosine).
        if (dsp->xfade_pos < dsp->xfade_len) {
            ++dsp->xfade_pos;
            const double alpha = 0.5 * (1.0 - std::cos(kPi * static_cast<double>(dsp->xfade_pos) / static_cast<double>(dsp->xfade_len)));
            for (int f = 0; f < PS_FILTER_COUNT; ++f) {
                dsp->weights[f] = dsp->start_weights[f] + alpha * (dsp->end_weights[f] - dsp->start_weights[f]);
            }
            if (dsp->xfade_pos >= dsp->xfade_len) {
                for (int f = 0; f < PS_FILTER_COUNT; ++f) {
                    dsp->weights[f] = dsp->end_weights[f];
                }
            }
        }

        double filtered = 0.0;
        for (int f = 0; f < PS_FILTER_COUNT; ++f) {
            const double bo = dsp->banks[f].process(raw);
            if (dsp->weights[f] > 0.0) {
                filtered += dsp->weights[f] * bo;
            }
        }
        filtered = sanitize_double(filtered);

        // Trace decimator uses filtered signal BEFORE user gain.
        const float trace_sample = clamp_float(static_cast<float>(filtered), -1.0f, 1.0f);
        if (!dsp->cur_has_sample) {
            dsp->cur_min = trace_sample;
            dsp->cur_max = trace_sample;
            dsp->cur_has_sample = true;
        } else {
            if (trace_sample < dsp->cur_min) dsp->cur_min = trace_sample;
            if (trace_sample > dsp->cur_max) dsp->cur_max = trace_sample;
        }
        const float raw_pk_f = clamp_float(static_cast<float>(raw_abs), 0.0f, 1.0f);
        if (raw_pk_f > dsp->cur_batch.raw_peak) {
            dsp->cur_batch.raw_peak = raw_pk_f;
        }
        dsp->pair_acc += 1.0;
        if (dsp->pair_acc >= dsp->samples_per_pair) {
            dsp->pair_acc -= dsp->samples_per_pair;
            if (dsp->cur_batch.count == 0) {
                dsp->batch_start_sec = static_cast<double>(total) / dsp->sample_rate;
            }
            const uint32_t idx = dsp->cur_batch.count;
            dsp->cur_batch.min_vals[idx] = dsp->cur_min;
            dsp->cur_batch.max_vals[idx] = dsp->cur_max;
            dsp->cur_batch.count = idx + 1;
            dsp->cur_has_sample = false;
            if (dsp->cur_batch.count >= PS_TRACE_BATCH_PAIRS) {
                dsp->cur_batch.t_sec = dsp->batch_start_sec;
                dsp->cur_batch.rate_hz = PS_TRACE_RATE_HZ;
                dsp->trace_queue.push(dsp->cur_batch);
                std::memset(&dsp->cur_batch, 0, sizeof(dsp->cur_batch));
                dsp->cur_batch.rate_hz = PS_TRACE_RATE_HZ;
            }
        }

        // Fixed user gain, ramped over 10 ms only when the user changes it.
        if (dsp->gain_ramp_pos < dsp->gain_ramp_len) {
            ++dsp->gain_ramp_pos;
            const double t = static_cast<double>(dsp->gain_ramp_pos) / static_cast<double>(dsp->gain_ramp_len);
            dsp->cur_gain_db = dsp->start_gain_db + t * (dsp->end_gain_db - dsp->start_gain_db);
            dsp->cur_gain_lin = std::pow(10.0, dsp->cur_gain_db / 20.0);
        } else if (dsp->cur_gain_db != dsp->end_gain_db) {
            dsp->cur_gain_db = dsp->end_gain_db;
            dsp->cur_gain_lin = std::pow(10.0, dsp->cur_gain_db / 20.0);
        }
        const double gained = filtered * dsp->cur_gain_lin;

        // 2 ms look-ahead soft-knee limiter.
        double delayed = 0.0;
        const double window_peak = dsp->push_lookahead_and_get_window_peak(gained, delayed);
        const double needed_gr_db = soft_knee_gr_db(window_peak);
        const double target_lim_gain = (needed_gr_db < 0.0) ? std::pow(10.0, needed_gr_db / 20.0) : 1.0;

        if (target_lim_gain < dsp->lim_gain) {
            dsp->lim_gain = dsp->lim_attack_coeff * dsp->lim_gain + (1.0 - dsp->lim_attack_coeff) * target_lim_gain;
        } else {
            dsp->lim_gain = dsp->lim_release_coeff * dsp->lim_gain + (1.0 - dsp->lim_release_coeff) * target_lim_gain;
            if (target_lim_gain >= 1.0 && (1.0 - dsp->lim_gain) < 1.0e-4) {
                dsp->lim_gain = 1.0;
            }
        }
        // Guarantee delayed sample itself cannot exceed ceiling even during attack slope.
        const double delayed_abs = std::fabs(delayed);
        if (delayed_abs * dsp->lim_gain > kCeilingLin) {
            dsp->lim_gain = kCeilingLin / delayed_abs;
        }

        const bool now_lim = (needed_gr_db < -0.1);
        if (now_lim && !dsp->lim_active) {
            ++lim_hits;
        }
        dsp->lim_active = now_lim;

        const double actual_red_db = (dsp->lim_gain < 1.0) ? (-20.0 * std::log10(std::max(dsp->lim_gain, 1.0e-6))) : 0.0;
        if (actual_red_db > block_max_red_db) {
            block_max_red_db = actual_red_db;
        }

        // Track recent raw peak (25 ms hold) and prior 1.5 s raw peak baseline (delayed 1 bucket).
        if (raw_abs >= dsp->knock_recent_raw_peak) {
            dsp->knock_recent_raw_peak = raw_abs;
            dsp->knock_recent_hold_left = dsp->knock_recent_hold_len;
        } else if (dsp->knock_recent_hold_left > 0) {
            --dsp->knock_recent_hold_left;
        } else {
            dsp->knock_recent_raw_peak = raw_abs;
        }
        if (raw_abs > dsp->knock_cur_bucket_peak) {
            dsp->knock_cur_bucket_peak = raw_abs;
        }
        dsp->knock_bucket_acc += 1.0;
        if (dsp->knock_bucket_acc >= dsp->knock_bucket_len) {
            dsp->knock_bucket_acc -= dsp->knock_bucket_len;
            dsp->knock_peak_buckets[dsp->knock_bucket_idx] = dsp->knock_pending_bucket_peak;
            dsp->knock_bucket_idx = (dsp->knock_bucket_idx + 1) % kKnockBucketCount;
            dsp->knock_pending_bucket_peak = dsp->knock_cur_bucket_peak;
            dsp->knock_cur_bucket_peak = 0.0;
            double mx = 0.0;
            for (int b = 0; b < kKnockBucketCount; ++b) {
                if (dsp->knock_peak_buckets[b] > mx) mx = dsp->knock_peak_buckets[b];
            }
            dsp->knock_baseline_peak = mx;
        }

        const bool is_knock = (needed_gr_db < kKnockThresholdDb)
            && (dsp->knock_recent_raw_peak > kKnockMinRawPeak)
            && (dsp->knock_recent_raw_peak >= kKnockJumpRatio * dsp->knock_baseline_peak);

        // Knock guard: only real sudden knocks trigger the 2 ms mute / 150 ms hold / 50 ms return.
        switch (dsp->knock_state) {
            case KNOCK_IDLE:
                dsp->knock_gain = 1.0;
                if (is_knock) {
                    dsp->knock_state = KNOCK_MUTE_RAMP;
                    dsp->knock_counter = 0;
                    dsp->knock_start_gain = dsp->knock_gain;
                    dsp->knock_muted_flag.store(1, std::memory_order_relaxed);
                }
                break;
            case KNOCK_MUTE_RAMP:
                ++dsp->knock_counter;
                dsp->knock_gain = dsp->knock_start_gain * (1.0 - static_cast<double>(dsp->knock_counter) / static_cast<double>(dsp->knock_mute_len));
                if (dsp->knock_gain < 0.0) dsp->knock_gain = 0.0;
                if (dsp->knock_counter >= dsp->knock_mute_len) {
                    dsp->knock_gain = 0.0;
                    dsp->knock_state = KNOCK_HOLD;
                    dsp->knock_counter = 0;
                }
                break;
            case KNOCK_HOLD:
                dsp->knock_gain = 0.0;
                ++dsp->knock_counter;
                if (dsp->knock_counter >= dsp->knock_hold_len) {
                    dsp->knock_state = KNOCK_RETURN_RAMP;
                    dsp->knock_counter = 0;
                }
                break;
            case KNOCK_RETURN_RAMP:
                ++dsp->knock_counter;
                dsp->knock_gain = static_cast<double>(dsp->knock_counter) / static_cast<double>(dsp->knock_return_len);
                if (dsp->knock_gain > 1.0) dsp->knock_gain = 1.0;
                if (dsp->knock_counter >= dsp->knock_return_len) {
                    dsp->knock_gain = 1.0;
                    dsp->knock_muted_flag.store(0, std::memory_order_relaxed);
                    if (is_knock) {
                        // Sustained loud input: release to plain limiting until input calms down.
                        dsp->knock_state = KNOCK_COOLDOWN;
                        dsp->knock_counter = 0;
                    } else {
                        dsp->knock_state = KNOCK_IDLE;
                        dsp->knock_counter = 0;
                    }
                }
                break;
            case KNOCK_COOLDOWN:
                dsp->knock_gain = 1.0;
                if (needed_gr_db > kKnockClearDb) {
                    ++dsp->knock_counter;
                    if (dsp->knock_counter >= dsp->knock_rearm_len) {
                        dsp->knock_state = KNOCK_IDLE;
                        dsp->knock_counter = 0;
                    }
                } else {
                    dsp->knock_counter = 0;
                }
                break;
        }

        const double total_gain = dsp->cur_gain_lin * dsp->lim_gain * dsp->knock_gain;
        dsp->last_applied_gain = total_gain;

        if (out_samples) {
            double y = delayed * dsp->lim_gain * dsp->knock_gain;
            if (!std::isfinite(y)) y = 0.0;
            if (y > kCeilingLin) y = kCeilingLin;
            if (y < -kCeilingLin) y = -kCeilingLin;
            out_samples[i] = static_cast<float>(y);
        }
    }

    if (block_max_red_db > 0.0) {
        const uint32_t mdb = static_cast<uint32_t>(std::min<double>(120000.0, std::lround(block_max_red_db * 1000.0)));
        uint32_t prev = dsp->max_lim_red_mdb.load(std::memory_order_relaxed);
        while (mdb > prev && !dsp->max_lim_red_mdb.compare_exchange_weak(prev, mdb, std::memory_order_release, std::memory_order_relaxed)) {
        }
    }

    dsp->total_samples.store(total, std::memory_order_relaxed);
    dsp->clipped_samples.store(clips, std::memory_order_relaxed);
    dsp->limiter_hits.store(lim_hits, std::memory_order_relaxed);
    dsp->q_write_count.store(q_writes, std::memory_order_release);
}

// Medium clean, chosen by ear on a real phone recording. Works at about 2 kHz in 80 ms windows. Each pitch band is turned
// down only while it is no louder than that band's own steady background, never by more than 10 dB, never up.
static void clean_offline(double fs, const float *in, float *out, size_t count) {
    constexpr int W = 160, H = 40, B = W / 2 + 1;
    const double floor_gain = std::pow(10.0, -10.0 / 20.0);
    const size_t dec = std::max<size_t>(1, static_cast<size_t>(std::llround(fs / 2000.0)));
    Bandpass8 bp;
    bp.configure(fs, 30.0, 200.0);
    std::vector<double> low;
    low.reserve(count / dec + 1);
    for (size_t i = 0; i < count; ++i) {
        const double y = bp.process(sanitize_double(in[i]));
        if (i % dec == 0) low.push_back(y);
    }
    const size_t n = low.size();
    std::vector<double> pad(n + 2 * W, 0.0);
    std::copy(low.begin(), low.end(), pad.begin() + W);
    const size_t frames = (pad.size() - W) / H + 1;

    double win[W], cs[W], sn[W];
    for (int i = 0; i < W; ++i) {
        win[i] = std::sqrt(0.5 * (1.0 - std::cos(2.0 * kPi * i / W)));
        cs[i] = std::cos(2.0 * kPi * i / W);
        sn[i] = std::sin(2.0 * kPi * i / W);
    }
    std::vector<double> re(frames * B), im(frames * B), pw(frames * B), gain(frames * B);
    for (size_t t = 0; t < frames; ++t) {
        const double *x = &pad[t * H];
        for (int k = 0; k < B; ++k) {
            double a = 0.0, b = 0.0;
            for (int i = 0; i < W; ++i) {
                const double v = x[i] * win[i];
                a += v * cs[(k * i) % W];
                b -= v * sn[(k * i) % W];
            }
            re[t * B + k] = a;
            im[t * B + k] = b;
            pw[t * B + k] = a * a + b * b;
        }
    }
    std::vector<double> sorted(frames);
    for (int k = 0; k < B; ++k) {
        for (size_t t = 0; t < frames; ++t) {
            sorted[t] = pw[t * B + k] + (k > 0 ? pw[t * B + k - 1] : 0.0) + (k + 1 < B ? pw[t * B + k + 1] : 0.0);
        }
        const size_t mid = (frames * 35) / 100;
        std::nth_element(sorted.begin(), sorted.begin() + static_cast<std::ptrdiff_t>(mid), sorted.end());
        const double noise = std::max(1.0e-18, sorted[mid] / 3.0 * 1.6);
        double before = 0.0;
        for (size_t t = 0; t < frames; ++t) {
            const double post = pw[t * B + k] / noise;
            const double prior = 0.9 * before + 0.1 * std::max(post - 1.0, 0.0);
            const double g = std::max(prior / (1.0 + prior), floor_gain);
            before = g * g * post;
            gain[t * B + k] = g;
        }
        // Open one step early and close gently, so the start and tail of each beat are kept.
        for (size_t t = 0; t + 1 < frames; ++t) gain[t * B + k] = std::max(gain[t * B + k], gain[(t + 1) * B + k]);
        for (size_t t = frames - 1; t > 0; --t) gain[t * B + k] = std::max(gain[t * B + k], 0.7 * gain[(t - 1) * B + k]);
    }
    std::vector<double> sum(pad.size(), 0.0), norm(pad.size(), 0.0);
    for (size_t t = 0; t < frames; ++t) {
        for (int i = 0; i < W; ++i) {
            double v = 0.0;
            for (int k = 0; k < B; ++k) {
                const double g = gain[t * B + k] * ((k == 0 || k == B - 1) ? 1.0 : 2.0);
                v += g * (re[t * B + k] * cs[(k * i) % W] - im[t * B + k] * sn[(k * i) % W]);
            }
            sum[t * H + i] += v / W * win[i];
            norm[t * H + i] += win[i] * win[i];
        }
    }
    for (size_t i = 0; i < n; ++i) low[i] = norm[i + W] > 1.0e-6 ? sum[i + W] / norm[i + W] : 0.0;

    Bandpass8 smooth; // removes the steps left by going back up to the full rate
    smooth.configure(fs, 5.0, 400.0);
    for (size_t i = 0; i < count; ++i) {
        const size_t a = std::min(i / dec, n - 1), b = std::min(a + 1, n - 1);
        const double f = static_cast<double>(i % dec) / static_cast<double>(dec);
        out[i] = clamp_float(static_cast<float>(sanitize_double(smooth.process(low[a] + (low[b] - low[a]) * f))), -1.0f, 1.0f);
    }
}

void ps_dsp_filter_offline(double sample_rate, int filter, const float *in_samples, float *out_samples, size_t count) {
    if (!in_samples || !out_samples || count == 0) return;
    if (filter == PS_FILTER_CLEAN) {
        clean_offline(clamp_double(sample_rate, 8000.0, 96000.0), in_samples, out_samples, count);
        return;
    }
    Bandpass8 bp;
    configure_filter_bank(bp, clamp_double(sample_rate, 8000.0, 96000.0), filter);
    for (size_t i = 0; i < count; ++i) {
        const double x = sanitize_double(static_cast<double>(in_samples[i]));
        const double y = sanitize_double(bp.process(x));
        out_samples[i] = clamp_float(static_cast<float>(y), -1.0f, 1.0f);
    }
}

int ps_dsp_pop_trace_batch(ps_dsp_t *dsp, ps_trace_batch_t *out_batch) {
    if (!dsp || !out_batch) return 0;
    return dsp->trace_queue.pop(out_batch) ? 1 : 0;
}

void ps_dsp_compute_quality(ps_dsp_t *dsp, ps_quality_t *out_quality) {
    if (!out_quality) return;
    out_quality->state = PS_QUALITY_CHECKING;
    out_quality->score = 0.0f;
    out_quality->band_rms = 0.0f;
    out_quality->clipped_pct = 0.0f;
    if (!dsp) return;

    const uint64_t total_ticks = dsp->q_write_count.load(std::memory_order_acquire);
    if (total_ticks < static_cast<uint64_t>(kEnvMinTicks)) {
        out_quality->state = PS_QUALITY_CHECKING;
        out_quality->score = 0.0f;
        out_quality->clipped_pct = static_cast<float>(ps_dsp_get_clipped_pct(dsp));
        return;
    }

    const int n = static_cast<int>(std::min<uint64_t>(total_ticks, static_cast<uint64_t>(kEnvCap)));
    float band[kEnvCap];
    float high[kEnvCap];
    uint64_t clip_sum = 0;
    uint64_t samp_sum = 0;

    const uint64_t start = total_ticks - static_cast<uint64_t>(n);
    for (int i = 0; i < n; ++i) {
        const size_t slot = static_cast<size_t>((start + static_cast<uint64_t>(i)) % kEnvCap);
        band[i] = dsp->q_band_ring[slot];
        high[i] = dsp->q_high_ring[slot];
        if (i >= n - 100) { // last 1 s for clipping check
            clip_sum += dsp->q_clip_ring[slot];
            samp_sum += dsp->q_samp_ring[slot];
        }
    }

    double band_sum = 0.0;
    double band_sq = 0.0;
    double high_sq = 0.0;
    for (int i = 0; i < n; ++i) {
        const double b = band[i];
        const double h = high[i];
        band_sum += b;
        band_sq += b * b;
        high_sq += h * h;
    }
    const double mean = band_sum / static_cast<double>(n);
    const double band_rms = std::sqrt(band_sq / static_cast<double>(n));
    const double high_rms = std::sqrt(high_sq / static_cast<double>(n));
    const double clip_pct = samp_sum > 0 ? (100.0 * static_cast<double>(clip_sum) / static_cast<double>(samp_sum)) : 0.0;

    double var_sum = 0.0;
    double centered[kEnvCap];
    for (int i = 0; i < n; ++i) {
        const double c = static_cast<double>(band[i]) - mean;
        centered[i] = c;
        var_sum += c * c;
    }
    const double stddev = std::sqrt(var_sum / static_cast<double>(n));
    const double cv = (mean > 1.0e-7) ? (stddev / mean) : 0.0;

    // Normalized autocorrelation across repeat periods 0.33 s to 1.50 s.
    // Returns only a periodicity score, never a lag or heart rate.
    double max_corr = 0.0;
    if (var_sum > 1.0e-12 && cv >= 0.15) {
        const int max_lag = std::min(kEnvMaxLag, n - 50);
        for (int lag = kEnvMinLag; lag <= max_lag; ++lag) {
            double num = 0.0;
            double e1 = 0.0;
            double e2 = 0.0;
            const int count = n - lag;
            for (int i = 0; i < count; ++i) {
                const double a = centered[i];
                const double b = centered[i + lag];
                num += a * b;
                e1 += a * a;
                e2 += b * b;
            }
            const double denom = std::sqrt(e1 * e2);
            if (denom > 1.0e-12) {
                const double r = num / denom;
                if (r > max_corr) max_corr = r;
            }
        }
    }

    // Real beats are not evenly spaced (breathing changes the rate), so strict periodicity misses good recordings.
    // Also accept clear, short sounds standing well above the gaps, at least 6 in 4 s and never far apart.
    float sorted[kEnvCap];
    std::copy(band, band + n, sorted);
    std::sort(sorted, sorted + n);
    const double gap_level = std::max(1.0e-9, static_cast<double>(sorted[(n * 4) / 10]));
    const double loud_level = static_cast<double>(sorted[(n * 95) / 100]);
    const double thresh = std::max(3.0 * gap_level, 0.35 * loud_level);
    int sounds = 0, last_on = -1, widest = 0, above = 0;
    bool on = false;
    for (int i = 0; i < n; ++i) {
        const bool now = band[i] > thresh;
        if (now) ++above;
        if (now && !on && (last_on < 0 || i - last_on >= 15)) { // closer than 150 ms is the same sound ringing
            widest = std::max(widest, last_on < 0 ? i : i - last_on);
            last_on = i;
            ++sounds;
        }
        on = now;
    }
    widest = std::max(widest, last_on < 0 ? n : n - last_on);
    const double contrast = loud_level / gap_level;
    const bool clear_beats = contrast >= 4.0 && sounds >= (6 * n) / kEnvCap && sounds <= (20 * n) / kEnvCap &&
                             widest <= 160 && above <= (n * 45) / 100;

    const double level_score = clamp_double((band_rms - 2.0e-4) / 2.8e-3, 0.0, 1.0);
    const double b_energy = band_rms * band_rms;
    const double h_energy = high_rms * high_rms;
    const double snr_score = (b_energy + h_energy) > 1.0e-12 ? (b_energy / (b_energy + h_energy)) : 0.0;
    const double mod_score = clamp_double((cv - 0.15) / 0.35, 0.0, 1.0);
    const double period_score = clamp_double((max_corr - 0.20) / 0.50, 0.0, 1.0);

    double score = level_score * snr_score * (0.25 * mod_score + 0.75 * period_score);
    int state = PS_QUALITY_NOISY;

    if (clip_pct > 0.5) {
        state = PS_QUALITY_CLIPPING;
        score = std::min(score, 0.25);
    } else if (band_rms < 5.0e-4) {
        state = PS_QUALITY_WEAK;
        score = std::min(score, 0.25);
    } else if (snr_score < 0.45) {
        state = PS_QUALITY_NOISY;
        score = std::min(score, 0.45);
    } else if (cv < 0.20) {
        // Flat envelope (for example a steady tone).
        state = PS_QUALITY_NOISY;
        score = std::min(score, 0.30);
    } else if (clear_beats) {
        state = PS_QUALITY_GOOD;
        score = std::max(score, clamp_double(0.5 + 0.05 * (contrast - 4.0), 0.5, 1.0));
    } else if (max_corr >= 0.45 && score >= 0.50) {
        state = PS_QUALITY_GOOD;
    } else if (band_rms < 2.0e-3) {
        state = PS_QUALITY_WEAK;
    } else {
        state = PS_QUALITY_NOISY;
    }

    out_quality->state = state;
    out_quality->score = clamp_float(static_cast<float>(score), 0.0f, 1.0f);
    out_quality->band_rms = static_cast<float>(band_rms);
    out_quality->clipped_pct = static_cast<float>(clip_pct);
}

const char *ps_quality_state_name(int state) {
    switch (state) {
        case PS_QUALITY_GOOD: return "good";
        case PS_QUALITY_WEAK: return "weak";
        case PS_QUALITY_NOISY: return "noisy";
        case PS_QUALITY_CLIPPING: return "clipping";
        case PS_QUALITY_CHECKING:
        default: return "checking";
    }
}

const char *ps_filter_name(int filter) {
    switch (filter) {
        case PS_FILTER_RAW: return "raw";
        case PS_FILTER_CLEAN: return "clean";
        case PS_FILTER_BELL: return "bell";
        case PS_FILTER_DIAPHRAGM: return "diaphragm";
        case PS_FILTER_WIDE:
        default: return "wide";
    }
}

int ps_filter_from_name(const char *name) {
    if (!name) return PS_FILTER_WIDE;
    if (std::strcmp(name, "raw") == 0) return PS_FILTER_RAW;
    if (std::strcmp(name, "clean") == 0) return PS_FILTER_CLEAN;
    if (std::strcmp(name, "bell") == 0) return PS_FILTER_BELL;
    if (std::strcmp(name, "diaphragm") == 0) return PS_FILTER_DIAPHRAGM;
    return PS_FILTER_WIDE;
}

uint64_t ps_dsp_get_total_samples(const ps_dsp_t *dsp) {
    return dsp ? dsp->total_samples.load(std::memory_order_relaxed) : 0;
}

uint64_t ps_dsp_get_clipped_samples(const ps_dsp_t *dsp) {
    return dsp ? dsp->clipped_samples.load(std::memory_order_relaxed) : 0;
}

double ps_dsp_get_clipped_pct(const ps_dsp_t *dsp) {
    if (!dsp) return 0.0;
    const uint64_t total = dsp->total_samples.load(std::memory_order_relaxed);
    if (total == 0) return 0.0;
    const uint64_t clips = dsp->clipped_samples.load(std::memory_order_relaxed);
    return 100.0 * static_cast<double>(clips) / static_cast<double>(total);
}

uint64_t ps_dsp_get_limiter_hits(const ps_dsp_t *dsp) {
    return dsp ? dsp->limiter_hits.load(std::memory_order_relaxed) : 0;
}

double ps_dsp_take_limiting(ps_dsp_t *dsp) {
    if (!dsp) return 0.0;
    const uint32_t mdb = dsp->max_lim_red_mdb.exchange(0u, std::memory_order_acq_rel);
    return static_cast<double>(mdb) / 1000.0;
}

int ps_dsp_is_knock_muted(const ps_dsp_t *dsp) {
    return dsp ? dsp->knock_muted_flag.load(std::memory_order_relaxed) : 0;
}

double ps_dsp_get_last_applied_gain(const ps_dsp_t *dsp) {
    return dsp ? dsp->last_applied_gain : 1.0;
}

int32_t ps_atomic_i32_load(const int32_t *p) {
    return p ? __atomic_load_n(p, __ATOMIC_ACQUIRE) : 0;
}

void ps_atomic_i32_store(int32_t *p, int32_t v) {
    if (p) __atomic_store_n(p, v, __ATOMIC_RELEASE);
}

int64_t ps_atomic_i64_load(const int64_t *p) {
    return p ? __atomic_load_n(p, __ATOMIC_ACQUIRE) : 0;
}

void ps_atomic_i64_store(int64_t *p, int64_t v) {
    if (p) __atomic_store_n(p, v, __ATOMIC_RELEASE);
}

int64_t ps_atomic_i64_add(int64_t *p, int64_t delta) {
    return p ? __atomic_fetch_add(p, delta, __ATOMIC_RELEASE) : 0;
}

ps_ring_t *ps_ring_create(uint32_t capacity_pow2, double sample_rate, double target_fill_ms) {
    ps_ring_t *ring = new (std::nothrow) ps_ring();
    if (!ring) return nullptr;
    ring->init(capacity_pow2, sample_rate, target_fill_ms);
    return ring;
}

void ps_ring_destroy(ps_ring_t *ring) {
    delete ring;
}

void ps_ring_reset(ps_ring_t *ring) {
    if (ring) ring->reset();
}

void ps_ring_set_target_fill_ms(ps_ring_t *ring, double target_fill_ms) {
    if (ring) ring->set_target(target_fill_ms);
}

uint32_t ps_ring_push(ps_ring_t *ring, const float *samples, uint32_t count) {
    if (!ring || !samples || count == 0) return 0;
    const uint64_t w = ring->write_idx.load(std::memory_order_relaxed);
    const uint64_t r = ring->read_idx.load(std::memory_order_acquire);
    const uint64_t used = w - r;
    if (used >= ring->capacity) {
        ring->overruns.fetch_add(count, std::memory_order_relaxed);
        return 0;
    }
    const uint32_t space = static_cast<uint32_t>(ring->capacity - used);
    const uint32_t to_write = (count <= space) ? count : space;
    for (uint32_t i = 0; i < to_write; ++i) {
        ring->buf[(w + i) & ring->mask] = sanitize_float(samples[i]);
    }
    ring->write_idx.store(w + to_write, std::memory_order_release);
    if (to_write < count) {
        ring->overruns.fetch_add(count - to_write, std::memory_order_relaxed);
    }
    return to_write;
}

uint32_t ps_ring_available(const ps_ring_t *ring) {
    if (!ring) return 0;
    const uint64_t w = ring->write_idx.load(std::memory_order_acquire);
    const uint64_t r = ring->read_idx.load(std::memory_order_relaxed);
    return (w >= r) ? static_cast<uint32_t>(std::min<uint64_t>(w - r, ring->capacity)) : 0u;
}

uint32_t ps_ring_pop_raw(ps_ring_t *ring, float *out_samples, uint32_t max_count) {
    if (!ring || !out_samples || max_count == 0) return 0;
    const uint64_t w = ring->write_idx.load(std::memory_order_acquire);
    const uint64_t r = ring->read_idx.load(std::memory_order_relaxed);
    if (w <= r) return 0;
    const uint64_t avail = w - r;
    const uint32_t to_read = (max_count <= avail) ? max_count : static_cast<uint32_t>(avail);
    for (uint32_t i = 0; i < to_read; ++i) {
        out_samples[i] = ring->buf[(r + i) & ring->mask];
    }
    ring->read_idx.store(r + to_read, std::memory_order_release);
    return to_read;
}

void ps_ring_pop_resampled(ps_ring_t *ring, float *out_samples, uint32_t count) {
    ps_ring_pop_resampled_ratio(ring, out_samples, count, 1.0);
}

void ps_ring_pop_resampled_ratio(ps_ring_t *ring, float *out_samples, uint32_t count, double base_ratio) {
    if (!ring || !out_samples || count == 0) return;

    const double base = clamp_double(sanitize_double(base_ratio), 0.25, 4.0);
    const uint64_t w = ring->write_idx.load(std::memory_order_acquire);
    uint64_t r = ring->read_cursor;

    const double drop_threshold = 3.0 * ring->target_fill_samples;

    for (uint32_t i = 0; i < count; ++i) {
        const double avail_now = (w >= r) ? (static_cast<double>(w - r) - ring->frac) : 0.0;

        if (ring->priming) {
            if (avail_now < ring->target_fill_samples) {
                out_samples[i] = 0.0f;
                continue;
            }
            ring->priming = false;
            ring->smoothed_err = 0.0;
            ring->integral_err = 0.0;
            ring->last_step = base;
        }

        if (w <= r || (w - r) < 2) {
            // One underrun per event, then re-prime silently until target is reached again.
            ring->underruns.fetch_add(1, std::memory_order_relaxed);
            ring->priming = true;
            ring->frac = 0.0;
            ring->xfade_active = false;
            ring->smoothed_err = 0.0;
            ring->integral_err = 0.0;
            out_samples[i] = 0.0f;
            continue;
        }

        if (!ring->xfade_active && avail_now > drop_threshold) {
            const double excess = avail_now - ring->target_fill_samples;
            uint64_t drop_int = static_cast<uint64_t>(std::floor(excess));
            if (w > r + 2 && drop_int > (w - r - 2)) {
                drop_int = w - r - 2;
            }
            if (drop_int > 0) {
                ring->xfade_old_r = r;
                ring->xfade_old_frac = ring->frac;
                ring->xfade_pos = 0;
                ring->xfade_active = true;
                r += drop_int;
                ring->smoothed_err = 0.0;
                ring->integral_err = 0.0;
                ring->overruns.fetch_add(1, std::memory_order_relaxed);
            }
        }

        const double err = (static_cast<double>(w - r) - ring->frac) - ring->target_fill_samples;
        ring->smoothed_err += ring->err_alpha * (err - ring->smoothed_err);

        double next_integral = ring->integral_err + ring->smoothed_err;
        double offset = ring->kp * ring->smoothed_err + ring->ki * next_integral;
        const double kMaxOffset = 0.005; // +/-0.5% cap
        if (offset > kMaxOffset) {
            offset = kMaxOffset;
        } else if (offset < -kMaxOffset) {
            offset = -kMaxOffset;
        } else {
            ring->integral_err = next_integral;
        }

        const double step = base * (1.0 + offset);
        ring->last_step = step;

        const float s0 = ring->buf[r & ring->mask];
        const float s1 = ring->buf[(r + 1) & ring->mask];
        double sample_new = s0 + (s1 - s0) * ring->frac;

        if (ring->xfade_active) {
            const float o0 = ring->buf[ring->xfade_old_r & ring->mask];
            const float o1 = ring->buf[(ring->xfade_old_r + 1) & ring->mask];
            const double sample_old = o0 + (o1 - o0) * ring->xfade_old_frac;
            const double alpha = 0.5 * (1.0 - std::cos(kPi * static_cast<double>(ring->xfade_pos + 1) / static_cast<double>(ring->xfade_len)));
            out_samples[i] = static_cast<float>(sample_old + alpha * (sample_new - sample_old));

            ring->xfade_old_frac += step;
            const uint64_t o_adv = static_cast<uint64_t>(std::floor(ring->xfade_old_frac));
            if (o_adv > 0 && ring->xfade_old_r + o_adv < w) {
                ring->xfade_old_r += o_adv;
                ring->xfade_old_frac -= static_cast<double>(o_adv);
            }
            ++ring->xfade_pos;
            if (ring->xfade_pos >= ring->xfade_len) {
                ring->xfade_active = false;
            }
        } else {
            out_samples[i] = static_cast<float>(sample_new);
        }

        ring->frac += step;
        const uint64_t advance = static_cast<uint64_t>(std::floor(ring->frac));
        if (advance > 0) {
            if (r + advance < w) {
                r += advance;
                ring->frac -= static_cast<double>(advance);
            } else {
                r = (w > 0) ? (w - 1) : 0;
                ring->frac = 0.0;
            }
        }
    }

    ring->read_cursor = r;
    // Keep read_idx pinned behind the old crossfade tail until the 5 ms crossfade completes.
    const uint64_t publish_r = ring->xfade_active ? std::min(r, ring->xfade_old_r) : r;
    ring->read_idx.store(publish_r, std::memory_order_release);

    const double avail_end = (w >= r) ? (static_cast<double>(w - r) - ring->frac) : 0.0;
    const double fill_ms = avail_end * 1000.0 / ring->sample_rate;
    const double target_ms = ring->target_fill_samples * 1000.0 / ring->sample_rate;
    ring->last_fill_ms.store(fill_ms, std::memory_order_relaxed);
    ring->last_drift_ms.store(fill_ms - target_ms, std::memory_order_relaxed);
    ring->last_step_atomic.store(ring->last_step, std::memory_order_relaxed);
}

double ps_ring_get_fill_ms(const ps_ring_t *ring) {
    return ring ? ring->last_fill_ms.load(std::memory_order_relaxed) : 0.0;
}

double ps_ring_get_delay_drift_ms(const ps_ring_t *ring) {
    return ring ? ring->last_drift_ms.load(std::memory_order_relaxed) : 0.0;
}

double ps_ring_get_last_step(const ps_ring_t *ring) {
    return ring ? ring->last_step_atomic.load(std::memory_order_relaxed) : 1.0;
}

uint64_t ps_ring_get_underruns(const ps_ring_t *ring) {
    return ring ? ring->underruns.load(std::memory_order_relaxed) : 0;
}

uint64_t ps_ring_get_overruns(const ps_ring_t *ring) {
    return ring ? ring->overruns.load(std::memory_order_relaxed) : 0;
}

static void write_le16(uint8_t *p, uint16_t v) {
    p[0] = static_cast<uint8_t>(v & 0xFFu);
    p[1] = static_cast<uint8_t>((v >> 8) & 0xFFu);
}

static void write_le32(uint8_t *p, uint32_t v) {
    p[0] = static_cast<uint8_t>(v & 0xFFu);
    p[1] = static_cast<uint8_t>((v >> 8) & 0xFFu);
    p[2] = static_cast<uint8_t>((v >> 16) & 0xFFu);
    p[3] = static_cast<uint8_t>((v >> 24) & 0xFFu);
}

void ps_wav_write_header(uint8_t header[44], uint32_t sample_rate, uint32_t data_bytes) {
    if (!header) return;
    const uint16_t channels = 1;
    const uint16_t bits = 24;
    const uint16_t block_align = channels * (bits / 8);
    const uint32_t byte_rate = sample_rate * block_align;
    const uint32_t riff_size = (data_bytes <= 0xFFFFFFFFu - 36u) ? (36u + data_bytes) : 0xFFFFFFFFu;

    std::memcpy(header + 0, "RIFF", 4);
    write_le32(header + 4, riff_size);
    std::memcpy(header + 8, "WAVE", 4);
    std::memcpy(header + 12, "fmt ", 4);
    write_le32(header + 16, 16u);
    write_le16(header + 20, 1u); // PCM
    write_le16(header + 22, channels);
    write_le32(header + 24, sample_rate);
    write_le32(header + 28, byte_rate);
    write_le16(header + 32, block_align);
    write_le16(header + 34, bits);
    std::memcpy(header + 36, "data", 4);
    write_le32(header + 40, data_bytes);
}

void ps_wav_encode_i24(const float *in_samples, uint8_t *out_bytes, size_t frames) {
    if (!in_samples || !out_bytes) return;
    for (size_t i = 0; i < frames; ++i) {
        const float s = clamp_float(sanitize_float(in_samples[i]), -1.0f, 1.0f);
        int32_t v = static_cast<int32_t>(std::llrint(static_cast<double>(s) * 8388607.0));
        if (v > 8388607) v = 8388607;
        if (v < -8388608) v = -8388608;
        out_bytes[i * 3 + 0] = static_cast<uint8_t>(v & 0xFF);
        out_bytes[i * 3 + 1] = static_cast<uint8_t>((v >> 8) & 0xFF);
        out_bytes[i * 3 + 2] = static_cast<uint8_t>((v >> 16) & 0xFF);
    }
}

void ps_wav_decode_i24(const uint8_t *in_bytes, float *out_samples, size_t frames) {
    if (!in_bytes || !out_samples) return;
    for (size_t i = 0; i < frames; ++i) {
        int32_t v = static_cast<int32_t>(in_bytes[i * 3 + 0])
                  | (static_cast<int32_t>(in_bytes[i * 3 + 1]) << 8)
                  | (static_cast<int32_t>(in_bytes[i * 3 + 2]) << 16);
        if (v & 0x800000) v |= ~0xFFFFFF;
        out_samples[i] = static_cast<float>(static_cast<double>(v) / 8388608.0);
    }
}

} // extern "C"
