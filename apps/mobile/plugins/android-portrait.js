// Starts Android's main activity in portrait (APP-1319). The app is portrait
// everywhere but the scorecard, which unlocks rotation while it has focus
// (`src/features/rounds/components/scorecard-rotation.ts`). iOS gets the same
// default from expo-screen-orientation's `initialOrientation`; on Android that
// option does nothing, and a lock from JavaScript can come too late or fail.
const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

module.exports = function androidPortrait(config) {
	return withAndroidManifest(config, (config) => {
		const activity = AndroidConfig.Manifest.getMainActivityOrThrow(
			config.modResults,
		);
		activity.$["android:screenOrientation"] = "portrait";
		return config;
	});
};
