/**
 * What only the play screen and the finish flow know, for the watch bridge:
 * the phone's distances on the hole being played, and the round just
 * finished. Module state, like the Live Activity's (`live/hole/live-hole.ts`).
 */
import { useSyncExternalStore } from "react";
import type { WatchDistances } from "./watch-round-context";

type Snapshot = {
	distances: WatchDistances | null;
	/** The round finished on this phone, so the watch shows "Ronde klaar". */
	finishedRoundId: string | null;
};

let snapshot: Snapshot = { distances: null, finishedRoundId: null };
const listeners = new Set<() => void>();

function set(next: Partial<Snapshot>) {
	snapshot = { ...snapshot, ...next };
	for (const listener of listeners) listener();
}

export function setWatchDistances(distances: WatchDistances | null) {
	if (distances === null && snapshot.distances === null) return;
	set({ distances });
}

export function noteRoundFinished(roundId: string) {
	set({ finishedRoundId: roundId, distances: null });
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function useWatchRoundStore(): Snapshot {
	return useSyncExternalStore(subscribe, () => snapshot);
}
