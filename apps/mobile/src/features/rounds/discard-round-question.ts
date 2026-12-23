import { type HoleScore, hasResult } from "@fairway/core/round";
import { fmt, plural } from "../../i18n";
import type { Messages } from "../../i18n/messages/en";
import type { ActiveRound } from "./use-active-round";

type Copy = Pick<Messages, "home" | "scorecard">;

/** Holes with a result for anyone: what discarding the round deletes. */
export function scoredHoleCount(scores: readonly HoleScore[]): number {
	return new Set(scores.filter(hasResult).map((s) => s.holeIndex)).size;
}

/** What discarding deletes, in one line: the count, or that nothing is lost. */
function discardLine(
	scores: readonly HoleScore[],
	t: Copy,
	locale: string,
): string {
	const scored = scoredHoleCount(scores);
	return scored > 0
		? plural(locale, scored, t.scorecard.abandonMessage)
		: t.scorecard.abandonNothing;
}

/**
 * The `useConfirm` question before an open round is discarded (APP-2061): it
 * names how many scored holes go, and its way out is "Resume". With nothing
 * scored that leaves only Resume and Discard.
 */
export function discardRoundQuestion(
	{ scores }: { scores: readonly HoleScore[] },
	t: Copy,
	locale: string,
) {
	return {
		title: t.scorecard.abandonTitle,
		message: discardLine(scores, t, locale),
		confirmLabel: t.scorecard.abandon,
		destructive: true,
		cancelLabel: t.home.resume,
	};
}

/** Home's question when a new round is asked for while one is open: which
 *  round, how far along, and what discarding it deletes. */
export function newRoundQuestion(
	{ course, holes, scores }: ActiveRound,
	t: Copy,
	locale: string,
) {
	return {
		title: t.home.newRoundTitle,
		message: [
			fmt(t.home.newRoundMessage, {
				course: course.name,
				// The same count the discard line names.
				n: scoredHoleCount(scores),
				total: holes.length,
			}),
			discardLine(scores, t, locale),
		].join(" "),
		confirmLabel: t.home.stopRound,
		destructive: true,
	};
}
