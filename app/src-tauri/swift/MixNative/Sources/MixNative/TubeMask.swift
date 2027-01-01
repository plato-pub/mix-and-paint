import CoreGraphics
import CoreML
import CoreVideo
import Foundation

/// MobileNetV3-Small, run 17. The two output planes contain foreground and inner-edge logits.
enum TubeMask {
  static let size = 640
  static let minimumSeed = 667  // 240 pixels at 384, scaled by area

  static func detect(_ dir: UnsafePointer<CChar>, _ image: CGImage) -> Masks? {
    let scale = CGFloat(size) / CGFloat(max(image.width, image.height))
    let w = max(1, Int((CGFloat(image.width) * scale).rounded(.toNearestOrEven)))
    let h = max(1, Int((CGFloat(image.height) * scale).rounded(.toNearestOrEven)))
    guard let m = model(dir, "Tube", units: .cpuOnly),
      let (pixels, _, _, _) = buffer(image, w: w, h: h, letterbox: false),
      let array = input(pixels, w, h),
      let features = try? MLDictionaryFeatureProvider(dictionary: ["image": array]),
      let logits = predict(m, features)?.featureValue(for: "logits")?.multiArrayValue,
      let masks = decode(logits, w, h) else { return nil }
    let sx = CGFloat(image.width) / CGFloat(w), sy = CGFloat(image.height) / CGFloat(h)
    let boxes = masks.boxes.map {
      Det(x: $0.x * sx, y: $0.y * sy, w: $0.w * sx, h: $0.h * sy, score: $0.score)
    }
    return Masks(labels: masks.labels, boxes: boxes)
  }

  private static func input(_ pixels: CVPixelBuffer, _ w: Int, _ h: Int) -> MLMultiArray? {
    guard let a = try? MLMultiArray(shape: [1, 3, 640, 640], dataType: .float32),
      CVPixelBufferLockBaseAddress(pixels, .readOnly) == kCVReturnSuccess else { return nil }
    defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
    guard let src = CVPixelBufferGetBaseAddress(pixels)?.assumingMemoryBound(to: UInt8.self) else { return nil }
    let row = CVPixelBufferGetBytesPerRow(pixels), dst = a.dataPointer.assumingMemoryBound(to: Float.self)
    let mean: [Float] = [0.485, 0.456, 0.406], std: [Float] = [0.229, 0.224, 0.225]
    let offset = (size - h) / 2 * size + (size - w) / 2
    for c in 0..<3 {
      let plane = dst + c * size * size
      let lookup = (0..<256).map { (Float($0) / 255 - mean[c]) / std[c] }
      plane.update(repeating: lookup[114], count: size * size)
      for y in 0..<h {
        let line = src + y * row + (2 - c), target = plane + offset + y * size
        for x in 0..<w { target[x] = lookup[Int(line[x * 4])] }
      }
    }
    return a
  }

  struct Masks {
    let labels: [Int32] // zero is background, each positive value identifies one tube
    let boxes: [Det]
  }

