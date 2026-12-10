import type { LatLng } from "@fairway/core/geo";
import type { Point, Projector } from "@fairway/core/hole-projection";
import { useState } from "react";
import { Gesture } from "react-native-gesture-handler";
import { haptics } from "../../../feedback/haptics";
import { type AimArea, clampToArea } from "./aim-layout";

/** How far above the fingertip the ring rides, so you see what you aim at. */
const RING_LIFT = 84;
/** Less movement than this is a tap. */
const TAP_SLOP = 8;
/** A slow press without movement is still a tap. */
const TAP_MAX_MS = 10_000;

/** One finger aims: a tap puts the ring there, a drag carries it. */
export function useAimGestures({
	projector,
	area,
	onTargetChange,
	onTap,
}: {
	projector: Projector | null;
	area: AimArea;
	onTargetChange: (target: LatLng) => void;
	onTap: (at: LatLng) => void;
}) {
	const [finger, setFinger] = useState<Point | null>(null);
	const drag = Gesture.Pan()
		.runOnJS(true)
		.maxPointers(1)
		.minDistance(TAP_SLOP)
		.onStart(() => haptics.selectionChanged())
		.onUpdate(({ x, y }) => {
			if (!projector) return;
			setFinger({ x, y });
			onTargetChange(
				projector.unproject(clampToArea({ x, y: y - RING_LIFT }, area)),
			);
		})
		.onFinalize(() => setFinger(null));
	const tap = Gesture.Tap()
		.runOnJS(true)
		.maxDistance(TAP_SLOP)
		.maxDuration(TAP_MAX_MS)
		.onEnd(({ x, y }, success) => {
			if (!projector || !success) return;
			haptics.selectionChanged();
			// Beside the column the map makes room (`shiftIntoReach`).
			onTap(projector.unproject({ x, y: clampToArea({ x, y }, area).y }));
		});
	return { finger, drag, tap };
}
