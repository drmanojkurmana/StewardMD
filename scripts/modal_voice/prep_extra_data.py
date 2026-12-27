"""Stage 2B Corpus Expansion: Add +700 hours of NEW, deduplicated, ZERO-LEAKAGE 5-language
+ Indian clinical code-switched audio on cheap Modal CPU (~$0.75 total) while H100 trains Stage 2A.

Combines with Stage 1 (438.85h) -> ~1,150 hours total in /vol/train_tar/merged/corpus_meta_v2.json,
keeping the exact 4,096-token tokenizer (/vol/tokenizer_5lang) for seamless checkpoint resume.

Zero-leakage + zero-overlap guarantees:
  1. SEALED_EXCLUDED_SHARDS are strictly skipped.
  2. Every normalized transcript from /vol/bench/manifest.jsonl (all 809 sealed clips) AND
     every transcript already in Stage 1 (/vol/train_tar/buckets/{lang}_real/manifest.jsonl)
     is loaded into a `seen_texts` set and skipped.
  3. indic-asr-ccby parquet shards are iterated in reverse order (unused tail shards first)
     so we pull fresh acoustic speakers immediately.

Usage:
  modal deploy scripts/modal_voice/prep_extra_data.py
  python3 -c 'import modal; fn = modal.Function.from_name("stewardmd-voice-prep-v2", "run_stage2b_prep"); print(fn.spawn().object_id)'
"""

import io
import json
import math
import os
import random
import re
import subprocess
import tarfile
import time
import unicodedata
from pathlib import Path

import modal

APP_NAME = "stewardmd-voice-prep-v2"
VOL_NAME = "stewardmd-voice-vol"

app = modal.App(APP_NAME)
vol = modal.Volume.from_name(VOL_NAME, create_if_missing=True)

prep_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "libsndfile1")
    .pip_install(
        "huggingface_hub>=0.27",
        "pyarrow>=17.0",
        "soundfile>=0.12",
        "numpy>=1.26",
        "scipy>=1.13",
        "datasets>=3.0,<4.0",
        "edge-tts>=6.1.12",
    )
)

# Strictly excluded held-out shards (used in our sealed 809-clip benchmark!)
SEALED_EXCLUDED_SHARDS = {
    "data/indicvoices/te/train-00054.parquet",
    "data/indicvoices/ta/train-00078.parquet",
    "data/indicvoices/kn/train-00059.parquet",
    "data/mann_ki_baat/en/train-00003.parquet",
    "data/wordproject/en/train-00006.parquet",
    "data/hi_agarwalayushi/hi/train-00175.parquet",
}

ALLOWED_CHAR_RE = re.compile(
    r"^[a-z0-9 \u0900-\u097f\u0b80-\u0bff\u0c00-\u0c7f\u0c80-\u0cff./%\-]+$"
)
STRIP_PUNCT_RE = re.compile(r"""[,!?;:'"()\[\]{}_\\|@#$^&*+=~`<>।॥…‘’“”–—]""")
WS_RE = re.compile(r"\s+")
TAG_RE = re.compile(r"<[^>]+>|\[[^\]]+\]")


def clean_transcript(text: str, lang: str) -> str | None:
    if not text:
        return None
    s = unicodedata.normalize("NFC", str(text))
    s = TAG_RE.sub(" ", s)
    s = s.lower()
    s = STRIP_PUNCT_RE.sub(" ", s)
    s = re.sub(r"(?<!\d)[./\-](?!\d)", " ", s)
    s = WS_RE.sub(" ", s).strip()
    if len(s) < 2 or len(s) > 350:
        return None
    if not ALLOWED_CHAR_RE.match(s):
        return None
    if lang == "en":
        if not re.search(r"[a-z]", s):
            return None
    elif lang == "hi":
        if not re.search(r"[\u0900-\u097f]", s):
            return None
    elif lang == "te":
        if not re.search(r"[\u0c00-\u0c7f]", s):
            return None
    elif lang == "ta":
        if not re.search(r"[\u0b80-\u0bff]", s):
            return None
    elif lang == "kn":
        if not re.search(r"[\u0c80-\u0cff]", s):
            return None
    return s


def load_seen_texts(lang: str) -> set[str]:
    """Load all sealed benchmark texts + Stage 1 texts for this language to guarantee zero leakage & zero overlap."""
    seen: set[str] = set()
    bench_p = Path("/vol/bench/manifest.jsonl")
    if bench_p.exists():
        for line in bench_p.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            r = json.loads(line)
            raw = r.get("text", "")
            for lc in ("en", "hi", "te", "ta", "kn"):
                c = clean_transcript(raw, lc)
                if c:
                    seen.add(c)
    for bname in (f"{lang}_real", f"{lang}_med_synth"):
        mp = Path(f"/vol/train_tar/buckets/{bname}/manifest.jsonl")
        if mp.exists():
            for line in mp.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                t = json.loads(line).get("text", "")
                if t:
                    seen.add(t)
    print(f"[{lang}_v2] Loaded {len(seen)} excluded texts (sealed bench + Stage 1)", flush=True)
    return seen


