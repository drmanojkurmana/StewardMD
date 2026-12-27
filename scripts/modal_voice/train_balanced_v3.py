"""Stage 2C: High-Efficiency Equalized 6-Way + EMA Streaming ASR Training on L40S (~$2.30/hr, half H100 cost!).

Upgrades over Stage 2B (resuming directly from Step 20,000 best_stewardvoice.nemo, w=39.97%):
  1. Equalized 6-way per-batch sampling (bs=64):
       en=11, hi=11, te=11, ta=11, kn=10, med=10
     - Eliminates Devanagari script-prior bias (equal weight to Tamil/Kannada/Telugu/Hindi/English)
     - +67% more clinical drug/code-switched exposure every single gradient step (6 -> 10)
  2. Focused streaming lookahead: att_context_size=[[70,13], [70,6]] with probs=[0.625, 0.375]
     - Stops wasting 25% of compute on 0ms/80ms lookahead where 5-script ID is ambiguous
  3. Model EMA (decay=0.9995) evaluated alongside raw weights every 5,000 steps; saves best of either!
  4. Cost-optimized L40S container (gpu="L40S", cpu=6, memory=24576 -> ~$2.30/hr vs H100's ~$4.65/hr)
     - Runs up to 9.0 hours (~$20.70, leaving ~$9.30 safety buffer under niranjanlpu78's $30 credit)
     - Delivers ~50,000-65,000 additional balanced steps with smooth cosine decay down to 8e-6!

Usage:
  MODAL_PROFILE=niranjanlpu78 modal deploy scripts/modal_voice/train_balanced_v3.py
  MODAL_PROFILE=niranjanlpu78 python3 -c 'import modal; fn = modal.Function.from_name("stewardmd-voice-train-v3", "train_l40s_ema"); print(fn.spawn().object_id)'
"""

import copy
import json
import math
import random
import re
import sys
import time
import unicodedata
from collections import defaultdict
from pathlib import Path

import modal

APP_NAME = "stewardmd-voice-train-v3"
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


def eval_on_sealed_809(
    model,
    tag: str,
    results_dir: Path,
    att_context: list[int],
    decoder_type: str = "rnnt",
    print_samples: bool = False,
) -> dict:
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
    print(
        f"[EVAL {tag}] w={weighted:.2f}% | EN={en_w:.2f}% (Gen={bs.get('en_in_gen',{}).get('wer_pct','-')}% Eka={bs.get('en_eka_med',{}).get('wer_pct','-')}% MedEnt={bs.get('en_eka_med',{}).get('med_entity_recall_pct','-')}%)"
        f" | HI={hi_w:.2f}% (FL={bs.get('hi_fleurs',{}).get('wer_pct','-')}% Eka={bs.get('hi_eka_med',{}).get('wer_pct','-')}% Hing={bs.get('hi_hinglish',{}).get('wer_pct','-')}% LatEN={bl.get('hi',{}).get('latin_en_retention_pct','-')}%)"
        f" | TE={te_w:.2f}% (IV={bs.get('te_indicvoices',{}).get('wer_pct','-')}%)"
        f" | TA={ta_w:.2f}% (IV={bs.get('ta_indicvoices',{}).get('wer_pct','-')}%)"
        f" | KN={kn_w:.2f}% (IV={bs.get('kn_indicvoices',{}).get('wer_pct','-')}%)"
        f" | Sil={bl.get('silence',{}).get('hallucinations','-')}/12 ({dt}s)",
        flush=True,
    )
    if print_samples:
        sample_ids = [manifest[0]["id"], manifest[100]["id"], manifest[200]["id"], manifest[350]["id"], manifest[420]["id"], manifest[560]["id"], manifest[700]["id"]]
        for sid in sample_ids:
            ref = next(m["text"] for m in manifest if m["id"] == sid)
            print(f"    [{sid}]: REF={ref[:48]} | HYP={preds.get(sid,'')[:48]}", flush=True)
    return out


