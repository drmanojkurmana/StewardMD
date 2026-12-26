import Foundation
import AVFoundation
import PocketStethDSP

struct PocketStethRecordingMeta: Codable {
    var id: String
    var createdAt: String
    var durationSec: Double
    var sampleRate: Int
    var bits: Int
    var model: String
    var os: String
    var input: String
    var source: String
    var filter: String
    var gainDb: Double
    var site: String
    var posture: String
    var sessionId: String
    var quality: String
    var clippedPct: Double
    var appVersion: String
    var bytes: Int64

    func asDict() -> [String: Any] {
        return [
            "id": id,
            "createdAt": createdAt,
            "durationSec": durationSec,
            "sampleRate": sampleRate,
            "bits": bits,
            "model": model,
            "os": os,
            "input": input,
            "source": source,
            "filter": filter,
            "gainDb": gainDb,
            "site": site,
            "posture": posture,
            "sessionId": sessionId,
            "quality": quality,
            "clippedPct": clippedPct,
            "appVersion": appVersion,
            "bytes": bytes
        ]
    }
}

final class PocketStethStore {
    static let headerSize: UInt64 = 44

    let baseDir: URL
    let shareCacheDir: URL
    private let fm = FileManager.default
    private let iso: ISO8601DateFormatter

    init() {
        let appSupport = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? fm.temporaryDirectory
        baseDir = appSupport.appendingPathComponent("pocketsteth", isDirectory: true)
        shareCacheDir = fm.temporaryDirectory.appendingPathComponent("pocketsteth_share", isDirectory: true)
        iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        ensureDir(baseDir, protected: true)
    }

