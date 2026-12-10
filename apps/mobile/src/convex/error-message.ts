import { isConvexError } from "@fairway/core/convex-failures";

/** One or more `[…]` in front of a text, such as `[rounds] [Request ID: 1] `. */
const PREFIXES = /^(?:\s*\[[^\]]*\])+/;

/** What the Convex client and server write, and a player never reads. */
const TECHNICAL = /\[CONVEX|Request ID|Server Error/i;

/**
 * What a screen shows when an action failed: its own text, unless the server
 * sent a message on purpose, in a `ConvexError`'s `data`. Never `error.message`:
 * the client builds that one, as `[CONVEX M(…)] [Request ID: …] Server Error`.
 * A sent message loses its `[…]` prefixes, and one that is still technical
 * gives way to the screen's own text.
 */
export function convexErrorMessage(error: unknown, fallback: string) {
	if (!isConvexError(error)) return fallback;
	const { data } = error;
	const message =
		typeof data === "object" && data !== null && "message" in data
			? data.message
			: data;
	if (typeof message !== "string") return fallback;
	const text = message.replace(PREFIXES, "").trim();
	return text.length > 0 && !TECHNICAL.test(text) ? text : fallback;
}
