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
        }
    }
}

struct ContentView: View {
    var body: some View {
        OFPWebView()
            .ignoresSafeArea()                         // the page's navy header runs under the status bar
            .background(Color(red: 13 / 255, green: 43 / 255, blue: 76 / 255))
            .preferredColorScheme(nil)                 // follow the system light / dark setting
    }
}
