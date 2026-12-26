package in.stewardmd.pocketsteth;

import android.content.Context;
import android.os.StatFs;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;

public final class PocketStethStore {
    private static final long MIN_FREE_BYTES = 32L * 1024L * 1024L;
    private final File baseDir;
    private final File shareCacheDir;

    static native float[] nativeGetTrace(String path, String filter, int points);
    static native boolean nativeFilterWav(String inPath, String outPath, String filter);
    static native boolean nativeRepairWavHeader(String path);

    public PocketStethStore(Context context) {
        this.baseDir = new File(context.getNoBackupFilesDir(), "pocketsteth");
        if (!this.baseDir.exists()) {
            this.baseDir.mkdirs();
        }
        this.shareCacheDir = new File(context.getCacheDir(), "pocketsteth_share");
    }

    public File getBaseDir() {
        if (!baseDir.exists()) baseDir.mkdirs();
        return baseDir;
    }

    public File getShareCacheDir() {
        return shareCacheDir;
    }

    public String newRecordingId() {
        long ts = System.currentTimeMillis();
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        return "ps-" + ts + "-" + suffix;
    }

    public String isoNow() {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        return fmt.format(new Date());
    }

    private String safeId(String id) {
        if (id == null) return "";
        return id.replaceAll("[^A-Za-z0-9_-]", "");
    }

    public File wavFile(String id) {
        return new File(getBaseDir(), safeId(id) + ".wav");
    }

    public File jsonFile(String id) {
        return new File(getBaseDir(), safeId(id) + ".json");
    }

    public boolean hasSufficientStorage() {
        try {
            StatFs stat = new StatFs(getBaseDir().getAbsolutePath());
            return stat.getAvailableBytes() >= MIN_FREE_BYTES;
        } catch (Exception e) {
            return true;
        }
    }

    public void saveMeta(String id, JSObject meta) throws IOException {
        File out = jsonFile(id);
        byte[] bytes = meta.toString().getBytes(StandardCharsets.UTF_8);
        try (FileOutputStream fos = new FileOutputStream(out)) {
            fos.write(bytes);
            fos.getFD().sync();
        }
    }

    public JSObject loadMeta(String id) {
        File f = jsonFile(id);
        if (!f.exists()) return null;
        try {
            byte[] buf = new byte[(int) f.length()];
            try (FileInputStream fis = new FileInputStream(f)) {
                int read = fis.read(buf);
                if (read <= 0) return null;
                return new JSObject(new String(buf, 0, read, StandardCharsets.UTF_8));
            }
        } catch (Exception e) {
            return null;
        }
    }

    public void cleanupShareCache() {
        cleanDir(shareCacheDir);
        if (shareCacheDir.exists()) {
            shareCacheDir.delete();
        }
    }

    private int readWavSampleRate(File wav) {
        if (!wav.exists() || wav.length() < 28) return 48000;
        byte[] hdr = new byte[28];
        try (FileInputStream fis = new FileInputStream(wav)) {
            if (fis.read(hdr) < 28) return 48000;
            int sr = (hdr[24] & 0xFF)
                | ((hdr[25] & 0xFF) << 8)
                | ((hdr[26] & 0xFF) << 16)
                | ((hdr[27] & 0xFF) << 24);
            return sr > 0 ? sr : 48000;
        } catch (Exception e) {
            return 48000;
        }
    }

    private String isoFromMillis(long ms) {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        return fmt.format(new Date(ms));
    }

    public List<JSObject> listRecordings(String excludingId) {
        List<JSObject> list = new ArrayList<>();
        File[] files = getBaseDir().listFiles();
        if (files == null) return list;
        java.util.HashSet<String> seenIds = new java.util.HashSet<>();
        for (File f : files) {
            if (!f.getName().endsWith(".json")) continue;
            String id = f.getName().substring(0, f.getName().length() - 5);
            File wav = wavFile(id);
            if (!wav.exists()) continue;
            JSObject meta = loadMeta(id);
            if (meta == null) continue;
            seenIds.add(id);
            // Never open or mutate the WAV currently being recorded.
            if (!id.equals(excludingId)) {
                nativeRepairWavHeader(wav.getAbsolutePath());
                long actualBytes = wav.length();
                int sr = Math.max(1, meta.optInt("sampleRate", 48000));
                double actualDur = Math.max(0.0, (actualBytes - 44L) / 3.0 / sr);
                if (meta.optLong("bytes", -1) != actualBytes || Math.abs(meta.optDouble("durationSec", 0.0) - actualDur) > 0.05) {
                    meta.put("bytes", actualBytes);
                    meta.put("durationSec", actualDur);
                    try {
                        saveMeta(id, meta);
                    } catch (IOException ignored) {
                    }
                }
            }
            list.add(meta);
        }
        // Include orphan WAV files whose JSON sidecar is missing so they can be seen and deleted.
        for (File f : files) {
            if (!f.getName().endsWith(".wav")) continue;
            String id = f.getName().substring(0, f.getName().length() - 4);
            if (seenIds.contains(id) || id.equals(excludingId)) continue;
            nativeRepairWavHeader(f.getAbsolutePath());
            long actualBytes = f.length();
            if (actualBytes < 44L) continue;
            int sr = readWavSampleRate(f);
            double actualDur = Math.max(0.0, (actualBytes - 44L) / 3.0 / sr);
            JSObject meta = new JSObject();
            meta.put("id", id);
            meta.put("createdAt", isoFromMillis(f.lastModified()));
            meta.put("durationSec", actualDur);
            meta.put("sampleRate", sr);
            meta.put("bits", 24);
            meta.put("model", "");
            meta.put("os", "");
            meta.put("input", "");
            meta.put("source", "");
            meta.put("filter", "raw");
            meta.put("gainDb", 0.0);
            meta.put("site", "");
            meta.put("posture", "");
            meta.put("sessionId", "");
            meta.put("quality", "checking");
            meta.put("clippedPct", 0.0);
            meta.put("appVersion", "");
            meta.put("bytes", actualBytes);
            list.add(meta);
        }
        Collections.sort(list, (a, b) -> b.optString("createdAt", "").compareTo(a.optString("createdAt", "")));
        return list;
    }

