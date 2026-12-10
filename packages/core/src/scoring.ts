export interface HoleInfo {
	number: number;
	par: number;
	strokeIndex: number;
}

/**
 * WHS stroke allocation over `holeCount` holes: positive playing handicaps
 * receive strokes starting at stroke index 1; plus (negative) handicaps give
 * strokes back starting at the highest index.
 */
export function strokesReceived(
	strokeIndex: number,
	playingHandicap: number,
	holeCount: number,
): number {
	if (playingHandicap >= 0) {
		const base = Math.floor(playingHandicap / holeCount);
		const extra = strokeIndex <= playingHandicap % holeCount ? 1 : 0;
		return base + extra;
	}
	const plus = Math.abs(playingHandicap);
	const base = Math.floor(plus / holeCount);
	const extra = strokeIndex > holeCount - (plus % holeCount) ? 1 : 0;
	const total = base + extra;
	return total === 0 ? 0 : -total;
}

/**
 * Strokes received on each hole of a round. The card's stroke indexes are
 * ranked within the round's own holes, so a 9-hole loop allocates over 1–9
 * (a 9-hole playing handicap of 9 is a stroke on every hole, not on the
 * loop's holes that happen to have SI ≤ 9). Identity for a full 18.
 */
export function strokesPerHole(
	holes: ReadonlyArray<Pick<HoleInfo, "strokeIndex">>,
	playingHandicap: number,
): number[] {
	const order = holes
		.map((hole, i) => ({ si: hole.strokeIndex, i }))
		.sort((a, b) => a.si - b.si || a.i - b.i);
	const rank = new Array<number>(holes.length);
	order.forEach(({ i }, r) => {
		rank[i] = r + 1;
	});
	return rank.map((r) => strokesReceived(r, playingHandicap, holes.length));
}

/** null strokes = hole not played / picked up → 0 points. */
export function stablefordPoints(
	hole: Pick<HoleInfo, "par">,
	strokes: number | null,
	received: number,
): number {
	if (strokes === null) return 0;
	return Math.max(0, 2 + hole.par + received - strokes);
}

/** Stableford points for a round, strokes allocated over its own holes. */
export function stablefordTotal(
	holes: ReadonlyArray<Pick<HoleInfo, "par" | "strokeIndex">>,
	strokes: ReadonlyArray<number | null>,
	playingHandicap: number,
): number {
	const received = strokesPerHole(holes, playingHandicap);
	return holes.reduce(
		(total, hole, i) =>
			total + stablefordPoints(hole, strokes[i] ?? null, received[i]),
		0,
	);
}

export function totalStrokes(strokes: ReadonlyArray<number | null>): number {
	return strokes.reduce<number>((total, s) => total + (s ?? 0), 0);
}

export function vsPar(
	holes: ReadonlyArray<Pick<HoleInfo, "par">>,
	strokes: ReadonlyArray<number | null>,
): number {
	return holes.reduce((total, hole, i) => {
		const s = strokes[i];
		return s == null ? total : total + (s - hole.par);
	}, 0);
}

/**
 * "+3", "E", "−2" with a real minus sign. `decimals` fixes the precision so
 * rows of averages line up ("+1.0"); a value that rounds to zero reads "E".
 */
export function formatVsPar(diff: number, decimals?: number): string {
	const magnitude =
		decimals === undefined
			? String(Math.abs(diff))
			: Math.abs(diff).toFixed(decimals);
	if (Number(magnitude) === 0) return "E";
	return `${diff > 0 ? "+" : "−"}${magnitude}`;
}

export type ScoreMark = "eagle" | "birdie" | "par" | "bogey" | "double";

export function markForToPar(toPar: number): ScoreMark {
	if (toPar <= -2) return "eagle";
	if (toPar === -1) return "birdie";
	if (toPar === 0) return "par";
	if (toPar === 1) return "bogey";
	return "double";
}

/** The colour steps of a scorecard cell: every mark, and a triple on its own. */
export type FillStep = ScoreMark | "triple";

/** An albatross fills as an eagle; three over par or worse as a triple. */
export function fillStep(toPar: number): FillStep {
	return toPar >= 3 ? "triple" : markForToPar(toPar);
}

/**
 * Result buckets for a recap or a scoring distribution. They count an albatross
 * apart from an eagle, and a triple as a double; the scorecard's colours
 * (`FillStep`) do the opposite.
 */
export const RESULT_BUCKETS = [
	"albatross",
	"eagle",
	"birdie",
	"par",
	"bogey",
	"double",
] as const;

export type ResultBucket = (typeof RESULT_BUCKETS)[number];

export function resultBucket(toPar: number): ResultBucket {
	if (toPar <= -3) return "albatross";
	if (toPar === -2) return "eagle";
	return markForToPar(toPar);
}

/** Zero counts for every result bucket. */
export function emptyBuckets(): Record<ResultBucket, number> {
	return { albatross: 0, eagle: 0, birdie: 0, par: 0, bogey: 0, double: 0 };
}

const NINE = 9;

/** The holes of each nine: Out and In, or a single range up to nine holes. */
export function nineRanges(holeCount: number): { from: number; to: number }[] {
	return holeCount > NINE
		? [
				{ from: 0, to: NINE },
				{ from: NINE, to: holeCount },
			]
		: [{ from: 0, to: holeCount }];
}

/** Stroke total per nine. Nulls count 0. */
export function nineTotals(strokes: ReadonlyArray<number | null>): number[] {
	return nineRanges(strokes.length).map(({ from, to }) =>
		totalStrokes(strokes.slice(from, to)),
	);
}
