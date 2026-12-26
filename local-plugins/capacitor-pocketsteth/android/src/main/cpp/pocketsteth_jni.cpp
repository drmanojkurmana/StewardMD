#include <jni.h>
#include <oboe/Oboe.h>
#include <android/log.h>

#include "ps_dsp.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <unistd.h>
#include <vector>

#define PS_TAG "PocketStethJNI"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, PS_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, PS_TAG, __VA_ARGS__)

namespace {

std::string jstr_to_string(JNIEnv *env, jstring js) {
    if (!js) return "";
    const char *utf = env->GetStringUTFChars(js, nullptr);
    if (!utf) return "";
    std::string out(utf);
    env->ReleaseStringUTFChars(js, utf);
    return out;
}

oboe::InputPreset preset_from_source(const std::string &source) {
    if (source == "unprocessed") return oboe::InputPreset::Unprocessed;
    if (source == "voice_recognition") return oboe::InputPreset::VoiceRecognition;
    return oboe::InputPreset::Generic;
}

uint32_t read_le32(const uint8_t *p) {
    return static_cast<uint32_t>(p[0])
         | (static_cast<uint32_t>(p[1]) << 8)
         | (static_cast<uint32_t>(p[2]) << 16)
         | (static_cast<uint32_t>(p[3]) << 24);
}

bool read_wav_i24_file(const std::string &path, std::vector<float> &out_samples, uint32_t &out_sr) {
    FILE *fp = std::fopen(path.c_str(), "rb");
    if (!fp) return false;
    uint8_t hdr[44];
    if (std::fread(hdr, 1, 44, fp) != 44) {
        std::fclose(fp);
        return false;
    }
    out_sr = read_le32(hdr + 24);
    if (out_sr == 0) out_sr = 48000;
    std::fseek(fp, 0, SEEK_END);
    const long fsize = std::ftell(fp);
    if (fsize <= 44) {
        std::fclose(fp);
        out_samples.clear();
        return true;
    }
    const size_t data_bytes = static_cast<size_t>(fsize - 44);
    const size_t frames = data_bytes / 3;
    std::vector<uint8_t> raw(frames * 3);
    std::fseek(fp, 44, SEEK_SET);
    const size_t got = std::fread(raw.data(), 1, raw.size(), fp);
    std::fclose(fp);
    const size_t actual_frames = got / 3;
    out_samples.resize(actual_frames);
    ps_wav_decode_i24(raw.data(), out_samples.data(), actual_frames);
    return true;
}

class WavFileWriter {
public:
    bool open(const std::string &path, uint32_t sample_rate, ps_ring_t *ring) {
        sample_rate_ = sample_rate > 0 ? sample_rate : 48000;
        ring_ = ring;
        fp_ = std::fopen(path.c_str(), "wb");
        if (!fp_) return false;
        uint8_t hdr[44];
        ps_wav_write_header(hdr, sample_rate_, 0);
        if (std::fwrite(hdr, 1, 44, fp_) != 44) {
            std::fclose(fp_);
            fp_ = nullptr;
            return false;
        }
        std::fflush(fp_);
        stop_.store(false, std::memory_order_relaxed);
        write_failed_.store(false, std::memory_order_relaxed);
        data_bytes_.store(0, std::memory_order_relaxed);
        frames_.store(0, std::memory_order_relaxed);
        thread_ = std::thread(&WavFileWriter::run, this);
        return true;
    }

    bool write_failed() const {
        return write_failed_.load(std::memory_order_acquire);
    }

