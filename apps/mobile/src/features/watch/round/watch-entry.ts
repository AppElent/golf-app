/**
 * What the watch sends from its outbox (`targets/watch/Core/Outbox.swift`) and
 * what the phone does with it. The watch enters only the owner's strokes,
 * putts and picked up (design decision 4), and on a par 4 or 5 the tee club
 * (APP-2346); the phone saves them through the same mutations as its own
 * screens, so nothing new reaches Convex.
 */
import {
	derivedGir,
	type HoleScore,
	hasResult,
	hasTeeClub,
	OWNER_INDEX,
	type ScoreUpdate,
	scoreAt,
	TEE_CLUB_MAX,
} from "@fairway/core/round";

export type WatchEntry =
	| {
			kind: "score";
			roundId: string;
			holeIndex: number;
			/** Absent when picked up. */
			strokes?: number;
			putts?: number;
			pickedUp: boolean;
			/** The tee club to save; absent keeps the stored one. */
			teeClub?: WatchEntryClub;
	  }
	| { kind: "hole"; roundId: string; holeIndex: number };

export type WatchEntryClub = {
	name: string;
	id?: string;
	/** The starting club, not chosen: Stats skip it (APP-2344). */
	default: boolean;
	/** Untouched on the watch: a result stored since keeps its club. */
	starting: boolean;
};

/** The most strokes the watch's Crown reaches on one hole. */
export const MAX_STROKES = 20;

const isIndex = (value: unknown): value is number =>
	typeof value === "number" && Number.isInteger(value) && value >= 0;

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
	const teeClub = readClub(message);
	const club = teeClub ? { teeClub } : {};
	if (message.pickedUp === true) {
		return { kind, roundId, holeIndex, pickedUp: true, ...club };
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
		...club,
	};
}

/**
 * The tee club of a score message; a malformed one is dropped, never the
 * score. An older watch app sends none.
 */
function readClub(message: Record<string, unknown>): WatchEntryClub | null {
	const { teeClub, teeClubId } = message;
	if (typeof teeClub !== "string") return null;
	const name = teeClub.trim().slice(0, TEE_CLUB_MAX);
	if (!name) return null;
	return {
		name,
		...(typeof teeClubId === "string" && teeClubId
			? { id: teeClubId.slice(0, TEE_CLUB_MAX) }
			: {}),
		default: message.teeClubDefault === true,
		starting: message.teeClubStart === true,
	};
}

export type WatchEntryPlan =
	/** The round is still loading on the phone: the watch keeps the entry. */
	| { action: "retry" }
	/** The round was finished or deleted, or the entry makes no sense. */
	| { action: "reject" }
	| {
			action: "saveHole";
			args: {
				roundId: string;
				holeIndex: number;
				scores: Array<{ playerIndex: number } & ScoreUpdate>;
			};
	  }
	| { action: "setCurrentHole"; args: { roundId: string; holeIndex: number } };

/**
 * `active` is the live active round: `undefined` while loading, `null` with
 * no round in progress. A score for any other round is rejected: the round on
 * the phone was finished or deleted since (the watch's error state). Two
 * edits of the same hole, one on the phone and one on the watch while it was
 * out of reach, end as the last one to reach the phone (open question 2).
 */
export function planWatchEntry(
	entry: WatchEntry | null,
	active:
		| {
				round: { _id: string; holeRefs: readonly string[]; format?: string };
				holes: ReadonlyArray<{ par: number }>;
				/** The live scores: a starting club gives way to a stored result. */
				scores?: readonly HoleScore[];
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
	return {
		action: "saveHole",
		args: {
			roundId,
			holeIndex,
			scores: [
				{
					playerIndex: OWNER_INDEX,
					...ownerUpdate(entry, hole.par),
					...clubUpdate(entry, hole.par, active),
				},
			],
		},
	};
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

/**
 * The tee club as the score sheet saves it (APP-2346): its name, bag club
 * and whether it was chosen, on a par 4 or 5 of a round with an owner card.
 * Anything else is dropped, never refused: the score still saves. A starting
 * club the watch sent untouched gives way to a result stored since and its
 * club (or none), as the sheet's starting club with its starting par
 * (APP-925); a picked club follows the score's own rule.
 */
function clubUpdate(
	entry: Extract<WatchEntry, { kind: "score" }>,
	par: number,
	active: {
		round: { format?: string };
		scores?: readonly HoleScore[];
	},
): ScoreUpdate {
	const club = entry.teeClub;
	if (!club || !hasTeeClub(par) || active.round.format === "scramble") {
		return {};
	}
	if (
		club.starting &&
		hasResult(scoreAt(active.scores ?? [], entry.holeIndex, OWNER_INDEX))
	) {
		return {};
	}
	return {
		teeClub: club.name,
		teeClubDefault: club.default || null,
		teeClubId: club.id ?? null,
	};
}
