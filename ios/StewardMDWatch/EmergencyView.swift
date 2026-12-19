import SwiftUI
import StewardMDWatchCore

/// Emergency hub (design 01 and 06). Routes directly to Code Blue, the sepsis
/// 1-hour bundle, ABG interpreter, and procedure timer. Also reachable via
/// Siri or the Action button.
struct EmergencyView: View {
    @ScaledMetric(relativeTo: .footnote) private var iconContainerSize: CGFloat = 30

    var body: some View {
        ScrollView {
            VStack(spacing: 5) {
                row("Code Blue", "CPR timer", "bolt.heart.fill", SMDPalette.critical, .codeBlue)
                row("Sepsis bundle", "1-hour timer", "hourglass", SMDPalette.warning, .sepsis)
                row("ABG interpreter", "Offline", "wind", SMDPalette.info, .abg)
                row("Procedure timer", "Stopwatch", "stopwatch", SMDPalette.teal, .procedure)
            }
            .padding(.horizontal, 4)
            .padding(.bottom, 8)
        }
        .background(Color.black)
        .navigationTitle("Emergency")
    }

    private func row(_ title: String, _ subtitle: String, _ symbol: String, _ color: SMDColor,
                     _ route: EmergencyRoute) -> some View {
        NavigationLink(value: route) {
            HStack(alignment: .center, spacing: SMDSpacing.s) {
                Image(systemName: symbol)
                    .font(.system(.footnote, design: .rounded, weight: .semibold))
                    .foregroundStyle(color.color)
                    .frame(width: iconContainerSize, height: iconContainerSize)
                    .background(color.color.opacity(0.18), in: Circle())
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.system(.body, design: .rounded, weight: .semibold))
                        .foregroundStyle(SMDPalette.text1.color)
                        .fixedSize(horizontal: false, vertical: true)

                    Text(subtitle)
                        .font(.system(.caption2, design: .rounded))
                        .foregroundStyle(SMDPalette.text2.color)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .multilineTextAlignment(.leading)

                Spacer(minLength: 0)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: 15, style: .continuous)
                    .fill(SMDPalette.surface.color)
            )
            .contentShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
            .accessibilityElement(children: .combine)
        }
        .buttonStyle(.plain)
    }
}
