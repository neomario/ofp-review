# OFP Review

Operational Flight Plan review tool for 777 / 787 OFPs. It runs entirely in the browser and keeps working offline once it has been opened.

Open: https://neomario.github.io/ofp-review/

## What it does
- Adds a one-page General Briefing as page 1 of the plan: flight header, critical alerts, FIRs, weather vs. limits, SIGWX, MEL, NOTAMs and fuel.
- Marks the plan itself:
  - FIRs and MOCA above 100.
  - The WX window next to each airport, with METAR/TAF checked against the OM Part A limits.
  - NOTAMs tagged IN EFFECT / OUT OF PERIOD.
  - RAIM alerts and SIGWX areas.
  - FPL Item 10/18/19 decoded.
  - Oceanic OEP, MT and distance boxes.
- Links each MEL item to its MEL / DDG / MMEL / CDL pages and each overflown state to its Jeppesen State Rules & Emergency pages. These pages are added at the end of the output PDF and get bookmarks.

## Library
The MEL, Jeppesen and (optional) Lido PDFs are stored only in this device's browser. They are never uploaded anywhere and are not in this repository.

- Load them once per device on the **Kütüphane** tab with **Toplu içe aktar**.
- When a revision comes out, replace that slot with **Değiştir**.
- On iPhone / iPad, add the page to the Home Screen (Share → Add to Home Screen). Safari then keeps the library permanently and the app runs full screen.

## iPhone / iPad app
The `ios` folder holds an Xcode project that packages this web app as a native, fully offline iOS app for TestFlight / App Store. See `ios/README.md`.

## Files
- `index.html`, `app.js`: interface, library and plan storage.
- `local-shim.js`: on-device storage (IndexedDB).
- `engine.js`, `mel.js`, `oceanic.js`, `fpl.js`: review engine, the same one as the native app and the claude.ai version.
- Vendored libraries: pdf.js, pdf-lib, tesseract.js (OCR for the SIGWX chart time).
