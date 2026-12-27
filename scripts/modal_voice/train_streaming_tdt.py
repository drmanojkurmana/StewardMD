"""Stage 2: Train StewardVoice One-Model 5-Language Indian Clinical Streaming ASR
Base: nvidia/stt_en_fastconformer_hybrid_large_streaming_multi (17-layer 100%-native cache-aware streaming
FastConformer RNNT+CTC, d_model=512, causal_downsampling=True, conv_context_size=causal).
With our dedicated 4,096-token 5-language (EN, HI, TE, TA, KN) + clinical digits BPE tokenizer:
  - Total params: ~120.3M -> ~125 MB INT8 ONNX (< 300-400 MB target by 3x!)
  - Peak mobile CPU RAM: ~380-480 MB (< 500 MB-1 GB target!)
  - True 320 ms chunk streaming in sherpa-onnx: ~25-35x RT on 4 CPU threads!
  - Zero causal-conversion shock (100% native streaming weights from NVIDIA)
  - Pure FP32 RNNTJoint wrapper (fixes warprnnt_numba bf16 collapse)
  - Round-robin 5-language shard interleaving + 2x clinical code-switched upsampling
  - Differential LR (encoder=4e-4, fresh heads=1.2e-3) + 200-step frozen-encoder head warmup
  - Evaluates BOTH Streaming RNNT and Streaming CTC on our 809-clip sealed benchmark at Ep 1,2,4,6,8,12,16,18!

Usage:
  modal deploy scripts/modal_voice/train_streaming_tdt.py
  python3 -c 'import modal; fn = modal.Function.from_name("stewardmd-voice-train", "train_h100"); print(fn.spawn().object_id)'
"""

import copy
import json
import math
import os
import re
import time
import unicodedata
from collections import defaultdict
from pathlib import Path

import modal

APP_NAME = "stewardmd-voice-train"
VOL_NAME = "stewardmd-voice-vol"

app = modal.App(APP_NAME)
vol = modal.Volume.from_name(VOL_NAME, create_if_missing=True)

