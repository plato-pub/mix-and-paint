# Mix and Paint: the app

An iPhone app (Tauri 3) that also runs in a browser. It does these things from [the spec](../docs/ios-app.md):

1. **Paints.** Photograph your tubes; the app finds each tube, reads its label and proposes the paint. You confirm. Or type a name.
2. **Focus.** Pick or take the photo you want to paint. The app suggests the part that matters most; a tap adds a spot, a dragged box keeps what is inside it.
3. **Mix.** From your paints or a palette, the app chooses a few tubes and writes a recipe in parts for each main color. Tap the mixed picture for a recipe. Save the painting with its recipes.
4. **Adjust.** One slide scale makes the whole painting lighter or darker, warmer or cooler, softer or stronger, with the tubes kept; the same scale works on one tapped color. Holding the other qualities gives the usual oil practice: lighter is white with a warm light tube, darker and softer avoid black where another tube does it.
5. **Palettes.** Name a set of tubes and reuse it like a well-known palette; remove any palette from the offer. In its own tab, and in place on the mixing sheet.

## How it is built

```text
engine          the mixing algorithms in plain JavaScript: mix prediction, recipe tables, main colors, palette model and refinement
models          the Core ML models: Swapper (palette model, CPU and GPU forms), Tube, Swatch
src/core        the painting logic, with no screens, no photos and no phone in it; the same code runs in the app and in a browser
  vendor.js       the mixing core, generated from engine/ as one module
  mixer.worker.ts main colors, tube choice and recipes, off the main thread
  mixer.ts        the page's side of that worker; the palette network is handed in from outside (Core ML or none)
  screen.ts       refinement's arithmetic on the GPU
  matcher.ts      label text (or typed text) to a paint
  focus.ts        tap, box and the browser's own focus guess
  adjust.ts       lighter, warmer, softer…: moves the colors aimed at and works the recipes out again from the same tubes
  store.ts        paints, settings and saved paintings (IndexedDB)
  limits.ts, types.ts, bytes.ts
src/photo.ts    photos in, pixels out: decoding, resizing, thumbnails (browser canvas)
src/native.ts   the only door to the phone: tubes, label text, focus suggestion, palette network
src/state.tsx   what every screen shares: paint data, the paints owned, the palettes on offer, settings
src/ui          screens (Home, Paints, Palettes, Scan, Studio) and the GPU picture view (stage.ts)
src-tauri       Rust commands (thin) and the Swift bridge in swift/MixNative (Core ML, Vision)
```

Dependencies point one way: `ui` uses `state`, `photo`, `native` and `core`; `native` and `photo` use `core`; `core` uses none of them.

**What runs where**

| Work | iPhone | Browser |
|---|---|---|
| Finding tubes, swatch color | Core ML on the CPU (tube and swatch models) | not available: add paints by typing |
| Reading labels | Vision text recognition | not available |
| Focus suggestion | Vision: lifted subject (iOS 17), else people, else salient objects | a rule over the picture's blocks |
| Palette model (Swapper) | Core ML on the GPU; the CPU if the GPU cannot run it | the same network in JavaScript |
| Refinement: mixing every recipe of every candidate palette, ranking them, and the recipe tables | GPU (WebGL2) | the same |
| Main colors, the exact recipe step, final recipes | JavaScript in a worker | the same |
| Drawing the picture, focus and mixed preview | GPU (WebGL2 shader) | the same |

**Where the GPU is used.** Measured on an iPhone X:

- *Palette model.* Core ML runs it on the GPU (the 32-bit export; the 16-bit one fails there), 17 ms a call, the same as the CPU. The CPU is the fallback.
- *Refinement.* Each pass has dozens of candidate palettes, each with thousands of recipes. The GPU mixes every recipe of every candidate and ranks the candidates; the exact step then works down that ranking twelve at a time, taking its recipe tables from the same GPU pass. With eight tubes, refinement took 0.8 s instead of 2.4 s on the CPU alone, and chose the same tubes with the same score. With six tubes it is about level (0.34 s against 0.37 s).
- *The picture.* Photo, focus dimming, mixed preview and the lit-up color are one shader.
- *Tube and swatch detection.* Two MobileNetV3-Small models run on the CPU, at 640 px for tubes and 384 px for swatches. Vision chooses the hardware for label reading and focus.
- *Left on the CPU:* choosing the recipes together so that light stays lighter than dark (a step-by-step search over two dozen candidates a color), cutting the picture into color blocks, and matching label text to paints.

