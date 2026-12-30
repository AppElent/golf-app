/**
 * What the phone tells Fairway Watch (APP-1106, `designs/watch/play_final.md`):
 * the round being played, as WatchConnectivity's application context. The
 * watch reads it in `targets/watch/Core/PhoneState.swift`; bump `v` when a
 * field changes meaning.
 *
 * WatchConnectivity takes property-list values only, so nothing here is
 * `null`: an absent value is a missing key.
 */
import type { Units } from "@fairway/core/format";
import { distanceValue, holeLabel } from "@fairway/core/format";
import type { HoleNumbers } from "@fairway/core/hole-view";
import {
	type HoleScore,
	hasResult,
	hasTeeClub,
	OWNER_INDEX,
	scoreAt,
} from "@fairway/core/round";
import { strokesPerHole } from "@fairway/core/scoring";

export const WATCH_CONTEXT_VERSION = 1;

export type WatchHole = {
	/** "7", "7A": the hole's label on the card. */
	label: string;
	par: number;
	si: number;
	/** The owner's handicap strokes on this hole. */
	received: number;
	strokes?: number;
	putts?: number;
	pickedUp?: true;
	/**
	 * Par 4 and 5 (APP-2346): the club stored with the owner's result, else
	 * the club the score sheet would start on. Absent: none (yet).
	 */
	teeClub?: WatchTeeClub;
};

/** A tee club as the watch shows and saves it. */
export type WatchTeeClub = {
	name: string;
	/** The bag club it is, when known. */
	id?: string;
	/** Picked or marked with the tee shot; absent: the starting club only shown. */
	chosen?: true;
};

/** The most bag clubs the watch's picker lists (a bag holds 14). */
export const WATCH_BAG_MAX = 30;

export type WatchRound = {
	id: string;
	course: string;
	holeIndex: number;
	/** The phone offers the next tee ("Op de tee van hole N"). */
	onTee?: true;
	unit: Units;
	stableford?: true;
	/** Match, skins, sixes: the game's standing, already in the phone's words. */
	standing?: { title: string; sub?: string };
	/** In `unit`, from the phone's GPS; absent without a fix on this hole. */
	distances?: {
		front: number;
		center: number;
		playsLike?: number;
		back: number;
		at: number;
	};
	holes: WatchHole[];
	/**
	 * The clubs the watch's tee club picker offers, in the bag's order, as the
	 * score sheet's menu; absent when the round records none (a scramble).
	 */
	clubs?: Array<{ name: string; id?: string }>;
};

/** What the watch needs for the tee club; absent until every input loaded. */
export type WatchTeeClubs = {
	/** The bag the score sheet's menu offers; a club of the golfer's has an id. */
	bag: ReadonlyArray<{ name: string; _id?: string }>;
	/** The score sheet's starting club on a hole without an owner result. */
	start: (holeIndex: number) => {
		startingClub: string;
		startingClubMarked: boolean;
		startingClubId: string | null;
	};
};

export type WatchContext =
	| { v: number; state: "none" }
	| {
			v: number;
			state: "playing" | "finished";
			round: WatchRound;
			/**
			 * When `round` was read from Convex (`watch-context-rev.ts`): the
			 * watch keeps a saved entry on top until a context newer than its
			 * save arrives.
			 */
			rev?: number;
	  };

/** The parts of the active round the watch needs. */
export type WatchRoundSource = {
	round: {
		_id: string;
		format: string;
		currentHoleIndex: number;
		players: ReadonlyArray<{ playingHandicap?: number }>;
	};
	course: { name: string };
	holes: ReadonlyArray<{ ref: string; par: number; strokeIndex: number }>;
	scores: readonly HoleScore[];
};

/** The phone's GPS on the hole being played, from the play screen. */
export type WatchDistances = {
	roundId: string;
	holeIndex: number;
	numbers: HoleNumbers;
	playsMeters?: number | null;
	/** Epoch ms of the fix. */
	at: number;
	onTee: boolean;
};