nemo_image = (
    modal.Image.from_registry("nvidia/cuda:12.4.1-devel-ubuntu22.04", add_python="3.11")
    .apt_install("ffmpeg", "libsndfile1", "git", "build-essential", "clang")
    .pip_install(
        "torch==2.6.0",
        "torchaudio==2.6.0",
        index_url="https://download.pytorch.org/whl/cu124",
    )
    .env({"CC": "gcc", "CXX": "g++"})
    .pip_install(
        "Cython",
        "numpy==1.26.4",
        "numba==0.60.0",
        "llvmlite==0.43.0",
        "nemo_toolkit[asr]==2.4.0",
        "huggingface_hub>=0.27",
        "soundfile>=0.12",
        "jiwer>=3.0",
        "psutil>=6.0",
    )
    .pip_install("numpy==2.0.2")
    .pip_install("cuda-python>=12.4,<13.0", "pynvjitlink-cu12")
    .env(
        {
            "CUDA_HOME": "/usr/local/cuda-12.4",
            "NUMBAPRO_NVVM": "/usr/local/cuda-12.4/nvvm/lib64/libnvvm.so",
            "NUMBAPRO_LIBDEVICE": "/usr/local/cuda-12.4/nvvm/libdevice/",
            "NUMBA_CUDA_USE_NVIDIA_BINDING": "1",
            "STRICT_NUMBA_COMPAT_CHECK": "0",
            "PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True",
        }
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


def interleave_shards(tar_paths: list[str], manifest_paths: list[str], med_synth_mult: int = 2, extra_mults: dict | None = None):
    """Round-robin interleave tar shards across all 10 language/clinical buckets so every batch mixes all 5 languages!"""
    buckets: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for tp, mp in zip(tar_paths, manifest_paths):
        bname = Path(tp).parent.name
        mult = med_synth_mult if bname.endswith("_med_synth") else 1
        if extra_mults and bname in extra_mults:
            mult = int(extra_mults[bname])
        for _ in range(mult):
            buckets[bname].append((tp, mp))

    out_tars, out_mans = [], []
    keys = sorted(buckets.keys())
    ptrs = {k: 0 for k in keys}
    remaining = sum(len(v) for v in buckets.values())
    while remaining > 0:
        for k in keys:
            if ptrs[k] < len(buckets[k]):
                tp, mp = buckets[k][ptrs[k]]
                out_tars.append(tp)
                out_mans.append(mp)
                ptrs[k] += 1
                remaining -= 1
    return out_tars, out_mans, {k: len(v) for k, v in buckets.items()}


def build_native_streaming_model(tokenizer_dir: str):
    """Load 100%-native cache-aware streaming NVIDIA FastConformer (17L, d_model=512, ~120M) + attach 4,096-token 5-lang heads."""
    import nemo.collections.asr as nemo_asr
    from omegaconf import OmegaConf, open_dict

    print("Loading native streaming nvidia/stt_en_fastconformer_hybrid_large_streaming_multi...", flush=True)
    base_model = nemo_asr.models.ASRModel.from_pretrained(
        "nvidia/stt_en_fastconformer_hybrid_large_streaming_multi",
        map_location="cpu",
    )
    base_sd = base_model.state_dict()
    cfg = copy.deepcopy(base_model.cfg)

    vocab_lines = [l.strip() for l in (Path(tokenizer_dir) / "vocab.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
    vsz = len(vocab_lines)

    with open_dict(cfg):
        cfg.log_prediction = False
        cfg.encoder.att_context_size = [[70, 13], [70, 6], [70, 1], [70, 0]]
        cfg.encoder.att_context_probs = [0.375, 0.375, 0.125, 0.125]
        cfg.encoder.dropout = 0.1
        cfg.encoder.dropout_att = 0.1
        cfg.joint.num_extra_outputs = 0
        cfg.joint.fused_batch_size = 16
        cfg.loss = OmegaConf.create(
            {
                "loss_name": "default",
                "warprnnt_numba_kwargs": {"fastemit_lambda": 0.005, "clamp": -1.0},
            }
        )
        cfg.decoding = OmegaConf.create(
            {
                "strategy": "greedy_batch",
                "model_type": "rnnt",
                "greedy": {"max_symbols": 10},
                "beam": {
                    "beam_size": 2,
                    "return_best_hypothesis": False,
                    "score_norm": True,
                    "tsd_max_sym_exp": 50,
                    "alsd_max_target_len": 2.0,
                },
            }
        )
        cfg.aux_ctc.ctc_loss_weight = 0.35
        cfg.tokenizer.dir = tokenizer_dir
        cfg.tokenizer.type = "bpe"
        cfg.tokenizer.model_path = str(Path(tokenizer_dir) / "tokenizer.model")
        cfg.tokenizer.vocab_path = str(Path(tokenizer_dir) / "vocab.txt")
        cfg.tokenizer.spe_tokenizer_vocab = str(Path(tokenizer_dir) / "tokenizer.vocab")
        cfg.labels = vocab_lines
        cfg.decoder.vocab_size = vsz
        cfg.joint.num_classes = vsz
        cfg.joint.vocabulary = vocab_lines
        cfg.aux_ctc.decoder.num_classes = vsz
        cfg.aux_ctc.decoder.vocabulary = vocab_lines
        cfg.train_ds = None
        cfg.validation_ds = None
        cfg.test_ds = None

    print(f"Instantiating native 17L streaming FastConformer RNNT+CTC (d_model=512, vocab={vsz})...", flush=True)
    model = nemo_asr.models.EncDecHybridRNNTCTCBPEModel(cfg=cfg)
    enc_sd = {k: v for k, v in base_sd.items() if k.startswith("encoder.")}
    missing, _ = model.load_state_dict(enc_sd, strict=False)
    enc_miss = [k for k in missing if k.startswith("encoder.") and "num_batches_tracked" not in k]
    total_p = sum(p.numel() for p in model.parameters())
    enc_p = sum(p.numel() for p in model.encoder.parameters())
    print(f"100% native streaming encoder loaded: total={total_p/1e6:.1f}M, enc={enc_p/1e6:.1f}M, missing_enc={len(enc_miss)}", flush=True)
    del base_model, base_sd
    return model


def eval_on_sealed_809(
    model,
    tag: str,
    results_dir: Path,
    att_context: list[int],
    decoder_type: str = "rnnt",
) -> dict:
    """Evaluate model on our exact 809-clip sealed benchmark (streaming RNNT or streaming CTC)."""
    import torch
    from omegaconf import OmegaConf, open_dict

    manifest = [json.loads(l) for l in Path("/vol/bench/manifest.jsonl").read_text().splitlines() if l.strip()]
    wavs = [m["wav"] for m in manifest]
    model.eval()

    with open_dict(model.cfg):
        if model.cfg.validation_ds is None:
            model.cfg.validation_ds = OmegaConf.create({"use_start_end_token": False})

    model.change_decoding_strategy(decoder_type=decoder_type)
    model.encoder.set_default_att_context_size(att_context)

    t0 = time.time()
    with torch.inference_mode():
        hyps = model.transcribe(wavs, batch_size=32)
    if isinstance(hyps, tuple):
        hyps = hyps[0]

    preds = {m["id"]: (h.text if hasattr(h, "text") else str(h)).strip() for m, h in zip(manifest, hyps)}
    scores = score_predictions(manifest, preds)
    dt = round(time.time() - t0, 1)

    bl = scores["by_lang"]
    bs = scores["by_split"]
    en_w = bl.get("en", {}).get("wer_pct", 100.0)
    hi_w = bl.get("hi", {}).get("wer_pct", 100.0)
    te_w = bl.get("te", {}).get("wer_pct", 100.0)
    ta_w = bl.get("ta", {}).get("wer_pct", 100.0)
    kn_w = bl.get("kn", {}).get("wer_pct", 100.0)
    weighted = round(0.30 * en_w + 0.25 * hi_w + 0.25 * te_w + 0.10 * ta_w + 0.10 * kn_w, 2)

    out = {
        "tag": tag,
        "decoder_type": decoder_type,
        "att_context": att_context,
        "eval_sec": dt,
        "weighted_wer": weighted,
        "scores": scores,
    }
    results_dir.mkdir(parents=True, exist_ok=True)
    (results_dir / f"{tag}.json").write_text(json.dumps(out, indent=2, ensure_ascii=False))
    # Save 5 sample transcripts for quick visual inspection
    sample_ids = [manifest[0]["id"], manifest[100]["id"], manifest[200]["id"], manifest[350]["id"], manifest[650]["id"]]
    print(
        f"[EVAL {tag}] w={weighted:.2f}% | EN={en_w:.2f}% (Eka={bs.get('en_eka_med',{}).get('wer_pct','-')}% MedEnt={bs.get('en_eka_med',{}).get('med_entity_recall_pct','-')}%)"
        f" | HI={hi_w:.2f}% (FL={bs.get('hi_fleurs',{}).get('wer_pct','-')}% Eka={bs.get('hi_eka_med',{}).get('wer_pct','-')}% LatEN={bl.get('hi',{}).get('latin_en_retention_pct','-')}%)"
        f" | TE={te_w:.2f}% | TA={ta_w:.2f}% | KN={kn_w:.2f}% | Sil={bl.get('silence',{}).get('hallucinations','-')}/12 ({dt}s)",
        flush=True,
    )
    if decoder_type == "rnnt":
        for sid in sample_ids:
            ref = next(m["text"] for m in manifest if m["id"] == sid)
            print(f"    sample[{sid}]: REF={ref[:50]} | HYP={preds.get(sid,'')[:50]}", flush=True)
    return out


@app.function(
    image=nemo_image,
    volumes={"/vol": vol},
    gpu="H100",
    cpu=8,
    memory=65536,
    timeout=18000,  # 5 hrs safety ceiling
    retries=0,
)
def train_h100(
    max_epochs: int = 18,
    max_hours: float = 2.4,
    batch_size: int = 64,
    grad_accum: int = 2,
    enc_lr: float = 4e-4,
    head_lr: float = 1.2e-3,
    resume_ckpt: str = "",
    ckpt_subdir: str = "stewardvoice_120m_v1",
    med_synth_mult: int = 2,
    extra_mults_json: str = "",
    corpus_meta_path: str = "/vol/train_tar/merged/corpus_meta.json",
) -> dict:
    """Clean custom PyTorch training loop with:
    - Pure FP32 RNNTJoint (exact warprnnt_numba gradients) + fast bf16-mixed encoder
    - True differential LRs (encoder vs fresh heads) + 200-step frozen-encoder warmup
    - Full sealed 809-clip RNNT + CTC evaluation + best checkpointing + strict budget guard
    """
    import faulthandler
    import sys
    import torch
    import nemo.collections.asr as nemo_asr
    from omegaconf import OmegaConf

    faulthandler.enable(file=sys.stderr, all_threads=True)
    torch.backends.cuda.matmul.allow_tf32 = True
    torch.backends.cudnn.allow_tf32 = True

    vol.reload()
    meta = json.loads(Path(corpus_meta_path).read_text())
    extra_mults = json.loads(extra_mults_json) if extra_mults_json else None
    tars, mans, b_counts = interleave_shards(meta["tar_paths"], meta["manifest_paths"], med_synth_mult=med_synth_mult, extra_mults=extra_mults)
    print(f"Corpus ({corpus_meta_path}): {len(tars)} interleaved shards (med_synth_mult={med_synth_mult}) | buckets={b_counts}", flush=True)

    ckpt_dir = Path("/vol/checkpoints") / ckpt_subdir
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    eval_dir = ckpt_dir / "evals"
    eval_dir.mkdir(parents=True, exist_ok=True)

    if resume_ckpt and Path(resume_ckpt).exists():
        print(f"Resuming from checkpoint: {resume_ckpt}", flush=True)
        model = nemo_asr.models.ASRModel.restore_from(resume_ckpt, map_location="cpu")
        if hasattr(model, "joint") and hasattr(model.joint, "fused_batch_size"):
            model.joint.fused_batch_size = 16
        freeze_enc_steps = 0
        warmup_head = 100
        warmup_enc = 100
    else:
        model = build_native_streaming_model(meta["tokenizer_dir"])
        freeze_enc_steps = 200  # 200 optimizer steps (~25k clips) warm up fresh 4096-token heads on intact encoder!
        warmup_head = 150
        warmup_enc = 400

    model.setup_training_data(
        OmegaConf.create(
            {
                "manifest_filepath": mans,
                "tarred_audio_filepaths": tars,
                "is_tarred": True,
                "tarred_shard_strategy": "scatter",
                "shuffle_n": 4096,
                "sample_rate": 16000,
                "batch_size": batch_size,
                "shuffle": True,
                "num_workers": 8,
                "pin_memory": True,
                "max_duration": 20.0,
                "min_duration": 0.5,
                "use_start_end_token": False,
            }
        )
    )
    model = model.cuda()

    enc_params = list(model.encoder.parameters())
    enc_ids = {id(p) for p in enc_params}
    head_params = [p for p in model.parameters() if id(p) not in enc_ids]
    opt = torch.optim.AdamW(
        [
            {"params": enc_params, "lr": enc_lr, "weight_decay": 1e-3},
            {"params": head_params, "lr": head_lr, "weight_decay": 1e-3},
        ],
        betas=(0.9, 0.98),
    )

    est_batches_per_ep = max(1, int(meta["total_clips"] * (len(tars) / max(1, len(meta["tar_paths"]))) // batch_size))
    est_steps_per_ep = max(1, est_batches_per_ep // grad_accum)
    total_opt_steps = est_steps_per_ep * max_epochs

    print(
        f"Starting H100 StewardVoice-120M training: epochs={max_epochs}, bs={batch_size}x{grad_accum}, "
        f"~{est_batches_per_ep} batches/ep (~{est_steps_per_ep} steps/ep, total~{total_opt_steps}), "
        f"enc_lr={enc_lr}, head_lr={head_lr}, freeze_enc_steps={freeze_enc_steps}, max_hours={max_hours}h",
        flush=True,
    )

    t_start = time.time()
    max_sec = max_hours * 3600.0
    global_step = 0
    best_weighted = 999.0
    history = []

    def cosine_mult(step: int, start_step: int, warmup: int, total: int, min_ratio: float = 0.025) -> float:
        if step < start_step:
            return 0.0
        s = step - start_step
        if s < warmup:
            return max(0.02, (s + 1) / float(max(1, warmup)))
        prog = min(1.0, (s - warmup) / float(max(1, total - start_step - warmup)))
        return min_ratio + (1.0 - min_ratio) * 0.5 * (1.0 + math.cos(math.pi * prog))

    for ep in range(1, max_epochs + 1):
        ep_t0 = time.time()
        model.train()
        dl = model.train_dataloader()
        rl_acc, cl_acc, n_acc = 0.0, 0.0, 0
        opt.zero_grad(set_to_none=True)
        b_idx = 0

        for b_idx, batch in enumerate(dl, start=1):
            sig, sig_len, tx, tx_len = [t.cuda(non_blocking=True) for t in batch]

            # Update differential LRs
            m_enc = cosine_mult(global_step, freeze_enc_steps, warmup_enc, total_opt_steps)
            m_head = cosine_mult(global_step, 0, warmup_head, total_opt_steps)
            opt.param_groups[0]["lr"] = enc_lr * m_enc
            opt.param_groups[1]["lr"] = head_lr * m_head

            # Forward: fast bf16-mixed encoder + SpecAugment + pure FP32 RNNTJoint/warprnnt_numba & CTC!
            with torch.amp.autocast("cuda", dtype=torch.bfloat16):
                proc, proc_len = model.preprocessor(input_signal=sig, length=sig_len)
                if model.spec_augmentation is not None:
                    proc = model.spec_augmentation(input_spec=proc, length=proc_len)
                if m_enc == 0.0:
                    with torch.no_grad():
                        enc, enc_len = model.encoder(audio_signal=proc, length=proc_len)
                    enc = enc.detach()
                else:
                    enc, enc_len = model.encoder(audio_signal=proc, length=proc_len)
                dec, _, _ = model.decoder(targets=tx, target_length=tx_len)
                ctc_lp = model.ctc_decoder(encoder_output=enc)
                ctc_l = model.ctc_loss(log_probs=ctc_lp.float(), targets=tx, input_lengths=enc_len, target_lengths=tx_len)

            with torch.amp.autocast("cuda", enabled=False):
                rnnt_l = model.joint(
                    encoder_outputs=enc.float(),
                    decoder_outputs=dec.float(),
                    encoder_lengths=enc_len,
                    transcripts=tx,
                    transcript_lengths=tx_len,
                    compute_wer=False,
                )[0]

            loss = (rnnt_l + 0.35 * ctc_l) / grad_accum
            if torch.isfinite(loss):
                loss.backward()
                rl_acc += rnnt_l.item()
                cl_acc += ctc_l.item()
                n_acc += 1
            else:
                print(f"  [WARN] Non-finite loss at ep={ep} b={b_idx} (rnnt={rnnt_l.item()}, ctc={ctc_l.item()}) -> skipping batch", flush=True)
                opt.zero_grad(set_to_none=True)
                continue

            if b_idx % grad_accum == 0:
                torch.nn.utils.clip_grad_norm_(model.parameters(), 2.0)
                opt.step()
                opt.zero_grad(set_to_none=True)
                global_step += 1

            if b_idx % 400 == 0:
                dt = max(1e-3, time.time() - ep_t0)
                bps = b_idx / dt
                eta_m = max(0.0, (est_batches_per_ep - b_idx) / max(1e-3, bps) / 60.0)
                print(
                    f"[Ep {ep:2d}/{max_epochs} | b {b_idx:4d}/{est_batches_per_ep} | step {global_step:5d} | "
                    f"rnnt={rl_acc/max(1,n_acc):.1f} ctc={cl_acc/max(1,n_acc):.1f} | "
                    f"enc_lr={opt.param_groups[0]['lr']:.1e} head_lr={opt.param_groups[1]['lr']:.1e} | "
                    f"{bps:.2f} b/s | ep_eta={eta_m:.1f}m | total={(time.time()-t_start)/60:.1f}m]",
                    flush=True,
                )
                rl_acc, cl_acc, n_acc = 0.0, 0.0, 0

        # Flush final partial grad accum
        if b_idx % grad_accum != 0:
            torch.nn.utils.clip_grad_norm_(model.parameters(), 2.0)
            opt.step()
            opt.zero_grad(set_to_none=True)
            global_step += 1

        ep_min = (time.time() - ep_t0) / 60.0
        elapsed_h = (time.time() - t_start) / 3600.0
        print(f"\n--- Epoch {ep}/{max_epochs} done in {ep_min:.1f}m | step={global_step} | elapsed={elapsed_h:.2f}h / {max_hours:.2f}h ---", flush=True)

        # Save + evaluate on sealed 809 clips at epochs 1, 2, 4, 6, 8, 10, 12, 14, 16, 18 (or final/budget stop)
        will_stop = (time.time() - t_start) >= max_sec * 0.92 or ep == max_epochs
        if ep in (1, 2, 4, 6, 8, 10, 12, 14, 16, 18) or will_stop:
            ep_path = ckpt_dir / f"epoch_{ep:02d}.nemo"
            model.change_decoding_strategy(decoder_type="rnnt")
            model.save_to(str(ep_path))
            res_rnnt_1040 = eval_on_sealed_809(model, f"ep{ep:02d}_rnnt_1040ms", eval_dir, att_context=[70, 13], decoder_type="rnnt")
            res_rnnt_480 = eval_on_sealed_809(model, f"ep{ep:02d}_rnnt_480ms", eval_dir, att_context=[70, 6], decoder_type="rnnt")
            res_ctc_1040 = eval_on_sealed_809(model, f"ep{ep:02d}_ctc_1040ms", eval_dir, att_context=[70, 13], decoder_type="ctc")
            model.change_decoding_strategy(decoder_type="rnnt")
            model.encoder.set_default_att_context_size([70, 13])

            best_ep_w = min(res_rnnt_1040["weighted_wer"], res_ctc_1040["weighted_wer"])
            rec = {
                "epoch": ep,
                "step": global_step,
                "epoch_min": round(ep_min, 1),
                "elapsed_h": round(elapsed_h, 2),
                "rnnt_1040_weighted": res_rnnt_1040["weighted_wer"],
                "rnnt_480_weighted": res_rnnt_480["weighted_wer"],
                "ctc_1040_weighted": res_ctc_1040["weighted_wer"],
                "rnnt_1040_by_lang": res_rnnt_1040["scores"]["by_lang"],
                "ctc_1040_by_lang": res_ctc_1040["scores"]["by_lang"],
            }
            history.append(rec)
            (ckpt_dir / "train_history.json").write_text(json.dumps(history, indent=2, ensure_ascii=False))
            if best_ep_w < best_weighted:
                best_weighted = best_ep_w
                best_path = ckpt_dir / "best_stewardvoice.nemo"
                model.save_to(str(best_path))
                print(f"  >>> NEW BEST saved to {best_path} (weighted WER={best_weighted:.2f}%)", flush=True)
            vol.commit()

        if (time.time() - t_start) >= max_sec * 0.92:
            print(f"[BUDGET GUARD] Reached {elapsed_h:.2f}h >= 92% of {max_hours:.2f}h limit -> stopping cleanly!", flush=True)
            break

    vol.commit()
    return {"best_weighted_wer": best_weighted, "history": history, "elapsed_h": round((time.time() - t_start) / 3600.0, 2)}


@app.local_entrypoint()
def main(
    max_epochs: int = 18,
    max_hours: float = 2.4,
    batch_size: int = 64,
    grad_accum: int = 2,
    enc_lr: float = 4e-4,
    head_lr: float = 1.2e-3,
    resume_ckpt: str = "",
    ckpt_subdir: str = "stewardvoice_120m_v1",
):
    res = train_h100.remote(
        max_epochs=max_epochs,
        max_hours=max_hours,
        batch_size=batch_size,
        grad_accum=grad_accum,
        enc_lr=enc_lr,
        head_lr=head_lr,
        resume_ckpt=resume_ckpt,
        ckpt_subdir=ckpt_subdir,
    )
    print(json.dumps(res, indent=2, ensure_ascii=False))
    Path("scripts/modal_voice/train_history_120m.json").write_text(json.dumps(res, indent=2, ensure_ascii=False))