    void finish(uint64_t &out_bytes, double &out_duration_sec, bool &out_write_failed) {
        stop_.store(true, std::memory_order_release);
        if (thread_.joinable()) thread_.join();
        const uint64_t db = data_bytes_.load(std::memory_order_relaxed);
        const uint64_t fr = frames_.load(std::memory_order_relaxed);
        if (fp_) {
            uint8_t hdr[44];
            const uint32_t clamped = static_cast<uint32_t>(std::min<uint64_t>(db, 0xFFFFFFFFu - 36u));
            ps_wav_write_header(hdr, sample_rate_, clamped);
            if (std::fseek(fp_, 0, SEEK_SET) == 0) {
                if (std::fwrite(hdr, 1, 44, fp_) != 44 || std::fflush(fp_) != 0 || std::ferror(fp_)) {
                    write_failed_.store(true, std::memory_order_release);
                } else {
                    fsync(fileno(fp_));
                }
            }
            std::fclose(fp_);
            fp_ = nullptr;
        }
        out_bytes = 44u + db;
        out_duration_sec = static_cast<double>(fr) / static_cast<double>(sample_rate_);
        out_write_failed = write_failed_.load(std::memory_order_acquire);
    }

private:
    void run() {
        constexpr uint32_t kChunk = 2048;
        float fbuf[kChunk];
        uint8_t bbuf[kChunk * 3];
        while (true) {
            const bool stopping = stop_.load(std::memory_order_acquire);
            const uint32_t n = ring_ ? ps_ring_pop_raw(ring_, fbuf, kChunk) : 0;
            if (n > 0) {
                if (write_failed_.load(std::memory_order_relaxed)) {
                    continue;
                }
                ps_wav_encode_i24(fbuf, bbuf, n);
                if (fp_) {
                    const size_t want = static_cast<size_t>(n) * 3;
                    const size_t wrote = std::fwrite(bbuf, 1, want, fp_);
                    const uint64_t complete_frames = static_cast<uint64_t>(wrote / 3);
                    data_bytes_.fetch_add(complete_frames * 3, std::memory_order_relaxed);
                    frames_.fetch_add(complete_frames, std::memory_order_relaxed);
                    if (wrote != want || std::ferror(fp_)) {
                        write_failed_.store(true, std::memory_order_release);
                        break;
                    }
                }
            } else if (stopping) {
                break;
            } else {
                std::this_thread::sleep_for(std::chrono::milliseconds(10));
            }
        }
    }

    FILE *fp_ = nullptr;
    uint32_t sample_rate_ = 48000;
    ps_ring_t *ring_ = nullptr;
    std::atomic<bool> stop_{false};
    std::atomic<bool> write_failed_{false};
    std::atomic<uint64_t> data_bytes_{0};
    std::atomic<uint64_t> frames_{0};
    std::thread thread_;
};

class PocketStethNativeEngine {
public:
    class InputCallback : public oboe::AudioStreamDataCallback {
    public:
        explicit InputCallback(PocketStethNativeEngine *owner) : owner_(owner) {}
        oboe::DataCallbackResult onAudioReady(oboe::AudioStream *, void *audio_data, int32_t num_frames) override {
            if (!audio_data || num_frames <= 0) return oboe::DataCallbackResult::Continue;
            const float *samples = static_cast<const float *>(audio_data);
            owner_->on_input(samples, static_cast<uint32_t>(num_frames));
            return oboe::DataCallbackResult::Continue;
        }
    private:
        PocketStethNativeEngine *owner_;
    };

    class OutputCallback : public oboe::AudioStreamDataCallback {
    public:
        explicit OutputCallback(PocketStethNativeEngine *owner) : owner_(owner) {}
        oboe::DataCallbackResult onAudioReady(oboe::AudioStream *, void *audio_data, int32_t num_frames) override {
            if (!audio_data || num_frames <= 0) return oboe::DataCallbackResult::Continue;
            float *out = static_cast<float *>(audio_data);
            owner_->on_output(out, static_cast<uint32_t>(num_frames));
            return oboe::DataCallbackResult::Continue;
        }
    private:
        PocketStethNativeEngine *owner_;
    };

    class StreamErrorCallback : public oboe::AudioStreamErrorCallback {
    public:
        explicit StreamErrorCallback(std::atomic<bool> *flag) : flag_(flag) {}
        void onErrorAfterClose(oboe::AudioStream *, oboe::Result) override {
            // Never touch, close, or free stream objects from the Oboe callback thread.
            if (flag_) flag_->store(true, std::memory_order_release);
        }
    private:
        std::atomic<bool> *flag_;
    };

    std::mutex mutex_;
    std::shared_ptr<oboe::AudioStream> in_stream_;
    std::shared_ptr<oboe::AudioStream> out_stream_;
    InputCallback in_cb_{this};
    OutputCallback out_cb_{this};
    std::atomic<bool> stream_error_{false};
    StreamErrorCallback err_cb_{&stream_error_};

    ps_dsp_t *dsp_ = nullptr;
    ps_ring_t *live_ring_ = nullptr;
    ps_ring_t *record_ring_ = nullptr;
    std::unique_ptr<WavFileWriter> writer_;

    std::atomic<bool> running_{false};
    std::atomic<bool> monitoring_{false};
    std::atomic<bool> output_muted_{true};
    std::atomic<uint64_t> input_frames_total_{0};
    double in_rate_ = 48000.0;
    double out_rate_ = 48000.0;
    int input_session_id_ = -1;
    int real_in_device_id_ = -1;
    int real_out_device_id_ = -1;
    double input_latency_ms_ = -1.0;
    double output_latency_ms_ = -1.0;
    double io_buffer_ms_ = 0.0;
    std::string last_quality_ = "checking";

