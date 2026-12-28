import { effectiveBag } from "@fairway/core/club-suggest";
import { usualTeeClub } from "@fairway/core/stats";
import { api } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { useOptionalOutbox } from "../outbox/outbox-context";
import { withQueuedShots } from "../outbox/outbox-model";
import type { ActiveRound } from "../use-active-round";
import { startingTeeClub, teeClubHistory } from "./score-model";

/**
 * The owner's starting tee club on this hole and the bag the picker offers
 * (APP-1320). It seeds a write, so it reads live values (Play keeps the same
 * subscriptions retained offline) and the marks still queued on this phone.
 * The sheet stops following it once the golfer touches their card.
 */
export function useTeeClub(active: ActiveRound, holeIndex: number) {
	const { round, scores } = active;
	const outbox = useOptionalOutbox();
	const stored = useLiveQuery(api.shots.forRound, { roundId: round._id });
	const shots = outbox
		? withQueuedShots(stored, outbox.entries, round._id)
		: stored;
	const history = useLiveQuery(api.rounds.teeClubs, {});
	const clubs = useLiveQuery(api.clubs.list, { exact: true });
	// The owner's earliest mark on this hole, stored or queued: queued marks
	// have no user yet, and only the owner marks on this phone.
	const firstMark = (shots ?? [])
		.filter(
			(shot) =>
				shot.holeIndex === holeIndex &&
				(shot.userId === round.userId || shot.userId === ""),
		)
		.reduce<(typeof shots & object)[number] | undefined>(
			(first, shot) =>
				!first || shot.markedAt < first.markedAt ? shot : first,
			undefined,
		);
	return {
		startingClub: startingTeeClub({
			firstMark,
			usual: usualTeeClub(
				teeClubHistory(history ?? [], scores, {
					roundId: round._id,
					holeIndex,
				}),
			),
		}),
		bag: effectiveBag(clubs ?? []),
	};
}
