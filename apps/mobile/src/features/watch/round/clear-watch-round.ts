/**
 * Confirmed sign-out (APP-1106): the watch drops the round of the account
 * that left. A lost session alone keeps it, as the phone keeps its own copy.
 */
import { useEffect } from "react";
import { Platform } from "react-native";
import {
	updateWatchContext,
	watchSupported,
} from "../../../../modules/watch-connectivity";
import { watchContext } from "./watch-round-context";

export function clearWatchRound() {
	if (Platform.OS !== "ios" || !watchSupported()) return;
	updateWatchContext(watchContext(null)).catch(() => {
		// The module keeps the context and sends it again itself.
	});
}

/**
 * The signed-out screens clear the watch again each time they mount
 * (APP-1200): the module keeps a context in memory only, so a clear the app
 * was killed before sending goes on the next launch instead of leaving the
 * previous account's round on the watch.
 */
export function useClearWatchRoundWhileSignedOut(signedOut: boolean) {
	useEffect(() => {
		if (signedOut) clearWatchRound();
	}, [signedOut]);
}
