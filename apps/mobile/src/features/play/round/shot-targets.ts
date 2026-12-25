import { metersToYards, type Units } from "@fairway/core/format";
import {
	haversineMeters,
	interpolate,
	type LatLng,
	locateOnPolyline,
	pointAlongPolyline,
	pointInPolygon,
	polylineCrossings,
} from "@fairway/core/geo";
import {
	type HoleAnchors,
	type HoleGeometry,
	lineOfPlay,
} from "@fairway/core/hole-view";

export type Pin = "front" | "center" | "back";

/** The approach is fixed for the hole. Walking around the green must never move the pin. */
export function pinPoint(
	{ tee, green, greenRing }: HoleAnchors,
	line: LatLng[] | undefined,
	pin: Pin,
) {
	if (pin === "center") return green;
	const approach = line?.findLast((p) => haversineMeters(p, green) > 30) ?? tee;
	const length = haversineMeters(approach, green);
	if (!length) return green;
	const direction = pin === "front" ? 1 : -1;
	const along = (m: number) =>
		interpolate(green, approach, (direction * m) / length);
	if (!greenRing) return along(8);
	// Find the edge even if the ray meets a vertex of the outline.
	let near = 0,
		far = Math.max(...greenRing.map((p) => haversineMeters(green, p)));
	for (let i = 0; i < 14; i++) {
		const mid = (near + far) / 2;
		if (pointInPolygon(along(mid), greenRing)) near = mid;
		else far = mid;
	}
	return along((near * 2) / 3);
}

export type LayUp = { kind: "water" | "leave"; distance: number; at: LatLng };

/** Find the point whose straight second shot matches the label, even on a bend. */
function leaveDistance(line: LatLng[], pin: LatLng, meters: number) {
	if (haversineMeters(line[0], pin) <= meters) return null;
	const end = line.findIndex((p) => haversineMeters(p, pin) <= meters);
	if (end < 1) return null;
	let outside = line[end - 1],
		inside = line[end];
	for (let i = 0; i < 16; i++) {
		const mid = interpolate(outside, inside, 0.5);
		if (haversineMeters(mid, pin) > meters) outside = mid;
		else inside = mid;
	}
	return inside;
}

const WATER_MARGIN_M = 15;

export function layUps(
	player: LatLng,
	pin: LatLng,
	geometry: Pick<HoleGeometry, "holeLine" | "water" | "bunkers">,
	units: Units,
): LayUp[] {
	const line = lineOfPlay(player, pin, geometry.holeLine);
	const choices: LayUp[] = [];
	const first = Math.min(
		...geometry.water.flatMap((ring) => {
			const entry = polylineCrossings(line, ring)[0];
			return entry ? [locateOnPolyline(entry, line).along] : [];
		}),
	);
	if (Number.isFinite(first) && first > WATER_MARGIN_M) {
		choices.push({
			kind: "water",
			distance: WATER_MARGIN_M,
			at: pointAlongPolyline(line, first - WATER_MARGIN_M),
		});
	}
	for (const distance of [50, 75, 100, 125]) {
		const at = leaveDistance(
			line,
			pin,
			units === "yd" ? distance / metersToYards(1) : distance,
		);
		if (at) choices.push({ kind: "leave", distance, at });
	}
	const hazards = [...geometry.water, ...geometry.bunkers];
	return choices.filter(
		({ at }) =>
			haversineMeters(player, at) > 5 &&
			!hazards.some((ring) => pointInPolygon(at, ring)),
	);
}
