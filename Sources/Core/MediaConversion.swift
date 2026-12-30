import CoreGraphics
import Foundation
import ImageIO

enum MediaConversion {
    private static let maximumPixels: CGFloat = 40_000_000
    private static let maximumSide: CGFloat = 20_000

    static func decode(_ url: URL, as format: InputFormat) throws -> CGImage {
        try Converter.validateSource(url)
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              CGImageSourceGetType(source) as String? == format.imageType?.identifier,
              CGImageSourceGetCount(source) > 0 else {
            throw ConversionError.invalid
        }
        let index = format == .heic ? CGImageSourceGetPrimaryImageIndex(source) : 0
        guard CGImageSourceGetStatusAtIndex(source, index) == .statusComplete,
              let properties = CGImageSourceCopyPropertiesAtIndex(source, index, nil) as? [CFString: Any],
              let width = properties[kCGImagePropertyPixelWidth] as? Int,
              let height = properties[kCGImagePropertyPixelHeight] as? Int,
              let imageSize = try checkedSize(CGSize(width: width, height: height)) else {
            throw ConversionError.invalid
        }
        // ImageIO applies all eight EXIF orientations, including mirrored variants.
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: max(imageSize.width, imageSize.height),
            kCGImageSourceShouldCacheImmediately: true,
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, index, options as CFDictionary),
              CGImageSourceGetStatusAtIndex(source, index) == .statusComplete else {
            throw ConversionError.invalid
        }
        try Task.checkCancellation()
        return image
    }

    static func encode(_ image: CGImage, as format: OutputFormat, at url: URL, dpi: Int? = nil) throws {
        try Task.checkCancellation()
        guard let type = format.imageType,
              let destination = CGImageDestinationCreateWithURL(url as CFURL, type.identifier as CFString, 1, nil) else {
            throw ConversionError.cannotWrite
        }
        // PNG retains alpha; JPG and HEIC deliberately use a white matte.
        let encodedImage: CGImage
        if format == .png {
            encodedImage = image
        } else {
            let context = try bitmap(width: image.width, height: image.height)
            let area = CGRect(x: 0, y: 0, width: image.width, height: image.height)
            context.setFillColor(gray: 1, alpha: 1)
            context.fill(area)
            context.draw(image, in: area)
            guard let opaque = context.makeImage() else { throw ConversionError.cannotWrite }
            encodedImage = opaque
        }
        var properties: [CFString: Any] = [kCGImagePropertyOrientation: 1]
        if let dpi {
            properties[kCGImagePropertyDPIWidth] = dpi
            properties[kCGImagePropertyDPIHeight] = dpi
        }
        if format != .png { properties[kCGImageDestinationLossyCompressionQuality] = 0.9 }
        CGImageDestinationAddImage(destination, encodedImage, properties as CFDictionary)
        guard CGImageDestinationFinalize(destination) else { throw ConversionError.cannotWrite }
        try Task.checkCancellation()
    }

    static func imagesToPDF(_ urls: [URL], at output: URL, progress: (Int) -> Void) throws {
        try writePDF(to: output) { pdf in
            for (index, url) in urls.enumerated() {
                try autoreleasepool {
                    try Task.checkCancellation()
                    progress(index)
                    guard let format = InputFormat(url: url), format.isImage else { throw ConversionError.unsupported }
                    let image = try decode(url, as: format)
                    let ratio = min(1, 1440 / CGFloat(max(image.width, image.height)))
                    let rect = CGRect(x: 0, y: 0, width: CGFloat(image.width) * ratio, height: CGFloat(image.height) * ratio)
                    beginPage(pdf, box: rect)
                    pdf.setFillColor(gray: 1, alpha: 1)
                    pdf.fill(rect)
                    pdf.draw(image, in: rect)
                    pdf.endPDFPage()
                }
            }
            return urls.count
        }
    }

    static func pdfToImages(
        _ source: URL, format: OutputFormat, in staging: URL, progress: (Int, Int) -> Void
    ) throws -> [URL] {
        guard let pdf = CGPDFDocument(source as CFURL) else { throw ConversionError.invalid }
        guard !pdf.isEncrypted else { throw ConversionError.passwordProtected }
        guard pdf.numberOfPages > 0 else { throw ConversionError.invalid }
        var results: [URL] = []
        for index in 1...pdf.numberOfPages {
            let url = try autoreleasepool {
                try Task.checkCancellation()
                progress(index, pdf.numberOfPages)
                try Task.checkCancellation()
                guard let page = pdf.page(at: index) else { throw ConversionError.invalid }
                let box = page.getBoxRect(.cropBox)
                guard box.origin.x.isFinite, box.origin.y.isFinite else { throw ConversionError.invalid }
                let rotate = page.rotationAngle % 180 != 0
                let width = ceil((rotate ? box.height : box.width) * 2)
                let height = ceil((rotate ? box.width : box.height) * 2)
                guard try checkedSize(CGSize(width: width, height: height)) != nil else {
                    throw ConversionError.invalid
                }
                let rect = CGRect(x: 0, y: 0, width: width, height: height)
                let context = try bitmap(width: Int(width), height: Int(height))
                context.setFillColor(gray: 1, alpha: 1)
                context.fill(rect)
                let transform = page.getDrawingTransform(.cropBox, rect: rect, rotate: 0, preserveAspectRatio: true)
                context.concatenate(transform)
                context.clip(to: box)
                context.drawPDFPage(page)
                guard let image = context.makeImage() else { throw ConversionError.cannotWrite }
                let url = staging.appendingPathComponent("page-\(index).\(format.rawValue)")
                try encode(image, as: format, at: url, dpi: 144)
                return url
            }
            results.append(url)
        }
        return results
    }

    static func writePDF(to url: URL, drawPages: (CGContext) throws -> Int) throws {
        guard let pdf = CGContext(url as CFURL, mediaBox: nil, nil) else { throw ConversionError.cannotWrite }
        let expected: Int
        do {
            expected = try drawPages(pdf)
        } catch {
            pdf.closePDF()
            throw error
        }
        pdf.closePDF()
        try Task.checkCancellation()
        guard let written = CGPDFDocument(url as CFURL), written.numberOfPages == expected else {
            throw ConversionError.cannotWrite
        }
    }

    static func beginPage(_ pdf: CGContext, box: CGRect) {
        var rect = box
        let data = Data(bytes: &rect, count: MemoryLayout<CGRect>.size)
        pdf.beginPDFPage([kCGPDFContextMediaBox: data] as CFDictionary)
    }

    private static func checkedSize(_ size: CGSize) throws -> CGSize? {
        guard size.width.isFinite, size.height.isFinite, size.width > 0, size.height > 0 else { return nil }
        guard size.width <= maximumSide, size.height <= maximumSide, size.width * size.height <= maximumPixels else {
            throw ConversionError.tooLarge
        }
        return size
    }

    private static func bitmap(width: Int, height: Int) throws -> CGContext {
        guard let color = CGColorSpace(name: CGColorSpace.sRGB),
              let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                                      bytesPerRow: 0, space: color, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else {
            throw ConversionError.tooLarge
        }
        return context
    }
}
