import { distanceValue, type Units } from "@fairway/core/format";
import type { HazardInPlay } from "@fairway/core/hole-view";
import { fmt } from "../../../i18n/core";
import type { Messages } from "../../../i18n/messages/en";

/**
 * A hazard row on the Play map: short on screen ("Water L · 208 / 225 over"),
 * in full words for VoiceOver ("Water left, 208 m to reach, 225 m to carry").
 */
export function hazardText(
	hazard: Pick<HazardInPlay, "kind" | "side" | "reach" | "carry">,
	units: Units,
	copy: Messages["play"],
): { shown: string; spoken: string } {
	const reach = distanceValue(hazard.reach, units);
	const carry = distanceValue(hazard.carry, units);
	const kind = hazard.kind === "water" ? copy.water : copy.bunker;
	const side = {
		left: copy.sideLeft,
		right: copy.sideRight,
		center: copy.sideCenter,
	}[hazard.side];
	return {
		shown: fmt(copy.hazardRowShort, {
			kind,
			side: copy.sideShort[hazard.side],
			reach,
			carry,
		}),
		spoken: fmt(copy.hazardRow, { kind, side, reach, carry, units }),
	};
}
