import {
	derivedGir,
	type GreenMiss,
	type HoleScore,
	hasResult,
	type MissSide,
	OWNER_INDEX,
	playingOrder,
	type RecordedScore,
	type ScoreUpdate,
	scoreAt,
} from "@fairway/core/round";
import { formatVsPar, stablefordPoints } from "@fairway/core/scoring";
import { fmt } from "../../../i18n/core";
import type { Messages } from "../../../i18n/messages/en";

type ScoreCopy = Messages["score"];

/** What the sheet edits for one player on one hole. Only the owner has stats. */
export interface ScoreDraft {
	/** null: no score yet (another player). The owner starts at par. */
	strokes: number | null;
	putts: number | null;
	fir: boolean | null;
	firMiss: MissSide | null;
	girMiss: GreenMiss | null;
	bunker: boolean;
	penalties: number;
	/** Picked up: no score on this hole (counts 0 Stableford points). */
	nr: boolean;
}

export type ScoreDraftPatch = Partial<ScoreDraft>;

export function initialDrafts(
	scores: readonly HoleScore[],
	holeIndex: number,
	playerCount: number,
	/** The owner's score to start from; left out, they start empty too. */
	par?: number,
): ScoreDraft[] {
	return Array.from({ length: playerCount }, (_, playerIndex) => {
		const s = scoreAt(scores, holeIndex, playerIndex);
		return {
			strokes:
				s?.strokes ?? (playerIndex === OWNER_INDEX ? (par ?? null) : null),
			putts: s?.putts ?? null,
			fir: s?.fir ?? null,
			firMiss: s?.firMiss ?? null,
			girMiss: s?.girMiss ?? null,
			bunker: s?.bunker ?? false,
			penalties: s?.penalties ?? 0,
			nr: s?.nr ?? false,
		};
	});
}

/** One tap for the owner: birdie to triple (never below 1). */
export const ownerQuickStrokes = (par: number) => strokesFrom(par, 3);

/** One tap for another player: birdie to double (never below 1). */
export const flightQuickStrokes = (par: number) => strokesFrom(par, 2);

function strokesFrom(par: number, over: number): number[] {
	return Array.from({ length: over + 2 }, (_, i) => par - 1 + i).filter(
		(n) => n >= 1,
	);
}

/** A result the one-tap buttons don't offer, so the ⋯ button shows it. */
export function isOtherResult(draft: ScoreDraft, par: number): boolean {
	return (
		draft.nr ||
		(draft.strokes !== null && !flightQuickStrokes(par).includes(draft.strokes))
	);
}

/**
 * Step another player's score from ⋯: the first step leaves the buttons, or
 * brings back the score a picked-up player had.
 */
export function stepOther(
	{ strokes, nr }: Pick<ScoreDraft, "strokes" | "nr">,
	par: number,
	by: 1 | -1,
): number {
	if (nr && strokes !== null) return strokes;
	const from = strokes ?? (by > 0 ? par + 2 : par - 1);
	return Math.max(1, from + by);
}

/** Tap a score; tapping the selected one again clears it. */
export function pickStrokes(
	{ strokes, nr }: Pick<ScoreDraft, "strokes" | "nr">,
	n: number,
): Pick<ScoreDraft, "strokes" | "nr"> {
	return { strokes: !nr && strokes === n ? null : n, nr: false };
}

/** One putt less; below zero is not entered. */
export const fewerPutts = (putts: number): number | null =>
	putts > 0 ? putts - 1 : null;

export type TeeShot = MissSide | "fairway";

/** null: not recorded, or an older score that missed without a side. */
export function teeShotOf({
	fir,
	firMiss,
}: Pick<ScoreDraft, "fir" | "firMiss">): TeeShot | null {
	if (fir) return "fairway";
	return fir === false ? firMiss : null;
}

/** Tap a band; tapping the selected one again clears it. */
export function pickTeeShot(
	draft: ScoreDraft,
	shot: TeeShot,
): Pick<ScoreDraft, "fir" | "firMiss"> {
	if (teeShotOf(draft) === shot) return { fir: null, firMiss: null };
	return shot === "fairway"
		? { fir: true, firMiss: null }
		: { fir: false, firMiss: shot };
}

