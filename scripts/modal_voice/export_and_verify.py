"""Stage 3: Export trained StewardVoice 13-layer Streaming FastConformer RNNT+CTC (.nemo)
to INT8 ONNX for sherpa-onnx (iOS + Android true word-by-word streaming), then verify:
  1. Disk size < 300-400 MB
  2. Peak 4-thread CPU RSS within 500 MB - 1 GB
  3. True 320 ms chunk streaming speed (RTFx) on 4 CPU threads
  4. Sealed 809-clip WER / CER / Medical Entity Recall / Latin-EN retention / 0/12 Silence Hallucinations
     for BOTH Streaming Transducer (RNNT) and Streaming CTC.

Usage:
  modal run scripts/modal_voice/export_and_verify.py --ckpt /vol/checkpoints/stewardvoice_v1/best_stewardvoice.nemo
"""

import json
import os
import re
import resource
import shutil
import time
import unicodedata
from pathlib import Path

import modal

APP_NAME = "stewardmd-voice-export"
VOL_NAME = "stewardmd-voice-vol"

app = modal.App(APP_NAME)
vol = modal.Volume.from_name(VOL_NAME, create_if_missing=True)

export_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "libsndfile1", "git", "build-essential", "clang")
    .pip_install(
        "torch==2.6.0",
        "torchaudio==2.6.0",
        index_url="https://download.pytorch.org/whl/cpu",
    )
    .env({"CC": "gcc", "CXX": "g++"})
    .pip_install(
        "Cython",
        "numpy==1.26.4",
        "numba==0.60.0",
        "llvmlite==0.43.0",
        "nemo_toolkit[asr]==2.4.0",
        "onnx>=1.16",
        "onnxruntime>=1.19",
        "sherpa-onnx>=1.12",
        "soundfile>=0.12",
        "jiwer>=3.0",
        "psutil>=6.0",
    )
    .pip_install("numpy==2.0.2")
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

    by_split, by_lang = {}, {}
    for item in manifest:
        cid, split, lang = item["id"], item["split"], item["lang"]
        ref_raw, hyp_raw = item["text"], preds.get(cid, "")
        ref, hyp = normalize_text(ref_raw), normalize_text(hyp_raw)
        for bm, key in ((by_split, split), (by_lang, lang)):
            b = bm.setdefault(
                key,
                {"n": 0, "refs": [], "hyps": [], "ent_t": 0, "ent_h": 0, "lat_t": 0, "lat_h": 0, "sil_ne": 0},
            )
            b["n"] += 1
            if split == "silence_gate":
                if hyp:
                    b["sil_ne"] += 1
                continue
            if ref:
                b["refs"].append(ref)
                b["hyps"].append(hyp)
            for ent in item.get("medical_entities") or []:
                en = normalize_text(ent)
                if len(en) >= 2:
                    b["ent_t"] += 1
                    if en in hyp:
                        b["ent_h"] += 1
            if lang != "en":
                lw_ref = {w.lower() for w in LATIN_WORD_RE.findall(ref_raw) if len(w) >= 3}
                lw_hyp = {w.lower() for w in LATIN_WORD_RE.findall(hyp_raw) if len(w) >= 3}
                b["lat_t"] += len(lw_ref)
                b["lat_h"] += len(lw_ref & lw_hyp)

    def fin(bm):
        out = {}
        for k, b in sorted(bm.items()):
            e = {"n": b["n"]}
            if k in ("silence_gate", "silence"):
                e["hallucinations"] = b["sil_ne"]
            else:
                if b["refs"]:
                    e["wer_pct"] = round(100.0 * jiwer.wer(b["refs"], [h or "" for h in b["hyps"]]), 2)
                    e["cer_pct"] = round(100.0 * jiwer.cer(b["refs"], [h or "" for h in b["hyps"]]), 2)
                if b["ent_t"] > 0:
                    e["med_entity_recall_pct"] = round(100.0 * b["ent_h"] / b["ent_t"], 1)
                if b["lat_t"] > 0:
                    e["latin_en_retention_pct"] = round(100.0 * b["lat_h"] / b["lat_t"], 1)
            out[k] = e
        return out

    return {"by_split": fin(by_split), "by_lang": fin(by_lang)}


