import Darwin
import Foundation
import ImageIO
import UniformTypeIdentifiers

public enum OutputFormat: String, CaseIterable, Identifiable, Sendable {
    case png, jpg, heic, pdf, docx, rtf, txt

    public var id: String { rawValue }
    public var label: String { rawValue.uppercased() }

    var imageType: UTType? {
        switch self {
        case .png: .png
        case .jpg: .jpeg
        case .heic: .heic
        default: nil
        }
    }

    public static var imageEncoders: Set<OutputFormat> {
        let identifiers = CGImageDestinationCopyTypeIdentifiers() as? [String] ?? []
        return Set(allCases.filter { $0.imageType.map { identifiers.contains($0.identifier) } ?? false })
    }
}

public enum InputFormat: String, CaseIterable, Sendable {
    case png, jpg, heic, tiff, webp, pdf, docx, rtf, txt, html

    public static let extensions = allCases.map(\.rawValue) + ["jpeg", "tif", "htm"]

    public init?(url: URL) {
        switch url.pathExtension.lowercased() {
        case "jpeg": self = .jpg
        case "tif": self = .tiff
        case "htm": self = .html
        case let name: self.init(rawValue: name)
        }
    }

    public var isImage: Bool { imageType != nil }

    var imageType: UTType? {
        switch self {
        case .png: .png
        case .jpg: .jpeg
        case .heic: .heic
        case .tiff: .tiff
        case .webp: .webP
        default: nil
        }
    }

    public var outputs: Set<OutputFormat> {
        switch self {
        case .pdf: OutputFormat.imageEncoders.intersection([.png, .jpg])
        case .docx, .rtf, .txt, .html: [.pdf, .docx, .rtf, .txt]
        default: OutputFormat.imageEncoders.union([.pdf])
        }
    }

    public static func commonOutputs(for urls: [URL]) -> [OutputFormat] {
        guard let first = urls.first, let input = InputFormat(url: first) else { return [] }
        let options = urls.dropFirst().reduce(input.outputs) { $0.intersection(InputFormat(url: $1)?.outputs ?? []) }
        return OutputFormat.allCases.filter(options.contains)
    }
}

public enum ConversionError: String, Error, Sendable {
    case unsupported, invalid, passwordProtected, tooLarge, cannotRead, cannotWrite
}

public struct ConversionFailure: Sendable {
    /// More than one input indicates a failure of the combined PDF as a whole.
    public let sources: [URL]
    public let error: ConversionError
}

public struct ConversionReport: Sendable {
    public fileprivate(set) var outputs: [URL] = []
    public fileprivate(set) var failures: [ConversionFailure] = []
    public fileprivate(set) var cancelled = false
}

public struct ConversionProgress: Sendable {
    public let source: URL
    public let completed: Int
    public let total: Int
    public let page: Int?
    public let pageCount: Int?
}

public enum Converter {
    /// Synchronous local conversion. Call from a background task; cancellation is cooperative.
    /// Outputs are committed per input, or as a unit for a single combined PDF.
    public static func convert(
        _ sources: [URL],
        to output: OutputFormat,
        combineImages: Bool = false,
        progress: (ConversionProgress) -> Void = { _ in }
    ) -> ConversionReport {
        var report = ConversionReport()
        if combineImages, sources.count > 1 {
            let first = sources[0]
            var current = first
            do {
                try Task.checkCancellation()
                guard output == .pdf, sources.allSatisfy({ InputFormat(url: $0)?.isImage == true }) else {
                    throw ConversionError.unsupported
                }
                report.outputs = try withStaging(for: first) { staging in
                    let scratch = staging.appendingPathComponent("merged.pdf")
                    try MediaConversion.imagesToPDF(sources, at: scratch) { index in
                        current = sources[index]
                        progress(.init(source: current, completed: index, total: sources.count, page: nil, pageCount: nil))
                    }
                    return try publish([(scratch, stem(for: first) + "-muda-combined")], nextTo: first)
                }
                progress(.init(source: sources[sources.count - 1], completed: sources.count, total: sources.count,
                               page: nil, pageCount: nil))
            } catch is CancellationError {
                report.cancelled = true
            } catch let error as ConversionError {
                let affected: [URL] = error == .cannotWrite || error == .unsupported ? sources : [current]
                report.failures.append(.init(sources: affected, error: error))
            } catch {
                report.failures.append(.init(sources: sources, error: .cannotWrite))
            }
            return report
        }

        for (index, source) in sources.enumerated() {
            func update(_ completed: Int, page: Int? = nil, of count: Int? = nil) {
                progress(.init(source: source, completed: completed, total: sources.count, page: page, pageCount: count))
            }
            do {
                try Task.checkCancellation()
                update(index)
                try Task.checkCancellation()
                let outputs = try convertOne(source, to: output) { update(index, page: $0, of: $1) }
                report.outputs.append(contentsOf: outputs)
                update(index + 1)
            } catch is CancellationError {
                report.cancelled = true
                break
            } catch let error as ConversionError {
                report.failures.append(.init(sources: [source], error: error))
                update(index + 1)
            } catch {
                report.failures.append(.init(sources: [source], error: .cannotWrite))
                update(index + 1)
            }
        }
        return report
    }

