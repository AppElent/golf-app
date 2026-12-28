/**
 * The outbox's context (APP-1244), apart from its provider so a screen that
 * writes needs nothing the provider loads.
 */
import { createContext, useContext } from "react";
import type { OutboxEntry } from "./outbox-model";
import type { SendResult } from "./outbox-replay";

export type NewEntry = OutboxEntry extends infer E
	? E extends OutboxEntry
		? Omit<E, "id" | "at"> & { id?: string }
		: never
	: never;

export type OutboxApi = {
	account: string;
	/** The queued writes the screens draw: all but held ones. */
	entries: readonly OutboxEntry[];
	/** Convex's socket is up. */
	connected: boolean;
	/** New writes queue: no connection, or older writes still waiting. */
	queueing: boolean;
	/** Signal is back and the outbox is sending. */
	sending: boolean;
	/** True for `SYNCED_MS` after the outbox drained. */
	synced: boolean;
	/**
	 * The round whose finish waited and has just landed (APP-2163), by the
	 * replay or a late live answer, for `SYNCED_MS`; else null.
	 */
	justSettled: string | null;
	/**
	 * Takes a new write in. `live` when the socket is up and nothing waits
	 * (read at this moment): the entry is held at the head while the caller
	 * sends it live. Otherwise, or with `queue` (APP-2160: a Watch entry
	 * ahead of a finish), it queues behind the rest. `id` null when it
	 * was not kept (the outbox is full, or the disk refused it); a queued
	 * write's loss is told to the user.
	 */
	admit: (
		entry: NewEntry,
		options?: { queue?: true },
	) => { live: boolean; id: string | null };
	/** Hands a live request that is taking long to the replay. */
	release: (id: string) => void;
	/**
	 * A club for a mark taken in as `id`: "pending" while the mark waits (it
	 * is set on the shot once stored), else the stored shot's id for the
	 * caller to set it on, or null when the mark is gone unsaved.
	 */
	pickClub: (id: string, club: string) => "pending" | string | null;
	/**
	 * A write's answer from its live request: the entry goes and, when it
	 * was still there, the user hears a conflict or refusal as from the
	 * replay. False when the replay settled it first.
	 */
	settle: (id: string, result: SendResult) => boolean;
	/** Tells holes that kept another device's value, as the replay does. */
	tellConflicts: (
		roundId: string,
		conflicts: ReadonlyArray<{ holeIndex: number; playerIndex: number }>,
	) => void;
};

export const OutboxContext = createContext<OutboxApi | null>(null);

export function useOutbox(): OutboxApi {
	const value = useContext(OutboxContext);
	if (!value) throw new Error("useOutbox must be used inside <OutboxProvider>");
	return value;
}

/** The same, or null outside the shell (tests, the offline fallback). */
export function useOptionalOutbox(): OutboxApi | null {
	return useContext(OutboxContext);
}
