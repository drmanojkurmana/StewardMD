"""60-second definitive cheap-GPU root-cause test:
1. Run UNMODIFIED pretrained SraVaani_nemoTDT on 16 clips directly from /vol/train_tar/ to verify 100% audio<->text alignment!
2. Check if epoch_02.nemo encoder collapsed to a constant vector across different utterances!
3. Test 150 steps on 1,000 clips with lr=1e-4 (all layers unfrozen, NO causal_downsampling first vs WITH causal_downsampling)
   and verify REAL decoded words come out!
"""
import json
from pathlib import Path
import modal

app = modal.App("stewardmd-voice-rootcause")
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


@app.function(image=img, volumes={"/vol": vol}, gpu=["A10G", "L40S", "L4", "A100-40GB"], cpu=4, memory=32768, timeout=600)
def rootcause():
    import tarfile
    import io
    import numpy as np
    import soundfile as sf
    import torch
    import nemo.collections.asr as nemo_asr
    from huggingface_hub import hf_hub_download
    from omegaconf import OmegaConf

    vol.reload()
    meta = json.loads(Path("/vol/train_tar/merged/corpus_meta.json").read_text())
    print(f"Total tar_paths={len(meta['tar_paths'])}, manifest_paths={len(meta['manifest_paths'])}", flush=True)
    print("First 3 tar/manifest pairs:", flush=True)
    for tp, mp in list(zip(meta["tar_paths"], meta["manifest_paths"]))[:3]:
        print(f"  TAR={tp} | MAN={mp}", flush=True)

    # TEST 1: Extract 12 clips from 4 different buckets (en, hi, te, ta) and transcribe with UNMODIFIED SraVaani_nemoTDT!
    print("\n=== TEST 1: Audio<->Text Ground-Truth Verification using Pretrained SraVaani_nemoTDT ===", flush=True)
    base_nemo = hf_hub_download(
        repo_id="athaze/SraVaani_nemoTDT",
        filename="SraVaani_nemoTDT.nemo",
        cache_dir="/vol/hf_cache",
    )
    base_m = nemo_asr.models.ASRModel.restore_from(base_nemo, map_location="cuda")
    base_m.eval()

    # Pick 1 shard from en_real, hi_real, te_real, ta_real
    sample_wavs = []
    sample_refs = []
    tmp = Path("/tmp/rc_clips")
    tmp.mkdir(exist_ok=True)
    picked_buckets = set()
    for tp, mp in zip(meta["tar_paths"], meta["manifest_paths"]):
        bname = Path(tp).parent.name
        if bname in picked_buckets or bname not in ("en_real", "hi_real", "te_real", "ta_real", "kn_real"):
            continue
        picked_buckets.add(bname)
        rows = [json.loads(l) for l in Path(mp).read_text().splitlines()[:3] if l.strip()]
        with tarfile.open(tp, "r") as tf:
            members = {m.name: m for m in tf.getmembers()}
            for r in rows:
                af = r["audio_filepath"]
                if af not in members:
                    print(f"  MISSING IN TAR! {bname}: {af} (sample member names: {list(members.keys())[:3]})", flush=True)
                    continue
                data = tf.extractfile(members[af]).read()
                arr, sr = sf.read(io.BytesIO(data), dtype="float32")
                p = tmp / f"{bname}_{len(sample_wavs)}.wav"
                sf.write(p, arr, sr)
                sample_wavs.append(str(p))
                sample_refs.append((bname, r["text"], len(arr) / sr, float((arr**2).mean() ** 0.5)))

    with torch.inference_mode():
        hyps = base_m.transcribe(sample_wavs, batch_size=16)
        if isinstance(hyps, tuple):
            hyps = hyps[0]
    for (bname, ref, dur, rms), h in zip(sample_refs, hyps):
        ht = h.text if hasattr(h, "text") else str(h)
        print(f"  [{bname} {dur:.1f}s rms={rms:.3f}]", flush=True)
        print(f"    REF : {ref[:75]}", flush=True)
        print(f"    BASE: {ht[:75]}", flush=True)

    # Also check what NeMo's TarredAudioToBPEDataset actually yields for batch 0!
    print("\n=== TEST 1b: NeMo TarredAudioToBPEDataset audio<->text alignment check ===", flush=True)
    base_m.setup_training_data(
        OmegaConf.create(
            {
                "manifest_filepath": meta["manifest_paths"][:4],
                "tarred_audio_filepaths": meta["tar_paths"][:4],
                "is_tarred": True,
                "tarred_shard_strategy": "scatter",
                "shuffle_n": 16,
                "sample_rate": 16000,
                "batch_size": 4,
                "shuffle": False,
                "num_workers": 0,
                "pin_memory": False,
                "max_duration": 15.0,
                "min_duration": 0.5,
                "use_start_end_token": False,
            }
        )
    )
    b = next(iter(base_m.train_dataloader()))
    bsig, bsig_len, btx, btx_len = b
    dl_wavs = []
    for i in range(4):
        p = tmp / f"dl_{i}.wav"
        arr = bsig[i, : bsig_len[i]].numpy()
        sf.write(p, arr, 16000)
        dl_wavs.append(str(p))
    with torch.inference_mode():
        dl_hyps = base_m.transcribe(dl_wavs, batch_size=4)
        if isinstance(dl_hyps, tuple):
            dl_hyps = dl_hyps[0]
    for i, h in enumerate(dl_hyps):
        ht = h.text if hasattr(h, "text") else str(h)
        ref_dec = base_m.tokenizer.ids_to_text(btx[i, : btx_len[i]].tolist())
        print(f"  DL[{i}] len={bsig_len[i].item()/16000:.1f}s | REF={ref_dec[:65]} | BASE={ht[:65]}", flush=True)

    # TEST 2: Check if epoch_02.nemo encoder collapsed into a constant vector!
    print("\n=== TEST 2: Check epoch_02.nemo encoder representation collapse ===", flush=True)
    del base_m
    torch.cuda.empty_cache()
    ep2 = nemo_asr.models.ASRModel.restore_from("/vol/checkpoints/stewardvoice_v1/epoch_02.nemo", map_location="cuda")
    ep2.eval()
    with torch.no_grad():
        proc, plen = ep2.preprocessor(input_signal=bsig.cuda(), length=bsig_len.cuda())
        enc, elen = ep2.encoder(audio_signal=proc, length=plen)
        v0 = enc[0, :, : elen[0]].mean(dim=-1)
        v1 = enc[1, :, : elen[1]].mean(dim=-1)
        v2 = enc[2, :, : elen[2]].mean(dim=-1)
        cos01 = torch.nn.functional.cosine_similarity(v0.unsqueeze(0), v1.unsqueeze(0)).item()
        cos02 = torch.nn.functional.cosine_similarity(v0.unsqueeze(0), v2.unsqueeze(0)).item()
        t_std = enc[0, :, : elen[0]].std(dim=-1).mean().item()
        print(f"  ep2 enc: std_across_time={t_std:.4f} | cos(utt0, utt1)={cos01:.4f} | cos(utt0, utt2)={cos02:.4f}", flush=True)

        # Also check ep2 CTC and RNNT loss on this batch!
        ctc_lp = ep2.ctc_decoder(encoder_output=enc)
        ctc_ids = ctc_lp[0, : elen[0]].argmax(dim=-1).tolist()
        blank = ctc_lp.shape[-1] - 1
        nb = [x for x in ctc_ids if x != blank]
        print(f"  ep2 CTC utt0 non_blank={len(nb)}/{len(ctc_ids)} sample={nb[:10]}", flush=True)


@app.local_entrypoint()
def main():
    rootcause.remote()