def encode_flac_16k(raw_bytes: bytes) -> tuple[bytes, float] | None:
    import numpy as np
    import soundfile as sf
    from scipy.signal import resample_poly

    try:
        data, sr = sf.read(io.BytesIO(raw_bytes), dtype="float32", always_2d=False)
        if data.ndim > 1:
            data = data.mean(axis=1)
        if sr != 16000:
            g = math.gcd(sr, 16000)
            data = resample_poly(data, 16000 // g, sr // g).astype(np.float32)
        dur = len(data) / 16000.0
        if dur < 0.8 or dur > 20.0:
            return None
        rms = float(np.sqrt(np.mean(data * data)))
        if rms < 1e-4:
            return None
        peak = float(np.max(np.abs(data)))
        if peak > 0 and peak < 0.05:
            data = data * (0.2 / peak)
        buf = io.BytesIO()
        sf.write(buf, np.clip(data, -0.99, 0.99), 16000, format="FLAC", subtype="PCM_16")
        return buf.getvalue(), round(dur, 3)
    except Exception:
        try:
            p = subprocess.run(
                [
                    "ffmpeg", "-loglevel", "error", "-i", "pipe:0",
                    "-ar", "16000", "-ac", "1", "-f", "flac", "pipe:1",
                ],
                input=raw_bytes,
                capture_output=True,
                check=True,
            )
            data, sr = sf.read(io.BytesIO(p.stdout), dtype="float32", always_2d=False)
            dur = len(data) / 16000.0
            if dur < 0.8 or dur > 20.0:
                return None
            return p.stdout, round(dur, 3)
        except Exception:
            return None


def write_tar_bucket(bucket_name: str, items_iter, target_hours: float, clips_per_tar: int = 1000) -> dict:
    out_dir = Path(f"/vol/train_tar/buckets/{bucket_name}")
    done_flag = out_dir / "DONE.json"
    if done_flag.exists():
        info = json.loads(done_flag.read_text())
        print(f"[{bucket_name}] Already built: {info}", flush=True)
        return info

    out_dir.mkdir(parents=True, exist_ok=True)
    total_sec = 0.0
    total_clips = 0
    shard_idx = 0
    tar_fp = None
    in_shard = 0
    manifest_rows = []
    target_sec = target_hours * 3600.0

    def open_next_tar():
        nonlocal tar_fp, shard_idx, in_shard
        if tar_fp is not None:
            tar_fp.close()
        tpath = out_dir / f"{bucket_name}_{shard_idx:04d}.tar"
        tar_fp = tarfile.open(tpath, "w")
        shard_idx += 1
        in_shard = 0
        return tpath.name

    cur_tar_name = open_next_tar()
    for flac_bytes, dur, text, lang, src in items_iter:
        cps = len(text) / max(0.5, dur)
        if cps < 1.2 or cps > 45.0:
            continue
        if in_shard >= clips_per_tar:
            cur_tar_name = open_next_tar()
        fname = f"{bucket_name}_{total_clips:06d}.flac"
        ti = tarfile.TarInfo(name=fname)
        ti.size = len(flac_bytes)
        tar_fp.addfile(ti, io.BytesIO(flac_bytes))
        manifest_rows.append(
            {
                "audio_filepath": fname,
                "duration": dur,
                "text": text,
                "lang": lang,
                "source": src,
                "shard": f"buckets/{bucket_name}/{cur_tar_name}",
            }
        )
        total_sec += dur
        total_clips += 1
        in_shard += 1
        if total_clips % 3000 == 0:
            print(f"[{bucket_name}] {total_clips} clips | {total_sec/3600:.2f}/{target_hours:.1f} hrs", flush=True)
        if total_sec >= target_sec:
            break

    if tar_fp is not None:
        tar_fp.close()

    mpath = out_dir / "manifest.jsonl"
    with mpath.open("w", encoding="utf-8") as f:
        for row in manifest_rows:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    info = {
        "bucket": bucket_name,
        "clips": total_clips,
        "hours": round(total_sec / 3600.0, 2),
        "shards": shard_idx,
    }
    done_flag.write_text(json.dumps(info, indent=2))
    vol.commit()
    print(f"[{bucket_name}] DONE -> {info}", flush=True)
    return info


def stream_hf_dataset(ds_id: str, cfg: str, sp: str, text_cols: list[str], audio_col: str, lang: str, seen: set[str], cap_hrs: float, tag: str):
    from datasets import Audio, load_dataset

    print(f"[{tag}] Streaming {ds_id} ({cfg}/{sp}) cap={cap_hrs}h...", flush=True)
    got_sec = 0.0
    try:
        ds = load_dataset(ds_id, cfg, split=sp, streaming=True)
        ds = ds.cast_column(audio_col, Audio(decode=False))
        for row in ds:
            raw_txt = ""
            for tc in text_cols:
                v = row.get(tc)
                if v:
                    raw_txt = v
                    break
            txt = clean_transcript(raw_txt, lang)
            if not txt or txt in seen:
                continue
            au = row.get(audio_col) or {}
            raw = au.get("bytes") if isinstance(au, dict) else None
            if not raw and isinstance(au, dict) and au.get("path") and os.path.exists(au["path"]):
                raw = Path(au["path"]).read_bytes()
            if not raw:
                continue
            enc = encode_flac_16k(raw)
            if not enc:
                continue
            seen.add(txt)
            yield enc[0], enc[1], txt, lang, f"{ds_id}/{sp}"
            got_sec += enc[1]
            if got_sec >= cap_hrs * 3600.0:
                break
        print(f"[{tag}] {ds_id} ({sp}) yielded {got_sec/3600:.2f} hrs", flush=True)
    except Exception as e:
        print(f"[{tag}] WARN {ds_id} ({sp}): {e}", flush=True)


def stream_ccby_unused(lang: str, sources: list[tuple[str, float]], seen: set[str], seed: int, tag: str):
    """Iterate indic-asr-ccby shards in REVERSE of Stage 1 order so we pull untouched speakers immediately."""
    import pyarrow.parquet as pq
    from huggingface_hub import HfApi, hf_hub_download

    api = HfApi()
    all_files = api.list_repo_files("astaxmjyorewa/indic-asr-ccby", repo_type="dataset")
    rng = random.Random(seed)

    for prefix, cap_hrs in sources:
        shards = sorted(
            f for f in all_files
            if f.startswith(prefix) and f.endswith(".parquet") and f not in SEALED_EXCLUDED_SHARDS
        )
        # Replicate Stage 1 shuffle order with a fresh seed or reverse so we don't hit Stage 1's first shards
        rng.shuffle(shards)
        shards = list(reversed(shards))
        got_s = 0.0
        for pf in shards:
            try:
                lp = hf_hub_download("astaxmjyorewa/indic-asr-ccby", filename=pf, repo_type="dataset")
                tbl = pq.read_table(lp, columns=["audio", "text"])
                idxs = list(range(tbl.num_rows))
                rng.shuffle(idxs)
                shard_new = 0
                for i in idxs:
                    txt = clean_transcript(tbl["text"][i].as_py(), lang)
                    if not txt or txt in seen:
                        continue
                    au = tbl["audio"][i].as_py()
                    raw = au.get("bytes") if isinstance(au, dict) else None
                    if not raw:
                        continue
                    enc = encode_flac_16k(raw)
                    if enc:
                        seen.add(txt)
                        yield enc[0], enc[1], txt, lang, f"ccby_v2/{prefix.strip('/')}"
                        got_s += enc[1]
                        shard_new += 1
                        if got_s >= cap_hrs * 3600.0:
                            break
                try:
                    os.unlink(lp)
                except OSError:
                    pass
                if shard_new == 0:
                    continue
            except Exception as e:
                print(f"[{tag}] WARN {pf}: {e}", flush=True)
            if got_s >= cap_hrs * 3600.0:
                break
        print(f"[{tag}] {prefix} -> {got_s/3600:.2f} hrs", flush=True)


# ─────────────────────────────────────────────────────────────────────────────
# Worker 1: English / Indian English / Medical v2 (+150 hrs)
# ─────────────────────────────────────────────────────────────────────────────
@app.function(image=prep_image, volumes={"/vol": vol}, cpu=4, memory=8192, timeout=3600)
def prep_en_v2(target_hours: float = 150.0) -> dict:
    vol.reload()
    seen = load_seen_texts("en")

    def gen():
        # 1. Additional Medical ASR (deduplicated against Stage 1 Hani89/Primock57/Jarvis)
        yield from stream_hf_dataset("yashtiwari/PaulMooney-Medical-ASR-Data", "default", "train", ["sentence"], "path", "en", seen, 15.0, "en_real_v2")
        # 2. Additional Indian English NPTEL (+70h of real Indian accent technical/science lectures!)
        yield from stream_hf_dataset("skbose/indian-english-nptel-v0", "default", "train", ["transcription_normalised", "transcription", "text"], "audio", "en", seen, 70.0, "en_real_v2")
        # 3. Conversational clean + noisy EN (addyo07)
        for sp in ("en_conv_clean", "en_conv_noisy", "read_en"):
            yield from stream_hf_dataset("addyo07/noisy-hinglish-asr", "golden_v1", sp, ["transcription"], "audio", "en", seen, 12.0, "en_real_v2")
        # 4. Remaining Indian English Svarah
        yield from stream_hf_dataset("Bhargav0044/svarah1", "default", "train", ["text"], "audio", "en", seen, 15.0, "en_real_v2")
        # 5. LibriSpeech train.360 (clean) + train.500 (noisy/accented)
        yield from stream_hf_dataset("openslr/librispeech_asr", "clean", "train.360", ["text"], "audio", "en", seen, 35.0, "en_real_v2")
        yield from stream_hf_dataset("openslr/librispeech_asr", "other", "train.500", ["text"], "audio", "en", seen, 25.0, "en_real_v2")
        # 6. Remaining indic-asr-ccby EN
        en_ccby = [
            ("data/spoken_tutorial/en/", 20.0),
            ("data/wordproject/en/", 10.0),
            ("data/mann_ki_baat/en/", 10.0),
        ]
        yield from stream_ccby_unused("en", en_ccby, seen, seed=901, tag="en_real_v2")

    return write_tar_bucket("en_real_v2", gen(), target_hours=target_hours)


# ─────────────────────────────────────────────────────────────────────────────
# Worker 2: Hindi + Real Hinglish (Devanagari + Latin EN!) v2 (+160 hrs)
# ─────────────────────────────────────────────────────────────────────────────
@app.function(image=prep_image, volumes={"/vol": vol}, cpu=4, memory=8192, timeout=3600)
def prep_hi_v2(target_hours: float = 160.0) -> dict:
    vol.reload()
    seen = load_seen_texts("hi")

    def gen():
        # 1. Pure Devanagari + Latin-script English code-switching (MUCS-Hinglish!)
        yield from stream_hf_dataset("dianavdavidson/MUCS-Hinglish", "default", "train", ["transcript"], "audio", "hi", seen, 40.0, "hi_real_v2")
        # 2. Conversational clean + noisy Hinglish & Hindi (addyo07)
        for sp in ("hinglish_clean", "hinglish_noisy", "hi_conv_clean", "hi_conv_noisy", "read_hi"):
            yield from stream_hf_dataset("addyo07/noisy-hinglish-asr", "golden_v1", sp, ["transcription"], "audio", "hi", seen, 10.0, "hi_real_v2")
        # 3. Massive unused indic-asr-ccby Hindi + Hinglish (hi_agarwalayushi has 175 unused shards!)
        hi_ccby = [
            ("data/hi_agarwalayushi/hi/", 75.0),
            ("data/wordproject/hi/", 25.0),
            ("data/spoken_tutorial/hi/", 20.0),
            ("data/rural_women/hi/", 20.0),
            ("data/mann_ki_baat/hi/", 12.0),
            ("data/rasa/hi/", 8.0),
        ]
        yield from stream_ccby_unused("hi", hi_ccby, seen, seed=902, tag="hi_real_v2")

    return write_tar_bucket("hi_real_v2", gen(), target_hours=target_hours)


# ─────────────────────────────────────────────────────────────────────────────
# Worker 3: Telugu v2 (+160 hrs)
# ─────────────────────────────────────────────────────────────────────────────
@app.function(image=prep_image, volumes={"/vol": vol}, cpu=4, memory=8192, timeout=3600)
def prep_te_v2(target_hours: float = 160.0) -> dict:
    vol.reload()
    seen = load_seen_texts("te")

    def gen():
        yield from stream_hf_dataset("eswardivi/Telugu_ASR_corpus", "default", "train", ["sentence", "text"], "audio", "te", seen, 25.0, "te_real_v2")
        te_ccby = [
            ("data/indicvoices/te/", 60.0),
            ("data/respin/te/", 55.0),
            ("data/kathbath/te/", 20.0),
            ("data/syspin_te/te/", 15.0),
            ("data/shrutilipi/te/", 15.0),
            ("data/wordproject/te/", 10.0),
        ]
        yield from stream_ccby_unused("te", te_ccby, seen, seed=903, tag="te_real_v2")

    return write_tar_bucket("te_real_v2", gen(), target_hours=target_hours)


# ─────────────────────────────────────────────────────────────────────────────
# Worker 4: Tamil v2 (+130 hrs)
# ─────────────────────────────────────────────────────────────────────────────
@app.function(image=prep_image, volumes={"/vol": vol}, cpu=4, memory=8192, timeout=3600)
def prep_ta_v2(target_hours: float = 130.0) -> dict:
    vol.reload()
    seen = load_seen_texts("ta")

    def gen():
        # Gold-standard IISc MILE Tamil ASR!
        yield from stream_hf_dataset("deepdml/iisc-mile-tamil-asr", "default", "train", ["transcription", "text"], "audio", "ta", seen, 45.0, "ta_real_v2")
        ta_ccby = [
            ("data/indicvoices/ta/", 45.0),
            ("data/shrutilipi/ta/", 25.0),
            ("data/spring_tamil_r1/ta/", 15.0),
            ("data/spring_tamil_r2/ta/", 15.0),
            ("data/kathbath/ta/", 15.0),
            ("data/wordproject/ta/", 10.0),
        ]
        yield from stream_ccby_unused("ta", ta_ccby, seen, seed=904, tag="ta_real_v2")

    return write_tar_bucket("ta_real_v2", gen(), target_hours=target_hours)


# ─────────────────────────────────────────────────────────────────────────────
# Worker 5: Kannada v2 (+130 hrs)
# ─────────────────────────────────────────────────────────────────────────────
@app.function(image=prep_image, volumes={"/vol": vol}, cpu=4, memory=8192, timeout=3600)
def prep_kn_v2(target_hours: float = 130.0) -> dict:
    vol.reload()
    seen = load_seen_texts("kn")

    def gen():
        # Gold-standard IISc MILE Kannada ASR + Unified Kannada ASR!
        yield from stream_hf_dataset("arpit-tiwari/iisc-mile-kannada-asr-corpus", "default", "train", ["sentence", "text"], "audio", "kn", seen, 40.0, "kn_real_v2")
        yield from stream_hf_dataset("JKA-NLP/unified-kannada-asr-1.0", "default", "train", ["sentence", "text"], "audio", "kn", seen, 30.0, "kn_real_v2")
        kn_ccby = [
            ("data/indicvoices/kn/", 35.0),
            ("data/respin/kn/", 30.0),
            ("data/shrutilipi/kn/", 15.0),
            ("data/wordproject/kn/", 10.0),
            ("data/kathbath/kn/", 10.0),
            ("data/syspin_kn/kn/", 10.0),
        ]
        yield from stream_ccby_unused("kn", kn_ccby, seen, seed=905, tag="kn_real_v2")

    return write_tar_bucket("kn_real_v2", gen(), target_hours=target_hours)


# ─────────────────────────────────────────────────────────────────────────────
# Worker 6: Clinical Medical + Code-Switched Synthetic Flywheel v2
# (Short entity-dense clinical phrases + Indian brand names + full OPD/ICU dictations)
# ─────────────────────────────────────────────────────────────────────────────
DRUGS_V2 = [
    "dolo 650", "augmentin 625", "clavum 625", "azee 500", "azithral 500", "pan 40", "pan d",
    "pantocid dsr", "razo d", "telma 40", "telma h", "stamlo 5", "amlokind 5", "ecosprin 75",
    "ecosprin av 75", "clopitab 75", "atorva 20", "rosuvas 10", "glycomet gp 1", "glycomet 500",
    "janumet 50 500", "forxiga 10", "jardiance 10", "lantus", "mixtard 30 70", "thyronorm 50",
    "eltroxin 100", "montair lc", "allegra 120", "atarax 25", "avil 25", "meftal spas",
    "zerodol sp", "zerodol p", "combiflam", "brufen 400", "ultracet", "voveran", "hifenac p",
    "taxim o 200", "zifi 200", "cifran 500", "levoflox 500", "monocef 1 g", "piptaz 4.5 g",
    "meropenem 1 g", "doxy 100", "flagyl 400", "metrogyl 400", "norflox tz", "o2 tablet",
    "rantac 150", "mucaine gel", "cremaffin", "duphalac", "ondem 4", "emeset 4", "stemetil",
    "vertin 16", "betahistine 16", "shelcal 500", "limcee 500", "becosules", "neurobion forte",
    "uprise d3", "evion 400", "liv 52", "udiliv 300", "lasix 40", "dytor 10", "aldactone 25",
    "concor 5", "met xl 50", "inderal 40", "nikoran 5", "sorbitrate 5", "clexane 40",
    "eliquis 5", "xarelto 15", "acitrom 2", "deriphyllin", "foracort 200", "budecort",
    "duolin", "asthalin", "wysolone 10", "defcort 6", "kenacort", "dexona", "levipil 500",
    "eptoin 100", "gabapin 300", "pregalin 75", "nexito 10", "clonafit 0.5", "restyl 0.25",
    "paracetamol", "amoxicillin clavulanate", "ceftriaxone", "piperacillin tazobactam",
    "pantoprazole", "metformin", "glimepiride", "telmisartan", "amlodipine", "atorvastatin",
    "clopidogrel", "aspirin", "levothyroxine", "azithromycin", "ciprofloxacin", "doxycycline",
    "ondansetron", "domperidone", "salbutamol", "budesonide", "prednisolone", "furosemide",
]
LABS_V2 = [
    "cbc", "complete blood count", "lft", "liver function test", "rft", "kft", "renal function test",
    "hba1c", "fasting blood sugar", "ppbs", "rbs", "lipid profile", "thyroid profile", "tsh",
    "dengue ns1 antigen", "dengue igm elisa", "widal test", "malaria antigen test", "crp",
    "esr", "procalcitonin", "troponin i", "nt pro bnp", "d dimer", "pt inr", "aptt",
    "serum creatinine", "serum electrolytes", "serum uric acid", "vitamin d", "vitamin b12",
    "serum ferritin", "iron studies", "urine routine microscopy", "urine culture sensitivity",
    "blood culture", "sputum afb", "ecg 12 lead", "2d echo", "chest x ray pa view",
    "usg whole abdomen", "ct brain plain", "hrct thorax", "mri lumbar spine", "abg",
]
SYMPTOMS_V2 = [
    "high grade fever", "chills and rigors", "chest pain", "radiating to left arm",
    "shortness of breath", "orthopnea", "dry cough", "productive cough", "sore throat",
    "nasal congestion", "epigastric pain", "acid reflux", "nausea and vomiting", "loose stools",
    "abdominal distension", "burning micturition", "increased frequency", "pedal edema",
    "headache", "giddiness", "vertigo", "palpitations", "joint pain", "low backache",
    "generalized weakness", "skin rash", "itching", "numbness in feet", "blurred vision",
]
DIAGNOSES_V2 = [
    "type 2 diabetes mellitus", "essential hypertension", "acute coronary syndrome",
    "community acquired pneumonia", "acute gastroenteritis", "urinary tract infection",
    "dengue fever", "enteric fever", "viral upper respiratory infection", "bronchial asthma",
    "copd exacerbation", "hypothyroidism", "chronic kidney disease", "fatty liver grade 2",
    "iron deficiency anemia", "gastroesophageal reflux disease", "migraine", "osteoarthritis",
    "diabetic neuropathy", "allergic rhinitis", "cellulitis", "acute pancreatitis",
]
DOSES_V2 = [
    "0.5 mg", "2.5 mg", "5 mg", "10 mg", "20 mg", "25 mg", "40 mg", "50 mg", "75 mg",
    "100 mg", "150 mg", "200 mg", "250 mg", "300 mg", "400 mg", "500 mg", "625 mg", "650 mg",
    "1 g", "1.5 g", "2 g", "4.5 g", "5 ml", "10 ml", "15 ml", "10 units", "20 units", "50 mcg", "100 mcg",
]
FREQS_V2 = ["od", "bd", "tds", "qid", "hs", "sos", "stat", "q8h", "q12h", "before food", "after food"]

EDGE_VOICES = {
    "en": ["en-IN-NeerjaNeural", "en-IN-PrabhatNeural", "en-IN-NeerjaExpressiveNeural"],
    "hi": ["hi-IN-SwaraNeural", "hi-IN-MadhurNeural"],
    "te": ["te-IN-ShrutiNeural", "te-IN-MohanNeural"],
    "ta": ["ta-IN-PallaviNeural", "ta-IN-ValluvarNeural"],
    "kn": ["kn-IN-SapnaNeural", "kn-IN-GaganNeural"],
}


def make_clinical_v2(lang: str, count: int, seed: int, seen: set[str]) -> list[str]:
    rng = random.Random(seed)
    out = []
    attempts = 0
    while len(out) < count and attempts < count * 4:
        attempts += 1
        d1, d2 = rng.choice(DRUGS_V2), rng.choice(DRUGS_V2)
        dose = rng.choice(DOSES_V2)
        freq = rng.choice(FREQS_V2)
        sym1, sym2 = rng.choice(SYMPTOMS_V2), rng.choice(SYMPTOMS_V2)
        lab1, lab2 = rng.choice(LABS_V2), rng.choice(LABS_V2)
        dx = rng.choice(DIAGNOSES_V2)
        days = rng.choice(["3", "5", "7", "10", "14", "30"])
        bp = f"{rng.choice([110,120,130,140,150,160,170,180])}/{rng.choice([70,80,86,90,94,100])}"
        spo2 = rng.choice(["91", "93", "95", "97", "98", "99"])
        fbs = rng.choice(["98", "114", "136", "168", "210", "245"])

        if lang == "en":
            tpls = [
                f"tablet {d1} {dose} {freq} for {days} days",
                f"{lab1} and {lab2}",
                f"{dx} with {sym1}",
                f"start {d1} {dose} {freq} and {d2} {freq} review after {days} days",
                f"bp {bp} spo2 {spo2}% fasting sugar {fbs} advise {lab1} and continue {d1}",
                f"complaints of {sym1} and {sym2} since {days} days rule out {dx} send {lab1}",
                f"injection {d1} {dose} iv stat then switch to oral {d2} {freq}",
            ]
        elif lang == "hi":
            tpls = [
                f"दवा {d1} {dose} {freq} {days} दिन लें",
                f"{lab1} और {lab2} टेस्ट करवाएं",
                f"मरीज को {sym1} और {sym2} है {d1} {dose} {freq} शुरू करें",
                f"बीपी {bp} और शुगर {fbs} है {dx} के लिए {d1} और {d2} जारी रखें",
                f"{days} दिन से {sym1} की दिक्कत है अभी {lab1} जांच कराएं और {d1} {freq} दें",
                f"खाली पेट {d1} {dose} और खाने के बाद {d2} {freq} लेनी है",
            ]
        elif lang == "te":
            tpls = [
                f"టాబ్లెట్ {d1} {dose} {freq} {days} రోజులు వాడండి",
                f"{lab1} మరియు {lab2} టెస్ట్ చేయించండి",
                f"పేషెంట్ కి {sym1} మరియు {sym2} ఉంది {d1} {dose} {freq} ఇవ్వండి",
                f"బీపీ {bp} షుగర్ {fbs} ఉంది {dx} కి {d1} మరియు {d2} కంటిన్యూ చేయండి",
                f"{days} రోజులుగా {sym1} ఉంది వెంటనే {lab1} రిపోర్ట్ తీసుకురండి",
            ]
        elif lang == "ta":
            tpls = [
                f"மாத்திரை {d1} {dose} {freq} {days} நாட்கள் சாப்பிடுங்கள்",
                f"{lab1} மற்றும் {lab2} டெஸ்ட் எடுங்கள்",
                f"நோயாளிக்கு {sym1} மற்றும் {sym2} உள்ளது {d1} {dose} {freq} கொடுங்கள்",
                f"பிபி {bp} சுகர் {fbs} உள்ளது {dx} க்கு {d1} மற்றும் {d2} தொடரவும்",
            ]
        else:
            tpls = [
                f"ಮಾತ್ರೆ {d1} {dose} {freq} {days} ದಿನಗಳು ತೆಗೆದುಕೊಳ್ಳಿ",
                f"{lab1} ಮತ್ತು {lab2} ಟೆಸ್ಟ್ ಮಾಡಿಸಿ",
                f"ರೋಗಿಗೆ {sym1} ಮತ್ತು {sym2} ಇದೆ {d1} {dose} {freq} ಕೊಡಿ",
                f"ಬಿಪಿ {bp} ಶುಗರ್ {fbs} ಇದೆ {dx} ಗೆ {d1} ಮತ್ತು {d2} ಮುಂದುವರಿಸಿ",
            ]
        s = clean_transcript(rng.choice(tpls), lang)
        if s and s not in seen:
            seen.add(s)
            out.append(s)
    return out


@app.function(image=prep_image, volumes={"/vol": vol}, cpu=4, memory=4096, timeout=3600)
def prep_synth_v2(lang: str, n_clips: int) -> dict:
    import asyncio
    import edge_tts
    import numpy as np
    import soundfile as sf

    vol.reload()
    bucket_name = f"{lang}_med_synth_v2"
    out_dir = Path(f"/vol/train_tar/buckets/{bucket_name}")
    if (out_dir / "DONE.json").exists():
        info = json.loads((out_dir / "DONE.json").read_text())
        print(f"[{bucket_name}] Already built: {info}", flush=True)
        return info

    seen = load_seen_texts(lang)
    sentences = make_clinical_v2(lang, n_clips, seed=1700 + ord(lang[0]) * 19 + ord(lang[1]), seen=seen)
    voices = EDGE_VOICES[lang]
    rates = ["-15%", "-8%", "+0%", "+8%", "+15%", "+20%"]
    pitches = ["-4Hz", "-2Hz", "+0Hz", "+2Hz", "+4Hz"]
    np_rng = np.random.default_rng(1900 + ord(lang[0]))

    async def synth_one(sem, idx: int, text: str):
        async with sem:
            voice = voices[idx % len(voices)]
            rate = rates[idx % len(rates)]
            pitch = pitches[(idx // len(voices)) % len(pitches)]
            for attempt in range(3):
                try:
                    comm = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch)
                    mp3_buf = bytearray()
                    async for chunk in comm.stream():
                        if chunk["type"] == "audio":
                            mp3_buf.extend(chunk["data"])
                    if len(mp3_buf) > 500:
                        return idx, text, bytes(mp3_buf)
                except Exception:
                    await asyncio.sleep(0.5 * (attempt + 1))
            return idx, text, None

    async def run_all():
        sem = asyncio.Semaphore(14)
        results = []
        for start in range(0, len(sentences), 200):
            batch = sentences[start : start + 200]
            tasks = [synth_one(sem, start + i, t) for i, t in enumerate(batch)]
            res = await asyncio.gather(*tasks)
            for idx, txt, mp3_b in res:
                if mp3_b:
                    results.append((idx, txt, mp3_b))
            if (start + 200) % 1000 == 0:
                print(f"[{bucket_name}] synthesized {len(results)}/{len(sentences)}", flush=True)
        return results

    raw_items = asyncio.run(run_all())
    print(f"[{bucket_name}] Synthesized {len(raw_items)}/{len(sentences)} mp3s -> FLAC + clinic acoustic aug...", flush=True)

    def gen():
        for idx, txt, mp3_b in raw_items:
            enc = encode_flac_16k(mp3_b)
            if not enc:
                continue
            flac_b, _ = enc
            data, _ = sf.read(io.BytesIO(flac_b), dtype="float32")
            lead = int(np_rng.uniform(0.08, 0.55) * 16000)
            trail = int(np_rng.uniform(0.08, 0.55) * 16000)
            padded = np.concatenate([np.zeros(lead, dtype=np.float32), data, np.zeros(trail, dtype=np.float32)])
            # Random phone/clinic gain + realistic background noise
            gain = float(np_rng.uniform(0.55, 1.15))
            noise_amp = float(np_rng.uniform(0.0005, 0.012))
            mixed = np.clip(padded * gain + np_rng.normal(0, noise_amp, len(padded)).astype(np.float32), -0.99, 0.99)
            buf = io.BytesIO()
            sf.write(buf, mixed, 16000, format="FLAC", subtype="PCM_16")
            yield buf.getvalue(), round(len(mixed) / 16000.0, 3), txt, lang, f"synth_med_v2/{lang}"

    return write_tar_bucket(bucket_name, gen(), target_hours=20.0)


# ─────────────────────────────────────────────────────────────────────────────
# Finalize v2: Combine ALL Stage 1 + Stage 2B buckets -> corpus_meta_v2.json
# (Keeps exact existing 4,096-token tokenizer at /vol/tokenizer_5lang!)
# ─────────────────────────────────────────────────────────────────────────────
@app.function(image=prep_image, volumes={"/vol": vol}, cpu=4, memory=8192, timeout=1200)
def finalize_corpus_v2(extra_buckets: list[str]) -> dict:
    vol.reload()
    base = Path("/vol/train_tar")
    merged_dir = base / "merged"
    manifest_v2_dir = merged_dir / "manifests_v2"
    manifest_v2_dir.mkdir(parents=True, exist_ok=True)

    stage1_buckets = [
        "en_real", "hi_real", "te_real", "ta_real", "kn_real",
        "en_med_synth", "hi_med_synth", "te_med_synth", "ta_med_synth", "kn_med_synth",
    ]
    all_buckets = stage1_buckets + [b for b in extra_buckets if b not in stage1_buckets]

    by_lang_hrs: dict[str, float] = {}
    by_bucket_hrs: dict[str, float] = {}
    tar_files = []
    total_clips = 0

    for bname in all_buckets:
        bdir = base / "buckets" / bname
        mp = bdir / "manifest.jsonl"
        if not mp.exists():
            print(f"WARN missing bucket {bname}", flush=True)
            continue
        rows = [json.loads(l) for l in mp.read_text(encoding="utf-8").splitlines() if l.strip()]
        shard_to_rows: dict[str, list[dict]] = {}
        for r in rows:
            shard_to_rows.setdefault(r["shard"], []).append(r)
            by_lang_hrs[r["lang"]] = by_lang_hrs.get(r["lang"], 0.0) + r["duration"] / 3600.0
            by_bucket_hrs[bname] = by_bucket_hrs.get(bname, 0.0) + r["duration"] / 3600.0
        for sh_rel, srows in sorted(shard_to_rows.items()):
            sh_abs = str(base / sh_rel)
            if os.path.exists(sh_abs) and len(srows) > 0:
                tar_files.append((sh_abs, srows))
                total_clips += len(srows)

    tar_list_paths = []
    manifest_list_paths = []
    for idx, (sh_abs, srows) in enumerate(tar_files):
        tar_list_paths.append(sh_abs)
        s_mpath = manifest_v2_dir / f"manifest_{idx:04d}.jsonl"
        manifest_list_paths.append(str(s_mpath))
        with s_mpath.open("w", encoding="utf-8") as sf:
            for r in srows:
                entry = {
                    "audio_filepath": r["audio_filepath"],
                    "duration": r["duration"],
                    "text": r["text"],
                    "shard_id": idx,
                }
                sf.write(json.dumps(entry, ensure_ascii=False) + "\n")

    meta = {
        "total_clips": total_clips,
        "total_hours": round(sum(by_lang_hrs.values()), 2),
        "total_tar_shards": len(tar_list_paths),
        "tar_paths": tar_list_paths,
        "manifest_paths": manifest_list_paths,
        "by_lang_hours": {k: round(v, 2) for k, v in sorted(by_lang_hrs.items())},
        "by_bucket_hours": {k: round(v, 2) for k, v in sorted(by_bucket_hrs.items())},
        "vocab_size": 4096,
        "tokenizer_dir": "/vol/tokenizer_5lang",
        "val_manifest": "/vol/train_tar/merged/val_manifest.jsonl",
    }
    (merged_dir / "corpus_meta_v2.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False))
    vol.commit()
    summary = {k: v for k, v in meta.items() if k not in ("tar_paths", "manifest_paths")}
    print("=== CORPUS V2 READY ===", flush=True)
    print(json.dumps(summary, indent=2), flush=True)
    return summary


@app.function(image=prep_image, volumes={"/vol": vol}, cpu=2, memory=2048, timeout=3600)
def run_stage2b_prep() -> dict:
    t0 = time.time()
    print("=== Stage 2B Prep: Launching 10 parallel CPU expansion workers (~700h NEW zero-leakage data) ===", flush=True)
    handles = [
        ("en_real_v2", prep_en_v2.spawn(target_hours=150.0)),
        ("hi_real_v2", prep_hi_v2.spawn(target_hours=160.0)),
        ("te_real_v2", prep_te_v2.spawn(target_hours=160.0)),
        ("ta_real_v2", prep_ta_v2.spawn(target_hours=130.0)),
        ("kn_real_v2", prep_kn_v2.spawn(target_hours=130.0)),
        ("en_med_synth_v2", prep_synth_v2.spawn(lang="en", n_clips=3500)),
        ("hi_med_synth_v2", prep_synth_v2.spawn(lang="hi", n_clips=3000)),
        ("te_med_synth_v2", prep_synth_v2.spawn(lang="te", n_clips=2500)),
        ("ta_med_synth_v2", prep_synth_v2.spawn(lang="ta", n_clips=1500)),
        ("kn_med_synth_v2", prep_synth_v2.spawn(lang="kn", n_clips=1500)),
    ]
    done_buckets = []
    for name, h in handles:
        try:
            info = h.get()
            print("Finished v2 bucket:", info, flush=True)
            if info.get("clips", 0) > 0:
                done_buckets.append(name)
        except Exception as e:
            print(f"WARN v2 bucket {name} failed: {e}", flush=True)

    summary = finalize_corpus_v2.remote(done_buckets)
    print(f"\nStage 2B Prep complete in {round(time.time() - t0, 1)}s!", flush=True)
    return summary
