import {
	countedStrokes,
	type HoleScore,
	hasFairway,
	hasResult,
	OWNER_INDEX,
	scoreAt,
} from "@fairway/core/round";
import {
	type FillStep,
	fillStep,
	formatVsPar,
	nineTotals,
	stablefordPoints,
	totalStrokes,
	vsPar,
} from "@fairway/core/scoring";

export interface CardHole {
	/** Hole number on the course card (10, or "(1)" on a par-3 loop). */
	ref: string;
	par: number;
	strokeIndex: number;
}

interface CardCell {
	strokes: number | null;
	/** The result's colour step; null without a score. */
	step: FillStep | null;
	nr: boolean;
	/** No result on a hole another side does have one on. */
	missing: boolean;
}

export interface CardPlayerRow {
	cells: CardCell[];
	/** Out / In for 18 holes, one total for 9; 0 without a score in it. */
	nines: number[];
	total: number;
	/** "+3", "E", "−1" over the holes scored so far; null when none are. */
	toPar: string | null;
	points: number;
	scored: number;
}

export function cardRows(
	holes: readonly CardHole[],
	scores: readonly HoleScore[],
	/** Handicap strokes per side and hole. */
	received: readonly (readonly number[])[],
): CardPlayerRow[] {
	const played = new Set(
		scores.filter(hasResult).map(({ holeIndex }) => holeIndex),
	);
	return received.map((sideReceived, playerIndex) => {
		const cells = holes.map((hole, holeIndex): CardCell => {
			const s = scoreAt(scores, holeIndex, playerIndex);
			const strokes = countedStrokes(s);
			return {
				strokes,
				step: strokes === null ? null : fillStep(strokes - hole.par),
				nr: s?.nr ?? false,
				missing: played.has(holeIndex) && !hasResult(s),
			};
		});
		const strokes = cells.map((c) => c.strokes);
		const scored = cells.filter((c) => c.strokes !== null).length;
		const points = holes.reduce(
			(sum, hole, i) =>
				sum + stablefordPoints(hole, strokes[i], sideReceived[i]),
			0,
		);
		return {
			cells,
			nines: nineTotals(strokes),
			total: totalStrokes(strokes),
			toPar: scored > 0 ? formatVsPar(vsPar(holes, strokes)) : null,
			points,
			scored,
		};
	});
}

/** Where the tee shot went on a hole with a fairway; a miss without a side is "miss". */
export type CardFairway = "hit" | "left" | "right" | "miss";

interface CardStatCell {
	/** The running to-par after this hole; null while it has no score. */
	toPar: number | null;
	/** Picked up: "–" in every stat row, counted in no total. */
	nr: boolean;
	putts: number | null;
	/** Null on a par 3 and when the tee shot was not recorded. */
	fairway: CardFairway | null;
	green: boolean | null;
	bunker: boolean;
	penalties: number;
}

/** Which stat rows a side has anything in; the others are left out. */
export interface CardStatRows {
	putts: boolean;
	fairway: boolean;
	green: boolean;
	bunker: boolean;
	penalties: boolean;
}

export interface CardStats {
	cells: CardStatCell[];
	rows: CardStatRows;
}

export interface CardStatTotals {
	toPar: number | null;
	putts: number | null;
	/** Whole percent of fairways hit, over par 4s and 5s with a recorded tee shot. */
	fairway: number | null;
	green: number | null;
	bunker: number | null;
	penalties: number | null;
}

/**
 * The stat rows under one side's scores: a running to-par, then putts,
 * fairway, green, bunker and penalties. Holes run in the order of `holes`, so a
 * back-nine start runs from its first hole. A picked-up hole keeps the running
 * to-par where it was.
 */
export function cardStats(
	holes: readonly CardHole[],
	scores: readonly HoleScore[],
	playerIndex: number,
): CardStats {
	let running = 0;
	const cells = holes.map((hole, holeIndex): CardStatCell => {
		const s = scoreAt(scores, holeIndex, playerIndex);
		const nr = s?.nr ?? false;
		const strokes = countedStrokes(s);
		if (strokes !== null) running += strokes - hole.par;
		return {
			toPar: strokes === null ? null : running,
			nr,
			putts: nr ? null : (s?.putts ?? null),
			fairway:
				nr || !hasFairway(hole.par) || s?.fir === undefined
					? null
					: s.fir
						? "hit"
						: (s.firMiss ?? "miss"),
			green: nr ? null : (s?.gir ?? null),
			bunker: !nr && s?.bunker === true,
			penalties: nr ? 0 : (s?.penalties ?? 0),
		};
	});
	return {
		cells,
		rows: {
			putts: cells.some((c) => c.putts !== null),
			fairway: cells.some((c) => c.fairway !== null),
			green: cells.some((c) => c.green !== null),
			bunker: cells.some((c) => c.bunker),
			penalties: cells.some((c) => c.penalties > 0),
		},
	};
}

/** A side has stats when any stat row has something in it. */
export const hasCardStats = ({ rows }: CardStats): boolean =>
	Object.values(rows).some(Boolean);

/** Out, In or Total of the stat rows over holes `from` up to `to`. */
export function statTotals(
	{ cells }: CardStats,
	holes: readonly CardHole[],
	from: number,
	to: number,
): CardStatTotals {
	const range = cells.slice(from, to);
	const scored = range
		.map((c, i) => ({ c, par: holes[from + i].par }))
		.filter(({ c }) => c.toPar !== null);
	const sum = (values: number[]) =>
		values.length > 0 ? values.reduce((a, b) => a + b, 0) : null;
	const percent = (made: number, of: number) =>
		of > 0 ? Math.round((made / of) * 100) : null;
	const fairways = range.filter((c) => c.fairway !== null);
	const greens = range.filter((c) => c.green !== null);
	const played = range.filter((c) => c.toPar !== null && !c.nr);
	// A nine's own to-par: the running value at its end less the one before it.
	const before = from > 0 ? lastToPar(cells.slice(0, from)) : 0;
	const after = lastToPar(range);
	return {
		toPar: scored.length > 0 && after !== null ? after - (before ?? 0) : null,
		putts: sum(range.flatMap((c) => (c.putts === null ? [] : [c.putts]))),
		fairway: percent(
			fairways.filter((c) => c.fairway === "hit").length,
			fairways.length,
		),
		green: percent(greens.filter((c) => c.green).length, greens.length),
		bunker: played.length > 0 ? range.filter((c) => c.bunker).length : null,
		penalties:
			played.length > 0 ? range.reduce((n, c) => n + c.penalties, 0) : null,
	};
}

function lastToPar(cells: readonly CardStatCell[]): number | null {
	for (let i = cells.length - 1; i >= 0; i--) {
		const { toPar } = cells[i];
		if (toPar !== null) return toPar;
	}
	return null;
}

/**
 * The stat rows a scorecard shows per side: the owner's side (the owner's
 * team in a scramble) once it has a score, another side only when it has
 * stats of its own.
 */
export function cardStatsBySide(
	holes: readonly CardHole[],
	scores: readonly HoleScore[],
	rows: readonly CardPlayerRow[],
): (CardStats | null)[] {
	return rows.map((row, side) => {
		const stats = cardStats(holes, scores, side);
		return (side === OWNER_INDEX && row.scored > 0) || hasCardStats(stats)
			? stats
			: null;
	});
}
