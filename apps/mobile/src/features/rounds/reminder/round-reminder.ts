/**
 * One local reminder for a round left open (APP-2062): four hours after the
 * last saved hole, a notification that opens the finish dialog for that
 * round. Scheduled on this phone only, from the live round. Finishing or
 * discarding the round cancels it; going back to Play (resuming) cancels it
 * until the next hole is saved, which starts the four hours again.
 *
 * Off by Profile (a phone preference, on until turned off) or without the
 * system permission, which Play asks for once (`askReminderPermissionOnce`).
 */
import * as Notifications from "expo-notifications";
import { useEffect, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";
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
const URL_PREFIX = "/scorecard?finish=";

type ReminderRound = Pick<ActiveRound, "round" | "holes" | "scores">;

/** Where a tap on the reminder leads: that round's scorecard, finishing. */
export function reminderUrl(roundId: string): string {
	return `${URL_PREFIX}${encodeURIComponent(roundId)}`;
}

/** What this phone noted about the open round, kept across launches. */
export type RoundMarks = {
	roundId: string;
	/** A score changed while the app watched (rows from before `updatedAt`). */
	changedAt?: number;
	/** Play last opened on the round. */
	resumedAt?: number;
};

/**
 * When the reminder for this round fires, or `null` for none: a practice
 * round, a round with no hole to finish with (the finish dialog could not
 * open), a round resumed since its last save, or a moment already past.
 */
export function reminderTime(
	active: ReminderRound,
	marks: RoundMarks | null,
	now: number,
): number | null {
	if (active.round.simulated) return null;
	if (finishProgress(active).complete === 0) return null;
	const own = marks?.roundId === active.round._id ? marks : null;
	const lastSaved = Math.max(
		own?.changedAt ?? 0,
		// `updatedAt` follows edits made on any device, the app closed or not;
		// rows written before it existed have only `_creationTime`.
		...active.scores.map((score) => score.updatedAt ?? score._creationTime),
	);
	if (own?.resumedAt !== undefined && own.resumedAt >= lastSaved) return null;
	const at = lastSaved + REMINDER_DELAY_MS;
	return at > now ? at : null;
}

/** Holes still to score: closing Play now is when a reminder helps. */
export function leavesHolesOpen(active: ReminderRound): boolean {
	const { complete, early } = finishProgress(active);
	return !active.round.simulated && early && complete > 0;
}

// --- Native calls, one at a time, so a slow schedule never undoes a cancel. --

let queue: Promise<unknown> = Promise.resolve();

function serial<T>(task: () => Promise<T>): Promise<T> {
	const next = queue.then(task, task);
	queue = next.catch(() => {});
	return next;
}

/** Android shows no permission prompt, and no reminder, without a channel. */
export async function ensureChannel(name: string): Promise<void> {
	if (Platform.OS !== "android") return;
	await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
		name,
		importance: Notifications.AndroidImportance.DEFAULT,
	});
}

async function clear() {
	await Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
	// One already shown for a round that is gone leads nowhere: take it away.
	await Notifications.dismissNotificationAsync(REMINDER_ID);
}

// Signed out: nothing schedules until the signed-in shell mounts again.
let forgotten = false;

/** The signed-in shell is back: reminders may schedule again. */
export function allowRoundReminder() {
	forgotten = false;
}

/** Replaces the reminder there is with one for `roundId` at `at`, if any. */
export function syncReminder(
	plan: { roundId: string; at: number } | null,
	content: { title: string; body: string; channel: string },
): Promise<void> {
	return serial(async () => {
		if (plan === null || forgotten) {
			await clear();
			return;
		}
		await Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
		await ensureChannel(content.channel);
		await Notifications.scheduleNotificationAsync({
			identifier: REMINDER_ID,
			content: {
				title: content.title,
				body: content.body,
				data: { url: reminderUrl(plan.roundId) },
			},
			trigger: {
				type: Notifications.SchedulableTriggerInputTypes.DATE,
				date: plan.at,
				channelId: ANDROID_CHANNEL,
			},
		});
	});
}

/** Signed out or account deleted: no reminder of that account's round. */
export function forgetRoundReminder() {
	forgotten = true;
	writePreference(PREFERENCE_KEYS.roundReminderMarks, "");
	notify(marksListeners);
	reminderOpeningDone();
	serial(clear).catch(() => {});
}

/** The scorecard URL a tapped notification asks for, if it is this reminder. */
export function tappedReminderUrl(
	response: Notifications.NotificationResponse | null | undefined,
): string | null {
	if (response?.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER)
		return null;
	const url = response.notification.request.content.data?.url;
	return typeof url === "string" && url.startsWith(URL_PREFIX) ? url : null;
}

// --- Small stores with listeners, read through `useSyncExternalStore`. -----

function notify(listeners: Set<() => void>) {
	for (const listener of listeners) listener();
}

function subscriber(listeners: Set<() => void>) {
	return (listener: () => void) => {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	};
}