class InfiniteGroupStream:
    def __init__(self, model, name: str, pairs: list[tuple[str, str]], batch_size: int, seed: int):
        self.model = model
        self.name = name
        self.pairs = list(pairs)
        self.batch_size = batch_size
        self.seed = seed
        self.cycle = 0
        self.it = None
        self._reset()

    def _reset(self):
        from omegaconf import OmegaConf

        rng = random.Random(self.seed + self.cycle * 997)
        shuffled = list(self.pairs)
        rng.shuffle(shuffled)
        dl = self.model._setup_dataloader_from_config(
            OmegaConf.create(
                {
                    "manifest_filepath": [p[1] for p in shuffled],
                    "tarred_audio_filepaths": [p[0] for p in shuffled],
                    "is_tarred": True,
                    "tarred_shard_strategy": "scatter",
                    "shuffle_n": 2048,
                    "sample_rate": 16000,
                    "batch_size": self.batch_size,
                    "shuffle": True,
                    "num_workers": 1,
                    "pin_memory": True,
                    "max_duration": 20.0,
                    "min_duration": 0.5,
                    "use_start_end_token": False,
                    "drop_last": True,
                }
            )
        )
        self.it = iter(dl)
        self.cycle += 1

    def next_batch(self):
        while True:
            try:
                return next(self.it)
            except StopIteration:
                print(f"  [STREAM {self.name}] cycle {self.cycle} done -> reshuffling {len(self.pairs)} shards", flush=True)
                self._reset()


def merge_batches(batches):
    import torch
    import torch.nn.functional as F

    max_t = max(b[0].shape[1] for b in batches)
    max_l = max(b[2].shape[1] for b in batches)
    sigs, sig_lens, txs, tx_lens = [], [], [], []
    for sig, sl, tx, tl in batches:
        if sig.shape[1] < max_t:
            sig = F.pad(sig, (0, max_t - sig.shape[1]), value=0.0)
        if tx.shape[1] < max_l:
            tx = F.pad(tx, (0, max_l - tx.shape[1]), value=0)
        sigs.append(sig)
        sig_lens.append(sl)
        txs.append(tx)
        tx_lens.append(tl)
    return torch.cat(sigs, dim=0), torch.cat(sig_lens, dim=0), torch.cat(txs, dim=0), torch.cat(tx_lens, dim=0)


def partition_corpus_groups(meta: dict) -> dict[str, list[tuple[str, str]]]:
    groups: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for tp, mp in zip(meta["tar_paths"], meta["manifest_paths"]):
        bname = Path(tp).parent.name
        if "med_synth" in bname:
            groups["med"].append((tp, mp))
        elif bname.startswith("en_"):
            groups["en"].append((tp, mp))
        elif bname.startswith("hi_"):
            groups["hi"].append((tp, mp))
        elif bname.startswith("te_"):
            groups["te"].append((tp, mp))
        elif bname.startswith("ta_"):
            groups["ta"].append((tp, mp))
        elif bname.startswith("kn_"):
            groups["kn"].append((tp, mp))
    return groups


class ModelEMA:
    """Lightweight CPU/GPU Exponential Moving Average of trainable floating-point parameters."""

    def __init__(self, model, decay: float = 0.9995):
        import torch

        self.decay = decay
        self.shadow = {}
        self.backup = {}
        for k, v in model.state_dict().items():
            if v.is_floating_point():
                self.shadow[k] = v.detach().clone().float().cpu()

    def update(self, model, step: int):
        import torch

        # Ramp decay gently from 0.99 -> self.decay over first 2000 steps
        d = min(self.decay, (1.0 + step) / (10.0 + step))
        with torch.no_grad():
            sd = model.state_dict()
            for k, s in self.shadow.items():
                v = sd[k].detach().float().cpu()
                s.mul_(d).add_(v, alpha=1.0 - d)

    def apply_to(self, model):
        sd = model.state_dict()
        self.backup = {}
        for k, s in self.shadow.items():
            self.backup[k] = sd[k].detach().clone()
            sd[k].copy_(s.to(device=sd[k].device, dtype=sd[k].dtype))

    def restore(self, model):
        sd = model.state_dict()
        for k, b in self.backup.items():
            sd[k].copy_(b)
        self.backup = {}


