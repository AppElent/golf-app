/**
 * The Fairway Watch complications (APP-1106, design: Complications): a
 * WidgetKit extension embedded in the watch app (`targets/watch/`). It reads
 * the snapshot the watch app writes to the shared App Group and never talks
 * to the phone itself.
 */
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
	type: "watch-widget",
	// EAS finds a target's credentials by its sanitized product name, so this
	// keeps to letters and digits. With a hyphen, EAS looked for a
	// `watchwidget` target the Xcode project did not have, and every build failed.
	name: "watchwidget",
	displayName: config.name,
	bundleIdentifier: ".watchkitapp.complications",
	deploymentTarget: "11.0",
	frameworks: ["SwiftUI", "WidgetKit"],
	entitlements: {
		"com.apple.security.application-groups": [`group.${config.ios.bundleIdentifier}`],
	},
});
