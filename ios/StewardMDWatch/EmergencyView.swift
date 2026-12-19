import SwiftUI
import StewardMDWatchCore

/// Emergency hub (design §01 "born on the wrist" + §06). Code Blue, the sepsis
/// 1-hour bundle, ABG interpreter, and a procedure stopwatch — each one push
/// away. Also reachable via Siri / the Action button.
struct EmergencyView: View {
    var body: some View {
        List {
            row("Code Blue", "Timer and CPR assist", "bolt.heart.fill", SMDPalette.critical, .codeBlue)
            row("Sepsis 1-hr bundle", "Offline countdown and checklist", "hourglass", SMDPalette.warning, .sepsis)
            row("ABG interpreter", "Runs offline on watch", "wind", SMDPalette.info, .abg)
            row("Procedure timer", "Offline count-up timer", "stopwatch", SMDPalette.teal, .procedure)
        }
        .navigationTitle("Emergency")
    }

    private func row(_ title: String, _ subtitle: String, _ symbol: String, _ color: SMDColor,
                     _ route: EmergencyRoute) -> some View {
        NavigationLink(value: route) {
            HStack(spacing: SMDSpacing.s) {
                Image(systemName: symbol)
                    .foregroundStyle(color.color)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.headline).foregroundStyle(SMDPalette.text1.color)
                    Text(subtitle).font(.caption2).foregroundStyle(SMDPalette.text2.color)
                }
            }
            .frame(minHeight: SMDSpacing.minTapTarget)
            .accessibilityElement(children: .combine)
        }
        .listRowBackground(SMDPalette.surface.color)
    }
}
