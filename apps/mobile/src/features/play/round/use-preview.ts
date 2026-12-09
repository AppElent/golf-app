import type { LatLng } from "@fairway/core/geo";
import { useEffect } from "react";
import { isPreview, type MappedHole } from "./play-model";
import { useHoleState } from "./use-hole-state";

/**
 * Whether the shown hole is only a preview, or becomes the one to play.
 * Decided once, when the player goes to the hole: later fixes, or losing GPS
 * on return from the lock screen, must not save a preview as the hole in play.
 * Walking on is for the next-tee offer, or another tap on the arrows.
 */
export function usePreview({
	currentIndex,
	holeIndex,
	position,
	current,
	shown,
	enabled,
	play,
}: {
	currentIndex: number;
	holeIndex: number;
	position: LatLng | null;
	current: MappedHole;
	shown: MappedHole;
	/** Off in simulation mode, where every hole is there to play. */
	enabled: boolean;
	play: (holeIndex: number) => void;
}): boolean {
	const browsing = holeIndex !== currentIndex;
	const [preview] = useHoleState(
		`${currentIndex}>${holeIndex}`,
		() => browsing && enabled && isPreview(position, current, shown),
	);
	const playsShown = browsing && !preview;
	// biome-ignore lint/correctness/useExhaustiveDependencies: when the shown hole becomes the one to play
	useEffect(() => {
		if (playsShown) play(holeIndex);
	}, [playsShown, holeIndex]);
	return preview;
}
