/**
 * What the watch sends from its outbox (`targets/watch/Core/Outbox.swift`) and
 * what the phone does with it. The watch enters only the owner's strokes,
 * putts and picked up (design decision 4); the phone saves them through the
 * same mutations as its own screens, so nothing new reaches Convex.
 */
import {
	derivedGir,
	OWNER_INDEX,
	type ScoreUpdate,
	scoreAt,
} from "@fairway/core/round";
import {
	type QueuedScore,
	readRow,
	WATCH_ID_PREFIX,
} from "../../rounds/outbox/outbox-model";

/**
 * The owner's row as the watch showed it when the score was entered
 * (APP-2160): its revision and the write that made it, from the context.
 * `replaces`: the ids of the watch's own earlier entries for the hole that
 * this one replaced in its outbox, newest last. Any of them may have been
 * stored meanwhile; the golfer entered over it either way.
 */
export type WatchBase = {
	revision: number;
	operationId?: string;
	replaces?: string[];
};

export type WatchEntry =
	| {
			kind: "score";
			roundId: string;
			holeIndex: number;
			/** Absent when picked up. */
			strokes?: number;
			putts?: number;
			pickedUp: boolean;
			/** Absent from older watch builds: last write wins. */
			base?: WatchBase;
			/** The watch's id for the entry, the same on every resend. */
			id?: string;
	  }
	| { kind: "hole"; roundId: string; holeIndex: number };

/** The most strokes the watch's Crown reaches on one hole. */
export const MAX_STROKES = 20;

/** The longest `baseOp` read: the server caps `readOperationId` at 200. */
const MAX_OPERATION_ID = 200;

/** The most `replaces` ids read; the watch keeps fewer. */
const MAX_REPLACES = 20;

const isId = (value: unknown): value is string =>
	typeof value === "string" &&
	value.length > 0 &&
	value.length <= MAX_OPERATION_ID;

const isIndex = (value: unknown): value is number =>
	typeof value === "number" && Number.isInteger(value) && value >= 0;

/**
 * The row the score was entered over, when the watch sent one. A malformed
 * base is dropped, not the score: the entry then saves as an older watch's.
 */
function readBase(message: Record<string, unknown>): { base?: WatchBase } {
	const { baseRevision, baseOp, replaces } = message;
	if (!isIndex(baseRevision)) return {};
	const base: WatchBase = { revision: baseRevision };
	if (isId(baseOp)) base.operationId = baseOp;
	if (Array.isArray(replaces)) {
		const ids = replaces.filter(isId).slice(-MAX_REPLACES);
		if (ids.length > 0) base.replaces = ids;
	}
	return { base };
}

/** The watch's entry id, when it is one the phone can use. */
function readId(message: Record<string, unknown>): { id?: string } {
	return isId(message.id) ? { id: message.id } : {};
}

/** Null for anything the watch app never sends. */
export function readWatchEntry(
	message: Record<string, unknown>,
): WatchEntry | null {
	const { kind, roundId, holeIndex } = message;
	if (typeof roundId !== "string" || !roundId || !isIndex(holeIndex)) {
		return null;
	}
	if (kind === "hole") return { kind, roundId, holeIndex };
	if (kind !== "score") return null;
	if (message.pickedUp === true) {
		return {
			kind,
			roundId,
			holeIndex,
			pickedUp: true,
			...readBase(message),
			...readId(message),
		};
	}
	const { strokes, putts } = message;
	if (!isIndex(strokes) || strokes < 1 || strokes > MAX_STROKES) return null;
	if (putts !== undefined && (!isIndex(putts) || putts > strokes)) return null;
	return {
		kind,
		roundId,
		holeIndex,
		strokes,
		...(putts === undefined ? {} : { putts }),
		pickedUp: false,
		...readBase(message),
		...readId(message),
	};
}

export type WatchEntryPlan =
	/** The round is still loading on the phone: the watch keeps the entry. */
	| { action: "retry" }
	/** The round was finished or deleted, or the entry makes no sense. */
	| { action: "reject" }
	/** The server holds this very entry already (its answer lost). */
	| { action: "stored" }
	| {
			action: "saveHole";
			args: {
				roundId: string;
				holeIndex: number;
				scores: QueuedScore[];
			};
	  }
	| { action: "setCurrentHole"; args: { roundId: string; holeIndex: number } };

