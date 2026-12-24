import { useMutation } from "convex/react";
import { useSyncExternalStore } from "react";
import { api, type Id } from "../../convex/api";
import { withoutLiveHole } from "../live/hole/live-hole";
import { useOptionalOutbox } from "./outbox/outbox-context";
import { removeRound } from "./outbox/outbox-store";

/**
 * The rounds being abandoned now. Module state, because the screen that started
 * an abandon can be gone before the server answers.
 */
const abandoning = new Set<Id<"rounds">>();
const listeners = new Set<() => void>();

function notify() {
	for (const listener of listeners) listener();
}

/**
 * The only way to abandon a round: until the server answers, the Lock Screen's
 * hole card stays away and `useAbandoning` holds the round on every screen, so
 * nothing leads back to entering scores.
 */
export function useAbandonRound() {
	const abandon = useMutation(api.rounds.abandon);
	const account = useOptionalOutbox()?.account;
	return async (args: { roundId: Id<"rounds"> }) => {
		abandoning.add(args.roundId);
		notify();
		try {
			const result = await withoutLiveHole(() => abandon(args));
			// Its waiting writes would each be refused as "deleted elsewhere".
			if (account) removeRound(account, args.roundId);
			return result;
		} finally {
			abandoning.delete(args.roundId);
			notify();
		}
	};
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Whether this round is being abandoned, from whichever screen. */
export function useAbandoning(roundId: Id<"rounds"> | undefined) {
	return useSyncExternalStore(
		subscribe,
		() => roundId !== undefined && abandoning.has(roundId),
	);
}
