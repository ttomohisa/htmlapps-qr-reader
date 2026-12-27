# Changelog

## 1.0.9 - 2026-12-28

- Scanning in one tab keeps results from other tabs and no longer brings back deleted entries. Clearing history stops if the list changed during confirmation.

## 1.0.8 - 2026-12-27

- A result shows a warning if it cannot be saved to history. If deletion fails, the entry stays visible. The result and its actions are separate keyboard controls.

## 1.0.7 - 2026-12-25

- Place the version and app license in the desktop footer. Make version details, source and the license available offline in Help on phones and desktops.
- Add a version-only copy action with a manual fallback when clipboard access is denied.
- Include the original Apache 2.0 license for the bundled jsQR decoder.

## 1.0.6 - 2026-12-18

- Offer image scanning and retry when the browser cannot find a camera. Keep permission and playback errors visible in diagnostics.
- Keep the current camera message in the selected language when switching between Japanese and English.

## 1.0.5 - 2026-10-27

- Restore the question-mark dot in desktop and smartphone Help icons without changing their layout or controls.
- Show the current app version beside the smartphone camera title, preserving language and Help controls.

## 1.0.4 - 2026-10-11

- Prevent background-page scrolling while a native modal is open, preserving existing dialog geometry and close behavior.
- Use a shield for the existing local-processing badge and add Japanese / English Help guidance.
- Add source and generated-artifact modal regressions to the canonical validation path.

## 1.0.3 - 2026-10-09

- Normalize the app icon background to `#16624f` with 25% corner radii, and keep the asset, header and favicon consistent without changing the artwork.

## 1.0.2 - 2026-10-09

- Add a real English catalog screenshot and use it in the English README, preserving app behavior and the supplied icon.

## [1.0.1] - 2026-10-07

- Standardized desktop and mobile language controls to EN / JA with localized target-language labels and tooltips.
- Added localized Help and Close tooltips, and aligned the Japanese local-processing badge to 完全ローカル処理.
- Localized camera-preview, zoom, reset, and toolbar accessible labels; keep the current zoom value description in sync when switching languages.
- Added repeated language-switch and Help regressions across the source and generated HTML artifacts.
- Normalized the prior 1.0 version to a three-part version and incremented its patch once.
