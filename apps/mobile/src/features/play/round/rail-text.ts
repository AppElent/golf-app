/** What a row of the rail says, on screen and spoken. Pure. */
import { distanceValue, type Units } from "@fairway/core/format";
import type { RailTarget } from "@fairway/core/hole-view";
import { fmt } from "../../../i18n/core";
import type { Messages } from "../../../i18n/messages/en";

/** Heights of the rail at the default text size, rounded up. */
const FIXED_ROWS = 240;
const HAZARD_ROW = 72;
const MAX_HAZARDS = 4;
/** The rail's text grows no further than this (`hudTextCap`). */
const MAX_TEXT_SCALE = 1.25;

/** How many hazards fit under the green's rows and the dogleg's. */
export function railHazardLimit(height: number, fontScale: number): number {
	const scale = Math.max(1, Math.min(MAX_TEXT_SCALE, fontScale));
	const fit = Math.floor((height / scale - FIXED_ROWS) / HAZARD_ROW);
	return Math.max(0, Math.min(MAX_HAZARDS, fit));
}

/** "Bunker R"; nothing after it for water across the line. */
function hazardName(
	kind: "water" | "bunker",
	side: RailTarget["side"],
	sides: { left: string; right: string },
	t: Messages["play"],
): string {
	return side === "left" || side === "right"
		? fmt(t.railHazard, { kind: t[kind], side: sides[side] })
		: t[kind];
}

export function railRowText(
	{ kind, meters, carry, side }: RailTarget,
	units: Units,
	selected: boolean,
	t: Messages["play"],
): { label: string; carry: string | null; spoken: string } {
	const hazard = kind === "water" || kind === "bunker";
	const label = hazard
		? hazardName(kind, side, t.sideShort, t)
		: kind === "dogleg"
			? t.railDogleg
			: t[kind];
	const name = hazard
		? hazardName(kind, side, { left: t.sideLeft, right: t.sideRight }, t)
		: kind === "center"
			? t.railCenterLabel
			: label;
	const shownCarry =
		carry === undefined
			? null
			: fmt(t.railCarry, { n: distanceValue(carry, units) });
	return {
		label,
		carry: shownCarry,
		spoken: fmt(selected ? t.railRowHere : t.railRowMove, {
			name,
			n: distanceValue(meters, units),
			unitsLong: t.unitsLong[units],
			carry: shownCarry ? `, ${shownCarry}` : "",
		}),
	};
}
