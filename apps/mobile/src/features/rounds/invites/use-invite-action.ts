import { useConvexConnectionState } from "convex/react";
import { useRef, useState } from "react";
import { useI18n } from "../../../i18n";
import { useToast } from "../../../ui/toast";

export function useInviteAction() {
	const { t } = useI18n();
	const toast = useToast();
	const connection = useConvexConnectionState();
	const [busy, setBusy] = useState(false);
	const locked = useRef(false);
	const offline =
		!connection.isWebSocketConnected && connection.hasEverConnected;
	async function run(action: () => Promise<unknown>) {
		if (locked.current || offline) return;
		locked.current = true;
		setBusy(true);
		try {
			if ((await action()) === false) toast.error(t.invite.lost);
		} catch {
			toast.error(t.liveShare.actionError);
		} finally {
			locked.current = false;
			setBusy(false);
		}
	}
	return { busy, offline, run };
}
