/**
 * The phone's outbox (APP-1244): round writes made without signal, kept in
 * order until the server has them. Pure: what an entry is, and how the
 * entries still waiting change the round the screens draw.
 *
 * One list per account, nothing more (Eric: "geen ingewikkelde database
 * structuren lokaal"): see `outbox-store.ts`.
 */

import type { LatLng } from "@fairway/core/geo";
import type { ScoreUpdate } from "@fairway/core/round";
import { derivedGir } from "@fairway/core/round";
import type { Doc, Id } from "../../../convex/api";
import type { ActiveRound } from "../use-active-round";

/**
 * One score in a queued hole save: the sheet's update and the row as it read
 * it: its revision and the `operationId` that made that revision, when one
 * did (APP-2146: the server then also checks that write is the row's last).
 */
export type QueuedScore = ScoreUpdate & {
	playerIndex: number;
	startingPar?: true;
	revision?: number;
	readOperationId?: string;
};

export type SaveHoleArgs = {
	holeIndex: number;
	scores: QueuedScore[];
	advanceTo?: number;
};

export type MarkArgs = {
	holeIndex: number;
	position: LatLng;
	club?: string;
	markedAt: number;
};

type Base = {
	/** A UUID, sent as the write's `operationId`. */
	id: string;
	/** When it was queued (ms). */
	at: number;
	roundId: Id<"rounds">;
	/**
	 * A live request for it is still out (the 4 s handoff): it keeps its
	 * place, but the replay waits and the screens don't count it. Never
	 * stored: after an app kill it is an ordinary queued write.
	 */
	held?: true;
};

export type OutboxEntry = Base &
	(
		| { kind: "saveHole"; args: SaveHoleArgs }
		| { kind: "setCurrentHole"; args: { holeIndex: number } }
		| {
				kind: "mark";
				args: MarkArgs;
				/**
				 * The club picked after the mark was taken in. Never sent with
				 * the mark (it may be out already, and a resend must match):
				 * once the mark is stored, a `club` entry takes its place.
				 */
				club?: string;
		  }
		| {
				/** A club for a stored mark's shot; resending it is harmless. */
				kind: "club";
				args: { shotId: Id<"shots">; club: string };
		  }
		| { kind: "finish"; args: Record<string, never> }
	);

/**
 * A `club` entry's id: named after its mark, and new for each pick, so the
 * answer to an earlier pick still in flight cannot settle a later one.
 */
export const clubEntryId = (markId: string, pick: string) =>
	`${markId}-club-${pick}`;

/** A `club` entry for the shot of mark `markId`. */
export const isClubOf = (entry: OutboxEntry, markId: string) =>
	entry.kind === "club" && entry.id.startsWith(`${markId}-club-`);

/** The most entries kept: a full round of saves, moves and marks, twice. */
export const MAX_ENTRIES = 300;

/** The id the server sees: never one an MCP client could have chosen. */
export const operationId = (entry: Pick<OutboxEntry, "id">) =>
	`phone:${entry.id}`;

export const forRound = (
	entries: readonly OutboxEntry[],
	roundId: string | undefined,
) => entries.filter((entry) => entry.roundId === roundId);

/** The holes still waiting, across rounds: what the notice counts. */
export function waitingHoles(entries: readonly OutboxEntry[]): number {
	const holes = new Set<string>();
	for (const entry of entries) {
		if (entry.kind === "saveHole") {
			holes.add(`${entry.roundId}:${entry.args.holeIndex}`);
		}
	}
	return holes.size;
}

/** The holes of `roundId` saved without signal, not yet on the server. */
export function queuedHoles(
	entries: readonly OutboxEntry[],
	roundId: string,
): ReadonlySet<number> {
	return new Set(
		forRound(entries, roundId).flatMap((entry) =>
			entry.kind === "saveHole" ? [entry.args.holeIndex] : [],
		),
	);
}

/** Whether `roundId`'s finish is still waiting. */
export const finishWaits = (entries: readonly OutboxEntry[], roundId: string) =>
	entries.some((entry) => entry.roundId === roundId && entry.kind === "finish");

type Score = ActiveRound["scores"][number];

/** A field the sheet sent: a value to store, or null to clear it. */
function applyFields(row: Score, update: ScoreUpdate): Score {
	const next: Record<string, unknown> = { ...row };
	for (const [key, value] of Object.entries(update)) {
		if (value === undefined) continue;
		if (value === null) delete next[key];
		else next[key] = value;
	}
	return next as Score;
}

/**
 * One queued score over the stored row, as the server will store it:
 * a starting par never replaces a result, and GIR follows strokes and putts.
 * Best effort: the server's answer replaces this once the write lands.
 */
