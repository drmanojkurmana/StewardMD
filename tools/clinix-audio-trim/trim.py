import json, os, subprocess, sys
plan = json.load(open("tools/clinix-audio-trim/plan.json"))
assert len(plan) == 63, len(plan)
for f, p in plan.items():
    assert os.path.exists(f), f
    dst = f[:-4] + "_trim1.mp4"
    dur = p["end"] - p["start"]
    kbps = "40k" if "heart" in f else "48k"
    subprocess.check_call(["ffmpeg", "-y", "-v", "error", "-ss", str(p["start"]), "-to", str(p["end"]),
        "-i", f, "-map_metadata", "-1",
        "-af", f"afade=t=in:st=0:d=0.03,afade=t=out:st={max(0, dur - 0.03):.2f}:d=0.03",
        "-ac", "1", "-ar", "22050", "-c:a", "aac", "-b:a", kbps,
        "-movflags", "+faststart", dst])
    assert os.path.getsize(dst) > 10000, dst
print(len(plan), "trimmed")
