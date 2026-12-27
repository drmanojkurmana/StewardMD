"""Benchmark ungated SraVaani checkpoints on the EXACT same 809-clip sealed StewardMD benchmark:
  1. betterflow_sravaani_0_5_live  (sherpa-onnx TRUE streaming cache-aware FastConformer CTC, INT8 CPU)
  2. sravaani_1_0_nemo_tdt         (athaze/SraVaani_nemoTDT — full NeMo FastConformer TDT, L4 GPU)

Usage:
  modal run scripts/modal_voice/bench_sravaani_ungated.py
"""

import json
import os
import re
import resource
import time
import unicodedata
from pathlib import Path

import modal

APP_NAME = "stewardmd-voice-sravaani-bench"
VOL_NAME = "stewardmd-voice-vol"

app = modal.App(APP_NAME)
vol = modal.Volume.from_name(VOL_NAME, create_if_missing=True)

sherpa_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("libsndfile1")
    .pip_install(
        "sherpa-onnx>=1.11",
        "huggingface_hub>=0.27",
        "soundfile>=0.12",
        "numpy>=1.26",
        "jiwer>=3.0",
        "psutil>=6.0",
    )
)

nemo_image = (
    modal.Image.from_registry("nvidia/cuda:12.4.1-runtime-ubuntu22.04", add_python="3.11")
    .apt_install("ffmpeg", "libsndfile1", "git", "build-essential")
    .pip_install(
        "torch>=2.4",
        "torchaudio>=2.4",
        "Cython",
        "nemo_toolkit[asr]>=2.0",
        "huggingface_hub>=0.27",
        "soundfile>=0.12",
        "jiwer>=3.0",
        "psutil>=6.0",
    )
)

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
            for ent in item.get("medical_entities") or []:
                e_norm = normalize_text(ent)
                if len(e_norm) >= 2:
                    b["entity_total"] += 1
                    if e_norm in hyp:
                        b["entity_hits"] += 1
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
            entry = {"n": b["n"], "audio_sec": round(b["audio_sec"], 1)}
            if k in ("silence_gate", "silence"):
                entry["hallucinations"] = b["silence_nonempty"]
                entry["hallucination_rate_pct"] = round(100.0 * b["silence_nonempty"] / max(1, b["n"]), 1)
            else:
                if b["refs"]:
                    entry["wer_pct"] = round(100.0 * jiwer.wer(b["refs"], [h or "" for h in b["hyps"]]), 2)
                    entry["cer_pct"] = round(100.0 * jiwer.cer(b["refs"], [h or "" for h in b["hyps"]]), 2)
                if b["entity_total"] > 0:
                    entry["med_entity_recall_pct"] = round(100.0 * b["entity_hits"] / b["entity_total"], 1)
                    entry["med_entity_n"] = b["entity_total"]
                if b["latin_total"] > 0:
                    entry["latin_en_retention_pct"] = round(100.0 * b["latin_hits"] / b["latin_total"], 1)
                    entry["latin_en_n"] = b["latin_total"]
            out[k] = entry
        return out

    return {"by_split": finalize(by_split), "by_lang": finalize(by_lang)}


@app.function(
    image=sherpa_image,
    volumes={"/vol": vol},
    cpu=4,
    memory=4096,
    timeout=900,
)
def sherpa_shard(model_path: str, tokens_path: str, shard_items: list[dict]) -> dict:
    import numpy as np
    import sherpa_onnx
    import soundfile as sf

    vol.reload()
    recognizer = sherpa_onnx.OnlineRecognizer.from_nemo_ctc(
        model=model_path,
        tokens=tokens_path,
        num_threads=4,
        sample_rate=16000,
        feature_dim=128,
        decoding_method="greedy_search",
    )
    tail_pad = np.zeros(int(1.4 * 16000), dtype=np.float32)
    chunk_samples = int(0.32 * 16000)

    preds: dict[str, str] = {}
    total_audio = 0.0
    t0 = time.time()
    for item in shard_items:
        wav, _ = sf.read(item["wav"], dtype="float32")
        if wav.ndim > 1:
            wav = wav.mean(axis=1)
        total_audio += len(wav) / 16000.0
        stream = recognizer.create_stream()
        for pos in range(0, len(wav), chunk_samples):
            stream.accept_waveform(16000, wav[pos : pos + chunk_samples])
            while recognizer.is_ready(stream):
                recognizer.decode_stream(stream)
        stream.accept_waveform(16000, tail_pad)
        stream.input_finished()
        while recognizer.is_ready(stream):
            recognizer.decode_stream(stream)
        preds[item["id"]] = recognizer.get_result(stream).strip()
    dt = time.time() - t0
    rss_mb = round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0, 1)
    return {"preds": preds, "audio_sec": total_audio, "dt": dt, "rss_mb": rss_mb}


