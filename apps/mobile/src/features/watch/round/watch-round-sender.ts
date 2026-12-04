import {
	DISTANCE_INTERVAL_MS,
	shouldSend,
	type WatchContext,
} from "./watch-round-context";

/**
 * Hands each new context to `send`, distances at most every interval. A
 * context held back is not dropped: it goes once the interval is over, even
 * when no newer one follows (standing at the ball).
 */
export function createWatchContextSender(
	send: (context: WatchContext) => void,
	{
		now = Date.now,
		intervalMs = DISTANCE_INTERVAL_MS,
	}: { now?: () => number; intervalMs?: number } = {},
) {
	let last: { context: WatchContext; at: number } | null = null;
	let held: WatchContext | null = null;
	let timer: ReturnType<typeof setTimeout> | null = null;

	function deliver(context: WatchContext) {
		held = null;
		last = { context, at: now() };
		send(context);
	}

	function push(context: WatchContext) {
		const at = now();
		if (shouldSend(last, context, at, intervalMs)) {
			if (timer) clearTimeout(timer);
			timer = null;
			deliver(context);
			return;
		}
		if (last && JSON.stringify(last.context) === JSON.stringify(context)) {
			// Back to what the watch has: an older held context must not follow.
			held = null;
			return;
		}
		held = context;
		if (timer || !last) return;
		const wait = Math.max(0, intervalMs - (at - last.at));
		timer = setTimeout(() => {
			timer = null;
			if (held) deliver(held);
		}, wait);
	}

	function stop() {
		if (timer) clearTimeout(timer);
		timer = null;
		held = null;
	}

	return { push, stop };
}
