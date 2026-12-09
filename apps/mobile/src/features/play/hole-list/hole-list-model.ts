import { distanceValue, holeLabel, type Units } from "@fairway/core/format";
import { hasFairway } from "@fairway/core/round";
import type { HoleAverage } from "@fairway/core/stats";
import { fmt } from "../../../i18n";
import type { Messages } from "../../../i18n/messages/en";

export interface ListHole {
	ref: string;
	par: number;
	strokeIndex: number;
	lengthMeters?: number;
}

interface HoleListSection {
	/** "Out · 1–9"; null when the round isn't split in nines. */
	title: string | null;
	/** Positions in the round's card, in playing order. */
	holeIndexes: number[];
}

/**
 * The round's holes in playing order. A full round splits where play moves from
 * one nine to the other, so a start on hole 10 lists In first, and a start on
 * hole 5 lists the rest of Out, then In, then Out's first holes.
 */
export function holeListSections(
	order: readonly number[],
	holes: readonly ListHole[],
	t: Messages,
): HoleListSection[] {
	if (holes.length !== 18) return [{ title: null, holeIndexes: [...order] }];
	const runs: number[][] = [];
	const isOut = (holeIndex: number) => holeIndex < 9;
	for (const holeIndex of order) {
		const run = runs.at(-1);
		if (run && isOut(run[0]) === isOut(holeIndex)) run.push(holeIndex);
		else runs.push([holeIndex]);
	}
	const label = (holeIndex: number) => holeLabel(holes[holeIndex].ref);
	return runs.map((run) => ({
		title: fmt(isOut(run[0]) ? t.play.holeList.out : t.play.holeList.in, {
			from: label(run[0]),
			to: label(run[run.length - 1]),
		}),
		holeIndexes: run,
	}));
}

const NONE = "–";

/** One hole's averages as written: "5,2", "50%", or "–" without a sample. */
export function averageValues(
	average: HoleAverage,
	decimal: (n: number) => string,
) {
	const percent = (share: number | null) =>
		share === null ? NONE : `${Math.round(share * 100)}%`;
	const number = (n: number | null) => (n === null ? NONE : decimal(n));
	return {
		strokes: number(average.strokes),
		fir: percent(average.firPct),
		gir: percent(average.girPct),
		putts: number(average.putts),
	};
}

/** The whole row in one VoiceOver sentence; what has no sample is left out. */
export function holeRowLabel({
	hole,
	average,
	current,
	units,
	decimal,
	t,
}: {
	hole: ListHole;
	average: HoleAverage | undefined;
	current: boolean;
	units: Units;
	decimal: (n: number) => string;
	t: Messages;
}): string {
	const copy = t.play.holeList;
	const sentences = [
		fmt(copy.rowLabel, {
			n: holeLabel(hole.ref),
			par: hole.par,
			si: hole.strokeIndex,
			length: hole.lengthMeters
				? fmt(copy.rowLength, {
						length: distanceValue(hole.lengthMeters, units),
						unitsLong: t.play.unitsLong[units],
					})
				: "",
		}),
	];
	if (average) {
		const { strokes, putts, firPct, girPct } = average;
		const percent = (share: number) => Math.round(share * 100);
		const stats = [
			strokes !== null && fmt(copy.rowStrokes, { avg: decimal(strokes) }),
			hasFairway(hole.par) &&
				firPct !== null &&
				fmt(copy.rowFw, { fw: percent(firPct) }),
			girPct !== null && fmt(copy.rowGir, { gir: percent(girPct) }),
			putts !== null && fmt(copy.rowPutts, { putts: decimal(putts) }),
		].filter(Boolean);
		if (stats.length > 0) sentences.push(`${stats.join(", ")}.`);
	}
	if (current) sentences.push(copy.rowCurrent);
	return sentences.join(" ");
}