/** The fields of a score row the revision check reads. */
type WatchRow = {
	holeIndex: number;
	playerIndex: number;
	revision?: number;
	operationId?: string;
};

/**
 * `active` is the live active round: `undefined` while loading, `null` with
 * no round in progress. A score for any other round is rejected: the round on
 * the phone was finished or deleted since (the watch's error state).
 *
 * A score the watch entered over a row it showed carries that row's revision
 * (APP-2160), checked like a replayed phone save: a value another device
 * stored since wins, and the phone shows the conflict notice. An older watch
 * sends none: the last one to reach the phone wins (open question 2).
 *
 * A resend of a score the server holds already is answered "saved" as it
 * is: the row was read again since, and its replay must not change.
 */
export function planWatchEntry(
	entry: WatchEntry | null,
	active:
		| {
				round: { _id: string; holeRefs: readonly string[] };
				holes: ReadonlyArray<{ par: number }>;
				scores?: ReadonlyArray<WatchRow>;
		  }
		| null
		| undefined,
	simulating = false,
): WatchEntryPlan {
	if (!entry) return { action: "reject" };
	if (active === undefined) return { action: "retry" };
	if (!active || active.round._id !== entry.roundId) {
		// In simulation mode the active round is the simulated one: a real
		// round's entries wait for it to end (nothing is dropped, decision 2).
		return { action: simulating ? "retry" : "reject" };
	}
	const hole = active.holes[entry.holeIndex];
	if (entry.holeIndex >= active.round.holeRefs.length || !hole) {
		return { action: "reject" };
	}
	const { roundId, holeIndex } = entry;
	if (entry.kind === "hole") {
		return { action: "setCurrentHole", args: { roundId, holeIndex } };
	}
	const row = scoreAt(active.scores ?? [], holeIndex, OWNER_INDEX);
	if (
		entry.id !== undefined &&
		row?.operationId === watchOperationId(entry.id)
	) {
		return { action: "stored" };
	}
	return {
		action: "saveHole",
		args: {
			roundId,
			holeIndex,
			scores: [
				{
					playerIndex: OWNER_INDEX,
					...ownerUpdate(entry, hole.par),
					...readFor(entry.base, row),
				},
			],
		},
	};
}

/** The `operationId` the server stores for a Watch entry. */
const watchOperationId = (id: string) => `phone:${WATCH_ID_PREFIX}${id}`;

/**
 * The row this save is checked against: the one the watch showed. When the
 * row is still the write the watch showed, or an earlier entry of its own
 * that this one replaced, the save reads the row as the phone has it, so the
 * watch never conflicts with itself. Any other write since wins.
 */
function readFor(
	base: WatchBase | undefined,
	row: WatchRow | undefined,
): Pick<QueuedScore, "revision" | "readOperationId"> {
	if (!base) return {};
	const op = row?.operationId;
	if (
		op !== undefined &&
		(op === base.operationId ||
			base.replaces?.some((id) => op === watchOperationId(id)))
	) {
		return readRow(row);
	}
	return base.operationId === undefined
		? { revision: base.revision }
		: { revision: base.revision, readOperationId: base.operationId };
}

/**
 * The owner's fields as the score sheet writes them. Putts the watch left
 * empty are not sent, so putts entered on the phone stay; GIR follows from
 * strokes and putts only when both are sent, as on the sheet (APP-934).
 */
function ownerUpdate(
	entry: Extract<WatchEntry, { kind: "score" }>,
	par: number,
): ScoreUpdate {
	if (entry.pickedUp) {
		return { strokes: null, putts: null, gir: null, nr: true };
	}
	const strokes = entry.strokes ?? null;
	if (entry.putts === undefined) return { strokes, nr: false };
	const putts = entry.putts;
	return {
		strokes,
		putts,
		gir: derivedGir(par, { strokes, putts, nr: false }),
		nr: false,
	};
}
