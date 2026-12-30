import AppKit
import Darwin
import Foundation
import ImageIO
import PDFKit
import Testing
import UniformTypeIdentifiers
@testable import MudaCore

private struct Fixtures {
    let folder: URL

    init() throws {
        folder = FileManager.default.temporaryDirectory.appendingPathComponent("muda-tests-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
    }

    func remove() { try? FileManager.default.removeItem(at: folder) }
    func url(_ name: String) -> URL { folder.appendingPathComponent(name) }

    @discardableResult
    func write(_ name: String, _ text: String) throws -> URL {
        let destination = url(name)
        try Data(text.utf8).write(to: destination)
        return destination
    }

    func image(_ name: String, type: UTType, orientation: Int = 1, width: Int = 40, height: Int = 24) throws -> URL {
        let bitmap = try #require(CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                                            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        bitmap.setFillColor(red: 0.1, green: 0.2, blue: 0.9, alpha: 1)
        bitmap.fill(CGRect(x: 0, y: 0, width: width / 2, height: height))
        bitmap.setFillColor(red: 0.95, green: 0.2, blue: 0.1, alpha: 1)
        bitmap.fill(CGRect(x: width / 2, y: 0, width: width - width / 2, height: height / 2))
        let destination = url(name)
        let encoder = try #require(CGImageDestinationCreateWithURL(destination as CFURL, type.identifier as CFString, 1, nil))
        let image = try #require(bitmap.makeImage())
        CGImageDestinationAddImage(encoder, image, [kCGImagePropertyOrientation: orientation] as CFDictionary)
        try #require(CGImageDestinationFinalize(encoder))
        return destination
    }

    func webp() throws -> URL {
        let data = try #require(Data(base64Encoded: "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA"))
        try data.write(to: url("pixel.webp"))
        return url("pixel.webp")
    }

    func pdf(_ name: String, pageCount: Int, protected: Bool = false) throws -> URL {
        var box = CGRect(x: 0, y: 0, width: 80, height: 110)
        let settings: [CFString: Any] = protected ? [
            kCGPDFContextOwnerPassword: "synthetic-owner", kCGPDFContextUserPassword: "synthetic-reader",
        ] : [:]
        let context = try #require(CGContext(url(name) as CFURL, mediaBox: &box, settings as CFDictionary))
        for _ in 0..<pageCount {
            context.beginPDFPage(nil)
            context.setFillColor(red: 0.4, green: 0.2, blue: 0.7, alpha: 1)
            context.fill(box.insetBy(dx: 4, dy: 8))
            context.endPDFPage()
        }
        context.closePDF()
        return url(name)
    }

    func rotatedPDF() throws -> URL {
        let stream = "1 0 0 rg\n10 15 20 60 re f\n"
        let objects = [
            "<< /Type /Catalog /Pages 2 0 R >>",
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 120] /CropBox [10 15 50 75] /Rotate 90 /Resources << >> /Contents 4 0 R >>",
            "<< /Length \(stream.utf8.count) >>\nstream\n\(stream)endstream",
        ]
        var pdf = "%PDF-1.4\n"
        var offsets: [Int] = []
        for (index, object) in objects.enumerated() {
            offsets.append(pdf.utf8.count)
            pdf += "\(index + 1) 0 obj\n\(object)\nendobj\n"
        }
        let start = pdf.utf8.count
        pdf += "xref\n0 5\n0000000000 65535 f \n"
        pdf += offsets.map { String(format: "%010d 00000 n \n", $0) }.joined()
        pdf += "trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n\(start)\n%%EOF\n"
        return try write("rotated.pdf", pdf)
    }