def add_meta_data(filename: str, meta_data: dict):
    import onnx

    m = onnx.load(filename)
    while len(m.metadata_props):
        m.metadata_props.pop()
    for k, v in meta_data.items():
        p = m.metadata_props.add()
        p.key = str(k)
        p.value = str(v)
    onnx.save(m, filename)


@app.function(
    image=export_image,
    volumes={"/vol": vol},
    cpu=8,
    memory=24576,
    timeout=1800,
)
def export_streaming_onnx(
    ckpt: str = "/vol/checkpoints/stewardvoice_v1/best_stewardvoice.nemo",
    out_dir_str: str = "/vol/exports/stewardvoice_v1_int8",
    att_right: int = 13,
) -> dict:
    import nemo.collections.asr as nemo_asr
    import torch
    from onnxruntime.quantization import QuantType, quantize_dynamic

    vol.reload()
    out_dir = Path(out_dir_str)
    out_dir.mkdir(parents=True, exist_ok=True)
    fp32_dir = Path("/tmp/onnx_fp32")
    shutil.rmtree(fp32_dir, ignore_errors=True)
    fp32_dir.mkdir(parents=True, exist_ok=True)

    print(f"Loading trained checkpoint: {ckpt}", flush=True)
    asr_model = nemo_asr.models.ASRModel.restore_from(ckpt, map_location="cpu")
    asr_model.eval()

    # Configure cache-aware streaming lookahead ([70, 13]=1040ms or [70, 6]=480ms or [70, 1]=80ms)
    asr_model.encoder.set_default_att_context_size([70, att_right])
    scfg = asr_model.encoder.streaming_cfg
    assert scfg is not None, "streaming_cfg is None — model is not cache-aware streaming!"
    print(f"Streaming config (att_right={att_right}): {scfg}", flush=True)

    chunk_size = int(scfg.chunk_size[1] if isinstance(scfg.chunk_size, (list, tuple)) else scfg.chunk_size)
    pre_encode_cache_size = int(
        scfg.pre_encode_cache_size[1]
        if isinstance(scfg.pre_encode_cache_size, (list, tuple))
        else scfg.pre_encode_cache_size
    )
    window_size = chunk_size + pre_encode_cache_size
    chunk_shift = chunk_size

    # Write tokens.txt in exact sherpa-onnx format: "<piece> <id>", plus "<blk> <vocab_size>"
    vocab = list(asr_model.joint.vocabulary)
    tokens_path = out_dir / "tokens.txt"
    with tokens_path.open("w", encoding="utf-8") as tf:
        for i, tok in enumerate(vocab):
            tf.write(f"{tok} {i}\n")
        tf.write(f"<blk> {len(vocab)}\n")

    normalize_type = str(asr_model.cfg.preprocessor.normalize)
    if normalize_type == "NA":
        normalize_type = ""

    base_meta = {
        "vocab_size": int(asr_model.decoder.vocab_size),
        "window_size": window_size,
        "chunk_shift": chunk_shift,
        "normalize_type": normalize_type,
        "cache_last_channel_dim1": len(asr_model.encoder.layers),
        "cache_last_channel_dim2": int(scfg.last_channel_cache_size),
        "cache_last_channel_dim3": int(asr_model.encoder.d_model),
        "cache_last_time_dim1": len(asr_model.encoder.layers),
        "cache_last_time_dim2": int(asr_model.encoder.d_model),
        "cache_last_time_dim3": int(asr_model.encoder.conv_context_size[0]),
        "subsampling_factor": int(asr_model.cfg.encoder.subsampling_factor),
        "model_type": "EncDecHybridRNNTCTCBPEModel",
        "version": "1",
        "model_author": "StewardMD",
    }

    # 1) Export Streaming Transducer (RNNT): encoder.onnx + decoder.onnx + joiner.onnx
    print("\n--- Exporting Streaming Transducer (RNNT) branch ---", flush=True)
    asr_model.change_decoding_strategy(decoder_type="rnnt")
    asr_model.eval()
    asr_model.set_export_config({"decoder_type": "rnnt", "cache_support": True})

    enc_fp32 = str(fp32_dir / "encoder.onnx")
    dec_fp32 = str(fp32_dir / "decoder.onnx")
    joi_fp32 = str(fp32_dir / "joiner.onnx")
    with torch.no_grad():
        asr_model.encoder.export(enc_fp32)
        asr_model.decoder.export(dec_fp32)
        asr_model.joint.export(joi_fp32)

    rnnt_meta = dict(base_meta)
    rnnt_meta["pred_rnn_layers"] = int(asr_model.decoder.pred_rnn_layers)
    rnnt_meta["pred_hidden"] = int(asr_model.decoder.pred_hidden)
    rnnt_meta["comment"] = "StewardVoice 5-lang Indian clinical streaming RNNT"
    add_meta_data(enc_fp32, rnnt_meta)

    rnnt_sizes = {}
    for name in ("encoder", "decoder", "joiner"):
        src = fp32_dir / f"{name}.onnx"
        dst = out_dir / f"{name}.int8.onnx"
        print(f"Quantizing {name}.onnx ({src.stat().st_size/1e6:.1f} MB) -> {dst.name}...", flush=True)
        quantize_dynamic(
            model_input=str(src),
            model_output=str(dst),
            weight_type=QuantType.QUInt8,
        )
        # Re-stamp metadata on encoder.int8.onnx in case quantizer dropped/altered metadata
        if name == "encoder":
            add_meta_data(str(dst), rnnt_meta)
        rnnt_sizes[dst.name] = round(dst.stat().st_size / (1024 * 1024), 2)
        print(f"  -> {dst.name}: {rnnt_sizes[dst.name]} MB", flush=True)

    # 2) Export Streaming CTC branch: ctc_model.int8.onnx
    print("\n--- Exporting Streaming CTC branch ---", flush=True)
    asr_model.change_decoding_strategy(decoder_type="ctc")
    asr_model.eval()
    asr_model.set_export_config({"decoder_type": "ctc", "cache_support": True})
    ctc_fp32 = str(fp32_dir / "ctc_model.onnx")
    with torch.no_grad():
        asr_model.export(ctc_fp32)

    ctc_meta = dict(base_meta)
    ctc_meta["comment"] = "StewardVoice 5-lang Indian clinical streaming CTC"
    add_meta_data(ctc_fp32, ctc_meta)

    ctc_dst = out_dir / "ctc_model.int8.onnx"
    print(f"Quantizing ctc_model.onnx ({Path(ctc_fp32).stat().st_size/1e6:.1f} MB) -> {ctc_dst.name}...", flush=True)
    quantize_dynamic(
        model_input=ctc_fp32,
        model_output=str(ctc_dst),
        weight_type=QuantType.QUInt8,
    )
    add_meta_data(str(ctc_dst), ctc_meta)
    ctc_mb = round(ctc_dst.stat().st_size / (1024 * 1024), 2)
    print(f"  -> {ctc_dst.name}: {ctc_mb} MB", flush=True)

    tok_mb = round(tokens_path.stat().st_size / (1024 * 1024), 3)
    rnnt_total_mb = round(sum(rnnt_sizes.values()) + tok_mb, 2)
    ctc_total_mb = round(ctc_mb + tok_mb, 2)

    summary = {
        "ckpt": ckpt,
        "out_dir": str(out_dir),
        "att_right": att_right,
        "feature_dim": int(asr_model.cfg.preprocessor.features),
        "rnnt_files_mb": rnnt_sizes,
        "rnnt_total_disk_mb": rnnt_total_mb,
        "ctc_total_disk_mb": ctc_total_mb,
        "tokens_mb": tok_mb,
        "rnnt_meta": rnnt_meta,
        "ctc_meta": ctc_meta,
    }
    (out_dir / "export_summary.json").write_text(json.dumps(summary, indent=2))
    vol.commit()
    print(f"\n=== EXPORT DONE: RNNT={rnnt_total_mb} MB | CTC={ctc_total_mb} MB | feat_dim={summary['feature_dim']} ===", flush=True)
    return summary


