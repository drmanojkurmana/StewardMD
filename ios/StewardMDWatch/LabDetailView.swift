import SwiftUI
import StewardMDWatchCore

/// Lab detail (design §05 + §13 annotated screen): severity header, big tabular
/// value, reference gauge, and a full-width Acknowledge that fires a success
/// haptic and updates optimistically (queued offline). Crown scrolls toward the
/// 7-day trend (delivered in Phase 3).
struct LabDetailView: View {
    let alert: LabAlert
    @EnvironmentObject private var labs: CriticalLabsModel
    @ObservedObject private var conn = WatchConnectivityManager.shared
    @Environment(\.dismiss) private var dismissDetail
    @State private var loggedAt: String?
    @State private var showInstruction = false
    @State private var sentNote: String?

    /// A shared-unit critical (gid+pid present) can carry a follow-up instruction to the team.
    private var isShared: Bool { (alert.groupId?.isEmpty == false) && (alert.patientId?.isEmpty == false) }

    private var tier: SMDHapticTier { NotificationParser.hapticTier(alert) }
    private var confirmed: Bool { labs.confirmedIDs.contains(alert.id) && !conn.pending(lab: alert.id) }
    private var acknowledged: Bool { labs.isAcknowledged(alert.id) }
    private var isReviewOnly: Bool { alert.id.hasPrefix("icu-review-") }

    private var timestampInfo: (text: String, isStale: Bool, isUnknown: Bool) {
        guard let ts = alert.ts, ts > 0 else {
            return ("Result time unknown", false, true)
        }
        let date = Date(timeIntervalSince1970: ts)
        let stale = StalenessPolicy.isStale(asOf: date)
        let label = "Result \(StalenessPolicy.asOfLabel(date))"
        return (stale ? "\(label) (stale)" : label, stale, false)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: SMDSpacing.s) {
                SeverityChip(tier: tier, text: tier == .critical ? "CRITICAL" : "ABNORMAL")

                // LabAlert does not carry specimen type, so display only the analyte name.
                Text(alert.analyte)
                    .font(.caption).foregroundStyle(SMDPalette.text2.color)

                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(alert.value)
                        .font(Double(alert.value) == nil ? .body : .system(.largeTitle, design: .rounded).bold())
                        .monospacedDigit()
                        .foregroundStyle(tier.color.color)
                    if let u = alert.units {
                        Text(u).font(.caption).foregroundStyle(SMDPalette.text2.color)
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityLabel("\(alert.analyte) \(alert.value)\(alert.units.map { " \($0)" } ?? "")")

                HStack(spacing: 4) {
                    Image(systemName: timestampInfo.isUnknown ? "clock.badge.questionmark"
                          : (timestampInfo.isStale ? "exclamationmark.triangle.fill" : "clock"))
                        .font(.caption2)
                        .accessibilityHidden(true)
                    Text(timestampInfo.text)
                        .font(.caption2)
                }
                .foregroundStyle(timestampInfo.isStale ? SMDPalette.warning.color : SMDPalette.text2.color)
                .accessibilityElement(children: .combine)

                if let (lo, hi) = parsedRange, let v = Double(numeric(alert.value)) {
                    ReferenceGauge(value: v, low: lo, high: hi)
                    if let r = alert.refRange {
                        Text("Range \(r)").font(.caption2).foregroundStyle(SMDPalette.text2.color)
                    }
                }

                if let trend = alert.trend, trend.count >= 2 {
                    Text("Recent trend (times not provided)")
                        .font(.caption2).foregroundStyle(SMDPalette.text2.color)
                    TrendSparkline(values: trend, tint: tier.color.color).frame(height: 32)
                    if let prev = trend.dropLast().last, let now = trend.last {
                        let d = now - prev
                        Text("Prev \(fmt(prev)) to \(fmt(now)) (\(d >= 0 ? "+" : "")\(fmt(d)))")
                            .font(.caption2).foregroundStyle(SMDPalette.text2.color)
                            .accessibilityLabel("Trend: previous \(fmt(prev)), latest \(fmt(now))")
                    }
                }

                if let p = alert.patientLabel {
                    Text(p).font(.caption2).foregroundStyle(SMDPalette.text2.color)
                }

                if isReviewOnly {
                    HStack(spacing: 4) {
                        Image(systemName: "eye")
                            .font(.caption2)
                            .accessibilityHidden(true)
                        Text("Review only. No action available on watch.")
                            .font(.caption2)
                    }
                    .foregroundStyle(SMDPalette.info.color)
                    .padding(SMDSpacing.s)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(SMDPalette.surface.color, in: RoundedRectangle(cornerRadius: SMDSpacing.radiusChip))
                    .accessibilityElement(children: .combine)
                } else {
                    acknowledgeButton
                    if confirmed {
                        Label("Confirmed", systemImage: "checkmark.circle.fill")
                            .font(.caption).foregroundStyle(SMDPalette.success.color)
                    } else if acknowledged {
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 4) {
                                Image(systemName: conn.isReachable ? "clock" : "clock.badge.exclamationmark")
                                    .font(.caption2)
                                    .accessibilityHidden(true)
                                Text(loggedAt.map { "Saved locally at \($0). Sync confirmation pending." }
                                     ?? "Saved on this watch. Sync confirmation pending.")
                                    .font(.caption2)
                            }
                            if !conn.isReachable {
                                Text("iPhone not connected. Queued for sync.")
                                    .font(.system(size: 10))
                            }
                        }
                        .foregroundStyle(SMDPalette.warning.color)
                        .accessibilityElement(children: .combine)
                    }
                    if confirmed && isShared {
                        Button {
                            showInstruction = true
                        } label: {
                            Label("Give instruction", systemImage: "text.bubble")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .tint(SMDPalette.accent.color)
                    }
                    if let note = sentNote {
                        Text(note).font(.caption2).foregroundStyle(SMDPalette.success.color)
                    }
                }
            }
            .padding(SMDSpacing.screenMargin)
        }
        .navigationTitle(alert.analyte)
        .onChange(of: labs.labs) { _, entries in
            if !entries.contains(alert) {
                showInstruction = false
                dismissDetail()
            }
        }
        .safeAreaInset(edge: .top) { ConnectivityBanner() }
        .sheet(isPresented: $showInstruction) {
            InstructionEntryView(alert: alert) { note in sentNote = note }
        }
    }

    @ViewBuilder private var acknowledgeButton: some View {
        Button {
            Task {
                await labs.acknowledge(alert)
                HapticManager.play(.success)
                loggedAt = timeNow()

            }
        } label: {
            Text(confirmed ? "Acknowledged" : acknowledged ? "Saved locally" : "Acknowledge")
                .frame(maxWidth: .infinity)
                .frame(minHeight: SMDSpacing.minTapTarget - 12)
        }
        .buttonStyle(.borderedProminent)
        .tint(acknowledged ? SMDPalette.warning.color : SMDPalette.critical.color)
        .disabled(acknowledged || !labs.labs.contains(alert))
        .accessibilityHint(confirmed ? "Confirmed by server" : acknowledged ? "Saved on watch. Server confirmation is not verified." : "Saves acknowledgement locally and queues it for sync")
    }

    // MARK: helpers
    private var parsedRange: (Double, Double)? {
        guard let r = alert.refRange else { return nil }
        let parts = r.replacingOccurrences(of: "–", with: "-")
            .split(separator: "-").map { numeric(String($0)) }
        guard parts.count == 2, let lo = Double(parts[0]), let hi = Double(parts[1]) else { return nil }
        return (lo, hi)
    }
    private func numeric(_ s: String) -> String {
        s.filter { "0123456789.".contains($0) }
    }
    private func fmt(_ v: Double) -> String { String(format: "%g", v) }
    private func timeNow() -> String {
        let c = Calendar.current.dateComponents([.hour, .minute], from: Date())
        return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
    }
}

