import Foundation
import SwiftUI

@main
struct MudaApp: App {
    // The .app places SwiftPM bundles in Contents/Resources. `swift run`
    // uses SwiftPM's generated accessor instead.
    private let resources = Bundle.main.url(forResource: "Muda_MudaApp", withExtension: "bundle")
        .flatMap { Bundle(url: $0) } ?? Bundle.module

    var body: some Scene {
        Window("Muda", id: "main") {
            VStack(spacing: 16) {
                Text("Muda")
                    .font(.largeTitle.bold())
                Text("scaffold.title", bundle: resources)
                    .foregroundStyle(.secondary)
                Link(destination: URL(string: "https://micaela-bahurlet.vercel.app/")!) {
                    Text("credit.author", bundle: resources)
                }
                .font(.footnote)
            }
            .padding(32)
            .frame(minWidth: 360, minHeight: 240)
        }
    }
}