function applyScore(
	row: Score | undefined,
	{
		playerIndex,
		startingPar,
		revision: _read,
		readOperationId: _readOp,
		...update
	}: QueuedScore,
	{
		roundId,
		holeIndex,
		par,
	}: { roundId: string; holeIndex: number; par: number },
	{ id: entryId, at }: { id: string; at: number },
): Score {
	const base =
		row ??
		({
			_id: `queued:${entryId}:${playerIndex}`,
			_creationTime: 0,
			roundId,
			holeIndex,
			playerIndex,
		} as unknown as Score);
	const kept =
		startingPar && (base.nr === true || base.strokes !== undefined)
			? Object.fromEntries(
					Object.entries(update).filter(
						([key]) => !["strokes", "nr", "putts", "teeClub"].includes(key),
					),
				)
			: update;
	const next = applyFields(base, kept);
	if (update.gir === undefined) {
		const gir = derivedGir(par, {
			strokes: next.strokes ?? null,
			putts: next.putts ?? null,
			nr: next.nr ?? false,
		});
		if (gir === null) delete (next as { gir?: boolean }).gir;
		else next.gir = gir;
	}
	// An applied write counts one on the server and leaves its operationId: a
	// later correction of this row reads both (APP-1244, APP-2146). Its save
	// time orders queued tee clubs (APP-1320).
	return {
		...next,
		updatedAt: at,
		revision: (base.revision ?? 0) + 1,
		operationId: operationId({ id: entryId }),
	};
}

/** A Watch write's outbox id: `watch-` and the Watch's own id. */
export const WATCH_ID_PREFIX = "watch-";

const rowKey = (holeIndex: number, playerIndex: number) =>
	`${holeIndex}:${playerIndex}`;

/**
 * The queued entries the server already holds (their answer lost), not to be
 * laid over its answer again (APP-2146). A score row names the save that
 * last wrote it. The phone's outbox sends in order, so a stored phone save
 * proves every entry before it stored too, scores and hole moves alike: the
 * result is the positions up to it. A Watch save keeps its own id and may be
 * resent after newer phone writes, so it proves only itself.
 */
function storedAlready(
	scores: ActiveRound["scores"],
	mine: readonly OutboxEntry[],
): (position: number) => boolean {
	const last = new Map<string, string>();
	for (const row of scores) {
		if (row.operationId !== undefined) {
			last.set(rowKey(row.holeIndex, row.playerIndex), row.operationId);
		}
	}
	let through = -1;
	const alone = new Set<number>();
	if (last.size > 0) {
		mine.forEach((entry, position) => {
			if (entry.kind !== "saveHole") return;
			const id = operationId(entry);
			const { holeIndex, scores: updates } = entry.args;
			const named = updates.some(
				(u) => last.get(rowKey(holeIndex, u.playerIndex)) === id,
			);
			if (!named) return;
			if (entry.id.startsWith(WATCH_ID_PREFIX)) alone.add(position);
			else through = position;
		});
	}
	return (position) => position <= through || alone.has(position);
}

/**
 * The round as it will be once the outbox has drained: its queued scores,
 * hole moves and finish laid over the server's last answer. Entries for
 * other rounds are ignored.
 */
export function withOutbox(
	active: ActiveRound,
	entries: readonly OutboxEntry[],
): ActiveRound & { finishWaiting?: true } {
	const mine = forRound(entries, active.round._id);
	if (mine.length === 0) return active;
	let scores = active.scores;
	let currentHoleIndex = active.round.currentHoleIndex;
	let finishWaiting = false;
	const stored = storedAlready(scores, mine);
	for (const [position, entry] of mine.entries()) {
		if (stored(position)) continue;
		if (entry.kind === "saveHole") {
			const { holeIndex, scores: updates, advanceTo } = entry.args;
			const par = active.holes[holeIndex]?.par;
			if (par === undefined) continue;
			for (const update of updates) {
				const index = scores.findIndex(
					(row) =>
						row.holeIndex === holeIndex &&
						row.playerIndex === update.playerIndex,
				);
				const row = applyScore(
					index === -1 ? undefined : scores[index],
					update,
					{ roundId: active.round._id, holeIndex, par },
					entry,
				);
				scores =
					index === -1
						? [...scores, row]
						: scores.map((old, i) => (i === index ? row : old));
			}
			if (advanceTo !== undefined) currentHoleIndex = advanceTo;
		} else if (entry.kind === "setCurrentHole") {
			currentHoleIndex = entry.args.holeIndex;
		} else if (entry.kind === "finish") {
			finishWaiting = true;
		}
	}
	return {
		...active,
		round: { ...active.round, currentHoleIndex },
		scores,
		...(finishWaiting ? { finishWaiting: true as const } : {}),
	};
}

