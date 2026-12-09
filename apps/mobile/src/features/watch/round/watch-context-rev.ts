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
 * Increasing for the life of the app and across launches: a revision is at
 * least the time it was taken, and above every revision taken before, which
 * the phone keeps on disk. The watch keeps a save's revision across a phone
 * relaunch, so a phone clock set back must not restart lower.
 */
import Storage from "expo-sqlite/kv-store";

/** Where the clock keeps its high-water mark between launches. */
export type WatchRevStore = {
	read(): number | null;
	write(rev: number): void;
};

export const WATCH_REV_KEY = "fairway:watch-rev";

/**
 * The phone's key-value store. A store that will not open loses the mark,
 * not the revision: the clock then falls back to the time.
 */
export const diskRevStore: WatchRevStore = {
	read() {
		try {
			const value = Number(Storage.getItemSync(WATCH_REV_KEY));
			return Number.isFinite(value) && value > 0 ? value : null;
		} catch {
			return null;
		}
	},
	write(rev) {
		try {
			Storage.setItemSync(WATCH_REV_KEY, String(rev));
		} catch {
			// Ignored: the next launch starts from the time.
		}
	},
};

export function createWatchRevClock(
	now: () => number = Date.now,
	store?: WatchRevStore,
) {
	// Read on the first revision, not on import: the store opens lazily.
	let last: number | undefined;
	return function next(): number {
		last ??= store?.read() ?? 0;
		last = Math.max(last + 1, Math.floor(now()));
		store?.write(last);
		return last;
	};
}

/** The phone's one clock: contexts and answers must share it. */
export const nextWatchRev = createWatchRevClock(Date.now, diskRevStore);
