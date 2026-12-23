/**
 * One local reminder for a round left open (APP-2062): four hours after the
 * last saved hole, or after the golfer last went back to Play, a notification
 * that opens the finish dialog. Scheduled on this phone only, from the live
 * round; finishing, discarding or resuming the round replaces or cancels it.
 *
 * Off by Profile (a phone preference, on until turned off) or by the system
 * permission, which Play asks for once (`askReminderPermissionOnce`).
 */
import * as Notifications from "expo-notifications";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";
import { finishProgress } from "../scoring/use-finish-round";
import type { ActiveRound } from "../use-active-round";

export const REMINDER_DELAY_MS = 4 * 60 * 60 * 1000;
/** One reminder at a time: a new schedule replaces the old one. */
export const REMINDER_ID = "open-round";
const ANDROID_CHANNEL = "round-reminder";
/** Where a tap on the reminder leads: the scorecard, finish dialog open. */
export const REMINDER_URL = "/scorecard?finish=1";

type ReminderRound = Pick<ActiveRound, "round" | "holes" | "scores">;

/**
 * When the reminder for this round fires, or `null` for none: a practice
 * round, a round with no hole to finish with (the finish dialog could not
 * open), or a moment already past.
 */
export function reminderTime(
	active: ReminderRound,
	resumedAt: number | undefined,
	now: number,
): number | null {
	if (active.round.simulated) return null;
	if (finishProgress(active).complete === 0) return null;
	const lastSaved = Math.max(
		...active.scores.map((score) => score._creationTime),
	);
	const at = Math.max(lastSaved, resumedAt ?? 0) + REMINDER_DELAY_MS;
	return at > now ? at : null;
}

/** Holes still to score: closing Play now is when a reminder helps. */
export function leavesHolesOpen(active: ReminderRound): boolean {
	const { complete, early } = finishProgress(active);
	return !active.round.simulated && early && complete > 0;
}

/** Cancels the reminder there is, then schedules one at `at`, if any. */
export async function syncReminder(
	at: number | null,
	content: { title: string; body: string; channel: string },
): Promise<void> {
	await Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
	if (at === null) return;
	if (Platform.OS === "android") {
		await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
			name: content.channel,
			importance: Notifications.AndroidImportance.DEFAULT,
		});
	}
	await Notifications.scheduleNotificationAsync({
		identifier: REMINDER_ID,
		content: {
			title: content.title,
			body: content.body,
			data: { url: REMINDER_URL },
		},
		trigger: {
			type: Notifications.SchedulableTriggerInputTypes.DATE,
			date: at,
			channelId: ANDROID_CHANNEL,
		},
	});
}

export function cancelReminder(): Promise<void> {
	return Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
}

/** The URL a tapped notification asks for, if it is this reminder. */
export function reminderUrl(
	response: Notifications.NotificationResponse | null | undefined,
): string | null {
	const url = response?.notification.request.content.data?.url;
	return response?.actionIdentifier ===
		Notifications.DEFAULT_ACTION_IDENTIFIER && url === REMINDER_URL
		? url
		: null;
}

// --- Going back to Play counts as resuming: the clock starts again. ---------

let resumed: { roundId: string; at: number } | null = null;
const resumeListeners = new Set<() => void>();

/** Play opened on the live round: no reminder until four hours after this. */
export function noteRoundResumed(roundId: string, at = Date.now()) {
	resumed = { roundId, at };
	for (const listener of resumeListeners) listener();
}

function resumedSnapshot() {
	return resumed;
}

function subscribeResumed(listener: () => void) {
	resumeListeners.add(listener);
	return () => {
		resumeListeners.delete(listener);
	};
}

export function useResumedAt(roundId: string | undefined): number | undefined {
	const last = useSyncExternalStore(subscribeResumed, resumedSnapshot);
	return last && last.roundId === roundId ? last.at : undefined;
}

// --- Profile: reminders on (default) or off. --------------------------------

const preferenceListeners = new Set<() => void>();

export function remindersOn(): boolean {
	return readPreference(PREFERENCE_KEYS.roundReminder) !== "off";
}

export function setRemindersOn(on: boolean): boolean {
	const saved = writePreference(
		PREFERENCE_KEYS.roundReminder,
		on ? "on" : "off",
	);
	for (const listener of preferenceListeners) listener();
	return saved;
}

function subscribePreference(listener: () => void) {
	preferenceListeners.add(listener);
	return () => {
		preferenceListeners.delete(listener);
	};
}

export function useRemindersOn(): boolean {
	return useSyncExternalStore(subscribePreference, remindersOn);
}

// --- The system permission. -------------------------------------------------

/**
 * Asks for the permission once on this phone, after `explain` (our one-line
 * reason) says yes. Never again once asked, and never when the system already
 * has an answer. True when reminders can be shown.
 */
export async function askReminderPermissionOnce(
	explain: () => Promise<boolean>,
): Promise<boolean> {
	const current = await Notifications.getPermissionsAsync();
	if (current.granted) return true;
	if (
		!current.canAskAgain ||
		readPreference(PREFERENCE_KEYS.roundReminderAsked) === "yes"
	) {
		return false;
	}
	writePreference(PREFERENCE_KEYS.roundReminderAsked, "yes");
	if (!(await explain())) return false;
	const answer = await Notifications.requestPermissionsAsync();
	return answer.granted;
}

/** Profile turned reminders on: asks the system if it never has. */
export async function requestReminderPermission(): Promise<
	"granted" | "denied"
> {
	const current = await Notifications.getPermissionsAsync();
	if (current.granted) return "granted";
	if (!current.canAskAgain) return "denied";
	const answer = await Notifications.requestPermissionsAsync();
	return answer.granted ? "granted" : "denied";
}
