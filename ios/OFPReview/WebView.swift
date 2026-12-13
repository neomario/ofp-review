import SwiftUI
import WebKit
import QuickLook

/// The web app is served from inside the app bundle at ofp://localhost/… (folder "Web", filled at build time from
/// the repository root). A fixed origin keeps the web view's storage — the MEL / Jeppesen library and past plans —
/// in the same place between launches and app updates.
let appScheme = "ofp"
let appStartURL = URL(string: "ofp://localhost/index.html")!
private let navy = UIColor(red: 13 / 255, green: 43 / 255, blue: 76 / 255, alpha: 1)

struct OFPWebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()                       // persistent storage on the device
        cfg.setURLSchemeHandler(BundleSchemeHandler(), forURLScheme: appScheme)
        let ucc = cfg.userContentController
        ucc.addUserScript(WKUserScript(source: Coordinator.bridgeJS, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        ucc.add(WeakMessageHandler(context.coordinator), name: "ofp")

        let wv = WKWebView(frame: .zero, configuration: cfg)
        wv.navigationDelegate = context.coordinator
        wv.uiDelegate = context.coordinator
        wv.scrollView.contentInsetAdjustmentBehavior = .never   // the page handles the safe area (viewport-fit=cover)
        wv.isOpaque = false
        wv.backgroundColor = navy
        wv.scrollView.backgroundColor = navy
        wv.allowsBackForwardNavigationGestures = false
        if #available(iOS 16.4, *) { wv.isInspectable = true }  // Safari ▸ Develop on a Mac can inspect the page
        context.coordinator.webView = wv
        wv.load(URLRequest(url: appStartURL))
        return wv
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    // MARK: - Coordinator: navigation, JavaScript dialogs, messages from the page, Quick Look

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, QLPreviewControllerDataSource {
        weak var webView: WKWebView?
        private var previewURL: URL?

        /// Runs before the page's own scripts. Tells the page it is inside the iOS app and gives it two native hooks:
        /// copying text, and opening a file (marked PDF, library document) in Quick Look with Share / Save to Files / Print.
        static let bridgeJS = """
        window.OFP_NATIVE = true;
        (function () {
          var post = function (m) { window.webkit.messageHandlers.ofp.postMessage(m); };
          var clip = { writeText: function (t) { post({ type: 'copy', text: String(t) }); return Promise.resolve(); } };
          try { Object.defineProperty(navigator, 'clipboard', { value: clip, configurable: true }); } catch (e) {}
          window.OFP_openFile = async function (blob, name) {
            var buf = new Uint8Array(await blob.arrayBuffer()), s = '';
            for (var i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
            post({ type: 'open', name: name || 'document.pdf', mime: blob.type || 'application/pdf', b64: btoa(s) });
          };
        })();
        """

        // messages from the page
        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
            switch type {
            case "copy":
                UIPasteboard.general.string = body["text"] as? String ?? ""
            case "open":
                guard let b64 = body["b64"] as? String, let data = Data(base64Encoded: b64) else { return }
                let mime = body["mime"] as? String ?? "application/pdf"
                openFile(data, name: Self.fileName(body["name"] as? String, mime: mime))
            default:
                break
            }
        }

        private static func fileName(_ raw: String?, mime: String) -> String {
            var n = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            n = n.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
            if n.isEmpty { n = "document" }
            if mime.contains("pdf") && !n.lowercased().hasSuffix(".pdf") { n += ".pdf" }
            return n
        }

        private func openFile(_ data: Data, name: String) {
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent("open", isDirectory: true)
            try? FileManager.default.removeItem(at: dir)          // keep only the file being viewed
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let url = dir.appendingPathComponent(name)
            do { try data.write(to: url, options: .atomic) } catch { return }
            previewURL = url
            let ql = QLPreviewController()
            ql.dataSource = self
            topViewController()?.present(ql, animated: true)
        }

        func numberOfPreviewItems(in controller: QLPreviewController) -> Int { previewURL == nil ? 0 : 1 }
        func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem {
            (previewURL ?? URL(fileURLWithPath: "/")) as NSURL
        }

        private func topViewController() -> UIViewController? {
            var vc = webView?.window?.rootViewController
            while let p = vc?.presentedViewController { vc = p }
            return vc
        }

        // links: the app itself stays in the web view; web pages, mail and phone links open outside
        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if let url = navigationAction.request.url, let s = url.scheme?.lowercased(), ["http", "https", "mailto", "tel"].contains(s) {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        // target=_blank and window.open: open web links outside, never a second web view
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = navigationAction.request.url, let s = url.scheme?.lowercased(), ["http", "https"].contains(s) {
                UIApplication.shared.open(url)
            }
            return nil
        }

        // the page has loaded: files shared to the app can now be handed over
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            IncomingFiles.shared.deliver = { [weak webView] name, path in
                let url = "ofp://localhost/_incoming/" + (path.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? path)
                guard let data = try? JSONSerialization.data(withJSONObject: [name, url]),
                      let args = String(data: data, encoding: .utf8) else { return }
                webView?.evaluateJavaScript("window.OFP_receiveFile && window.OFP_receiveFile(...\(args))", completionHandler: nil)
            }
        }

        // the system may end the page's process when memory runs low (very large PDFs): start it again
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            IncomingFiles.shared.deliver = nil
            webView.load(URLRequest(url: appStartURL))
        }

        // alert() and confirm() from the page
        func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
            guard let vc = topViewController() else { completionHandler(); return }
            let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
            vc.present(a, animated: true)
        }

        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            guard let vc = topViewController() else { completionHandler(false); return }
            let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
            vc.present(a, animated: true)
        }
    }
}

/// Avoids a retain cycle: the content controller holds its message handlers strongly.
final class WeakMessageHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

/// Serves the files in the bundle's "Web" folder at ofp://localhost/…
final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    private let root: URL = Bundle.main.resourceURL!.appendingPathComponent("Web", isDirectory: true).standardizedFileURL

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(URLError(.badURL)); return
        }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        // files shared into the app are served from its temporary folder, everything else from the bundle
        let base = path.hasPrefix("/_incoming/") ? IncomingFiles.folder.standardizedFileURL : root
        let rel = path.hasPrefix("/_incoming/") ? String(path.dropFirst("/_incoming/".count)) : String(path.dropFirst())
        let file = base.appendingPathComponent(rel).standardizedFileURL
        guard file.path.hasPrefix(base.path), let data = try? Data(contentsOf: file) else {
            let r = HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/plain"])!
            urlSchemeTask.didReceive(r)
            urlSchemeTask.didReceive(Data("not found".utf8))
            urlSchemeTask.didFinish()
            return
        }
        let headers = ["Content-Type": Self.mime(file.pathExtension), "Content-Length": String(data.count), "Cache-Control": "no-cache"]
        let r = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        urlSchemeTask.didReceive(r)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    private static func mime(_ ext: String) -> String {
        switch ext.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json": return "application/json"
        case "webmanifest": return "application/manifest+json"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "wasm": return "application/wasm"
        case "pdf": return "application/pdf"
        case "txt": return "text/plain; charset=utf-8"
        default: return "application/octet-stream"
        }
    }
}
