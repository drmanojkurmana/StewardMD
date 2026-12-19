import SwiftUI
import StewardMDWatchCore

/// Calculators (design §05):
///  • "Offline" — native formulas that run on the wrist with no phone.
///  • "From your phone" — calculators the doctor starred on the phone; computed on
///    the phone (watchOS lacks JavaScriptCore) and shown here when it's reachable.
///  • "Built-in" — the original bespoke quick scores.
struct CalculatorsView: View {
    @EnvironmentObject private var calcs: CalcsModel
    @ObservedObject private var conn = WatchConnectivityManager.shared

    var body: some View {
        List {
            Section("Offline on watch") {
                ForEach(CalculatorCatalog.all) { def in
                    NavigationLink(value: CalcRoute(id: def.id)) {
                        calcRow(def.name, def.subtitle, badge: "Offline", badgeColor: SMDPalette.success)
                    }
                    .listRowBackground(SMDPalette.surface.color)
                }
                ForEach(NativeCalcCatalog.all) { c in
                    NavigationLink {
                        CalcRunnerView(title: c.title, inputs: c.inputs, requiresPhone: false) { c.compute($0) }
                    } label: {
                        calcRow(c.title, c.category, badge: "Offline", badgeColor: SMDPalette.success)
                    }
                    .listRowBackground(SMDPalette.surface.color)
                }
            }

            Section("Requires iPhone nearby") {
                if calcs.calcs.isEmpty {
                    Text("Star calculators in the phone app to use them here when your iPhone is nearby.")
                        .font(.caption2).foregroundStyle(SMDPalette.text2.color)
                        .listRowBackground(SMDPalette.surface.color)
                } else {
                    ForEach(calcs.calcs) { c in
                        NavigationLink {
                            CalcRunnerView(title: c.title, inputs: c.inputs, requiresPhone: true) { values in
                                await WatchConnectivityManager.shared.computeOnPhone(src: c.computeSrc, values: values)
                            }
                        } label: {
                            calcRow(c.title, c.category ?? "",
                                    badge: conn.isReachable ? "iPhone" : "Needs phone",
                                    badgeColor: conn.isReachable ? SMDPalette.info : SMDPalette.warning,
                                    unavailable: !conn.isReachable)
                        }
                        .listRowBackground(SMDPalette.surface.color)
                    }
                }
            }

            Section {
                Text("Screening aid only. Verify doses and clinical decisions independently.")
                    .font(.system(size: 10))
                    .foregroundStyle(SMDPalette.text2.color)
                    .listRowBackground(Color.clear)
            }
        }
        .navigationTitle("Calculators")
        .safeAreaInset(edge: .top) { ConnectivityBanner() }
    }

    private func calcRow(_ title: String, _ sub: String,
                         badge: String, badgeColor: SMDColor,
                         unavailable: Bool = false) -> some View {
        HStack(spacing: SMDSpacing.xs) {
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(.headline).foregroundStyle(SMDPalette.text1.color)
                if !sub.isEmpty {
                    Text(sub).font(.caption2).foregroundStyle(SMDPalette.text2.color)
                }
                if unavailable {
                    Text("Needs iPhone to compute")
                        .font(.system(size: 10))
                        .foregroundStyle(SMDPalette.warning.color)
                }
            }
            Spacer(minLength: 4)
            Text(unavailable ? "Needs phone" : badge)
                .font(.system(size: 10, weight: .semibold))
                .foregroundStyle(badgeColor.color)
        }
        .frame(minHeight: SMDSpacing.minTapTarget)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(title)\(sub.isEmpty ? "" : ", \(sub)"). \(unavailable ? "Needs iPhone connected to compute" : (badge == "Offline" ? "Runs offline on watch" : "Runs on iPhone"))")
    }
}

/// Generic calculator screen: renders declared inputs and shows a live result
/// from the (async) `compute`. Native calcs return instantly; relayed favorites
/// await the phone.
struct CalcRunnerView: View {
    let title: String
    let inputs: [CalcField]
    var requiresPhone: Bool = false
    let compute: ([String: Any]) async -> CalcOutput

    @ObservedObject private var conn = WatchConnectivityManager.shared
    @State private var numbers: [String: Double] = [:]
    @State private var selects: [String: String] = [:]
    @State private var checks: [String: Bool] = [:]
    @State private var output: CalcOutput?

