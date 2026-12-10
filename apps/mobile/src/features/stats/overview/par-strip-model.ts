import type { ParTypeAverage } from "@fairway/core/par-stats";

export interface ParStripRow {
	par: number;
	holes: number;
	/** Average strokes and their difference to par; null without holes. */
	average: number | null;
	diff: number | null;
	/** The bar's share of its half of the track, 0 when the row reads "0,0". */
	bar: number;
}

/**
 * The per-par rows on one scale around par: `max` strokes to either side, the
 * largest difference rounded up, at least 1. Null when no par type has holes.
 */
export function parStrip(
	types: readonly ParTypeAverage[],
): { rows: ParStripRow[]; max: number } | null {
	const diffs = types.map((p) =>
		p.average === null ? null : p.average - p.par,
	);
	const known = diffs.filter((d): d is number => d !== null);
	if (known.length === 0) return null;
	const max = Math.max(1, Math.ceil(Math.max(...known.map(Math.abs))));
	return {
		max,
		rows: types.map(({ par, holes, average }, i) => {
			const diff = diffs[i];
			const onPar = diff === null || Number(Math.abs(diff).toFixed(1)) === 0;
			return {
				par,
				holes,
				average,
				diff,
				bar: onPar ? 0 : Math.abs(diff) / max,
			};
		}),
	};
}
