// The palette model (Swapper) on Core ML. The page plays the game and asks for one network call at a time: the tokens go in, the
// scores for adding each tube, for stopping, and for replacing each chosen tube come out.
// The model is exported for a fixed number of tubes; fewer are padded and masked.
import CoreML
import Foundation

/// The export keeps this many color tokens after the tube tokens.
private let slotsForColors = 15
private var chosen: MLModel?
private var chosenUnits = ""
private let pick = NSLock()

private func run(_ m: MLModel, _ x: MLMultiArray, _ keep: MLMultiArray) -> MLMultiArray? {
  (try? MLDictionaryFeatureProvider(dictionary: ["x": x, "keep": keep])).flatMap { predict(m, $0) }?.featureValue(for: "y")?.multiArrayValue
}

/// The model on the GPU where the GPU can run it (the 32-bit export, `SwapperGPU`), otherwise on the CPU (the 16-bit export).
/// The GPU is tried once; what was chosen, and how long a call takes there, is kept for the app's notes.
private func swapper(_ dir: UnsafePointer<CChar>, _ x: MLMultiArray, _ keep: MLMultiArray) -> MLModel? {
  pick.lock(); defer { pick.unlock() }
  if let m = chosen { return m }
  for (name, file, units) in [("gpu", "SwapperGPU", MLComputeUnits.cpuAndGPU), ("cpu", "Swapper", MLComputeUnits.cpuOnly)] {
    guard let m = model(dir, file, units: units, key: "Swapper/" + name), run(m, x, keep) != nil else { forget("Swapper/" + name); continue }
    var times: [Double] = []
    for _ in 0..<3 { let t = Date(); _ = run(m, x, keep); times.append(-t.timeIntervalSinceNow) }
    chosen = m
    chosenUnits = "\(name), \(Int(times.sorted()[1] * 1000)) ms"
    break
  }
  return chosen
}

/// One call. tx: M x 36 floats, cx: K x 13 floats, rows: the chosen tube slots. out: add (M), stop (1), then for each row the
/// score of replacing that tube by each of the M tubes. Returns 1 on success, 0 when the model is missing, -1 for sizes it cannot take.
@_cdecl("mix_palette_net")
public func mixPaletteNet(_ dir: UnsafePointer<CChar>, _ tx: UnsafePointer<Float>, _ cx: UnsafePointer<Float>, _ m: Int32, _ k: Int32, _ rows: UnsafePointer<Int32>, _ nrows: Int32, _ out: UnsafeMutablePointer<Float>) -> Int32 {
  let M = Int(m), K = Int(k), colors = slotsForColors
  pick.lock(); let ready = chosen; pick.unlock()
  guard let any = ready ?? model(dir, "Swapper", units: .cpuOnly, key: "Swapper/sizes"), let shape = any.modelDescription.inputDescriptionsByName["x"]?.multiArrayConstraint?.shape, shape.count == 3 else { return 0 }
  let T = shape[1].intValue, size = T - colors
  guard M <= size, K <= colors, let x = try? MLMultiArray(shape: [1, NSNumber(value: T), 36], dataType: .float32), let keep = try? MLMultiArray(shape: [1, NSNumber(value: T)], dataType: .float32) else { return -1 }
  let xp = x.dataPointer.bindMemory(to: Float32.self, capacity: T * 36), kp = keep.dataPointer.bindMemory(to: Float32.self, capacity: T)
  memset(xp, 0, T * 36 * 4); memset(kp, 0, T * 4)
  memcpy(xp, tx, M * 36 * 4)
  for i in 0..<M { kp[i] = 1 }
  for c in 0..<K { memcpy(xp + (size + c) * 36, cx + c * 13, 13 * 4); kp[size + c] = 1 }
  guard let net = swapper(dir, x, keep), let y = run(net, x, keep), y.count == size + size * size + 1 else { return 0 }
  if ready == nil { forget("Swapper/sizes") }   // only needed to learn the sizes before a model was chosen
  for j in 0..<M { out[j] = y[j].floatValue }
  out[M] = y[y.count - 1].floatValue
  for r in 0..<Int(nrows) { let i = Int(rows[r]); for j in 0..<M { out[M + 1 + r * M + j] = y[size + i * size + j].floatValue } }
  return 1
}

/// The sizes the bundled model takes: its token count less the color slots is the most tubes. Returns 1 when the model could be read.
@_cdecl("mix_net_limits")
public func mixNetLimits(_ dir: UnsafePointer<CChar>, _ tubes: UnsafeMutablePointer<Int32>, _ colors: UnsafeMutablePointer<Int32>) -> Int32 {
  guard let any = model(dir, "Swapper", units: .cpuOnly, key: "Swapper/sizes"), let shape = any.modelDescription.inputDescriptionsByName["x"]?.multiArrayConstraint?.shape, shape.count == 3 else { return 0 }
  defer { forget("Swapper/sizes") }
  tubes.pointee = Int32(shape[1].intValue - slotsForColors); colors.pointee = Int32(slotsForColors)
  return 1
}

/// Which hardware the palette model ended up on, for the app's own notes.
@_cdecl("mix_net_units")
public func mixNetUnits() -> UnsafeMutablePointer<CChar>? { pick.lock(); defer { pick.unlock() }; return strdup(chosenUnits) }
