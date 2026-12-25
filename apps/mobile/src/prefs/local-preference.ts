/**
 * What the phone has to know before it can draw a frame.
 *
 * Local because language and appearance belong to this phone rather than the
 * account: they apply while Clerk resolves a cached session, while Convex is
 * unreachable, and on the signed-out screens. Synchronous because the first
 * frame after a cold start has to be the right one.
 *
 * `expo-sqlite/kv-store` is the only Expo persistence module with a synchronous
 * read (`getItemSync`); `expo-secure-store` only has `getItemAsync`.
 *
 * A store that will not open means a forgotten preference, not an error, so
 * every reader treats `null` as "never chosen". The `try` blocks cover reading
 * and writing, not the import: a client whose native side predates `expo-sqlite`
 * throws on load and needs a rebuilt dev client.
 */
import Storage from "expo-sqlite/kv-store";

export const PREFERENCE_KEYS = {
	locale: "fairway:locale",
	statsPeriod: "fairway:stats-period",
	statsCourse: "fairway:stats-course",
	appearance: "fairway:appearance",
	/** Opt-in: keep tracking position while the phone is locked during a round. */
	backgroundLocation: "fairway:background-location",
	/** iOS showed its only "Change to Always" prompt, so it will not ask again. */
	alwaysLocationAsked: "fairway:always-location-asked",
	/** How much the target ring on Play magnifies the map. */
	ringZoom: "fairway:ring-zoom",
	/** Pin presets for the active round, indexed by hole. */
	pins: "fairway:round-pins",
	/** "off" when Play's menu turned plays-like distances off (APP-237). */
	playsLike: "fairway:plays-like",
	/** The release "What's new" last showed after an update (`seenReleaseKey`). */
	whatsNewSeen: "fairway:whats-new-seen",
	/** "off" when Profile turned the open-round reminder off (APP-2062). */
	roundReminder: "fairway:round-reminder",
	/** Play asked once for the notification permission behind that reminder. */
	roundReminderAsked: "fairway:round-reminder-asked",
	/** The open round's last score change and last resume, as JSON. */
	roundReminderMarks: "fairway:round-reminder-marks",
	/** This phone finished or skipped the first run (APP-1247). */
	firstRunSeen: "fairway:first-run-seen",
	/** "on" while the simulator records GPS traces for shot detection (APP-2070). */
	traceRecording: "fairway:trace-recording",
} as const;

type PreferenceKey = (typeof PREFERENCE_KEYS)[keyof typeof PREFERENCE_KEYS];

/** What was stored under this key, or `null` if nothing readable was. */
export function readPreference(key: PreferenceKey): string | null {
	try {
		return Storage.getItemSync(key);
	} catch {
		return null;
	}
}

export function writePreference(key: PreferenceKey, value: string) {
	try {
		Storage.setItemSync(key, value);
		return true;
	} catch {
		// Ignored: the next launch falls back to this preference's default.
		return false;
	}
}
