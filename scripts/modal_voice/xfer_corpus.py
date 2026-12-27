#!/usr/bin/env python3
"""Copy corpus buckets between Modal profiles one FILE at a time, verifying each.
usage: xfer_corpus.py bucket [bucket...]   (src=northstar201b dst=niranjanlpu78)
Logs to stdout: bucket, files src/dst, then per-bucket OK/FAIL."""
import os, subprocess, sys, shutil, json
from concurrent.futures import ThreadPoolExecutor
VOL = "stewardmd-voice-vol"
SRC, DST = "northstar201b", "niranjanlpu78"
TMP = "/tmp/corpus_xfer"


def mod(profile, *args, t=3600):
    env = dict(os.environ, MODAL_PROFILE=profile)
    return subprocess.run(["modal", *args], env=env, capture_output=True, text=True, timeout=t)


def ls(profile, path):
    r = mod(profile, "volume", "ls", VOL, path, t=120)
    if r.returncode:
        return []
    return sorted(os.path.basename(l.strip()) for l in r.stdout.splitlines() if l.strip())


def one(bucket, fn):
    rp = f"/train_tar/buckets/{bucket}/{fn}"
    d = os.path.join(TMP, bucket)
    os.makedirs(d, exist_ok=True)
    lp = os.path.join(d, fn)
    for attempt in range(3):
        g = mod(SRC, "volume", "get", "--force", VOL, rp, lp)
        if g.returncode == 0 and os.path.isfile(lp):
            p = mod(DST, "volume", "put", "--force", VOL, lp, rp)
            if p.returncode == 0:
                os.remove(lp)
                return True
        print(f"  retry {bucket}/{fn}: {(g.stderr or '')[-150:]}", flush=True)
    return False


def main():
    for b in sys.argv[1:]:
        s = ls(SRC, f"/train_tar/buckets/{b}")
        have = set(ls(DST, f"/train_tar/buckets/{b}"))
        todo = [f for f in s if f not in have or f.endswith(".json")]
        # re-copy everything except tars already present (size unverified -> trust only if DONE.json present)
        if "DONE.json" in have:
            todo = [f for f in s if f not in have]
        else:
            todo = s
        print(f"{b}: src={len(s)} dst_before={len(have)} todo={len(todo)}", flush=True)
        # DONE.json last so its presence means complete
        todo.sort(key=lambda f: f == "DONE.json")
        tars = [f for f in todo if f != "DONE.json"]
        with ThreadPoolExecutor(3) as ex:
            ok = list(ex.map(lambda f: one(b, f), tars))
        if all(ok) and "DONE.json" in todo:
            ok.append(one(b, "DONE.json"))
        d = ls(DST, f"/train_tar/buckets/{b}")
        print(f"{b}: {'OK' if all(ok) and len(d)==len(s) else 'FAIL'} dst={len(d)}/{len(s)}", flush=True)
        shutil.rmtree(os.path.join(TMP, b), ignore_errors=True)


main()
