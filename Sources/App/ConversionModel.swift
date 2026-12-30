import Foundation
import MudaCore
import Observation

@MainActor
@Observable
final class ConversionModel {
    private(set) var sources: [URL] = []
    private(set) var options: [OutputFormat] = []
    var format: OutputFormat?
    var combine = false
    private(set) var report: ConversionReport?
    private(set) var progress: ConversionProgress?
    private(set) var busy = false
    private(set) var cancelling = false
    private(set) var selectionNotice: String?
    @ObservationIgnored private var worker: Task<ConversionReport, Never>?

    var canCombine: Bool { format == .pdf && sources.count > 1 && sources.allSatisfy { InputFormat(url: $0)?.isImage == true } }

    func select(_ urls: [URL]) {
        guard !busy else { return }
        var seen = Set<URL>()
        let valid = urls.filter { url in
            let normalized = url.standardizedFileURL
            return url.isFileURL && InputFormat(url: url) != nil && seen.insert(normalized).inserted
        }
        guard !valid.isEmpty else { selectionNotice = Copy.text("error.unsupported"); return }
        sources = valid
        options = InputFormat.commonOutputs(for: valid)
        if !options.contains(where: { $0 == format }) { format = options.first }
        report = nil
        combine = false
        selectionNotice = options.isEmpty ? Copy.text("selection.incompatible") :
            (urls.contains { InputFormat(url: $0) == nil || !$0.isFileURL } ? Copy.text("selection.skipped") : nil)
    }

    func pickerFailed() {
        guard !busy else { return }
        selectionNotice = Copy.text("selection.failed")
    }

    func clear() {
        guard !busy else { return }
        sources = []
        options = []
        format = nil
        combine = false
        report = nil
        selectionNotice = nil
    }

    func start() {
        guard !busy, let format, !sources.isEmpty else { return }
        let inputs = sources
        let merge = canCombine && combine
        let (updates, emitter) = AsyncStream<ConversionProgress>.makeStream(bufferingPolicy: .bufferingNewest(1))
        busy = true
        report = nil
        progress = nil
        selectionNotice = nil
        let worker = Task.detached(priority: .userInitiated) {
            defer { emitter.finish() }
            return Converter.convert(inputs, to: format, combineImages: merge) { emitter.yield($0) }
        }
        self.worker = worker
        Task {
            for await update in updates { progress = update }
            report = await worker.value
            busy = false
            cancelling = false
            self.worker = nil
        }
    }

    func cancel() {
        guard busy else { return }
        cancelling = true
        worker?.cancel()
    }
}
