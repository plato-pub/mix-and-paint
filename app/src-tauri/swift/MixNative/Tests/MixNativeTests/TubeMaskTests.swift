import CoreML
import XCTest
@testable import MixNative

final class TubeMaskTests: XCTestCase {
  func testNearestSeedMatchesBruteForce() {
    let w = 31, h = 23, seeds = [(0,3), (0,13), (6,7), (23,0), (23,22), (30,9)]
    var labels = [Int32](repeating: 0, count: w*h)
    for (i, pair) in seeds.enumerated() { labels[pair.1*w+pair.0] = Int32(i+1) }
    var foreground = [Float](repeating: 1, count: w*h)
    foreground[3] = 0
    TubeMask.fillNearest(&labels, foreground, w, h)
    for i in labels.indices {
      let distances = seeds.map { x, y -> Int in
        let dx = x - i % w, dy = y - i / w
        return dx*dx + dy*dy
      }
      let first = distances.firstIndex(of: distances.min()!)!
      XCTAssertEqual(labels[i], i == 3 ? 0 : Int32(first+1))
    }
  }

  func testTwoInteriorsWithSharedBoundaryAndPaddedRows() throws {
    let logits = try MLMultiArray(shape: [1,2,160,160], dataType: .float32)
    let p = logits.dataPointer.assumingMemoryBound(to: Float.self)
    p.update(repeating: -10, count: logits.count)
    XCTAssertEqual(TubeMask.decode(logits, 640, 320)?.boxes.count, 0)
    for y in 0..<160 {
      for x in 0..<160 {
        if y < 20 || (50..<110).contains(y) && (20..<140).contains(x) { p[y*160+x] = 10 }
        if (78..<82).contains(x) { p[160*160+y*160+x] = 10 }
      }
    }
    let result = try XCTUnwrap(TubeMask.decode(logits, 640, 320))
    XCTAssertEqual(result.boxes.count, 2)
    XCTAssertEqual(result.labels.first, 0)
    XCTAssertGreaterThan(result.labels[160*640+319], 0)
    XCTAssertNotEqual(result.labels[160*640+100], result.labels[160*640+500])
  }
}