/**
 * The fields a draft saves; null when there is nothing to save. A player who
 * is already stored always saves, so undoing a pick-up is not lost, and null
 * clears the score they had. GIR is derived again, or cleared, with every
 * change of strokes or putts. A hole without putts that keeps its strokes also
 * keeps what an older build stored by hand.
 */
export function draftUpdate(
	draft: ScoreDraft,
	{
		par,
		owner,
		stored,
	}: { par: number; owner: boolean; stored: HoleScore | undefined },
): ScoreUpdate | null {
	const { strokes, nr, ...stats } = draft;
	if (strokes === null && !nr && !stored) return null;
	const clears = strokes === null && stored?.strokes !== undefined;
	const result = {
		...(strokes === null && !clears ? {} : { strokes }),
		nr,
	};
	if (!owner) return result;
	const gir = derivedGir(par, draft);
	const keepsGir =
		!nr &&
		stats.putts === null &&
		(!stored || (stored.putts === undefined && stored.strokes === strokes));
	return {
		...result,
		...stats,
		girMiss: gir === false ? draft.girMiss : null,
		...(keepsGir ? {} : { gir }),
	};
}

/** The fields this sheet changed, per side. */
export type SheetEdits = Readonly<Record<number, ScoreDraftPatch>>;

/** Every side's draft: what this sheet changed, over the live scores. */
export function sheetDrafts(
	live: readonly ScoreDraft[],
	edits: SheetEdits,
): ScoreDraft[] {
	return live.map((draft, side) => ({ ...draft, ...edits[side] }));
}

/** The saved fields a change of these draft fields writes (APP-924). */
function savedFields(patch: ScoreDraftPatch): Set<keyof ScoreUpdate> {
	const fields = new Set(Object.keys(patch) as (keyof ScoreUpdate)[]);
	if (fields.has("strokes") || fields.has("putts") || fields.has("nr")) {
		fields.add("gir");
	}
	if (fields.has("fir")) fields.add("firMiss");
	return fields;
}

/**
 * What the sheet saves: only the fields it changed, so what another device
 * stored meanwhile stays, in another field of a card touched here as well as on
 * an untouched card (APP-924). A side without a score yet is left out. The
 * owner's starting par counts as entered until the hole has a result; left
 * untouched, it is marked `startingPar`, so a result another device stored
 * meanwhile stays (APP-925).
 */
export function sheetUpdates(
	live: readonly ScoreDraft[],
	edits: SheetEdits,
	scores: readonly HoleScore[],
	{ holeIndex, par, teams }: { holeIndex: number; par: number; teams: boolean },
): ({ playerIndex: number; startingPar?: true } & ScoreUpdate)[] {
	const startsAtPar =
		!teams && !hasResult(scoreAt(scores, holeIndex, OWNER_INDEX));
	const own = live[OWNER_INDEX];
	const ownEdits = edits[OWNER_INDEX];
	const untouchedPar =
		startsAtPar &&
		ownEdits?.strokes === undefined &&
		ownEdits?.nr === undefined;
	// A pick-up stored without strokes shows the starting par underneath;
	// undoing it enters that par, as the sheet shows.
	const stored = scoreAt(scores, holeIndex, OWNER_INDEX);
	const undoesBarePickUp =
		!teams &&
		stored?.nr === true &&
		stored.strokes === undefined &&
		ownEdits?.nr === false &&
		ownEdits.strokes === undefined;
	const entered: SheetEdits = startsAtPar
		? {
				...edits,
				[OWNER_INDEX]: {
					strokes: own.strokes,
					nr: own.nr,
					...edits[OWNER_INDEX],
				},
			}
		: undoesBarePickUp
			? {
					...edits,
					[OWNER_INDEX]: { strokes: own.strokes, ...ownEdits },
				}
			: edits;
	return Object.entries(entered).flatMap(([side, patch]) => {
		const playerIndex = Number(side);
		const update = draftUpdate(
			{ ...live[playerIndex], ...patch },
			{
				par,
				owner: !teams && playerIndex === OWNER_INDEX,
				stored: scoreAt(scores, holeIndex, playerIndex),
			},
		);
		if (!update) return [];
		const fields = savedFields(patch);
		const changed = Object.fromEntries(
			Object.entries(update).filter(([key]) =>
				fields.has(key as keyof ScoreUpdate),
			),
		) as ScoreUpdate;
		if (!Object.keys(changed).length) return [];
		return untouchedPar && playerIndex === OWNER_INDEX
			? [{ playerIndex, startingPar: true, ...changed }]
			: [{ playerIndex, ...changed }];
	});
}

