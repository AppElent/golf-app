/** What a row of the rail says, on screen and spoken. Pure. */
import { distanceValue, type Units } from "@fairway/core/format";
import { fmt } from "../../../i18n/core";
import type { Messages } from "../../../i18n/messages/en";
import type { RailRow } from "./rail-layout";

/** "Bunker R"; nothing after it for water across the line. */
function hazardName(
	kind: "water" | "bunker" | "bunkers",
	side: RailRow["side"],
	sides: { left: string; right: string },
	t: Messages["play"],
): string {
	return side === "left" || side === "right"
		? fmt(t.railHazard, { kind: t[kind], side: sides[side] })
		: t[kind];
}

export function railRowText(
	{ kind, meters, carry, side, count }: RailRow,
	units: Units,
	selected: boolean,
	t: Messages["play"],
): {
	label: string;
	number: string;
	/** Just its number: the rail has two ways to show it. */
	carry: string | null;
	spoken: string;
} {
	const hazard =
		kind === "bunker" && count > 1
			? "bunkers"
			: kind === "water" || kind === "bunker"
				? kind
				: null;
	const label = hazard
		? hazardName(hazard, side, t.sideShort, t)
		: kind === "dogleg"
			? t.railDogleg
			: t[kind];
	const name = hazard
		? hazardName(hazard, side, { left: t.sideLeft, right: t.sideRight }, t)
		: kind === "center"
			? t.railCenterLabel
			: label;
	const number = distanceValue(meters, units);
	const over = carry === undefined ? null : distanceValue(carry, units);
	return {
		label,
		number,
		carry: over,
		spoken: fmt(selected ? t.railRowHere : t.railRowMove, {
			name,
			n: number,
			unitsLong: t.unitsLong[units],
			carry: over === null ? "" : `, ${fmt(t.railCarry, { n: over })}`,
		}),
	};
}
