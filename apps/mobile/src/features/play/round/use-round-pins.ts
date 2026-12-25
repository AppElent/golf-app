import { useState } from "react";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";
import type { Pin } from "./shot-targets";

function readPins(roundId: string): Pin[] {
	try {
		const saved = JSON.parse(readPreference(PREFERENCE_KEYS.pins) ?? "null");
		if (saved?.roundId === roundId && Array.isArray(saved.pins)) {
			return saved.pins.map((pin: unknown) =>
				pin === "front" || pin === "back" ? pin : "center",
			);
		}
	} catch {
		// An unreadable preference leaves the flags at the centre.
	}
	return [];
}

/** PlayHole remounts on a new round. Keep just the last round on disk. */
export function useRoundPins(roundId: string, holeIndex: number) {
	const [pins, setPins] = useState(() => readPins(roundId));
	function setPin(pin: Pin) {
		const next = pins.slice();
		next[holeIndex] = pin;
		setPins(next);
		writePreference(
			PREFERENCE_KEYS.pins,
			JSON.stringify({ roundId, pins: next }),
		);
	}
	return { pin: pins[holeIndex] ?? "center", setPin };
}
