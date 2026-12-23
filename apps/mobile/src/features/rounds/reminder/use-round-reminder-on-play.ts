import { useEffect } from "react";
import { useI18n } from "../../../i18n";
import { useConfirm } from "../../../ui/confirm-dialog";
import type { ActiveRound } from "../use-active-round";
import {
	askReminderPermissionOnce,
	leavesHolesOpen,
	noteRoundResumed,
	remindersOn,
} from "./round-reminder";

/**
 * Play's side of the open-round reminder (APP-2062). Opening Play on the live
 * round resumes it, so the four hours start again. Closing it with holes
 * still to score asks once, with a one-line reason, for the notification
 * permission. Returns what to run after Play closes.
 */
export function useRoundReminderOnPlay(
	active: Pick<ActiveRound, "round" | "holes" | "scores">,
	live: boolean,
) {
	const { t } = useI18n();
	const confirm = useConfirm();
	const roundId = active.round._id;
	const practice = active.round.simulated === true;

	useEffect(() => {
		if (live && !practice) noteRoundResumed(roundId);
	}, [live, practice, roundId]);

	return function onPlayClosed() {
		if (!live || !leavesHolesOpen(active) || !remindersOn()) return;
		const copy = t.play.reminder;
		void askReminderPermissionOnce(() =>
			confirm({
				title: copy.askTitle,
				message: copy.askMessage,
				confirmLabel: copy.askConfirm,
				cancelLabel: copy.askCancel,
			}),
		).catch(() => {});
	};
}