    private var values: [String: Any] {
        var v: [String: Any] = [:]
        numbers.forEach { v[$0.key] = $0.value }
        selects.forEach { v[$0.key] = $0.value }
        checks.forEach { v[$0.key] = $0.value }
        return v
    }
    // Recompute whenever any input changes (drives `.task(id:)`).
    private var signature: String {
        numbers.sorted { $0.key < $1.key }.map { "\($0.key)=\($0.value)" }.joined(separator: ",")
        + "|" + selects.sorted { $0.key < $1.key }.map { "\($0.key)=\($0.value)" }.joined(separator: ",")
        + "|" + checks.sorted { $0.key < $1.key }.map { "\($0.key)=\($0.value)" }.joined(separator: ",")
    }

    var body: some View {
        List {
            Section {
                HStack(spacing: 4) {
                    Image(systemName: requiresPhone ? (conn.isReachable ? "iphone" : "iphone.slash") : "checkmark.circle")
                        .font(.system(size: 10))
                        .accessibilityHidden(true)
                    Text(requiresPhone
                         ? (conn.isReachable ? "Runs on iPhone" : "iPhone not connected. Cannot compute.")
                         : "Runs offline on watch")
                        .font(.system(size: 10, weight: .semibold))
                }
                .foregroundStyle(requiresPhone
                                 ? (conn.isReachable ? SMDPalette.info.color : SMDPalette.warning.color)
                                 : SMDPalette.success.color)
                .listRowBackground(Color.clear)
            }
            ForEach(inputs) { field(for: $0) }
            resultFooter
        }
        .navigationTitle(title)
        .onAppear(perform: seedDefaults)
        .task(id: signature) { output = await compute(values) }
    }

    @ViewBuilder private func field(for f: CalcField) -> some View {
        switch f.type {
        case "check":
            Toggle(f.label, isOn: Binding(get: { checks[f.id] ?? false }, set: { checks[f.id] = $0 }))
                .listRowBackground(SMDPalette.surface.color)
        case "select":
            Picker(f.label, selection: Binding(
                get: { selects[f.id] ?? (f.opts?.first?.v ?? "") },
                set: { selects[f.id] = $0 })) {
                ForEach(f.opts ?? [], id: \.v) { Text($0.t).tag($0.v) }
            }
            .listRowBackground(SMDPalette.surface.color)
        default:
            HStack {
                Text(f.label).font(.caption)
                Spacer()
                TextField("Value", value: Binding(
                    get: { numbers[f.id] ?? (f.def ?? 0) },
                    set: { numbers[f.id] = $0 }), format: .number)
                    .multilineTextAlignment(.trailing).frame(maxWidth: 70)
                    .accessibilityLabel(f.unit.map { "\(f.label) in \($0)" } ?? f.label)
                if let u = f.unit, !u.isEmpty {
                    Text(u).font(.caption2).foregroundStyle(SMDPalette.text2.color)
                }
            }
            .listRowBackground(SMDPalette.surface.color)
        }
    }

    @ViewBuilder private var resultFooter: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let output {
                if let err = output.error {
                    Text(err).font(.caption).foregroundStyle(SMDPalette.warning.color)
                } else {
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text(output.value).font(.system(.title2, design: .rounded)).bold().monospacedDigit()
                            .foregroundStyle(SMDPalette.accent.color)
                        if !output.unit.isEmpty {
                            Text(output.unit).font(.caption2).foregroundStyle(SMDPalette.text2.color)
                        }
                    }
                    if !output.interp.isEmpty {
                        Text(output.interp).font(.caption2).foregroundStyle(SMDPalette.text1.color)
                    }
                }
            } else {
                Text("Enter values").font(.caption2).foregroundStyle(SMDPalette.text2.color)
            }
        }
        .listRowBackground(Color.clear)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(output.map { $0.error ?? "Result \($0.value) \($0.unit). \($0.interp)" } ?? "Enter values")
    }

    private func seedDefaults() {
        for f in inputs where f.type == "select" && selects[f.id] == nil {
            selects[f.id] = f.opts?.first?.v ?? ""
        }
        for f in inputs where f.type == "number" && numbers[f.id] == nil {
            if let d = f.def { numbers[f.id] = d }
        }
    }
}
