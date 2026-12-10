import AppKit

let size = 1024
let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!
let context = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8,
                        bytesPerRow: 0, space: colorSpace, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
func color(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat, _ a: CGFloat = 1) -> CGColor {
    CGColor(red: r, green: g, blue: b, alpha: a)
}
let shell = CGRect(x: 100, y: 100, width: 824, height: 824)
let outline = CGPath(roundedRect: shell, cornerWidth: 174, cornerHeight: 174, transform: nil)
context.saveGState()
context.addPath(outline)
context.setShadow(offset: CGSize(width: 0, height: -12), blur: 28, color: color(0, 0, 0, 0.85))
context.setFillColor(color(0.06, 0.04, 0.11))
context.fillPath()
context.restoreGState()
context.addPath(outline)
context.clip()
let sky = CGGradient(colorsSpace: colorSpace, colors: [
    color(0.30, 0.12, 0.28), color(0.13, 0.09, 0.23), color(0.035, 0.042, 0.09)
] as CFArray, locations: [0, 0.46, 1])!
context.drawRadialGradient(sky, startCenter: CGPoint(x: 525, y: 525), startRadius: 8,
                           endCenter: CGPoint(x: 505, y: 505), endRadius: 500,
                           options: .drawsAfterEndLocation)

var seed: UInt64 = 170
func next() -> CGFloat {
    seed = 2862933555777941757 &* seed &+ 3037000493
    return CGFloat((seed >> 33) & 65535) / 65535
}
for _ in 0..<108 {
    let x = 126 + next() * 772
    let y = 124 + next() * 780
    let radius = 1 + next() * 2.6
    context.setFillColor(color(0.77, 0.8, 1, 0.2 + next() * 0.55))
    context.fillEllipse(in: CGRect(x: x, y: y, width: radius * 2, height: radius * 2))
}

let center = CGPoint(x: 512, y: 512)
func disc(_ radius: CGFloat) -> CGRect {
    CGRect(x: center.x - radius, y: center.y - radius, width: 2 * radius, height: 2 * radius)
}
context.saveGState()
context.translateBy(x: center.x, y: center.y)
context.rotate(by: 32 * .pi / 180)
context.setLineWidth(24)
context.setStrokeColor(color(1, 0.49, 0.3, 0.85))
context.setShadow(offset: .zero, blur: 42, color: color(1, 0.20, 0.27))
context.strokeEllipse(in: CGRect(x: -340, y: -118, width: 680, height: 236))
context.restoreGState()

context.saveGState()
context.setShadow(offset: .zero, blur: 46, color: color(0.85, 0.1, 0.30))
context.setFillColor(color(0.98, 0.30, 0.29))
context.fillEllipse(in: disc(217))
context.restoreGState()
context.setFillColor(color(0.035, 0.027, 0.075))
context.fillEllipse(in: disc(197).offsetBy(dx: -11, dy: 10))

let star = CGMutablePath()
star.move(to: CGPoint(x: 512, y: 683))
for point in [(544, 546), (652, 512), (544, 478), (512, 341),
              (480, 478), (372, 512), (480, 546)] {
    star.addLine(to: CGPoint(x: point.0, y: point.1))
}
star.closeSubpath()
context.setShadow(offset: .zero, blur: 30, color: color(1, 0.45, 0.32))
context.addPath(star)
context.setFillColor(color(1, 0.89, 0.68))
context.fillPath()

let image = context.makeImage()!
let base = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
for size in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let pixels = size * scale
        let resized = CGContext(data: nil, width: pixels, height: pixels, bitsPerComponent: 8, bytesPerRow: 0,
                                space: colorSpace, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        resized.interpolationQuality = .high
        resized.draw(image, in: CGRect(x: 0, y: 0, width: pixels, height: pixels))
        let png = NSBitmapImageRep(cgImage: resized.makeImage()!).representation(using: .png, properties: [:])!
        let suffix = scale == 2 ? "@2x" : ""
        try png.write(to: base.appendingPathComponent("icon_\(size)x\(size)\(suffix).png"))
    }
}
