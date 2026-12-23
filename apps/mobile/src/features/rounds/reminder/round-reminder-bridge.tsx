/**
 * Keeps the open-round reminder in step with the live round (APP-2062), and
 * opens the finish dialog when the golfer taps it. Mounted once in the
 * signed-in shell, below the session gate.
 */
import * as Notifications from "expo-notifications";
import { type Href, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { api } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { useI18n } from "../../../i18n";
import { reportError } from "../../../monitoring/report";
import {
	cancelReminder,
	reminderTime,
	reminderUrl,
	syncReminder,
	useRemindersOn,
	useResumedAt,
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

export function RoundReminderBridge() {
	const { t } = useI18n();
	const router = useRouter();
	// The real round, also while a practice round is simulated.
	const active = useLiveQuery(api.rounds.active, {});
	const on = useRemindersOn();
	const resumedAt = useResumedAt(active?.round._id);
	const at = active && on ? reminderTime(active, resumedAt, Date.now()) : null;
	const { title, body, channel } = t.play.reminder;
	const loading = active === undefined;

	useEffect(() => {
		// Loading: leave whatever is scheduled until the round is known.
		if (loading) return;
		syncReminder(at, { title, body, channel }).catch(reportError);
	}, [loading, at, title, body, channel]);

	const response = Notifications.useLastNotificationResponse();
	const handled = useRef<string | null>(null);
	useEffect(() => {
		const url = reminderUrl(response);
		if (!url || !response) return;
		const id = response.notification.request.identifier;
		const key = `${id}:${response.notification.date}`;
		if (handled.current === key) return;
		handled.current = key;
		Notifications.clearLastNotificationResponse();
		router.push(url as Href);
	}, [response, router]);

	return null;
}

/** Signing out: this phone no longer reminds anyone of that round. */
export function forgetRoundReminder() {
	cancelReminder().catch(() => {});
}
