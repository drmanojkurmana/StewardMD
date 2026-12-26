import SwiftUI
import UserNotifications
import StewardMDWatchCore

/// Schedules local notifications for resus timers so their alerts fire even with
/// the wrist down / app backgrounded (a foreground-only `Timer` can't). The in-app
/// haptics still play when frontmost; these are the belt-and-braces background copy.
enum ResusAlerts {
    static func requestAuth() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }
    static func schedule(id: String, after seconds: TimeInterval, title: String, body: String, repeats: Bool = false) {
        guard seconds > 0 else { return }
        let c = UNMutableNotificationContent()
        c.title = title; c.body = body; c.sound = .default
        let t = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: repeats)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: c, trigger: t))
    }
    static func cancel(_ ids: [String]) {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ids)
    }
}

struct RootListView: View {
    @EnvironmentObject private var session: WatchSessionStore
    @EnvironmentObject private var labs: CriticalLabsModel
    @EnvironmentObject private var tasksModel: TasksModel
    @EnvironmentObject private var features: FeatureFlagsModel
    @ObservedObject private var bridge = WatchConnectivityManager.shared
    @Environment(\.dynamicTypeSize) private var typeSize
    @AppStorage("smd.homeTool") private var homeToolRaw = ""

    private var preferredDestination: RootDestination? {
        switch homeToolRaw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "calculators": return .calculators
        case "drugs": return .drugs
        case "patients": return .patients
        default: return nil
        }
    }

    private var tools: [RootDestination] {
        var items = RootDestination.allCases.filter { $0 != .criticalLabs && $0 != .tasks }
        if !bridge.flag("smd_watch_shift", default: true), !bridge.flag("smd_duty_wrapped", default: true) { items.removeAll { $0 == .shift } }
        if let preferredDestination {
            items.removeAll { $0 == preferredDestination }
            items.insert(preferredDestination, at: 0)
        }
        return items
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 3) {
                Image("StewardMDMark").resizable().scaledToFit().frame(width: 19, height: 19)
                    .accessibilityHidden(true)
                Text("StewardMD").font(.system(.caption, design: .rounded, weight: .bold))
                    .lineLimit(1).minimumScaleFactor(0.75)
                Spacer(minLength: 0)
            }
            .padding(.leading, 13)
            .padding(.trailing, 54)
            .padding(.top, 6)
            .frame(height: 38)
            ScrollView {
                VStack(spacing: 6) {
                    NavigationLink(value: EmergencyRoute.codeBlue) {
                        HStack(spacing: 8) {
                            Image(systemName: "bolt.heart.fill")
                                .font(.title3)
                                .foregroundStyle(.white)
                                .frame(width: 35, height: 35)
                                .background(SMDPalette.critical.color.opacity(0.78), in: Circle())
                            Text("Code Blue").font(.system(.headline, design: .rounded, weight: .bold))
                            Spacer(minLength: 0)
                            Image(systemName: "chevron.right").font(.caption2.bold()).foregroundStyle(.secondary)
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 8)
                        .frame(maxWidth: .infinity, minHeight: 52)
                        .background(SMDPalette.critical.color.opacity(0.23), in: RoundedRectangle(cornerRadius: 18))
                        .contentShape(Rectangle())
                    }
                    .accessibilityLabel("Code Blue")
                    .accessibilityHint("Opens the resuscitation timer and CPR assist")

                    if typeSize >= .accessibility1 {
                        VStack(spacing: 6) { shortcuts }
                    } else {
                        HStack(spacing: 6) { shortcuts }
                    }
                    if bridge.pendingCount > 0 {
                        Button { bridge.retryWrites() } label: {
                            Label(bridge.blocked ? "Update needs review" : "Retry updates (\(bridge.pendingCount))", systemImage: "arrow.clockwise")
                                .font(.caption).foregroundStyle(SMDPalette.warning.color)
                                .frame(maxWidth: .infinity, minHeight: 44)
                        }
                    }
                    if let message = features.announcement {
                        Text(message).font(.caption).frame(maxWidth: .infinity, alignment: .leading)
                    }
                    ForEach(tools) { destination in
                        let locked = destination.feature.map { !features.gate.allows($0) } ?? false
                        NavigationLink(value: destination) {
                            HStack(spacing: 8) {
                                Image(systemName: destination.symbol)
                                    .foregroundStyle(SMDPalette.teal.color)
                                    .frame(width: 24)
                                Text(destination.title)
                                    .font(.system(.body, design: .rounded, weight: .medium))
                                    .fixedSize(horizontal: false, vertical: true)
                                Spacer(minLength: 0)
                                if locked || destination == preferredDestination {
                                    Image(systemName: locked ? "lock.fill" : "star.fill")
                                        .font(.caption2).foregroundStyle(.secondary)
                                }
                            }
                            .padding(.horizontal, 10).padding(.vertical, 5)
                            .frame(maxWidth: .infinity, minHeight: 46)
                            .background(SMDPalette.surface.color, in: RoundedRectangle(cornerRadius: 16))
                            .contentShape(Rectangle())
                        }
                        .disabled(locked)
                        .accessibilityLabel(destination.title)
                        .accessibilityValue(locked ? "Locked" : destination == preferredDestination ? "Preferred shortcut" : "")
                    }
                    if let name = session.session.doctorName, !name.isEmpty {
                        Text(name).font(.caption).privacySensitive()
                    }
                    ConnectivityBanner()
                    if bridge.isReachable, let date = bridge.lastReceived, !StalenessPolicy.isStale(asOf: date) {
                        Label { Text("Updated \(date, style: .relative)") } icon: { Image(systemName: "clock") }
                            .font(.caption2).foregroundStyle(.secondary)
                    }
                }
                .buttonStyle(.plain)
            }
        }
        .ignoresSafeArea(.container, edges: .top)
        .navigationTitle("")
        .toolbar(.hidden, for: .navigationBar)
        .navigationDestination(for: RootDestination.self) { dest in
            switch dest {
            case .criticalLabs: CriticalLabsView()
            case .patients: WatchlistView()
            case .tasks: TasksView()
            case .wardSync: WardSyncView()
            case .drugs: DrugLookupView()
            case .calculators: CalculatorsView()
            case .shift: ShiftHubView()
            case .emergency: EmergencyView()
            }
        }
        .navigationDestination(for: LabAlert.self) { LabDetailView(alert: $0) }
        .navigationDestination(for: EmergencyRoute.self) { route in
            switch route {
            case .codeBlue: CodeBlueView()
            case .sepsis: SepsisTimerView()
            case .abg: ABGView()
            case .procedure: ProcedureTimerView()
            }
        }
        .navigationDestination(for: ShiftRoute.self) { ShiftRouteView(route: $0) }
        .navigationDestination(for: CalcRoute.self) { CalculatorDetailView(id: $0.id) }
        .navigationDestination(for: WatchlistEntry.self) { PatientGlanceView(entry: $0) }
        .onAppear {
            session.reload()
            publishGlance()
        }
        .onChange(of: labs.unacknowledgedCount) { _, _ in publishGlance() }
    }

    @ViewBuilder private var shortcuts: some View {
        let open = TasksView.visibleTasks(tasksModel, uid: session.session.uid, role: bridge.role)
            .filter { $0.status != "done" }.count
        shortcut(.criticalLabs, title: "Labs", count: labs.unacknowledgedCount, detail: "unacknowledged")
        shortcut(.tasks, title: "Tasks", count: open, detail: "open")
    }

    private func shortcut(_ destination: RootDestination, title: String, count: Int, detail: String) -> some View {
        let locked = destination.feature.map { !features.gate.allows($0) } ?? false
        let tint = destination == .tasks ? SMDPalette.teal.color : (count > 0 ? SMDPalette.critical.color : SMDPalette.info.color)
        return NavigationLink(value: destination) {
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 3) {
                    Image(systemName: destination == .tasks ? "checklist" : "testtube.2")
                        .font(.headline).foregroundStyle(tint)
                    Spacer(minLength: 0)
                    if locked { Image(systemName: "lock.fill").font(.caption2) }
                    else if count > 0 {
                        Text(count > 99 ? "99+" : String(count))
                            .font(.caption.bold()).monospacedDigit()
                            .lineLimit(1).minimumScaleFactor(0.75)
                            .foregroundStyle(tint)
                    }
                }
                Text(title).font(.system(.caption, design: .rounded, weight: .semibold))
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 11).padding(.vertical, 7)
            .frame(maxWidth: .infinity, minHeight: 57, alignment: .leading)
            .background(tint.opacity(0.16), in: RoundedRectangle(cornerRadius: 16))
            .contentShape(Rectangle())
        }
        .disabled(locked)
        .accessibilityLabel(destination.title)
        .accessibilityValue(locked ? "Locked" : count > 0 ? "\(count) \(detail)" : "")
    }

    private func publishGlance() {
        let top = labs.labs.first { !labs.isAcknowledged($0.id) }
        GlancePublisher.setCritical(
            count: labs.unacknowledgedCount,
            top: top.map { "\($0.analyte) \($0.value)" }
        )
    }
}