export function watchRound(
	source: WatchRoundSource,
	{
		units,
		standing,
		distances,
		teeClubs = null,
	}: {
		units: Units;
		standing: { title: string; sub?: string | null } | null;
		distances: WatchDistances | null;
		teeClubs?: WatchTeeClubs | null;
	},
): WatchRound {
	const { round, course, holes, scores } = source;
	// A scramble is scored per team: no handicap strokes on the watch.
	const handicap =
		round.format === "scramble"
			? 0
			: (round.players[OWNER_INDEX]?.playingHandicap ?? 0);
	const received = strokesPerHole(holes, handicap);
	// A scramble has no owner card, so no tee club (as the score sheet).
	const clubs = round.format === "scramble" ? null : teeClubs;
	const here =
		distances &&
		distances.roundId === round._id &&
		distances.holeIndex === round.currentHoleIndex
			? distances
			: null;
	return {
		id: round._id,
		course: course.name,
		holeIndex: round.currentHoleIndex,
		...(here?.onTee ? { onTee: true as const } : {}),
		unit: units,
		...(round.format === "stableford" ? { stableford: true as const } : {}),
		...(standing
			? {
					standing: {
						title: standing.title,
						...(standing.sub ? { sub: standing.sub } : {}),
					},
				}
			: {}),
		...(here
			? {
					distances: {
						front: Number(distanceValue(here.numbers.front, units)),
						center: Number(distanceValue(here.numbers.center, units)),
						back: Number(distanceValue(here.numbers.back, units)),
						...(here.playsMeters == null
							? {}
							: { playsLike: Number(distanceValue(here.playsMeters, units)) }),
						at: here.at,
					},
				}
			: {}),
		...(clubs
			? {
					clubs: clubs.bag.slice(0, WATCH_BAG_MAX).map((club) => ({
						name: club.name,
						...(club._id ? { id: club._id } : {}),
					})),
				}
			: {}),
		holes: holes.map((hole, holeIndex) => {
			const score = scoreAt(scores, holeIndex, OWNER_INDEX);
			const teeClub =
				clubs && hasTeeClub(hole.par)
					? watchTeeClub(score, () => clubs.start(holeIndex))
					: undefined;
			return {
				label: holeLabel(hole.ref),
				par: hole.par,
				si: hole.strokeIndex,
				received: received[holeIndex] ?? 0,
				...(score?.nr
					? { pickedUp: true as const }
					: {
							...(score?.strokes !== undefined
								? { strokes: score.strokes }
								: {}),
							...(score?.putts !== undefined ? { putts: score.putts } : {}),
						}),
				...(teeClub ? { teeClub } : {}),
			};
		}),
	};
}

/**
 * The owner's club on a hole: the one stored with a result (none stays none,
 * as the sheet opens a stored result), else the sheet's starting club.
 */
function watchTeeClub(
	score: HoleScore | undefined,
	start: () => ReturnType<WatchTeeClubs["start"]>,
): WatchTeeClub | undefined {
	if (hasResult(score)) {
		const name = score?.teeClub?.trim();
		if (!name) return undefined;
		return {
			name,
			...(score?.teeClubId ? { id: score.teeClubId } : {}),
			...(score?.teeClubDefault === true ? {} : { chosen: true as const }),
		};
	}
	const { startingClub, startingClubMarked, startingClubId } = start();
	return {
		name: startingClub,
		...(startingClubId ? { id: startingClubId } : {}),
		...(startingClubMarked ? { chosen: true as const } : {}),
	};
}

/**
 * The context for a moment of the round. `finished` keeps the last round so
 * the watch can show its summary ("Ronde klaar"); a round discarded or gone
 * is `none`. `rev` is the revision taken when the round was read.
 */
export function watchContext(
	round: WatchRound | null,
	finished = false,
	rev?: number,
): WatchContext {
	if (!round) return { v: WATCH_CONTEXT_VERSION, state: "none" };
	return {
		v: WATCH_CONTEXT_VERSION,
		state: finished ? "finished" : "playing",
		round,
		...(rev !== undefined ? { rev } : {}),
	};
}

/** A round as the phone read it, with the revision taken for that read. */
export type WatchRoundRead = { round: WatchRound; rev: number };

/**
 * The context for what the phone shows now: the round it reads, else the
 * round it last read if that is the one just finished, else none.
 *
 * A finished round keeps the revision of the read it came from (APP-1200):
 * that read may predate a save the watch still shows, and a newer revision
 * would retire the save in favour of the older score.
 */
export function contextFor(
	read: WatchRoundRead | null,
	ended: WatchRoundRead | null,
	finishedRoundId: string | null,
): WatchContext {
	if (read) return watchContext(read.round, false, read.rev);
	if (ended && ended.round.id === finishedRoundId)
		return watchContext(ended.round, true, ended.rev);
	return watchContext(null);
}

/**
 * Whether a new context is worth sending now. Distances alone change with
 * every fix; they go at most every `minIntervalMs` (open question 1 of the
 * design: battery on both devices). Everything else goes at once.
 */
export function shouldSend(
	previous: { context: WatchContext; at: number } | null,
	next: WatchContext,
	now: number,
	minIntervalMs = DISTANCE_INTERVAL_MS,
): boolean {
	if (!previous) return true;
	const before = withoutDistances(previous.context);
	const after = withoutDistances(next);
	if (JSON.stringify(before) !== JSON.stringify(after)) return true;
	if (JSON.stringify(previous.context) === JSON.stringify(next)) return false;
	return now - previous.at >= minIntervalMs;
}

/** Distances refresh on the watch at most this often while a fix moves. */
export const DISTANCE_INTERVAL_MS = 5000;

function withoutDistances(context: WatchContext) {
	if (context.state === "none") return context;
	const { distances: _, ...round } = context.round;
	return { ...context, round };
}
