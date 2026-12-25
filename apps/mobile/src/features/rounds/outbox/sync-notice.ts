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
	/** How many holes wait, for a badge beside another notice. */
	holes?: number;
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
	const count = holes > 0 ? { holes } : {};
	if (!connected) {
		return {
			kind: "waiting",
			text: holes > 0 ? plural(locale, holes, t.waiting) : t.waitingOther,
			...count,
		};
	}
	return holes > 0
		? { kind: "sending", text: plural(locale, holes, t.sending), ...count }
		: null;
}