struct WatchEmptyState: View {
    let symbol: String
    let title: String
    let detail: String
    @AppStorage("smd.privateMode") private var hidden = false
    @EnvironmentObject private var session: WatchSessionStore
    @ObservedObject private var bridge = WatchConnectivityManager.shared

    private var content: (String, String, String) {
        if hidden {
            return ("eye.slash", "Private mode", "Turn off “Hide patient lists” on iPhone and sync.")
        }
        if session.session.uid == nil {
            return ("iphone", "Set up on iPhone", "Sign in, then open Settings › Apple Watch and tap Sync now.")
        }
        if bridge.lastReceived == nil {
            return ("arrow.triangle.2.circlepath", "Waiting for sync", "On iPhone, open Settings › Apple Watch and tap Sync now.")
        }
        return (symbol, title, detail)
    }

    var body: some View {
        let (icon, heading, explanation) = content
        ScrollView {
            VStack(spacing: 6) {
                Image(systemName: icon)
                    .font(.title2)
                    .foregroundStyle(SMDPalette.teal.color)
                    .accessibilityHidden(true)
                Text(heading).font(.system(.headline, design: .rounded))
                Text(explanation).font(.caption).foregroundStyle(.secondary)
            }
            .multilineTextAlignment(.center)
            .padding(.horizontal, 5)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .combine)
        }
    }
}