    private static func convertOne(
        _ source: URL, to output: OutputFormat, pageProgress: (Int, Int) -> Void
    ) throws -> [URL] {
        guard let input = InputFormat(url: source), input.outputs.contains(output) else {
            throw ConversionError.unsupported
        }
        try validateSource(source)
        return try withStaging(for: source) { staging in
            let base = stem(for: source) + "-muda"
            let scratch = staging.appendingPathComponent("result.\(output.rawValue)")
            let results: [(URL, String)]
            switch input {
            case .pdf:
                results = try MediaConversion.pdfToImages(source, format: output, in: staging, progress: pageProgress)
                    .enumerated().map { index, url in
                        (url, base + String(format: "-p%03d", index + 1))
                    }
            case _ where input.isImage:
                if output == .pdf {
                    try MediaConversion.imagesToPDF([source], at: scratch) { _ in }
                } else {
                    try MediaConversion.encode(try MediaConversion.decode(source, as: input), as: output, at: scratch)
                }
                results = [(scratch, base)]
            default:
                try DocumentConversion.convert(source, input: input, output: output, to: scratch, progress: pageProgress)
                results = [(scratch, base)]
            }
            return try publish(results, nextTo: source)
        }
    }

    static func validateSource(_ source: URL) throws {
        try Task.checkCancellation()
        guard source.isFileURL,
              (try? source.resolvingSymlinksInPath().resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true,
              FileManager.default.isReadableFile(atPath: source.path) else {
            throw ConversionError.cannotRead
        }
    }

    private static func stem(for url: URL) -> String {
        // Leave room for the extension, page number and collision suffix on APFS.
        var name = url.deletingPathExtension().lastPathComponent
        while name.utf8.count > 180 { name.removeLast() }
        return name.isEmpty ? "file" : name
    }

    private static func withStaging<T>(for source: URL, _ body: (URL) throws -> T) throws -> T {
        let folder = source.deletingLastPathComponent().appendingPathComponent(".muda-\(UUID().uuidString)", isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false,
                                                    attributes: [.posixPermissions: 0o700])
        } catch { throw ConversionError.cannotWrite }
        defer { try? FileManager.default.removeItem(at: folder) }
        return try body(folder)
    }

    private static func publish(_ sources: [(URL, String)], nextTo original: URL) throws -> [URL] {
        let folder = original.deletingLastPathComponent()
        var published: [URL] = []
        do {
            for (file, base) in sources {
                var number = 1
                while true {
                    try Task.checkCancellation()
                    let stem = number == 1 ? base : "\(base)-\(number)"
                    let target = folder.appendingPathComponent(stem).appendingPathExtension(file.pathExtension)
                    // Atomic and exclusive, including existing symlinks. No check-then-overwrite race.
                    let result = file.withUnsafeFileSystemRepresentation { from in
                        target.withUnsafeFileSystemRepresentation { to in
                            renameatx_np(AT_FDCWD, from, AT_FDCWD, to, UInt32(RENAME_EXCL))
                        }
                    }
                    if result == 0 {
                        published.append(target)
                        break
                    }
                    guard errno == EEXIST else { throw ConversionError.cannotWrite }
                    number += 1
                }
            }
            return published
        } catch {
            for url in published { try? FileManager.default.removeItem(at: url) }
            throw error
        }
    }
}
