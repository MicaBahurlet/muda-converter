// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "Muda",
    defaultLocalization: "en",
    platforms: [.macOS(.v14)],
    products: [
        .executable(name: "Muda", targets: ["MudaApp"]),
        .library(name: "MudaCore", targets: ["MudaCore"]),
    ],
    targets: [
        .target(name: "MudaCore", path: "Sources/Core"),
        .executableTarget(
            name: "MudaApp",
            dependencies: ["MudaCore"],
            path: "Sources/App",
            resources: [.process("Resources")]
        ),
        .testTarget(name: "MudaCoreTests", dependencies: ["MudaCore"], path: "Tests/CoreTests"),
    ]
)
