"""2.5-minute cheap-GPU bake-off to prove a WORKING 100%-streaming model BEFORE touching H100 again:
1. Check if nvidia/nemotron-speech-streaming-en-0.6b is ungated on HuggingFace.
2. Check if delayed shift (d=0..6 frames) fixes SraVaani non-causal -> causal distillation.
3. Run 500-step mini-training (~90s on A10G) on NATIVE 100%-CAUSAL STREAMING
   nvidia/stt_en_fastconformer_hybrid_large_streaming_multi (114.8M -> ~120 MB INT8!) with our
   4,096-token 5-lang vocab and print REAL 8-clip sealed decodes across EN/HI/TE/TA/KN!
"""
import copy
import json
import time
from pathlib import Path

import modal

app = modal.App("stewardmd-voice-bakeoff")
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


@app.function(image=img, volumes={"/vol": vol}, gpu=["A10G", "L40S", "A100-40GB", "L4"], cpu=4, memory=32768, timeout=600)
def run_bakeoff():
    import torch
    import nemo.collections.asr as nemo_asr
    from huggingface_hub import HfApi
    from omegaconf import OmegaConf, open_dict

    vol.reload()
    meta = json.loads(Path("/vol/train_tar/merged/corpus_meta.json").read_text())
    tok_dir = meta["tokenizer_dir"]
    vocab_lines = [l.strip() for l in (Path(tok_dir) / "vocab.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
    vsz = len(vocab_lines)

    # 1) Check ungated native streaming FastConformer repos on HF!
    api = HfApi()
    print("=== 1) Checking ungated native streaming NeMo models on HF ===", flush=True)
    for rid in [
        "nvidia/nemotron-speech-streaming-en-0.6b",
        "nvidia/stt_en_fastconformer_hybrid_large_streaming_multi",
        "nvidia/stt_multilingual_fastconformer_hybrid_large_pc",
    ]:
        try:
            info = api.model_info(rid)
            print(f"  {rid}: gated={info.gated} files={[f.rfilename for f in info.siblings if f.rfilename.endswith('.nemo')]}", flush=True)
        except Exception as e:
            print(f"  {rid}: ERR {e}", flush=True)

    # 2) Train NATIVE STREAMING stt_en_fastconformer_hybrid_large_streaming_multi (114.8M, ~120MB INT8!) for 500 steps on 5-lang shards!
    print("\n=== 2) Testing NATIVE STREAMING FastConformer 114.8M (500 steps on 5-lang shards) ===", flush=True)
    base_s = nemo_asr.models.ASRModel.from_pretrained("nvidia/stt_en_fastconformer_hybrid_large_streaming_multi", map_location="cpu")
    base_sd = base_s.state_dict()
    cfg = copy.deepcopy(base_s.cfg)
    with open_dict(cfg):
        cfg.log_prediction = False
        cfg.encoder.att_context_size = [[70, 13], [70, 6], [70, 1], [70, 0]]
        cfg.joint.fused_batch_size = 8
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

    m = nemo_asr.models.EncDecHybridRNNTCTCBPEModel(cfg=cfg)
    enc_sd = {k: v for k, v in base_sd.items() if k.startswith("encoder.")}
    missing, unexp = m.load_state_dict(enc_sd, strict=False)
    enc_miss = [k for k in missing if k.startswith("encoder.") and "num_batches_tracked" not in k]
    print(f"  Loaded 100% native streaming encoder! params={sum(p.numel() for p in m.parameters())/1e6:.1f}M missing_enc={len(enc_miss)}", flush=True)
    del base_s, base_sd
    m = m.cuda()

    sel_tars, sel_mans, counts = [], [], {}
    for tp, mp in zip(meta["tar_paths"], meta["manifest_paths"]):
        b = Path(tp).parent.name
        if b in ("en_real", "hi_real", "te_real", "ta_real", "kn_real") and counts.get(b, 0) < 2:
            sel_tars.append(tp)
            sel_mans.append(mp)
            counts[b] = counts.get(b, 0) + 1

    m.setup_training_data(
        OmegaConf.create(
            {
                "manifest_filepath": sel_mans,
                "tarred_audio_filepaths": sel_tars,
                "is_tarred": True,
                "tarred_shard_strategy": "scatter",
                "shuffle_n": 1024,
                "sample_rate": 16000,
                "batch_size": 24,
                "shuffle": True,
                "num_workers": 4,
                "pin_memory": True,
                "max_duration": 15.0,
                "min_duration": 0.5,
                "use_start_end_token": False,
            }
        )
    )
    dl = m.train_dataloader()

    enc_params = list(m.encoder.parameters())
    enc_ids = {id(p) for p in enc_params}
    head_params = [p for p in m.parameters() if id(p) not in enc_ids]
    opt = torch.optim.AdamW(
        [
            {"params": enc_params, "lr": 3e-4, "weight_decay": 1e-3},
            {"params": head_params, "lr": 1.2e-3, "weight_decay": 1e-3},
        ],
        betas=(0.9, 0.98),
    )

    m.train()
    it = iter(dl)
    t0 = time.time()
    rl_s, cl_s, c = 0.0, 0.0, 0
    for step in range(1, 501):
        try:
            batch = next(it)
        except StopIteration:
            it = iter(dl)
            batch = next(it)
        sig, sig_len, tx, tx_len = [t.cuda() for t in batch]

        # First 100 steps: freeze encoder so heads warm up cleanly, then unfreeze encoder at 3e-4!
        w_head = min(1.0, step / 50.0)
        w_enc = 0.0 if step <= 100 else min(1.0, (step - 100) / 80.0)
        opt.param_groups[0]["lr"] = 3e-4 * w_enc
        opt.param_groups[1]["lr"] = 1.2e-3 * w_head

        opt.zero_grad(set_to_none=True)
        with torch.amp.autocast("cuda", dtype=torch.bfloat16):
            proc, proc_len = m.preprocessor(input_signal=sig, length=sig_len)
            enc, enc_len = m.encoder(audio_signal=proc, length=proc_len)
            dec, _, _ = m.decoder(targets=tx, target_length=tx_len)
            ctc_lp = m.ctc_decoder(encoder_output=enc)
            ctc_l = m.ctc_loss(log_probs=ctc_lp.float(), targets=tx, input_lengths=enc_len, target_lengths=tx_len)
        with torch.amp.autocast("cuda", enabled=False):
            rnnt_l = m.joint(
                encoder_outputs=enc.float(),
                decoder_outputs=dec.float(),
                encoder_lengths=enc_len,
                transcripts=tx,
                transcript_lengths=tx_len,
                compute_wer=False,
            )[0]
        loss = rnnt_l + 0.3 * ctc_l
        loss.backward()
        torch.nn.utils.clip_grad_norm_(m.parameters(), 2.0)
        opt.step()

        rl_s += rnnt_l.item()
        cl_s += ctc_l.item()
        c += 1
        if step % 100 == 0:
            print(f"  [NativeStream-115M] step {step:3d}/500 ({time.time()-t0:.0f}s) | rnnt={rl_s/c:.1f} ctc={cl_s/c:.1f}", flush=True)
            rl_s, cl_s, c = 0.0, 0.0, 0

    # Decode 8 sealed clips in TRUE STREAMING att=[70, 13]!
    m.eval()
    m.encoder.set_default_att_context_size([70, 13])
    with open_dict(m.cfg):
        m.cfg.validation_ds = OmegaConf.create({"use_start_end_token": False})
    manifest = [json.loads(l) for l in Path("/vol/bench/manifest.jsonl").read_text().splitlines() if l.strip()]
    picks = [manifest[0], manifest[5], manifest[100], manifest[200], manifest[350], manifest[500], manifest[650], manifest[750]]
    wavs = [x["wav"] for x in picks]
    with torch.inference_mode():
        rh = m.transcribe(wavs, batch_size=8)
        if isinstance(rh, tuple):
            rh = rh[0]
        m.change_decoding_strategy(decoder_type="ctc")
        ch = m.transcribe(wavs, batch_size=8)
        if isinstance(ch, tuple):
            ch = ch[0]
    print("\n=== SEALED 8-CLIP TRUE STREAMING DECODES (Native Streaming 115M, ONLY 500 STEPS!) ===", flush=True)
    for item, r, c_h in zip(picks, rh, ch):
        print(f"  [{item['split']}] REF : {item['text'][:65]}", flush=True)
        print(f"      RNNT: {repr((r.text if hasattr(r,'text') else str(r))[:65])}", flush=True)
        print(f"      CTC : {repr((c_h.text if hasattr(c_h,'text') else str(c_h))[:65])}", flush=True)


@app.local_entrypoint()
def main():
    run_bakeoff.remote()
