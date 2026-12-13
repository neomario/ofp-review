import SwiftUI

/// OFP Review — native iPhone / iPad shell around the offline web app.
/// The web app (index.html, app.js, engine.js …) is copied from the repository root into the app bundle at build
/// time and served to the web view from inside the app, so it runs fully offline. The library and plans are kept
/// in the web view's own persistent storage on the device.
@main
struct OFPReviewApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
                // a PDF shared to the app (Share sheet → OFP Review, or Files → Open in) arrives here
                .onOpenURL { url in IncomingFiles.shared.receive(url) }
        }
    }
}

struct ContentView: View {
    var body: some View {
        OFPWebView()
            .ignoresSafeArea()                         // the page's navy header runs under the status bar
            .background(Color(red: 13 / 255, green: 43 / 255, blue: 76 / 255))
    }
}

/// Files shared into the app. Each is copied into the app's temporary folder and handed to the page as
/// ofp://localhost/_incoming/<id>/<name>; the page then imports it (library document) or reviews it (flight plan).
final class IncomingFiles {
    static let shared = IncomingFiles()
    static let folder = FileManager.default.temporaryDirectory.appendingPathComponent("incoming", isDirectory: true)

    private var pending: [(name: String, path: String)] = []
    /// set by the web view once the page has loaded; nil while it is not ready
    var deliver: ((String, String) -> Void)? { didSet { flush() } }

    func receive(_ url: URL) {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let id = UUID().uuidString
        let name = url.lastPathComponent.replacingOccurrences(of: "/", with: "-")
        let dir = Self.folder.appendingPathComponent(id, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try FileManager.default.copyItem(at: url, to: dir.appendingPathComponent(name))
        } catch { return }
        // the system keeps its own copy in Documents/Inbox; it is no longer needed
        if url.path.contains("/Documents/Inbox/") { try? FileManager.default.removeItem(at: url) }
        pending.append((name, id + "/" + name))
        flush()
    }

    private func flush() {
        guard let deliver else { return }
        let items = pending
        pending.removeAll()
        for f in items { deliver(f.name, f.path) }
    }

}
