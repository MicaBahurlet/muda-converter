import AppKit
import CoreText
import Foundation
import libxml2

enum DocumentConversion {
    private static let maximumInput = 16 * 1024 * 1024
    private static let maximumArchive = 64 * 1024 * 1024

    static func convert(
        _ source: URL, input: InputFormat, output: OutputFormat, to url: URL, progress: (Int, Int) -> Void
    ) throws {
        let text: NSAttributedString
        switch input {
        case .docx: text = try word(try extractDocument(from: source))
        case .rtf: text = try richText(read(source))
        case .txt: text = NSAttributedString(string: try plainText(read(source)), attributes: Style().attributes)
        case .html: text = try html(read(source))
        default: throw ConversionError.unsupported
        }
        try Task.checkCancellation()
        if output == .pdf {
            try writePDF(text, to: url, progress: progress)
            return
        }
        do {
            let data: Data
            switch output {
            case .txt: data = Data(text.string.utf8)
            case .docx, .rtf:
                let type: NSAttributedString.DocumentType = output == .docx ? .officeOpenXML : .rtf
                data = try text.data(from: NSRange(location: 0, length: text.length), documentAttributes: [.documentType: type])
                guard !data.isEmpty else { throw ConversionError.cannotWrite }
            default: throw ConversionError.unsupported
            }
            try Task.checkCancellation()
            try data.write(to: url)
        } catch is CancellationError {
            throw CancellationError()
        } catch let error as ConversionError {
            throw error
        } catch {
            throw ConversionError.cannotWrite
        }
    }

    private static func open(_ url: URL, limit: Int) throws -> FileHandle {
        guard let size = try? url.resolvingSymlinksInPath().resourceValues(forKeys: [.fileSizeKey]).fileSize,
              let handle = try? FileHandle(forReadingFrom: url) else { throw ConversionError.cannotRead }
        guard size <= limit else {
            try? handle.close()
            throw ConversionError.tooLarge
        }
        return handle
    }

    private static func read(_ url: URL) throws -> Data {
        let handle = try open(url, limit: maximumInput)
        defer { try? handle.close() }
        return try read(handle, limit: maximumInput)
    }

    private static func read(_ handle: FileHandle, limit: Int) throws -> Data {
        var result = Data()
        while true {
            try Task.checkCancellation()
            let chunk: Data?
            do { chunk = try handle.read(upToCount: 65_536) } catch { throw ConversionError.cannotRead }
            guard let chunk, !chunk.isEmpty else { return result }
            guard result.count + chunk.count <= limit else { throw ConversionError.tooLarge }
            result.append(chunk)
        }
    }

    private static func extractDocument(from url: URL) throws -> Data {
        let handle = try open(url, limit: maximumArchive)
        defer { try? handle.close() }
        guard let prefix = try? handle.read(upToCount: 8) else { throw ConversionError.invalid }
        if prefix == Data([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]) {
            // Password-encrypted Office OOXML is wrapped in a Compound File, not a ZIP.
            let compound = try read(handle, limit: maximumArchive)
            if let marker = "EncryptedPackage".data(using: .utf16LittleEndian), compound.range(of: marker) != nil {
                throw ConversionError.passwordProtected
            }
            throw ConversionError.invalid
        }
        guard prefix.starts(with: [0x50, 0x4b, 0x03, 0x04]) else { throw ConversionError.invalid }

        // Read a single fixed member to stdout. Never extract paths or follow relationships.
        let process = Process()
        let pipe = Pipe()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/unzip")
        process.arguments = ["-p", "-P", "", url.resolvingSymlinksInPath().path, "word/document.xml"]
        process.environment = ["PATH": "/usr/bin:/bin", "LC_ALL": "C"]
        process.standardOutput = pipe
        process.standardError = FileHandle.nullDevice
        process.standardInput = FileHandle.nullDevice
        do { try process.run() } catch { throw ConversionError.cannotRead }
        defer {
            try? pipe.fileHandleForReading.close()
            if process.isRunning { process.terminate() }
            process.waitUntilExit()
        }
        let data = try read(pipe.fileHandleForReading, limit: maximumInput)
        process.waitUntilExit()
        try Task.checkCancellation()
        if process.terminationStatus == 82 { throw ConversionError.passwordProtected }
        guard process.terminationStatus == 0, !data.isEmpty else { throw ConversionError.invalid }
        return data
    }

    private static func plainText(_ data: Data) throws -> String {
        let encoding: String.Encoding =
            data.starts(with: [0xff, 0xfe, 0x00, 0x00]) || data.starts(with: [0x00, 0x00, 0xfe, 0xff]) ? .utf32 :
            data.starts(with: [0xff, 0xfe]) || data.starts(with: [0xfe, 0xff]) ? .utf16 : .utf8
        guard let decoded = String(data: data, encoding: encoding),
              !decoded.unicodeScalars.contains(where: { $0.value < 32 && ![9, 10, 13].contains($0.value) }) else {
            throw ConversionError.invalid
        }
        return decoded.hasPrefix("\u{feff}") ? String(decoded.dropFirst()) : decoded
    }

