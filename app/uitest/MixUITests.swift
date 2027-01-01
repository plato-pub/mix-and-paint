// The real screen, driven by Xcode's UI testing: the system photo picker, the camera, and two-finger gestures on the picture.
// These are the things the in-page self-test cannot do, because they need real touches and system screens.
// Run on a connected iPhone (see app/README.md). The test looks at screen structure only and keeps no screenshots: it picks a
// photo from the phone's own library and takes one with the camera, and those stay on the phone.
import XCTest

final class MixUITests: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "com.chihpowen.plato.mixandpaint")   // the installed app, whichever project runs the test
  let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  override func setUp() {
    continueAfterFailure = false
    app.launch()
    XCTAssert(app.webViews.firstMatch.waitForExistence(timeout: 30), "the app's page did not appear")
  }

  /// Any element with this label, whatever the web view calls its kind.
  func item(_ label: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch }
  func wait(_ label: String, _ seconds: TimeInterval = 20) -> XCUIElement { let e = item(label); XCTAssert(e.waitForExistence(timeout: seconds), "missing: \(label)"); return e }
  /// System permission sheets ("… Would Like to Access the Camera").
  func allowIfAsked() { for label in ["OK", "Allow", "Allow Access to All Photos", "Allow Full Access"] { let b = springboard.buttons[label]; if b.waitForExistence(timeout: 2) { b.tap(); return } } }

  /// From the focus step to the mixed preview, with a known palette (so the test does not depend on the paints owned).
  func mixWithPalette() {
    wait("Continue", 60).tap()
    wait("A palette").tap()
    wait("Mix colors").tap()
    _ = wait("Hold to see the photo", 120)
  }

  func testPhotoPickerThenPinchPanAndRecipe() {
    wait("Choose a photo").tap()
    // iOS first asks where the file comes from, then shows its own photo picker (which runs outside the app).
    let library = app.buttons["Photo Library"]
    XCTAssert(library.waitForExistence(timeout: 8), "iOS did not offer the photo library")
    library.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    allowIfAsked()
    // The picker runs outside the app and does not expose its tiles reliably, so the first photo is tapped by position:
    // the grid starts a little under the middle of the sheet's top half.
    XCTAssert(app.buttons["Photos"].waitForExistence(timeout: 15) || app.staticTexts["Photos"].waitForExistence(timeout: 2), "the photo picker did not open")
    sleep(2)
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.17, dy: 0.42)).tap()
    for done in ["Add", "Done", "Choose"] { let b = app.buttons[done]; if b.waitForExistence(timeout: 2) { b.tap(); break } }
    mixWithPalette()

    let picture = wait("The picture")
    let before = picture.frame
    picture.pinch(withScale: 3, velocity: 3)                        // two real fingers
    sleep(1)
    let zoomed = picture.frame
    XCTAssertGreaterThan(zoomed.width, before.width * 1.5, "pinch did not zoom: \(before) -> \(zoomed)")
    picture.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.05, thenDragTo: picture.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.5)))
    sleep(1)                                                        // a one-finger drag pans; the frame iOS reports is clipped to the screen, so the pan itself is checked in the self-test
    picture.doubleTap()                                             // back to fit
    sleep(1)
    XCTAssertEqual(picture.frame.width, before.width, accuracy: 6, "double tap did not return to fit")
    picture.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)).tap()
    _ = wait("In the photo", 5)                                     // the recipe for the tapped color
    wait("Close the recipe").tap()
    wait("Close").tap()                                             // leave without keeping anything made from the library photo
    wait("Discard", 5).tap()
    _ = wait("Paintings", 10)
  }

  func testCameraThenFocusGestures() throws {
    #if targetEnvironment(simulator)
    throw XCTSkip("a simulator has no camera")
    #endif
    wait("Take a photo").tap()
    allowIfAsked()
    let shutter = app.buttons["PhotoCapture"]
    XCTAssert(shutter.waitForExistence(timeout: 15), "the camera did not open")
    shutter.tap()
    let use = app.buttons["Use Photo"]
    XCTAssert(use.waitForExistence(timeout: 15), "no Use Photo after the shot")
    use.tap()
    _ = wait("Continue", 60)
    // Focus tools with real touches: a tap adds a spot; a drag draws a box; dragging inside the box moves it.
    let picture = wait("The picture")
    picture.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.3)).tap()
    picture.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.25)).press(forDuration: 0.05, thenDragTo: picture.coordinate(withNormalizedOffset: CGVector(dx: 0.75, dy: 0.7)))
    picture.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.05, thenDragTo: picture.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.55)))
    XCTAssert(item("Suggested").isEnabled, "the focus did not change")
    mixWithPalette()
    wait("Close").tap()
    wait("Discard", 5).tap()
  }
}
