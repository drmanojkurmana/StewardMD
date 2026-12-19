import SwiftUI
import StewardMDWatchCore

/// Head→JR tasks (design: task flow): the executor sees tasks assigned to them +
/// unassigned unit tasks (instructors see all), ranked overdue→priority→recency.
/// Tap to move a task to In progress / Done; the change writes back to the phone
/// (→ SMD_ICU_GROUPS.setTaskStatus) via WatchConnectivity.
struct TasksView: View {
    @EnvironmentObject private var tasks: TasksModel
    @EnvironmentObject private var session: WatchSessionStore
    @ObservedObject private var conn = WatchConnectivityManager.shared
    static func visibleTasks(_ model: TasksModel, uid: String?, role: String?) -> [WatchTask] {
        let canInstruct = ["head", "professor", "assistant", "senior_resident"].contains(role ?? "")
        return model.visibleTasks(myUid: uid, canInstruct: canInstruct)
    }

    private var visible: [WatchTask] {
        Self.visibleTasks(tasks, uid: session.session.uid, role: conn.role)
    }

    var body: some View {
        Group {
            if visible.isEmpty {
                WatchEmptyState(symbol: "checklist", title: "No open tasks",
                                detail: "New round tasks appear here after sync.")
            } else {
                List(visible) { task in
                    TaskRow(task: task,
                            isLocalPending: conn.pending(task: task),
                            phoneReachable: conn.isReachable) { newStatus in
                        guard !task.id.hasPrefix("icu-review-") else { return }
                        guard !conn.pending(task: task) else { return }
                        tasks.setStatus(task, to: newStatus)
                    }
                }
            }
        }
        .navigationTitle("Tasks")
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .top) { ConnectivityBanner() }
    }
}

private struct TaskRow: View {
    let task: WatchTask
    let isLocalPending: Bool
    let phoneReachable: Bool
    let onStatus: (String) -> Void

    private var isReviewOnly: Bool { task.id.hasPrefix("icu-review-") }

    private var isOverdue: Bool {
        guard task.status != "done", let due = task.dueAt, due > 0 else { return false }
        return due < Date().timeIntervalSince1970
    }

    private var statusInfo: (label: String, symbol: String, color: SMDColor) {
        switch task.status {
        case "done": return ("Done", "checkmark.circle.fill", SMDPalette.success)
        case "progress": return ("In progress", "play.circle.fill", SMDPalette.teal)
        default: return ("Pending", "circle", SMDPalette.text2)
        }
    }

    private var timeLabel: String {
        if let due = task.dueAt, due > 0 {
            let formatted = StalenessPolicy.asOfLabel(Date(timeIntervalSince1970: due))
                .replacingOccurrences(of: "as of ", with: "")
            return isOverdue ? "Overdue (due \(formatted))" : "Due \(formatted)"
        }
        if let ts = task.ts, ts > 0 {
            return StalenessPolicy.asOfLabel(Date(timeIntervalSince1970: ts))
        }
        return "Time unknown"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 4) {
                PriorityChip(priority: task.priority)
                Spacer(minLength: 2)
                if isOverdue {
                    HStack(spacing: 2) {
                        Image(systemName: "exclamationmark.triangle.fill")
                            .font(.system(size: 9))
                            .accessibilityHidden(true)
                        Text("Overdue").font(.system(size: 10, weight: .bold))
                    }
                    .foregroundStyle(SMDPalette.critical.color)
                } else if let by = task.assignedByName, !by.isEmpty {
                    Text(by).font(.caption2).foregroundStyle(SMDPalette.text2.color)
                        .lineLimit(1)
                }
            }
            Text(task.text).font(.body).foregroundStyle(SMDPalette.text1.color)
            if let label = task.patientLabel, !label.isEmpty {
                Text(label).font(.caption2).foregroundStyle(SMDPalette.text2.color)
            }
            HStack(spacing: 6) {
                HStack(spacing: 3) {
                    Image(systemName: statusInfo.symbol)
                        .font(.system(size: 10))
                        .accessibilityHidden(true)
                    Text(statusInfo.label)
                        .font(.caption2.weight(.semibold))
                }
                .foregroundStyle(statusInfo.color.color)
                Text(timeLabel)
                    .font(.system(size: 10))
                    .foregroundStyle(isOverdue ? SMDPalette.critical.color : SMDPalette.text2.color)
            }
            if isLocalPending {
                HStack(spacing: 3) {
                    Image(systemName: phoneReachable ? "clock" : "clock.badge.exclamationmark")
                        .font(.system(size: 10))
                        .accessibilityHidden(true)
                    Text(phoneReachable ? "Sync pending" : "Queued offline")
                        .font(.system(size: 10))
                }
                .foregroundStyle(SMDPalette.warning.color)
                .accessibilityLabel(phoneReachable ? "Status saved locally, sync pending" : "Status queued offline")
            }
            if isReviewOnly {
                HStack(spacing: 4) {
                    Image(systemName: "eye")
                        .font(.system(size: 10))
                        .accessibilityHidden(true)
                    Text("Review only. No action on watch.")
                        .font(.caption2.weight(.semibold))
                }
                .foregroundStyle(SMDPalette.info.color)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Review only. No action available on watch.")
            } else if !isLocalPending {
                HStack(spacing: SMDSpacing.s) {
                    if task.status != "done" {
                        Button(task.status == "progress" ? "Mark done" : "Start") {
                            onStatus(task.status == "progress" ? "done" : "progress")
                        }
                        .buttonStyle(.borderedProminent).tint(task.status == "progress" ? SMDPalette.success.color : SMDPalette.teal.color)
                        .frame(minHeight: SMDSpacing.minTapTarget)
                        .accessibilityLabel(task.status == "progress" ? "Mark task done: \(task.text)" : "Mark task in progress: \(task.text)")
                        if task.status != "progress" {
                            Button("Done") { onStatus("done") }
                                .buttonStyle(.bordered).tint(SMDPalette.success.color)
                                .frame(minHeight: SMDSpacing.minTapTarget)
                                .accessibilityLabel("Mark task done: \(task.text)")
                        }
                    } else {
                        Label(isLocalPending ? "Done (unconfirmed)" : "Done",
                              systemImage: isLocalPending ? "clock.badge.checkmark" : "checkmark.circle.fill")
                            .font(.caption)
                            .foregroundStyle(isLocalPending ? SMDPalette.warning.color : SMDPalette.success.color)
                    }
                }
            }
        }
        .padding(.vertical, 2)
        .listRowBackground(SMDPalette.surface.color)
        .accessibilityElement(children: .contain)
    }
}

private struct PriorityChip: View {
    let priority: String
    private var color: SMDColor {
        switch priority {
        case "immediate": return SMDPalette.critical
        case "high": return SMDPalette.accent
        case "moderate": return SMDPalette.info
        default: return SMDPalette.text2
        }
    }
    var body: some View {
        Text(priority.capitalized).font(.caption2).bold()
            .padding(.horizontal, 6).padding(.vertical, 1)
            .background(color.color.opacity(0.25), in: Capsule())
            .foregroundStyle(color.color)
            .accessibilityLabel("\(priority) priority")
    }
}
