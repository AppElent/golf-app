import type { LatLng } from "@fairway/core/geo";
import * as Location from "expo-location";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { fixReading } from "../location-fix";

type PositionState =
	| { status: "unknown" }
	| { status: "denied" }
	/** Permission granted but no fix (services off, no signal). */
	| { status: "unavailable" }
	| { status: "locating" }
	| {
			status: "ready";
			position: LatLng;
			accuracyMeters: number | null;
			/** When the fix was taken, ms since the epoch. */
			at: number;
	  };

/** Older than this, a fix no longer says where the player is. */
const FIX_MAX_AGE_MS = 10 * 60_000;
/** How often a passive screen in focus checks again. */
const REFRESH_MS = FIX_MAX_AGE_MS / 2;

const readyState = (fix: Location.LocationObject): PositionState => ({
	status: "ready",
	...fixReading(fix),
	at: fix.timestamp,
});

const isFresh = (state: PositionState) =>
	state.status === "ready" && Date.now() - state.at < FIX_MAX_AGE_MS;

/**
 * `passive`: for screens that only use a fix the player already allowed, such
 * as Home (APP-1247). It never shows Android's location settings dialog, and
 * it checks permission and the fix again when the screen comes back into
 * focus or the app to the foreground, and every five minutes in between.
 */
export function useCurrentPosition({
	passive = false,
}: {
	passive?: boolean;
} = {}) {
	const [state, setState] = useState<PositionState>({ status: "unknown" });

	const locate = useCallback(async () => {
		// A fresh fix stays on screen while a newer one is on its way.
		setState((prev) => (isFresh(prev) ? prev : { status: "locating" }));
		try {
			const last = await Location.getLastKnownPositionAsync({
				maxAge: FIX_MAX_AGE_MS,
			});
			if (last) setState(readyState(last));
			const fresh = await Location.getCurrentPositionAsync({
				// High uses GPS directly; Balanced makes Android ask the user to
				// turn on Google Location Accuracy first.
				accuracy: Location.Accuracy.High,
				mayShowUserSettingsDialog: !passive,
			});
			setState(readyState(fresh));
		} catch {
			// No fix (simulator without a location, services off).
			setState((prev) => (isFresh(prev) ? prev : { status: "unavailable" }));
		}
	}, [passive]);

	/** Asks for permission, then locates; says whether it may ask again. */
	const request = useCallback(async () => {
		const { granted, canAskAgain } =
			await Location.requestForegroundPermissionsAsync();
		if (granted) await locate();
		else setState({ status: "denied" });
		return { granted, canAskAgain };
	}, [locate]);

	/** Locates only when permission was already given; never asks. */
	const refresh = useCallback(() => {
		let cancelled = false;
		Location.getForegroundPermissionsAsync().then(({ granted }) => {
			if (cancelled) return;
			if (granted) void locate();
			else if (passive) setState({ status: "denied" });
		});
		return () => {
			cancelled = true;
		};
	}, [locate, passive]);

	// Back from Settings, a permission given there takes effect.
	useEffect(() => {
		if (passive) return;
		const stop = refresh();
		const listener = AppState.addEventListener("change", (next) => {
			if (next === "active") refresh();
		});
		return () => {
			stop();
			listener.remove();
		};
	}, [passive, refresh]);

	useFocusEffect(
		useCallback(() => {
			if (!passive) return;
			const stop = refresh();
			const listener = AppState.addEventListener("change", (next) => {
				if (next === "active") refresh();
			});
			// A screen left open while the player travels: a new fix before the
			// old one is too old to trust.
			const timer = setInterval(refresh, REFRESH_MS);
			return () => {
				stop();
				listener.remove();
				clearInterval(timer);
			};
		}, [passive, refresh]),
	);

	return { state, request };
}
