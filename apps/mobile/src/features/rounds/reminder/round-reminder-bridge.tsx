/**
 * Keeps the open-round reminder in step with the live round (APP-2062), and
 * opens that round's finish dialog when the golfer taps it. Mounted once in
 * the signed-in shell, below the session gate, so it only runs for the
 * account Convex confirmed.
 */
import * as Notifications from "expo-notifications";
import { type Href, usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { api } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { useI18n } from "../../../i18n";
import { reportError } from "../../../monitoring/report";
import { useSimulationMode } from "../../simulation/mode/use-simulation-mode";
import {
	allowRoundReminder,
	noteReminderOpening,
	noteScoresChanged,
	reminderTime,
	syncReminder,
	tappedReminderUrl,
	useReminderPermission,
	useRemindersOn,
	useRoundMarks,
} from "./round-reminder";

// The reminder is for a phone in a pocket: with Fairway open, it shows nothing.
Notifications.setNotificationHandler({
	handleNotification: async () => ({
		shouldPlaySound: false,
		shouldSetBadge: false,
		shouldShowBanner: false,
		shouldShowList: false,
	}),
});

type WatchedScore = { updatedAt?: number };

/** What a score change looks like to the reminder: any result, any hole. */
function scoresKey(scores: readonly object[]): string {
	return JSON.stringify(scores);
}

/**
 * Scores in `next` that are new or changed since `last` and carry no server
 * save time: only for those is the moment this phone saw them the best guess.
 * A stamped score already says when it was saved, however late it arrives.
 */
function unstampedChange(last: string, next: readonly WatchedScore[]): boolean {
	const before = new Set(
		(JSON.parse(last) as object[]).map((score) => JSON.stringify(score)),
	);
	return next.some(
		(score) =>
			score.updatedAt === undefined && !before.has(JSON.stringify(score)),
	);
}

export function RoundReminderBridge() {
	const { t } = useI18n();
	const router = useRouter();
	const pathname = usePathname();
	const { simulating, setSimulating } = useSimulationMode();
	// The real round, also while a practice round is simulated.
	const active = useLiveQuery(api.rounds.active, {});
	const on = useRemindersOn();
	const granted = useReminderPermission();
	const marks = useRoundMarks();
	const roundId = active?.round._id;

	// Mounted for a signed-in account: a sign-out's forget no longer holds.
	useEffect(() => {
		allowRoundReminder();
	}, []);

	// An edit keeps a score's creation time. A score the server stamped with
	// `updatedAt` says when it was saved (APP-2090); for one without (a write
	// before that existed), note when this phone saw the change. The first
	// answer after a launch is where the app starts watching, not a change.
	const key = active ? scoresKey(active.scores) : null;
	const seen = useRef<{ roundId: string; key: string } | null>(null);
	useEffect(() => {
		if (!roundId || key === null) return;
		const last = seen.current;
		seen.current = { roundId, key };
		if (
			last?.roundId === roundId &&
			last.key !== key &&
			unstampedChange(last.key, JSON.parse(key) as WatchedScore[])
		) {
			noteScoresChanged(roundId);
		}
	}, [roundId, key]);

	const at =
		active && on && granted ? reminderTime(active, marks, Date.now()) : null;
	const { title, body, channel } = t.play.reminder;
	// Loading the round or the permission: leave what is scheduled alone.
	const loading = active === undefined || (on && granted === undefined);

	useEffect(() => {
		if (loading) return;
		syncReminder(roundId && at !== null ? { roundId, at } : null, {
			title,
			body,
			channel,
		}).catch(reportError);
	}, [loading, roundId, at, title, body, channel]);

	const response = Notifications.useLastNotificationResponse();
	const handled = useRef<string | null>(null);
	useEffect(() => {
		const url = tappedReminderUrl(response);
		if (!url || !response) return;
		const id = `${response.notification.request.identifier}:${response.notification.date}`;
		if (handled.current === id) return;
		handled.current = id;
		Notifications.clearLastNotificationResponse();
		// Already on the scorecard, the push may land in place without a new
		// mount to end the wait: nothing is pending then.
		if (pathname !== "/scorecard") noteReminderOpening();
		// The reminder is for the real round: leave a practice round first, so
		// the scorecard finishes the round the reminder was for.
		if (simulating) setSimulating(false);
		router.push(url as Href);
	}, [response, router, pathname, simulating, setSimulating]);

	return null;
}
