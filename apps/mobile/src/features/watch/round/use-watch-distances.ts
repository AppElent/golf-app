import type { LatLng } from "@fairway/core/geo";
import { greenNumbers, type HoleAnchors } from "@fairway/core/hole-view";
import { useEffect } from "react";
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
	onTee,
}: {
	roundId: string;
	holeIndex: number;
	anchors: HoleAnchors | null;
	/** The phone's position when it is on this hole, else null. */
	fix: LatLng | null;
	/** The next-tee offer is showing. */
	onTee: boolean;
}) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: on a new fix, hole or offer only
	useEffect(() => {
		setWatchDistances(
			anchors && fix
				? {
						roundId,
						holeIndex,
						numbers: greenNumbers(fix, anchors),
						at: Date.now(),
						onTee,
					}
				: null,
		);
	}, [roundId, holeIndex, anchors, fix?.lat, fix?.lng, onTee]);
	useEffect(() => () => setWatchDistances(null), []);
}
