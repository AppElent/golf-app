import { effectiveBag } from "@fairway/core/club-suggest";
import type { LatLng } from "@fairway/core/geo";
import { holeTees } from "@fairway/core/hole-view";
import { bagClubOf, usualTeeClub } from "@fairway/core/stats";
import { api } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { useOptionalOutbox } from "../outbox/outbox-context";
import { withQueuedShots } from "../outbox/outbox-model";
import type { ActiveRound } from "../use-active-round";
import { startingTeeClub, teeClubHistory, teeShotMark } from "./score-model";

/**
 * The owner's starting tee club on this hole and the bag the picker offers
 * (APP-1320). A mark counts as the tee shot only near one of the hole's
 * tees, and there is no starting club until every input has loaded
 * (APP-2262). It seeds a write, so it reads live values (Play keeps the same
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
	// Live, like the marks: a disk copy never decides a write.
	const course = useLiveQuery(api.courses.get, { courseId: round.courseId });
	const bag = effectiveBag(clubs ?? []);
	// Until every input is here there is no starting club yet: one guessed
	// meanwhile would be held and saved once the golfer touches their card
	// (APP-2262).
	// The stored marks, not the merged ones: a queued mark alone turns
	// stored marks still loading into a list, and an earlier stored tee mark
	// would then arrive after the club was held.
	if (
		stored === undefined ||
		shots === undefined ||
		history === undefined ||
		clubs === undefined ||
		course === undefined
	) {
		return {
			startingClub: undefined,
			startingClubMarked: false,
			startingClubId: null,
			bag,
		};
	}
	return {
		...teeClubStart({
			round,
			scores,
			holeIndex,
			shots: shots ?? [],
			history,
			clubs,
			course,
		}),
		bag,
	};
}

/** The inputs `useTeeClub` reads, once loaded. */
export type TeeClubInputs = {
	round: { _id: string; userId: string; holeRefs: readonly string[] };
	scores: Parameters<typeof teeClubHistory>[1];
	shots: ReadonlyArray<{
		holeIndex: number;
		userId: string;
		club?: string;
		position: LatLng;
		markedAt: number;
	}>;
	history: Parameters<typeof teeClubHistory>[0];
	clubs: ReadonlyArray<{ _id: string; name: string; carryMeters: number }>;
	course: {
		geometry: ReadonlyArray<{ ref: string } & Parameters<typeof holeTees>[0]>;
	} | null;
};

/**
 * The owner's starting tee club on one hole, from loaded inputs: what the
 * score sheet starts on, and what Fairway Watch shows and saves untouched
 * (APP-2346).
 */
export function teeClubStart({
	round,
	scores,
	holeIndex,
	shots,
	history,
	clubs,
	course,
}: TeeClubInputs & { holeIndex: number }) {
	const ref = round.holeRefs[holeIndex];
	// The owner's marks on this hole, stored or queued: queued marks have no
	// user yet, and only the owner marks on this phone.
	const teeMark = teeShotMark(
		shots.filter(
			(shot) =>
				shot.holeIndex === holeIndex &&
				(shot.userId === round.userId || shot.userId === ""),
		),
		holeTees(course?.geometry.find((g) => g.ref === ref) ?? { tees: [] }),
	);
	const startingClub = startingTeeClub({
		teeMark,
		usual: usualTeeClub(
			teeClubHistory(history, scores, { roundId: round._id, holeIndex }, clubs),
		),
		bag: clubs,
	});
	return {
		startingClub,
		// A club marked with the tee shot was chosen; the usual one or the
		// bag's longest only shown (APP-2344).
		startingClubMarked: Boolean(teeMark?.club?.trim()),
		// Its bag club, so a rename before the save keeps it (APP-2344).
		startingClubId: bagClubOf({ name: startingClub }, clubs)?._id ?? null,
	};
}