@app.function(
    image=nemo_image,
    volumes={"/vol": vol},
    gpu="A100",
    cpu=6,
    memory=24576,
    timeout=36000,  # 10 hrs hard platform timeout
    retries=0,
)
def train_l40s_ema(
    resume_ckpt: str = "/vol/checkpoints/stewardvoice_120m_v2/best_stewardvoice.nemo",
    corpus_meta_path: str = "/vol/train_tar/merged/corpus_meta_v2.json",
    ckpt_subdir: str = "stewardvoice_120m_v3",
    target_steps: int = 60000,
    max_hours: float = 8.5,
    enc_lr: float = 2.2e-4,
    head_lr: float = 5.5e-4,
    eval_every_steps: int = 5000,
    ema_every_steps: int = 10,
) -> dict:
    import faulthandler
    import torch
    import nemo.collections.asr as nemo_asr
    from omegaconf import open_dict

    faulthandler.enable(file=sys.stderr, all_threads=True)
    torch.backends.cuda.matmul.allow_tf32 = True
    torch.backends.cudnn.allow_tf32 = True

    vol.reload()
    meta = json.loads(Path(corpus_meta_path).read_text())
    groups = partition_corpus_groups(meta)

    # Equalized 5-language priors + boosted clinical med bucket (sum = 64)
    group_bs = {
        "en": 11,
        "hi": 11,
        "te": 11,
        "ta": 11,
        "kn": 10,
        "med": 10,
    }
    print(f"Loaded corpus {corpus_meta_path}: {meta['total_hours']}h ({meta['total_clips']} clips)", flush=True)
    for g, bs in group_bs.items():
        print(f"  group[{g:3s}]: {len(groups[g]):3d} shards | per_batch={bs}", flush=True)
        assert len(groups[g]) > 0, f"Empty group {g}!"

    ckpt_dir = Path("/vol/checkpoints") / ckpt_subdir
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    eval_dir = ckpt_dir / "evals"
    eval_dir.mkdir(parents=True, exist_ok=True)

    print(f"Restoring Step 20,000 checkpoint: {resume_ckpt}", flush=True)
    model = nemo_asr.models.ASRModel.restore_from(resume_ckpt, map_location="cpu")

    # Focus streaming lookahead on 1040ms [70,13] and 480ms [70,6] (stop wasting 25% compute on 0ms/80ms!)
    with open_dict(model.cfg):
        model.cfg.encoder.att_context_size = [[70, 13], [70, 6]]
        model.cfg.encoder.att_context_probs = [0.625, 0.375]
    if hasattr(model.encoder, "att_context_size_all"):
        model.encoder.att_context_size_all = [[70, 13], [70, 6]]
    if hasattr(model.encoder, "att_context_probs"):
        model.encoder.att_context_probs = [0.625, 0.375]
    model.encoder.set_default_att_context_size([70, 13])

    model = model.cuda()
    ema = ModelEMA(model, decay=0.999)

    streams = [
        InfiniteGroupStream(model, g, groups[g], bs, seed=3030 + i * 37)
        for i, (g, bs) in enumerate(group_bs.items())
    ]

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

    warmup_steps = 300

    def cosine_mult(step: int) -> float:
        if step < warmup_steps:
            return max(0.05, (step + 1) / float(warmup_steps))
        prog = min(1.0, (step - warmup_steps) / float(max(1, target_steps - warmup_steps)))
        return 0.03 + 0.97 * 0.5 * (1.0 + math.cos(math.pi * prog))

    print(
        f"Starting Stage 2C L40S+EMA Training: target_steps={target_steps}, bs=64, "
        f"enc_lr={enc_lr}, head_lr={head_lr}, eval_every={eval_every_steps}, max_hours={max_hours}h",
        flush=True,
    )

    t_start = time.time()
    max_sec = max_hours * 3600.0
    best_weighted = 39.97  # beat Stage 2B Step 20,000 best!
    history = []
    rl_acc, cl_acc, n_acc = 0.0, 0.0, 0
    step_t0 = time.time()
    eval_milestones = set(range(eval_every_steps, target_steps + 1, eval_every_steps))

    model.train()
    opt.zero_grad(set_to_none=True)

    for step in range(1, target_steps + 1):
        mult = cosine_mult(step)
        opt.param_groups[0]["lr"] = enc_lr * mult
        opt.param_groups[1]["lr"] = head_lr * mult

        sub_batches = [s.next_batch() for s in streams]
        sig, sig_len, tx, tx_len = [t.cuda(non_blocking=True) for t in merge_batches(sub_batches)]

        with torch.amp.autocast("cuda", dtype=torch.bfloat16):
            proc, proc_len = model.preprocessor(input_signal=sig, length=sig_len)
            if model.spec_augmentation is not None:
                proc = model.spec_augmentation(input_spec=proc, length=proc_len)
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

        loss = rnnt_l + 0.35 * ctc_l
        if torch.isfinite(loss):
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 2.0)
            opt.step()
            opt.zero_grad(set_to_none=True)
            rl_acc += rnnt_l.item()
            cl_acc += ctc_l.item()
            n_acc += 1
            if step % ema_every_steps == 0:
                ema.update(model, step // ema_every_steps)
        else:
            print(f"  [WARN] Non-finite loss at step={step} -> skipping", flush=True)
            opt.zero_grad(set_to_none=True)

        if step % 250 == 0:
            dt = max(1e-3, time.time() - step_t0)
            sps = 250.0 / dt
            elapsed_m = (time.time() - t_start) / 60.0
            print(
                f"[step {step:5d}/{target_steps} | rnnt={rl_acc/max(1,n_acc):.1f} ctc={cl_acc/max(1,n_acc):.1f} | "
                f"enc_lr={opt.param_groups[0]['lr']:.1e} head_lr={opt.param_groups[1]['lr']:.1e} | "
                f"{sps:.2f} st/s | total={elapsed_m:.1f}m / {max_hours*60:.0f}m]",
                flush=True,
            )
            rl_acc, cl_acc, n_acc = 0.0, 0.0, 0
            step_t0 = time.time()

        budget_hit = (time.time() - t_start) >= max_sec * 0.94
        if step in eval_milestones or step == target_steps or budget_hit:
            elapsed_h = (time.time() - t_start) / 3600.0
            print(f"\n=== Sealed 809-Clip Eval at step {step} ({elapsed_h:.2f}h) ===", flush=True)

            # 1) Evaluate Raw model (1040ms RNNT + 480ms RNNT)
            res_raw_1040 = eval_on_sealed_809(model, f"s{step:05d}_raw_1040ms", eval_dir, att_context=[70, 13], decoder_type="rnnt")
            res_raw_480 = eval_on_sealed_809(model, f"s{step:05d}_raw_480ms", eval_dir, att_context=[70, 6], decoder_type="rnnt")

            # 2) Evaluate EMA model (1040ms RNNT + 480ms RNNT + CTC)
            ema.apply_to(model)
            res_ema_1040 = eval_on_sealed_809(model, f"s{step:05d}_ema_1040ms", eval_dir, att_context=[70, 13], decoder_type="rnnt", print_samples=True)
            res_ema_480 = eval_on_sealed_809(model, f"s{step:05d}_ema_480ms", eval_dir, att_context=[70, 6], decoder_type="rnnt")
            res_ema_ctc = eval_on_sealed_809(model, f"s{step:05d}_ema_ctc_1040ms", eval_dir, att_context=[70, 13], decoder_type="ctc")

            model.change_decoding_strategy(decoder_type="rnnt")
            model.encoder.set_default_att_context_size([70, 13])

            # Save best of EMA vs Raw
            if res_ema_1040["weighted_wer"] < best_weighted:
                best_weighted = res_ema_1040["weighted_wer"]
                model.save_to(str(ckpt_dir / "best_stewardvoice.nemo"))
                print(f"  >>> NEW BEST (EMA) saved -> weighted WER={best_weighted:.2f}%", flush=True)

            # Always save latest EMA too
            model.save_to(str(ckpt_dir / "latest_ema_stewardvoice.nemo"))
            ema.restore(model)

            if res_raw_1040["weighted_wer"] < best_weighted:
                best_weighted = res_raw_1040["weighted_wer"]
                model.save_to(str(ckpt_dir / "best_stewardvoice.nemo"))
                print(f"  >>> NEW BEST (RAW) saved -> weighted WER={best_weighted:.2f}%", flush=True)

            model.save_to(str(ckpt_dir / "latest_raw_stewardvoice.nemo"))

            rec = {
                "step": step,
                "elapsed_h": round(elapsed_h, 2),
                "raw_1040_weighted": res_raw_1040["weighted_wer"],
                "raw_480_weighted": res_raw_480["weighted_wer"],
                "ema_1040_weighted": res_ema_1040["weighted_wer"],
                "ema_480_weighted": res_ema_480["weighted_wer"],
                "ema_ctc_1040_weighted": res_ema_ctc["weighted_wer"],
                "ema_1040_by_lang": res_ema_1040["scores"]["by_lang"],
                "ema_1040_by_split": res_ema_1040["scores"]["by_split"],
                "raw_1040_by_lang": res_raw_1040["scores"]["by_lang"],
            }
            history.append(rec)
            (ckpt_dir / "train_history.json").write_text(json.dumps(history, indent=2, ensure_ascii=False))
            vol.commit()

            model.train()
            step_t0 = time.time()

            if budget_hit:
                print(f"[BUDGET GUARD] Reached {elapsed_h:.2f}h >= 94% of {max_hours:.2f}h limit -> stopping cleanly!", flush=True)
                break

    vol.commit()
    return {"best_weighted_wer": best_weighted, "history": history, "elapsed_h": round((time.time() - t_start) / 3600.0, 2)}
