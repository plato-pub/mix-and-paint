// Paint tubes in a photo: where they are (the tube segmentation model), what each label says (Vision text recognition) and the
// color of its printed swatch (the swatch segmentation model). Matching the text to a paint happens in the page (core/matcher.ts).
import CoreML
import Foundation
import Vision

struct Det { let x: CGFloat, y: CGFloat, w: CGFloat, h: CGFloat, score: Float }

/// Runs the swatch model (MobileNetV3-Small with a foreground head) on a 384-pixel letterboxed view of the tube crop and returns
/// its patches as boxes in source pixels, most certain first. The model gives one 96 x 96 map of logits; a patch is a connected
/// group of pixels at or above 0.8 once the map is scaled up to 384, at least 16 pixels large, scored by its mean probability.
/// nil means the model could not be loaded or run, which is not the same as finding nothing.
private func detectSwatches(_ dir: UnsafePointer<CChar>, _ image: CGImage) -> [Det]? {
  let n = 384, q = 96
  guard let m = model(dir, "Swatch", units: .cpuOnly), let (pb, scale, px, py) = buffer(image, w: n, h: n, letterbox: true),
    let a = try? MLMultiArray(shape: [1, 3, 384, 384], dataType: .float32), CVPixelBufferLockBaseAddress(pb, .readOnly) == kCVReturnSuccess else { return nil }
  if let src = CVPixelBufferGetBaseAddress(pb)?.assumingMemoryBound(to: UInt8.self) {
    let row = CVPixelBufferGetBytesPerRow(pb), dst = a.dataPointer.assumingMemoryBound(to: Float.self), mean: [Float] = [0.485, 0.456, 0.406], std: [Float] = [0.229, 0.224, 0.225]
    for c in 0..<3 {
      let look = (0..<256).map { (Float($0) / 255 - mean[c]) / std[c] }, plane = dst + c * n * n
      for y in 0..<n { let line = src + y * row + (2 - c); for x in 0..<n { plane[y * n + x] = look[Int(line[x * 4])] } }
    }
  }
  CVPixelBufferUnlockBaseAddress(pb, .readOnly)
  guard let input = try? MLDictionaryFeatureProvider(dictionary: ["image": a]), let out = predict(m, input)?.featureValue(for: "logits")?.multiArrayValue,
    out.dataType == .float32, out.shape.map({ $0.intValue }) == [1, 1, q, q] else { return nil }
  let z = out.dataPointer.assumingMemoryBound(to: Float.self), sy = out.strides[2].intValue, sx = out.strides[3].intValue
  // Scaled up the way training did it (bilinear, half-pixel centers) before the cut.
  let at = (0..<n).map { i -> (Int, Int, Float) in let t = max(0, min(Float(q - 1), (Float(i) + 0.5) / 4 - 0.5)); return (Int(t), min(q - 1, Int(t) + 1), t - floor(t)) }
  var prob = [Float](repeating: 0, count: n * n)
  for y in 0..<n { let (t, b, dy) = at[y]
    for x in 0..<n { let (l, r, dx) = at[x]
      let v = (z[t * sy + l * sx] * (1 - dx) + z[t * sy + r * sx] * dx) * (1 - dy) + (z[b * sy + l * sx] * (1 - dx) + z[b * sy + r * sx] * dx) * dy
      if v >= 1.3862944 { prob[y * n + x] = 1 / (1 + exp(-v)) }   // logit(0.8)
    }
  }
  var seen = [Bool](repeating: false, count: n * n), found: [Det] = [], queue: [Int] = []
  for i in 0..<n * n where prob[i] > 0 && !seen[i] {
    queue.removeAll(keepingCapacity: true); queue.append(i); seen[i] = true
    var head = 0, x0 = n, x1 = 0, y0 = n, y1 = 0, sum: Float = 0
    while head < queue.count {
      let j = queue[head], x = j % n, y = j / n; head += 1
      x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y); sum += prob[j]
      for yy in max(0, y - 1)...min(n - 1, y + 1) { for xx in max(0, x - 1)...min(n - 1, x + 1) where prob[yy * n + xx] > 0 && !seen[yy * n + xx] { seen[yy * n + xx] = true; queue.append(yy * n + xx) } }
    }
    if queue.count >= 16 { found.append(Det(x: (CGFloat(x0) - px) / scale, y: (CGFloat(y0) - py) / scale, w: CGFloat(x1 - x0 + 1) / scale, h: CGFloat(y1 - y0 + 1) / scale, score: sum / Float(queue.count))) }
  }
  return found.sorted { $0.score > $1.score }
}

