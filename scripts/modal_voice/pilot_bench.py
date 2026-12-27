"""StewardMD Voice Milestone — Phase 1 Pilot Benchmark on Modal.

Builds a sealed 5-language + Indian medical evaluation suite on Modal Volume
`stewardmd-voice-vol` and benchmarks:
  - Phase 1A (ungated):
      1. live_one_small_q8   (models.stewardmd.in/whisper/ggml-one-small-1-q8_0.bin, 264 MB)
      2. live_small_med2_q8  (models.stewardmd.in/whisper/ggml-small-med2-q8_0.bin, 264 MB)
      3. turbo_q3_k          (whisper-large-v3-turbo GGML Q3_K, 368 MB)
      4. turbo_q4_0          (whisper-large-v3-turbo GGML Q4_0, 474 MB)
      5. turbo_f16           (whisper-large-v3-turbo GGML F16, 1.6 GB ceiling)
  - Phase 1B (requires Modal secret `hf-secret` with HF_TOKEN):
      6. sravaani_1_0_live   (ARTPARK-IISc/SraVaani-1.0-live — true streaming 480ms / 1040ms / offline)
      7. sravaani_1_5        (ARTPARK-IISc/SraVaani-1.5 — 39kh flagship FastConformer TDT)
      8. sravaani_0_5_live   (ARTPARK-IISc/SraVaani-0.5-live — lighter streaming CTC)

Usage:
  modal run scripts/modal_voice/pilot_bench.py --phase 1a
  modal run scripts/modal_voice/pilot_bench.py --phase 1b
"""

import json
import math
import os
import re
import shutil
import subprocess
import tarfile
import time
import unicodedata
from pathlib import Path

import modal

APP_NAME = "stewardmd-voice-pilot"
VOL_NAME = "stewardmd-voice-vol"

app = modal.App(APP_NAME)
vol = modal.Volume.from_name(VOL_NAME, create_if_missing=True)

# Lightweight CPU image for dataset preparation & scoring
prep_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "libsndfile1")
    .pip_install(
        "huggingface_hub>=0.27",
        "pyarrow>=17.0",
        "soundfile>=0.12",
        "numpy>=1.26",
        "scipy>=1.13",
        "jiwer>=3.0",
        "datasets>=3.0,<4.0",
    )
)

# Slim CPU-only whisper.cpp image (builds in ~20 seconds, zero CUDA compile bottleneck; runs sharded on 8-core CPUs)
whisper_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("git", "cmake", "build-essential", "curl", "libsndfile1", "libgomp1")
    .pip_install("huggingface_hub>=0.27", "jiwer>=3.0", "numpy>=1.26", "psutil>=6.0")
    .run_commands(
        "git clone --depth 1 https://github.com/ggml-org/whisper.cpp.git /opt/whisper.cpp",
        "cmake -B /opt/whisper.cpp/build-cpu /opt/whisper.cpp -DGGML_CUDA=0 -DGGML_NATIVE=OFF -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON",
        "cmake --build /opt/whisper.cpp/build-cpu --target whisper-cli -j$(nproc)",
    )
)

# GPU image for SraVaani / FastConformer / PyTorch models
sravaani_image = (
    modal.Image.from_registry("nvidia/cuda:12.4.1-runtime-ubuntu22.04", add_python="3.11")
    .apt_install("ffmpeg", "libsndfile1", "git")
    .pip_install(
        "torch>=2.4",
        "torchaudio>=2.4",
        "transformers>=4.46",
        "sentencepiece>=0.2",
        "huggingface_hub>=0.27",
        "soundfile>=0.12",
        "scipy>=1.13",
        "numpy>=1.26",
        "jiwer>=3.0",
        "psutil>=6.0",
    )
)


# ─────────────────────────────────────────────────────────────────────────────
# Text normalization & scoring (identical across ALL models)
# ─────────────────────────────────────────────────────────────────────────────
PUNCT_RE = re.compile(r"""[.,!?;:'"()\[\]{}\-–—_/\\|@#$%^&*+=~`<>।॥…‘’“”]""")
WS_RE = re.compile(r"\s+")
LATIN_WORD_RE = re.compile(r"\b[a-zA-Z][a-zA-Z0-9\-\.]{1,}\b")


def normalize_text(text: str) -> str:
    if not text:
        return ""
    s = unicodedata.normalize("NFC", str(text)).lower()
    s = PUNCT_RE.sub(" ", s)
    s = WS_RE.sub(" ", s).strip()
    return s


