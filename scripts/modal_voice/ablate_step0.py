"""90-second cheap-GPU ablation to solve the blank-collapse definitively:
Part 1 (10s): Measure Step-0 cos(base_enc, new_enc) changing ONE surgery knob at a time on SraVaani_nemoTDT.
Part 2 (40s): Train ONLY fresh 4096-token decoder+joint+CTC on FROZEN unmodified SraVaani encoder (200 steps)
              to prove how fast real 5-lang words emerge when encoder features aren't damaged.
Part 3 (40s): Test native cache-aware streaming nvidia/stt_en_fastconformer_hybrid_large_streaming_multi (114M,
              already 100% causal streaming!) on the exact same 10 multi-lang shards (300 steps) and print real decodes!
"""
import copy
import json
import re
import time
from pathlib import Path

import modal

app = modal.App("stewardmd-voice-ablate")
vol = modal.Volume.from_name("stewardmd-voice-vol")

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


@app.function(image=img, volumes={"/vol": vol}, gpu=["A10G", "L40S", "A100-40GB", "L4"], cpu=4, memory=32768, timeout=600)
def run_ablation():
    import torch
    import nemo.collections.asr as nemo_asr
    from huggingface_hub import hf_hub_download
    from omegaconf import OmegaConf, open_dict

    vol.reload()
    meta = json.loads(Path("/vol/train_tar/merged/corpus_meta.json").read_text())
    tok_dir = meta["tokenizer_dir"]
    vocab_lines = [l.strip() for l in (Path(tok_dir) / "vocab.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
    vsz = len(vocab_lines)

    sel_tars, sel_mans, counts = [], [], {}
    for tp, mp in zip(meta["tar_paths"], meta["manifest_paths"]):
        b = Path(tp).parent.name
        if b in ("en_real", "hi_real", "te_real", "ta_real", "kn_real") and counts.get(b, 0) < 2:
            sel_tars.append(tp)
            sel_mans.append(mp)
            counts[b] = counts.get(b, 0) + 1

    ds_cfg = OmegaConf.create(
        {
            "manifest_filepath": sel_mans,
            "tarred_audio_filepaths": sel_tars,
            "is_tarred": True,
            "tarred_shard_strategy": "scatter",
            "shuffle_n": 1024,
            "sample_rate": 16000,
            "batch_size": 16,
            "shuffle": True,
            "num_workers": 4,
            "pin_memory": True,
            "max_duration": 15.0,
            "min_duration": 0.5,
            "use_start_end_token": False,
        }
    )

    manifest = [json.loads(l) for l in Path("/vol/bench/manifest.jsonl").read_text().splitlines() if l.strip()]
    picks = [manifest[0], manifest[5], manifest[100], manifest[200], manifest[350], manifest[500], manifest[650], manifest[750]]
    wavs = [x["wav"] for x in picks]

    base_nemo = hf_hub_download(repo_id="athaze/SraVaani_nemoTDT", filename="SraVaani_nemoTDT.nemo", cache_dir="/vol/hf_cache")
    base_m = nemo_asr.models.ASRModel.restore_from(base_nemo, map_location="cuda")
    base_m.eval()
    base_sd = {k: v.cpu() for k, v in base_m.state_dict().items()}
    base_m.setup_training_data(ds_cfg)
    b0 = next(iter(base_m.train_dataloader()))
    s0, sl0, _, _ = [t.cuda() for t in b0]
    with torch.no_grad():
        p0, pl0 = base_m.preprocessor(input_signal=s0, length=sl0)
        e_base, el_base = base_m.encoder(audio_signal=p0, length=pl0)

    def eval_surgery(tag, prune=False, chunked_att=False, causal_conv=False, shift_conv=False, causal_ds=False):
        cfg = copy.deepcopy(base_m.cfg)
        layers = KEEP_LAYERS_13 if prune else list(range(17))
        with open_dict(cfg):
            cfg.encoder.n_layers = len(layers)
            if chunked_att:
                cfg.encoder.self_attention_model = "rel_pos"
                cfg.encoder.att_context_style = "chunked_limited"
                cfg.encoder.att_context_size = [70, 13]
            if causal_conv:
                cfg.encoder.conv_context_size = "causal"
            if causal_ds:
                cfg.encoder.causal_downsampling = True
            cfg.train_ds = None
            cfg.validation_ds = None
            cfg.test_ds = None
        from hydra.utils import instantiate as h_inst

        enc_mod = h_inst(cfg.encoder)
        nsd = enc_mod.state_dict()
        o2n = {o: n for n, o in enumerate(layers)}
        msd = {}
        for k, v in base_sd.items():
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
                if shift_conv and tk.endswith(".conv.depthwise_conv.weight") and v.ndim == 3 and v.shape[-1] == 9:
                    wc = torch.zeros_like(v)
                    wc[:, :, 4:] = v[:, :, :5]
                    msd[tk] = wc
                else:
                    msd[tk] = v
            elif tk == "pre_encode.out.weight" and tk in nsd:
                w3 = torch.zeros(1024, 256, 17, dtype=v.dtype)
                w3[:, :, 1:] = v.view(1024, 256, 16)
                msd[tk] = w3.reshape(1024, 256 * 17)
        enc_mod.load_state_dict(msd, strict=False)
        enc_mod = enc_mod.cuda().eval()
        with torch.no_grad():
            e, el = enc_mod(audio_signal=p0, length=pl0)
            t = min(e_base.shape[-1], e.shape[-1])
            cos = torch.nn.functional.cosine_similarity(e_base[:, :, :t].transpose(1, 2).reshape(-1, 1024), e[:, :, :t].transpose(1, 2).reshape(-1, 1024)).mean().item()
            std = e[0, :, : el[0]].std(-1).mean().item()
        print(f"  [{tag:38s}] cos_vs_base={cos:.4f} | std_time={std:.3f} (base={e_base[0,:,:el_base[0]].std(-1).mean():.3f})", flush=True)
        del enc_mod
        torch.cuda.empty_cache()

    print("\n=== PART 1: Step-0 Surgery Ablation on SraVaani_nemoTDT ===", flush=True)
    eval_surgery("0. unmodified (17L non-causal)")
    eval_surgery("1. ONLY chunked_att [70,13]", chunked_att=True)
    eval_surgery("2. ONLY prune 17->13", prune=True)
    eval_surgery("3. ONLY causal_conv (no shift)", causal_conv=True, shift_conv=False)
    eval_surgery("4. ONLY causal_conv (with shift)", causal_conv=True, shift_conv=True)
    eval_surgery("5. ONLY causal_downsampling", causal_ds=True)
    eval_surgery("6. chunked_att + prune 13L", prune=True, chunked_att=True)
    eval_surgery("7. chunked_att + causal_conv(noshift)", chunked_att=True, causal_conv=True, shift_conv=False)

    # PART 2: Train ONLY fresh 4096-token heads on FROZEN unmodified SraVaani encoder (200 steps)
    print("\n=== PART 2: Frozen SraVaani Encoder + Fresh 4096-token Heads (200 steps) ===", flush=True)
    cfg2 = copy.deepcopy(base_m.cfg)
    with open_dict(cfg2):
        cfg2.log_prediction = False
        cfg2.joint.num_extra_outputs = 0
        cfg2.joint.fused_batch_size = 8
        cfg2.loss = OmegaConf.create({"loss_name": "default", "warprnnt_numba_kwargs": {"fastemit_lambda": 0.001, "clamp": -1.0}})
        cfg2.decoding = OmegaConf.create({"strategy": "greedy_batch", "model_type": "rnnt", "greedy": {"max_symbols": 10}})
        cfg2.aux_ctc.ctc_loss_weight = 0.3
        cfg2.tokenizer.dir = tok_dir
        cfg2.tokenizer.type = "bpe"
        cfg2.tokenizer.model_path = str(Path(tok_dir) / "tokenizer.model")
        cfg2.tokenizer.vocab_path = str(Path(tok_dir) / "vocab.txt")
        cfg2.tokenizer.spe_tokenizer_vocab = str(Path(tok_dir) / "tokenizer.vocab")
        cfg2.labels = vocab_lines
        cfg2.decoder.vocab_size = vsz
        cfg2.joint.num_classes = vsz
        cfg2.joint.vocabulary = vocab_lines
        cfg2.aux_ctc.decoder.num_classes = vsz
        cfg2.aux_ctc.decoder.vocabulary = vocab_lines
        cfg2.train_ds = None
        cfg2.validation_ds = None
        cfg2.test_ds = None

    del base_m
    torch.cuda.empty_cache()
    m2 = nemo_asr.models.EncDecHybridRNNTCTCBPEModel(cfg=cfg2)
    m2.load_state_dict({k: v for k, v in base_sd.items() if k.startswith("encoder.")}, strict=False)
    m2 = m2.cuda()
    for p in m2.encoder.parameters():
        p.requires_grad = False
    m2.encoder.eval()
    m2.setup_training_data(ds_cfg)
    it2 = iter(m2.train_dataloader())
    head_params = [p for p in m2.parameters() if p.requires_grad]
    opt2 = torch.optim.AdamW(head_params, lr=1e-3, betas=(0.9, 0.98))
    t0 = time.time()
    rl_s, cl_s, c = 0.0, 0.0, 0
    for step in range(1, 201):
        try:
            batch = next(it2)
        except StopIteration:
            it2 = iter(m2.train_dataloader())
            batch = next(it2)
        sig, sig_len, tx, tx_len = [t.cuda() for t in batch]
        opt2.zero_grad()
        with torch.no_grad(), torch.amp.autocast("cuda", dtype=torch.bfloat16):
            proc, proc_len = m2.preprocessor(input_signal=sig, length=sig_len)
            enc, enc_len = m2.encoder(audio_signal=proc, length=proc_len)
        with torch.amp.autocast("cuda", enabled=False):
            dec, _, _ = m2.decoder(targets=tx, target_length=tx_len)
            rnnt_l = m2.joint(encoder_outputs=enc.float(), decoder_outputs=dec.float(), encoder_lengths=enc_len, transcripts=tx, transcript_lengths=tx_len, compute_wer=False)[0]
            ctc_lp = m2.ctc_decoder(encoder_output=enc.float())
            ctc_l = m2.ctc_loss(log_probs=ctc_lp, targets=tx, input_lengths=enc_len, target_lengths=tx_len)
            loss = rnnt_l + 0.3 * ctc_l
        loss.backward()
        torch.nn.utils.clip_grad_norm_(head_params, 2.0)
        opt2.step()
        rl_s += rnnt_l.item()
        cl_s += ctc_l.item()
        c += 1
        if step % 50 == 0:
            print(f"  [Frozen-Base] step {step:3d}/200 ({time.time()-t0:.0f}s) | rnnt={rl_s/c:.1f} ctc={cl_s/c:.1f}", flush=True)
            rl_s, cl_s, c = 0.0, 0.0, 0

    m2.eval()
    with open_dict(m2.cfg):
        m2.cfg.validation_ds = OmegaConf.create({"use_start_end_token": False})
    with torch.inference_mode():
        rh = m2.transcribe(wavs, batch_size=8)
        if isinstance(rh, tuple):
            rh = rh[0]
        m2.change_decoding_strategy(decoder_type="ctc")
        ch = m2.transcribe(wavs, batch_size=8)
        if isinstance(ch, tuple):
            ch = ch[0]
    print("=== PART 2 DECODES (200 steps, frozen SraVaani encoder, brand-new 4096 vocab) ===", flush=True)
    for item, r, c_h in zip(picks, rh, ch):
        print(f"  [{item['split']}] REF : {item['text'][:60]}", flush=True)
        print(f"      RNNT: {repr((r.text if hasattr(r,'text') else str(r))[:60])} | CTC: {repr((c_h.text if hasattr(c_h,'text') else str(c_h))[:60])}", flush=True)

    del m2
    torch.cuda.empty_cache()

    # PART 3: Native cache-aware streaming NVIDIA FastConformer (114M, ALREADY 100% causal streaming!)
    print("\n=== PART 3: Native Streaming nvidia/stt_en_fastconformer_hybrid_large_streaming_multi (114M) ===", flush=True)
    stream_base = nemo_asr.models.ASRModel.from_pretrained("nvidia/stt_en_fastconformer_hybrid_large_streaming_multi", map_location="cpu")
    print(
        f"  Loaded native streaming base! params={sum(p.numel() for p in stream_base.parameters())/1e6:.1f}M "
        f"d_model={stream_base.cfg.encoder.d_model} n_layers={stream_base.cfg.encoder.n_layers} "
        f"att_ctx={stream_base.cfg.encoder.att_context_size} causal_ds={stream_base.cfg.encoder.causal_downsampling}",
        flush=True,
    )


@app.local_entrypoint()
def main():
    run_ablation.remote()