    func docx(_ name: String, protected: Bool = false) throws -> URL {
        let package = url("package-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: package.appendingPathComponent("word"), withIntermediateDirectories: true)
        try FileManager.default.createDirectory(at: package.appendingPathComponent("_rels"), withIntermediateDirectories: true)
        for (name, xml) in [
            ("[Content_Types].xml",
             """
             <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
             <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
             <Default Extension="xml" ContentType="application/xml"/>
             <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
             </Types>
             """),
            ("_rels/.rels",
             """
             <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
             <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
             </Relationships>
             """),
            ("word/document.xml",
             """
             <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
             <w:p><w:r><w:rPr><w:b/><w:sz w:val="30"/></w:rPr><w:t>Hola café</w:t></w:r></w:p>
             <w:p><w:r><w:t>Segunda línea</w:t></w:r></w:p>
             </w:body></w:document>
             """),
        ] {
            try Data(xml.utf8).write(to: package.appendingPathComponent(name))
        }
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/zip")
        process.currentDirectoryURL = package
        process.arguments = ["-q"] + (protected ? ["-P", "synthetic-password"] : []) +
            [url(name).path, "[Content_Types].xml", "_rels/.rels", "word/document.xml"]
        try process.run()
        process.waitUntilExit()
        try #require(process.terminationStatus == 0)
        return url(name)
    }

    func assertNoStaging() throws {
        let names = try FileManager.default.contentsOfDirectory(atPath: folder.path)
        #expect(!names.contains { $0.hasPrefix(".muda-") })
    }
}

private func onlyOutput(_ report: ConversionReport) throws -> URL {
    #expect(report.failures.isEmpty, "\(report.failures)")
    #expect(!report.cancelled)
    try #require(report.outputs.count == 1)
    return report.outputs[0]
}

private func imageAt(_ url: URL, type: UTType) throws -> CGImage {
    let image = try #require(CGImageSourceCreateWithURL(url as CFURL, nil))
    #expect(CGImageSourceGetType(image) as String? == type.identifier)
    return try #require(CGImageSourceCreateImageAtIndex(image, 0, nil))
}

@Test func imagesDecodeAndEncodeUsingNativeFormats() throws {
    let f = try Fixtures()
    defer { f.remove() }
    let png = try f.image("shape.png", type: .png)
    let jpg = try f.image("oriented.jpeg", type: .jpeg, orientation: 6)
    let tiff = try f.image("shape.tif", type: .tiff)
    let webp = try f.webp()
    let heic = try onlyOutput(Converter.convert([png], to: .heic))
    _ = try imageAt(heic, type: .heic)
    for (input, dimensions) in [(png, (40, 24)), (jpg, (24, 40)), (tiff, (40, 24)), (webp, (1, 1)), (heic, (40, 24))] {
        let output = try onlyOutput(Converter.convert([input], to: .png))
        let pixels = try imageAt(output, type: .png)
        #expect((pixels.width, pixels.height) == dimensions, "\(input.lastPathComponent)")
    }
    let reencoded = try onlyOutput(Converter.convert([tiff], to: .jpg))
    _ = try imageAt(reencoded, type: .jpeg)
    try f.assertNoStaging()
}

@Test func combinedPDFPreservesFileOrderAndAspectRatio() throws {
    let f = try Fixtures()
    defer { f.remove() }
    let landscape = try f.image("first.png", type: .png, width: 48, height: 32)
    let portrait = try f.image("second.jpeg", type: .jpeg, orientation: 8)
    let combined = try onlyOutput(Converter.convert([landscape, portrait], to: .pdf, combineImages: true))
    let pdf = try #require(CGPDFDocument(combined as CFURL))
    #expect(pdf.numberOfPages == 2)
    #expect(pdf.page(at: 1)?.getBoxRect(.mediaBox).size == CGSize(width: 48, height: 32))
    #expect(pdf.page(at: 2)?.getBoxRect(.mediaBox).size == CGSize(width: 24, height: 40))
    let separate = Converter.convert([landscape, portrait], to: .pdf)
    #expect(separate.outputs.count == 2)
    #expect(separate.outputs.allSatisfy { CGPDFDocument($0 as CFURL)?.numberOfPages == 1 })
}

@Test func pdfExportsEachPageAndHonorsCropAndRotation() throws {
    let f = try Fixtures()
    defer { f.remove() }
    let pdf = try f.pdf("book.pdf", pageCount: 3)
    let jpeg = Converter.convert([pdf], to: .jpg)
    #expect(jpeg.failures.isEmpty)
    #expect(jpeg.outputs.map(\.lastPathComponent) == ["book-muda-p001.jpg", "book-muda-p002.jpg", "book-muda-p003.jpg"])
    for output in jpeg.outputs {
        let image = try imageAt(output, type: .jpeg)
        #expect(image.width == 160 && image.height == 220)
    }
    let rotated = try f.rotatedPDF()
    let image = try imageAt(onlyOutput(Converter.convert([rotated], to: .png)), type: .png)
    #expect(image.width == 120 && image.height == 80)
}

@Test func allDocumentInputsProduceReadableOutputs() throws {
    let f = try Fixtures()
    defer { f.remove() }
    let txt = try f.write("plain.txt", "Hola café\nSegunda línea")
    let html = try f.write("page.html", "<html><title>Ignore</title><h1>Hola caf&eacute;</h1><p>Segunda <b>línea</b></p></html>")
    let rtf = try f.write("rich.rtf", "{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Helvetica;}}\\f0 Hola caf\\'e9\\par Segunda \\b l\\'ednea\\b0}")
    let docx = try f.docx("office.docx")
    for input in [txt, html, rtf, docx] {
        for output in [OutputFormat.pdf, .docx, .rtf, .txt] {
            let result = try onlyOutput(Converter.convert([input], to: output))
            let content: String
            switch output {
            case .pdf:
                let pdf = try #require(PDFDocument(url: result))
                #expect(pdf.pageCount == 1)
                content = pdf.string ?? ""
            case .docx, .rtf:
                // Reopen via Apple's native document importer as an independent reader.
                let type: NSAttributedString.DocumentType = output == .docx ? .officeOpenXML : .rtf
                let document = try NSAttributedString(url: result, options: [.documentType: type], documentAttributes: nil)
                content = document.string
                if input == docx {
                    let font = document.attribute(.font, at: 0, effectiveRange: nil) as? NSFont
                    #expect(font?.fontName.localizedCaseInsensitiveContains("bold") == true)
                }
            default:
                content = try String(contentsOf: result, encoding: .utf8)
            }
            #expect(content.contains("Hola café"), "\(input.lastPathComponent) → \(output): \(content)")
            #expect(content.contains("Segunda línea"), "\(input.lastPathComponent) → \(output): \(content)")
        }
    }
}

@Test func textPDFPaginatesAndUTF16InputIsSupported() throws {
    let f = try Fixtures()
    defer { f.remove() }
    let input = f.url("unicode.txt")
    let text = (1...260).map { "Línea \($0)" }.joined(separator: "\n")
    try #require(text.data(using: .utf16)).write(to: input)
    let pdf = try #require(PDFDocument(url: onlyOutput(Converter.convert([input], to: .pdf))))
    #expect(pdf.pageCount > 1)
    #expect(pdf.string?.contains("Línea 260") == true)
}

@Test func htmlDoesNotRequestResourcesOrRenderScripts() throws {
    let f = try Fixtures()
    defer { f.remove() }
    let listener = socket(AF_INET, SOCK_STREAM, 0)
    try #require(listener >= 0)
    defer { close(listener) }
    var addr = sockaddr_in(sin_len: UInt8(MemoryLayout<sockaddr_in>.size), sin_family: sa_family_t(AF_INET),
                           sin_port: 0, sin_addr: in_addr(s_addr: inet_addr("127.0.0.1")), sin_zero: (0, 0, 0, 0, 0, 0, 0, 0))
    var addressLength = socklen_t(MemoryLayout<sockaddr_in>.size)
    try withUnsafeMutablePointer(to: &addr) { pointer in
        try pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { address in
            try #require(bind(listener, address, addressLength) == 0)
            try #require(getsockname(listener, address, &addressLength) == 0)
        }
    }
    try #require(listen(listener, 8) == 0)
    try #require(fcntl(listener, F_SETFL, O_NONBLOCK) != -1)
    let remote = "http://127.0.0.1:\(UInt16(bigEndian: addr.sin_port))/"
    let html = try f.write("offline.html", """
        <!doctype html SYSTEM "\(remote)dtd">
        <html><head><link rel="stylesheet" href="\(remote)css"><style>@import '\(remote)import';</style></head>
        <body><p>Hola <strong>desde</strong> <a href="\(remote)link">Muda</a>.</p>
        <img src="\(remote)image"><iframe src="\(remote)frame"></iframe>
        <object data="\(remote)object">Skip object</object><script src="\(remote)js">Skip script</script></body></html>
        """)
    let plain = try onlyOutput(Converter.convert([html], to: .txt))
    #expect(try String(contentsOf: plain, encoding: .utf8) == "Hola desde Muda.")
    _ = try onlyOutput(Converter.convert([html], to: .pdf))
    let connection = accept(listener, nil, nil)
    if connection >= 0 { close(connection) }
    #expect(connection == -1 && errno == EAGAIN)
}

@Test func badFilesAndPasswordsAreReportedAndBatchContinues() throws {
    let f = try Fixtures()
    defer { f.remove() }
    let brokenImage = try f.write("broken.png", "not a PNG")
    let brokenPDF = try f.write("broken.pdf", "%PDF-1.4\ngarbage")
    let lockedPDF = try f.pdf("private.pdf", pageCount: 1, protected: true)
    let validPDF = try f.pdf("valid.pdf", pageCount: 1)
    let missing = f.url("missing.png")
    let report = Converter.convert([brokenImage, brokenPDF, lockedPDF, validPDF, missing], to: .png)
    #expect(report.failures.map(\.error) == [.invalid, .invalid, .passwordProtected, .cannotRead])
    #expect(report.outputs.count == 1)

    let docx = try f.docx("locked.docx", protected: true)
    let invalidDocx = try f.write("fake.docx", "not a ZIP")
    let invalidRTF = try f.write("fake.rtf", "{\\rtf1\\ansi incomplete")
    let compound = f.url("office-encrypted.docx")
    var encryptedStub = Data([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    encryptedStub.append(try #require("EncryptedPackage".data(using: .utf16LittleEndian)))
    try encryptedStub.write(to: compound)
    let documents = Converter.convert([docx, invalidDocx, invalidRTF, compound], to: .txt)
    #expect(documents.failures.map(\.error) == [.passwordProtected, .invalid, .invalid, .passwordProtected])
    #expect(documents.outputs.isEmpty)
    try f.assertNoStaging()
}

@Test func collisionsAreExclusiveAndOriginalsStayUnchanged() async throws {
    let f = try Fixtures()
    defer { f.remove() }
    let original = try f.write("notes.txt", "Reminder")
    let existing = try f.write("notes-muda.txt", "Keep this")
    try FileManager.default.createSymbolicLink(at: f.url("notes-muda-2.txt"), withDestinationURL: original)
    async let left = Task.detached { Converter.convert([original], to: .txt) }.value
    async let right = Task.detached { Converter.convert([original], to: .txt) }.value
    let results = await [left, right]
    let outputs = try results.map(onlyOutput).map(\.lastPathComponent)
    #expect(Set(outputs) == ["notes-muda-3.txt", "notes-muda-4.txt"])
    #expect(try String(contentsOf: existing, encoding: .utf8) == "Keep this")
    #expect(try String(contentsOf: original, encoding: .utf8) == "Reminder")
    try f.assertNoStaging()
}

@Test func cancellationKeepsFinishedInputsButNoPartialPagesOrMergedPDF() async throws {
    let f = try Fixtures()
    defer { f.remove() }
    let png = try f.image("first.png", type: .png)
    let pdf = try f.pdf("second.pdf", pageCount: 4)
    let report = await Task.detached {
        Converter.convert([png, pdf], to: .png) { update in
            if update.page == 2 { withUnsafeCurrentTask { $0?.cancel() } }
        }
    }.value
    #expect(report.cancelled)
    #expect(report.failures.isEmpty)
    #expect(report.outputs.map(\.lastPathComponent) == ["first-muda.png"])
    let secondImage = try f.image("second.png", type: .png)
    let merged = await Task.detached {
        Converter.convert([png, secondImage], to: .pdf, combineImages: true) { update in
            if update.completed == 1 { withUnsafeCurrentTask { $0?.cancel() } }
        }
    }.value
    #expect(merged.cancelled && merged.outputs.isEmpty && merged.failures.isEmpty)
    #expect(!FileManager.default.fileExists(atPath: f.url("second-muda-p001.png").path))
    #expect(!FileManager.default.fileExists(atPath: f.url("first-muda-combined.pdf").path))
    try f.assertNoStaging()
}

@Test func batchOptionsUseTheIntersection() {
    let folder = URL(fileURLWithPath: "/tmp")
    func options(_ names: [String]) -> [OutputFormat] {
        InputFormat.commonOutputs(for: names.map { folder.appendingPathComponent($0) })
    }
    #expect(options(["book.pdf"]) == [.png, .jpg])
    #expect(options(["photo.jpeg", "letter.docx"]) == [.pdf])
    #expect(options(["book.pdf", "letter.docx"]).isEmpty)
    #expect(options(["source.py"]).isEmpty)
}
