/**
 * What the outbox tells the player (APP-1244): holes waiting without signal,
 * sending once it is back, and "Synced" when it has drained. Pure.
 */
import { plural } from "../../../i18n/core";
import type { Messages } from "../../../i18n/messages/en";
import { type OutboxEntry, waitingHoles } from "./outbox-model";

export type SyncNotice = {
	kind: "waiting" | "sending" | "synced";
	text: string;
	/** Just the waiting holes ("3 holes"), for beside another notice. */
	short?: string;
};

export function syncNotice(
	{
		entries,
		connected,
		synced,
	}: {
		entries: readonly OutboxEntry[];
		connected: boolean;
		synced: boolean;
	},
	t: Messages["outbox"],
	locale: string,
): SyncNotice | null {
	if (entries.length === 0) {
		return synced ? { kind: "synced", text: t.synced } : null;
	}
	const holes = waitingHoles(entries);
	const short = holes > 0 ? { short: plural(locale, holes, t.count) } : {};
	if (!connected) {
		return {
			kind: "waiting",
			text: holes > 0 ? plural(locale, holes, t.waiting) : t.waitingOther,
			...short,
		};
	}
	return holes > 0
		? { kind: "sending", text: plural(locale, holes, t.sending), ...short }
		: null;
}