/// Dictate or type a round instruction to the team after acknowledging a critical value. watchOS's
/// TextField brings up Scribble / dictation / emoji natively, so voice-to-text needs no extra code.
/// Sends via AppAPI → the backend writes a pending instruction + audit event and pushes the unit.
private struct InstructionEntryView: View {
    let alert: LabAlert
    var onSent: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var sending = false
    @State private var error: String?

    @State private var confirming = false
    @State private var operationID = UUID().uuidString
    @State private var attempted = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: SMDSpacing.s) {
                Text("Instruction to team").font(.headline)
                Text("\(alert.analyte) \(alert.value)\(alert.units.map { " " + $0 } ?? "")")
                    .font(.caption2).foregroundStyle(SMDPalette.text2.color)

                TextField("Type or dictate…", text: $text)
                    .textFieldStyle(.plain)

                    .disabled(attempted || sending)
                if text.utf16.count > 400 {
                    Text("Shorten the instruction to 400 characters.").font(.caption)
                }

                if let e = error {
                    Text(e).font(.caption2).foregroundStyle(SMDPalette.critical.color)
                }

                Button { confirming = true } label: {
                    Text(sending ? "Sending..." : "Send to team").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(SMDPalette.accent.color)
                .disabled(sending || text.utf16.count > 400 || text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .alert("Send instruction?", isPresented: $confirming) {
                    Button("Send") { send() }
                    Button("Cancel", role: .cancel) {}
                } message: {
                    Text((alert.patientLabel ?? "Patient unknown") + "\n" + text)
                }
            }
            .padding(SMDSpacing.screenMargin)
        }
    }

    private func send() {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, let gid = alert.groupId, let pid = alert.patientId else { return }
        guard !sending, t.utf16.count <= 400, let patient = alert.patientLabel, !patient.isEmpty,
              WatchServices.labs.labs.contains(alert),
              let session = WatchServices.store.loadSession(), session.isValid,
              session.uid == WatchServices.labs.accountID, let token = session.idToken else {
            error = "Check the patient and sign-in on iPhone."
            return
        }
        let api = AppAPI(client: APIClient(tokenProvider: WatchToken(value: token)))
        attempted = true
        sending = true
        error = nil
        Task {
            do {
                try await api.postInstruction(gid: gid, pid: pid, text: t, priority: "high", operationId: operationID)
                HapticManager.play(.success)
                onSent("Instruction sent to team")
                dismiss()
            } catch {
                self.error = "Delivery unconfirmed. Check the timeline or retry this instruction."
                self.sending = false
            }
        }
    }
}

/// A lightweight line sparkline for a lab trend (oldest→newest), drawn with Path
/// so it needs no charting framework.
private struct TrendSparkline: View {
    let values: [Double]
    let tint: Color
    var body: some View {
        GeometryReader { geo in
            let mn = values.min() ?? 0, mx = values.max() ?? 1
            let range = (mx - mn) == 0 ? 1 : (mx - mn)
            let w = geo.size.width, h = geo.size.height
            Path { p in
                for (i, v) in values.enumerated() {
                    let x = values.count == 1 ? 0 : w * CGFloat(i) / CGFloat(values.count - 1)
                    let y = h - h * CGFloat((v - mn) / range)
                    if i == 0 { p.move(to: CGPoint(x: x, y: y)) } else { p.addLine(to: CGPoint(x: x, y: y)) }
                }
            }
            .stroke(tint, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
        }
        .accessibilityHidden(true)
    }
}