@app.function(
    image=export_image,
    volumes={"/vol": vol},
    cpu=4,
    memory=8192,
    timeout=3600,
)
def verify_cpu_streaming(
    out_dir_str: str = "/vol/exports/stewardvoice_v1_int8",
    mode: str = "rnnt",
    num_threads: int = 4,
    chunk_ms: int = 320,
    max_clips: int = 0,
) -> dict:
    """Measure true 320ms chunk CPU streaming RTFx, peak RSS, and 809-clip sealed WER in sherpa-onnx."""
    import numpy as np
    import psutil
    import sherpa_onnx
    import soundfile as sf

    vol.reload()
    out_dir = Path(out_dir_str)
    tokens = str(out_dir / "tokens.txt")
    exp_sum_path = out_dir / "export_summary.json"
    feat_dim = 80
    if exp_sum_path.exists():
        exp_sum = json.loads(exp_sum_path.read_text())
        feat_dim = int(exp_sum.get("feature_dim", 80))

    proc = psutil.Process(os.getpid())
    rss_before = proc.memory_info().rss / (1024 * 1024)

    if mode == "rnnt":
        rec = sherpa_onnx.OnlineRecognizer.from_transducer(
            tokens=tokens,
            encoder=str(out_dir / "encoder.int8.onnx"),
            decoder=str(out_dir / "decoder.int8.onnx"),
            joiner=str(out_dir / "joiner.int8.onnx"),
            num_threads=num_threads,
            sample_rate=16000,
            feature_dim=feat_dim,
            model_type="nemo_transducer",
            decoding_method="greedy_search",
            provider="cpu",
        )
    elif mode == "rnnt_beam":
        rec = sherpa_onnx.OnlineRecognizer.from_transducer(
            tokens=tokens,
            encoder=str(out_dir / "encoder.int8.onnx"),
            decoder=str(out_dir / "decoder.int8.onnx"),
            joiner=str(out_dir / "joiner.int8.onnx"),
            num_threads=num_threads,
            sample_rate=16000,
            feature_dim=feat_dim,
            model_type="nemo_transducer",
            decoding_method="modified_beam_search",
            max_active_paths=4,
            provider="cpu",
        )
    elif mode == "rnnt_hotwords":
        rec = sherpa_onnx.OnlineRecognizer.from_transducer(
            tokens=tokens,
            encoder=str(out_dir / "encoder.int8.onnx"),
            decoder=str(out_dir / "decoder.int8.onnx"),
            joiner=str(out_dir / "joiner.int8.onnx"),
            num_threads=num_threads,
            sample_rate=16000,
            feature_dim=feat_dim,
            model_type="nemo_transducer",
            decoding_method="modified_beam_search",
            max_active_paths=4,
            modeling_unit="bpe",
            bpe_vocab="/vol/tokenizer_5lang/tokenizer.vocab",
            hotwords_file="/vol/exports/stewardmd_hotwords.txt",
            hotwords_score=1.5,
            provider="cpu",
        )
    elif mode == "ctc":
        rec = sherpa_onnx.OnlineRecognizer.from_nemo_ctc(
            tokens=tokens,
            model=str(out_dir / "ctc_model.int8.onnx"),
            num_threads=num_threads,
            sample_rate=16000,
            feature_dim=feat_dim,
            provider="cpu",
        )
    else:
        raise ValueError(f"Unknown mode: {mode}")

    rss_loaded = proc.memory_info().rss / (1024 * 1024)
    print(f"[VERIFY {mode}] Loaded sherpa-onnx OnlineRecognizer ({num_threads} threads, feat={feat_dim}) | RSS={rss_loaded:.1f} MB (delta={rss_loaded - rss_before:.1f} MB)", flush=True)

    manifest = [json.loads(l) for l in Path("/vol/bench/manifest.jsonl").read_text().splitlines() if l.strip()]
    if max_clips > 0:
        manifest = manifest[:max_clips]

    chunk_samples = int(16000 * chunk_ms / 1000)
    # 0.8s tail silence flush so cache-aware lookahead commits final word cleanly
    tail_pad = np.zeros(int(16000 * 0.8), dtype=np.float32)

    preds = {}
    total_audio_s = 0.0
    total_proc_s = 0.0
    peak_rss_mb = rss_loaded
    first_word_latencies = []

    for idx, item in enumerate(manifest):
        wav, sr = sf.read(item["wav"], dtype="float32")
        if wav.ndim > 1:
            wav = wav.mean(axis=1)
        dur = len(wav) / float(sr)
        total_audio_s += dur

        t0 = time.perf_counter()
        stream = rec.create_stream()
        fw_time = None
        for pos in range(0, len(wav), chunk_samples):
            chunk = wav[pos : pos + chunk_samples]
            stream.accept_waveform(sr, chunk)
            while rec.is_ready(stream):
                rec.decode_stream(stream)
            if fw_time is None and rec.get_result(stream).strip():
                fw_time = (pos + len(chunk)) / float(sr)
        stream.accept_waveform(sr, tail_pad)
        stream.input_finished()
        while rec.is_ready(stream):
            rec.decode_stream(stream)
        text = rec.get_result(stream).strip()
        dt = time.perf_counter() - t0
        total_proc_s += dt
        if fw_time is not None and item["split"] != "silence_gate":
            first_word_latencies.append(fw_time)
        preds[item["id"]] = text

        if (idx + 1) % 100 == 0 or (idx + 1) == len(manifest):
            cur_rss = proc.memory_info().rss / (1024 * 1024)
            peak_rss_mb = max(peak_rss_mb, cur_rss)
            print(
                f"  [{mode}] {idx + 1}/{len(manifest)} | RTFx={total_audio_s / max(1e-6, total_proc_s):.2f}x | RSS={cur_rss:.1f} MB",
                flush=True,
            )

    ru_peak_mb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0
    peak_rss_mb = max(peak_rss_mb, ru_peak_mb)
    rtfx = round(total_audio_s / max(1e-6, total_proc_s), 2)
    scores = score_predictions(manifest, preds)
    bl = scores["by_lang"]
    bs = scores["by_split"]

    result = {
        "mode": mode,
        "out_dir": str(out_dir),
        "num_threads": num_threads,
        "chunk_ms": chunk_ms,
        "clips_evaluated": len(manifest),
        "total_audio_sec": round(total_audio_s, 1),
        "total_proc_sec": round(total_proc_s, 1),
        "rtfx_cpu_4t": rtfx,
        "rss_loaded_mb": round(rss_loaded, 1),
        "peak_rss_mb": round(peak_rss_mb, 1),
        "median_first_word_audio_sec": round(float(np.median(first_word_latencies)), 2) if first_word_latencies else None,
        "scores": scores,
    }
    (out_dir / f"verify_{mode}_cpu.json").write_text(json.dumps(result, indent=2, ensure_ascii=False))
    (out_dir / f"preds_{mode}_cpu.json").write_text(json.dumps(preds, indent=2, ensure_ascii=False))
    vol.commit()

    print(
        f"\n[VERIFY {mode} DONE] RTFx={rtfx}x (4 CPU threads, {chunk_ms}ms chunks) | Peak RSS={peak_rss_mb:.1f} MB | "
        f"EN={bl.get('en',{}).get('wer_pct','-')}% (Eka={bs.get('en_eka_med',{}).get('wer_pct','-')}% MedEnt={bs.get('en_eka_med',{}).get('med_entity_recall_pct','-')}%)"
        f" | HI={bl.get('hi',{}).get('wer_pct','-')}% (LatEN={bl.get('hi',{}).get('latin_en_retention_pct','-')}%)"
        f" | TE={bl.get('te',{}).get('wer_pct','-')}% | TA={bl.get('ta',{}).get('wer_pct','-')}% | KN={bl.get('kn',{}).get('wer_pct','-')}% | "
        f"Sil={bl.get('silence',{}).get('hallucinations','-')}/12",
        flush=True,
    )
    return result


