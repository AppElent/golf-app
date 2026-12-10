import { isConvexError } from "@fairway/core/convex-failures";

/**
 * What a screen shows when an action failed: its own text, unless the server
 * sent a message on purpose, in a `ConvexError`'s `data`. Never `error.message`:
 * the client builds that one, as `[CONVEX M(…)] [Request ID: …] Server Error`.
 */
export function convexErrorMessage(error: unknown, fallback: string) {
	if (!isConvexError(error)) return fallback;
	const { data } = error;
	const message =
		typeof data === "object" && data !== null && "message" in data
			? data.message
			: data;
	return (typeof message === "string" && message.trim()) || fallback;
}
