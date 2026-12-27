"""2-minute cheap-GPU proof of safe fine-tuning recipe BEFORE spending any more H100 budget:
Root cause found: lr=5e-4 on d_model=1024 pretrained Conformer collapsed encoder (cos(utt0,utt1)=0.981!).
Fix tested here:
  - Differential LR: encoder=1.0e-4 (safe for d_model=1024 Conformer!), fresh heads (decoder/joint/ctc)=8.0e-4!
  - All 13 encoder layers unfrozen from step 0 (so causal convs + pre_encode adapt immediately, never feeding scrambled frozen features).
  - Pure FP32 joint+warprnnt_numba loss (exact gradients).
  - Verify after 300 optimizer steps (~90s on A10G):
      1. Encoder stays healthy (cos(utt0, utt1) < 0.7, std_across_time > 1.0)
      2. Loss drops cleanly < 40
      3. REAL readable words emerge on sealed EN / HI / TE / TA / KN clips!
"""
import copy
import json
import re
import time
from pathlib import Path

import modal

app = modal.App("stewardmd-voice-recipe-proof")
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
def prove_recipe(n_steps: int = 350, enc_lr: float = 1e-4, head_lr: float = 8e-4):
    import torch
    import nemo.collections.asr as nemo_asr
    from huggingface_hub import hf_hub_download
    from omegaconf import OmegaConf, open_dict

    vol.reload()
    meta = json.loads(Path("/vol/train_tar/merged/corpus_meta.json").read_text())
    base_nemo = hf_hub_download(
        repo_id="athaze/SraVaani_nemoTDT",
        filename="SraVaani_nemoTDT.nemo",
        cache_dir="/vol/hf_cache",
    )

    # Build 13-layer streaming RNNT+CTC model with 4096 5-lang vocab
    base_model = nemo_asr.models.ASRModel.restore_from(base_nemo, map_location="cpu")
    base_sd = base_model.state_dict()
    cfg = copy.deepcopy(base_model.cfg)
    tok_dir = meta["tokenizer_dir"]
    vocab_lines = [l.strip() for l in (Path(tok_dir) / "vocab.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
    vsz = len(vocab_lines)

    with open_dict(cfg):
        cfg.encoder.n_layers = len(KEEP_LAYERS_13)
        cfg.encoder.self_attention_model = "rel_pos"
        cfg.encoder.att_context_style = "chunked_limited"
        cfg.encoder.att_context_size = [[70, 13], [70, 6], [70, 1], [-1, -1]]
        cfg.encoder.att_context_probs = [0.375, 0.375, 0.125, 0.125]
        cfg.encoder.causal_downsampling = True
        cfg.encoder.conv_context_size = "causal"
        cfg.encoder.dropout = 0.1
        cfg.encoder.dropout_att = 0.1
        cfg.log_prediction = False
        cfg.joint.num_extra_outputs = 0
        cfg.joint.fused_batch_size = 8
        cfg.loss = OmegaConf.create({"loss_name": "default", "warprnnt_numba_kwargs": {"fastemit_lambda": 0.001, "clamp": -1.0}})
        cfg.decoding = OmegaConf.create(
            {
                "strategy": "greedy_batch",
                "model_type": "rnnt",
                "greedy": {"max_symbols": 10},
                "beam": {"beam_size": 2, "return_best_hypothesis": False, "score_norm": True, "tsd_max_sym_exp": 50, "alsd_max_target_len": 2.0},
            }
        )
        cfg.aux_ctc.ctc_loss_weight = 0.3
        cfg.tokenizer.dir = tok_dir
        cfg.tokenizer.type = "bpe"
        cfg.tokenizer.model_path = str(Path(tok_dir) / "tokenizer.model")
        cfg.tokenizer.vocab_path = str(Path(tok_dir) / "vocab.txt")
        cfg.tokenizer.spe_tokenizer_vocab = str(Path(tok_dir) / "tokenizer.vocab")
        cfg.labels = vocab_lines
        cfg.decoder.vocab_size = vsz
        cfg.joint.num_classes = vsz
        cfg.joint.vocabulary = vocab_lines
        cfg.aux_ctc.decoder.num_classes = vsz
        cfg.aux_ctc.decoder.vocabulary = vocab_lines
        cfg.train_ds = None
        cfg.validation_ds = None
        cfg.test_ds = None

    model = nemo_asr.models.EncDecHybridRNNTCTCBPEModel(cfg=cfg)
    new_sd = model.state_dict()
    mapped_sd = {}
    old_to_new = {o: n for n, o in enumerate(KEEP_LAYERS_13)}
    for k, v in base_sd.items():
        if not k.startswith("encoder."):
            continue
        m = re.match(r"^encoder\.layers\.(\d+)\.(.*)$", k)
        if m:
            oi = int(m.group(1))
            if oi not in old_to_new:
                continue
            tk = f"encoder.layers.{old_to_new[oi]}.{m.group(2)}"
        else:
            tk = k
        if tk in new_sd and new_sd[tk].shape == v.shape:
            # For causal depthwise conv (kernel_size=9), shift non-causal center tap [0..4] -> causal right taps [4..8]
            if tk.endswith(".conv.depthwise_conv.weight") and v.ndim == 3 and v.shape[-1] == 9:
                wc = torch.zeros_like(v)
                wc[:, :, 4:] = v[:, :, :5]
                mapped_sd[tk] = wc
            else:
                mapped_sd[tk] = v
        elif tk == "encoder.pre_encode.out.weight" and tk in new_sd and v.ndim == 2:
            # EXACT 3D channel-aligned transfer: (1024, 256*16) -> (1024, 256, 16) -> (1024, 256, 17) -> (1024, 256*17)
            c_ch = 256
            f_old = v.shape[1] // c_ch
            f_new = new_sd[tk].shape[1] // c_ch
            v3 = v.view(v.shape[0], c_ch, f_old)
            w3 = torch.zeros(v.shape[0], c_ch, f_new, dtype=v.dtype)
            # Align frequency bins: copy f_old bins into [:f_old] (exact 1-to-1 per channel!)
            w3[:, :, :f_old] = v3
            mapped_sd[tk] = w3.reshape(v.shape[0], c_ch * f_new)
            print(f"Channel-aligned {tk}: ({v.shape[0]}, {c_ch}x{f_old}) -> ({v.shape[0]}, {c_ch}x{f_new})", flush=True)
    model.load_state_dict(mapped_sd, strict=False)

    # Measure Step-0 feature preservation vs unmodified base SraVaani!
    base_model = base_model.cuda().eval()
    model = model.cuda().eval()

    # Pick 10 diverse shards across all 5 languages (2 per lang)
    sel_tars, sel_mans = [], []
    counts = {}
    for tp, mp in zip(meta["tar_paths"], meta["manifest_paths"]):
        b = Path(tp).parent.name
        if b in ("en_real", "hi_real", "te_real", "ta_real", "kn_real") and counts.get(b, 0) < 2:
            sel_tars.append(tp)
            sel_mans.append(mp)
            counts[b] = counts.get(b, 0) + 1
    print(f"Selected {len(sel_tars)} multi-lang shards: {counts}", flush=True)

    model.setup_training_data(
        OmegaConf.create(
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
    )
    dl = model.train_dataloader()
    it = iter(dl)
    b0 = next(it)
    s0, sl0, _, _ = [t.cuda() for t in b0]
    with torch.no_grad():
        p0, pl0 = model.preprocessor(input_signal=s0, length=sl0)
        pe_base, _ = base_model.encoder.pre_encode(x=p0.transpose(1, 2), lengths=pl0)
        pe_new_a, _ = model.encoder.pre_encode(x=p0.transpose(1, 2), lengths=pl0)
        t_min = min(pe_base.shape[1], pe_new_a.shape[1])
        cos_pe_a = torch.nn.functional.cosine_similarity(pe_base[:, :t_min].reshape(-1, 1024), pe_new_a[:, :t_min].reshape(-1, 1024)).mean().item()

        # Also check alignment [:, :, 1:] for pre_encode.out.weight!
        v_pe = base_sd["encoder.pre_encode.out.weight"]
        w3_b = torch.zeros(1024, 256, 17, dtype=v_pe.dtype)
        w3_b[:, :, 1:] = v_pe.view(1024, 256, 16)
        model.encoder.pre_encode.out.weight.data.copy_(w3_b.reshape(1024, 256 * 17).cuda())
        pe_new_b, _ = model.encoder.pre_encode(x=p0.transpose(1, 2), lengths=pl0)
        cos_pe_b = torch.nn.functional.cosine_similarity(pe_base[:, :t_min].reshape(-1, 1024), pe_new_b[:, :t_min].reshape(-1, 1024)).mean().item()
        print(f"[STEP 0 PRE_ENCODE ALIGNMENT] cos_sim[:16]={cos_pe_a:.4f} vs cos_sim[1:]={cos_pe_b:.4f}", flush=True)
        if cos_pe_a >= cos_pe_b:
            model.encoder.pre_encode.out.weight.data.copy_(mapped_sd["encoder.pre_encode.out.weight"].cuda())
            print("  -> Keeping [:16] alignment!", flush=True)
        else:
            print("  -> Keeping [1:] alignment!", flush=True)

        e_base, el_base = base_model.encoder(audio_signal=p0, length=pl0)
        e0, el0 = model.encoder(audio_signal=p0, length=pl0)
        t_e = min(e_base.shape[-1], e0.shape[-1])
        cos_enc = torch.nn.functional.cosine_similarity(e_base[:, :, :t_e].transpose(1, 2).reshape(-1, 1024), e0[:, :, :t_e].transpose(1, 2).reshape(-1, 1024)).mean().item()
        c01 = torch.nn.functional.cosine_similarity(e0[0, :, : el0[0]].mean(-1, keepdim=True).T, e0[1, :, : el0[1]].mean(-1, keepdim=True).T).item()
        c01_base = torch.nn.functional.cosine_similarity(e_base[0, :, : el_base[0]].mean(-1, keepdim=True).T, e_base[1, :, : el_base[1]].mean(-1, keepdim=True).T).item()
        print(
            f"[STEP 0 INIT] base_std={e_base[0,:,:el_base[0]].std(-1).mean():.3f} base_cos01={c01_base:.3f} | "
            f"new_std={e0[0,:,:el0[0]].std(-1).mean():.3f} new_cos01={c01:.3f} | cos(base_enc, new_enc)={cos_enc:.4f}",
            flush=True,
        )

    del base_model, base_sd
    torch.cuda.empty_cache()

    # Differential LR: gentle enc_lr on pretrained Conformer, fast head_lr on fresh decoder/joint/ctc!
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

    # Train n_steps with linear 50-step warmup, ALL 13 layers unfrozen, pure FP32 joint!
    model.train()
    t0 = time.time()
    rl_sum, cl_sum, cnt = 0.0, 0.0, 0
    for step in range(1, n_steps + 1):
        try:
            batch = next(it)
        except StopIteration:
            it = iter(dl)
            batch = next(it)
        sig, sig_len, tx, tx_len = [t.cuda() for t in batch]

        w = min(1.0, step / 50.0)
        opt.param_groups[0]["lr"] = enc_lr * w
        opt.param_groups[1]["lr"] = head_lr * w

        opt.zero_grad()
        with torch.amp.autocast("cuda", dtype=torch.bfloat16):
            proc, proc_len = model.preprocessor(input_signal=sig, length=sig_len)
            enc, enc_len = model.encoder(audio_signal=proc, length=proc_len)
            dec, dec_len, _ = model.decoder(targets=tx, target_length=tx_len)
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
        loss = rnnt_l + 0.3 * ctc_l
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 2.0)
        opt.step()

        rl_sum += rnnt_l.item()
        cl_sum += ctc_l.item()
        cnt += 1
        if step % 50 == 0:
            print(
                f"  step {step:3d}/{n_steps} ({time.time()-t0:.0f}s) | rnnt={rl_sum/cnt:.1f} ctc={cl_sum/cnt:.1f} | "
                f"enc_lr={opt.param_groups[0]['lr']:.1e} head_lr={opt.param_groups[1]['lr']:.1e}",
                flush=True,
            )
            rl_sum, cl_sum, cnt = 0.0, 0.0, 0

    # Check encoder health AFTER n_steps AND decode 8 sealed benchmark clips!
    model.eval()
    with torch.no_grad():
        p0, pl0 = model.preprocessor(input_signal=s0, length=sl0)
        e0, el0 = model.encoder(audio_signal=p0, length=pl0)
        c01 = torch.nn.functional.cosine_similarity(e0[0, :, : el0[0]].mean(-1, keepdim=True).T, e0[1, :, : el0[1]].mean(-1, keepdim=True).T).item()
        print(f"\n[STEP {n_steps} HEALTH] enc std_time={e0[0, :, :el0[0]].std(-1).mean():.3f} | cos(utt0,utt1)={c01:.3f}", flush=True)

    manifest = [json.loads(l) for l in Path("/vol/bench/manifest.jsonl").read_text().splitlines() if l.strip()]
    picks = [manifest[0], manifest[5], manifest[100], manifest[200], manifest[350], manifest[500], manifest[650], manifest[750]]
    wavs = [x["wav"] for x in picks]
    model.encoder.set_default_att_context_size([70, 13])
    with open_dict(model.cfg):
        model.cfg.validation_ds = OmegaConf.create({"use_start_end_token": False})
    with torch.inference_mode():
        rnnt_hyps = model.transcribe(wavs, batch_size=8)
        if isinstance(rnnt_hyps, tuple):
            rnnt_hyps = rnnt_hyps[0]
        model.change_decoding_strategy(decoder_type="ctc")
        ctc_hyps = model.transcribe(wavs, batch_size=8)
        if isinstance(ctc_hyps, tuple):
            ctc_hyps = ctc_hyps[0]

    print(f"\n=== SEALED 8-CLIP DECODES AFTER JUST {n_steps} STEPS ===", flush=True)
    for item, rh, ch in zip(picks, rnnt_hyps, ctc_hyps):
        rt = rh.text if hasattr(rh, "text") else str(rh)
        ct = ch.text if hasattr(ch, "text") else str(ch)
        print(f"[{item['split']}] REF : {item['text'][:65]}", flush=True)
        print(f"    RNNT: {repr(rt[:65])}", flush=True)
        print(f"    CTC : {repr(ct[:65])}", flush=True)


@app.local_entrypoint()
def main(n_steps: int = 350, enc_lr: float = 1.5e-4, head_lr: float = 1e-3):
    prove_recipe.remote(n_steps=n_steps, enc_lr=enc_lr, head_lr=head_lr)