    public boolean deleteRecording(String id) {
        File wav = wavFile(id);
        File json = jsonFile(id);
        if (wav.exists()) wav.delete();
        if (json.exists()) json.delete();
        return !wav.exists() && !json.exists();
    }

    public JSObject getTrace(String id, String filter, int points) {
        File wav = wavFile(id);
        if (!wav.exists()) return null;
        nativeRepairWavHeader(wav.getAbsolutePath());
        float[] packed = nativeGetTrace(wav.getAbsolutePath(), filter, Math.max(1, points));
        JSObject res = new JSObject();
        JSArray mins = new JSArray();
        JSArray maxs = new JSArray();
        if (packed == null || packed.length < 2) {
            res.put("min", mins);
            res.put("max", maxs);
            res.put("durationSec", 0.0);
            return res;
        }
        double dur = packed[0];
        int count = Math.round(packed[1]);
        for (int i = 0; i < count && (2 + count + i) < packed.length; i++) {
            try {
                mins.put((double) packed[2 + i]);
                maxs.put((double) packed[2 + count + i]);
            } catch (org.json.JSONException ignored) {
                mins.put(0);
                maxs.put(0);
            }
        }
        res.put("min", mins);
        res.put("max", maxs);
        res.put("durationSec", dur);
        return res;
    }

    public File[] prepareShareFiles(String id, String filter) throws IOException {
        cleanDir(shareCacheDir);
        if (!shareCacheDir.exists()) shareCacheDir.mkdirs();

        String safe = safeId(id);
        String label = ("raw".equals(filter) || "bell".equals(filter) || "diaphragm".equals(filter) || "wide".equals(filter))
            ? filter : "raw";
        File outWav = new File(shareCacheDir, safe + "-" + label + ".wav");
        File outJson = new File(shareCacheDir, safe + "-" + label + ".json");
        File srcWav = wavFile(id);
        nativeRepairWavHeader(srcWav.getAbsolutePath());

        if ("raw".equals(label)) {
            copyFile(srcWav, outWav);
        } else {
            if (!nativeFilterWav(srcWav.getAbsolutePath(), outWav.getAbsolutePath(), label)) {
                throw new IOException("Failed to filter recording for sharing.");
            }
        }

        JSObject meta = loadMeta(id);
        if (meta != null) {
            meta.put("filter", label);
            try (FileOutputStream fos = new FileOutputStream(outJson)) {
                fos.write(meta.toString().getBytes(StandardCharsets.UTF_8));
            }
        } else if (jsonFile(id).exists()) {
            copyFile(jsonFile(id), outJson);
        } else {
            JSObject fallback = new JSObject();
            fallback.put("id", safe);
            fallback.put("createdAt", isoNow());
            fallback.put("durationSec", 0.0);
            fallback.put("sampleRate", readWavSampleRate(srcWav));
            fallback.put("bits", 24);
            fallback.put("model", "");
            fallback.put("os", "");
            fallback.put("input", "");
            fallback.put("source", "");
            fallback.put("filter", label);
            fallback.put("gainDb", 0.0);
            fallback.put("site", "");
            fallback.put("posture", "");
            fallback.put("sessionId", "");
            fallback.put("quality", "checking");
            fallback.put("clippedPct", 0.0);
            fallback.put("appVersion", "");
            fallback.put("bytes", srcWav.length());
            try (FileOutputStream fos = new FileOutputStream(outJson)) {
                fos.write(fallback.toString().getBytes(StandardCharsets.UTF_8));
            }
        }
        return new File[] { outWav, outJson };
    }

    private void cleanDir(File dir) {
        if (!dir.exists()) return;
        File[] children = dir.listFiles();
        if (children != null) {
            for (File c : children) {
                c.delete();
            }
        }
    }

    private void copyFile(File src, File dst) throws IOException {
        try (FileInputStream fis = new FileInputStream(src);
             FileOutputStream fos = new FileOutputStream(dst)) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = fis.read(buf)) > 0) {
                fos.write(buf, 0, n);
            }
        }
    }
}