    private static func richText(_ data: Data) throws -> NSAttributedString {
        guard data.starts(with: Data("{\\rtf".utf8)),
              let last = data.last(where: { ![9, 10, 13, 32].contains($0) }), last == 125 else {
            throw ConversionError.invalid
        }
        let source: NSAttributedString
        do { source = try NSAttributedString(data: data, options: [.documentType: NSAttributedString.DocumentType.rtf],
                                             documentAttributes: nil) }
        catch { throw ConversionError.invalid }
        let clean = NSMutableAttributedString(attributedString: source)
        let range = NSRange(location: 0, length: clean.length)
        clean.removeAttribute(.link, range: range)
        clean.removeAttribute(.attachment, range: range)
        clean.mutableString.replaceOccurrences(of: "\u{fffc}", with: "", range: range)
        return clean
    }

    private static func writePDF(_ text: NSAttributedString, to url: URL, progress: (Int, Int) -> Void) throws {
        let page = CGRect(x: 0, y: 0, width: 595, height: 842)
        let path = CGPath(rect: page.insetBy(dx: 48, dy: 48), transform: nil)
        let framesetter = CTFramesetterCreateWithAttributedString(text)
        try MediaConversion.writePDF(to: url) { pdf in
            var start = 0
            var index = 0
            repeat {
                try Task.checkCancellation()
                index += 1
                progress(index, 0)  // Total is unknown until Core Text has laid out the document.
                try Task.checkCancellation()
                let frame = CTFramesetterCreateFrame(framesetter, CFRange(location: start, length: 0), path, nil)
                let visible = CTFrameGetVisibleStringRange(frame)
                if text.length > 0, visible.length <= 0 { throw ConversionError.cannotWrite }
                MediaConversion.beginPage(pdf, box: page)
                if text.length > 0 { CTFrameDraw(frame, pdf) }
                pdf.endPDFPage()
                start += visible.length
            } while start < text.length
            return index
        }
    }

    private typealias Node = xmlNodePtr

    private static func string(_ pointer: UnsafePointer<xmlChar>?) -> String {
        pointer.map { String(cString: $0) } ?? ""
    }

    private static func children(_ node: Node, _ visit: (Node) throws -> Void) rethrows {
        var child = node.pointee.children
        while let node = child {
            try visit(node)
            child = node.pointee.next
        }
    }

    private static func name(_ node: Node) -> String { string(node.pointee.name) }

    private static func property(_ node: Node, _ key: String) -> String? {
        var attribute = node.pointee.properties
        while let item = attribute {
            if string(item.pointee.name) == key {
                return string(item.pointee.children?.pointee.content)
            }
            attribute = item.pointee.next
        }
        return nil
    }

    private struct Style {
        var bold = false
        var italic = false
        var size: CGFloat = 12

        var attributes: [NSAttributedString.Key: Any] {
            let name = switch (bold, italic) {
            case (true, true): "Helvetica-BoldOblique"
            case (true, false): "Helvetica-Bold"
            case (false, true): "Helvetica-Oblique"
            default: "Helvetica"
            }
            return [.font: NSFont(name: name, size: size) ?? .systemFont(ofSize: size),
                    .foregroundColor: NSColor.black]
        }
    }

    private static func word(_ data: Data) throws -> NSAttributedString {
        let options = XML_PARSE_NONET.rawValue | XML_PARSE_NOERROR.rawValue | XML_PARSE_NOWARNING.rawValue
        guard let doc = data.withUnsafeBytes({ xmlReadMemory($0.baseAddress?.assumingMemoryBound(to: CChar.self),
                                                             Int32($0.count), nil, nil, Int32(options)) }) else {
            throw ConversionError.invalid
        }
        defer { xmlFreeDoc(doc) }
        guard doc.pointee.intSubset == nil, doc.pointee.extSubset == nil,
              let root = xmlDocGetRootElement(doc), name(root) == "document",
              let ns = root.pointee.ns, [
                "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
                "http://purl.oclc.org/ooxml/wordprocessingml/main",
              ].contains(string(ns.pointee.href)) else { throw ConversionError.invalid }
        let result = NSMutableAttributedString()
        var sawBody = false
        var paragraphs = 0
        func visit(_ node: Node, style: Style) throws {
            try Task.checkCancellation()
            guard node.pointee.type == XML_ELEMENT_NODE,
                  let nodeNS = node.pointee.ns, string(nodeNS.pointee.href) == string(ns.pointee.href) else { return }
            var style = style
            switch name(node) {
            case "body": sawBody = true
            case "p":
                if paragraphs > 0 { result.append(NSAttributedString(string: "\n", attributes: style.attributes)) }
                paragraphs += 1
            case "t":
                children(node) {
                    if $0.pointee.type == XML_TEXT_NODE || $0.pointee.type == XML_CDATA_SECTION_NODE {
                        result.append(NSAttributedString(string: string($0.pointee.content), attributes: style.attributes))
                    }
                }
                return
            case "tab", "br", "cr":
                result.append(NSAttributedString(string: name(node) == "tab" ? "\t" : "\n", attributes: style.attributes))
                return
            case "r":
                children(node) { item in
                    guard name(item) == "rPr" else { return }
                    children(item) { attr in
                        let value = property(attr, "val")
                        switch name(attr) {
                        case "b": style.bold = value != "0" && value != "false" && value != "off"
                        case "i": style.italic = value != "0" && value != "false" && value != "off"
                        case "sz":
                            if let value, let halfPoints = Int(value), (12...144).contains(halfPoints) {
                                style.size = CGFloat(halfPoints) / 2
                            }
                        default: break
                        }
                    }
                }
            case "document", "tbl", "tr", "tc", "hyperlink", "sdt", "sdtContent", "ins", "smartTag": break
            default: return
            }
            try children(node) { try visit($0, style: style) }
        }
        try visit(root, style: Style())
        guard sawBody else { throw ConversionError.invalid }
        return result
    }

