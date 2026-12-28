import { useAuth } from "@clerk/expo";
import { useConvexAuth } from "convex/react";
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
	return useActiveRoundWith(useLiveQuery, true);
}

/** The same, for the play screen's display: the real round may come from the
 *  last-known copy until the live answer arrives (APP-146). */
export function useDisplayedActiveRound() {
	return useActiveRoundWith(useQuery as RoundQuery, false);
}

// The last live answers given while Convex was signed in, per Clerk session
// and query (a display copy from disk never enters, nor outlasts a sign-out):
// in memory, so they outlast the session gate unmounting the screens through
// a lapse (they mount again on the next disconnect), not a restart.
const lastSignedIn = new Map<string, unknown>();

/**
 * `value` as last answered while Convex was signed in. With its auth lapsed
 * and the socket up, Convex answers as no one: `null`, not "no round". The
 * screens stay on the round meanwhile (APP-2146); a finish queued here still
 * ends it, as the outbox is laid over what is held.
 */
function useHeldThroughLapse<T>(
	query: string,
	value: T | undefined,
	live: boolean,
): T | undefined {
	const { isAuthenticated } = useConvexAuth();
	const { sessionId } = useAuth();
	const key = sessionId ? `${sessionId}:${query}` : null;
	if (live && key && isAuthenticated && value !== undefined) {
		lastSignedIn.set(key, value);
	}
	if (isAuthenticated || !key || !lastSignedIn.has(key)) return value;
	return lastSignedIn.get(key) as T;
}

/** Play needs the course as well as the round after subscriptions expire.
 * Only keep a live answer for this session and course. A disk copy can
 * still draw Play while signed in, but never populates the held answer. */
export function usePlayCourse(active: ActiveRound | null | undefined) {
	const courseId = active?.round.courseId;
	const args = courseId ? { courseId } : "skip";
	const live = useLiveQuery(api.courses.get, args);
	const displayed = useQuery(api.courses.get, args);
	const held = useHeldThroughLapse(`course:${courseId}`, live, !!courseId);
	return held === undefined ? displayed : held;
}

function useActiveRoundWith(
	useRoundQuery: RoundQuery,
	live: boolean,
): ActiveRound | null | undefined {
	const { simulating, setSimulating } = useSimulationMode();
	const outbox = useOptionalOutbox();
	const real = useHeldThroughLapse(
		"active",
		useRoundQuery(api.rounds.active, simulating ? "skip" : {}),
		live,
	);
	const simulated = useHeldThroughLapse(
		"simulation",
		useLiveQuery(api.rounds.activeSimulation, simulating ? {} : "skip"),
		true,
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
