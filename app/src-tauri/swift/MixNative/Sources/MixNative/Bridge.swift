// Shared plumbing for the bridge: the photos handed over by the page (kept by slot name), pixel buffers, Core ML model loading,
// and JSON back to Rust. Everything exported to Rust is a plain C function; strings returned are freed by the caller.
import CoreGraphics
import CoreML
import CoreVideo
import Foundation
import ImageIO

private var photos: [String: CGImage] = [:]
private var models: [String: MLModel] = [:]
private let lock = NSLock()

func photo(_ slot: UnsafePointer<CChar>) -> CGImage? { lock.lock(); defer { lock.unlock() }; return photos[String(cString: slot)] }

/// Loads a bundled Core ML model once. `units` says where it may run; `.all` lets Core ML use the GPU and Neural Engine.
func model(_ dir: UnsafePointer<CChar>, _ name: String, units: MLComputeUnits = .all, key: String? = nil) -> MLModel? {
  let k = key ?? name
  lock.lock(); defer { lock.unlock() }
  if let m = models[k] { return m }
  let cfg = MLModelConfiguration()
  cfg.computeUnits = units
  let m = try? MLModel(contentsOf: URL(fileURLWithPath: String(cString: dir)).appendingPathComponent(name + ".mlmodelc"), configuration: cfg)
  models[k] = m
  return m
}

/// Drops a cached model (the palette model's slower placement, once the faster one is chosen).
func forget(_ key: String) { lock.lock(); models[key] = nil; lock.unlock() }

/// Core ML models are used by one thread at a time: two labels are read at once, and both use the swatch model.
private let predicting = NSLock()
func predict(_ m: MLModel, _ input: MLFeatureProvider) -> MLFeatureProvider? { predicting.lock(); defer { predicting.unlock() }; return try? m.prediction(from: input) }

func json(_ value: Any) -> UnsafeMutablePointer<CChar>? {
  guard let d = try? JSONSerialization.data(withJSONObject: value), let s = String(data: d, encoding: .utf8) else { return nil }
  return strdup(s)
}

/// A photo (or part of it) drawn into a w x h BGRA buffer. `letterbox` keeps the shape and pads with gray, as the segmentation
/// models were trained; the returned scale and padding map model coordinates back to the source rectangle.
func buffer(_ image: CGImage, rect: CGRect? = nil, w: Int, h: Int, letterbox: Bool) -> (CVPixelBuffer, scale: CGFloat, padX: CGFloat, padY: CGFloat)? {
  let src = rect.flatMap { image.cropping(to: $0) } ?? image
  var pb: CVPixelBuffer?
  let attrs = [kCVPixelBufferCGImageCompatibilityKey: true, kCVPixelBufferCGBitmapContextCompatibilityKey: true, kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary
  guard CVPixelBufferCreate(nil, w, h, kCVPixelFormatType_32BGRA, attrs, &pb) == kCVReturnSuccess, let buf = pb else { return nil }
  CVPixelBufferLockBaseAddress(buf, [])
  defer { CVPixelBufferUnlockBaseAddress(buf, []) }
  guard let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buf), width: w, height: h, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buf), space: CGColorSpaceCreateDeviceRGB(),
    bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
  ctx.setFillColor(red: 114 / 255, green: 114 / 255, blue: 114 / 255, alpha: 1)
  ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
  ctx.interpolationQuality = .high
  let sw = CGFloat(src.width), sh = CGFloat(src.height), scale = letterbox ? min(CGFloat(w) / sw, CGFloat(h) / sh) : 1
  let dw = letterbox ? sw * scale : CGFloat(w), dh = letterbox ? sh * scale : CGFloat(h), px = (CGFloat(w) - dw) / 2, py = (CGFloat(h) - dh) / 2
  ctx.draw(src, in: CGRect(x: px, y: py, width: dw, height: dh))
  return (buf, scale, px, py)
}

/// Hands a photo (JPEG or PNG bytes) to the native side under a slot name. Returns 1 when it could be read.
@_cdecl("mix_set_image")
public func mixSetImage(_ slot: UnsafePointer<CChar>, _ bytes: UnsafePointer<UInt8>, _ len: Int) -> Int32 {
  guard let src = CGImageSourceCreateWithData(Data(bytes: bytes, count: len) as CFData, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { return 0 }
  lock.lock(); photos[String(cString: slot)] = img; lock.unlock()
  return 1
}
