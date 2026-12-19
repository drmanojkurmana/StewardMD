import SwiftUI
import StewardMDWatchCore

/// Critical Labs (design §05): ranked by urgency, not time. Crown scrolls; a tap
/// pushes the lab detail. Empty state per §13 component matrix.
struct CriticalLabsView: View {
    @EnvironmentObject private var labs: CriticalLabsModel
    @ObservedObject private var conn = WatchConnectivityManager.shared

    var body: some View {
        Group {
            if labs.labs.isEmpty {
                ContentUnavailableView("No critical results",
                                       systemImage: "checkmark.circle",
                                       description: Text("New critical results appear here when synced."))
            } else {
                List(labs.labs) { alert in
                    NavigationLink(value: alert) {
                        LabRow(alert: alert,
                               acknowledged: labs.isAcknowledged(alert.id),
                               confirmed: labs.confirmedIDs.contains(alert.id) && !conn.pending(lab: alert.id),
                               phoneReachable: conn.isReachable)
                    }
                    .listRowBackground(SMDPalette.surface.color)
                }
            }
        }
        .navigationTitle("Critical labs")
        .safeAreaInset(edge: .top) { ConnectivityBanner() }
    }
}

private struct LabRow: View {
    let alert: LabAlert
    let acknowledged: Bool
    let confirmed: Bool
    let phoneReachable: Bool
    private var tier: SMDHapticTier { NotificationParser.hapticTier(alert) }
    private var isReviewOnly: Bool { alert.id.hasPrefix("icu-review-") }

    private var timestampInfo: (text: String, isStale: Bool, isUnknown: Bool) {
        guard let ts = alert.ts, ts > 0 else {
            return ("Time unknown", false, true)
        }
        let date = Date(timeIntervalSince1970: ts)
        let stale = StalenessPolicy.isStale(asOf: date)
        let label = StalenessPolicy.asOfLabel(date)
        return (stale ? "\(label) (stale)" : label, stale, false)
    }

    private var ackText: String {
        confirmed ? "Confirmed" : phoneReachable ? "Ack pending" : "Ack queued"
    }

    private var accessibilitySummary: String {
        let sev = tier == .critical ? "Critical" : "Abnormal"
        let unitPart = alert.units.map { " \($0)" } ?? ""
        let patientPart = alert.patientLabel.map { ", \($0)" } ?? ""
        let statusPart: String
        if isReviewOnly {
            statusPart = ", review only, no action on watch"
        } else if acknowledged {
            statusPart = confirmed ? ", acknowledgement confirmed" : ", acknowledgement saved locally, confirmation pending"
        } else {
            statusPart = ", unacknowledged"
        }
        return "\(sev). \(alert.analyte) \(alert.value)\(unitPart)\(patientPart). \(timestampInfo.text)\(statusPart)"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 4) {
                SeverityChip(tier: tier, text: tier == .critical ? "CRITICAL" : "ABNORMAL")
                Spacer(minLength: 2)
                if isReviewOnly {
                    HStack(spacing: 2) {
                        Image(systemName: "eye")
                            .font(.system(size: 10))
                        Text("Review only").font(.system(size: 10, weight: .semibold))
                    }
                    .foregroundStyle(SMDPalette.info.color)
                } else if acknowledged {
                    HStack(spacing: 2) {
                        Image(systemName: confirmed ? "checkmark.circle" : phoneReachable ? "clock" : "clock.badge.exclamationmark")
                            .font(.system(size: 10))
                        Text(ackText).font(.system(size: 10, weight: .semibold))
                    }
                    .foregroundStyle(SMDPalette.warning.color)
                }
            }
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text(alert.analyte).font(.caption).foregroundStyle(SMDPalette.text2.color)
                Text(alert.value)
                    .font(Double(alert.value) == nil ? .caption : .system(.title3, design: .rounded)).bold().monospacedDigit()
                    .foregroundStyle(tier.color.color)
                if let u = alert.units {
                    Text(u).font(.caption2).foregroundStyle(SMDPalette.text2.color)
                }
            }
            if let p = alert.patientLabel {
                Text(p).font(.caption2).foregroundStyle(SMDPalette.text2.color)
            }
            HStack(spacing: 4) {
                Image(systemName: timestampInfo.isUnknown ? "clock.badge.questionmark"
                      : (timestampInfo.isStale ? "exclamationmark.triangle.fill" : "clock"))
                    .font(.system(size: 10))
                Text(timestampInfo.text)
                    .font(.system(size: 10))
            }
            .foregroundStyle(timestampInfo.isStale ? SMDPalette.warning.color : SMDPalette.text2.color)
        }
        .frame(minHeight: SMDSpacing.minTapTarget)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibilitySummary)
        .accessibilityHint("Opens result details")
    }
}
