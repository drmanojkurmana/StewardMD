"""Quick 25-second cheap-GPU inspection of /vol/checkpoints/stewardvoice_v1/epoch_01.nemo
to see why training loss dropped to ~80 while eval_on_sealed_809 reported 100.0% WER!
"""
import json
from pathlib import Path
import modal

app = modal.App("stewardmd-voice-inspect")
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


@app.function(image=img, volumes={"/vol": vol}, gpu=["A10G", "L40S", "L4", "A100-40GB"], cpu=4, memory=32768, timeout=300)
def inspect():
    import torch
    import soundfile as sf
    import nemo.collections.asr as nemo_asr
    from omegaconf import OmegaConf

    vol.reload()
    ckpt = "/vol/checkpoints/stewardvoice_v1/epoch_01.nemo"
    print(f"Loading {ckpt}...", flush=True)
    m = nemo_asr.models.ASRModel.restore_from(ckpt, map_location="cuda")
    m.eval()

    manifest = [json.loads(l) for l in Path("/vol/bench/manifest.jsonl").read_text().splitlines() if l.strip()]
    picks = [manifest[0], manifest[5], manifest[100], manifest[200], manifest[350], manifest[500], manifest[650], manifest[750]]
    wavs = [x["wav"] for x in picks]

    # 1) Default RNNT transcribe
    print("\n=== 1) Default RNNT model.transcribe (att=[70,13]) ===", flush=True)
    m.encoder.set_default_att_context_size([70, 13])
    r1 = m.transcribe(wavs, batch_size=8)
    if isinstance(r1, tuple):
        r1 = r1[0]

    # 2) RNNT greedy_batch with loop_labels=False, use_cuda_graph_decoder=False
    print("\n=== 2) RNNT greedy (loop_labels=False, no cuda graph) ===", flush=True)
    m.change_decoding_strategy(
        decoding_cfg=OmegaConf.create(
            {"strategy": "greedy", "model_type": "rnnt", "greedy": {"max_symbols": 10, "loop_labels": False, "use_cuda_graph_decoder": False}}
        ),
        decoder_type="rnnt",
    )
    r2 = m.transcribe(wavs, batch_size=8)
    if isinstance(r2, tuple):
        r2 = r2[0]

    # 3) CTC greedy
    print("\n=== 3) CTC transcribe ===", flush=True)
    m.change_decoding_strategy(decoder_type="ctc")
    r3 = m.transcribe(wavs, batch_size=8)
    if isinstance(r3, tuple):
        r3 = r3[0]

    # 4) Manual CTC argmax & RNNT first-step logits inspection on clip 0 & clip 3 (hi_fleurs)
    print("\n=== 4) Per-clip comparison ===", flush=True)
    for item, h1, h2, h3 in zip(picks, r1, r2, r3):
        t1 = h1.text if hasattr(h1, "text") else str(h1)
        t2 = h2.text if hasattr(h2, "text") else str(h2)
        t3 = h3.text if hasattr(h3, "text") else str(h3)
        print(f"[{item['split']}] REF : {item['text'][:70]}", flush=True)
        print(f"    RNNT-def: {repr(t1[:70])}", flush=True)
        print(f"    RNNT-sim: {repr(t2[:70])}", flush=True)
        print(f"    CTC     : {repr(t3[:70])}", flush=True)

    # 5) Check raw encoder / joint / ctc logit distribution on clip 3 (hi_fleurs) in BOTH eval() and train() mode,
    # AND on a real training batch from /vol/train_tar/!
    wav, sr = sf.read(picks[3]["wav"], dtype="float32")
    sig = torch.tensor(wav).unsqueeze(0).cuda()
    sig_len = torch.tensor([len(wav)], dtype=torch.long).cuda()
    print(f"\n[AUDIO CHECK bench clip3] sr={sr} shape={wav.shape} min={wav.min():.4f} max={wav.max():.4f} rms={(wav**2).mean()**0.5:.4f}", flush=True)

    for mode_name, is_train in (("EVAL_MODE", False), ("TRAIN_MODE", True)):
        m.train(is_train)
        with torch.no_grad():
            proc, proc_len = m.preprocessor(input_signal=sig, length=sig_len)
            enc, enc_len = m.encoder(audio_signal=proc, length=proc_len)
            ctc_lp = m.ctc_decoder(encoder_output=enc)
            ctc_ids = ctc_lp[0].argmax(dim=-1).tolist()
            blank = ctc_lp.shape[-1] - 1
            nb = [i for i in ctc_ids if i != blank]
            collapsed = [k for k, _ in __import__("itertools").groupby(ctc_ids) if k != blank]
            print(
                f"  [{mode_name} bench clip3] enc_std={enc.std():.3f} max={enc.max():.2f} | "
                f"CTC non_blank={len(nb)}/{len(ctc_ids)} | decoded={repr(m.tokenizer.ids_to_text(collapsed)[:80])}",
                flush=True,
            )

    # Also test a real training batch from /vol/train_tar/!
    meta = json.loads(Path("/vol/train_tar/merged/corpus_meta.json").read_text())
    m.setup_training_data(
        OmegaConf.create(
            {
                "manifest_filepath": meta["manifest_paths"][:4],
                "tarred_audio_filepaths": meta["tar_paths"][:4],
                "is_tarred": True,
                "tarred_shard_strategy": "scatter",
                "shuffle_n": 32,
                "sample_rate": 16000,
                "batch_size": 8,
                "shuffle": False,
                "num_workers": 0,
                "pin_memory": False,
                "max_duration": 15.0,
                "min_duration": 0.5,
                "use_start_end_token": False,
            }
        )
    )
    batch = next(iter(m.train_dataloader()))
    bsig, bsig_len, btx, btx_len = [t.cuda() for t in batch]
    print(f"\n[AUDIO CHECK train batch0] min={bsig[0].min():.4f} max={bsig[0].max():.4f} rms={(bsig[0]**2).mean()**0.5:.4f}", flush=True)
    for k in range(3):
        print(f"  train[{k}] REF: {m.tokenizer.ids_to_text(btx[k][:btx_len[k]].tolist())[:75]}", flush=True)
    for mode_name, is_train in (("EVAL_MODE", False), ("TRAIN_MODE", True)):
        m.train(is_train)
        with torch.no_grad():
            proc, proc_len = m.preprocessor(input_signal=bsig, length=bsig_len)
            enc, enc_len = m.encoder(audio_signal=proc, length=proc_len)
            dec_out, _, _ = m.decoder(targets=btx, target_length=btx_len)
            rnnt_l = m.joint(encoder_outputs=enc.float(), decoder_outputs=dec_out.float(), encoder_lengths=enc_len, transcripts=btx, transcript_lengths=btx_len, compute_wer=False)[0].item()
            ctc_lp = m.ctc_decoder(encoder_output=enc)
            ctc_l = m.ctc_loss(log_probs=ctc_lp, targets=btx, input_lengths=enc_len, target_lengths=btx_len).item()
            blank = ctc_lp.shape[-1] - 1
            print(f"  [{mode_name} train_batch] rnnt_loss={rnnt_l:.2f} ctc_loss={ctc_l:.2f} enc_std={enc.std():.3f}", flush=True)
            for k in range(3):
                cids = ctc_lp[k, : enc_len[k]].argmax(dim=-1).tolist()
                col = [x for x, _ in __import__("itertools").groupby(cids) if x != blank]
                print(f"    CTC[{k}]: {repr(m.tokenizer.ids_to_text(col)[:75])}", flush=True)


@app.local_entrypoint()
def main():
    inspect.remote()
