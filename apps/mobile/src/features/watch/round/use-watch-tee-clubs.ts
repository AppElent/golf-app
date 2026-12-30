/**
 * What Fairway Watch needs for the tee club (APP-2346): the bag the score
 * sheet's menu offers and the club it would start on per hole. Read live, as
 * the sheet reads them (a disk copy never decides a write); null until every
 * input has loaded, so the watch shows no club rather than a guess.
 */
import { effectiveBag } from "@fairway/core/club-suggest";
import { useMemo } from "react";
import { api } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { useOptionalOutbox } from "../../rounds/outbox/outbox-context";
import { withQueuedShots } from "../../rounds/outbox/outbox-model";
import { teeClubStart } from "../../rounds/scoring/use-tee-club";
import type { ActiveRound } from "../../rounds/use-active-round";
import type { WatchTeeClubs } from "./watch-round-context";

export function useWatchTeeClubs(
	active: ActiveRound | null | undefined,
): WatchTeeClubs | null {
	const round = active?.round;
	const scores = active?.scores;
	const outbox = useOptionalOutbox();
	const stored = useLiveQuery(
		api.shots.forRound,
		round ? { roundId: round._id } : "skip",
	);
	const entries = outbox?.entries;
	const roundId = round?._id;
	const shots = useMemo(
		() =>
			roundId && entries ? withQueuedShots(stored, entries, roundId) : stored,
		[stored, entries, roundId],
	);
	const history = useLiveQuery(api.rounds.teeClubs, round ? {} : "skip");
	const clubs = useLiveQuery(api.clubs.list, round ? { exact: true } : "skip");
	const course = useLiveQuery(
		api.courses.get,
		round ? { courseId: round.courseId } : "skip",
	);
	return useMemo(() => {
		if (
			!round ||
			!scores ||
			stored === undefined ||
			shots === undefined ||
			history === undefined ||
			clubs === undefined ||
			course === undefined
		) {
			return null;
		}
		return {
			bag: effectiveBag(clubs),
			start: (holeIndex: number) =>
				teeClubStart({
					round,
					scores,
					holeIndex,
					shots: shots ?? [],
					history,
					clubs,
					course,
				}),
		};
	}, [round, scores, stored, shots, history, clubs, course]);
}
