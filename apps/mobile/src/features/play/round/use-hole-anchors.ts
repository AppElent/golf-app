import { holeAnchors } from "@fairway/core/hole-view";
import { useMemo } from "react";
import type { CourseDetail } from "../../courses/course-detail";

/** One hole of the round on the map; `holeIndex` is null for no hole. */
export function useHoleAnchors(
	holeRefs: readonly string[],
	detail: CourseDetail | null,
	holeIndex: number | null,
	teeMarker: string | undefined,
) {
	const ref = holeIndex === null ? undefined : holeRefs[holeIndex];
	const geometry =
		ref === undefined
			? null
			: (detail?.geometry.find((g) => g.ref === ref) ?? null);
	const anchors = useMemo(
		() => (geometry ? holeAnchors(geometry, teeMarker) : null),
		[geometry, teeMarker],
	);
	return {
		geometry,
		anchors,
		/** Changes when play moves to another hole: per-hole state resets on it. */
		holeKey: `${ref}|${anchors?.green.lat}|${anchors?.green.lng}`,
	};
}
