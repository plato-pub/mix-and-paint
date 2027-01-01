// After `npx tauri ios init`: adds the Swift bridge (src-tauri/swift/MixNative) to the generated Xcode project and regenerates it.
// Safe to run again. Usage: node scripts/ios-project.mjs
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('../src-tauri/gen/apple/', import.meta.url)), file = dir + 'project.yml'; let y = fs.readFileSync(file, 'utf8');
// Portrait only: the screens are laid out for a phone held upright.
y = y.replace(/          - UIInterfaceOrientationLandscape(Left|Right)\n/g, (m, side, at) => y.lastIndexOf('~ipad', at) > y.lastIndexOf('UISupportedInterfaceOrientations:', at) ? m : '');
fs.writeFileSync(file, y);
if (!y.includes('MixNative')) {
  y = y.replace(/(  mix-and-paint_iOS:\n    type: application\n    platform: iOS\n    sources:\n      - path: Sources\n)/, '$1      # The Swift bridge (Core ML, Vision), shared with the macOS build.\n      - path: ../../swift/MixNative/Sources/MixNative\n        group: MixNative\n');
  y = y.replace(/(      DEVELOPMENT_TEAM: [^\n]+\n)/, '$1      SWIFT_VERSION: 5.0\n');
  if (!y.includes('MixNative')) throw new Error('project.yml has changed shape; add the Swift bridge by hand');
  fs.writeFileSync(file, y);
}
// The UI tests (app/uitest): a second target that drives the installed app on a real phone.
if (!y.includes('mix-and-paint_UITests')) {
  y = y.replace(/\ntargets:\n/, `\ntargets:
  mix-and-paint_UITests:
    type: bundle.ui-testing
    platform: iOS
    sources:
      - path: ../../../uitest
    dependencies:
      - target: mix-and-paint_iOS
    settings:
      base:
        PRODUCT_BUNDLE_IDENTIFIER: com.chihpowen.plato.mixandpaint.uitests
        GENERATE_INFOPLIST_FILE: true
        TEST_TARGET_NAME: mix-and-paint_iOS
        EXCLUDED_ARCHS[sdk=iphoneos*]: x86_64
        PRODUCT_NAME: MixUITests
        DEVELOPMENT_TEAM: ${process.env.APPLE_DEVELOPMENT_TEAM || ''}
        SWIFT_VERSION: 5.0
        CODE_SIGN_STYLE: Automatic
`);
  y = y.replace(/(  mix-and-paint_iOS:\n(?:.*\n)*?    scheme:\n)/, '$1      testTargets: [mix-and-paint_UITests]\n');
  if (!y.includes('testTargets')) throw new Error('project.yml has changed shape; add the UI test target by hand');
  fs.writeFileSync(file, y);
}
// The app icon: the generated project has the icon set but does not name it, so the app would show a placeholder.
if (!y.includes('ASSETCATALOG_COMPILER_APPICON_NAME')) { y = y.replace(/(      SWIFT_VERSION: 5\.0\n)/, '$1      ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon\n'); fs.writeFileSync(file, y); }
execFileSync('xcodegen', ['generate', '--spec', file], { cwd: dir, stdio: 'inherit' });