    private static func html(_ data: Data) throws -> NSAttributedString {
        guard !data.isEmpty else { return NSAttributedString(string: "") }
        // libxml2 only parses markup. We never instantiate WebKit, load styles,
        // resolve links or even read resource attributes (local or remote).
        let options = HTML_PARSE_NONET.rawValue | HTML_PARSE_NOERROR.rawValue | HTML_PARSE_NOWARNING.rawValue
        let utf8 = String(data: data, encoding: .utf8) != nil
        guard let doc = data.withUnsafeBytes({ raw in
            htmlReadMemory(raw.baseAddress?.assumingMemoryBound(to: CChar.self), Int32(raw.count),
                           nil, utf8 ? "UTF-8" : nil, Int32(options))
        }) else { throw ConversionError.invalid }
        defer { xmlFreeDoc(doc) }
        guard let root = xmlDocGetRootElement(doc) else { throw ConversionError.invalid }
        let result = NSMutableAttributedString()
        let blocks: Set<String> = ["address", "article", "aside", "blockquote", "div", "dl", "dt", "dd", "figure",
                                   "figcaption", "footer", "header", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "li",
                                   "main", "ol", "p", "pre", "section", "table", "tr", "td", "th", "ul"]
        let ignored: Set<String> = ["head", "script", "style", "iframe", "frame", "noscript", "template",
                                    "object", "embed", "svg", "math", "canvas", "audio", "video"]
        var pendingSpace = false
        var pendingBreaks = 0
        func append(_ value: String, style: Style) {
            guard !value.isEmpty else { return }
            if pendingBreaks > 0, result.length > 0 {
                result.append(NSAttributedString(string: String(repeating: "\n", count: pendingBreaks),
                                                 attributes: Style().attributes))
            } else if pendingSpace, result.length > 0 {
                result.append(NSAttributedString(string: " ", attributes: style.attributes))
            }
            pendingSpace = false
            pendingBreaks = 0
            result.append(NSAttributedString(string: value, attributes: style.attributes))
        }
        func visit(_ node: Node, style: Style, preformatted: Bool) throws {
            try Task.checkCancellation()
            if node.pointee.type == XML_TEXT_NODE {
                let raw = string(node.pointee.content)
                if preformatted {
                    append(raw, style: style)
                } else {
                    let collapsible: Set<Character> = [" ", "\t", "\n", "\r", "\r\n", "\u{000c}"]
                    for part in raw.split(whereSeparator: collapsible.contains) {
                        if let first = raw.first, collapsible.contains(first) { pendingSpace = true }
                        append(String(part), style: style)
                        pendingSpace = true
                    }
                    if let last = raw.last { pendingSpace = collapsible.contains(last) }
                }
                return
            }
            guard node.pointee.type == XML_ELEMENT_NODE else { return }
            let tag = name(node)
            guard !ignored.contains(tag), property(node, "hidden") == nil else { return }
            if tag == "br" { pendingBreaks += 1; pendingSpace = false; return }
            var style = style
            if blocks.contains(tag) { pendingBreaks = max(1, pendingBreaks); pendingSpace = false }
            switch tag {
            case "b", "strong", "th": style.bold = true
            case "em", "i": style.italic = true
            case "h1", "h2", "h3", "h4", "h5", "h6":
                style.bold = true
                style.size = tag == "h1" ? 22 : tag == "h2" ? 18 : 14
            case "li": append("• ", style: style)
            default: break
            }
            try children(node) { try visit($0, style: style, preformatted: preformatted || tag == "pre") }
            if blocks.contains(tag) { pendingBreaks = max(1, pendingBreaks); pendingSpace = false }
        }
        try visit(root, style: Style(), preformatted: false)
        return result
    }
}
