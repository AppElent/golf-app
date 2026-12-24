/**
 * Before sign-out (APP-1244): writes still in the outbox exist only on this
 * phone, so the golfer chooses to discard them. Null when they kept them;
 * otherwise `discard`, to call once sign-out succeeded: a sign-out that
 * fails (no signal, the usual case here) keeps them.
 */
import { plural, useI18n } from "../../../i18n";
import { useConfirm } from "../../../ui/confirm-dialog";
import { useOptionalOutbox } from "./outbox-context";
import { waitingHoles } from "./outbox-model";
import { clearOutbox, readOutbox } from "./outbox-store";

export function useConfirmUnsynced() {
	const { t, locale } = useI18n();
	const confirm = useConfirm();
	const outbox = useOptionalOutbox();

	return async function confirmUnsynced(): Promise<(() => void) | null> {
		const account = outbox?.account;
		const discard = () => {
			if (account) clearOutbox(account);
		};
		// Read now and in full: a write whose live request is still out
		// (held) exists only here too.
		const entries = readOutbox(account);
		if (entries.length === 0) return discard;
		const holes = waitingHoles(entries);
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
		return ok ? discard : null;
	};
}
