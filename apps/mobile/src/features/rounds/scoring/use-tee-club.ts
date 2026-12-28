import { effectiveBag } from "@fairway/core/club-suggest";
import { OWNER_INDEX } from "@fairway/core/round";
import { usualTeeClub } from "@fairway/core/stats";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import type { ActiveRound } from "../use-active-round";
import { startingTeeClub } from "./score-model";

/**
 * The owner's starting tee club on this hole and the bag the picker offers
 * (APP-1320). Until the shots and history arrive, the history known so far
 * counts: the club follows them until the golfer picks one.
 */
export function useTeeClub(active: ActiveRound, holeIndex: number) {
	const { round, scores } = active;
	const shots = useQuery(api.shots.forRound, { roundId: round._id });
	const history = useQuery(api.rounds.teeClubs, {});
	const clubs = useQuery(api.clubs.list, {});
	const firstMark = (shots ?? []).find(
		(shot) => shot.holeIndex === holeIndex && shot.userId === round.userId,
	);
	// This round's other holes count too, played after every finished round.
	const thisRound = scores.flatMap((s) =>
		s.playerIndex === OWNER_INDEX && s.holeIndex !== holeIndex && s.teeClub
			? [{ club: s.teeClub, at: round.startedAt }]
			: [],
	);
	return {
		startingClub: startingTeeClub({
			firstMark,
			usual: usualTeeClub([...(history ?? []), ...thisRound]),
		}),
		bag: effectiveBag(clubs ?? []),
	};
}
