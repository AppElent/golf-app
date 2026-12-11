import { useMutation } from "convex/react";
import { api, type Id } from "../../convex/api";
import { withoutLiveHole } from "../live/hole/live-hole";

/**
 * The only way to abandon a round: the Lock Screen's hole card stays away until
 * the server answers, so it cannot lead back to entering scores.
 */
export function useAbandonRound() {
	const abandon = useMutation(api.rounds.abandon);
	return (args: { roundId: Id<"rounds"> }) =>
		withoutLiveHole(() => abandon(args));
}
