// swift-tools-version:5.10
// The watch app's Foundation-only core (`watch/Core/`), as a package so its
// unit tests run on the Mac with `pnpm --filter @fairway/mobile watch:test`
// (APP-1106). The watch target compiles the same files through
// `@bacons/apple-targets`; this package is only for tests and is not part of
// any build.
import PackageDescription

let package = Package(
  name: "FairwayWatchCore",
  platforms: [.macOS(.v14)],
  targets: [
    .target(name: "FairwayWatchCore", path: "watch/Core"),
    .testTarget(
      name: "FairwayWatchCoreTests", dependencies: ["FairwayWatchCore"], path: "watch-core-tests"),
  ]
)
