// Draws the Mac app's icon from the iPad app's: swift tools/mac-art.swift, from the repository root.
// The Mac wants a rounded tile with room around it, at every size.
import AppKit

let source = NSImage(contentsOfFile: "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png")!
let folder = "mac/SabotsRacing/Assets.xcassets/AppIcon.appiconset"
try FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)

func draw(_ pixels: Int) throws {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels, bitsPerSample: 8, samplesPerPixel: 4,
                                  hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    NSGraphicsContext.current!.imageInterpolation = .high
    let unit = CGFloat(pixels) / 1024
    let tile = NSRect(x: 100 * unit, y: 100 * unit, width: 824 * unit, height: 824 * unit)
    let shape = NSBezierPath(roundedRect: tile, xRadius: 185 * unit, yRadius: 185 * unit)
    let shadow = NSShadow()
    shadow.shadowColor = .black.withAlphaComponent(0.3)
    shadow.shadowOffset = NSSize(width: 0, height: -10 * unit)
    shadow.shadowBlurRadius = 20 * unit
    NSGraphicsContext.saveGraphicsState()
    shadow.set()
    NSColor.white.setFill()
    shape.fill()
    NSGraphicsContext.restoreGraphicsState()
    shape.addClip()
    source.draw(in: tile)
    try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(folder)/icon-\(pixels).png"))
}

for pixels in [16, 32, 64, 128, 256, 512, 1024] { try draw(pixels) }
let images = [16, 32, 128, 256, 512].flatMap { size in
    [1, 2].map { #"    { "idiom": "mac", "size": "\#(size)x\#(size)", "scale": "\#($0)x", "filename": "icon-\#(size * $0).png" }"# }
}
let info = #""info": { "author": "xcode", "version": 1 }"#
try "{\n  \"images\": [\n\(images.joined(separator: ",\n"))\n  ],\n  \(info)\n}\n".write(toFile: folder + "/Contents.json", atomically: true, encoding: .utf8)
try "{ \(info) }\n".write(toFile: "mac/SabotsRacing/Assets.xcassets/Contents.json", atomically: true, encoding: .utf8)
