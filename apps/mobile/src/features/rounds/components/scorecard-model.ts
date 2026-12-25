import {
	countedStrokes,
	type HoleScore,
	hasFairway,
	hasResult,
	OWNER_INDEX,
	playingOrder,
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
	/** The running to-par after this hole, in playing order; null while it has no score. */
	toPar: number | null;
	/** This hole alone against par; null while it has no score. */
	vsPar: number | null;
	/**
	 * Picked up: "–" in the to-par, putts, bunker and penalty rows, counted in
	 * none of their totals. The tee shot and green still count, as they do in
	 * the round's own stats (`ownerRoundStats`).
	 */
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
 * fairway, green, bunker and penalties. Cells stay in card order; the running
 * to-par adds up in playing order, so a start on hole 10 runs 10 to 18 and then
 * 1 to 9. A picked-up hole keeps the running to-par where it was. A hole
 * without a result (never played, or its strokes cleared) shows nothing.
 */
export function cardStats(
	holes: readonly CardHole[],
	scores: readonly HoleScore[],
	playerIndex: number,
	startHoleIndex?: number,
): CardStats {
	const cells = holes.map((hole, holeIndex): CardStatCell => {
		const s = scoreAt(scores, holeIndex, playerIndex);
		if (!hasResult(s)) return EMPTY_STAT_CELL;
		const nr = s?.nr ?? false;
		const strokes = countedStrokes(s);
		return {
			toPar: null,
			vsPar: strokes === null ? null : strokes - hole.par,
			nr,
			putts: nr ? null : (s?.putts ?? null),
			fairway:
				!hasFairway(hole.par) || s?.fir === undefined
					? null
					: s.fir
						? "hit"
						: (s.firMiss ?? "miss"),
			green: s?.gir ?? null,
			bunker: !nr && s?.bunker === true,
			penalties: nr ? 0 : (s?.penalties ?? 0),
		};
	});
	let running = 0;
	for (const holeIndex of playingOrder(holes.length, scores, startHoleIndex)) {
		const cell = cells[holeIndex];
		if (cell.vsPar === null) continue;
		running += cell.vsPar;
		cells[holeIndex] = { ...cell, toPar: running };
	}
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

const EMPTY_STAT_CELL: CardStatCell = {
	toPar: null,
	vsPar: null,
	nr: false,
	putts: null,
	fairway: null,
	green: null,
	bunker: false,
	penalties: 0,
};

/** A side has stats when any stat row has something in it. */
export const hasCardStats = ({ rows }: CardStats): boolean =>
	Object.values(rows).some(Boolean);

/** Out, In or Total of the stat rows over holes `from` up to `to`. */
export function statTotals(
	{ cells }: CardStats,
	from: number,
	to: number,
): CardStatTotals {
	const range = cells.slice(from, to);
	const sum = (values: number[]) =>
		values.length > 0 ? values.reduce((a, b) => a + b, 0) : null;
	const percent = (made: number, of: number) =>
		of > 0 ? Math.round((made / of) * 100) : null;
	const fairways = range.filter((c) => c.fairway !== null);
	const greens = range.filter((c) => c.green !== null);
	const played = range.filter((c) => c.vsPar !== null);
	return {
		// The range's own to-par, whichever hole the round started on.
		toPar: sum(played.map((c) => c.vsPar ?? 0)),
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

/**
 * The stat rows a scorecard shows per side: the owner's side (the owner's
 * team in a scramble) once it has a score, another side only when it has
 * stats of its own.
 */
export function cardStatsBySide(
	holes: readonly CardHole[],
	scores: readonly HoleScore[],
	rows: readonly CardPlayerRow[],
	startHoleIndex?: number,
): (CardStats | null)[] {
	return rows.map((row, side) => {
		const stats = cardStats(holes, scores, side, startHoleIndex);
		return (side === OWNER_INDEX && row.scored > 0) || hasCardStats(stats)
			? stats
			: null;
	});
}