    // Preallocated scratch for output callback (no allocation on audio thread).
    static constexpr uint32_t kScratchCap = 4096;
    float in_scratch_[kScratchCap] = {};

    // Playback state (AudioTrack float stream pulls filtered/gained audio at native sample rate).
    ps_dsp_t *play_dsp_ = nullptr;
    std::vector<float> play_samples_;
    double play_sr_ = 48000.0;
    size_t play_pos_ = 0;
    bool play_loop_ = false;
    std::atomic<bool> play_active_{false};
    std::atomic<bool> play_ended_{false};
    std::atomic<double> play_pos_sec_{0.0};
    float play_in_scratch_[kScratchCap] = {};

    void on_input(const float *samples, uint32_t frames) {
        input_frames_total_.fetch_add(frames, std::memory_order_relaxed);
        if (record_ring_) {
            ps_ring_push(record_ring_, samples, frames);
        }
        if (monitoring_.load(std::memory_order_acquire)) {
            if (live_ring_) ps_ring_push(live_ring_, samples, frames);
        } else if (dsp_) {
            ps_dsp_process(dsp_, samples, nullptr, frames);
        }
    }

    void on_output(float *out, uint32_t frames) {
        if (output_muted_.load(std::memory_order_acquire) || !live_ring_ || !dsp_) {
            std::memset(out, 0, static_cast<size_t>(frames) * sizeof(float));
            return;
        }
        const double ratio = in_rate_ / std::max(1.0, out_rate_);
        uint32_t offset = 0;
        while (offset < frames) {
            const uint32_t chunk = std::min(frames - offset, kScratchCap);
            ps_ring_pop_resampled_ratio(live_ring_, in_scratch_, chunk, ratio);
            ps_dsp_process(dsp_, in_scratch_, out + offset, chunk);
            offset += chunk;
        }
    }

