import SwiftUI
import StewardMDWatchCore

/// Handover assistant (design §06): the auto-assembled sick-list — flagged first
/// — ticked off as you hand over. SBAR-ready, transferable to the incoming team.
struct HandoverView: View {
    @EnvironmentObject private var watchlist: WatchlistModel
    @StateObject private var model = HandoverModel()

    var body: some View {
        List {
            ForEach(model.items) { entry in
                Button {
                    model.toggle(entry.id); HapticManager.play(.success)
                } label: {
                    HStack(spacing: SMDSpacing.s) {
                        Image(systemName: model.isHandedOff(entry.id) ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(model.isHandedOff(entry.id) ? SMDPalette.success.color : SMDPalette.text2.color)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(entry.name).foregroundStyle(SMDPalette.text1.color)
                            let sub = [entry.unit, entry.bed.map { "Bed \($0)" }, entry.flag]
                                .compactMap { $0 }.joined(separator: " · ")
                            if !sub.isEmpty {
                                Text(sub).font(.caption2).foregroundStyle(entry.severity.color.color)
                            }
                            let timeText: String = {
                                guard let ts = entry.updatedAt, ts > 0 else { return "Time unknown" }
                                let date = Date(timeIntervalSince1970: ts)
                                let label = StalenessPolicy.asOfLabel(date)
                                return StalenessPolicy.isStale(asOf: date) ? "\(label) (stale)" : label
                            }()
                            Text(timeText).font(.system(size: 10)).foregroundStyle(SMDPalette.text2.color)
                        }
                    }
                    .frame(minHeight: SMDSpacing.minTapTarget)
                }
                .buttonStyle(.plain)
                .listRowBackground(SMDPalette.surface.color)
                .accessibilityElement(children: .combine)
                .accessibilityValue(model.isHandedOff(entry.id) ? "Handed off" : "Not handed off")
            }
            Text(model.footer)
                .font(.caption2).foregroundStyle(SMDPalette.text2.color)
                .listRowBackground(Color.clear)
        }
        .navigationTitle("Handover")
        .safeAreaInset(edge: .top) { ConnectivityBanner() }
        .onAppear { model.assemble(from: watchlist.entries) }
    }
}
