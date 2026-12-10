import type { DifferentialPoint } from "@fairway/core/handicap";

export const PLOT_HEIGHT = 132;
/** Above the top tick and below the bottom one. */
const PLOT_PAD = 8;
const MAX_BAND = 18;
/** The line of a single index: no second value to draw it to. */
const LONE_LINE = 28;
/** The scale never zooms in further than this, or noise looks like a trend. */
const MIN_SPAN = 10;
const TICK_STEPS = [5, 10, 20, 50];

/** Ticks at multiples of `step` around all values, low to high. */
function ticksBy(step: number, values: readonly number[]): number[] {
	const low = Math.floor(Math.min(...values) / step) * step;
	const high = Math.max(
		Math.ceil(Math.max(...values) / step) * step,
		low + MIN_SPAN,
	);
	const count = Math.round((high - low) / step);
	return Array.from({ length: count + 1 }, (_, i) => low + i * step);
}

/**
 * Ticks at multiples of 5, or of a coarser step when their labels, `minGap`
 * apart, would not fit: a very wide range, or very large text.
 */
export function scaleTicks(
	values: readonly number[],
	minGap: number,
): number[] {
	const fits = (ticks: number[]) =>
		(PLOT_HEIGHT - PLOT_PAD * 2) / (ticks.length - 1) >= minGap;
	const options = TICK_STEPS.map((step) => ticksBy(step, values));
	return options.find(fits) ?? options[options.length - 1];
}

/** A tick as a golfer reads it: a plus handicap below zero. */
export const tickLabel = (tick: number) =>
	tick < 0 ? `+${-tick}` : String(Math.abs(tick));

export interface TrendPlot {
	ticks: { value: number; y: number }[];
	points: { x: number; y: number }[];
	/** The index line as an SVG path; null when no point has an index. */
	line: string | null;
	/** The selection band behind a point. */
	bandWidth: number;
}

/**
 * Where everything goes in a plot `width` wide (without the tick gutter): one
 * equal slot per round, oldest left, low differentials at the top.
 */
export function trendPlot(
	points: readonly Pick<DifferentialPoint<unknown>, "differential" | "index">[],
	width: number,
	minTickGap: number,
): TrendPlot {
	const values = points.flatMap((p) =>
		p.index === null ? [p.differential] : [p.differential, p.index],
	);
	const ticks = scaleTicks(values, minTickGap);
	const low = ticks[0];
	const span = ticks[ticks.length - 1] - low;
	const y = (value: number) =>
		PLOT_PAD + (PLOT_HEIGHT - PLOT_PAD * 2) * ((value - low) / span);
	const slot = width / points.length;
	const x = (i: number) => slot * (i + 0.5);

	const line = points.flatMap((p, i) =>
		p.index === null ? [] : [{ x: x(i), y: y(p.index) }],
	);
	const [first] = line;
	const path =
		line.length === 1
			? `M${first.x - LONE_LINE / 2} ${first.y}h${LONE_LINE}`
			: line.map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`).join("");
	return {
		ticks: ticks.map((value) => ({ value, y: y(value) })),
		points: points.map((p, i) => ({ x: x(i), y: y(p.differential) })),
		line: path || null,
		bandWidth: Math.min(slot, MAX_BAND),
	};
}

/** The round whose slot holds `x`; beyond the plot, the one at that end. */
export function slotAt(x: number, width: number, count: number): number {
	return Math.min(count - 1, Math.max(0, Math.floor((x / width) * count)));
}

/** The round a golfer picked, for as long as the chart shows the same rounds. */
export interface TrendSelection {
	rounds: string;
	index: number;
}

/** Identifies the rounds in the chart, oldest first. */
export const roundsKey = (points: readonly { round: { _id: string } }[]) =>
	points.map((p) => p.round._id).join();

/** The selected slot: the latest round until one is picked. */
export function selectedIndex(
	points: readonly { round: { _id: string } }[],
	selection: TrendSelection | null,
): number {
	return selection?.rounds === roundsKey(points)
		? selection.index
		: points.length - 1;
}