    int32_t read_playback_filtered(float *out, uint32_t max_frames) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!play_active_.load(std::memory_order_acquire) || !play_dsp_ || play_samples_.empty() || !out || max_frames == 0) {
            return 0;
        }
        const size_t total = play_samples_.size();
        uint32_t filled = 0;
        while (filled < max_frames) {
            const uint32_t chunk = std::min(max_frames - filled, kScratchCap);
            uint32_t got = 0;
            for (uint32_t i = 0; i < chunk; ++i) {
                if (play_pos_ >= total) {
                    if (play_loop_) {
                        play_pos_ = 0;
                    } else {
                        play_ended_.store(true, std::memory_order_release);
                        break;
                    }
                }
                play_in_scratch_[got++] = play_samples_[play_pos_++];
            }
            if (got == 0) break;
            // Filter, gain, and limit at the recording's own sample rate.
            ps_dsp_process(play_dsp_, play_in_scratch_, out + filled, got);
            filled += got;
            if (play_ended_.load(std::memory_order_acquire)) break;
        }
        play_pos_sec_.store(std::min(static_cast<double>(total) / play_sr_, static_cast<double>(play_pos_) / play_sr_),
                            std::memory_order_relaxed);
        return static_cast<int32_t>(filled);
    }

    oboe::Result open_input_stream(int device_id, const std::string &source,
                                   std::shared_ptr<oboe::AudioStream> &stream_out) {
        for (auto sharing : {oboe::SharingMode::Exclusive, oboe::SharingMode::Shared}) {
            oboe::AudioStreamBuilder b;
            b.setDirection(oboe::Direction::Input)
             ->setFormat(oboe::AudioFormat::Float)
             ->setChannelCount(oboe::ChannelCount::Mono)
             ->setSampleRate(48000)
             ->setPerformanceMode(oboe::PerformanceMode::LowLatency)
             ->setSharingMode(sharing)
             ->setInputPreset(preset_from_source(source))
             ->setSessionId(oboe::SessionId::Allocate)
             ->setDataCallback(&in_cb_)
             ->setErrorCallback(&err_cb_);
            if (device_id > 0) b.setDeviceId(device_id);
            oboe::Result r = b.openStream(stream_out);
            if (r == oboe::Result::OK) return r;
            stream_out.reset();
        }
        return oboe::Result::ErrorInternal;
    }

    oboe::Result open_output_stream(oboe::AudioStreamDataCallback *cb, int device_id,
                                    std::shared_ptr<oboe::AudioStream> &stream_out) {
        for (auto sharing : {oboe::SharingMode::Exclusive, oboe::SharingMode::Shared}) {
            oboe::AudioStreamBuilder b;
            b.setDirection(oboe::Direction::Output)
             ->setFormat(oboe::AudioFormat::Float)
             ->setChannelCount(oboe::ChannelCount::Mono)
             ->setSampleRate(48000)
             ->setPerformanceMode(oboe::PerformanceMode::LowLatency)
             ->setSharingMode(sharing)
             ->setUsage(oboe::Usage::Media)
             ->setDataCallback(cb)
             ->setErrorCallback(&err_cb_);
            if (device_id > 0) b.setDeviceId(device_id);
            oboe::Result r = b.openStream(stream_out);
            if (r == oboe::Result::OK) return r;
            stream_out.reset();
        }
        return oboe::Result::ErrorInternal;
    }

    void refresh_latency_locked() {
        input_latency_ms_ = -1.0;
        output_latency_ms_ = -1.0;
        double io_ms = 0.0;
        if (in_stream_) {
            auto in_lat = in_stream_->calculateLatencyMillis();
            if (in_lat && std::isfinite(in_lat.value()) && in_lat.value() > 0.0) {
                input_latency_ms_ = in_lat.value();
            }
            const int32_t burst = in_stream_->getFramesPerBurst();
            if (burst > 0 && in_rate_ > 0.0) {
                io_ms += (static_cast<double>(burst) / in_rate_) * 1000.0;
            }
        }
        if (out_stream_) {
            auto out_lat = out_stream_->calculateLatencyMillis();
            if (out_lat && std::isfinite(out_lat.value()) && out_lat.value() > 0.0) {
                output_latency_ms_ = out_lat.value();
            }
            const int32_t burst = out_stream_->getFramesPerBurst();
            if (burst > 0 && out_rate_ > 0.0) {
                io_ms += (static_cast<double>(burst) / out_rate_) * 1000.0;
            }
        }
        io_buffer_ms_ = io_ms;
    }

    int start(bool is_record, bool monitor, int in_device_id, int out_device_id, const std::string &source,
              const std::string &filter, double gain_db, const std::string &wav_path) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (running_.load()) return -1;
        stop_playback_locked();

        stream_error_.store(false, std::memory_order_release);
        input_frames_total_.store(0, std::memory_order_relaxed);
        output_muted_.store(true, std::memory_order_release);

        std::shared_ptr<oboe::AudioStream> in_s;
        if (open_input_stream(in_device_id, source, in_s) != oboe::Result::OK || !in_s) {
            LOGE("Failed to open Oboe input stream");
            return -2;
        }
        in_rate_ = in_s->getSampleRate() > 0 ? static_cast<double>(in_s->getSampleRate()) : 48000.0;
        input_session_id_ = static_cast<int>(in_s->getSessionId());
        real_in_device_id_ = in_s->getDeviceId();

        std::shared_ptr<oboe::AudioStream> out_s;
        if (monitor) {
            if (open_output_stream(&out_cb_, out_device_id, out_s) != oboe::Result::OK || !out_s) {
                in_s->close();
                LOGE("Failed to open Oboe output stream");
                return -3;
            }
            out_rate_ = out_s->getSampleRate() > 0 ? static_cast<double>(out_s->getSampleRate()) : in_rate_;
            real_out_device_id_ = out_s->getDeviceId();
        } else {
            out_rate_ = in_rate_;
            real_out_device_id_ = -1;
        }

        const int fid = ps_filter_from_name(filter.c_str());
        const double stepped = std::round(std::clamp(gain_db, 0.0, 60.0) / 6.0) * 6.0;
        dsp_ = ps_dsp_create(monitor ? out_rate_ : in_rate_, fid, stepped);
        live_ring_ = ps_ring_create(16384u, in_rate_, 20.0);
        if (!dsp_ || !live_ring_) {
            if (dsp_) { ps_dsp_destroy(dsp_); dsp_ = nullptr; }
            if (live_ring_) { ps_ring_destroy(live_ring_); live_ring_ = nullptr; }
            if (out_s) out_s->close();
            in_s->close();
            return -4;
        }

        if (is_record && !wav_path.empty()) {
            record_ring_ = ps_ring_create(32768u, in_rate_, 20.0);
            writer_ = std::make_unique<WavFileWriter>();
            if (!record_ring_ || !writer_->open(wav_path, static_cast<uint32_t>(std::llround(in_rate_)), record_ring_)) {
                writer_.reset();
                if (record_ring_) { ps_ring_destroy(record_ring_); record_ring_ = nullptr; }
                ps_dsp_destroy(dsp_); dsp_ = nullptr;
                ps_ring_destroy(live_ring_); live_ring_ = nullptr;
                if (out_s) out_s->close();
                in_s->close();
                return -5;
            }
        }

        // Always start muted; Java unmutes only after verifying real output and input devices.
        monitoring_.store(monitor, std::memory_order_release);
        output_muted_.store(true, std::memory_order_release);
        last_quality_ = "checking";

        in_stream_ = in_s;
        out_stream_ = out_s;

        if (in_stream_->requestStart() != oboe::Result::OK) {
            stop_locked_no_stats();
            return -6;
        }
        if (out_stream_ && out_stream_->requestStart() != oboe::Result::OK) {
            stop_locked_no_stats();
            return -7;
        }

        real_in_device_id_ = in_stream_->getDeviceId();
        real_out_device_id_ = out_stream_ ? out_stream_->getDeviceId() : -1;
        refresh_latency_locked();

        running_.store(true, std::memory_order_release);
        return 0;
    }

    void stop_locked_no_stats() {
        output_muted_.store(true, std::memory_order_release);
        running_.store(false, std::memory_order_release);
        monitoring_.store(false, std::memory_order_release);
        if (out_stream_) { out_stream_->stop(); out_stream_->close(); out_stream_.reset(); }
        if (in_stream_) { in_stream_->stop(); in_stream_->close(); in_stream_.reset(); }
        real_in_device_id_ = -1;
        real_out_device_id_ = -1;
        if (writer_) {
            uint64_t b = 0; double d = 0; bool wf = false;
            writer_->finish(b, d, wf);
            writer_.reset();
        }
        if (dsp_) { ps_dsp_destroy(dsp_); dsp_ = nullptr; }
        if (live_ring_) { ps_ring_destroy(live_ring_); live_ring_ = nullptr; }
        if (record_ring_) { ps_ring_destroy(record_ring_); record_ring_ = nullptr; }
    }

    void stop(uint64_t &out_bytes, double &out_duration_sec, double &out_clipped_pct, std::string &out_quality, bool &out_write_failed) {
        std::lock_guard<std::mutex> lock(mutex_);
        output_muted_.store(true, std::memory_order_release);
        out_bytes = 0;
        out_duration_sec = 0.0;
        out_write_failed = false;
        out_clipped_pct = dsp_ ? ps_dsp_get_clipped_pct(dsp_) : 0.0;
        out_quality = last_quality_;

        if (!running_.load()) return;
        running_.store(false, std::memory_order_release);
        monitoring_.store(false, std::memory_order_release);

        if (out_stream_) { out_stream_->stop(); out_stream_->close(); out_stream_.reset(); }
        if (in_stream_) { in_stream_->stop(); in_stream_->close(); in_stream_.reset(); }
        real_in_device_id_ = -1;
        real_out_device_id_ = -1;
        if (writer_) {
            writer_->finish(out_bytes, out_duration_sec, out_write_failed);
            writer_.reset();
        }
        if (dsp_) { ps_dsp_destroy(dsp_); dsp_ = nullptr; }
        if (live_ring_) { ps_ring_destroy(live_ring_); live_ring_ = nullptr; }
        if (record_ring_) { ps_ring_destroy(record_ring_); record_ring_ = nullptr; }
    }

    void stop_playback_locked() {
        play_active_.store(false, std::memory_order_release);
        if (play_dsp_) {
            ps_dsp_destroy(play_dsp_);
            play_dsp_ = nullptr;
        }
        play_samples_.clear();
        play_pos_ = 0;
        play_ended_.store(false, std::memory_order_relaxed);
    }

    int open_playback(const std::string &path, const std::string &filter, double gain_db,
                      bool loop, double from_sec, double &out_sr, double &out_frames) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (running_.load()) return -1;
        stop_playback_locked();

        uint32_t sr = 48000;
        if (!read_wav_i24_file(path, play_samples_, sr) || play_samples_.empty()) {
            return -2;
        }
        play_sr_ = static_cast<double>(sr);
        play_loop_ = loop;
        play_pos_ = static_cast<size_t>(std::clamp(from_sec * play_sr_, 0.0, static_cast<double>(play_samples_.size() - 1)));
        play_ended_.store(false, std::memory_order_relaxed);
        play_pos_sec_.store(static_cast<double>(play_pos_) / play_sr_, std::memory_order_relaxed);

        int fid = ps_filter_from_name(filter.c_str());
        if (fid == PS_FILTER_CLEAN) {
            // Cleaning needs the whole recording, so do it first and play the result as it is.
            std::vector<float> cleaned(play_samples_.size());
            ps_dsp_filter_offline(play_sr_, fid, play_samples_.data(), cleaned.data(), cleaned.size());
            play_samples_.swap(cleaned);
            fid = PS_FILTER_RAW;
        }
        const double stepped = std::round(std::clamp(gain_db, 0.0, 60.0) / 6.0) * 6.0;
        play_dsp_ = ps_dsp_create(play_sr_, fid, stepped);
        if (!play_dsp_) {
            play_samples_.clear();
            return -4;
        }
        play_active_.store(true, std::memory_order_release);
        out_sr = play_sr_;
        out_frames = static_cast<double>(play_samples_.size());
        return 0;
    }
};