def score_predictions(manifest: list[dict], preds: dict[str, str]) -> dict:
    import jiwer

    by_split: dict[str, dict] = {}
    by_lang: dict[str, dict] = {}

    for item in manifest:
        cid = item["id"]
        split = item["split"]
        lang = item["lang"]
        ref_raw = item["text"]
        hyp_raw = preds.get(cid, "")

        ref = normalize_text(ref_raw)
        hyp = normalize_text(hyp_raw)

        for bucket_map, key in ((by_split, split), (by_lang, lang)):
            b = bucket_map.setdefault(
                key,
                {
                    "n": 0,
                    "audio_sec": 0.0,
                    "refs": [],
                    "hyps": [],
                    "entity_total": 0,
                    "entity_hits": 0,
                    "latin_total": 0,
                    "latin_hits": 0,
                    "silence_nonempty": 0,
                },
            )
            b["n"] += 1
            b["audio_sec"] += float(item.get("duration", 0.0))

            if split == "silence_gate":
                if hyp:
                    b["silence_nonempty"] += 1
                continue

            if ref:
                b["refs"].append(ref)
                b["hyps"].append(hyp)

            # Medical entity recall (Eka Care annotations)
            ents = item.get("medical_entities") or []
            for ent in ents:
                e_norm = normalize_text(ent)
                if len(e_norm) >= 2:
                    b["entity_total"] += 1
                    if e_norm in hyp:
                        b["entity_hits"] += 1

            # Latin-script English word retention on code-switched Indic clips
            if lang != "en":
                lat_words = {w.lower() for w in LATIN_WORD_RE.findall(ref_raw)}
                hyp_lat = {w.lower() for w in LATIN_WORD_RE.findall(hyp_raw)}
                for lw in lat_words:
                    if len(lw) >= 3:
                        b["latin_total"] += 1
                        if lw in hyp_lat:
                            b["latin_hits"] += 1

    def finalize(bucket_map: dict[str, dict]) -> dict:
        out = {}
        for k, b in sorted(bucket_map.items()):
            entry = {
                "n": b["n"],
                "audio_sec": round(b["audio_sec"], 1),
            }
            if k == "silence_gate" or k == "silence":
                entry["hallucinations"] = b["silence_nonempty"]
                entry["hallucination_rate_pct"] = round(100.0 * b["silence_nonempty"] / max(1, b["n"]), 1)
            else:
                if b["refs"]:
                    # jiwer fails if all refs empty; we already filtered ref != ""
                    hyps_safe = [h if h else "" for h in b["hyps"]]
                    wer_val = jiwer.wer(b["refs"], hyps_safe)
                    cer_val = jiwer.cer(b["refs"], hyps_safe)
                    entry["wer_pct"] = round(100.0 * wer_val, 2)
                    entry["cer_pct"] = round(100.0 * cer_val, 2)
                if b["entity_total"] > 0:
                    entry["med_entity_recall_pct"] = round(100.0 * b["entity_hits"] / b["entity_total"], 1)
                    entry["med_entity_n"] = b["entity_total"]
                if b["latin_total"] > 0:
                    entry["latin_en_retention_pct"] = round(100.0 * b["latin_hits"] / b["latin_total"], 1)
                    entry["latin_en_n"] = b["latin_total"]
            out[k] = entry
        return out

    return {"by_split": finalize(by_split), "by_lang": finalize(by_lang)}