    private func ensureDir(_ url: URL, protected: Bool) {
        if !fm.fileExists(atPath: url.path) {
            try? fm.createDirectory(at: url, withIntermediateDirectories: true, attributes: nil)
        }
        var mutableUrl = url
        var resourceValues = URLResourceValues()
        resourceValues.isExcludedFromBackup = true
        try? mutableUrl.setResourceValues(resourceValues)
        if protected {
            try? fm.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: url.path)
        }
    }

    func hardenFile(_ url: URL) {
        var mutableUrl = url
        var resourceValues = URLResourceValues()
        resourceValues.isExcludedFromBackup = true
        try? mutableUrl.setResourceValues(resourceValues)
        try? fm.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: url.path)
    }

    func newRecordingId() -> String {
        let ts = Int(Date().timeIntervalSince1970 * 1000)
        let suffix = UUID().uuidString.prefix(8).lowercased()
        return "ps-\(ts)-\(suffix)"
    }

    func isoNow() -> String {
        return iso.string(from: Date())
    }

    func wavURL(for id: String) -> URL {
        return baseDir.appendingPathComponent("\(safeId(id)).wav")
    }

    func jsonURL(for id: String) -> URL {
        return baseDir.appendingPathComponent("\(safeId(id)).json")
    }

    private func safeId(_ id: String) -> String {
        return id.filter { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }
    }

    func hasSufficientStorage(minBytes: Int64 = 32 * 1024 * 1024) -> Bool {
        if let vals = try? baseDir.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]),
           let avail = vals.volumeAvailableCapacityForImportantUsage {
            return avail >= minBytes
        }
        if let attrs = try? fm.attributesOfFileSystem(forPath: baseDir.path),
           let free = attrs[.systemFreeSize] as? NSNumber {
            return free.int64Value >= minBytes
        }
        return true
    }

    func saveMeta(_ meta: PocketStethRecordingMeta) throws {
        ensureDir(baseDir, protected: true)
        let data = try JSONEncoder().encode(meta)
        let url = jsonURL(for: meta.id)
        try data.write(to: url, options: .atomic)
        hardenFile(url)
    }

    func loadMeta(id: String) -> PocketStethRecordingMeta? {
        let url = jsonURL(for: id)
        guard let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(PocketStethRecordingMeta.self, from: data)
    }

    // Repairs RIFF and data chunk sizes if the app terminated before stop() finalised the WAV.
    @discardableResult
    func repairWavHeaderIfNeeded(url: URL) -> (sampleRate: UInt32, dataBytes: UInt32)? {
        guard let handle = try? FileHandle(forUpdating: url) else { return nil }
        defer { try? handle.close() }
        guard let fileSize = try? handle.seekToEnd(), fileSize >= Self.headerSize else { return nil }
        let actualData = UInt32(min(UInt64(UInt32.max - 36), fileSize - Self.headerSize))
        try? handle.seek(toOffset: 0)
        guard let hdr = try? handle.read(upToCount: 44), hdr.count == 44 else { return nil }
        let sr = readLE32(hdr, offset: 24)
        let storedRiff = readLE32(hdr, offset: 4)
        let storedData = readLE32(hdr, offset: 40)
        let expectedRiff = 36 &+ actualData
        if storedRiff != expectedRiff || storedData != actualData {
            var newHdr = [UInt8](repeating: 0, count: 44)
            ps_wav_write_header(&newHdr, sr > 0 ? sr : 48000, actualData)
            try? handle.seek(toOffset: 0)
            try? handle.write(contentsOf: Data(newHdr))
        }
        return (sr > 0 ? sr : 48000, actualData)
    }

    func cleanupShareCache() {
        if fm.fileExists(atPath: shareCacheDir.path) {
            try? fm.removeItem(at: shareCacheDir)
        }
    }

    func listRecordings(excludingId: String? = nil) -> [PocketStethRecordingMeta] {
        ensureDir(baseDir, protected: true)
        guard let entries = try? fm.contentsOfDirectory(at: baseDir, includingPropertiesForKeys: [.creationDateKey, .contentModificationDateKey]) else {
            return []
        }
        var results: [PocketStethRecordingMeta] = []
        var seenIds = Set<String>()
        for url in entries where url.pathExtension == "json" {
            let id = url.deletingPathExtension().lastPathComponent
            let wav = wavURL(for: id)
            guard fm.fileExists(atPath: wav.path),
                  var meta = loadMeta(id: id) else {
                continue
            }
            seenIds.insert(id)
            // Never open or mutate the WAV currently being recorded.
            if id != excludingId, let info = repairWavHeaderIfNeeded(url: wav) {
                let bytes = Int64(Self.headerSize) + Int64(info.dataBytes)
                let frames = Double(info.dataBytes) / 3.0
                let sr = info.sampleRate > 0 ? Double(info.sampleRate) : Double(max(1, meta.sampleRate))
                let dur = frames / sr
                if meta.bytes != bytes || abs(meta.durationSec - dur) > 0.05 {
                    meta.bytes = bytes
                    meta.durationSec = dur
                    meta.sampleRate = Int(sr)
                    try? saveMeta(meta)
                }
            }
            results.append(meta)
        }
        // Include orphan WAV files whose JSON sidecar is missing so they can be seen and deleted.
        for url in entries where url.pathExtension == "wav" {
            let id = url.deletingPathExtension().lastPathComponent
            if seenIds.contains(id) || id == excludingId {
                continue
            }
            guard let info = repairWavHeaderIfNeeded(url: url) else {
                continue
            }
            let bytes = Int64(Self.headerSize) + Int64(info.dataBytes)
            let sr = info.sampleRate > 0 ? Double(info.sampleRate) : 48000.0
            let dur = (Double(info.dataBytes) / 3.0) / sr
            let vals = try? url.resourceValues(forKeys: [.creationDateKey, .contentModificationDateKey])
            let created = (vals?.creationDate ?? vals?.contentModificationDate).map { iso.string(from: $0) } ?? isoNow()
            results.append(PocketStethRecordingMeta(
                id: id,
                createdAt: created,
                durationSec: dur,
                sampleRate: Int(sr),
                bits: 24,
                model: "",
                os: "",
                input: "",
                source: "",
                filter: "raw",
                gainDb: 0,
                site: "",
                posture: "",
                sessionId: "",
                quality: "checking",
                clippedPct: 0,
                appVersion: "",
                bytes: bytes
            ))
        }
        return results.sorted { $0.createdAt > $1.createdAt }
    }

    func deleteRecording(id: String) -> Bool {
        let wav = wavURL(for: id)
        let json = jsonURL(for: id)
        if fm.fileExists(atPath: wav.path) {
            try? fm.removeItem(at: wav)
        }
        if fm.fileExists(atPath: json.path) {
            try? fm.removeItem(at: json)
        }
        return !fm.fileExists(atPath: wav.path) && !fm.fileExists(atPath: json.path)
    }

    func readWavSamples(id: String) throws -> (samples: [Float], sampleRate: Double) {
        let url = wavURL(for: id)
        let info = repairWavHeaderIfNeeded(url: url)
        let raw = try Data(contentsOf: url)
        guard raw.count > Int(Self.headerSize) else {
            return ([], Double(info?.sampleRate ?? 48000))
        }
        let sampleRate = Double(info?.sampleRate ?? readLE32(raw, offset: 24))
        let dataBytes = raw.count - Int(Self.headerSize)
        let frames = dataBytes / 3
        var samples = [Float](repeating: 0, count: frames)
        raw.withUnsafeBytes { ptr in
            guard let base = ptr.baseAddress?.assumingMemoryBound(to: UInt8.self) else { return }
            ps_wav_decode_i24(base.advanced(by: Int(Self.headerSize)), &samples, frames)
        }
        return (samples, sampleRate > 0 ? sampleRate : 48000.0)
    }

    func getTrace(id: String, filterName: String, points: Int) throws -> (minVals: [Float], maxVals: [Float], durationSec: Double) {
        let (raw, sr) = try readWavSamples(id: id)
        if raw.isEmpty {
            return ([], [], 0.0)
        }
        let filterId = ps_filter_from_name(filterName)
        var signal = raw
        if filterId != PS_FILTER_RAW {
            signal = [Float](repeating: 0, count: raw.count)
            ps_dsp_filter_offline(sr, filterId, raw, &signal, raw.count)
        }
        let target = max(1, min(points, signal.count))
        var mins = [Float](repeating: 0, count: target)
        var maxs = [Float](repeating: 0, count: target)
        for i in 0..<target {
            let start = (i * signal.count) / target
            let end = max(start + 1, ((i + 1) * signal.count) / target)
            var lo = signal[start]
            var hi = signal[start]
            if end > start + 1 {
                for j in (start + 1)..<min(end, signal.count) {
                    let v = signal[j]
                    if v < lo { lo = v }
                    if v > hi { hi = v }
                }
            }
            mins[i] = max(-1.0, min(1.0, lo))
            maxs[i] = max(-1.0, min(1.0, hi))
        }
        return (mins, maxs, Double(raw.count) / sr)
    }

    func prepareShareURLs(id: String, filterName: String) throws -> [URL] {
        if fm.fileExists(atPath: shareCacheDir.path) {
            try? fm.removeItem(at: shareCacheDir)
        }
        ensureDir(shareCacheDir, protected: false)

        let safe = safeId(id)
        let filterId = ps_filter_from_name(filterName)
        let label = String(cString: ps_filter_name(filterId))
        let outWav = shareCacheDir.appendingPathComponent("\(safe)-\(label).wav")
        let outJson = shareCacheDir.appendingPathComponent("\(safe)-\(label).json")

        if filterId == PS_FILTER_RAW {
            try fm.copyItem(at: wavURL(for: id), to: outWav)
        } else {
            let (raw, sr) = try readWavSamples(id: id)
            var filtered = [Float](repeating: 0, count: raw.count)
            ps_dsp_filter_offline(sr, filterId, raw, &filtered, raw.count)
            let dataBytes = raw.count * 3
            var outData = Data(count: 44 + dataBytes)
            outData.withUnsafeMutableBytes { ptr in
                guard let base = ptr.baseAddress?.assumingMemoryBound(to: UInt8.self) else { return }
                ps_wav_write_header(base, UInt32(sr), UInt32(dataBytes))
                ps_wav_encode_i24(filtered, base.advanced(by: 44), filtered.count)
            }
            try outData.write(to: outWav, options: .atomic)
        }

        if var meta = loadMeta(id: id) {
            meta.filter = label
            let jsonData = try JSONEncoder().encode(meta)
            try jsonData.write(to: outJson, options: .atomic)
        } else if fm.fileExists(atPath: jsonURL(for: id).path) {
            try fm.copyItem(at: jsonURL(for: id), to: outJson)
        } else {
            let fallback = PocketStethRecordingMeta(
                id: safe,
                createdAt: isoNow(),
                durationSec: 0,
                sampleRate: 48000,
                bits: 24,
                model: "",
                os: "",
                input: "",
                source: "",
                filter: label,
                gainDb: 0,
                site: "",
                posture: "",
                sessionId: "",
                quality: "checking",
                clippedPct: 0,
                appVersion: "",
                bytes: 0
            )
            let jsonData = try JSONEncoder().encode(fallback)
            try jsonData.write(to: outJson, options: .atomic)
        }

        return [outWav, outJson]
    }

    private func readLE32(_ data: Data, offset: Int) -> UInt32 {
        guard data.count >= offset + 4 else { return 0 }
        let b0 = UInt32(data[data.startIndex + offset])
        let b1 = UInt32(data[data.startIndex + offset + 1]) << 8
        let b2 = UInt32(data[data.startIndex + offset + 2]) << 16
        let b3 = UInt32(data[data.startIndex + offset + 3]) << 24
        return b0 | b1 | b2 | b3
    }
}
