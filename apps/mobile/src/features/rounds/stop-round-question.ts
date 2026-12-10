import { playedHoles } from "@fairway/core/round";
import { fmt } from "../../i18n";
import type { Messages } from "../../i18n/messages/en";
import type { ActiveRound } from "./use-active-round";

/** The `useConfirm` question before a round in progress is stopped to make
 *  room for a new one: which round, how far along, and that its scores go. */
export function stopRoundQuestion(
	{ course, holes, scores }: ActiveRound,
	t: Messages,
) {
	return {
		title: t.home.newRoundTitle,
		message: fmt(t.home.newRoundMessage, {
			course: course.name,
			n: playedHoles(holes.length, scores).length,
			total: holes.length,
		}),
		confirmLabel: t.home.stopRound,
		destructive: true,
	};
}
