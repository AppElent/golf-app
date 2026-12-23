import { useFocusEffect } from "expo-router";
import { useCallback, useRef } from "react";
import { AppState, BackHandler, Platform } from "react-native";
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
 * round, or bringing the app back to it, resumes it: no reminder until the next saved hole. Closing it with
 * holes still to score, by its close button or Android's Back, asks once,
 * with a one-line reason, for the notification permission. Returns what the
 * close button runs after Play closes.
 */
export function useRoundReminderOnPlay(
	active: Pick<ActiveRound, "round" | "holes" | "scores">,
	live: boolean,
) {
	const { t } = useI18n();
	const confirm = useConfirm();
	const roundId = active.round._id;
	const practice = active.round.simulated === true;
	const latest = useRef(active);
	latest.current = active;

	// Play in front, also back from the background: the golfer resumed.
	useFocusEffect(
		useCallback(() => {
			if (!live || practice) return;
			noteRoundResumed(roundId);
			const sub = AppState.addEventListener("change", (state) => {
				if (state === "active") noteRoundResumed(roundId);
			});
			return () => sub.remove();
		}, [live, practice, roundId]),
	);

	const onPlayClosed = useCallback(() => {
		if (!live || !leavesHolesOpen(latest.current) || !remindersOn()) return;
		const copy = t.play.reminder;
		void askReminderPermissionOnce(
			() =>
				confirm({
					title: copy.askTitle,
					message: copy.askMessage,
					confirmLabel: copy.askConfirm,
					cancelLabel: copy.askCancel,
				}),
			copy.channel,
		).catch(() => {});
	}, [live, t, confirm]);

	// Android's Back closes Play too; it still goes back (`false`).
	useFocusEffect(
		useCallback(() => {
			if (Platform.OS !== "android") return;
			const sub = BackHandler.addEventListener("hardwareBackPress", () => {
				onPlayClosed();
				return false;
			});
			return () => sub.remove();
		}, [onPlayClosed]),
	);

	return onPlayClosed;
}
