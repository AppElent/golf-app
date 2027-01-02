import { noDifferentialReason } from "@fairway/core/handicap";
import {
	completedHoles,
	type HoleScore,
	OWNER_INDEX,
} from "@fairway/core/round";
import { sideCount } from "@fairway/core/round-formats";
import { useRouter } from "expo-router";
import { useSubmit } from "../../../convex/use-submit";
import { haptics } from "../../../feedback/haptics";
import { fmt, plural, useI18n } from "../../../i18n";
import type { Messages } from "../../../i18n/messages/en";
import { useConfirm } from "../../../ui/confirm-dialog";
import { useEndSimulation } from "../../simulation/mode/use-end-simulation";
import { noteRoundFinished } from "../../watch/round/watch-round-store";
import { useRoundWrites } from "../outbox/use-round-writes";
import type { ActiveRound } from "../use-active-round";

type FinishRound = Pick<ActiveRound, "round" | "holes"> & {
	scores: readonly HoleScore[];
};

/**
 * How far a round is: the holes every player (or team) has a result on, in
 * any order. A round finishes with those; the others count as not played
 * (APP-2061).
 */
export function finishProgress({ round, holes, scores }: FinishRound) {
	const complete = completedHoles(
		holes.length,
		scores,
		sideCount(round),
		round.players,
	).length;
	return { complete, total: holes.length, early: complete < holes.length };
}

/** "Finish with 12 holes" once a round would finish early, else "Finish round". */
export function finishLabel(
	active: FinishRound,
	t: Pick<Messages, "scorecard">,
	locale: string,
): string {
	const { complete, early } = finishProgress(active);
	return early && complete > 0 && !active.round.simulated
		? plural(locale, complete, t.scorecard.finishWith)
		: t.scorecard.finish;
}

/** A real round with no hole every player finished has nothing to store. */
export function canFinish(active: FinishRound): boolean {
	return active.round.simulated === true || finishProgress(active).complete > 0;
}

/**
 * Whether the owner gets a differential: the conditions `roundDifferential`
 * checks, mirrored for the confirmation before the server computes it.
 */
function storesDifferential({ round, holes, scores }: FinishRound): boolean {
	const owner = round.players[OWNER_INDEX];
	const count = holes.length;
	if (owner?.playingHandicap === undefined) return false;
	if (count !== 9 && count !== 18) return false;
	const played = completedHoles(count, scores, sideCount(round), round.players);
	if (noDifferentialReason(count, played.length)) return false;
	// A 9-hole round adds the expected nine, and a round finished early fills
	// the holes not played: both need the index. A 9-hole round can't end early.
	const whole = played.length === count;
	if (!whole && count === 9) return false;
	if ((count === 9 || !whole) && owner.handicapIndex === undefined)
		return false;
	return played.every((holeIndex) =>
		scores.some(
			(s) =>
				s.holeIndex === holeIndex &&
				s.playerIndex === OWNER_INDEX &&
				s.strokes !== undefined &&
				!s.nr,
		),
	);
}

/** The confirmation before finishing: what is stored, and what counts. */
export function finishQuestion(
	active: FinishRound,
	t: Pick<Messages, "scorecard">,
	locale: string,
) {
	const { round } = active;
	const { complete, total, early } = finishProgress(active);
	const copy = t.scorecard;
	if (round.simulated) {
		return {
			title: copy.finishTitle,
			message: [
				early
					? plural(locale, total - complete, copy.finishSimulationMissing)
					: null,
				copy.finishSimulationMessage,
			]
				.filter(Boolean)
				.join(" "),
			confirmLabel: copy.finish,
		};
	}
	const team = round.format === "scramble";
	if (!early) {
		return {
			title: copy.finishTitle,
			message: team
				? copy.finishTeamMessage
				: storesDifferential(active)
					? copy.finishMessage
					: copy.finishPlainMessage,
			confirmLabel: copy.finish,
		};
	}
	return {
		title: fmt(copy.finishEarlyTitle, { n: complete, total }),
		message: team
			? copy.finishEarlyTeamMessage
			: noDifferentialReason(total, complete)
				? copy.finishTooShort
				: total === 18 && storesDifferential(active)
					? copy.finishEarlyMessage
					: copy.finishEarlyPlain,
		confirmLabel: finishLabel(active, t, locale),
	};
}

/** Confirm, finish the round, and open Round complete on it. Without signal
 *  the finish waits in the outbox and Home shows the round as waiting for
 *  sync: Round complete needs the server's totals (APP-1244). */
export function useFinishRound() {
	const { t, locale } = useI18n();
	const router = useRouter();
	const confirm = useConfirm();
	const endSimulation = useEndSimulation();
	const writes = useRoundWrites();
	const submit = useSubmit();

	/** False when the player thought better of it. */
	async function finishRound(
		{ round, holes }: Pick<ActiveRound, "round" | "holes">,
		scores: readonly HoleScore[],
	): Promise<boolean> {
		const roundId = round._id;
		const ok = await confirm(
			finishQuestion({ round, holes, scores }, t, locale),
		);
		if (!ok) return false;
		let queued = false;
		await submit.run(
			async () => {
				queued = (await writes.finish(round)).queued;
			},
			{
				errorFallback: t.scorecard.finishError,
				onSuccess: () => {
					haptics.saveConfirmed();
					noteRoundFinished(roundId);
					if (round.simulated) {
						endSimulation();
						router.dismissAll();
						return;
					}
					if (queued) {
						router.dismissAll();
						return;
					}
					// Round detail underneath, so Klaar on Round complete lands
					// there (APP-1250).
					router.dismissAll();
					router.push({
						pathname: "/rounds/[roundId]",
						params: { roundId },
					});
					router.push({
						pathname: "/round-complete/[roundId]",
						params: { roundId },
					});
				},
			},
		);
		return true;
	}

	return {
		finishRound,
		label: (active: FinishRound) => finishLabel(active, t, locale),
		canFinish,
		pending: submit.pending,
		error: submit.error,
	};
}