// A tapped reminder asked for the scorecard and it has not opened yet. The
// offline recovery waits for it rather than push Play over that queued
// navigation, however slow the launch (APP-2135). The scorecard ends it when
// it mounts, also for a round already finished; a sign-out ends it too, so
// it cannot hold the recovery back for the rest of the session.

let opening = false;
const openingListeners = new Set<() => void>();
const subscribeOpening = subscriber(openingListeners);

/** A tapped reminder is opening its round's scorecard. */
export function noteReminderOpening() {
	if (opening) return;
	opening = true;
	notify(openingListeners);
}

/** The scorecard opened (or the tap is dropped): nothing is pending. */
export function reminderOpeningDone() {
	if (!opening) return;
	opening = false;
	notify(openingListeners);
}

/** Whether a tapped reminder's scorecard is still on its way. */
export function useReminderOpening(): boolean {
	return useSyncExternalStore(subscribeOpening, () => opening);
}

// The round's marks, one round at a time.

const marksListeners = new Set<() => void>();
const subscribeMarks = subscriber(marksListeners);

function marksText(): string {
	return readPreference(PREFERENCE_KEYS.roundReminderMarks) ?? "";
}

function parseMarks(text: string): RoundMarks | null {
	try {
		const value = JSON.parse(text) as RoundMarks;
		return typeof value?.roundId === "string" ? value : null;
	} catch {
		return null;
	}
}

function mark(roundId: string, change: Omit<RoundMarks, "roundId">) {
	const current = parseMarks(marksText());
	const kept = current?.roundId === roundId ? current : { roundId };
	writePreference(
		PREFERENCE_KEYS.roundReminderMarks,
		JSON.stringify({ ...kept, ...change }),
	);
	notify(marksListeners);
}

/** Play opened on the live round: no reminder until the next saved hole. */
export function noteRoundResumed(roundId: string, at = Date.now()) {
	mark(roundId, { resumedAt: at });
}

/** A score of the round changed (a new hole, or an edit). */
export function noteScoresChanged(roundId: string, at = Date.now()) {
	mark(roundId, { changedAt: at });
}

export function useRoundMarks(): RoundMarks | null {
	return parseMarks(useSyncExternalStore(subscribeMarks, marksText));
}

// Profile: reminders on (default) or off.

const preferenceListeners = new Set<() => void>();
const subscribePreference = subscriber(preferenceListeners);

export function remindersOn(): boolean {
	return readPreference(PREFERENCE_KEYS.roundReminder) !== "off";
}

export function setRemindersOn(on: boolean): boolean {
	const saved = writePreference(
		PREFERENCE_KEYS.roundReminder,
		on ? "on" : "off",
	);
	notify(preferenceListeners);
	return saved;
}

export function useRemindersOn(): boolean {
	return useSyncExternalStore(subscribePreference, remindersOn);
}

// The system permission: unknown until read, then read again on each return
// to the app (Settings may have changed it) and after every ask.

let granted: boolean | undefined;
const permissionListeners = new Set<() => void>();
const subscribePermission = subscriber(permissionListeners);

function setGranted(value: boolean) {
	if (granted === value) return;
	granted = value;
	notify(permissionListeners);
}

export async function readReminderPermission(): Promise<boolean> {
	const current = await Notifications.getPermissionsAsync();
	setGranted(current.granted);
	return current.granted;
}

export function useReminderPermission(): boolean | undefined {
	useEffect(() => {
		readReminderPermission().catch(() => {});
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active") readReminderPermission().catch(() => {});
		});
		return () => sub.remove();
	}, []);
	return useSyncExternalStore(subscribePermission, () => granted);
}

async function request(channel: string): Promise<boolean> {
	await ensureChannel(channel);
	const answer = await Notifications.requestPermissionsAsync();
	setGranted(answer.granted);
	return answer.granted;
}

/**
 * Asks for the permission once on this phone, after `explain` (our one-line
 * reason) says yes. Never again once asked, and never when the system already
 * has an answer. True when reminders can be shown.
 */
export async function askReminderPermissionOnce(
	explain: () => Promise<boolean>,
	channel: string,
): Promise<boolean> {
	if (await readReminderPermission()) return true;
	const current = await Notifications.getPermissionsAsync();
	if (
		!current.canAskAgain ||
		readPreference(PREFERENCE_KEYS.roundReminderAsked) === "yes"
	) {
		return false;
	}
	writePreference(PREFERENCE_KEYS.roundReminderAsked, "yes");
	if (!(await explain())) return false;
	return request(channel);
}

/** Profile turned reminders on: asks the system if it never has. */
export async function requestReminderPermission(
	channel: string,
): Promise<"granted" | "denied"> {
	if (await readReminderPermission()) return "granted";
	const current = await Notifications.getPermissionsAsync();
	if (!current.canAskAgain) return "denied";
	return (await request(channel)) ? "granted" : "denied";
}
