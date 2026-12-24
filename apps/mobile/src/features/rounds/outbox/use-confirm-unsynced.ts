/**
 * Before sign-out (APP-1244): writes still in the outbox exist only on this
 * phone, so the golfer chooses to discard them. True when nothing waits or
 * they chose to; the outbox is then empty.
 */
import { plural, useI18n } from "../../../i18n";
import { useConfirm } from "../../../ui/confirm-dialog";
import { useOptionalOutbox } from "./outbox-context";
import { waitingHoles } from "./outbox-model";
import { clearOutbox } from "./outbox-store";

export function useConfirmUnsynced() {
	const { t, locale } = useI18n();
	const confirm = useConfirm();
	const outbox = useOptionalOutbox();

	return async function confirmUnsynced(): Promise<boolean> {
		if (!outbox || outbox.entries.length === 0) return true;
		const holes = waitingHoles(outbox.entries);
		const ok = await confirm({
			title:
				holes > 0
					? plural(locale, holes, t.outbox.signOutTitle)
					: t.outbox.signOutOtherTitle,
			message: t.outbox.signOutBody,
			confirmLabel:
				holes > 0
					? plural(locale, holes, t.outbox.discard)
					: t.outbox.discardOther,
			destructive: true,
		});
		if (ok) clearOutbox(outbox.account);
		return ok;
	};
}
