#ifndef PS_DSP_H
#define PS_DSP_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define PS_FILTER_RAW       0
#define PS_FILTER_BELL      1
#define PS_FILTER_DIAPHRAGM 2
#define PS_FILTER_WIDE      3
#define PS_FILTER_COUNT     4
/* Saved recordings only, through ps_dsp_filter_offline: quietens the gaps between beats by up to 10 dB.
 * It cannot tell a continuous murmur from steady noise, so the screen must say so. */
#define PS_FILTER_CLEAN     4

#define PS_TRACE_RATE_HZ       200
#define PS_TRACE_BATCH_PAIRS   10
#define PS_TRACE_QUEUE_CAP     64

#define PS_QUALITY_CHECKING 0
#define PS_QUALITY_GOOD     1
#define PS_QUALITY_WEAK     2
#define PS_QUALITY_NOISY    3
#define PS_QUALITY_CLIPPING 4

#define PS_RING_MAX_CAPACITY 32768u

/* -6 dBFS ceiling = 10^(-6/20). No processed sample may exceed this magnitude. */
#define PS_LIMITER_CEILING_LINEAR 0.5011872336272722

typedef struct ps_trace_batch {
    double t_sec;
    uint32_t rate_hz;
    uint32_t count;
    float min_vals[PS_TRACE_BATCH_PAIRS];
    float max_vals[PS_TRACE_BATCH_PAIRS];
    float raw_peak;
} ps_trace_batch_t;

typedef struct ps_quality {
    int state;
    float score;
    float band_rms;
    float clipped_pct;
} ps_quality_t;

typedef struct ps_dsp ps_dsp_t;
typedef struct ps_ring ps_ring_t;

/* Lifecycle (allocates on init, freed on destroy; never allocates during process). */
ps_dsp_t *ps_dsp_create(double sample_rate, int initial_filter, double initial_gain_db);
void ps_dsp_destroy(ps_dsp_t *dsp);
void ps_dsp_reset(ps_dsp_t *dsp);

/* Control parameters (lock-free, safe to call from UI/plugin thread while processing). */
void ps_dsp_set_filter(ps_dsp_t *dsp, int filter);
int  ps_dsp_get_filter(const ps_dsp_t *dsp);
void ps_dsp_set_gain_db(ps_dsp_t *dsp, double gain_db);
double ps_dsp_get_gain_db(const ps_dsp_t *dsp);

/* Real-time audio processing. No allocations, no locks.
 * out may be NULL (for record-only mode where trace/quality/stats still run).
 * in_samples must contain count finite or arbitrary floats (NaN/Inf sanitized to 0). */
void ps_dsp_process(ps_dsp_t *dsp, const float *in_samples, float *out_samples, size_t count);

/* Filter-only pass for offline playback or trace generation (no gain/limiter/trace queue). */
void ps_dsp_filter_offline(double sample_rate, int filter, const float *in_samples, float *out_samples, size_t count);

/* Non-realtime event draining. */
int ps_dsp_pop_trace_batch(ps_dsp_t *dsp, ps_trace_batch_t *out_batch);
void ps_dsp_compute_quality(ps_dsp_t *dsp, ps_quality_t *out_quality);
const char *ps_quality_state_name(int state);
const char *ps_filter_name(int filter);
int ps_filter_from_name(const char *name);

/* Counters / telemetry. */
uint64_t ps_dsp_get_total_samples(const ps_dsp_t *dsp);
uint64_t ps_dsp_get_clipped_samples(const ps_dsp_t *dsp);
double   ps_dsp_get_clipped_pct(const ps_dsp_t *dsp);
uint64_t ps_dsp_get_limiter_hits(const ps_dsp_t *dsp);
/* Max limiter reduction (dB, >= 0) since last call; resets to 0. Lock-free. */
double   ps_dsp_take_limiting(ps_dsp_t *dsp);
int      ps_dsp_is_knock_muted(const ps_dsp_t *dsp);
double   ps_dsp_get_last_applied_gain(const ps_dsp_t *dsp);

/* Small atomic helpers for C/Swift callers sharing flags across audio and worker threads. */
int32_t ps_atomic_i32_load(const int32_t *p);
void    ps_atomic_i32_store(int32_t *p, int32_t v);
int64_t ps_atomic_i64_load(const int64_t *p);
void    ps_atomic_i64_store(int64_t *p, int64_t v);
int64_t ps_atomic_i64_add(int64_t *p, int64_t delta);

/* Lock-free SPSC ring buffer with bounded (+/-0.5%) PI drift corrector. */
ps_ring_t *ps_ring_create(uint32_t capacity_pow2, double sample_rate, double target_fill_ms);
void ps_ring_destroy(ps_ring_t *ring);
void ps_ring_reset(ps_ring_t *ring);
void ps_ring_set_target_fill_ms(ps_ring_t *ring, double target_fill_ms);

/* Producer (single thread). Drops samples on overflow and counts overruns. */
uint32_t ps_ring_push(ps_ring_t *ring, const float *samples, uint32_t count);

/* Consumer (single thread). Exact FIFO read without resampling (for raw WAV writer).
 * Returns number of samples actually read (up to max_count). */
uint32_t ps_ring_pop_raw(ps_ring_t *ring, float *out_samples, uint32_t max_count);

/* Exact instantaneous available sample count in ring (lock-free). */
uint32_t ps_ring_available(const ps_ring_t *ring);

/* Consumer (single thread). Resamples by at most +/-0.5% to hold target fill.
 * Outputs 0 on underrun and counts underruns. */
void ps_ring_pop_resampled(ps_ring_t *ring, float *out_samples, uint32_t count);

/* Consumer helper: pop with explicit base rate ratio (in_rate / out_rate) plus drift correction. */
void ps_ring_pop_resampled_ratio(ps_ring_t *ring, float *out_samples, uint32_t count, double base_ratio);

/* Telemetry. */
double   ps_ring_get_fill_ms(const ps_ring_t *ring);
double   ps_ring_get_delay_drift_ms(const ps_ring_t *ring);
double   ps_ring_get_last_step(const ps_ring_t *ring);
uint64_t ps_ring_get_underruns(const ps_ring_t *ring);
uint64_t ps_ring_get_overruns(const ps_ring_t *ring);

/* 24-bit mono PCM WAV helpers. */
void ps_wav_write_header(uint8_t header[44], uint32_t sample_rate, uint32_t data_bytes);
void ps_wav_encode_i24(const float *in_samples, uint8_t *out_bytes, size_t frames);
void ps_wav_decode_i24(const uint8_t *in_bytes, float *out_samples, size_t frames);

#ifdef __cplusplus
}
#endif

#endif
