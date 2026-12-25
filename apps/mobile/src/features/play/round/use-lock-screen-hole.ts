import type { Units } from "@fairway/core/format";
import type { LatLng } from "@fairway/core/geo";
import type { HoleAnchors } from "@fairway/core/hole-view";
import * as Linking from "expo-linking";
import { useEffect } from "react";
import { fmt, useI18n } from "../../../i18n";
import { liveHolePosition, setLiveHole } from "../../live/hole/live-hole";
import { useBackgroundLocationWhilePlaying } from "../../location/background/background-location";
import { useBackgroundLocationActive } from "../../location/background/background-location-preference";
import { lockScreenHole } from "./play-model";
import type { PlayConditions } from "./use-play-conditions";

/**
 * Keeps the lock screen on this hole while playing: background tracking and the
 * Live Activity showing the current hole's distances, for as long as "GPS
 * while locked" is on and Always is allowed. Never for a simulated round
 * (`enabled` off): the lock screen would show made-up distances.
 */
export function useLockScreenHole({
	anchors,
	conditions,
	meta,
	holeTitle,
	courseName,
	score,
	units,
	position,
	enabled,
}: {
	anchors: HoleAnchors | null;
	conditions: PlayConditions;
	meta: { ref: string; par: number; strokeIndex: number } | undefined;
	holeTitle: string;
	courseName: string;
	/** The owner's score so far, from `scoreSoFar`. */
	score: string;
	units: Units;
	position: LatLng | null;
	enabled: boolean;
}) {
	const { t } = useI18n();
	const active = useBackgroundLocationActive();
	const canShow = enabled && active && !!anchors && !!meta;
	useBackgroundLocationWhilePlaying(
		{ title: t.play.trackingTitle, body: t.play.trackingBody },
		{ enabled, active },
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: per hole, score and language
	useEffect(() => {
		// Nothing would update it while locked, and stale distances mislead.
		if (!canShow || !anchors || !meta) {
			setLiveHole(null);
			return;
		}

		setLiveHole(
			lockScreenHole({
				anchors,
				title: holeTitle,
				holeRef: meta.ref,
				detail: `${fmt(t.play.holeMeta, { par: meta.par, si: meta.strokeIndex })} · ${courseName}`,
				par: fmt(t.play.holePar, { par: meta.par }),
				score,
				units,
				labels: t.play,
				conditions,
				url: Linking.createURL("/play"),
			}),
		);
	}, [anchors, conditions, holeTitle, score, units, t, canShow]);
	useEffect(() => () => setLiveHole(null), []);
	// Real fixes only: the tee fallback would read as where the player stands.
	// Switched on mid-round it takes the fix there is: standing at the ball
	// brings no new one.
	// biome-ignore lint/correctness/useExhaustiveDependencies: replay a stationary fix when the hole becomes available
	useEffect(() => {
		if (position && canShow) liveHolePosition(position, "foreground");
	}, [position?.lat, position?.lng, canShow]);
}
