import SwiftUI
import StewardMDWatchCore

/// Bespoke Crown-driven input per calculator, with a live score and interpretation.
/// Runs offline on the watch; screening aid only.
struct CalculatorDetailView: View {
    let id: String

    var body: some View {
        Group {
            switch id {
            case "qsofa": QSOFACalc()
            case "shock": ShockCalc()
            case "gcs": GCSCalc()
            case "news2": NEWS2Calc()
            default: Text("Unknown calculator")
            }
        }
        .navigationTitle(CalculatorCatalog.def(id)?.name ?? "Calculator")
    }
}

private struct OfflineCalcBanner: View {
    var body: some View {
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
}

// MARK: qSOFA
private struct QSOFACalc: View {
    @State private var rr = false
    @State private var mentation = false
    @State private var sbp = false
    private var score: Int {
        CalculatorEngine.qSOFA(rr: rr ? 24 : 12, alteredMentation: mentation, sbp: sbp ? 90 : 120)
    }
    var body: some View {
        List {
            OfflineCalcBanner()
            Toggle("RR ≥ 22", isOn: $rr)
            Toggle("Altered mentation", isOn: $mentation)
            Toggle("SBP ≤ 100", isOn: $sbp)
            ScoreFooter(value: "\(score)/3",
                        tier: CalculatorEngine.qSOFAHighRisk(score) ? .warning : .success,
                        note: CalculatorEngine.qSOFAHighRisk(score) ? "High risk" : "Low risk")
        }
    }
}

// MARK: Shock index
private struct ShockCalc: View {
    @State private var hr = 90.0
    @State private var sbp = 120.0
    private var index: Double { CalculatorEngine.shockIndex(hr: Int(hr), sbp: Int(sbp)) }
    var body: some View {
        List {
            OfflineCalcBanner()
            CrownRow(label: "HR", unit: "bpm", value: $hr, range: 20...220, step: 1)
            CrownRow(label: "SBP", unit: "mmHg", value: $sbp, range: 40...260, step: 1)
            ScoreFooter(value: String(format: "%.2f", index),
                        tier: index >= 1.0 ? .warning : .success,
                        note: index >= 1.0 ? "Elevated" : "Normal")
        }
    }
}

// MARK: GCS
private struct GCSCalc: View {
    @State private var eye = 4
    @State private var verbal = 5
    @State private var motor = 6
    private var score: Int { CalculatorEngine.gcs(eye: eye, verbal: verbal, motor: motor) }
    var body: some View {
        List {
            OfflineCalcBanner()
            Stepper("Eye \(eye)", value: $eye, in: 1...4)
            Stepper("Verbal \(verbal)", value: $verbal, in: 1...5)
            Stepper("Motor \(motor)", value: $motor, in: 1...6)
            ScoreFooter(value: "\(score)/15",
                        tier: score <= 8 ? .critical : (score <= 12 ? .warning : .success),
                        note: score <= 8 ? "Severe" : (score <= 12 ? "Moderate" : "Mild"))
        }
    }
}

// MARK: NEWS2
private struct NEWS2Calc: View {
    @State private var rr = 16.0
    @State private var spo2 = 98.0
    @State private var sbp = 120.0
    @State private var pulse = 70.0
    @State private var temp = 37.0
    @State private var onOxygen = false
    @State private var alert = true
    private var score: Int {
        CalculatorEngine.news2(rr: Int(rr), spo2: Int(spo2), onOxygen: onOxygen,
                               sbp: Int(sbp), pulse: Int(pulse), alert: alert, tempC: temp)
    }
    var body: some View {
        List {
            OfflineCalcBanner()
            CrownRow(label: "RR", unit: "per min", value: $rr, range: 4...50, step: 1)
            CrownRow(label: "SpO₂", unit: "%", value: $spo2, range: 50...100, step: 1)
            CrownRow(label: "SBP", unit: "mmHg", value: $sbp, range: 40...260, step: 1)
            CrownRow(label: "Pulse", unit: "bpm", value: $pulse, range: 20...220, step: 1)
            CrownRow(label: "Temp", unit: "°C", value: $temp, range: 32...42, step: 0.1)
            Toggle("On oxygen", isOn: $onOxygen)
            Toggle("Alert (ACVPU)", isOn: $alert)
            ScoreFooter(value: "\(score)",
                        tier: score >= 7 ? .critical : (score >= 5 ? .warning : .success),
                        note: score >= 7 ? "High" : (score >= 5 ? "Medium" : "Low"))
        }
    }
}

// MARK: shared bits
private struct CrownRow: View {
    let label: String
    var unit: String = ""
    @Binding var value: Double
    let range: ClosedRange<Double>
    let step: Double

    private var formattedValue: String {
        step < 1 ? String(format: "%.1f", value) : "\(Int(value))"
    }

    var body: some View {
        HStack {
            Text(label)
            Spacer()
            Text(formattedValue)
                .monospacedDigit().foregroundStyle(SMDPalette.accent.color)
            if !unit.isEmpty {
                Text(unit).font(.caption2).foregroundStyle(SMDPalette.text2.color)
            }
        }
        .frame(minHeight: SMDSpacing.minTapTarget)
        .focusable()
        .digitalCrownRotation($value, from: range.lowerBound, through: range.upperBound,
                              by: step, sensitivity: .medium)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label)
        .accessibilityValue(unit.isEmpty ? formattedValue : "\(formattedValue) \(unit)")
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: value = min(range.upperBound, value + step)
            case .decrement: value = max(range.lowerBound, value - step)
            @unknown default: break
            }
        }
    }
}

private struct ScoreFooter: View {
    let value: String
    let tier: SMDHapticTier
    let note: String
    var body: some View {
        HStack {
            Text(value).font(.system(.title2, design: .rounded)).bold().monospacedDigit()
            Spacer()
            SeverityChip(tier: tier, text: note)
        }
        .listRowBackground(Color.clear)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Score \(value), \(note)")
    }
}
