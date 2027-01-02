// tools/mascot/cutout.swift: cut the subject out of an image with macOS Vision (macOS 14+, local, free).
// Writes a PNG of the same size with the background transparent. Exit 3 when Vision finds no subject.
//   swiftc -O tools/mascot/cutout.swift -o tools/mascot/.cutout && tools/mascot/.cutout in.png out.png
import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count == 3 else { FileHandle.standardError.write("usage: cutout in.png out.png\n".data(using: .utf8)!); exit(2) }
guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: args[1]) as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
  FileHandle.standardError.write("cannot read \(args[1])\n".data(using: .utf8)!); exit(1)
}
let request = VNGenerateForegroundInstanceMaskRequest()
let handler = VNImageRequestHandler(cgImage: image, options: [:])
do { try handler.perform([request]) } catch { FileHandle.standardError.write("vision: \(error)\n".data(using: .utf8)!); exit(1) }
guard let result = request.results?.first, !result.allInstances.isEmpty else { exit(3) }
// Every instance: a figure plus a detached prop counts as one subject here.
let masked = try result.generateMaskedImage(ofInstances: result.allInstances, from: handler, croppedToInstancesExtent: false)
let ci = CIImage(cvPixelBuffer: masked)
let ctx = CIContext()
guard let out = ctx.createCGImage(ci, from: ci.extent),
      let dst = CGImageDestinationCreateWithURL(URL(fileURLWithPath: args[2]) as CFURL, UTType.png.identifier as CFString, 1, nil) else { exit(1) }
CGImageDestinationAddImage(dst, out, nil)
exit(CGImageDestinationFinalize(dst) ? 0 : 1)
