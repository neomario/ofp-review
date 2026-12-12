# OFP Review — iPhone / iPad app

A native iOS app around the OFP Review web app in this repository. The web files (index.html, app.js, engine.js …)
are copied into the app at build time and run fully offline inside the app. Nothing is downloaded at run time.

## Open and run
1. Keep this `ios` folder inside the `ofp-review` repository; the build copies the web app from the folder above it.
2. Open `ios/OFPReview.xcodeproj` in Xcode (15 or newer).
3. Select the **OFPReview** target → **Signing & Capabilities** → choose your **Team**. Change the **Bundle Identifier**
   (`com.neomario.ofpreview`) if you want a different one; it must be unique on App Store Connect.
4. Pick your iPhone / iPad (or a simulator) and press **Run**.

## Updating the app
Pull the latest repository (`git pull`, or download it again), raise **Build** under the target's General tab, and
build again. The "Copy web app" build phase always takes the current files from the repository.

## TestFlight
1. App Store Connect → Apps → **+** → New App: platform iOS, name "OFP Review", the same Bundle ID, any SKU.
2. In Xcode choose **Any iOS Device (arm64)** → Product → **Archive**.
3. In the Organizer: **Distribute App** → **TestFlight & App Store** (or App Store Connect → Upload).
4. After processing (10–30 min) the build appears under TestFlight. Add yourself as an internal tester and install it
   with the TestFlight app.

## Storage
The MEL / Jeppesen / Lido library and past plans are kept in the app's own storage on the device. They survive app
updates; deleting the app removes them. The library has to be loaded once in the app — it is separate from the
library in Safari or on the Home Screen web app.

## Files
- `OFPReview/OFPReviewApp.swift` — app entry and main view.
- `OFPReview/WebView.swift` — web view, the `ofp://localhost` handler that serves the bundled files, Quick Look for
  PDFs (Share, Save to Files, Print), copy to clipboard, alerts.
- `OFPReview/Assets.xcassets` — app icon.
