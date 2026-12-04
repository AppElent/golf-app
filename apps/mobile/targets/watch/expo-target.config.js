/**
 * Fairway on the Apple Watch (APP-1106, `designs/watch/play_final.md`): a
 * SwiftUI watchOS app, the companion of the iPhone app. `@bacons/apple-targets`
 * links this folder into the Xcode project at prebuild; nothing here is
 * generated.
 *
 * Variant-aware: the bundle ID is the app's plus `.watchkitapp`
 * (`com.appelent.fairway.preview.watchkitapp`, …) and the plugin sets
 * `WKCompanionAppBundleIdentifier` to the variant's app, so each variant's
 * watch app pairs only with its own phone app.
 *
 * It joins the phone app's App Group (`group.<app bundle ID>`, the one
 * `expo-widgets` already uses) only to hand the complications their snapshot
 * on the watch (`Shell/WatchStore.swift`, `ComplicationStore`).
 *
 * `Core/` is Foundation only, so its unit tests run on the Mac as a Swift
 * package (`targets/Package.swift`, `pnpm --filter @fairway/mobile watch:test`).
 *
 * The icon is the variant's phone icon; the plugin resolves `icon` against
 * this folder, so the app's `./assets/…` path is rebased two levels up, and
 * writes `Assets.xcassets/AppIcon.appiconset` here at prebuild (git-ignored).
 */
const path = require("node:path");

/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
	type: "watch",
	name: "watch",
	displayName: config.name,
	icon: path.posix.join("../..", config.icon),
	bundleIdentifier: ".watchkitapp",
	deploymentTarget: "11.0",
	frameworks: ["SwiftUI", "WatchConnectivity", "WidgetKit"],
	entitlements: {
		"com.apple.security.application-groups": [`group.${config.ios.bundleIdentifier}`],
	},
});
