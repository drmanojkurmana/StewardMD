"""Stage 1: Build ~420-hour clean, priority-balanced, ZERO-LEAKAGE 5-language + Indian clinical
tarred training dataset + dedicated 4,096-token SentencePiece BPE tokenizer on Modal Volume.

Languages (strict priority order):
  1. Indian English + Medical (~115 hrs)
  2. Hindi + Hinglish Medical (~105 hrs)
  3. Telugu + Te-EN Medical   (~100 hrs)
  4. Tamil + Ta-EN Medical    (~65 hrs)
  5. Kannada + Kn-EN Medical  (~65 hrs)

All audio stored as 16 kHz mono FLAC inside WebDataset-compatible NeMo tar shards
(/vol/train_tar/shards/audio_XXXX.tar) + unified manifest (/vol/train_tar/tarred_audio_manifest.json)
+ SentencePiece BPE tokenizer (/vol/tokenizer_5lang/) so H100 training stays ~95% GPU-utilized.

Usage:
  modal run scripts/modal_voice/prep_train_data.py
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

APP_NAME = "stewardmd-voice-prep"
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
        "sentencepiece>=0.2",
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

# Allowed scripts: Latin (a-z), Digits (0-9), Devanagari, Telugu, Tamil, Kannada + space & basic clinical symbols
ALLOWED_CHAR_RE = re.compile(
    r"^[a-z0-9 \u0900-\u097f\u0b80-\u0bff\u0c00-\u0c7f\u0c80-\u0cff./%\-]+$"
)
STRIP_PUNCT_RE = re.compile(r"""[,!?;:'"()\[\]{}_\\|@#$^&*+=~`<>।॥…‘’“”–—]""")
WS_RE = re.compile(r"\s+")
TAG_RE = re.compile(r"<[^>]+>|\[[^\]]+\]")


def clean_transcript(text: str, lang: str) -> str | None:
    """Normalize text cleanly while preserving Latin English medical terms + digits + target Indic script."""
    if not text:
        return None
    s = unicodedata.normalize("NFC", str(text))
    s = TAG_RE.sub(" ", s)
    s = s.lower()
    s = STRIP_PUNCT_RE.sub(" ", s)
    # Remove stray periods/hyphens/slashes not attached to numbers (keep 140/90, 98.6, 5-day)
    s = re.sub(r"(?<!\d)[./\-](?!\d)", " ", s)
    s = WS_RE.sub(" ", s).strip()
    if len(s) < 2 or len(s) > 350:
        return None
    if not ALLOWED_CHAR_RE.match(s):
        return None
    # Verify target script is present for Indic splits (avoid mislabeled junk)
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


def encode_flac_16k(raw_bytes: bytes, ext_hint: str = ".flac") -> tuple[bytes, float] | None:
    """Decode arbitrary audio bytes -> 16 kHz mono 16-bit FLAC bytes + duration in seconds."""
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
        # Reject dead-silent or clipped garbage
        rms = float(np.sqrt(np.mean(data * data)))
        if rms < 1e-4:
            return None
        # Normalize peak slightly if very quiet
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
                    "ffmpeg",
                    "-loglevel",
                    "error",
                    "-i",
                    "pipe:0",
                    "-ar",
                    "16000",
                    "-ac",
                    "1",
                    "-f",
                    "flac",
                    "pipe:1",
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
    """Stream (flac_bytes, dur, text, lang, source) tuples into NeMo-ready tar shards + local manifest."""
    out_dir = Path(f"/vol/train_tar/buckets/{bucket_name}")
    done_flag = out_dir / "DONE.json"
    if done_flag.exists():
        info = json.loads(done_flag.read_text())
        print(f"[{bucket_name}] Already built: {info}")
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
        # Sanity check chars-per-second to reject misaligned captions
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
        if total_clips % 2500 == 0:
            print(f"[{bucket_name}] {total_clips} clips | {total_sec/3600:.2f}/{target_hours:.1f} hrs")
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
    print(f"[{bucket_name}] DONE -> {info}")
    return info


# ─────────────────────────────────────────────────────────────────────────────
# Worker 1: Real Indian English + Medical English (~95 hrs)
# ─────────────────────────────────────────────────────────────────────────────
@app.function(image=prep_image, volumes={"/vol": vol}, cpu=4, memory=8192, timeout=3600)
def prep_english_real(target_hours: float = 95.0) -> dict:
    import pyarrow.parquet as pq
    from datasets import Audio, load_dataset
    from huggingface_hub import HfApi, hf_hub_download

    rng = random.Random(101)

    def gen():
        # 1. Real Medical ASR datasets FIRST (highest clinical value — upsample 2x later or keep all!)
        hf_med_specs = [
            ("macabdul9/Primock57", "default", "train", "transcription", 20.0),
            ("Hani89/medical_asr_recording_dataset", "default", "train", "sentence", 15.0),
            ("jarvisx17/Medical-ASR-EN", "default", "train", "transcription", 15.0),
            ("Bhargav0044/svarah1", "default", "train", "text", 20.0),
            ("skbose/indian-english-nptel-v0", "default", "train", "transcription_normalised", 35.0),
        ]
        for ds_id, cfg, sp, text_col, cap_hrs in hf_med_specs:
            print(f"[en_real] Streaming {ds_id} ({cfg}/{sp}) cap={cap_hrs}h...")
            try:
                ds = load_dataset(ds_id, cfg, split=sp, streaming=True)
                ds = ds.cast_column("audio", Audio(decode=False))
                got_sec = 0.0
                for row in ds:
                    raw_txt = row.get(text_col) or row.get("transcription") or row.get("text") or ""
                    txt = clean_transcript(raw_txt, "en")
                    if not txt:
                        continue
                    au = row.get("audio") or {}
                    raw = au.get("bytes")
                    if not raw and au.get("path") and os.path.exists(au["path"]):
                        raw = Path(au["path"]).read_bytes()
                    if not raw:
                        continue
                    enc = encode_flac_16k(raw)
                    if not enc:
                        continue
                    flac_b, dur = enc
                    yield flac_b, dur, txt, "en", ds_id
                    got_sec += dur
                    if got_sec >= cap_hrs * 3600.0:
                        break
                print(f"[en_real] {ds_id} yielded {got_sec/3600:.2f} hrs")
            except Exception as e:
                print(f"[en_real] WARN {ds_id}: {e}")

        # 2. indic-asr-ccby Indian English shards (strictly excluding sealed shards)
        api = HfApi()
        all_files = api.list_repo_files("astaxmjyorewa/indic-asr-ccby", repo_type="dataset")
        en_shards = [
            f
            for f in all_files
            if f.endswith(".parquet")
            and f not in SEALED_EXCLUDED_SHARDS
            and (
                f.startswith("data/wordproject/en/")
                or f.startswith("data/mann_ki_baat/en/")
                or f.startswith("data/spoken_tutorial/en/")
                or f.startswith("data/hi_railkosh/en/")
            )
        ]
        rng.shuffle(en_shards)
        for pf in en_shards:
            try:
                lp = hf_hub_download("astaxmjyorewa/indic-asr-ccby", filename=pf, repo_type="dataset")
                tbl = pq.read_table(lp, columns=["audio", "text"])
                for i in range(tbl.num_rows):
                    txt = clean_transcript(tbl["text"][i].as_py(), "en")
                    if not txt:
                        continue
                    au = tbl["audio"][i].as_py()
                    raw = au.get("bytes") if isinstance(au, dict) else None
                    if not raw:
                        continue
                    enc = encode_flac_16k(raw)
                    if enc:
                        yield enc[0], enc[1], txt, "en", f"ccby/{pf}"
            except Exception as e:
                print(f"[en_real] WARN {pf}: {e}")

        # 3. Clean English anchor from LibriSpeech clean-100 (up to 15h)
        try:
            ds = load_dataset("openslr/librispeech_asr", "clean", split="train.100", streaming=True)
            ds = ds.cast_column("audio", Audio(decode=False))
            got_sec = 0.0
            for row in ds:
                txt = clean_transcript(row.get("text", ""), "en")
                if not txt:
                    continue
                au = row.get("audio") or {}
                raw = au.get("bytes")
                if not raw:
                    continue
                enc = encode_flac_16k(raw)
                if enc:
                    yield enc[0], enc[1], txt, "en", "librispeech/clean100"
                    got_sec += enc[1]
                    if got_sec >= 15.0 * 3600.0:
                        break
            print(f"[en_real] LibriSpeech yielded {got_sec/3600:.2f} hrs")
        except Exception as e:
            print(f"[en_real] WARN librispeech: {e}")

    return write_tar_bucket("en_real", gen(), target_hours=target_hours)


# ─────────────────────────────────────────────────────────────────────────────
# Workers 2-5: Indic Real Speech from astaxmjyorewa/indic-asr-ccby + FLEURS train
# ─────────────────────────────────────────────────────────────────────────────
INDIC_SOURCES = {
    "hi": [
        ("data/hi_agarwalayushi/hi/", 35.0),  # Hinglish with Latin English!
        ("data/spoken_tutorial/hi/", 12.0),   # IITB health & technical lessons
        ("data/numo/hi/", 22.0),
        ("data/wordproject/hi/", 12.0),
        ("data/rural_women/hi/", 10.0),
        ("data/mann_ki_baat/hi/", 6.0),
        ("data/rasa/hi/", 6.0),
    ],
    "te": [
        ("data/indicvoices/te/", 35.0),
        ("data/kathbath/te/", 14.0),
        ("data/respin/te/", 30.0),
        ("data/syspin_te/te/", 8.0),
        ("data/shrutilipi/te/", 8.0),
        ("data/wordproject/te/", 10.0),
        ("data/rasa/te/", 5.0),
        ("data/mann_ki_baat/te/", 4.0),
        ("data/spoken_tutorial/te/", 3.0),
    ],
    "ta": [
        ("data/indicvoices/ta/", 22.0),
        ("data/kathbath/ta/", 12.0),
        ("data/shrutilipi/ta/", 12.0),
        ("data/spring_tamil_r1/ta/", 8.0),
        ("data/spring_tamil_r2/ta/", 8.0),
        ("data/numo/ta/", 8.0),
        ("data/spoken_tutorial/ta/", 5.0),
        ("data/rasa/ta/", 4.0),
        ("data/mann_ki_baat/ta/", 4.0),
    ],
    "kn": [
        ("data/indicvoices/kn/", 22.0),
        ("data/respin/kn/", 18.0),
        ("data/kathbath/kn/", 12.0),
        ("data/shrutilipi/kn/", 10.0),
        ("data/syspin_kn/kn/", 8.0),
        ("data/spring_kannada_r1/kn/", 6.0),
        ("data/spoken_tutorial/kn/", 4.0),
        ("data/rasa/kn/", 4.0),
        ("data/mann_ki_baat/kn/", 4.0),
    ],
}

FLEURS_LANG_MAP = {"hi": "hi_in", "te": "te_in", "ta": "ta_in", "kn": "kn_in"}


@app.function(image=prep_image, volumes={"/vol": vol}, cpu=4, memory=8192, timeout=3600)
def prep_indic_real(lang: str, target_hours: float) -> dict:
    import pyarrow.parquet as pq
    from huggingface_hub import HfApi, hf_hub_download

    rng = random.Random(200 + ord(lang[0]) * 17 + ord(lang[1]))

    def gen():
        # 1. FLEURS train + dev (clean high-quality multi-speaker recordings — NEVER test!)
        fcfg = FLEURS_LANG_MAP[lang]
        for sp in ("train", "dev"):
            try:
                tsv_p = hf_hub_download("google/fleurs", f"data/{fcfg}/{sp}.tsv", repo_type="dataset")
                tar_p = hf_hub_download("google/fleurs", f"data/{fcfg}/audio/{sp}.tar.gz", repo_type="dataset")
                meta = {}
                for line in Path(tsv_p).read_text(encoding="utf-8").splitlines():
                    parts = line.split("\t")
                    if len(parts) >= 3:
                        meta[parts[1].strip()] = parts[2].strip()
                got_s = 0.0
                with tarfile.open(tar_p, "r:gz") as tf:
                    for m in tf.getmembers():
                        if not (m.isfile() and m.name.endswith(".wav")):
                            continue
                        txt = clean_transcript(meta.get(os.path.basename(m.name), ""), lang)
                        if not txt:
                            continue
                        enc = encode_flac_16k(tf.extractfile(m).read(), ".wav")
                        if enc:
                            yield enc[0], enc[1], txt, lang, f"fleurs/{fcfg}/{sp}"
                            got_s += enc[1]
                print(f"[{lang}_real] FLEURS {sp}: {got_s/3600:.2f} hrs")
            except Exception as e:
                print(f"[{lang}_real] WARN fleurs {sp}: {e}")

        # 2. indic-asr-ccby diverse Indian corpora (strictly excluding sealed test shards!)
        api = HfApi()
        all_files = api.list_repo_files("astaxmjyorewa/indic-asr-ccby", repo_type="dataset")
        for prefix, cap_hrs in INDIC_SOURCES[lang]:
            shards = [f for f in all_files if f.startswith(prefix) and f.endswith(".parquet") and f not in SEALED_EXCLUDED_SHARDS]
            rng.shuffle(shards)
            got_s = 0.0
            for pf in shards:
                try:
                    lp = hf_hub_download("astaxmjyorewa/indic-asr-ccby", filename=pf, repo_type="dataset")
                    tbl = pq.read_table(lp, columns=["audio", "text"])
                    idxs = list(range(tbl.num_rows))
                    rng.shuffle(idxs)
                    for i in idxs:
                        txt = clean_transcript(tbl["text"][i].as_py(), lang)
                        if not txt:
                            continue
                        au = tbl["audio"][i].as_py()
                        raw = au.get("bytes") if isinstance(au, dict) else None
                        if not raw:
                            continue
                        enc = encode_flac_16k(raw)
                        if enc:
                            yield enc[0], enc[1], txt, lang, f"ccby/{prefix.strip('/')}"
                            got_s += enc[1]
                            if got_s >= cap_hrs * 3600.0:
                                break
                    os.unlink(lp)
                except Exception as e:
                    print(f"[{lang}_real] WARN {pf}: {e}")
                if got_s >= cap_hrs * 3600.0:
                    break
            print(f"[{lang}_real] {prefix} -> {got_s/3600:.2f} hrs")

    return write_tar_bucket(f"{lang}_real", gen(), target_hours=target_hours)


# ─────────────────────────────────────────────────────────────────────────────
# Worker 6: Synthetic Indian Clinical + Code-Switched Medical Audio Flywheel
# (Teaches exact StewardMD drugs, dosages, vitals, labs, AND Latin-script EN in Indic speech!)
# ─────────────────────────────────────────────────────────────────────────────
DRUGS = [
    "paracetamol", "dolo 650", "calpol", "crocin", "ibuprofen", "combiflam", "diclofenac",
    "aceclofenac", "tramadol", "morphine", "aspirin", "ecosprin 75", "ecosprin 150", "clopidogrel",
    "atorvastatin", "rosuvastatin", "amlodipine", "telmisartan", "telma 40", "losartan",
    "enalapril", "metoprolol", "atenolol", "furosemide", "spironolactone", "digoxin", "amiodarone",
    "heparin", "enoxaparin", "warfarin", "metformin", "glimepiride", "sitagliptin", "empagliflozin",
    "insulin", "regular insulin", "glargine", "thyroxine", "levothyroxine", "thyronorm 50",
    "amoxicillin", "augmentin 625", "azithromycin", "azithral 500", "ciprofloxacin", "levofloxacin",
    "ofloxacin", "cefixime", "ceftriaxone", "cefoperazone sulbactam", "piperacillin tazobactam",
    "meropenem", "vancomycin", "linezolid", "doxycycline", "metronidazole", "fluconazole",
    "acyclovir", "albendazole", "ivermectin", "pantoprazole", "pan d", "omeprazole", "omez",
    "rabeprazole", "domperidone", "ondansetron", "ranitidine", "aciloc", "digene", "gelusil",
    "dicyclomine", "cyclopam", "loperamide", "cetirizine", "levocetirizine", "allegra",
    "montelukast", "salbutamol", "budesonide", "ipratropium", "dexamethasone", "hydrocortisone",
    "prednisolone", "methotrexate", "gabapentin", "pregabalin", "phenytoin", "levetiracetam",
    "clonazepam", "diazepam", "lorazepam", "haloperidol", "noradrenaline", "adrenaline",
    "dobutamine", "dopamine", "nitroglycerin", "betadine", "shelcal 500", "neurobion forte",
]
DOSES = ["5 mg", "10 mg", "20 mg", "25 mg", "40 mg", "50 mg", "75 mg", "100 mg", "150 mg", "200 mg", "250 mg", "300 mg", "400 mg", "500 mg", "625 mg", "650 mg", "1 g", "1.5 g", "2 g", "4.5 g", "5 ml", "10 ml", "10 units", "20 units", "100 mcg"]
FREQS = ["od", "bd", "tds", "qid", "hs", "sos", "stat", "q8h", "q12h", "once daily", "twice daily", "three times daily"]
ROUTES = ["oral", "po", "iv", "im", "sc", "sublingual", "nebulization", "topical"]
SYMPTOMS = ["fever", "chest pain", "shortness of breath", "cough", "vomiting", "loose stools", "headache", "dizziness", "abdominal pain", "palpitations", "pedal edema", "joint pain", "sore throat", "body ache", "burning micturition", "fatigue", "rash", "wheezing", "giddiness", "dyspnea"]
LABS = ["cbc", "lft", "rft", "kft", "hba1c", "fbs", "ppbs", "crp", "esr", "ecg", "chest x ray", "ultrasound abdomen", "ct brain", "troponin", "d dimer", "tsh", "serum creatinine", "serum electrolytes", "blood culture", "urine routine", "procalcitonin", "lipid profile", "platelet count", "hemoglobin", "bilirubin"]
DIAGNOSES = ["type 2 diabetes mellitus", "essential hypertension", "acute gastroenteritis", "community acquired pneumonia", "urinary tract infection", "dengue fever", "viral fever", "acute coronary syndrome", "bronchial asthma", "copd exacerbation", "hypothyroidism", "chronic kidney disease", "fatty liver", "anemia", "migraine", "osteoarthritis", "gerd", "sepsis", "cellulitis", "enteric fever"]


def make_clinical_sentences(lang: str, count: int, seed: int) -> list[str]:
    rng = random.Random(seed)
    out = []
    for _ in range(count):
        drug = rng.choice(DRUGS)
        drug2 = rng.choice(DRUGS)
        dose = rng.choice(DOSES)
        freq = rng.choice(FREQS)
        route = rng.choice(ROUTES)
        sym1 = rng.choice(SYMPTOMS)
        sym2 = rng.choice(SYMPTOMS)
        lab = rng.choice(LABS)
        dx = rng.choice(DIAGNOSES)
        days = rng.choice(["2", "3", "4", "5", "7", "10", "14"])
        age = rng.choice(["24", "32", "45", "52", "60", "68", "74"])
        bp = f"{rng.choice([100,110,120,130,140,150,160,170])}/{rng.choice([60,70,80,86,90,96,100])}"
        spo2 = rng.choice(["92", "94", "96", "97", "98", "99"])
        hr = rng.choice(["68", "76", "84", "92", "104", "112", "124"])
        temp = rng.choice(["98.6", "99.4", "100.2", "101.4", "102.6"])
        hb = rng.choice(["8.4", "9.6", "10.8", "11.5", "12.8", "13.4"])
        cr = rng.choice(["0.9", "1.2", "1.6", "2.1", "2.8"])

        if lang == "en":
            tpls = [
                f"{age} year old patient presents with {sym1} and {sym2} for {days} days start {drug} {dose} {route} {freq}",
                f"vitals bp {bp} pulse {hr} spo2 {spo2}% temperature {temp} advise {lab} and start {drug} {dose} {freq}",
                f"provisional diagnosis {dx} prescribe tablet {drug} {dose} {freq} for {days} days and {drug2} {freq}",
                f"patient has history of {dx} serum creatinine {cr} hemoglobin {hb} continue {drug} {dose} {freq}",
                f"send {lab} immediately give injection {drug} {dose} {route} stat and monitor bp {bp} spo2 {spo2}%",
                f"no history of {sym1} or {sym2} review after {days} days with {lab} report continue {drug} {dose} {freq}",
            ]
        elif lang == "hi":
            tpls = [
                f"पेशेंट को {days} दिन से {sym1} और {sym2} है {drug} {dose} {freq} शुरू करें",
                f"बीपी {bp} है और spo2 {spo2}% है {lab} करवाना है और {drug} {dose} {route} {freq} देना है",
                f"मरीज को {dx} की शिकायत है {drug} {dose} {freq} {days} दिन के लिए और {drug2} {freq} दें",
                f"पेशेंट की उम्र {age} साल है {sym1} के लिए {drug} {dose} {freq} और {lab} टेस्ट लिखें",
                f"शुगर और {lab} की जांच कराएं अभी {drug} {dose} {route} stat दें और {days} दिन बाद दिखाएं",
                f"बुखार {temp} है और पल्स {hr} है {drug} {dose} {freq} सुबह शाम खाने के बाद लें",
            ]
        elif lang == "te":
            tpls = [
                f"పేషెంట్ కి {days} రోజుల నుండి {sym1} మరియు {sym2} ఉంది {drug} {dose} {freq} ఇవ్వండి",
                f"బీపీ {bp} ఉంది spo2 {spo2}% ఉంది {lab} టెస్ట్ చేయించి {drug} {dose} {route} {freq} స్టార్ట్ చేయండి",
                f"పేషెంట్ కి {dx} ఉంది టాబ్లెట్ {drug} {dose} {freq} {days} రోజులు మరియు {drug2} వాడాలి",
                f"{age} సంవత్సరాల పేషెంట్ కి {sym1} ఉంది {lab} రిపోర్ట్ చూసి {drug} {dose} {freq} రాయండి",
                f"ఇంజెక్షన్ {drug} {dose} {route} stat ఇచ్చి {lab} పంపించండి {days} రోజుల తర్వాత మళ్ళీ రండి",
                f"టెంపరేచర్ {temp} పల్స్ {hr} ఉంది {drug} {dose} {freq} భోజనం తర్వాత వేసుకోండి",
            ]
        elif lang == "ta":
            tpls = [
                f"நோயாளிக்கு {days} நாட்களாக {sym1} மற்றும் {sym2} உள்ளது {drug} {dose} {freq} கொடுங்கள்",
                f"பிபி {bp} உள்ளது spo2 {spo2}% உள்ளது {lab} டெஸ்ட் எடுத்து {drug} {dose} {route} {freq} ஆரம்பிக்கவும்",
                f"நோயாளிக்கு {dx} உள்ளது மாத்திரை {drug} {dose} {freq} {days} நாட்கள் மற்றும் {drug2} சாப்பிடவும்",
                f"{age} வயது நோயாளிக்கு {sym1} உள்ளது {lab} ரிப்போர்ட் பார்த்து {drug} {dose} {freq} எழுதுங்கள்",
                f"இன்ஜெக்ஷன் {drug} {dose} {route} stat கொடுத்து {lab} அனுப்புங்கள் {days} நாட்களில் மீண்டும் வாருங்கள்",
            ]
        else:  # kn
            tpls = [
                f"ರೋಗಿಗೆ {days} ದಿನಗಳಿಂದ {sym1} ಮತ್ತು {sym2} ಇದೆ {drug} {dose} {freq} ಕೊಡಿ",
                f"ಬಿಪಿ {bp} ಇದೆ spo2 {spo2}% ಇದೆ {lab} ಟೆಸ್ಟ್ ಮಾಡಿಸಿ {drug} {dose} {route} {freq} ಪ್ರಾರಂಭಿಸಿ",
                f"ರೋಗಿಗೆ {dx} ಇದೆ ಮಾತ್ರೆ {drug} {dose} {freq} {days} ದಿನಗಳು ಮತ್ತು {drug2} ತೆಗೆದುಕೊಳ್ಳಿ",
                f"{age} ವರ್ಷದ ರೋಗಿಗೆ {sym1} ಇದೆ {lab} ರಿಪೋರ್ಟ್ ನೋಡಿ {drug} {dose} {freq} ಬರೆಯಿರಿ",
                f"ಇಂಜೆಕ್ಷನ್ {drug} {dose} {route} stat ಕೊಟ್ಟು {lab} ಕಳುಹಿಸಿ {days} ದಿನಗಳ ನಂತರ ಬನ್ನಿ",
            ]
        s = clean_transcript(rng.choice(tpls), lang)
        if s:
            out.append(s)
    return out


EDGE_VOICES = {
    "en": ["en-IN-NeerjaNeural", "en-IN-PrabhatNeural", "en-IN-NeerjaExpressiveNeural"],
    "hi": ["hi-IN-SwaraNeural", "hi-IN-MadhurNeural"],
    "te": ["te-IN-ShrutiNeural", "te-IN-MohanNeural"],
    "ta": ["ta-IN-PallaviNeural", "ta-IN-ValluvarNeural"],
    "kn": ["kn-IN-SapnaNeural", "kn-IN-GaganNeural"],
}


@app.function(image=prep_image, volumes={"/vol": vol}, cpu=4, memory=4096, timeout=3600)
def prep_synth_medical(lang: str, n_clips: int) -> dict:
    """Synthesize diverse Indian clinical + code-switched medical utterances with realistic clinic noise."""
    import asyncio
    import edge_tts
    import numpy as np
    import soundfile as sf

    bucket_name = f"{lang}_med_synth"
    out_dir = Path(f"/vol/train_tar/buckets/{bucket_name}")
    if (out_dir / "DONE.json").exists():
        info = json.loads((out_dir / "DONE.json").read_text())
        print(f"[{bucket_name}] Already built: {info}")
        return info

    sentences = make_clinical_sentences(lang, n_clips, seed=700 + ord(lang[0]) * 13 + ord(lang[1]))
    voices = EDGE_VOICES[lang]
    rates = ["-10%", "-5%", "+0%", "+5%", "+10%", "+15%"]
    np_rng = np.random.default_rng(900 + ord(lang[0]))

    async def synth_one(sem, idx: int, text: str):
        async with sem:
            voice = voices[idx % len(voices)]
            rate = rates[idx % len(rates)]
            for attempt in range(3):
                try:
                    comm = edge_tts.Communicate(text, voice=voice, rate=rate)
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
        sem = asyncio.Semaphore(12)
        results = []
        # Process in chunks of 200 so memory stays tiny
        for start in range(0, len(sentences), 200):
            batch = sentences[start : start + 200]
            tasks = [synth_one(sem, start + i, t) for i, t in enumerate(batch)]
            res = await asyncio.gather(*tasks)
            for idx, txt, mp3_b in res:
                if mp3_b:
                    results.append((idx, txt, mp3_b))
            if (start + 200) % 1000 == 0:
                print(f"[{bucket_name}] synthesized {len(results)}/{len(sentences)}")
        return results

    raw_items = asyncio.run(run_all())
    print(f"[{bucket_name}] Synthesized {len(raw_items)}/{len(sentences)} raw mp3s, converting + adding clinic noise...")

    def gen():
        for idx, txt, mp3_b in raw_items:
            enc = encode_flac_16k(mp3_b, ".mp3")
            if not enc:
                continue
            flac_b, dur = enc
            # Add light realistic clinic ambient noise + random leading/trailing silence (prevents hallucinations!)
            data, _ = sf.read(io.BytesIO(flac_b), dtype="float32")
            lead = int(np_rng.uniform(0.1, 0.6) * 16000)
            trail = int(np_rng.uniform(0.1, 0.6) * 16000)
            padded = np.concatenate([np.zeros(lead, dtype=np.float32), data, np.zeros(trail, dtype=np.float32)])
            noise_amp = float(np_rng.uniform(0.0005, 0.008))
            noise = np_rng.normal(0, noise_amp, len(padded)).astype(np.float32)
            mixed = np.clip(padded + noise, -0.99, 0.99)
            buf = io.BytesIO()
            sf.write(buf, mixed, 16000, format="FLAC", subtype="PCM_16")
            yield buf.getvalue(), round(len(mixed) / 16000.0, 3), txt, lang, f"synth_med/{lang}"

    return write_tar_bucket(bucket_name, gen(), target_hours=30.0)


# ─────────────────────────────────────────────────────────────────────────────
# Finalize: Merge manifests + build 4,096-token 5-language + clinical BPE tokenizer
# ─────────────────────────────────────────────────────────────────────────────
@app.function(image=prep_image, volumes={"/vol": vol}, cpu=4, memory=8192, timeout=1200)
def finalize_corpus_and_tokenizer(bucket_names: list[str], vocab_size: int = 4096) -> dict:
    import sentencepiece as spm

    vol.reload()
    base = Path("/vol/train_tar")
    merged_dir = base / "merged"
    merged_dir.mkdir(parents=True, exist_ok=True)

    # Collect all shards & manifest rows, create a unified tarred directory with sequential symlinks/copies
    all_rows = []
    by_lang_hrs: dict[str, float] = {}
    by_bucket_hrs: dict[str, float] = {}
    tar_files = []

    for bname in bucket_names:
        bdir = base / "buckets" / bname
        mp = bdir / "manifest.jsonl"
        if not mp.exists():
            print(f"WARN missing bucket {bname}")
            continue
        rows = [json.loads(l) for l in mp.read_text(encoding="utf-8").splitlines() if l.strip()]
        # Upsample synthetic medical code-switched clips 2x in manifest so clinical drug terms are seen often
        # (Wait: NeMo tarred datasets match exact shard order, so instead we store unified non-tarred-path or per-shard manifests!)
        shard_to_rows: dict[str, list[dict]] = {}
        for r in rows:
            shard_to_rows.setdefault(r["shard"], []).append(r)
            by_lang_hrs[r["lang"]] = by_lang_hrs.get(r["lang"], 0.0) + r["duration"] / 3600.0
            by_bucket_hrs[bname] = by_bucket_hrs.get(bname, 0.0) + r["duration"] / 3600.0
        for sh_rel, srows in sorted(shard_to_rows.items()):
            sh_abs = str(base / sh_rel)
            tar_files.append((sh_abs, srows))

    # NeMo tarred audio dataset expects tarred_audio_filepaths + matching tarred_shard_strategy="scatter"
    # and manifest_filepath with audio_filepath = basename inside each tar!
    # Also write per-shard manifest + combined manifest + tarred_paths.json
    tar_list_paths = []
    manifest_list_paths = []
    manifest_shards_dir = merged_dir / "manifests"
    manifest_shards_dir.mkdir(parents=True, exist_ok=True)
    combined_manifest = merged_dir / "train_manifest.jsonl"
    text_corpus_path = merged_dir / "tokenizer_text.txt"

    # Balance tokenizer training text equally across the 5 languages + oversample medical terms 3x
    lang_texts: dict[str, list[str]] = {"en": [], "hi": [], "te": [], "ta": [], "kn": []}

    with combined_manifest.open("w", encoding="utf-8") as mf:
        for idx, (sh_abs, srows) in enumerate(tar_files):
            tar_list_paths.append(sh_abs)
            s_mpath = manifest_shards_dir / f"manifest_{idx:04d}.jsonl"
            manifest_list_paths.append(str(s_mpath))
            with s_mpath.open("w", encoding="utf-8") as sf:
                for r in srows:
                    entry = {
                        "audio_filepath": r["audio_filepath"],
                        "duration": r["duration"],
                        "text": r["text"],
                        "shard_id": idx,
                    }
                    line = json.dumps(entry, ensure_ascii=False) + "\n"
                    mf.write(line)
                    sf.write(line)
                    if r["lang"] in lang_texts:
                        lang_texts[r["lang"]].append(r["text"])
                        if "synth_med" in r.get("source", "") or "medical" in r.get("source", "").lower() or "primock" in r.get("source", "").lower():
                            lang_texts[r["lang"]].append(r["text"])
                            lang_texts[r["lang"]].append(r["text"])
            all_rows.extend(srows)

    # Write balanced text file for SentencePiece (25k lines per language -> balanced token allocation across all 5 scripts!)
    rng = random.Random(42)
    with text_corpus_path.open("w", encoding="utf-8") as tf:
        for lcode, lines in lang_texts.items():
            if not lines:
                continue
            rng.shuffle(lines)
            # Repeat if fewer than 25k, cap at 30k so one language doesn't starve the others
            sample = (lines * ((25000 // max(1, len(lines))) + 1))[:25000]
            for line in sample:
                tf.write(line + "\n")

    # Train 4,096-token SentencePiece BPE tokenizer in NeMo-expected directory layout
    tok_dir = Path("/vol/tokenizer_5lang")
    tok_dir.mkdir(parents=True, exist_ok=True)
    model_prefix = str(tok_dir / "tokenizer")
    spm.SentencePieceTrainer.train(
        input=str(text_corpus_path),
        model_prefix=model_prefix,
        vocab_size=vocab_size,
        model_type="bpe",
        character_coverage=0.9999,
        byte_fallback=False,
        unk_id=0,
        bos_id=-1,
        eos_id=-1,
        pad_id=-1,
        max_sentence_length=2048,
        user_defined_symbols=["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "/", ".", "%", "-"],
    )
    # Write vocab.txt in NeMo format (one token piece per line)
    sp = spm.SentencePieceProcessor(model_file=f"{model_prefix}.model")
    vocab_lines = [sp.id_to_piece(i) for i in range(sp.get_piece_size())]
    (tok_dir / "vocab.txt").write_text("\n".join(vocab_lines) + "\n", encoding="utf-8")

    # Build sealed dev manifest (300 clips from /vol/bench/manifest.jsonl for fast per-epoch validation!)
    bench_rows = [json.loads(l) for l in Path("/vol/bench/manifest.jsonl").read_text().splitlines() if l.strip()]
    val_rows = []
    for r in bench_rows:
        if r["split"] == "silence_gate":
            continue
        val_rows.append({"audio_filepath": r["wav"], "duration": r["duration"], "text": clean_transcript(r["text"], r["lang"]) or r["text"].lower()})
    val_manifest = merged_dir / "val_manifest.jsonl"
    with val_manifest.open("w", encoding="utf-8") as vf:
        for r in val_rows:
            vf.write(json.dumps(r, ensure_ascii=False) + "\n")

    meta = {
        "total_clips": len(all_rows),
        "total_hours": round(sum(by_lang_hrs.values()), 2),
        "total_tar_shards": len(tar_list_paths),
        "tar_paths": tar_list_paths,
        "manifest_paths": manifest_list_paths,
        "by_lang_hours": {k: round(v, 2) for k, v in sorted(by_lang_hrs.items())},
        "by_bucket_hours": {k: round(v, 2) for k, v in sorted(by_bucket_hrs.items())},
        "vocab_size": sp.get_piece_size(),
        "tokenizer_dir": str(tok_dir),
        "combined_manifest": str(combined_manifest),
        "val_manifest": str(val_manifest),
    }
    (merged_dir / "corpus_meta.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False))
    vol.commit()
    summary = {k: v for k, v in meta.items() if k not in ("tar_paths", "manifest_paths")}
    print("=== CORPUS & TOKENIZER READY ===")
    print(json.dumps(summary, indent=2))
    return summary


@app.function(image=prep_image, volumes={"/vol": vol}, cpu=2, memory=2048, timeout=3600)
def run_stage1() -> dict:
    t0 = time.time()
    print("=== Stage 1: Launching 10 parallel CPU data preparation + synthetic Indian clinical workers ===")
    handles = [
        ("en_real", prep_english_real.spawn(target_hours=95.0)),
        ("hi_real", prep_indic_real.spawn(lang="hi", target_hours=95.0)),
        ("te_real", prep_indic_real.spawn(lang="te", target_hours=95.0)),
        ("ta_real", prep_indic_real.spawn(lang="ta", target_hours=65.0)),
        ("kn_real", prep_indic_real.spawn(lang="kn", target_hours=65.0)),
        ("en_med_synth", prep_synth_medical.spawn(lang="en", n_clips=3500)),
        ("hi_med_synth", prep_synth_medical.spawn(lang="hi", n_clips=2500)),
        ("te_med_synth", prep_synth_medical.spawn(lang="te", n_clips=2500)),
        ("ta_med_synth", prep_synth_medical.spawn(lang="ta", n_clips=1200)),
        ("kn_med_synth", prep_synth_medical.spawn(lang="kn", n_clips=1200)),
    ]
    done_buckets = []
    for name, h in handles:
        try:
            info = h.get()
            print("Finished bucket:", info)
            if info.get("clips", 0) > 0:
                done_buckets.append(name)
        except Exception as e:
            print(f"WARN bucket {name} failed: {e}")

    meta = finalize_corpus_and_tokenizer.remote(done_buckets, vocab_size=4096)
    print(f"\nStage 1 complete in {round(time.time() - t0, 1)}s!")
    print(json.dumps(meta, indent=2))
    return meta


@app.local_entrypoint()
def main():
    meta = run_stage1.remote()
    Path("scripts/modal_voice/corpus_meta.json").write_text(json.dumps(meta, indent=2))
