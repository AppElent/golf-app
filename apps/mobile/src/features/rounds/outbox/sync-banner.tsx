/**
 * The offline banner, counting the holes that wait to sync (APP-1244).
 */
import { OfflineBanner } from "../../../convex/offline-banner";
import { useI18n } from "../../../i18n";
import { useOptionalOutbox } from "./outbox-context";
import { syncNotice } from "./sync-notice";

export function SyncBanner() {
	const { t, locale } = useI18n();
	const outbox = useOptionalOutbox();
	const notice = outbox?.entries.length
		? syncNotice({ ...outbox, connected: false }, t.outbox, locale)
		: null;
	return <OfflineBanner message={notice?.text} />;
}
