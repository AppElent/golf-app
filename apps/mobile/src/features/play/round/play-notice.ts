/** The one notice in the hole title. Pure. */
import { fmt } from "../../../i18n/core";
import type { Messages } from "../../../i18n/messages/en";
import type { SyncNotice } from "../../rounds/outbox/sync-notice";
import type { PlayStatus } from "./play-model";

export interface PlayNotice {
	kind: PlayStatus["kind"] | SyncNotice["kind"] | "game";
	text: string;
	/** In full, for VoiceOver. */
	spoken: string;
	/**
	 * Holes waiting for signal while a GPS notice holds the line (APP-2163):
	 * a cloud and the count after it, whole, so neither is lost.
	 */
	sync?: { kind: "waiting" | "sending"; holes: number };
}

/**
 * What the numbers are worth comes before where the game stands, and writes
 * waiting for signal (APP-1244) come between. A GPS notice keeps the line and
 * the waiting holes' count rides beside it (APP-2163). None in a simulation:
 * its banner stands there.
 */
export function playNotice(
	{
		status,
		standing,
		simulated,
		sync = null,
	}: {
		status: PlayStatus | null;
		standing: string | null;
		simulated: boolean;
		sync?: SyncNotice | null;
	},
	t: Messages["play"],
): PlayNotice | null {
	if (simulated) return null;
	if (sync && (!status || status.kind === "offline")) {
		return { kind: sync.kind, text: sync.text, spoken: sync.text };
	}
	if (!status) {
		return standing ? { kind: "game", text: standing, spoken: standing } : null;
	}
	const notice = statusNotice(status, t);
	if (sync?.holes && sync.kind !== "synced") {
		return {
			...notice,
			spoken: `${notice.spoken}. ${sync.text}.`,
			sync: { kind: sync.kind, holes: sync.holes },
		};
	}
	return notice;
}

function statusNotice(status: PlayStatus, t: Messages["play"]): PlayNotice {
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