/// Tubes in the photo: [{ box: [x, y, w, h] as fractions of the photo, score }], most certain first.
@_cdecl("mix_detect_tubes")
public func mixDetectTubes(_ slot: UnsafePointer<CChar>, _ dir: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar>? {
  guard let img = photo(slot), let dets = TubeMask.detect(dir, img)?.boxes else { return nil }
  let W = CGFloat(img.width), H = CGFloat(img.height)
  var out: [[String: Any]] = []
  for d in dets {
    let r = CGRect(x: d.x, y: d.y, width: d.w, height: d.h).intersection(CGRect(x: 0, y: 0, width: W, height: H))
    // Distinct masks can have strongly overlapping rectangles when tubes lie diagonally.
    if r.width < 8 || r.height < 8 { continue }
    out.append(["box": [r.minX / W, r.minY / H, r.width / W, r.height / H], "score": d.score])
  }
  return json(out)
}

/// One reading pass over `image` turned one way. Returns the readings (best first per line) and how much confident text there was.
private func read(_ image: CGImage, _ way: CGImagePropertyOrientation, accurate: Bool) -> (lines: [String], weight: Float) {
  let req = VNRecognizeTextRequest()
  req.recognitionLevel = accurate ? .accurate : .fast
  req.usesLanguageCorrection = false
  req.minimumTextHeight = 0.01
  req.recognitionLanguages = ["en-US"]
  guard (try? VNImageRequestHandler(cgImage: image, orientation: way, options: [:]).perform([req])) != nil else { return ([], 0) }
  var lines: [String] = [], weight: Float = 0
  for obs in req.results ?? [] {
    for (i, c) in obs.topCandidates(accurate ? 3 : 1).enumerated() where c.confidence >= 0.15 {
      let t = c.string.trimmingCharacters(in: .whitespaces)
      if t.isEmpty { continue }
      if !lines.contains(t) { lines.append(t) }
      if i == 0 && t.count >= 3 { weight += c.confidence * Float(min(t.count, 12)) }
    }
  }
  return (lines, weight)
}

/// One tube: { lines: [text], swatch: [r, g, b] | null, ms }. The label is read from the tube's rectangle scaled to 768 pixels on its long side.
@_cdecl("mix_read_tube")
public func mixReadTube(_ slot: UnsafePointer<CChar>, _ dir: UnsafePointer<CChar>, _ x: Double, _ y: Double, _ w: Double, _ h: Double) -> UnsafeMutablePointer<CChar>? {
  guard let img = photo(slot) else { return nil }
  let started = Date(), W = Double(img.width), H = Double(img.height), grow = 0.03
  let rect = CGRect(x: (x - grow * w) * W, y: (y - grow * h) * H, width: w * (1 + 2 * grow) * W, height: h * (1 + 2 * grow) * H).intersection(CGRect(x: 0, y: 0, width: W, height: H)).integral
  guard rect.width >= 8, rect.height >= 8, let crop = img.cropping(to: rect) else { return json(["lines": [String](), "swatch": NSNull(), "ms": 0]) }
  let k = 768 / Double(max(crop.width, crop.height)), cw = max(1, Int(Double(crop.width) * k)), ch = max(1, Int(Double(crop.height) * k))
  var label = crop
  if let (pb, _, _, _) = buffer(crop, w: cw, h: ch, letterbox: false) { var cg: CGImage?; VTCreateCGImageFromCVPixelBufferCompat(pb, &cg); if let cg { label = cg } }
  // A tube can lie any way up. A quick pass each way finds which way the label reads; the careful pass is spent on that way,
  // and on the runner-up when it is nearly as good.
  let ways: [CGImagePropertyOrientation] = [.up, .right, .down, .left]
  let quick = ways.map { read(label, $0, accurate: false).weight }, order = ways.indices.sorted { quick[$0] > quick[$1] }
  var lines = read(label, ways[order[0]], accurate: true).lines
  if quick[order[1]] > 0.6 * quick[order[0]] || lines.count < 2 { for t in read(label, ways[order[1]], accurate: true).lines where !lines.contains(t) { lines.append(t) } }
  // The printed swatch: the middle of the most certain swatch box, as the median of each channel.
  var swatch: Any = NSNull()
  if let s = detectSwatches(dir, crop)?.first, let (pb, _, _, _) = buffer(crop, rect: CGRect(x: s.x + 0.2 * s.w, y: s.y + 0.2 * s.h, width: 0.6 * s.w, height: 0.6 * s.h).integral, w: 16, h: 16, letterbox: false) {
    CVPixelBufferLockBaseAddress(pb, .readOnly)
    if let base = CVPixelBufferGetBaseAddress(pb)?.assumingMemoryBound(to: UInt8.self) {
      let row = CVPixelBufferGetBytesPerRow(pb)
      var ch: [[UInt8]] = [[], [], []]
      for yy in 0..<16 { for xx in 0..<16 { for c in 0..<3 { ch[c].append(base[yy * row + xx * 4 + (2 - c)]) } } }
      swatch = ch.map { Int($0.sorted()[128]) }
    }
    CVPixelBufferUnlockBaseAddress(pb, .readOnly)
  }
  return json(["lines": lines, "swatch": swatch, "ms": -started.timeIntervalSinceNow * 1000])
}

/// A pixel buffer as a CGImage (VideoToolbox is not needed for this one conversion).
private func VTCreateCGImageFromCVPixelBufferCompat(_ pb: CVPixelBuffer, _ out: inout CGImage?) {
  CVPixelBufferLockBaseAddress(pb, .readOnly)
  defer { CVPixelBufferUnlockBaseAddress(pb, .readOnly) }
  let ctx = CGContext(data: CVPixelBufferGetBaseAddress(pb), width: CVPixelBufferGetWidth(pb), height: CVPixelBufferGetHeight(pb), bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(pb),
    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
  out = ctx?.makeImage()
}