PocketStethNativeEngine g_engine;

} // namespace

extern "C" {

JNIEXPORT jint JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeStart(
    JNIEnv *env, jobject, jboolean is_record, jboolean monitor, jint in_device_id, jint out_device_id,
    jstring source, jstring filter, jdouble gain_db, jstring wav_path) {
    return g_engine.start(is_record, monitor, in_device_id, out_device_id,
                          jstr_to_string(env, source),
                          jstr_to_string(env, filter),
                          gain_db,
                          jstr_to_string(env, wav_path));
}

JNIEXPORT jintArray JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeGetStreamDevices(JNIEnv *env, jobject) {
    std::lock_guard<std::mutex> lock(g_engine.mutex_);
    jint vals[2] = {
        g_engine.in_stream_ ? g_engine.in_stream_->getDeviceId() : g_engine.real_in_device_id_,
        g_engine.out_stream_ ? g_engine.out_stream_->getDeviceId() : g_engine.real_out_device_id_
    };
    jintArray arr = env->NewIntArray(2);
    env->SetIntArrayRegion(arr, 0, 2, vals);
    return arr;
}

JNIEXPORT jint JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeGetSessionId(JNIEnv *, jobject) {
    std::lock_guard<std::mutex> lock(g_engine.mutex_);
    return g_engine.input_session_id_;
}

JNIEXPORT jdoubleArray JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeGetStartInfo(JNIEnv *env, jobject) {
    std::lock_guard<std::mutex> lock(g_engine.mutex_);
    jdouble vals[4] = {g_engine.in_rate_, g_engine.input_latency_ms_, g_engine.output_latency_ms_, g_engine.io_buffer_ms_};
    jdoubleArray arr = env->NewDoubleArray(4);
    env->SetDoubleArrayRegion(arr, 0, 4, vals);
    return arr;
}

JNIEXPORT jstring JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeStop(JNIEnv *env, jobject) {
    uint64_t bytes = 0;
    double dur = 0.0;
    double clip = 0.0;
    bool wf = false;
    std::string qual;
    g_engine.stop(bytes, dur, clip, qual, wf);
    char buf[192];
    std::snprintf(buf, sizeof(buf), "%llu|%.6f|%.6f|%s|%d",
                  static_cast<unsigned long long>(bytes), dur, clip, qual.c_str(), wf ? 1 : 0);
    return env->NewStringUTF(buf);
}

JNIEXPORT void JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeSetMuted(JNIEnv *, jobject, jboolean muted) {
    g_engine.output_muted_.store(muted, std::memory_order_release);
}

JNIEXPORT void JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeSetFilter(JNIEnv *env, jobject, jstring filter) {
    const int fid = ps_filter_from_name(jstr_to_string(env, filter).c_str());
    std::lock_guard<std::mutex> lock(g_engine.mutex_);
    if (g_engine.dsp_) ps_dsp_set_filter(g_engine.dsp_, fid);
    if (g_engine.play_dsp_) ps_dsp_set_filter(g_engine.play_dsp_, fid);
}

JNIEXPORT void JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeSetGain(JNIEnv *, jobject, jdouble gain_db) {
    const double stepped = std::round(std::clamp(static_cast<double>(gain_db), 0.0, 60.0) / 6.0) * 6.0;
    std::lock_guard<std::mutex> lock(g_engine.mutex_);
    if (g_engine.dsp_) ps_dsp_set_gain_db(g_engine.dsp_, stepped);
    if (g_engine.play_dsp_) ps_dsp_set_gain_db(g_engine.play_dsp_, stepped);
}

JNIEXPORT jfloatArray JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativePopTraceBatch(JNIEnv *env, jobject) {
    std::lock_guard<std::mutex> lock(g_engine.mutex_);
    if (!g_engine.dsp_) return nullptr;
    ps_trace_batch_t b = {};
    if (!ps_dsp_pop_trace_batch(g_engine.dsp_, &b)) return nullptr;
    const jsize n = static_cast<jsize>(b.count);
    // Packed layout: [t, rate, rawPeak, count, min[0..count-1], max[0..count-1]]
    const jsize len = 4 + n * 2;
    std::vector<jfloat> packed(static_cast<size_t>(len));
    packed[0] = static_cast<jfloat>(b.t_sec);
    packed[1] = static_cast<jfloat>(b.rate_hz);
    packed[2] = b.raw_peak;
    packed[3] = static_cast<jfloat>(n);
    for (int i = 0; i < n; ++i) {
        packed[4 + i] = b.min_vals[i];
        packed[4 + n + i] = b.max_vals[i];
    }
    jfloatArray out = env->NewFloatArray(len);
    env->SetFloatArrayRegion(out, 0, len, packed.data());
    return out;
}

JNIEXPORT jstring JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeComputeQuality(JNIEnv *env, jobject) {
    std::lock_guard<std::mutex> lock(g_engine.mutex_);
    if (!g_engine.dsp_) return env->NewStringUTF("checking|0.0");
    ps_quality_t q = {};
    ps_dsp_compute_quality(g_engine.dsp_, &q);
    const char *name = ps_quality_state_name(q.state);
    g_engine.last_quality_ = name;
    char buf[96];
    std::snprintf(buf, sizeof(buf), "%s|%.4f", name, q.score);
    return env->NewStringUTF(buf);
}

JNIEXPORT jdoubleArray JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeGetStats(JNIEnv *env, jobject) {
    std::lock_guard<std::mutex> lock(g_engine.mutex_);
    g_engine.refresh_latency_locked();
    jdouble vals[12] = {0, 0, 0, 0, 0, 0, g_engine.input_latency_ms_, g_engine.output_latency_ms_, g_engine.io_buffer_ms_, 0, 0, 0};
    if (g_engine.live_ring_) {
        vals[0] = static_cast<jdouble>(ps_ring_get_underruns(g_engine.live_ring_));
        vals[2] = ps_ring_get_fill_ms(g_engine.live_ring_);
        vals[3] = ps_ring_get_delay_drift_ms(g_engine.live_ring_);
    }
    vals[1] = static_cast<jdouble>(ps_ring_get_overruns(g_engine.live_ring_) + ps_ring_get_overruns(g_engine.record_ring_));
    if (g_engine.dsp_) {
        vals[4] = static_cast<jdouble>(ps_dsp_get_limiter_hits(g_engine.dsp_));
        vals[5] = ps_dsp_take_limiting(g_engine.dsp_);
    }
    vals[9] = static_cast<jdouble>(g_engine.input_frames_total_.load(std::memory_order_relaxed));
    vals[10] = g_engine.stream_error_.load(std::memory_order_acquire) ? 1.0 : 0.0;
    vals[11] = (g_engine.writer_ && g_engine.writer_->write_failed()) ? 1.0 : 0.0;
    jdoubleArray out = env->NewDoubleArray(12);
    env->SetDoubleArrayRegion(out, 0, 12, vals);
    return out;
}

JNIEXPORT jdoubleArray JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeOpenPlayback(
    JNIEnv *env, jobject, jstring path, jstring filter, jdouble gain_db,
    jboolean loop, jdouble from_sec) {
    double sr = 48000.0;
    double frames = 0.0;
    int rc = g_engine.open_playback(jstr_to_string(env, path),
                                    jstr_to_string(env, filter),
                                    gain_db, loop, from_sec, sr, frames);
    if (rc != 0) return nullptr;
    jdouble vals[2] = {sr, frames};
    jdoubleArray out = env->NewDoubleArray(2);
    env->SetDoubleArrayRegion(out, 0, 2, vals);
    return out;
}

JNIEXPORT jint JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeReadPlaybackSamples(
    JNIEnv *env, jobject, jfloatArray out_buf, jint max_frames) {
    if (!out_buf || max_frames <= 0) return 0;
    jfloat *ptr = env->GetFloatArrayElements(out_buf, nullptr);
    if (!ptr) return 0;
    const int32_t n = g_engine.read_playback_filtered(ptr, static_cast<uint32_t>(max_frames));
    env->ReleaseFloatArrayElements(out_buf, ptr, 0);
    return n;
}

JNIEXPORT void JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeStopPlayback(JNIEnv *, jobject) {
    std::lock_guard<std::mutex> lock(g_engine.mutex_);
    g_engine.stop_playback_locked();
}

JNIEXPORT jdoubleArray JNICALL
Java_in_stewardmd_pocketsteth_PocketStethPlugin_nativeGetPlaybackState(JNIEnv *env, jobject) {
    jdouble vals[3] = {
        g_engine.play_pos_sec_.load(std::memory_order_relaxed),
        g_engine.play_active_.load(std::memory_order_acquire) ? 1.0 : 0.0,
        g_engine.play_ended_.load(std::memory_order_acquire) ? 1.0 : 0.0
    };
    jdoubleArray out = env->NewDoubleArray(3);
    env->SetDoubleArrayRegion(out, 0, 3, vals);
    return out;
}

JNIEXPORT jfloatArray JNICALL
Java_in_stewardmd_pocketsteth_PocketStethStore_nativeGetTrace(
    JNIEnv *env, jclass, jstring path, jstring filter, jint points) {
    std::vector<float> raw;
    uint32_t sr = 48000;
    if (!read_wav_i24_file(jstr_to_string(env, path), raw, sr) || raw.empty()) {
        return nullptr;
    }
    const int fid = ps_filter_from_name(jstr_to_string(env, filter).c_str());
    std::vector<float> sig;
    const float *src = raw.data();
    if (fid != PS_FILTER_RAW) {
        sig.resize(raw.size());
        ps_dsp_filter_offline(static_cast<double>(sr), fid, raw.data(), sig.data(), raw.size());
        src = sig.data();
    }
    const size_t target = static_cast<size_t>(std::max<int>(1, std::min<int>(points, static_cast<int>(raw.size()))));
    std::vector<jfloat> packed(2 + target * 2);
    packed[0] = static_cast<jfloat>(static_cast<double>(raw.size()) / static_cast<double>(sr));
    packed[1] = static_cast<jfloat>(target);
    for (size_t i = 0; i < target; ++i) {
        const size_t start = (i * raw.size()) / target;
        const size_t end = std::max(start + 1, ((i + 1) * raw.size()) / target);
        float lo = src[start];
        float hi = src[start];
        for (size_t j = start + 1; j < std::min(end, raw.size()); ++j) {
            lo = std::min(lo, src[j]);
            hi = std::max(hi, src[j]);
        }
        packed[2 + i] = std::clamp(lo, -1.0f, 1.0f);
        packed[2 + target + i] = std::clamp(hi, -1.0f, 1.0f);
    }
    jfloatArray out = env->NewFloatArray(static_cast<jsize>(packed.size()));
    env->SetFloatArrayRegion(out, 0, static_cast<jsize>(packed.size()), packed.data());
    return out;
}

JNIEXPORT jboolean JNICALL
Java_in_stewardmd_pocketsteth_PocketStethStore_nativeFilterWav(
    JNIEnv *env, jclass, jstring in_path, jstring out_path, jstring filter) {
    std::vector<float> raw;
    uint32_t sr = 48000;
    if (!read_wav_i24_file(jstr_to_string(env, in_path), raw, sr)) return JNI_FALSE;
    const int fid = ps_filter_from_name(jstr_to_string(env, filter).c_str());
    std::vector<float> out_sig(raw.size());
    ps_dsp_filter_offline(static_cast<double>(sr), fid, raw.data(), out_sig.data(), raw.size());
    const uint32_t data_bytes = static_cast<uint32_t>(raw.size() * 3);
    std::vector<uint8_t> pcm(data_bytes);
    ps_wav_encode_i24(out_sig.data(), pcm.data(), out_sig.size());
    FILE *fp = std::fopen(jstr_to_string(env, out_path).c_str(), "wb");
    if (!fp) return JNI_FALSE;
    uint8_t hdr[44];
    ps_wav_write_header(hdr, sr, data_bytes);
    const bool ok = (std::fwrite(hdr, 1, 44, fp) == 44)
                 && (data_bytes == 0 || std::fwrite(pcm.data(), 1, data_bytes, fp) == data_bytes);
    std::fclose(fp);
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL
Java_in_stewardmd_pocketsteth_PocketStethStore_nativeRepairWavHeader(
    JNIEnv *env, jclass, jstring path) {
    FILE *fp = std::fopen(jstr_to_string(env, path).c_str(), "r+b");
    if (!fp) return JNI_FALSE;
    std::fseek(fp, 0, SEEK_END);
    const long fsize = std::ftell(fp);
    if (fsize < 44) {
        std::fclose(fp);
        return JNI_FALSE;
    }
    const uint32_t actual_data = static_cast<uint32_t>(std::min<long>(fsize - 44, static_cast<long>(0xFFFFFFFFu - 36u)));
    uint8_t hdr[44];
    std::fseek(fp, 0, SEEK_SET);
    if (std::fread(hdr, 1, 44, fp) != 44) {
        std::fclose(fp);
        return JNI_FALSE;
    }
    const uint32_t stored_riff = read_le32(hdr + 4);
    const uint32_t stored_data = read_le32(hdr + 40);
    const uint32_t sr = read_le32(hdr + 24);
    if (stored_riff != (36u + actual_data) || stored_data != actual_data) {
        uint8_t fixed[44];
        ps_wav_write_header(fixed, sr > 0 ? sr : 48000u, actual_data);
        std::fseek(fp, 0, SEEK_SET);
        std::fwrite(fixed, 1, 44, fp);
        std::fflush(fp);
    }
    std::fclose(fp);
    return JNI_TRUE;
}

} // extern "C"
