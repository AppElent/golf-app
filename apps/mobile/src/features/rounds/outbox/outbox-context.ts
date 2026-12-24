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
	 * The entry's id, or null when it was not kept (the outbox is full, or
	 * the disk refused it): the user is told.
	 */
	enqueue: (entry: NewEntry) => string | null;
	update: (id: string, change: (entry: OutboxEntry) => OutboxEntry) => void;
	/**
	 * A write's answer from its live request: the entry goes and, when it
	 * was still there, the user hears a conflict or refusal as from the
	 * replay. False when the replay settled it first.
	 */
	settle: (id: string, result: SendResult) => boolean;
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