struct ConnectivityBanner: View {
    @ObservedObject private var conn = WatchConnectivityManager.shared

    private var syncDetail: String {
        guard let last = conn.lastReceived else { return "no sync yet" }
        return StalenessPolicy.asOfLabel(last)
    }

    var body: some View {
        if conn.isReachable, let last = conn.lastReceived, StalenessPolicy.isStale(asOf: last) {
            Label("Stale · " + syncDetail, systemImage: "clock.badge.exclamationmark")
                .font(.caption2).foregroundStyle(SMDPalette.warning.color)
        } else if !conn.isReachable {
            VStack(spacing: 1) {
                HStack(spacing: 5) {
                    Image(systemName: "iphone.slash")
                        .font(.caption2)
                        .accessibilityHidden(true)
                    Text("iPhone not connected").font(.caption2)
                }
                Text("Last sync: \(syncDetail)")
                    .font(.caption2)
            }
            .foregroundStyle(SMDPalette.warning.color)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 3)
            .background(SMDPalette.warning.color.opacity(0.18))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("iPhone not connected, last sync \(syncDetail), data may be out of date")
        }
    }
}

/// The root modules, in priority order (Critical labs first).
enum RootDestination: String, CaseIterable, Identifiable, Hashable {
    case criticalLabs, patients, tasks, wardSync, drugs, calculators, shift, emergency
    var id: String { rawValue }

    var title: String {
        switch self {
        case .criticalLabs: return "Critical labs"
        case .patients: return "My patients"
        case .tasks: return "Tasks"
        case .wardSync: return "Ward Sync"
        case .drugs: return "Drugs & doses"
        case .calculators: return "Calculators"
        case .shift: return "On shift"
        case .emergency: return "Emergency"
        }
    }

    var symbol: String {
        switch self {
        case .criticalLabs: return "cross.case.fill"
        case .patients: return "person.2.fill"
        case .tasks: return "checklist"
        case .wardSync: return "arrow.triangle.2.circlepath"
        case .drugs: return "pills.fill"
        case .calculators: return "function"
        case .shift: return "hand.tap.fill"
        case .emergency: return "cross.circle.fill"
        }
    }

    /// The gateable feature backing this row, if any (patients / emergency are
    /// always available).
    var feature: WatchFeature? {
        switch self {
        case .criticalLabs: return .criticalLabs
        case .wardSync: return .wardSync
        case .drugs: return .drugLookup
        case .calculators: return .calculators
        case .patients, .tasks, .shift, .emergency: return nil
        }
    }
}
