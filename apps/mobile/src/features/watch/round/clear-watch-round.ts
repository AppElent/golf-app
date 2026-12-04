/**
 * Confirmed sign-out (APP-1106): the watch drops the round of the account
 * that left. A lost session alone keeps it, as the phone keeps its own copy.
 */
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
