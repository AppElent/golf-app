/**
 * Where the outbox lives (APP-1244): one JSON list per account under its own
 * key in `expo-sqlite/kv-store`, the store the phone preferences and the
 * last-known copy already use. It is not part of the disposable query cache:
 * the cache's prune and sign-out clear never touch this key, so the list
 * survives an app kill, and only sign-out after a warning deletes it.
 *
 * Synchronous reads, so the first render already draws the queued scores.
 */
import Storage from "expo-sqlite/kv-store";
import { MAX_ENTRIES, type OutboxEntry } from "./outbox-model";

const PREFIX = "fairway.outbox.v1:";

const keyOf = (account: string) => `${PREFIX}${account}`;

const EMPTY: readonly OutboxEntry[] = Object.freeze([]);

const isEntry = (value: unknown): value is OutboxEntry => {
	if (typeof value !== "object" || value === null) return false;
	const { id, at, roundId, kind, args } = value as Record<string, unknown>;
	return (
		typeof id === "string" &&
		typeof at === "number" &&
		typeof roundId === "string" &&
		(kind === "saveHole" ||
			kind === "setCurrentHole" ||
			kind === "mark" ||
			kind === "club" ||
			kind === "finish") &&
		typeof args === "object" &&
		args !== null
	);
};

/** In memory per account, so readers share one array between writes. */
const cache = new Map<string, readonly OutboxEntry[]>();
const listeners = new Set<() => void>();

function load(account: string): readonly OutboxEntry[] {
	try {
		const raw = Storage.getItemSync(keyOf(account));
		if (raw === null) return EMPTY;
		const parsed: unknown = JSON.parse(raw);
		// A hold lasts one run: after a kill its live request is gone.
		return Array.isArray(parsed)
			? parsed.filter(isEntry).map(({ held: _held, ...entry }) => entry)
			: EMPTY;
	} catch {
		// Damaged: read as empty, like the saved round copy (last-known.ts).
		return EMPTY;
	}
}

export function readOutbox(account: string | null | undefined) {
	if (!account) return EMPTY;
	let entries = cache.get(account);
	if (!entries) {
		entries = load(account);
		cache.set(account, entries);
	}
	return entries;
}

/** False when the disk refused it: the list then holds only in memory. */
function save(account: string, entries: readonly OutboxEntry[]): boolean {
	cache.set(account, entries.length === 0 ? EMPTY : entries);
	let stored = true;
	try {
		if (entries.length === 0) Storage.removeItemSync(keyOf(account));
		else Storage.setItemSync(keyOf(account), JSON.stringify(entries));
	} catch {
		stored = false;
	}
	for (const listener of listeners) listener();
	return stored;
}

/**
 * Adds an entry at the end. `full` and `failed` (the disk refused it) keep
 * nothing: the caller tells the user the write was not kept, rather than
 * dropping an older one or answering for a write an app kill would lose.
 */
export function appendEntry(
	account: string,
	entry: OutboxEntry,
): "added" | "full" | "failed" {
	const entries = readOutbox(account);
	if (entries.some((old) => old.id === entry.id)) return "added";
	if (entries.length >= MAX_ENTRIES) return "full";
	if (save(account, [...entries, entry])) return "added";
	save(account, entries);
	return "failed";
}

/**
 * Replaces one entry (a queued mark that got its club). False when the disk
 * refused it: the list stays as it was, so memory never runs ahead of disk.
 */
export function updateEntry(
	account: string,
	id: string,
	change: (entry: OutboxEntry) => OutboxEntry,
): boolean {
	const entries = readOutbox(account);
	if (!entries.some((entry) => entry.id === id)) return true;
	const changed = entries.map((entry) =>
		entry.id === id ? change(entry) : entry,
	);
	if (save(account, changed)) return true;
	save(account, entries);
	return false;
}

/**
 * A live request handed off to the replay. Memory releases it even if the
 * disk refuses: a hold is dropped on reload anyway, and one left in memory
 * would stop the replay at it.
 */
export function releaseHold(account: string, id: string) {
	const entries = readOutbox(account);
	if (!entries.some((entry) => entry.id === id && entry.held)) return;
	save(
		account,
		entries.map((entry) => {
			if (entry.id !== id) return entry;
			const { held: _held, ...released } = entry;
			return released;
		}),
	);
}

/**
 * Removes a sent entry and applies what its outcome changes behind it, in one
 * write, so an app kill between the two cannot replay a save that read the
 * lost revision. The entry as stored, when it was there: whoever settles it
 * reports it.
 */
export function settleEntry(
	account: string,
	id: string,
	changes: ReadonlyMap<string, OutboxEntry | null> = new Map(),
): OutboxEntry | null {
	const entries = readOutbox(account);
	const settled = entries.find((entry) => entry.id === id);
	if (!settled) return null;
	save(
		account,
		entries.flatMap((entry) => {
			if (!changes.has(entry.id)) return entry.id === id ? [] : [entry];
			const next = changes.get(entry.id);
			return next ? [next] : [];
		}),
	);
	return settled;
}

/** A round the golfer discarded: its waiting writes have nowhere to go. */
export function removeRound(account: string, roundId: string) {
	const entries = readOutbox(account);
	if (!entries.some((entry) => entry.roundId === roundId)) return;
	save(
		account,
		entries.filter((entry) => entry.roundId !== roundId),
	);
}

/**
 * Sign-out after the golfer chose to discard these: only the ones they were
 * warned about, so a write that arrived meanwhile (a Watch save) stays.
 */
export function discardEntries(
	account: string,
	ids: ReadonlySet<string>,
): boolean {
	const entries = readOutbox(account);
	if (!entries.some((entry) => ids.has(entry.id))) return true;
	if (
		save(
			account,
			entries.filter((entry) => !ids.has(entry.id)),
		)
	)
		return true;
	// Memory keeps what the disk still has, so the outbox never says less
	// than a restart would replay.
	save(account, entries);
	return false;
}

/** Account deletion: nothing of the account stays. */
export function clearOutbox(account: string) {
	save(account, EMPTY);
}

export function subscribeOutbox(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** Tests: forget what was read, as after an app kill. */
export function resetOutboxMemory() {
	cache.clear();
}