@app.function(
    image=sherpa_image,
    volumes={"/vol": vol},
    cpu=2,
    memory=2048,
    timeout=900,
)
def eval_betterflow_streaming() -> dict:
    """True word-by-word streaming eval of SraVaani-0.5-live INT8 via sherpa-onnx across 4 parallel 4-CPU shards."""
    from huggingface_hub import hf_hub_download

    vol.reload()
    tag = "sravaani_0_5_live_sherpa_int8"
    res_dir = Path("/vol/results")
    res_dir.mkdir(parents=True, exist_ok=True)
    if (res_dir / f"{tag}.json").exists():
        print(f"[{tag}] Using cached result")
        return json.loads((res_dir / f"{tag}.json").read_text())

    repo = "mobilebytesensei/betterflow-sravaani-streaming-onnx"
    model_path = hf_hub_download(repo_id=repo, filename="model-la13.onnx", cache_dir="/vol/hf_cache")
    tokens_path = hf_hub_download(repo_id=repo, filename="tokens.txt", cache_dir="/vol/hf_cache")
    vol.commit()

    size_mb = round(Path(model_path).stat().st_size / (1024 * 1024), 1)
    manifest = [json.loads(l) for l in Path("/vol/bench/manifest.jsonl").read_text().splitlines() if l.strip()]

    t0 = time.time()
    n_shards = 6
    step = (len(manifest) + n_shards - 1) // n_shards
    shards = [manifest[i : i + step] for i in range(0, len(manifest), step)]
    handles = [sherpa_shard.spawn(model_path, tokens_path, sh) for sh in shards]
    preds: dict[str, str] = {}
    tot_audio, tot_dt, max_rss = 0.0, 0.0, 0.0
    for h in handles:
        out = h.get()
        preds.update(out["preds"])
        tot_audio += out["audio_sec"]
        tot_dt += out["dt"]
        max_rss = max(max_rss, out["rss_mb"])

    elapsed = round(time.time() - t0, 1)
    cpu_rtfx = round(tot_audio / max(0.01, tot_dt), 2)
    peak_rss_mb = max_rss

    scores = score_predictions(manifest, preds)
    result = {
        "tag": tag,
        "repo": repo,
        "size_mb": size_mb,
        "peak_cpu_rss_mb": peak_rss_mb,
        "cpu_4t_rtfx": cpu_rtfx,
        "wall_eval_sec": elapsed,
        "scores": scores,
    }
    (res_dir / f"{tag}.json").write_text(json.dumps(result, indent=2, ensure_ascii=False))
    (res_dir / f"{tag}_preds.json").write_text(json.dumps(preds, indent=2, ensure_ascii=False))
    vol.commit()
    print(f"[{tag}] size={size_mb}MB rss={peak_rss_mb}MB cpu_4t_rtfx={cpu_rtfx}x wall={elapsed}s")
    print(json.dumps(scores["by_lang"], indent=2))
    return result


