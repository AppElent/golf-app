import { useFocusEffect } from "expo-router";
import { lockAsync, OrientationLock } from "expo-screen-orientation";
import { useCallback } from "react";

/**
 * The app stands upright; the screens with the scorecard also turn sideways
 * while they are in front, so an 18-hole round fits one row (APP-1319). iOS
 * starts upright from Info.plist (the `expo-screen-orientation` plugin),
 * Android from its manifest (`plugins/android-portrait.js`). The module is
 * native: a binary without it fails at import, so this ships with a native
 * build, not an update.
 */
export function useScorecardRotation() {
	useFocusEffect(
		useCallback(() => {
			void lockAsync(OrientationLock.DEFAULT).catch(() => {});
			return lockPortrait;
		}, []),
	);
}

/** Upright again; a refused lock (iOS 27 lets a window resize freely) is fine. */
function lockPortrait() {
	void lockAsync(OrientationLock.PORTRAIT_UP).catch(() => {});
}
