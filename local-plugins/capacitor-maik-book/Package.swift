// swift-tools-version: 5.9
import PackageDescription

// StewardmdCapacitorMaikBook: MaiK offline book search (owner 2026-11-30, "Go ahead native").
// The Rust core (rust/maik-book) is linked as a LOCAL static xcframework built by scripts/build-maik-book-ios.sh
// (ios-arm64 + ios-arm64-simulator, minos 15.0). It is committed, so an iOS build needs no Rust toolchain;
// rebuild it whenever rust/maik-book changes. .iOS(.v15) matches the CLI-managed CapApp-SPM floor.
let package = Package(
    name: "StewardmdCapacitorMaikBook",
    platforms: [.iOS(.v15)],
    products: [
        .library(
            name: "StewardmdCapacitorMaikBook",
            targets: ["MaikBookPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0")
    ],
    targets: [
        .binaryTarget(
            name: "MaikBookCore",
            path: "ios/MaikBookCore.xcframework"
        ),
        .target(
            name: "MaikBookPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                "MaikBookCore"
            ],
            path: "ios/Sources/MaikBookPlugin")
    ]
)