interface ResultContext {
	par: number;
	received: number;
	stableford: boolean;
	/** Set in a game, with the hole's points once it has any. */
	game?: { points: number | null };
	copy: ScoreCopy;
}

/**
 * "Bogey · +1"; Stableford adds points instead: "Double bogey · 1 pt", a game
 * what counts in it: "Bogey · net 4 · 2 pt".
 */
export function resultBadge({
	draft,
	par,
	received,
	stableford,
	game,
	copy,
}: ResultContext & { draft: Pick<ScoreDraft, "strokes" | "nr"> }): string {
	const strokes = draft.nr ? null : draft.strokes;
	const pointsText = (n: number) => fmt(copy.points, { n });
	const gamePoints =
		game && game.points !== null ? pointsText(game.points) : null;
	const points = stableford
		? pointsText(stablefordPoints({ par }, strokes, received))
		: gamePoints;
	if (strokes === null) {
		return [copy.pickedUp, points].filter(Boolean).join(" · ");
	}
	const toPar = strokes - par;
	const name = resultName(toPar, copy);
	const diff = formatVsPar(toPar);
	if (game) {
		const net =
			received === 0 ? null : fmt(copy.net, { n: strokes - received });
		return [name ?? diff, net, points].filter(Boolean).join(" · ");
	}
	// "Par · E" says the same thing twice, and "+4" has no name.
	return [name ?? diff, points ?? (name && toPar !== 0 ? diff : null)]
		.filter(Boolean)
		.join(" · ");
}

/**
 * The longest result this hole can get, so the card can keep room for it. Past
 * triple bogey a result has no name and is shorter.
 */
export function longestResult(context: ResultContext): string {
	const strokes = Array.from({ length: context.par + 3 }, (_, i) => i + 1);
	return [...strokes, null]
		.map((n) =>
			resultBadge({ ...context, draft: { strokes: n, nr: n === null } }),
		)
		.reduce((a, b) => (b.length > a.length ? b : a));
}

function resultName(toPar: number, copy: ScoreCopy): string | null {
	if (toPar <= -3) return copy.results.albatross;
	const names: Record<number, string> = {
		[-2]: copy.results.eagle,
		[-1]: copy.results.birdie,
		0: copy.results.par,
		1: copy.results.bogey,
		2: copy.results.double,
		3: copy.results.triple,
	};
	return names[toPar] ?? null;
}

/** "+1 stroke · net 4"; with points "+1 stroke · 2 pt"; what is known so far. */
export function flightDetail({
	draft,
	par,
	received,
	stableford,
	gamePoints = null,
	copy,
	strokesLabel,
}: {
	draft: ScoreDraft;
	par: number;
	received: number;
	stableford: boolean;
	/** The hole's points in a game. */
	gamePoints?: number | null;
	copy: ScoreCopy;
	/** "+1 stroke", in the locale's plural. */
	strokesLabel: string;
}): string {
	const strokes = draft.nr ? null : draft.strokes;
	const scored = draft.nr || strokes !== null;
	let result: string | null = null;
	// Keep the unit beside its number in the narrow flight column.
	const pointsText = (n: number) =>
		fmt(copy.points, { n }).replaceAll(" ", "\u00a0");
	if (scored && stableford) {
		result = pointsText(stablefordPoints({ par }, strokes, received));
	} else if (draft.nr) {
		result = copy.pickedUp;
	} else if (strokes !== null && received !== 0) {
		result = fmt(copy.net, { n: strokes - received });
	}
	const points = gamePoints === null ? null : pointsText(gamePoints);
	return [received === 0 ? null : strokesLabel, result, points]
		.filter(Boolean)
		.join(" · ");
}

/**
 * The hole played after `holeIndex`, null when it is the last one. A round
 * started on hole 10 plays hole 1 after 18 and ends on 9 (APP-914).
 */
export function nextHole(
	holeCount: number,
	scores: readonly RecordedScore[],
	holeIndex: number,
	startHoleIndex?: number,
): number | null {
	const order = playingOrder(holeCount, scores, startHoleIndex);
	return order[order.indexOf(holeIndex) + 1] ?? null;
}
