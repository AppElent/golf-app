/**
 * Height and wind for plays-like distances (APP-237), from Open-Meteo.
 *
 * Public data, not account data, so it stays out of Convex and the query
 * cache, like the release notes. Kept in memory for this launch: a hole's
 * heights never change, the wind is asked again after 15 minutes. Nothing
 * waits for it: until it arrives, offline, or when it fails, Play shows the
 * plain distances. Only course points are sent, never where the player is.
 */
import type { LatLng } from "@fairway/core/geo";
import {
	type ElevationSample,
	elevationGrid,
	fetchElevations,
	fetchWind,
	type Wind,
} from "@fairway/core/plays-like";
import { useEffect, useState } from "react";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";

const WIND_TTL_MS = 15 * 60_000;
const TIMEOUT_MS = 10_000;

/** A slow network on the course shows the plain distances, not a spinner. */
async function fetchWithTimeout(url: string) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
	try {
		const response = await fetch(url, {
			signal: controller.signal,
			headers: { accept: "application/json" },
		});
		if (!response.ok) return { ok: false, json: async () => null };
		const body: unknown = await response.json();
		return { ok: true, json: async () => body };
	} finally {
		clearTimeout(timer);
	}
}

const heights = new Map<string, Promise<ElevationSample[] | null>>();
const winds = new Map<string, { at: number; wind: Promise<Wind | null> }>();

function loadHeights(key: string, holeLine: ReadonlyArray<LatLng>) {
	let pending = heights.get(key);
	if (!pending) {
		pending = fetchElevations(fetchWithTimeout, elevationGrid(holeLine)).then(
			(samples) => {
				// A failure is forgotten, so the next visit tries again.
				if (!samples) heights.delete(key);
				return samples;
			},
		);
		heights.set(key, pending);
	}
	return pending;
}

/** The wind is the same across a course: one entry per ~1 km square. */
const windKey = (at: LatLng) => `${at.lat.toFixed(2)},${at.lng.toFixed(2)}`;

/** The wind for a point, and when that answer goes stale. */
function loadWind(at: LatLng, now: number) {
	const key = windKey(at);
	const cached = winds.get(key);
	if (cached && now - cached.at < WIND_TTL_MS) {
		return { wind: cached.wind, staleAt: cached.at + WIND_TTL_MS };
	}
	const wind = fetchWind(fetchWithTimeout, at).then((w) => {
		if (!w) winds.delete(key);
		return w;
	});
	winds.set(key, { at: now, wind });
	return { wind, staleAt: now + WIND_TTL_MS };
}

/** Test seam: forget everything loaded. */
export function resetPlayConditionsForTests() {
	heights.clear();
	winds.clear();
}

export interface PlayConditions {
	samples: ElevationSample[] | null;
	wind: Wind | null;
}

const NONE: PlayConditions = { samples: null, wind: null };

/**
 * The conditions for the shown hole: heights and wind, or none. `null` hole
 * (no map), `enabled` false (turned off, offline) or either request failing
 * give none, so the real distance shows.
 */
export function usePlayConditions(
	hole: { key: string; holeLine: ReadonlyArray<LatLng>; green: LatLng } | null,
	enabled: boolean,
): PlayConditions {
	const [state, setState] = useState<{ key: string } & PlayConditions>({
		key: "",
		...NONE,
	});
	const key = hole?.key ?? "";
	const line = hole?.holeLine;
	const green = hole?.green;
	const [tick, setTick] = useState(0);

	// Turned off or offline: forget what was shown, so a return after a while
	// waits for fresh conditions instead of showing the old wind.
	useEffect(() => {
		if (!enabled) setState((s) => (s.key ? { key: "", ...NONE } : s));
	}, [enabled]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the hole's key stands for its line and green; tick asks for the wind again.
	useEffect(() => {
		if (!enabled || !key || !line || line.length < 2 || !green) return;
		let live = true;
		const now = Date.now();
		const wind = loadWind(green, now);
		// Ask again when this wind goes stale, whichever square it came from.
		const refresh = setTimeout(
			() => setTick((n) => n + 1),
			Math.max(wind.staleAt - now, 1000),
		);
		Promise.all([loadHeights(key, line), wind.wind]).then(([samples, w]) => {
			// Both or neither: half the conditions would still move the club.
			if (live) {
				setState({ key, samples, wind: w });
			}
		});
		return () => {
			live = false;
			clearTimeout(refresh);
		};
	}, [enabled, key, tick]);

	return enabled && state.key === key && state.samples && state.wind
		? state
		: NONE;
}

/** Plays-like is on unless Play's menu turned it off. Kept on this phone. */
export function usePlaysLikeSetting() {
	const [on, setOn] = useState(
		() => readPreference(PREFERENCE_KEYS.playsLike) !== "off",
	);
	return {
		playsLikeOn: on,
		setPlaysLikeOn: (next: boolean) => {
			setOn(next);
			writePreference(PREFERENCE_KEYS.playsLike, next ? "on" : "off");
		},
	};
}
