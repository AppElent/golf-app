import {
	countedStrokes,
	type HoleScore,
	hasResult,
	scoreAt,
} from "@fairway/core/round";
import {
	formatVsPar,
	nineTotals,
	type ResultBucket,
	resultBucket,
	type ScoreMark,
	scoreMark,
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
	mark: ScoreMark | null;
	/** Finer than the mark (an albatross draws as an eagle): picks its colour. */
	result: ResultBucket | null;
	nr: boolean;
	/** No result on a hole another side does have one on. */
	missing: boolean;
}

export interface CardPlayerRow {
	cells: CardCell[];
	/** Out / In for 18 holes, one total for 9. */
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
				mark: scoreMark(hole.par, strokes),
				result: strokes === null ? null : resultBucket(strokes - hole.par),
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
