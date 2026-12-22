// swift-tools-version:5.10
// The Foundation-only part of the phone's watch link, as a package so its unit
// tests run on the Mac with `pnpm --filter @fairway/mobile watch:test`
// (APP-1202). The pod compiles the same file; this package is only for tests
// and is not part of any build.
import PackageDescription

let package = Package(
  name: "FairwayWatchLink",
  platforms: [.macOS(.v14)],
  targets: [
    .target(name: "FairwayWatchLink", path: "ios", sources: ["ComplicationTransfer.swift"]),
    .testTarget(name: "FairwayWatchLinkTests", dependencies: ["FairwayWatchLink"], path: "tests"),
  ]
)