@app.function(
    image=nemo_image,
    volumes={"/vol": vol},
    gpu=["A10G", "L40S", "A100-40GB", "L4"],
    cpu=4,
    memory=16384,
    timeout=1800,
)
def eval_sravaani_nemo_tdt() -> dict:
    """Evaluate full NeMo SraVaani TDT checkpoint (ungated MIT) on L4 GPU + inspect architecture config."""
    import tarfile
    import torch

    if not hasattr(torch.jit, "script"):
        torch.jit.script = lambda fn=None, *a, **k: (fn if fn is not None else (lambda f: f))
    if not hasattr(torch.jit, "unused"):
        torch.jit.unused = lambda fn: fn

    import nemo.collections.asr as nemo_asr
    from huggingface_hub import hf_hub_download

    vol.reload()
    tag = "sravaani_1_0_nemo_tdt"
    res_dir = Path("/vol/results")
    res_dir.mkdir(parents=True, exist_ok=True)

    repo = "athaze/SraVaani_nemoTDT"
    nemo_path = hf_hub_download(repo_id=repo, filename="SraVaani_nemoTDT.nemo", cache_dir="/vol/hf_cache")
    vol.commit()

    # Inspect embedded model_config.yaml inside .nemo tarball
    cfg_summary = ""
    try:
        with tarfile.open(nemo_path, "r") as tf:
            for m in tf.getmembers():
                if m.name.endswith("model_config.yaml"):
                    cfg_summary = tf.extractfile(m).read().decode("utf-8", errors="replace")
                    (res_dir / "sravaani_nemo_config.yaml").write_text(cfg_summary)
                    break
    except Exception as e:
        print(f"Config extract note: {e}")

    print(f"Loading NeMo model from {nemo_path}...")
    model = nemo_asr.models.ASRModel.restore_from(nemo_path, map_location="cuda")
    model.eval()

    n_params = sum(p.numel() for p in model.parameters())
    enc_params = sum(p.numel() for p in model.encoder.parameters()) if hasattr(model, "encoder") else 0
    print(f"Total params: {n_params/1e6:.1f}M (encoder: {enc_params/1e6:.1f}M)")

    manifest = [json.loads(l) for l in Path("/vol/bench/manifest.jsonl").read_text().splitlines() if l.strip()]
    wavs = [m["wav"] for m in manifest]
    total_audio = sum(m["duration"] for m in manifest)

    t0 = time.time()
    with torch.inference_mode():
        hyps = model.transcribe(wavs, batch_size=16)
    # NeMo 2.x returns list of Hypothesis objects or strings
    preds: dict[str, str] = {}
    if isinstance(hyps, tuple):
        hyps = hyps[0]
    for m, h in zip(manifest, hyps):
        txt = h.text if hasattr(h, "text") else str(h)
        preds[m["id"]] = txt.strip()
    elapsed = round(time.time() - t0, 1)
    gpu_rtfx = round(total_audio / max(0.01, elapsed), 2)

    scores = score_predictions(manifest, preds)
    result = {
        "tag": tag,
        "repo": repo,
        "params_m": round(n_params / 1e6, 1),
        "encoder_params_m": round(enc_params / 1e6, 1),
        "int8_est_mb": round(n_params / (1024 * 1024), 1),
        "gpu_rtfx": gpu_rtfx,
        "wall_eval_sec": elapsed,
        "scores": scores,
    }
    (res_dir / f"{tag}.json").write_text(json.dumps(result, indent=2, ensure_ascii=False))
    (res_dir / f"{tag}_preds.json").write_text(json.dumps(preds, indent=2, ensure_ascii=False))
    vol.commit()
    print(f"[{tag}] params={result['params_m']}M (enc={result['encoder_params_m']}M) gpu_rtfx={gpu_rtfx}x wall={elapsed}s")
    print(json.dumps(scores["by_lang"], indent=2))
    return result


@app.local_entrypoint()
def main():
    h1 = eval_betterflow_streaming.spawn()
    h2 = eval_sravaani_nemo_tdt.spawn()
    r1 = h1.get()
    r2 = h2.get()
    results = [r1, r2]

    print("\n" + "=" * 96)
    print("SRAVAAANI BENCHMARK SUMMARY (EXACT SAME 809 SEALED CLIPS AS PHASE 1A)")
    print("=" * 96)
    header = f"{'Model':30s} | {'SizeMB':>6s} | {'EN':>6s} | {'HI':>6s} | {'TE':>6s} | {'TA':>6s} | {'KN':>6s} | {'MedEnt':>6s} | {'SilHal':>6s}"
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
        print(f"{r['tag']:30s} | {str(sz):>6s} | {str(en):>6s} | {str(hi):>6s} | {str(te):>6s} | {str(ta):>6s} | {str(kn):>6s} | {str(me):>6s} | {str(sh):>6s}")

    out_local = Path("scripts/modal_voice/pilot_sravaani_summary.json")
    out_local.write_text(json.dumps(results, indent=2, ensure_ascii=False))
    print(f"\nSaved to {out_local}")
