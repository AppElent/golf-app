/**
 * Shows the release this phone runs once after an update (APP-1955).
 *
 * Mounted on Home: it presents only while Home is on screen, so it never
 * covers a round, a score sheet or sign-in. It marks the release seen before
 * presenting, so a sheet the player swipes away does not come back. Offline,
 * or a feed without this version, shows nothing.
 */
import { releaseToAnnounce, seenReleaseKey } from "@fairway/core/whats-new";
import { useIsFocused, useRouter } from "expo-router";
import { useEffect } from "react";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";
import { loadWhatsNew, phoneReader } from "./use-whats-new";

/** One look per launch, however often Home comes back into focus. */
let checked = false;

/** Test seam. */
export function resetAnnounceForTests() {
	checked = false;
}

/** `enabled: false` holds it back while another sheet may open over Home. */
export function useAnnounceRelease(enabled = true) {
	const focused = useIsFocused();
	const router = useRouter();

	useEffect(() => {
		if (!enabled || !focused || checked) return;
		let live = true;
		void loadWhatsNew().then((feed) => {
			if (!live || checked || !feed) return;
			checked = true;
			const release = releaseToAnnounce(
				feed,
				phoneReader(),
				readPreference(PREFERENCE_KEYS.whatsNewSeen),
			);
			if (!release) return;
			// Not shown at all is better than shown on every launch.
			if (
				!writePreference(PREFERENCE_KEYS.whatsNewSeen, seenReleaseKey(release))
			)
				return;
			router.push("/whats-new-release");
		});
		return () => {
			live = false;
		};
	}, [enabled, focused, router]);
}
