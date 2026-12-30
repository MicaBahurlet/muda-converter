import Foundation
import SwiftUI

// Select SwiftUI's property wrapper even on SDKs that also declare a State macro.
typealias ViewState<Value> = SwiftUI.State<Value>

enum Copy {
    static let bundle = Bundle.main.url(forResource: "Muda_MudaApp", withExtension: "bundle")
        .flatMap { Bundle(url: $0) } ?? Bundle.module
    static let portfolio = URL(string: "https://micaela-bahurlet.vercel.app/")!

    static func text(_ key: String) -> String { bundle.localizedString(forKey: key, value: nil, table: nil) }
    static func format(_ key: String, _ arguments: CVarArg...) -> String {
        String(format: text(key), locale: .current, arguments: arguments)
    }
}

@main
struct MudaApp: App {
    var body: some Scene {
        Window("Muda", id: "main") {
            MainView()
        }
        .defaultSize(width: 600, height: 710)
        .defaultPosition(.center)
        .windowResizability(.contentMinSize)
        .commands {
            CommandGroup(replacing: .appInfo) { AboutCommand() }
        }

        Window(Copy.text("about.title"), id: "about") {
            VStack(spacing: 14) {
                TransformationArt(height: 126)
                    .accessibilityHidden(true)
                Text("Muda").font(.largeTitle.bold())
                if let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String {
                    Text(Copy.format("about.version", version)).font(.footnote.monospaced())
                }
                Text(Copy.text("about.body"))
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.secondary)
                Link(Copy.text("credit.author"), destination: Copy.portfolio)
            }
            .padding(32)
            .frame(width: 365)
        }
        .defaultPosition(.center)
        .windowResizability(.contentSize)
    }
}

private struct AboutCommand: View {
    @Environment(\.openWindow) private var openWindow

    var body: some View {
        Button(Copy.text("about.title")) { openWindow(id: "about") }
    }
}
