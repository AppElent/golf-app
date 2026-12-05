/**
 * The order of what the phone tells Fairway Watch (APP-1200). The round's
 * context and the answers to the watch's entries travel on separate
 * WatchConnectivity channels, so a context read before a save can reach the
 * watch after its "saved" answer. Score values cannot say which came first;
 * this clock can.
 *
 * Each context carries the revision taken when its round was read from
 * Convex, and each "saved" answer the revision taken once the save resolved.
 * A Convex mutation resolves only after the query results that include it
 * reach the client, so a context with a higher revision than an answer was
 * read after the save, and one with a lower or equal revision may predate it.
 *
 * Increasing for the life of the app, and across launches while the phone's
 * clock does not run back: a revision is at least the time it was taken.
 */
export function createWatchRevClock(now: () => number = Date.now) {
	let last = 0;
	return function next(): number {
		last = Math.max(last + 1, Math.floor(now()));
		return last;
	};
}

/** The phone's one clock: contexts and answers must share it. */
export const nextWatchRev = createWatchRevClock();