# ─────────────────────────────────────────────────────────────────────────────
# Step 1: Build the sealed 5-language + Indian medical benchmark suite (CPU)
# ─────────────────────────────────────────────────────────────────────────────
@app.function(
    image=prep_image,
    volumes={"/vol": vol},
    cpu=4,
    memory=8192,
    timeout=1800,
)
def build_benchmark(force: bool = False) -> dict:
    import io
    import random

    import numpy as np
    import pyarrow.parquet as pq
    import soundfile as sf
    from huggingface_hub import hf_hub_download
    from scipy.signal import resample_poly

    bench_dir = Path("/vol/bench")
    wav_dir = bench_dir / "wavs"
    manifest_path = bench_dir / "manifest.jsonl"

    if manifest_path.exists() and not force:
        lines = [json.loads(l) for l in manifest_path.read_text().splitlines() if l.strip()]
        print(f"Benchmark already exists with {len(lines)} clips at {manifest_path}")
        return {"clips": len(lines), "cached": True}

    wav_dir.mkdir(parents=True, exist_ok=True)
    rng = random.Random(42)
    records: list[dict] = []

    def write_wav_16k(raw_bytes: bytes, out_path: Path, ext_hint: str = ".wav") -> float:
        """Decode any audio bytes (wav/flac/m4a/mp3/ogg) to 16 kHz mono PCM16 WAV."""
        try:
            data, sr = sf.read(io.BytesIO(raw_bytes), dtype="float32", always_2d=False)
            if data.ndim > 1:
                data = data.mean(axis=1)
            if sr != 16000:
                g = math.gcd(sr, 16000)
                data = resample_poly(data, 16000 // g, sr // g).astype(np.float32)
            sf.write(str(out_path), data, 16000, subtype="PCM_16")
            return len(data) / 16000.0
        except Exception:
            tmp_in = out_path.with_suffix(ext_hint or ".bin")
            tmp_in.write_bytes(raw_bytes)
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp_in), "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", str(out_path)],
                check=True,
            )
            tmp_in.unlink(missing_ok=True)
            info = sf.info(str(out_path))
            return float(info.duration)

    # 1. Eka Care Indian Medical ASR (EN + HI code-switched!)
    from datasets import Audio, load_dataset

    for cfg, split_name, lang_code, limit in [
        ("en", "en_eka_med", "en", 100),
        ("hi", "hi_eka_med", "hi", 100),
    ]:
        print(f"Loading ekacare/eka-medical-asr-evaluation-dataset [{cfg}]...")
        ds = load_dataset("ekacare/eka-medical-asr-evaluation-dataset", cfg, split="test")
        ds = ds.cast_column("audio", Audio(decode=False))
        # Prefer clips with duration 2.0..20.0s and non-empty text
        candidates = []
        for idx, row in enumerate(ds):
            txt = (row.get("text") or "").strip()
            dur = float(row.get("duration") or 0.0)
            if not txt or dur < 1.5 or dur > 22.0:
                continue
            ents_raw = row.get("medical_entities")
            ents = []
            if ents_raw:
                try:
                    parsed = json.loads(ents_raw) if isinstance(ents_raw, str) else ents_raw
                    ents = [e[0] for e in parsed if isinstance(e, (list, tuple)) and e]
                except Exception:
                    pass
            candidates.append((idx, row, ents))
        # Sort so entity-rich clips are well represented, deterministic shuffle
        rng.shuffle(candidates)
        with_ents = [c for c in candidates if c[2]]
        without_ents = [c for c in candidates if not c[2]]
        picked = (with_ents[: int(limit * 0.75)] + without_ents)[:limit]
        for n_i, (idx, row, ents) in enumerate(picked):
            cid = f"{split_name}_{n_i:03d}"
            out_wav = wav_dir / f"{cid}.wav"
            au = row["audio"]
            raw = au["bytes"] if au.get("bytes") else Path(au["path"]).read_bytes()
            ext = Path(row.get("file_name") or ".m4a").suffix or ".m4a"
            dur = write_wav_16k(raw, out_wav, ext)
            records.append(
                {
                    "id": cid,
                    "split": split_name,
                    "lang": lang_code,
                    "wav": str(out_wav),
                    "duration": round(dur, 2),
                    "text": (row["text"] or "").strip(),
                    "medical_entities": ents,
                    "source": f"ekacare/{cfg}",
                }
            )
        print(f"  -> added {len(picked)} clips for {split_name}")

    # 2. FLEURS test sets (HI, TE, TA, KN) — direct tarball download (no dataset script needed!)
    for fleurs_cfg, split_name, lang_code, limit in [
        ("hi_in", "hi_fleurs", "hi", 80),
        ("te_in", "te_fleurs", "te", 80),
        ("ta_in", "ta_fleurs", "ta", 80),
        ("kn_in", "kn_fleurs", "kn", 80),
    ]:
        print(f"Loading google/fleurs [{fleurs_cfg}/test]...")
        tsv_path = hf_hub_download(
            repo_id="google/fleurs",
            repo_type="dataset",
            filename=f"data/{fleurs_cfg}/test.tsv",
        )
        tar_path = hf_hub_download(
            repo_id="google/fleurs",
            repo_type="dataset",
            filename=f"data/{fleurs_cfg}/audio/test.tar.gz",
        )
        # FLEURS TSV columns: id, filename, raw_transcription, transcription, ...
        meta = {}
        for line in Path(tsv_path).read_text(encoding="utf-8").splitlines():
            parts = line.split("\t")
            if len(parts) >= 3:
                meta[parts[1].strip()] = parts[2].strip()
        picked_items = []
        with tarfile.open(tar_path, "r:gz") as tf:
            members = [m for m in tf.getmembers() if m.isfile() and m.name.endswith(".wav")]
            rng.shuffle(members)
            for m in members:
                base = os.path.basename(m.name)
                txt = meta.get(base)
                if not txt:
                    continue
                raw = tf.extractfile(m).read()
                cid = f"{split_name}_{len(picked_items):03d}"
                out_wav = wav_dir / f"{cid}.wav"
                dur = write_wav_16k(raw, out_wav, ".wav")
                if dur < 1.0 or dur > 25.0:
                    out_wav.unlink(missing_ok=True)
                    continue
                picked_items.append(
                    {
                        "id": cid,
                        "split": split_name,
                        "lang": lang_code,
                        "wav": str(out_wav),
                        "duration": round(dur, 2),
                        "text": txt,
                        "medical_entities": [],
                        "source": f"fleurs/{fleurs_cfg}",
                    }
                )
                if len(picked_items) >= limit:
                    break
        records.extend(picked_items)
        print(f"  -> added {len(picked_items)} clips for {split_name}")

    # 3. Held-out last parquet shards from astaxmjyorewa/indic-asr-ccby (NEVER used in training!)
    parquet_specs = [
        ("data/mann_ki_baat/en/train-00003.parquet", "en_in_gen", "en", 35),
        ("data/wordproject/en/train-00006.parquet", "en_in_gen", "en", 35),
        ("data/hi_agarwalayushi/hi/train-00175.parquet", "hi_hinglish", "hi", 60),
        ("data/indicvoices/te/train-00054.parquet", "te_indicvoices", "te", 60),
        ("data/indicvoices/ta/train-00078.parquet", "ta_indicvoices", "ta", 60),
        ("data/indicvoices/kn/train-00059.parquet", "kn_indicvoices", "kn", 60),
    ]
    split_counters: dict[str, int] = {}
    for pfile, split_name, lang_code, limit in parquet_specs:
        print(f"Loading indic-asr-ccby [{pfile}]...")
        local_pq = hf_hub_download(
            repo_id="astaxmjyorewa/indic-asr-ccby",
            repo_type="dataset",
            filename=pfile,
        )
        tbl = pq.read_table(local_pq, columns=["audio", "text", "duration"])
        idxs = list(range(tbl.num_rows))
        rng.shuffle(idxs)
        added = 0
        for r_i in idxs:
            txt = (tbl["text"][r_i].as_py() or "").strip()
            dur_est = float(tbl["duration"][r_i].as_py() or 0.0)
            if not txt or len(txt.split()) < 3 or dur_est < 1.5 or dur_est > 22.0:
                continue
            au = tbl["audio"][r_i].as_py()
            raw = au.get("bytes") if isinstance(au, dict) else None
            if not raw:
                continue
            c_idx = split_counters.get(split_name, 0)
            cid = f"{split_name}_{c_idx:03d}"
            out_wav = wav_dir / f"{cid}.wav"
            dur = write_wav_16k(raw, out_wav, ".flac")
            split_counters[split_name] = c_idx + 1
            records.append(
                {
                    "id": cid,
                    "split": split_name,
                    "lang": lang_code,
                    "wav": str(out_wav),
                    "duration": round(dur, 2),
                    "text": txt,
                    "medical_entities": [],
                    "source": f"indic-asr-ccby/{pfile}",
                }
            )
            added += 1
            if added >= limit:
                break
        print(f"  -> added {added} clips from {pfile}")

    # 4. Silence / Ambient Room Noise gate (12 clips)
    np_rng = np.random.default_rng(42)
    for i, (kind, dur_s, amp) in enumerate(
        [
            ("zero", 3.0, 0.0),
            ("zero", 6.0, 0.0),
            ("zero", 10.0, 0.0),
            ("zero", 15.0, 0.0),
            ("quiet_room", 3.0, 0.002),
            ("quiet_room", 6.0, 0.002),
            ("quiet_room", 10.0, 0.003),
            ("quiet_room", 15.0, 0.003),
            ("clinic_ac", 3.0, 0.012),
            ("clinic_ac", 6.0, 0.012),
            ("clinic_ac", 10.0, 0.015),
            ("clinic_ac", 15.0, 0.015),
        ]
    ):
        n_samp = int(dur_s * 16000)
        if amp == 0.0:
            sig = np.zeros(n_samp, dtype=np.float32)
        else:
            white = np_rng.normal(0, amp, n_samp).astype(np.float32)
            # Simple low-pass for realistic AC/room hum
            sig = np.convolve(white, np.ones(8, dtype=np.float32) / 8.0, mode="same")
        cid = f"silence_gate_{i:02d}"
        out_wav = wav_dir / f"{cid}.wav"
        sf.write(str(out_wav), sig, 16000, subtype="PCM_16")
        records.append(
            {
                "id": cid,
                "split": "silence_gate",
                "lang": "silence",
                "wav": str(out_wav),
                "duration": dur_s,
                "text": "",
                "medical_entities": [],
                "source": f"synth/{kind}",
            }
        )

    with manifest_path.open("w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    vol.commit()
    summary = {}
    for r in records:
        summary[r["split"]] = summary.get(r["split"], 0) + 1
    print(f"Built sealed benchmark: {len(records)} total clips -> {summary}")
    return {"clips": len(records), "by_split": summary}


# ─────────────────────────────────────────────────────────────────────────────
# Step 2A: Evaluate whisper.cpp GGML models (L4 GPU + 10-clip CPU speed/RAM probe)
# ─────────────────────────────────────────────────────────────────────────────
@app.function(
    image=whisper_image,
    volumes={"/vol": vol},
    cpu=8,
    memory=4096,
    timeout=900,
)
def whisper_cpu_shard(
    tag: str,
    model_file: str,
    shard_items: list[dict],
    lang_mode: str,
    measure_4t: bool = False,
) -> dict:
    """Run whisper-cli CPU on one shard of ~80-100 clips."""
    vol.reload()
    local_bin = Path("/vol/models/ggml") / model_file
    cpu_cli = "/opt/whisper.cpp/build-cpu/bin/whisper-cli"

    local_wav_dir = Path(f"/tmp/wavs_{tag}_{os.getpid()}")
    shutil.rmtree(local_wav_dir, ignore_errors=True)
    local_wav_dir.mkdir(parents=True, exist_ok=True)
    local_wav_map: dict[str, Path] = {}
    for item in shard_items:
        dst = local_wav_dir / f"{item['id']}.wav"
        os.symlink(item["wav"], dst)
        local_wav_map[item["id"]] = dst

    groups: dict[str, list[dict]] = {}
    for item in shard_items:
        if lang_mode == "en":
            dl = "en"
        elif lang_mode == "auto":
            dl = "auto"
        elif lang_mode == "oracle":
            dl = "en" if item["lang"] == "silence" else item["lang"]
        else:
            dl = lang_mode
        groups.setdefault(dl, []).append(item)

    preds: dict[str, str] = {}
    for dl, items in groups.items():
        wavs = [str(local_wav_map[it["id"]]) for it in items]
        cmd = [
            cpu_cli,
            "-m",
            str(local_bin),
            "-t",
            "8",
            "-l",
            dl,
            "-nt",
            "-np",
            "-otxt",
            "-bs",
            "1",
            "-bo",
            "1",
        ] + wavs
        res = subprocess.run(cmd, capture_output=True)
        if res.returncode != 0:
            err_tail = res.stderr.decode("utf-8", errors="replace")[-400:]
            print(f"WARN whisper-cli rc={res.returncode}: {err_tail}")
        for it in items:
            txt_path = Path(str(local_wav_map[it["id"]]) + ".txt")
            if txt_path.exists():
                preds[it["id"]] = txt_path.read_text(encoding="utf-8", errors="replace").strip()
                txt_path.unlink(missing_ok=True)
            else:
                preds[it["id"]] = ""

    probe = {}
    if measure_4t and shard_items:
        probe_clips = shard_items[:8]
        probe_audio_sec = sum(c["duration"] for c in probe_clips)
        cpu_args = [
            cpu_cli,
            "-m",
            str(local_bin),
            "-t",
            "4",
            "-l",
            "en" if lang_mode == "en" else "auto",
            "-nt",
            "-np",
            "-bs",
            "1",
            "-bo",
            "1",
        ] + [str(local_wav_map[c["id"]]) for c in probe_clips]
        probe_py = (
            "import json, resource, subprocess, sys, time\n"
            "t0 = time.time()\n"
            "p = subprocess.run(json.loads(sys.argv[1]), capture_output=True)\n"
            "dt = time.time() - t0\n"
            "rss = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / 1024.0\n"
            "print(json.dumps({'dt': dt, 'rss_mb': round(rss, 1), 'rc': p.returncode}))\n"
        )
        probe_out = subprocess.run(["python3", "-c", probe_py, json.dumps(cpu_args)], capture_output=True, text=True, check=True)
        ps = json.loads(probe_out.stdout.strip().splitlines()[-1])
        probe = {
            "peak_cpu_rss_mb": ps["rss_mb"],
            "cpu_4t_rtfx": round(probe_audio_sec / max(0.01, ps["dt"]), 2),
        }

    shutil.rmtree(local_wav_dir, ignore_errors=True)
    return {"preds": preds, "probe": probe}


@app.function(
    image=whisper_image,
    volumes={"/vol": vol},
    cpu=4,
    memory=4096,
    timeout=1800,
)
def eval_whisper_ggml(
    tag: str,
    model_source: str,
    model_file: str,
    lang_mode: str = "en",
    only_splits: list[str] | None = None,
) -> dict:
    """Cache GGML weights once, fan out across 8-core CPU shards in parallel, score & save."""
    from huggingface_hub import hf_hub_download

    vol.reload()
    res_dir = Path("/vol/results")
    cached_json = res_dir / f"{tag}.json"
    if cached_json.exists():
        print(f"[{tag}] Using cached result {cached_json}")
        return json.loads(cached_json.read_text(encoding="utf-8"))

    models_dir = Path("/vol/models/ggml")
    models_dir.mkdir(parents=True, exist_ok=True)
    local_bin = models_dir / model_file

    if not local_bin.exists():
        tmp_dl = Path(f"/tmp/{tag}_{model_file}")
        if model_source.startswith("http://") or model_source.startswith("https://"):
            print(f"Downloading {model_source} -> {tmp_dl}")
            subprocess.run(["curl", "-fL", "--retry", "3", "-o", str(tmp_dl), model_source], check=True)
        else:
            print(f"Downloading HF {model_source}/{model_file}...")
            p = hf_hub_download(repo_id=model_source, filename=model_file)
            shutil.copy2(p, tmp_dl)
        try:
            tmp_vol = models_dir / f".{model_file}.{os.getpid()}.tmp"
            shutil.copy2(tmp_dl, tmp_vol)
            os.replace(tmp_vol, local_bin)
            vol.commit()
        except Exception as e:
            print(f"Concurrent cache save notice: {e}")
            vol.reload()

    size_mb = round(local_bin.stat().st_size / (1024 * 1024), 1)
    manifest = [json.loads(l) for l in Path("/vol/bench/manifest.jsonl").read_text().splitlines() if l.strip()]
    if only_splits:
        manifest = [m for m in manifest if m["split"] in set(only_splits)]

    t0 = time.time()
    shard_size = 25
    shards = [manifest[i : i + shard_size] for i in range(0, len(manifest), shard_size)]
    handles = [
        whisper_cpu_shard.spawn(
            tag=f"{tag}_s{idx}",
            model_file=model_file,
            shard_items=sh,
            lang_mode=lang_mode,
            measure_4t=(idx == 0),
        )
        for idx, sh in enumerate(shards)
    ]
    preds: dict[str, str] = {}
    peak_rss_mb = 0.0
    cpu_rtfx = 0.0
    for h in handles:
        out = h.get()
        preds.update(out["preds"])
        if out.get("probe"):
            peak_rss_mb = out["probe"]["peak_cpu_rss_mb"]
            cpu_rtfx = out["probe"]["cpu_4t_rtfx"]

    elapsed = round(time.time() - t0, 1)
    scores = score_predictions(manifest, preds)
    result = {
        "tag": tag,
        "model_file": model_file,
        "lang_mode": lang_mode,
        "size_mb": size_mb,
        "peak_cpu_rss_mb": peak_rss_mb,
        "cpu_4t_rtfx": cpu_rtfx,
        "wall_eval_sec": elapsed,
        "scores": scores,
    }

    res_dir = Path("/vol/results")
    res_dir.mkdir(parents=True, exist_ok=True)
    (res_dir / f"{tag}.json").write_text(json.dumps(result, indent=2, ensure_ascii=False))
    (res_dir / f"{tag}_preds.json").write_text(json.dumps(preds, indent=2, ensure_ascii=False))
    vol.commit()
    print(f"[{tag}] size={size_mb}MB rss={peak_rss_mb}MB cpu_4t_rtfx={cpu_rtfx}x wall={elapsed}s")
    print(json.dumps(scores["by_lang"], indent=2))
    return result


# ─────────────────────────────────────────────────────────────────────────────
# Step 2B: Evaluate SraVaani streaming & flagship FastConformer TDT (needs HF_TOKEN)
# ─────────────────────────────────────────────────────────────────────────────
@app.function(
    image=sravaani_image,
    volumes={"/vol": vol},
    secrets=[modal.Secret.from_dict({"HF_TOKEN": os.environ.get("HF_TOKEN", "")})],
    gpu="L4",
    cpu=4,
    memory=16384,
    timeout=1800,
)
def eval_sravaani(
    tag: str,
    repo_id: str,
    att_context: str = "offline",
) -> dict:
    """Evaluate ARTPARK-IISc/SraVaani-1.0-live / 1.5 / 0.5-live on the exact same sealed benchmark."""
    import psutil
    import torch
    from transformers import AutoModel

    token = os.environ.get("HF_TOKEN")
    assert token, "HF_TOKEN missing in Modal secret `hf-secret`"

    os.environ["HF_HOME"] = "/vol/hf_cache"
    manifest = [json.loads(l) for l in Path("/vol/bench/manifest.jsonl").read_text().splitlines() if l.strip()]

    proc = psutil.Process(os.getpid())
    rss_before = proc.memory_info().rss / (1024 * 1024)

    print(f"Loading {repo_id} (att_context={att_context})...")
    model = AutoModel.from_pretrained(repo_id, trust_remote_code=True, token=token)

    # Compute parameter count & FP16 / INT8 weight footprint
    n_params = sum(p.numel() for p in model.parameters())
    fp16_mb = round(n_params * 2 / (1024 * 1024), 1)
    int8_est_mb = round(n_params * 1 / (1024 * 1024), 1)

    model = model.to("cuda").eval()
    rss_after = proc.memory_info().rss / (1024 * 1024)
    vram_mb = round(torch.cuda.memory_allocated() / (1024 * 1024), 1)

    # Configure streaming lookahead if model supports it
    transcribe_kwargs = {}
    if att_context != "offline":
        # SraVaani-*-live accepts att_context_size or lookahead arg; inspect signature safely
        import inspect

        sig = inspect.signature(model.transcribe)
        print(f"model.transcribe signature: {sig}")
        if "att_context_size" in sig.parameters:
            ctx_map = {"0ms": [70, 0], "80ms": [70, 1], "480ms": [70, 6], "1040ms": [70, 13]}
            transcribe_kwargs["att_context_size"] = ctx_map.get(att_context, [70, 6])
        elif "lookahead" in sig.parameters:
            transcribe_kwargs["lookahead"] = int(att_context.replace("ms", ""))

    preds: dict[str, str] = {}
    t0 = time.time()
    total_audio = sum(m["duration"] for m in manifest)

    # Batch or single-stream transcription
    bs = 1 if att_context != "offline" else 8
    for i in range(0, len(manifest), bs):
        batch = manifest[i : i + bs]
        wavs = [m["wav"] for m in batch]
        try:
            with torch.inference_mode():
                outs = model.transcribe(wavs, **transcribe_kwargs)
            if isinstance(outs, str):
                outs = [outs]
            for m, txt in zip(batch, outs):
                preds[m["id"]] = txt if isinstance(txt, str) else str(txt)
        except Exception as e:
            print(f"WARN batch {i}: {e}")
            for m in batch:
                try:
                    with torch.inference_mode():
                        o = model.transcribe([m["wav"]], **transcribe_kwargs)
                    preds[m["id"]] = o[0] if isinstance(o, list) else str(o)
                except Exception as e2:
                    print(f"ERR clip {m['id']}: {e2}")
                    preds[m["id"]] = ""

    elapsed = round(time.time() - t0, 1)
    gpu_rtfx = round(total_audio / max(0.01, elapsed), 2)
    scores = score_predictions(manifest, preds)

    result = {
        "tag": tag,
        "repo_id": repo_id,
        "att_context": att_context,
        "params_m": round(n_params / 1e6, 1),
        "fp16_mb": fp16_mb,
        "int8_est_mb": int8_est_mb,
        "gpu_vram_mb": vram_mb,
        "host_rss_delta_mb": round(rss_after - rss_before, 1),
        "gpu_eval_sec": elapsed,
        "gpu_rtfx": gpu_rtfx,
        "scores": scores,
    }
    res_dir = Path("/vol/results")
    res_dir.mkdir(parents=True, exist_ok=True)
    (res_dir / f"{tag}.json").write_text(json.dumps(result, indent=2, ensure_ascii=False))
    (res_dir / f"{tag}_preds.json").write_text(json.dumps(preds, indent=2, ensure_ascii=False))
    vol.commit()
    print(f"[{tag}] params={result['params_m']}M int8~{int8_est_mb}MB gpu_rtfx={gpu_rtfx}x")
    print(json.dumps(scores["by_lang"], indent=2))
    return result


# ─────────────────────────────────────────────────────────────────────────────
# Local entrypoint — runs Phase 1A or Phase 1B and prints markdown comparison
# ─────────────────────────────────────────────────────────────────────────────
@app.local_entrypoint()
def main(phase: str = "1a", force_bench: bool = False):
    print(f"=== StewardMD Voice Pilot Benchmark (phase={phase}) ===")
    b_info = build_benchmark.remote(force=force_bench)
    print("Benchmark ready:", b_info)

    results = []
    if phase == "1a":
        jobs = [
            # Live PR #3353 unified model (exact app decode mode: -l en)
            ("live_one_small_q8", "https://models.stewardmd.in/whisper/ggml-one-small-1-q8_0.bin", "ggml-one-small-1-q8_0.bin", "en", None),
            # Live medical English specialist (reference for EN)
            ("live_small_med2_q8", "https://models.stewardmd.in/whisper/ggml-small-med2-q8_0.bin", "ggml-small-med2-q8_0.bin", "en", ["en_eka_med", "en_in_gen", "silence_gate"]),
            # Whisper-Large-v3-Turbo Q3_K (368 MB — fits <400 MB budget!) in auto-detect mode
            ("turbo_q3_k_auto", "Pomni/whisper-large-v3-turbo-ggml-allquants", "ggml-large-v3-turbo-q3_k.bin", "auto", None),
            # Whisper-Large-v3-Turbo Q3_K with oracle language hint (measures upper bound if lang known)
            ("turbo_q3_k_oracle", "Pomni/whisper-large-v3-turbo-ggml-allquants", "ggml-large-v3-turbo-q3_k.bin", "oracle", None),
            # Whisper-Large-v3-Turbo Q4_0 (474 MB) in auto mode to measure Q3_K quant loss
            ("turbo_q4_0_auto", "Pomni/whisper-large-v3-turbo-ggml-allquants", "ggml-large-v3-turbo-q4_0.bin", "auto", None),
        ]
        # Run in parallel across Modal L4 workers for max speed (wall time ~3-4 min, total GPU cost ~$0.25!)
        handles = [
            eval_whisper_ggml.spawn(tag=t, model_source=src, model_file=mf, lang_mode=lm, only_splits=ospl)
            for (t, src, mf, lm, ospl) in jobs
        ]
        results = [h.get() for h in handles]

    elif phase == "1b":
        jobs = [
            ("sravaani_1_0_live_480ms", "ARTPARK-IISc/SraVaani-1.0-live", "480ms"),
            ("sravaani_1_0_live_1040ms", "ARTPARK-IISc/SraVaani-1.0-live", "1040ms"),
            ("sravaani_1_0_live_offline", "ARTPARK-IISc/SraVaani-1.0-live", "offline"),
            ("sravaani_1_5_offline", "ARTPARK-IISc/SraVaani-1.5", "offline"),
            ("sravaani_0_5_live_480ms", "ARTPARK-IISc/SraVaani-0.5-live", "480ms"),
        ]
        handles = [eval_sravaani.spawn(tag=t, repo_id=r, att_context=ctx) for (t, r, ctx) in jobs]
        results = [h.get() for h in handles]

    print("\n" + "=" * 90)
    print(f"PILOT BENCHMARK SUMMARY ({phase.upper()})")
    print("=" * 90)
    header = f"{'Model':26s} | {'SizeMB':>6s} | {'EN':>6s} | {'HI':>6s} | {'TE':>6s} | {'TA':>6s} | {'KN':>6s} | {'MedEnt':>6s} | {'SilHal':>6s}"
    print(header)
    print("-" * len(header))
    for r in results:
        bl = r["scores"]["by_lang"]
        bs = r["scores"]["by_split"]
        sz = r.get("size_mb", r.get("int8_est_mb", 0))
        en = bl.get("en", {}).get("wer_pct", "-")
        hi = bl.get("hi", {}).get("wer_pct", "-")
        te = bl.get("te", {}).get("wer_pct", "-")
        ta = bl.get("ta", {}).get("wer_pct", "-")
        kn = bl.get("kn", {}).get("wer_pct", "-")
        me = bs.get("en_eka_med", {}).get("med_entity_recall_pct", "-")
        sh = bl.get("silence", {}).get("hallucinations", "-")
        print(f"{r['tag']:26s} | {str(sz):>6s} | {str(en):>6s} | {str(hi):>6s} | {str(te):>6s} | {str(ta):>6s} | {str(kn):>6s} | {str(me):>6s} | {str(sh):>6s}")

    out_local = Path("scripts/modal_voice") / f"pilot_{phase}_summary.json"
    out_local.write_text(json.dumps(results, indent=2, ensure_ascii=False))
    print(f"\nSaved full JSON summary to {out_local}")
