import type { LatLng } from "@fairway/core/geo";
import type { StartMarker } from "./hole-canvas-props";

/** Shot to shot, then on to the ball when you stand at it. */
export function shotTrail(
	shots: readonly LatLng[],
	player: LatLng,
	start: StartMarker,
): readonly LatLng[] {
	return start.kind === "player" ? [...shots, player] : shots;
}
