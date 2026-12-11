import * as Location from "expo-location";
import { useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";

/** Time between two reads of the permission while the iOS prompt may be up. */
const READ_EVERY_MS = 500;
/** Reads before giving up on a prompt that shows no sign of an answer (60 s). */
const ANSWER_READS = 120;

const listeners = new Set<() => void>();
/** Counts the choices made, so a slow prompt never undoes a later one. */
let choices = 0;

function store(on: boolean): boolean {
	const saved = writePreference(
		PREFERENCE_KEYS.backgroundLocation,
		on ? "on" : "off",
	);
	notify();
	return saved;
}

function notify() {
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function backgroundLocationPreferred(): boolean {
	return readPreference(PREFERENCE_KEYS.backgroundLocation) === "on";
}

/**
 * Whether the OS allows Always, as last read. False until a read answers, so
 * nothing shows on or starts before it is known.
 */
let alwaysAllowed = false;
/** Numbers the reads, so a slow one never undoes what came after it. */
let readings = 0;
let latestKnown = 0;
let whenMissing = () => {};

/**
 * Runs `run` on every read that finds Always missing, the launch read included
 * when set as the app loads. Not while it is unknown or could not be read.
 */
export function onAlwaysMissing(run: () => void) {
	whenMissing = run;
}

function learn(reading: number, allowed: boolean) {
	if (reading < latestKnown) return;
	latestKnown = reading;
	if (!allowed) whenMissing();
	if (allowed === alwaysAllowed) return;
	alwaysAllowed = allowed;
	notify();
}

async function readAlwaysAllowed(): Promise<void> {
	const reading = ++readings;
	try {
		const { granted } = await Location.getBackgroundPermissionsAsync();
		learn(reading, granted);
	} catch {
		// Keeps what was known.
	}
}

/**
 * Settles once the launch read has answered or failed. The splash waits for it,
 * so the switch does not jump from off to on on the first screen.
 */
export const alwaysReadAtLaunch = readAlwaysAllowed();
// Always can be withdrawn or given back in Settings at any time.
AppState.addEventListener("change", (state) => {
	if (state === "active") void readAlwaysAllowed();
});

function backgroundLocationActive(): boolean {
	return backgroundLocationPreferred() && alwaysAllowed;
}

/**
 * Whether "GPS while locked" works: chosen, and Always allowed. Live, for Play
 * and Profile. The choice stays stored while Always is withdrawn, so it works
 * again once Always is back.
 */
export function useBackgroundLocationActive(): boolean {
	return useSyncExternalStore(subscribe, backgroundLocationActive);
}

/**
 * iOS offers "Change to Always" once, until location is "not determined" again
 * (after "Allow Once", or "Ask Next Time" in Settings). Runs at launch, before
 * anything asks for location, and before each request here.
 */
export async function forgetAlwaysAskedIfReset(): Promise<void> {
	if (!alwaysAsked()) return;
	try {
		const { status } = await Location.getForegroundPermissionsAsync();
		if (status === Location.PermissionStatus.UNDETERMINED) {
			writePreference(PREFERENCE_KEYS.alwaysLocationAsked, "no");
		}
	} catch {
		// Keeps what was known.
	}
}

function alwaysAsked(): boolean {
	return readPreference(PREFERENCE_KEYS.alwaysLocationAsked) === "yes";
}

/**
 * Turn the preference on (asking for Always first) or off. Resolves to whether
 * it is on, plus whether Always was refused: iOS asks for it only once, so the
 * user has to go to Settings.
 */
export async function setBackgroundLocationPreferred(
	on: boolean,
): Promise<{ on: boolean; needsSettings: boolean }> {
	const choice = ++choices;
	if (!on) {
		store(false);
		return { on: false, needsSettings: false };
	}
	// iOS 27 sends nothing while a prompt is open, then "inactive" and "active"
	// right after each other, about half a second after the last one closes. Older
	// versions are "inactive" for as long as a prompt is up.
	let away = false;
	let closed = false;
	const appState = AppState.addEventListener("change", (state) => {
		away = state !== "active";
		closed = !away;
	});
	try {
		await forgetAlwaysAskedIfReset();
		const fg = await Location.requestForegroundPermissionsAsync();
		if (!fg.granted) return { on: false, needsSettings: !fg.canAskAgain };
		const before = await Location.getBackgroundPermissionsAsync();
		closed = false;
		let bg = await Location.requestBackgroundPermissionsAsync();
		// On iOS that resolves with "when in use" while the prompt is still up, and
		// an open prompt looks just like no prompt. So wait for it to close, unless
		// iOS has asked before and will not ask now.
		const mayBeOpen =
			Platform.OS === "ios" &&
			!before.granted &&
			before.canAskAgain &&
			!alwaysAsked();
		let answered = !before.canAskAgain;
		for (
			let i = 0;
			!bg.granted && !answered && choice === choices && i < ANSWER_READS;
			i++
		) {
			// Another prompt may follow the one that closed, so see it stay closed.
			const settled = !mayBeOpen || closed;
			await new Promise((r) => setTimeout(r, READ_EVERY_MS));
			bg = await Location.getBackgroundPermissionsAsync();
			answered = settled && !away;
		}
		if (mayBeOpen) {
			writePreference(PREFERENCE_KEYS.alwaysLocationAsked, "yes");
		}
		if (choice !== choices) {
			return { on: backgroundLocationActive(), needsSettings: false };
		}
		if (!bg.granted) return { on: false, needsSettings: answered };
	} catch {
		return { on: false, needsSettings: false };
	} finally {
		appState.remove();
	}
	learn(++readings, true);
	return { on: store(true), needsSettings: false };
}
