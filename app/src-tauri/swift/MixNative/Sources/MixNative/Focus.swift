// Where the eye goes in a photo, from Vision: the lifted subject where the system offers it (iOS 17), otherwise people, otherwise
// salient objects. The page snaps the answer to its own blocks and lets the painter change it.
import CoreVideo
import Foundation
import Vision

/// Copies a one-channel mask (8-bit or float) into `out` at w x h, as 0 or 255; returns the share of pixels that are on.
private func resample(_ pb: CVPixelBuffer, cut: Float, w: Int, h: Int, into out: UnsafeMutablePointer<UInt8>) -> Double {
  CVPixelBufferLockBaseAddress(pb, .readOnly)
  defer { CVPixelBufferUnlockBaseAddress(pb, .readOnly) }
  guard let base = CVPixelBufferGetBaseAddress(pb) else { return 0 }
  let sw = CVPixelBufferGetWidth(pb), sh = CVPixelBufferGetHeight(pb), row = CVPixelBufferGetBytesPerRow(pb), float = CVPixelBufferGetPixelFormatType(pb) == kCVPixelFormatType_OneComponent32Float
  var top: Float = float ? 0 : 1
  if float { for y in 0..<sh { let p = (base + y * row).assumingMemoryBound(to: Float32.self); for x in 0..<sw { top = max(top, p[x]) } } }
  var on = 0
  for y in 0..<h {
    let sy = min(sh - 1, (2 * y + 1) * sh / (2 * h))
    for x in 0..<w {
      let sx = min(sw - 1, (2 * x + 1) * sw / (2 * w))
      let v: Float = float ? (base + sy * row).assumingMemoryBound(to: Float32.self)[sx] / max(top, 1e-6) : Float((base + sy * row).assumingMemoryBound(to: UInt8.self)[sx]) / 255
      out[y * w + x] = v >= cut ? 255 : 0
      if v >= cut { on += 1 }
    }
  }
  return Double(on) / Double(w * h)
}

/// Writes a w x h mask (0 or 255) into `out`. Returns 0 when nothing useful was found, else what it shows: 1 people, 2 salient objects, 3 the lifted subject.
@_cdecl("mix_focus")
public func mixFocus(_ slot: UnsafePointer<CChar>, _ w: Int32, _ h: Int32, _ out: UnsafeMutablePointer<UInt8>) -> Int32 {
  guard let img = photo(slot) else { return 0 }
  let handler = VNImageRequestHandler(cgImage: img, options: [:]), W = Int(w), H = Int(h), useful = 0.02...0.9
  if #available(iOS 17.0, macOS 14.0, *) {
    let req = VNGenerateForegroundInstanceMaskRequest()
    if (try? handler.perform([req])) != nil, let r = req.results?.first, let pb = try? r.generateScaledMaskForImage(forInstances: r.allInstances, from: handler), useful.contains(resample(pb, cut: 0.5, w: W, h: H, into: out)) { return 3 }
  }
  let person = VNGeneratePersonSegmentationRequest()
  person.qualityLevel = .balanced
  person.outputPixelFormat = kCVPixelFormatType_OneComponent8
  if (try? handler.perform([person])) != nil, let pb = person.results?.first?.pixelBuffer, useful.contains(resample(pb, cut: 0.5, w: W, h: H, into: out)) { return 1 }
  let salient = VNGenerateObjectnessBasedSaliencyImageRequest()
  if (try? handler.perform([salient])) != nil, let pb = salient.results?.first?.pixelBuffer, useful.contains(resample(pb, cut: 0.35, w: W, h: H, into: out)) { return 2 }
  return 0
}
