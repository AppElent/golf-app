/** The one notice in the hole title. Pure. */
import { fmt } from "../../../i18n/core";
import type { Messages } from "../../../i18n/messages/en";
import type { PlayStatus } from "./play-model";

export interface PlayNotice {
	kind: PlayStatus["kind"] | "game";
	text: string;
	/** In full, for VoiceOver. */
	spoken: string;
}

/**
 * What the numbers are worth comes before where the game stands. None in a
 * simulation: its banner stands there.
 */
export function playNotice(
	{
		status,
		standing,
		simulated,
	}: { status: PlayStatus | null; standing: string | null; simulated: boolean },
	t: Messages["play"],
): PlayNotice | null {
	if (simulated) return null;
	if (!status) {
		return standing ? { kind: "game", text: standing, spoken: standing } : null;
	}
	if (status.kind === "weak") {
		const text = fmt(t.gpsWeak, { m: status.meters });
		return { kind: "weak", text, spoken: text };
	}
	const { kind } = status;
	return {
		kind,
		text: t.notice[kind],
		spoken: kind === "offline" ? t.offlineBanner : t[kind],
	};
}
