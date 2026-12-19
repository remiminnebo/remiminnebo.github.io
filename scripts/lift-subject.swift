// Lifts the subject out of a picture with macOS's own Vision subject lifting (the same as "Lift subject from
// background" in Photos): writes a greyscale mask the size of the picture, white where the subject is. Cast shadows
// and the paper fall away; cream parts of the subject itself (a paper sun, a white bell) stay, which a colour flood
// can't manage. scripts/build-marks.mjs uses <picture>.mask.png in place of its own cut when one is there.
//   swift scripts/lift-subject.swift in.webp [more.webp ...]     (writes in.webp.mask.png beside each)
import AppKit
import CoreImage
import Foundation
import Vision

let context = CIContext()
var failed = false
for path in CommandLine.arguments.dropFirst() {
  let url = URL(fileURLWithPath: path)
  guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
    let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
  else {
    FileHandle.standardError.write("cannot read \(path)\n".data(using: .utf8)!)
    failed = true
    continue
  }
  let request = VNGenerateForegroundInstanceMaskRequest()
  let handler = VNImageRequestHandler(cgImage: image, options: [:])
  do {
    try handler.perform([request])
    guard let result = request.results?.first else {
      FileHandle.standardError.write("no subject in \(path)\n".data(using: .utf8)!)
      failed = true
      continue
    }
    let mask = try result.generateScaledMaskForImage(forInstances: result.allInstances, from: handler)
    let ci = CIImage(cvPixelBuffer: mask)
    guard let cg = context.createCGImage(ci, from: ci.extent) else { throw NSError(domain: "lift", code: 1) }
    let rep = NSBitmapImageRep(cgImage: cg)
    let out = URL(fileURLWithPath: path + ".mask.png")
    try rep.representation(using: .png, properties: [:])!.write(to: out)
    print("\(out.lastPathComponent) \(cg.width)x\(cg.height) instances=\(result.allInstances.count)")
  } catch {
    FileHandle.standardError.write("failed \(path): \(error)\n".data(using: .utf8)!)
    failed = true
  }
}
exit(failed ? 1 : 0)
