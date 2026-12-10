/** How the rail fits every target in the room it has. Pure. */
import type { RailTarget } from "@fairway/core/hole-view";
import type { type as typeRamp } from "../../../theme";

type Variant = keyof typeof typeRamp;
interface TextForm {
	variant: Variant;
	lineHeight: number;
}

/** One size of the rail's rows, at the default text size. */
export interface RailForm {
	label: TextForm;
	number: TextForm;
	/** The green's middle. */
	big: TextForm;
	/** On a line of its own ("carry 421"), or after the number ("412–421"). */
	carry: TextForm & { ownLine: boolean };
	/** Heights of a row: a plain one, the green's middle, a hazard. */
	row: number;
	middle: number;
	hazard: number;
}

const NORMAL: RailForm = {
	label: { variant: "railLabel", lineHeight: 13 },
	number: { variant: "titleSm", lineHeight: 26 },
	big: { variant: "metric", lineHeight: 33 },
	carry: { variant: "caption", lineHeight: 14.5, ownLine: true },
	row: 51,
	middle: 59,
	hazard: 66,
};
const COMPACT: RailForm = {
	label: { variant: "railLabel", lineHeight: 13 },
	number: { variant: "railCompact", lineHeight: 21 },
	big: { variant: "railCompactBig", lineHeight: 29 },
	carry: { variant: "railLabel", lineHeight: 21, ownLine: false },
	row: 44,
	middle: 52,
	hazard: 44,
};
const TIGHT: RailForm = {
	label: { variant: "railTightLabel", lineHeight: 12 },
	number: { variant: "railTight", lineHeight: 20 },
	big: { variant: "titleSm", lineHeight: 26 },
	carry: { variant: "railLabel", lineHeight: 20, ownLine: false },
	row: 36,
	middle: 42,
	hazard: 36,
};

/** Around the rows, and between them. */
export const RAIL_PADDING = 4;
export const RAIL_GAP = 2;
/** The rail's text grows no further than this. */
const MAX_SCALE = 1.25;
/** Larger text only: what the merged rows try before they get tight. */
const SMALLER_SCALES = [1.12, 1];
/** Hazards of one kind on one side, at most this far apart, can share a row. */
const MERGE_M = 15;

/** A target, or `count` neighbouring hazards as one. */
export type RailRow = RailTarget & { count: number };

/** Neighbouring hazards in one row: the nearest start and furthest carry. */
export function mergeNeighbours(rows: readonly RailTarget[]): RailRow[] {
	const merged: RailRow[] = [];
	for (const row of [...rows].reverse()) {
		const last = merged.findLast(
			(m) =>
				m.carry !== undefined && m.kind === row.kind && m.side === row.side,
		);
		if (
			row.carry !== undefined &&
			last?.carry !== undefined &&
			row.meters <= last.carry + MERGE_M
		) {
			last.carry = Math.max(last.carry, row.carry);
			last.count += 1;
		} else {
			merged.push({ ...row, count: 1 });
		}
	}
	return merged.reverse();
}

export const railRowHeight = (
	{ kind, carry }: RailTarget,
	form: RailForm,
	scale: number,
) =>
	scale *
	(kind === "center"
		? form.middle
		: carry === undefined
			? form.row
			: form.hazard);

export interface RailLayout {
	rows: RailRow[];
	form: RailForm;
	/** Of the text and the rows; never below 1. */
	scale: number;
	/** Even the smallest form does not fit. */
	scrolls: boolean;
}

/**
 * The first form in which every row fits in `room` points: more compact rows
 * before merged ones, smaller text after that. Scrolling is the last resort.
 */
export function railLayout(
	targets: readonly RailTarget[],
	room: number,
	fontScale: number,
): RailLayout {
	const scale = Math.max(1, Math.min(MAX_SCALE, fontScale));
	const rows = targets.map((target) => ({ ...target, count: 1 }));
	const merged = mergeNeighbours(targets);
	const last = { rows: merged, form: TIGHT, scale: 1 };
	const steps = [
		{ rows, form: NORMAL, scale },
		{ rows, form: COMPACT, scale },
		...[scale, ...SMALLER_SCALES.filter((smaller) => smaller < scale)].map(
			(size) => ({ rows: merged, form: COMPACT, scale: size }),
		),
		last,
	];
	const fits = steps.find(
		(step) =>
			step.rows.reduce(
				(sum, row) => sum + railRowHeight(row, step.form, step.scale),
				2 * RAIL_PADDING + RAIL_GAP * (step.rows.length - 1),
			) <= room,
	);
	return fits ? { ...fits, scrolls: false } : { ...last, scrolls: true };
}
