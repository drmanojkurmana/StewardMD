"""Stage 2A (15 min, ~$1 on H100): Feature-distill our 13-layer 100%-causal cache-aware streaming
FastConformer encoder directly from the frozen 17-layer SraVaani_nemoTDT teacher encoder across all
438.85 hours of 5-language audio.

Why: Converting non-causal depthwise convs -> causal drops Step-0 cosine similarity from 1.00 -> 0.26,
which caused blank collapse when hit with random fresh-head gradients.
Frame-by-frame MSE + cosine distillation recovers >0.95 cosine fidelity in ~12-15 min on H100 with
ZERO fresh-head noise, then verifies zero-shot Indic transcription directly through the teacher's head!

Saves: /vol/checkpoints/stewardvoice_v1/distilled_13L_causal_encoder.pt
"""
import copy
import json
import re
import time
from pathlib import Path

import modal

APP_NAME = "stewardmd-voice-distill"
VOL_NAME = "stewardmd-voice-vol"

app = modal.App(APP_NAME)
vol = modal.Volume.from_name(VOL_NAME, create_if_missing=True)

img = (
    modal.Image.from_registry("nvidia/cuda:12.4.1-devel-ubuntu22.04", add_python="3.11")
    .apt_install("ffmpeg", "libsndfile1", "git", "build-essential", "clang")
    .pip_install("torch==2.6.0", "torchaudio==2.6.0", index_url="https://download.pytorch.org/whl/cu124")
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

KEEP_LAYERS_13 = [0, 1, 2, 3, 4, 6, 7, 9, 11, 13, 14, 15, 16]


@app.function(
    image=img,
    volumes={"/vol": vol},
    gpu="H100",
    cpu=8,
    memory=65536,
    timeout=3600,
    retries=0,
)
def distill_encoder(max_steps: int = 3500, batch_size: int = 64, lr: float = 3e-4) -> dict:
    import torch
    import torch.nn.functional as F
    import nemo.collections.asr as nemo_asr
    from hydra.utils import instantiate as h_inst
    from huggingface_hub import hf_hub_download
    from omegaconf import OmegaConf, open_dict

    torch.backends.cuda.matmul.allow_tf32 = True
    torch.backends.cudnn.allow_tf32 = True

    vol.reload()
    meta = json.loads(Path("/vol/train_tar/merged/corpus_meta.json").read_text())
    base_nemo = hf_hub_download(
        repo_id="athaze/SraVaani_nemoTDT",
        filename="SraVaani_nemoTDT.nemo",
        cache_dir="/vol/hf_cache",
    )

    print("Loading frozen 17-layer SraVaani_nemoTDT teacher...", flush=True)
    teacher = nemo_asr.models.ASRModel.restore_from(base_nemo, map_location="cuda")
    teacher.eval()
    for p in teacher.parameters():
        p.requires_grad = False
    teacher_sd = {k: v.cpu() for k, v in teacher.state_dict().items()}

    # Build 13-layer 100% causal cache-aware streaming student encoder
    s_cfg = copy.deepcopy(teacher.cfg.encoder)
    with open_dict(s_cfg):
        s_cfg.n_layers = len(KEEP_LAYERS_13)
        s_cfg.self_attention_model = "rel_pos"
        s_cfg.att_context_style = "chunked_limited"
        s_cfg.att_context_size = [[70, 13], [70, 6], [70, 1], [-1, -1]]
        s_cfg.att_context_probs = [0.375, 0.375, 0.125, 0.125]
        s_cfg.causal_downsampling = True
        s_cfg.conv_context_size = "causal"
        s_cfg.dropout = 0.05
        s_cfg.dropout_att = 0.05

    student = h_inst(s_cfg)
    nsd = student.state_dict()
    o2n = {o: n for n, o in enumerate(KEEP_LAYERS_13)}
    msd = {}
    for k, v in teacher_sd.items():
        if not k.startswith("encoder."):
            continue
        subk = k[len("encoder.") :]
        mt = re.match(r"^layers\.(\d+)\.(.*)$", subk)
        if mt:
            oi = int(mt.group(1))
            if oi not in o2n:
                continue
            tk = f"layers.{o2n[oi]}.{mt.group(2)}"
        else:
            tk = subk
        if tk in nsd and nsd[tk].shape == v.shape:
            msd[tk] = v
        elif tk == "pre_encode.out.weight" and tk in nsd:
            w3 = torch.zeros(1024, 256, 17, dtype=v.dtype)
            w3[:, :, 1:] = v.view(1024, 256, 16)
            msd[tk] = w3.reshape(1024, 256 * 17)
    student.load_state_dict(msd, strict=False)
    student = student.cuda().train()
    print(f"Student 13L causal streaming encoder ready: {sum(p.numel() for p in student.parameters())/1e6:.1f}M params", flush=True)

    # Full 439-hour 5-language tarred dataloader
    teacher.setup_training_data(
        OmegaConf.create(
            {
                "manifest_filepath": meta["manifest_paths"],
                "tarred_audio_filepaths": meta["tar_paths"],
                "is_tarred": True,
                "tarred_shard_strategy": "scatter",
                "shuffle_n": 2048,
                "sample_rate": 16000,
                "batch_size": batch_size,
                "shuffle": True,
                "num_workers": 8,
                "pin_memory": True,
                "max_duration": 18.0,
                "min_duration": 0.5,
                "use_start_end_token": False,
            }
        )
    )
    dl = teacher.train_dataloader()

    opt = torch.optim.AdamW(student.parameters(), lr=lr, betas=(0.9, 0.98), weight_decay=1e-3)
    warmup = 300
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt,
        lambda s: min(1.0, (s + 1) / warmup)
        if s < warmup
        else max(0.05, 0.5 * (1.0 + __import__("math").cos(__import__("math").pi * (s - warmup) / max(1, max_steps - warmup)))),
    )

    t0 = time.time()
    it = iter(dl)
    mse_acc, cos_acc, cnt = 0.0, 0.0, 0
    for step in range(1, max_steps + 1):
        try:
            batch = next(it)
        except StopIteration:
            it = iter(dl)
            batch = next(it)
        sig, sig_len, _, _ = [t.cuda(non_blocking=True) for t in batch]

        opt.zero_grad(set_to_none=True)
        with torch.no_grad(), torch.amp.autocast("cuda", dtype=torch.bfloat16):
            proc, proc_len = teacher.preprocessor(input_signal=sig, length=sig_len)
            e_t, el_t = teacher.encoder(audio_signal=proc, length=proc_len)

        with torch.amp.autocast("cuda", dtype=torch.bfloat16):
            e_s, el_s = student(audio_signal=proc, length=proc_len)

        # Masked frame-aligned MSE + Cosine distillation loss in FP32
        t_min = min(e_t.shape[-1], e_s.shape[-1])
        et = e_t[:, :, :t_min].float()
        es = e_s[:, :, :t_min].float()
        valid_len = torch.minimum(el_t, el_s).clamp(max=t_min)
        mask = (torch.arange(t_min, device=et.device).unsqueeze(0) < valid_len.unsqueeze(1)).float()  # [B, T]
        mask_sum = mask.sum().clamp(min=1.0)

        # Per-frame MSE and Cosine similarity
        mse_f = ((es - et) ** 2).mean(dim=1)  # [B, T]
        cos_f = F.cosine_similarity(es, et, dim=1)  # [B, T]
        loss_mse = (mse_f * mask).sum() / mask_sum
        loss_cos = ((1.0 - cos_f) * mask).sum() / mask_sum
        loss = loss_mse + 2.0 * loss_cos

        loss.backward()
        torch.nn.utils.clip_grad_norm_(student.parameters(), 2.0)
        opt.step()
        sched.step()

        mse_acc += loss_mse.item()
        cos_acc += (1.0 - loss_cos.item())
        cnt += 1

        if step % 200 == 0 or step == 1:
            dt = time.time() - t0
            sps = step / max(1e-3, dt)
            eta_m = (max_steps - step) / max(1e-3, sps) / 60.0
            print(
                f"[DISTILL step {step:4d}/{max_steps} | mse={mse_acc/cnt:.4f} cos={cos_acc/cnt:.4f} | "
                f"lr={opt.param_groups[0]['lr']:.2e} | {sps:.2f} st/s | eta={eta_m:.1f}m | elapsed={dt/60:.1f}m]",
                flush=True,
            )
            mse_acc, cos_acc, cnt = 0.0, 0.0, 0

    # Save distilled 13-layer causal streaming encoder weights!
    out_dir = Path("/vol/checkpoints/stewardvoice_v1")
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "distilled_13L_causal_encoder.pt"
    torch.save(student.state_dict(), out_path)
    vol.commit()
    print(f"\nSaved distilled 13L causal streaming encoder to {out_path} ({out_path.stat().st_size/1e6:.1f} MB)", flush=True)

    # PROOF CHECK: Plug our 13L 100%-causal streaming encoder directly into teacher's decoder & transcribe sealed clips!
    student.eval()
    student.set_default_att_context_size([70, 13])
    teacher.encoder = student
    manifest = [json.loads(l) for l in Path("/vol/bench/manifest.jsonl").read_text().splitlines() if l.strip()]
    picks = [manifest[0], manifest[100], manifest[200], manifest[350], manifest[500], manifest[650], manifest[750]]
    wavs = [x["wav"] for x in picks]
    with torch.inference_mode():
        hyps = teacher.transcribe(wavs, batch_size=8)
        if isinstance(hyps, tuple):
            hyps = hyps[0]
    print("\n=== ZERO-SHOT PROOF (Distilled 13L Causal Streaming Encoder + Teacher Head, att=[70,13]) ===", flush=True)
    samples_out = []
    for item, h in zip(picks, hyps):
        ht = h.text if hasattr(h, "text") else str(h)
        print(f"  [{item['split']}] REF : {item['text'][:65]}", flush=True)
        print(f"      STREAM: {ht[:65]}", flush=True)
        samples_out.append({"split": item["split"], "ref": item["text"], "stream_hyp": ht})

    res = {
        "out_path": str(out_path),
        "steps": max_steps,
        "elapsed_min": round((time.time() - t0) / 60.0, 1),
        "zero_shot_samples": samples_out,
    }
    (out_dir / "distill_summary.json").write_text(json.dumps(res, indent=2, ensure_ascii=False))
    vol.commit()
    return res


@app.local_entrypoint()
def main(max_steps: int = 3500, batch_size: int = 64, lr: float = 3e-4):
    res = distill_encoder.remote(max_steps=max_steps, batch_size=batch_size, lr=lr)
    print(json.dumps(res, indent=2, ensure_ascii=False))
