/**
 * Opens the first run over Home once (APP-1247): only while Home is on
 * screen, once Convex has answered for the account, never over a round.
 */
import { useIsFocused, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";
import { shouldOpenFirstRun } from "../summary/home-model";

/** One look per launch, even when the phone cannot store that it was seen. */
let opened = false;

/** Test seam. */
export function resetFirstRunForTests() {
	opened = false;
}

export type FirstRunState = "pending" | "open" | "closed";

export function useOpenFirstRun({
	account,
	active,
}: {
	account: Parameters<typeof shouldOpenFirstRun>[0]["account"] | null;
	/** `undefined` while the active round is loading. */
	active: boolean | undefined;
}): { state: FirstRunState; seen: boolean } {
	const focused = useIsFocused();
	const router = useRouter();
	// State, not a read per render: Home must render again when it changes.
	const [seen, setSeen] = useState(
		() => readPreference(PREFERENCE_KEYS.firstRunSeen) !== null,
	);
	const state: FirstRunState =
		seen || opened
			? "closed"
			: account === null || active === undefined
				? "pending"
				: shouldOpenFirstRun({ seen, active, account })
					? "open"
					: "closed";

	useEffect(() => {
		if (state !== "open" || !focused || opened) return;
		opened = true;
		// Seen as it opens, not as it closes: Home then mounts its checklist
		// while still on screen. Under a full-screen modal iOS takes Home out
		// of the window, and a SwiftUI list mounted there measures 0 high.
		writePreference(PREFERENCE_KEYS.firstRunSeen, String(Date.now()));
		setSeen(true);
		router.push("/first-run");
	}, [state, focused, router]);

	return { state, seen };
}