type Shot = Doc<"shots">;

/** The round's shots with the queued marks after them, in marking order. */
export function withQueuedShots(
	shots: readonly Shot[] | null | undefined,
	entries: readonly OutboxEntry[],
	roundId: Id<"rounds">,
): readonly Shot[] | null | undefined {
	const queued = forRound(entries, roundId).flatMap((entry): Shot[] =>
		entry.kind === "mark"
			? [
					{
						_id: `queued:${entry.id}` as Id<"shots">,
						_creationTime: entry.at,
						userId: "",
						roundId,
						holeIndex: entry.args.holeIndex,
						position: entry.args.position,
						club: entry.club ?? entry.args.club,
						markedAt: entry.args.markedAt,
					},
				]
			: [],
	);
	const clubs = new Map(
		forRound(entries, roundId).flatMap((entry) =>
			entry.kind === "club" ? [[entry.args.shotId, entry.args.club]] : [],
		),
	);
	if (queued.length === 0 && clubs.size === 0) return shots;
	const stored = (shots ?? []).map((shot) =>
		clubs.has(shot._id) ? { ...shot, club: clubs.get(shot._id) } : shot,
	);
	return [...stored, ...queued];
}

/**
 * After a conflict, the later queued saves of the same rows that read the
 * refused write (or a save that read it, and so on): each would now apply
 * over the other device's value. Their scores for those rows go too (the
 * server's value wins, as for the first); a save left with nothing to store
 * keeps only its hole move. A save that read another write, such as the
 * stored row while a Watch save was still on its way (APP-2160), goes on to
 * the server's own check. Returns the entries to change, by id.
 */
export function afterConflict(
	entries: readonly OutboxEntry[],
	refused: OutboxEntry,
	conflicts: ReadonlyArray<{ holeIndex: number; playerIndex: number }>,
): Map<string, OutboxEntry | null> {
	const changes = new Map<string, OutboxEntry | null>();
	const lost = (holeIndex: number, playerIndex: number) =>
		conflicts.some(
			(c) => c.holeIndex === holeIndex && c.playerIndex === playerIndex,
		);
	/** The refused writes so far, by row: the first, then each dropped. */
	const refusedOps = new Set(
		conflicts.map(
			(c) => `${rowKey(c.holeIndex, c.playerIndex)}:${operationId(refused)}`,
		),
	);
	// A save that read a queued write names it (`readRow`): one naming none
	// read a stored row with no write id, and the server checks it.
	const readRefused = (holeIndex: number, s: QueuedScore) =>
		lost(holeIndex, s.playerIndex) &&
		s.readOperationId !== undefined &&
		refusedOps.has(`${rowKey(holeIndex, s.playerIndex)}:${s.readOperationId}`);
	for (const entry of entries) {
		if (
			entry.id === refused.id ||
			entry.kind !== "saveHole" ||
			entry.roundId !== refused.roundId
		) {
			continue;
		}
		const { holeIndex, scores, advanceTo } = entry.args;
		// Only saves that read a revision read the lost one: a save from an
		// older Watch build carries none and was told "saved"; it still goes,
		// last write wins.
		const kept = scores.filter((s) => !readRefused(holeIndex, s));
		if (kept.length === scores.length) continue;
		for (const s of scores) {
			if (!kept.includes(s)) {
				refusedOps.add(
					`${rowKey(holeIndex, s.playerIndex)}:${operationId(entry)}`,
				);
			}
		}
		if (kept.length > 0) {
			changes.set(entry.id, {
				...entry,
				args: { ...entry.args, scores: kept },
			});
		} else if (advanceTo !== undefined) {
			changes.set(entry.id, {
				id: entry.id,
				at: entry.at,
				roundId: entry.roundId,
				kind: "setCurrentHole",
				args: { holeIndex: advanceTo },
			});
		} else {
			changes.set(entry.id, null);
		}
	}
	return changes;
}

/** The revision a new queued save of this row reads (see `withOutbox`). */
export const readRevision = (row: Pick<Score, "revision"> | undefined) =>
	row?.revision ?? 0;

/**
 * The row as a new save reads it: its revision and, when a write from the
 * outbox made it (a queued save laid over it, or one stored), that write's
 * `operationId`. The server then stores the save only over that very write:
 * a queued save that lost to another device's, with the same revision by
 * chance, makes the new one a conflict too (APP-2146).
 */
export function readRow(
	row: Pick<Score, "revision" | "operationId"> | undefined,
): { revision: number; readOperationId?: string } {
	return row?.operationId === undefined
		? { revision: readRevision(row) }
		: { revision: readRevision(row), readOperationId: row.operationId };
}
