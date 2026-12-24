import { api } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import type { ActiveRound } from "../use-active-round";
import { useOptionalOutbox } from "./outbox-context";
import { withOutbox } from "./outbox-model";

/** The real round finished without signal, until the server has the finish:
 *  Home shows it as waiting for sync (APP-1244). */
export function useFinishWaitingRound(): ActiveRound | null {
	const outbox = useOptionalOutbox();
	const waits = !!outbox?.entries.some((entry) => entry.kind === "finish");
	const real = useLiveQuery(api.rounds.active, waits ? {} : "skip");
	if (!waits || !real || !outbox) return null;
	const overlaid = withOutbox(real, outbox.entries);
	return overlaid.finishWaiting ? overlaid : null;
}
