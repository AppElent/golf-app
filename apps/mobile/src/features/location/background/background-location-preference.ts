import * as Location from "expo-location";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";

/** Half-second reads while the iOS prompt may be up (15 s). */
const PROMPT_POLLS = 30;
/** Reads to give a prompt to appear before concluding there is none (2 s). */
const NO_PROMPT_POLLS = 4;

const listeners = new Set<() => void>();
/** Counts the choices made, so a slow prompt never undoes a later one. */
let choices = 0;

function store(on: boolean): boolean {
	const saved = writePreference(
		PREFERENCE_KEYS.backgroundLocation,
		on ? "on" : "off",
	);
	for (const listener of listeners) listener();
	return saved;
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

/** The preference, live: Play and Profile both change it. */
export function useBackgroundLocationPreferred(): boolean {
	return useSyncExternalStore(subscribe, backgroundLocationPreferred);
}

/**
 * Turn the preference on (asking for Always first) or off. Resolves to the
 * stored state, plus whether Always was refused: iOS asks for it only once, so
 * the user has to go to Settings.
 */
export async function setBackgroundLocationPreferred(
	on: boolean,
): Promise<{ on: boolean; needsSettings: boolean }> {
	const choice = ++choices;
	if (!on) {
		store(false);
		return { on: false, needsSettings: false };
	}
	// The system prompt takes the app out of "active" for as long as it is up.
	let prompted = false;
	let promptOpen = false;
	const appState = AppState.addEventListener("change", (state) => {
		promptOpen = state !== "active";
		prompted ||= promptOpen;
	});
	try {
		const fg = await Location.requestForegroundPermissionsAsync();
		if (!fg.granted) return { on: false, needsSettings: !fg.canAskAgain };
		const before = await Location.getBackgroundPermissionsAsync();
		prompted = false;
		let bg = await Location.requestBackgroundPermissionsAsync();
		// iOS resolves at once with "when in use" while its "Change to Always"
		// prompt is still up, and sends no event when it closes: re-read for a
		// while.
		for (
			let i = 0;
			!bg.granted && before.canAskAgain && i < PROMPT_POLLS;
			i++
		) {
			const answered = prompted && !promptOpen;
			await new Promise((r) => setTimeout(r, 500));
			bg = await Location.getBackgroundPermissionsAsync();
			if (answered || (!prompted && i + 1 >= NO_PROMPT_POLLS)) break;
		}
		if (choice !== choices) {
			return { on: backgroundLocationPreferred(), needsSettings: false };
		}
		if (!bg.granted) return { on: false, needsSettings: !promptOpen };
	} catch {
		return { on: false, needsSettings: false };
	} finally {
		appState.remove();
	}
	return { on: store(true), needsSettings: false };
}
