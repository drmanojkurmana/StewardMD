import SwiftUI
import StewardMDWatchCore

/// ABG quick interpreter: Crown-dial pH, CO2, and HCO3 for disorder,
/// compensation, and anion gap. Runs offline with no patient data.
struct ABGView: View {
    @StateObject private var model = ABGModel()

    var body: some View {
        List {
            Section {
                HStack(spacing: 4) {
                    Image(systemName: "checkmark.circle")
                        .font(.system(size: 10))
                        .accessibilityHidden(true)
                    Text("Runs offline on watch")
                        .font(.system(size: 10, weight: .semibold))
                }
                .foregroundStyle(SMDPalette.success.color)
                .listRowBackground(Color.clear)
                .accessibilityElement(children: .combine)
            }
            crownRow("pH", unit: "", field: $model.pH, decimals: 2)
            crownRow("CO₂", unit: "kPa", field: $model.pCO2, decimals: 1)
            crownRow("HCO₃", unit: "mEq/L", field: $model.hco3, decimals: 0)

            VStack(alignment: .leading, spacing: 3) {
                Text(model.result.primary.rawValue)
                    .font(.headline).foregroundStyle(SMDPalette.info.color)
                Text(model.result.compensation.rawValue)
                    .font(.caption2).foregroundStyle(SMDPalette.text2.color)
                if let ag = model.result.anionGap {
                    Text("Anion gap \(Int(ag))\(model.result.raisedAnionGap ? " (raised)" : "")")
                        .font(.caption2).foregroundStyle(SMDPalette.text2.color)
                }
            }
            .listRowBackground(SMDPalette.surface.color)
            .accessibilityElement(children: .combine)
        }
        .navigationTitle("ABG")
    }

    // Bounds come from the model's CrownField so UI and scoring never drift.
    private func crownRow(_ label: String, unit: String, field: Binding<CrownField>, decimals: Int) -> some View {
        let f = field.wrappedValue
        let valueText = String(format: "%.\(decimals)f", f.value)
        return HStack {
            Text(label)
            Spacer()
            Text(valueText)
                .monospacedDigit().foregroundStyle(SMDPalette.accent.color)
            if !unit.isEmpty {
                Text(unit).font(.caption2).foregroundStyle(SMDPalette.text2.color)
            }
        }
        .frame(minHeight: SMDSpacing.minTapTarget)
        .focusable()
        .digitalCrownRotation(field.value, from: f.min, through: f.max, by: f.step, sensitivity: .medium)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label)
        .accessibilityValue(unit.isEmpty ? valueText : "\(valueText) \(unit)")
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: field.wrappedValue.value = min(f.max, f.value + f.step)
            case .decrement: field.wrappedValue.value = max(f.min, f.value - f.step)
            @unknown default: break
            }
        }
    }
}
