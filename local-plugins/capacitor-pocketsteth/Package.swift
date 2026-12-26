// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "StewardmdCapacitorPocketsteth",
    platforms: [.iOS(.v15)],
    products: [
        .library(
            name: "StewardmdCapacitorPocketsteth",
            targets: ["PocketStethPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0")
    ],
    targets: [
        .target(
            name: "PocketStethDSP",
            path: "cpp",
            exclude: ["test"],
            sources: ["src/ps_dsp.cpp"],
            publicHeadersPath: "include",
            cxxSettings: [
                .headerSearchPath("include")
            ]
        ),
        .target(
            name: "PocketStethPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                "PocketStethDSP"
            ],
            path: "ios/Sources/PocketStethPlugin"
        )
    ],
    cxxLanguageStandard: .cxx17
)
