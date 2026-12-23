// Traces SF Symbols into symbols.json, since a browser can't draw them.
// Run from this folder on a Mac, naming every symbol the phones use:
//   swift trace-symbols.swift $(node -p "Object.keys(require('./symbols.json')).join(' ')") new.symbol
import AppKit
import Vision

let scale: CGFloat = 8
var symbols: [String: Any] = [:]

for name in CommandLine.arguments.dropFirst() {
  let medium = NSImage.SymbolConfiguration(pointSize: 100, weight: .medium)
  guard
    let image = NSImage(systemSymbolName: name, accessibilityDescription: nil)?
      .withSymbolConfiguration(medium)
  else {
    fatalError("No SF Symbol is named \(name)")
  }
  let size = image.size
  let width = Int(size.width * scale)
  let height = Int(size.height * scale)
  let context = CGContext(
    data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpaceCreateDeviceRGB(),
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  context.setFillColor(CGColor(gray: 1, alpha: 1))
  context.fill(CGRect(x: 0, y: 0, width: width, height: height))
  context.scaleBy(x: scale, y: scale)
  NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
  image.draw(in: CGRect(origin: .zero, size: size))

  let request = VNDetectContoursRequest()
  request.contrastAdjustment = 1
  request.detectsDarkOnLight = true
  request.maximumImageDimension = max(width, height)
  try VNImageRequestHandler(cgImage: context.makeImage()!).perform([request])
  let contours = request.results!.first!

  var path = ""
  for index in 0..<contours.contourCount {
    let contour = try contours.contour(at: index)
    let outline = (try? contour.polygonApproximation(epsilon: 0.0009)) ?? contour
    for (position, point) in outline.normalizedPoints.enumerated() {
      let x = CGFloat(point.x) * size.width
      let y = (1 - CGFloat(point.y)) * size.height
      path += (position == 0 ? "M" : "L") + String(format: "%.1f %.1f", x, y)
    }
    path += "Z"
  }
  symbols[name] = ["width": Double(size.width), "height": Double(size.height), "path": path]
}

let json = try JSONSerialization.data(
  withJSONObject: symbols, options: [.prettyPrinted, .sortedKeys])
try json.write(to: URL(fileURLWithPath: "symbols.json"))
