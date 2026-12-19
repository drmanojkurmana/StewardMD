import SwiftUI
import StewardMDWatchCore

/// Ward Sync census (design §05): occupancy ring + admissions / jobs / discharge
/// tiles. Reads the shared `GlanceState` (relayed from the iPhone) with honest
/// staleness.
struct WardSyncView: View {
    @State private var glance = AppGroupStore().loadGlance()

    private var timestampInfo: (text: String, isStale: Bool, isUnknown: Bool) {
        guard glance.updatedAt > 0 else {
            return ("Update time unknown", false, true)
        }
        let date = Date(timeIntervalSince1970: glance.updatedAt)
        let stale = StalenessPolicy.isStale(asOf: date)
        let label = StalenessPolicy.asOfLabel(date)
        return (stale ? "\(label) (stale)" : label, stale, false)
    }

    var body: some View {
        ScrollView {
            VStack(spacing: SMDSpacing.m) {
                Gauge(value: glance.censusFraction) {
                    Text("Beds")
                } currentValueLabel: {
                    Text("\(glance.censusOccupied)/\(glance.censusTotal)")
                        .monospacedDigit()
                }
                .gaugeStyle(.accessoryCircularCapacity)
                .tint(SMDPalette.teal.color)
                .frame(height: 90)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Bed occupancy")
                .accessibilityValue(glance.censusTotal > 0 ? "\(glance.censusOccupied) of \(glance.censusTotal) beds" : "No census synced")

                if glance.updatedAt <= 0 && glance.censusTotal == 0 {
                    Text("No census synced yet")
                        .font(.caption2).foregroundStyle(SMDPalette.text2.color)
                }

                HStack(spacing: SMDSpacing.s) {
                    tile("\(glance.patientCount)", "patients")
                    tile("\(glance.tasksDue)", "jobs")
                }

                HStack(spacing: 4) {
                    Image(systemName: timestampInfo.isUnknown ? "clock.badge.questionmark"
                          : (timestampInfo.isStale ? "exclamationmark.triangle.fill" : "clock"))
                        .font(.system(size: 10))
                        .accessibilityHidden(true)
                    Text(timestampInfo.text)
                        .font(.caption2)
                }
                .foregroundStyle(timestampInfo.isStale ? SMDPalette.warning.color : SMDPalette.text2.color)
                .accessibilityElement(children: .combine)
            }
            .padding(SMDSpacing.screenMargin)
        }
        .navigationTitle("Ward Sync")
        .safeAreaInset(edge: .top) { ConnectivityBanner() }
        .onAppear { glance = AppGroupStore().loadGlance() }
    }

    private func tile(_ value: String, _ label: String) -> some View {
        VStack(spacing: 2) {
            Text(value).font(.system(.title3, design: .rounded)).bold().monospacedDigit()
            Text(label).font(.caption2).foregroundStyle(SMDPalette.text2.color)
        }
        .frame(maxWidth: .infinity)
        .padding(SMDSpacing.s)
        .background(SMDPalette.surface.color, in: RoundedRectangle(cornerRadius: SMDSpacing.radiusCard))
        .accessibilityElement(children: .combine)
    }
}
