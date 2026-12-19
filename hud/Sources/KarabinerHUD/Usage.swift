import AppKit

// The usage log. Every binding's press ping names the menu it is listed on
// (utils.ts withHudPress), so one appended line per press says which binding
// fired: time, mode, menu, key code, frontmost app (app-gated bindings share a
// key). Tab-separated; `yarn usage` (usage.ts) counts it against
// sublayers.json. Binding names only: nothing typed is ever recorded.
enum Usage {
    static let path = NSHomeDirectory() + "/Library/Application Support/desk/usage.tsv"

    private static let stamp: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.timeZone = .current
        return f
    }()

    private static let ready: Void = {
        try? FileManager.default.createDirectory(atPath: (path as NSString).deletingLastPathComponent,
                                                 withIntermediateDirectories: true)
    }()

    static func record(menu: String, code: String) {
        _ = ready
        let app = NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? ""
        let line = [stamp.string(from: Date()), Model.currentMode(), menu, code, app].joined(separator: "\t") + "\n"
        // Opened per line, in append mode: the file can be trimmed or deleted
        // under a running agent and the next press still lands in it.
        let fd = open(path, O_WRONLY | O_APPEND | O_CREAT, 0o644)
        guard fd >= 0 else { return }
        _ = line.withCString { write(fd, $0, strlen($0)) }
        close(fd)
    }
}