  static func decode(_ a: MLMultiArray, _ w: Int, _ h: Int) -> Masks? {
    guard a.dataType == .float32, a.shape.map({ $0.intValue }) == [1,2,160,160],
      (1...size).contains(w), (1...size).contains(h) else { return nil }
    let data = a.dataPointer.assumingMemoryBound(to: Float.self), strides = a.strides.map { $0.intValue }
    // Half-pixel sampling matches training's bilinear upsampling before sigmoid.
    func axis(_ count: Int, _ stride: Int) -> [(Int, Int, Float)] {
      (0..<count).map { i in
        let t = max(0, min(159, (Float(i + (size - count) / 2) + 0.5) / 4 - 0.5))
        return (Int(t) * stride, min(159, Int(t) + 1) * stride, t - floor(t))
      }
    }
    let xs = axis(w, strides[3]), ys = axis(h, strides[2])
    var labels = [Int32](repeating: 0, count: w*h), probability = [Float](repeating: 0, count: w*h)
    for y in 0..<h {
      let (top, bottom, dy) = ys[y]
      for x in 0..<w {
        let (left, right, dx) = xs[x]
        func sample(_ base: Int) -> Float {
          let p = data + base
          let u = p[top+left] * (1-dx) + p[top+right] * dx
          let v = p[bottom+left] * (1-dx) + p[bottom+right] * dx
          return u * (1-dy) + v * dy
        }
        let fg = sample(0)
        if fg < 1.3862944 { continue } // logit(0.80)
        let i = y*w+x
        probability[i] = 1 / (1 + exp(-fg))
        if sample(strides[1]) < -0.6190392 { labels[i] = -1 } // logit(0.35)
      }
    }

    // Label eight-connected interior seeds. Ignore fragments below the calibrated area.
    var count: Int32 = 0, queue = [Int]()
    for i in labels.indices where labels[i] == -1 {
      queue.removeAll(keepingCapacity: true)
      queue.append(i)
      labels[i] = count + 1
      var head = 0
      while head < queue.count {
        let j = queue[head], x = j % w, y = j / w
        head += 1
        for yy in max(0,y-1)...min(h-1,y+1) {
          for xx in max(0,x-1)...min(w-1,x+1) where labels[yy*w+xx] == -1 {
            labels[yy*w+xx] = count + 1
            queue.append(yy*w+xx)
          }
        }
      }
      if queue.count >= minimumSeed { count += 1 }
      else { for j in queue { labels[j] = 0 } }
    }
    guard count > 0 else { return Masks(labels: labels, boxes: []) }
    fillNearest(&labels, probability, w, h)
    struct Bounds {
      var left = 640, right = 0, top = 640, bottom = 0, area = 0
      var score = 0.0
    }
    var bounds = [Bounds](repeating: Bounds(), count: Int(count)+1)
    for i in labels.indices where labels[i] > 0 {
      let j = Int(labels[i]), x = i % w, y = i / w
      bounds[j].left = min(bounds[j].left, x)
      bounds[j].right = max(bounds[j].right, x)
      bounds[j].top = min(bounds[j].top, y)
      bounds[j].bottom = max(bounds[j].bottom, y)
      bounds[j].area += 1
      bounds[j].score += Double(probability[i])
    }
    let boxes = bounds.dropFirst().map {
      Det(x: CGFloat($0.left), y: CGFloat($0.top), w: CGFloat($0.right-$0.left+1),
          h: CGFloat($0.bottom-$0.top+1), score: Float($0.score / Double($0.area)))
    }.sorted { $0.score > $1.score }
    return Masks(labels: labels, boxes: Array(boxes.prefix(300)))
  }

  // Exact squared Euclidean distance transform. Find the closest seed in each column,
  // then the lower envelope of the squared distance functions along each row.
  static func fillNearest(_ labels: inout [Int32], _ probability: [Float], _ w: Int, _ h: Int) {
    let infinity = w*w + h*h + 1
    var cost = [Int](repeating: infinity, count: w*h)
    for x in 0..<w {
      var last = -1
      for y in 0..<h {
        let i = y*w+x
        if labels[i] > 0 { last = y }
        if last >= 0 { cost[i] = (y-last)*(y-last) }
      }
      last = -1
      for y in (0..<h).reversed() {
        let i = y*w+x
        if labels[i] > 0 { last = y }
        if last >= 0 && (last-y)*(last-y) < cost[i] {
          cost[i] = (last-y)*(last-y)
          labels[i] = labels[last*w+x]
        } else if cost[i] < infinity && cost[i] > 0 {
          labels[i] = labels[(y-Int(sqrt(Double(cost[i]))))*w+x]
        }
      }
    }
    var sites = [Int](repeating: 0, count: w), starts = [Double](repeating: 0, count: w)
    var ids = [Int32](repeating: 0, count: w)
    for y in 0..<h {
      let row = y*w
      var k = -1
      for x in 0..<w where cost[row+x] < infinity {
        var cut = -Double.infinity
        while k >= 0 {
          let q = sites[k]
          cut = Double(cost[row+x]+x*x-cost[row+q]-q*q) / Double(2*(x-q))
          if cut > starts[k] { break }
          k -= 1
        }
        k += 1
        sites[k] = x
        starts[k] = k == 0 ? -Double.infinity : cut
        ids[k] = labels[row+x]
      }
      var j = 0
      for x in 0..<w {
        while j < k && starts[j+1] < Double(x) { j += 1 }
        labels[row+x] = probability[row+x] > 0 && k >= 0 ? ids[j] : 0
      }
    }
  }
}
