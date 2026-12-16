const { SourceSkips } = require("expo/fingerprint");

// Keep Expo's default `balanced` preset, and also ignore package.json scripts:
// they never reach the native binary, and editing one would otherwise strand
// installed builds from OTA updates. `sourceSkips` replaces the preset's
// skips, so they are repeated here. Revisit if an `eas-build-*` hook script
// ever changes the native build.
//
// `@bacons/apple-targets` links `targets/*` (the watch app and its
// complications, APP-1106) into the Xcode project at prebuild, but Expo
// fingerprints only their config files, so a Swift-only edit would keep the
// runtime version and an update could reach a build with other native code.
// The whole folder is a source, except the Mac-only Swift package that tests
// the watch's core (`targets/Package.swift`, `targets/watch-core-tests/`) and
// build output, which never ship.
/** @type {import('expo/fingerprint').Config} */
module.exports = {
	preset: "balanced",
	sourceSkips:
		SourceSkips.PackageJsonAndroidAndIosScriptsIfNotContainRun |
		SourceSkips.ExpoConfigVersions |
		SourceSkips.ExpoConfigRuntimeVersionIfString |
		SourceSkips.EasJson |
		SourceSkips.Easignore |
		SourceSkips.AutolinkingConfigPaths |
		SourceSkips.PackageJsonScriptsAll,
	extraSources: [
		{ type: "dir", filePath: "targets", reasons: ["apple-targets"] },
	],
	ignorePaths: [
		"targets/Package.swift",
		"targets/watch-core-tests/**",
		"targets/.build/**",
		"targets/.swiftpm/**",
		// The same for the phone half's tests.
		"modules/watch-connectivity/Package.swift",
		"modules/watch-connectivity/tests/**",
		"modules/watch-connectivity/.build/**",
		"modules/watch-connectivity/.swiftpm/**",
		// Generated at prebuild from the target's `icon`; the source icon is fingerprinted already.
		"targets/*/Assets.xcassets/AppIcon.appiconset/**",
	],
};
