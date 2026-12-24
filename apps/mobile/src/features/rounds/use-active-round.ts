import { useConvexAuth } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useState } from "react";
import { api } from "../../convex/api";
import { useLiveQuery, useQuery } from "../../convex/query-cache";
import { useSimulationMode } from "../simulation/mode/use-simulation-mode";
import { useOptionalOutbox } from "./outbox/outbox-context";
import { withOutbox } from "./outbox/outbox-model";

export type ActiveRound = NonNullable<
	FunctionReturnType<typeof api.rounds.active>
>;

type RoundQuery = typeof useLiveQuery;

/** The round being played: in simulation mode, the simulated one. `undefined`
 *  while loading, `null` when no round is in progress. Live: for screens that
 *  seed a form or decide a write from it (scores, scorecard, Home).
 *
 *  The real round carries the writes still in the outbox (APP-1244); a round
 *  whose finish is queued is no longer in progress. */
export function useActiveRound() {
	return useActiveRoundWith(useLiveQuery);
}

/** The same, for the play screen's display: the real round may come from the
 *  last-known copy until the live answer arrives (APP-146). */
export function useDisplayedActiveRound() {
	return useActiveRoundWith(useQuery as RoundQuery);
}

/**
 * `value` as last answered while Convex was signed in. With its auth lapsed
 * and the socket up, Convex answers as no one: `null`, not "no round". The
 * screens stay on the round meanwhile (APP-2146); a finish queued here still
 * ends it, as the outbox is laid over what is held.
 */
function useHeldThroughLapse<T>(value: T | undefined): T | undefined {
	const { isAuthenticated } = useConvexAuth();
	const [held, setHeld] = useState(value);
	if (isAuthenticated && value !== undefined && value !== held) setHeld(value);
	return isAuthenticated || held === undefined ? value : held;
}

function useActiveRoundWith(
	useRoundQuery: RoundQuery,
): ActiveRound | null | undefined {
	const { simulating, setSimulating } = useSimulationMode();
	const outbox = useOptionalOutbox();
	const real = useHeldThroughLapse(
		useRoundQuery(api.rounds.active, simulating ? "skip" : {}),
	);
	const simulated = useHeldThroughLapse(
		useLiveQuery(api.rounds.activeSimulation, simulating ? {} : "skip"),
	);
	// Finished elsewhere, or its course is gone: back to the real round.
	const gone = simulating && simulated === null;
	useEffect(() => {
		if (gone) setSimulating(false);
	}, [gone, setSimulating]);
	if (simulating) return simulated ?? undefined;
	if (!real || !outbox || outbox.entries.length === 0) return real;
	const overlaid = withOutbox(real, outbox.entries);
	return overlaid.finishWaiting ? null : overlaid;
}