**Fixed sizes.** The palette model takes at most 100 tubes and 15 colors. On the phone the Core ML model reports its own sizes at start; in a browser `src/core/limits.ts` holds them. A larger set of paints is cut to a shortlist first.

**Samples.** Six pictures come with the app (`public/samples`): three public-domain paintings and three generated pictures. They sit on the first screen under "Or start from a sample", so the app can be tried without choosing a photo.

**Testing on a phone.** A phone on a cable cannot be tapped from the Mac, so a build made with `VITE_SELFTEST=1` drives the real screens itself (`src/selftest.ts`), following a plan in `public/selftest/suite.json`: it types paints, scans photos of tubes and compares the proposals with names a person read off them, mixes each sample with a given paint source and tube limit, opens recipes, saves, reopens, deletes and undoes, then writes what happened to `Documents/selftest.json`. The plan and the tube photos are not in Git and are left out of ordinary builds.

On an iPhone X the suite takes about three and a half minutes. In the last full run, made with the earlier tube and swatch models, the app proposed the right paint for 29 of 37 labelled tubes on five photos; six sample pictures mixed in 0.5 to 3.9 seconds including the suite's own double-check; and refinement on the GPU chose the same tubes as the CPU every time.

**System screens and real touches.** `uitest/MixUITests.swift` drives the app with Xcode's UI testing: the system photo picker, a two-finger pinch, a drag, a double tap, a tap for a recipe, and the camera. It runs on an iOS simulator (which has no camera, so that test is skipped there) from the small runner project in `uitest/runner`. On an iPhone with iOS 17 or later it can run on the phone itself, camera included. It cannot run on an iOS 16 phone from a current Mac: Xcode 26 refuses UI tests on iOS 16, and the Xcode that supports them (14) does not start on macOS 26. On such a phone the camera has to be tried by hand; on the iPhone X it was (the permission question appears, the camera opens, and the photo comes back into the app).

## Run it

Everything the app needs is in Git: the mixing algorithms (`engine/`), the Core ML models (`models/`), the paint data and the palette model's weights for the browser (`public/data/`). `npm run assets` assembles `src/core/vendor.js` from the engine and compiles the Core ML models (see `scripts/assets.mjs`).

```sh
npm install
npm run assets        # src/core/vendor.js and the compiled Core ML models (needs Xcode)
npm test              # matcher, focus tools and adjusting against the paint data
npm run dev           # the app in a browser, http://localhost:1420
```

Web app only, in one step (no Xcode needed; it skips the Core ML models):

```sh
./web.sh              # installs if needed, then opens http://localhost:1420
```

On an iPhone (Xcode with the iOS platform, Rust with the `aarch64-apple-ios` target, XcodeGen and CocoaPods on the path). Set `APPLE_DEVELOPMENT_TEAM` to your Apple developer team ID first; it is not stored in the repository:

```sh
npx tauri ios init && node scripts/ios-project.mjs     # once: the Xcode project, with the Swift bridge added
npx tauri ios build --export-method debugging
```

UI tests on a simulator, against the installed app:

```sh
npx tauri ios build --target x86_64            # builds the simulator app (the archive step after it fails; that is expected)
xcrun simctl boot "iPhone 17e" && xcrun simctl install booted "<DerivedData>/Build/Products/release-iphonesimulator/Mix and Paint.app"
cd uitest/runner && xcodegen generate && xcodebuild test -project MixUITestRunner.xcodeproj -scheme UITests -destination 'platform=iOS Simulator,name=iPhone 17e' CODE_SIGNING_ALLOWED=NO
```
