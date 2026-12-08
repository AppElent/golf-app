import {
	analyseLeak,
	type LeakAnalysis,
	type RoundLeak,
	roundLeak,
} from "@fairway/core/leak";
import { useMemo } from "react";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";

export interface LeakState {
	/** Null under 5 finished rounds: nothing to show at all. */
	analysis: LeakAnalysis | null;
	/**
	 * The asked round's leak, null when it is balanced; undefined when there is
	 * no round line to show (no analysis, or not a finished round of your own).
	 */
	round: RoundLeak | null | undefined;
}

/**
 * The biggest leak over the owner's last 20 rounds, and for `roundId` that
 * round's leak. Undefined while loading.
 */
export function useLeak(roundId?: Id<"rounds">): LeakState | undefined {
	const data = useQuery(api.rounds.leakRounds, roundId ? { roundId } : {});
	return useMemo(() => {
		if (!data) return undefined;
		const analysis = analyseLeak(data.rounds);
		return {
			analysis,
			round:
				analysis && data.round ? roundLeak(data.round, analysis) : undefined,
		};
	}, [data]);
}
