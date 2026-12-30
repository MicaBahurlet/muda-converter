import AppKit
import MudaCore
import SwiftUI
import UniformTypeIdentifiers

struct MainView: View {
    @ViewState private var model = ConversionModel()
    @ViewState private var choosing = false
    @ViewState private var hovering = false
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var tint: Color { scheme == .dark ? Color(red: 0.72, green: 0.70, blue: 1) : Color(red: 0.29, green: 0.25, blue: 0.70) }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Label("MUDA", systemImage: "square.on.square")
                    .font(.system(size: 12, weight: .semibold, design: .monospaced))
                    .tracking(3)
                Spacer()
                Label(Copy.text("badge.local"), systemImage: "lock")
                    .font(.system(size: 11, weight: .medium, design: .monospaced))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(tint.opacity(0.10), in: Capsule())
            }
            .foregroundStyle(tint)
            .padding(.horizontal, 28)
            .padding(.top, 16)

            ScrollViewReader { reader in
                ScrollView {
                    VStack(spacing: 17) {
                        hero
                        if model.sources.isEmpty {
                            Text("PNG · JPG · HEIC · TIFF · WebP · PDF · DOCX · RTF · TXT · HTML")
                                .font(.system(size: 11, weight: .medium, design: .monospaced))
                                .foregroundStyle(.secondary)
                                .multilineTextAlignment(.center)
                                .padding(.vertical, 8)
                        } else {
                            controls
                        }
                        if let notice = model.selectionNotice {
                            Label(notice, systemImage: "info.circle")
                                .font(.callout)
                                .foregroundStyle(tint)
                                .multilineTextAlignment(.center)
                        }
                        VStack {
                            if model.busy { progressPanel }
                            if let report = model.report { resultPanel(report) }
                        }
                        .id("status")
                    }
                    .frame(maxWidth: 480)
                    .padding(.horizontal, 24)
                    .padding(.bottom, 20)
                    .frame(maxWidth: .infinity)
                }
                .onChange(of: model.busy) {
                    withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) {
                        reader.scrollTo("status", anchor: .bottom)
                    }
                }
            }
            Divider().padding(.horizontal, 28)
            HStack(alignment: .firstTextBaseline) {
                Text(Copy.text("footer.original"))
                    .foregroundStyle(.secondary)
                Spacer()
                Link(Copy.text("credit.author"), destination: Copy.portfolio)
                    .foregroundStyle(tint)
            }
            .font(.footnote)
            .padding(.horizontal, 28)
            .padding(.vertical, 14)
        }
        .frame(minWidth: 510, minHeight: 620)
        .background {
            RadialGradient(colors: [tint.opacity(scheme == .dark ? 0.18 : 0.10), .clear],
                           center: .top, startRadius: 30, endRadius: 390)
                .background(.background)
        }
        .contentShape(Rectangle())
        .overlay {
            if hovering, !model.busy {
                RoundedRectangle(cornerRadius: 18)
                    .strokeBorder(tint.opacity(0.75), style: StrokeStyle(lineWidth: 2, dash: [7, 5]))
                    .padding(7)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
        .fileImporter(isPresented: $choosing, allowedContentTypes: InputFormat.extensions.compactMap {
            UTType(filenameExtension: $0)
        }, allowsMultipleSelection: true) { result in
            switch result {
            case .success(let urls): model.select(urls)
            case .failure: model.pickerFailed()
            }
        }
        .onDrop(of: [UTType.fileURL.identifier], isTargeted: $hovering, perform: acceptDrop)
    }

    private var hero: some View {
        VStack(spacing: 15) {
            TransformationArt(height: 214)
                .accessibilityHidden(true)
            VStack(spacing: 7) {
                Text(Copy.text("hero.title"))
                    .font(.system(size: 34, weight: .semibold, design: .rounded))
                    .accessibilityAddTraits(.isHeader)
                Text(Copy.text(hovering && !model.busy ? "hero.drop" : "hero.description"))
                    .font(.callout)
                    .foregroundStyle(.secondary)
            }
            .multilineTextAlignment(.center)

            Button { choosing = true } label: { Label(Copy.text("button.choose"), systemImage: "plus") }
                .buttonStyle(SolidButtonStyle())
                .keyboardShortcut("o", modifiers: .command)
                .disabled(model.busy)
        }
    }

    private var controls: some View {
        @Bindable var model = model
        return VStack(spacing: 12) {
            HStack(spacing: 10) {
                Image(systemName: "doc.on.doc").foregroundStyle(tint)
                VStack(alignment: .leading, spacing: 3) {
                    Text(model.sources.count == 1 ? model.sources[0].lastPathComponent :
                         Copy.format("selection.count", model.sources.count))
                        .font(.callout.weight(.medium))
                        .lineLimit(1)
                        .truncationMode(.middle)
                    if model.sources.count > 1 {
                        Text(model.sources.map(\.lastPathComponent).joined(separator: " · "))
                            .font(.caption).foregroundStyle(.secondary).lineLimit(1)
                            .help(model.sources.map(\.lastPathComponent).joined(separator: "\n"))
                    }
                }
                Spacer()
                Button(Copy.text("button.clear")) { model.clear() }
                    .buttonStyle(.borderless)
                    .disabled(model.busy)
            }
            .padding(10)
            .background(tint.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))

            if !model.options.isEmpty {
                VStack(spacing: 7) {
                    Text(Copy.text("format.title"))
                        .font(.caption.weight(.medium))
                        .foregroundStyle(.secondary)
                    HStack(spacing: 8) {
                        ForEach(model.options) { format in
                            Button {
                                model.format = format
                            } label: {
                                Text(format.label)
                                    .font(.system(size: 12, weight: .semibold, design: .monospaced))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(tint.opacity(format == model.format ? 0.19 : 0.06), in: Capsule())
                                    .overlay { Capsule().strokeBorder(tint.opacity(format == model.format ? 0.6 : 0)) }
                            }
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(format == model.format ? .isSelected : [])
                        }
                    }
                    if let format = model.format {
                        Text(Copy.text("help.\(format.rawValue)"))
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                    }
                    if model.canCombine {
                        Toggle(Copy.text("format.combine"), isOn: $model.combine).font(.callout)
                    }
                }
                .disabled(model.busy)

                if !model.busy {
                    Button { model.start() } label: { Label(Copy.text("button.convert"), systemImage: "arrow.right") }
                        .buttonStyle(SolidButtonStyle())
                        .keyboardShortcut(.return, modifiers: [])
                }
            }
        }
    }

    private var progressPanel: some View {
        VStack(spacing: 8) {
            let status = model.cancelling ? Copy.text("progress.cancelling") : Copy.text("progress.title")
            if let progress = model.progress {
                let fraction = if let page = progress.page, let count = progress.pageCount, count > 0 {
                    Double(page - 1) / Double(count)
                } else { 0.0 }
                ProgressView(value: Double(progress.completed) + fraction, total: Double(progress.total)) {
                    Text(status)
                } currentValueLabel: {
                    let pages = if let page = progress.page, let count = progress.pageCount {
                        count > 0 ? Copy.format("progress.pages", page, count) : Copy.format("progress.page", page)
                    } else { "" }
                    Text([progress.source.lastPathComponent, pages].filter { !$0.isEmpty }.joined(separator: " · "))
                        .lineLimit(1)
                }
            } else {
                ProgressView(status).controlSize(.small)
            }
            Button(Copy.text("button.cancel")) { model.cancel() }
                .disabled(model.cancelling)
                .keyboardShortcut(.cancelAction)
        }
        .padding(12)
    }

    private func resultPanel(_ report: ConversionReport) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if report.cancelled {
                Label(Copy.text("result.cancelled"), systemImage: "stop.circle")
            }
            if !report.outputs.isEmpty {
                HStack {
                    Label(report.outputs.count == 1 ? Copy.text("result.one") : Copy.format("result.many", report.outputs.count),
                          systemImage: "checkmark.circle.fill")
                    Spacer()
                    Button(Copy.text("button.reveal")) {
                        NSWorkspace.shared.activateFileViewerSelecting(report.outputs)
                    }
                }
                Text(report.outputs.map(\.lastPathComponent).joined(separator: " · "))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
                    .help(report.outputs.map(\.path).joined(separator: "\n"))
            }
            if !report.failures.isEmpty {
                Label(Copy.text("result.errors"), systemImage: "exclamationmark.triangle")
                    .foregroundStyle(.orange)
                ForEach(Array(report.failures.enumerated()), id: \.offset) { _, failure in
                    Text("\(failure.sources.map(\.lastPathComponent).joined(separator: ", ")): \(Copy.text("error.\(failure.error.rawValue)"))")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .textSelection(.enabled)
                }
            }
        }
        .font(.callout)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(tint.opacity(0.09), in: RoundedRectangle(cornerRadius: 12))
    }

    private func acceptDrop(_ providers: [NSItemProvider]) -> Bool {
        guard !model.busy, !providers.isEmpty else { return false }
        Task {
            let urls = await withTaskGroup(of: (Int, URL?).self, returning: [URL].self) { group in
                for (index, provider) in providers.enumerated() {
                    let pending = AsyncStream<URL?> { continuation in
                        provider.loadItem(forTypeIdentifier: UTType.fileURL.identifier, options: nil) { @Sendable item, _ in
                            let url = item as? URL ?? (item as? Data).flatMap {
                                URL(dataRepresentation: $0, relativeTo: nil)
                            }
                            continuation.yield(url)
                            continuation.finish()
                        }
                    }
                    group.addTask {
                        var iterator = pending.makeAsyncIterator()
                        return (index, await iterator.next() ?? nil)
                    }
                }
                var delivered: [(Int, URL?)] = []
                for await item in group { delivered.append(item) }
                return delivered.sorted { $0.0 < $1.0 }.compactMap(\.1)
            }
            model.select(urls)
        }
        return true
    }
}

private struct SolidButtonStyle: ButtonStyle {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.callout.weight(.semibold))
            .padding(.horizontal, 18)
            .padding(.vertical, 10)
            .foregroundStyle(scheme == .dark ? Color.black : Color.white)
            .background(scheme == .dark ? Color.white : Color(red: 0.09, green: 0.09, blue: 0.15), in: Capsule())
            .opacity(enabled ? (configuration.isPressed ? 0.76 : 1) : 0.45)
    }
}
