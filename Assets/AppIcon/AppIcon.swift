// Editable source. From the repository root:
// swift Assets/AppIcon/AppIcon.swift
// iconutil -c icns .build/Muda.iconset -o Assets/AppIcon/AppIcon.icns
import AppKit
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let profile = CGColorSpace(name: CGColorSpace.sRGB)!
func rgb(_ hex: UInt32, _ alpha: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: CGFloat((hex >> 16) & 255) / 255, green: CGFloat((hex >> 8) & 255) / 255,
            blue: CGFloat(hex & 255) / 255, alpha: alpha)
}

func shade(_ context: CGContext, path: CGPath, _ colors: [CGColor], from: CGPoint, to: CGPoint) {
    context.saveGState()
    context.addPath(path)
    context.clip()
    let gradient = CGGradient(colorsSpace: profile, colors: colors as CFArray, locations: nil)!
    context.drawLinearGradient(gradient, start: from, end: to, options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
    context.restoreGState()
}

func rounded(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat) -> CGPath {
    CGPath(roundedRect: CGRect(x: x, y: y, width: w, height: h), cornerWidth: r, cornerHeight: r, transform: nil)
}

func file(_ c: CGContext, x: CGFloat, y: CGFloat, angle: CGFloat, violet: Bool, detailed: Bool) {
    c.saveGState()
    c.translateBy(x: x, y: y)
    c.rotate(by: angle)
    let width: CGFloat = violet ? 288 : 258
    let height: CGFloat = violet ? 354 : 310
    let fold: CGFloat = 80
    let paper = CGMutablePath()
    paper.move(to: CGPoint(x: 32, y: 0))
    paper.addLine(to: CGPoint(x: width - 32, y: 0))
    paper.addQuadCurve(to: CGPoint(x: width, y: 32), control: CGPoint(x: width, y: 0))
    paper.addLine(to: CGPoint(x: width, y: height - fold))
    paper.addLine(to: CGPoint(x: width - fold, y: height))
    paper.addLine(to: CGPoint(x: 32, y: height))
    paper.addQuadCurve(to: CGPoint(x: 0, y: height - 32), control: CGPoint(x: 0, y: height))
    paper.addLine(to: CGPoint(x: 0, y: 32))
    paper.addQuadCurve(to: CGPoint(x: 32, y: 0), control: CGPoint(x: 0, y: 0))
    paper.closeSubpath()

    c.saveGState()
    c.setShadow(offset: CGSize(width: 0, height: -19), blur: 30, color: rgb(0x140d47, 0.46))
    c.setFillColor(rgb(violet ? 0x7d58ef : 0x6db8ff))
    c.addPath(paper)
    c.fillPath()
    c.restoreGState()
    shade(c, path: paper, violet ? [rgb(0xd0bdff), rgb(0x8256fa), rgb(0x552cce)]
                           : [rgb(0xc9f0ff), rgb(0x5987ff), rgb(0x2858df)],
          from: CGPoint(x: 26, y: height), to: CGPoint(x: width, y: 0))
    c.addPath(paper)
    c.setStrokeColor(rgb(0xffffff, 0.50))
    c.setLineWidth(4)
    c.strokePath()

    let corner = CGMutablePath()
    corner.move(to: CGPoint(x: width - fold, y: height))
    corner.addLine(to: CGPoint(x: width, y: height - fold))
    corner.addLine(to: CGPoint(x: width - fold + 16, y: height - fold))
    corner.addQuadCurve(to: CGPoint(x: width - fold, y: height - fold + 16),
                        control: CGPoint(x: width - fold, y: height - fold))
    corner.closeSubpath()
    c.addPath(corner)
    c.setFillColor(rgb(0xffffff, 0.64))
    c.fillPath()

    c.setFillColor(rgb(0xffffff, 0.94))
    if violet {
        for (i, length) in [144.0, 120.0, 83.0].enumerated() where detailed || i < 2 {
            c.addPath(rounded(67, 151 - CGFloat(i) * 34, length, 15, 7.5))
            c.fillPath()
        }
    } else {
        let peaks = CGMutablePath()
        peaks.move(to: CGPoint(x: 46, y: 74))
        peaks.addLine(to: CGPoint(x: 111, y: 146))
        peaks.addLine(to: CGPoint(x: 145, y: 110))
        peaks.addLine(to: CGPoint(x: 172, y: 136))
        peaks.addLine(to: CGPoint(x: 220, y: 74))
        peaks.closeSubpath()
        c.addPath(peaks)
        c.fillPath()
        if detailed { c.fillEllipse(in: CGRect(x: 148, y: 153, width: 30, height: 30)) }
    }
    c.restoreGState()
}

func draw(_ pixels: Int) -> CGImage {
    let c = CGContext(data: nil, width: pixels, height: pixels, bitsPerComponent: 8, bytesPerRow: 0,
                      space: profile, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    c.scaleBy(x: CGFloat(pixels) / 1024, y: CGFloat(pixels) / 1024)
    let tile = rounded(102, 102, 820, 820, 184)
    c.saveGState()
    c.setShadow(offset: CGSize(width: 0, height: -17), blur: 38, color: rgb(0x241742, 0.48))
    c.setFillColor(rgb(0x322184))
    c.addPath(tile)
    c.fillPath()
    c.restoreGState()
    shade(c, path: tile, [rgb(0x4168db), rgb(0x30288d), rgb(0x1e1a58)],
          from: CGPoint(x: 264, y: 908), to: CGPoint(x: 808, y: 140))
    c.addPath(tile)
    c.setLineWidth(4)
    c.setStrokeColor(rgb(0xdad7ff, 0.21))
    c.strokePath()

    if pixels >= 64 {
        c.saveGState()
        c.translateBy(x: 516, y: 493)
        c.rotate(by: 0.36)
        c.setStrokeColor(rgb(0xd7dcff, 0.29))
        c.setLineWidth(4)
        c.setLineDash(phase: 0, lengths: [12, 12])
        c.strokeEllipse(in: CGRect(x: -310, y: -127, width: 620, height: 254))
        c.restoreGState()
        c.setFillColor(rgb(0x82c7ff))
        c.fillEllipse(in: CGRect(x: 225, y: 401, width: 18, height: 18))
        c.setFillColor(rgb(0xb7a6ff))
        c.fillEllipse(in: CGRect(x: 779, y: 664, width: 21, height: 21))
    }
    file(c, x: 310, y: 367, angle: 0.24, violet: false, detailed: pixels >= 64)
    file(c, x: 512, y: 340, angle: -0.21, violet: true, detailed: pixels >= 64)

    c.saveGState()
    c.setShadow(offset: CGSize(width: 0, height: -11), blur: 24, color: rgb(0x150a4d, 0.55))
    c.setFillColor(rgb(0xfaf8ff))
    c.fillEllipse(in: CGRect(x: 443, y: 442, width: 147, height: 147))
    c.restoreGState()
    c.setStrokeColor(rgb(0x5140b8))
    c.setLineCap(.round)
    c.setLineJoin(.round)
    c.setLineWidth(15)
    c.move(to: CGPoint(x: 481, y: 513))
    c.addLine(to: CGPoint(x: 552, y: 529))
    c.move(to: CGPoint(x: 522, y: 546))
    c.addLine(to: CGPoint(x: 552, y: 529))
    c.addLine(to: CGPoint(x: 532, y: 499))
    c.strokePath()
    return c.makeImage()!
}

func write(_ image: CGImage, to url: URL) {
    let file = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(file, image, nil)
    precondition(CGImageDestinationFinalize(file), "Could not write \(url.path)")
}

let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let iconset = root.appendingPathComponent(".build/Muda.iconset", isDirectory: true)
try FileManager.default.createDirectory(at: iconset, withIntermediateDirectories: true)
for size in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let suffix = scale == 2 ? "@2x" : ""
        write(draw(size * scale), to: iconset.appendingPathComponent("icon_\(size)x\(size)\(suffix).png"))
    }
}
write(draw(1024), to: root.appendingPathComponent("Assets/AppIcon/AppIcon.png"))
