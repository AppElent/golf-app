import type { FunctionReturnType } from "convex/server";
import { useEffect } from "react";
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

function useActiveRoundWith(
	useRoundQuery: RoundQuery,
): ActiveRound | null | undefined {
	const { simulating, setSimulating } = useSimulationMode();
	const outbox = useOptionalOutbox();
	const real = useRoundQuery(api.rounds.active, simulating ? "skip" : {});
	const simulated = useLiveQuery(
		api.rounds.activeSimulation,
		simulating ? {} : "skip",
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
