import {
	LEAK_CATEGORIES,
	type LeakCategory,
	type TrendPoint,
} from "@fairway/core/leak";
import { plural } from "../../../i18n/core";
import type { Messages } from "../../../i18n/messages/en";

type LeakCopy = Messages["leak"];

export const isLeakCategory = (value: unknown): value is LeakCategory =>
	(LEAK_CATEGORIES as readonly unknown[]).includes(value);

/** "3 drie-putts", "1 strafslag", "2 × links". */
export function leakCount(
	locale: string,
	copy: LeakCopy,
	category: LeakCategory,
	count: number,
): string {
	return plural(locale, count, copy.counts[category]);
}

/**
 * A gap in strokes with its sign and a true minus: "+1,6", "−0,1". Zero has
 * no sign.
 */
export function signedStrokes(
	gap: number,
	decimal: (n: number) => string,
): string {
	const text = decimal(Math.abs(gap));
	if (Number(Math.abs(gap).toFixed(1)) === 0) return text;
	return `${gap > 0 ? "+" : "−"}${text}`;
}

/**
 * The two bars on the leak card share one scale: the larger value fills 80%
 * of the track, so neither bar ever looks full.
 */
export function barWidths(rate: number, baseline: number): [number, number] {
	const max = Math.max(rate, baseline);
	if (max <= 0) return [0, 0];
	return [(rate / max) * 0.8, (baseline / max) * 0.8];
}

/**
 * The chart's top value: the highest bar or reference line, with headroom so
 * the tallest bar never touches the top. 1 when everything is zero.
 */
export function chartMax(
	points: readonly TrendPoint[],
	lines: readonly number[],
): number {
	const max = Math.max(...points.map((p) => p.rate ?? 0), ...lines);
	return max > 0 ? max * 1.1 : 1;
}
