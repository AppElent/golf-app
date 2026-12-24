/**
 * The outbox's context (APP-1244), apart from its provider so a screen that
 * writes needs nothing the provider loads.
 */
import { createContext, useContext } from "react";
import type { OutboxEntry } from "./outbox-model";

export type NewEntry = OutboxEntry extends infer E
	? E extends OutboxEntry
		? Omit<E, "id" | "at"> & { id?: string }
		: never
	: never;

export type OutboxApi = {
	account: string;
	entries: readonly OutboxEntry[];
	/** Convex's socket is up. */
	connected: boolean;
	/** New writes queue: no connection, or older writes still waiting. */
	queueing: boolean;
	/** Signal is back and the outbox is sending. */
	sending: boolean;
	/** True for `SYNCED_MS` after the outbox drained. */
	synced: boolean;
	/** The entry's id, or null when the outbox is full (the user is told). */
	enqueue: (entry: NewEntry) => string | null;
	update: (id: string, change: (entry: OutboxEntry) => OutboxEntry) => void;
	remove: (id: string) => void;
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