@app.local_entrypoint()
def main(
    ckpt: str = "/vol/checkpoints/stewardvoice_v1/best_stewardvoice.nemo",
    out_dir: str = "/vol/exports/stewardvoice_v1_int8",
    att_right: int = 13,
    max_clips: int = 0,
    verify_only: bool = False,
):
    summary = {}
    if not verify_only:
        summary["export"] = export_streaming_onnx.remote(ckpt=ckpt, out_dir_str=out_dir, att_right=att_right)
    summary["verify_rnnt"] = verify_cpu_streaming.remote(out_dir_str=out_dir, mode="rnnt", max_clips=max_clips)
    summary["verify_rnnt_beam"] = verify_cpu_streaming.remote(out_dir_str=out_dir, mode="rnnt_beam", max_clips=max_clips)
    try:
        summary["verify_rnnt_hotwords"] = verify_cpu_streaming.remote(out_dir_str=out_dir, mode="rnnt_hotwords", max_clips=max_clips)
    except Exception as e:
        summary["verify_rnnt_hotwords_err"] = str(e)
    summary["verify_ctc"] = verify_cpu_streaming.remote(out_dir_str=out_dir, mode="ctc", max_clips=max_clips)
    Path("scripts/modal_voice/export_verify_summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False))
    print("\n=== STAGE 3 COMPLETE ===")
    print(json.dumps({k: v for k, v in summary.items()}, indent=2, ensure_ascii=False)[:2500])
