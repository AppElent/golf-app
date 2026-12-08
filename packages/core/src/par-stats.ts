import { emptyBuckets, type ResultBucket, resultBucket } from "./scoring";

export interface HoleResult {
	par: number;
	strokes: number | null;
}

export interface ParTypeAverage {
	par: 3 | 4 | 5;
	/** Average strokes on holes of this par, null without data. */
	average: number | null;
	holes: number;
}

/** Scoring average per par type (par 3s, 4s, 5s), NR holes excluded. */
export function parTypeAverages(
	results: ReadonlyArray<HoleResult>,
): ParTypeAverage[] {
	return ([3, 4, 5] as const).map((par) => {
		const strokes = results
			.filter((r) => r.par === par && r.strokes !== null)
			.map((r) => r.strokes as number);
		return {
			par,
			average:
				strokes.length > 0
					? Math.round(
							(strokes.reduce((t, s) => t + s, 0) / strokes.length) * 100,
						) / 100
					: null,
			holes: strokes.length,
		};
	});
}

/** Count of results per score-to-par bucket, for a scoring distribution. */
export function scoringDistribution(
	results: ReadonlyArray<HoleResult>,
): Record<ResultBucket, number> {
	const counts = emptyBuckets();
	for (const r of results) {
		if (r.par === 0 || r.strokes === null) continue;
		counts[resultBucket(r.strokes - r.par)] += 1;
	}
	return counts;
}
