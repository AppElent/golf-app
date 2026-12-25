import type { LatLng } from "@fairway/core/geo";
import { greenNumbers, type HoleAnchors } from "@fairway/core/hole-view";
import { useEffect, useMemo } from "react";
import { setWatchDistances } from "./watch-round-store";

/**
 * The play screen's distances for Fairway Watch: Front, Center and Back from
 * the fix on this hole. No fix on the hole (or no map) leaves the watch's
 * distances empty ("–"); leaving the play screen does too.
 */
export function useWatchDistances({
	roundId,
	holeIndex,
	anchors,
	fix,
	playsMeters,
	onTee,
}: {
	roundId: string;
	holeIndex: number;
	anchors: HoleAnchors | null;
	/** The phone's position when it is on this hole, else null. */
	fix: LatLng | null;
	playsMeters: number | null;
	/** The next-tee offer is showing. */
	onTee: boolean;
}) {
	// A weather refresh is not a newer GPS fix.
	// biome-ignore lint/correctness/useExhaustiveDependencies: timestamp only a change of position or hole
	const at = useMemo(
		() => Date.now(),
		[roundId, holeIndex, fix?.lat, fix?.lng],
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: fix is identified by its coordinates
	useEffect(() => {
		setWatchDistances(
			anchors && fix
				? {
						roundId,
						holeIndex,
						numbers: greenNumbers(fix, anchors),
						at,
						playsMeters,
						onTee,
					}
				: null,
		);
	}, [roundId, holeIndex, anchors, fix?.lat, fix?.lng, at, playsMeters, onTee]);
	useEffect(() => () => setWatchDistances(null), []);
}
