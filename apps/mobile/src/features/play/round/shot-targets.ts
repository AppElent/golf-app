import { type Club, playingDistance } from "@fairway/core/club-suggest";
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
	const point = along((near * 2) / 3);
	if (near > 0 && pointInPolygon(point, greenRing)) return point;
	// A concave outline can put its centroid outside. Choose an interior
	// point near the requested end, moving inward from the nearest edge.
	const desired = along(8);
	const candidates = greenRing
		.map((a, i) => interpolate(a, greenRing[(i + 1) % greenRing.length], 0.5))
		.flatMap((mid) => [
			interpolate(mid, green, 0.25),
			interpolate(mid, green, -0.05),
		])
		.filter((p) => pointInPolygon(p, greenRing));
	return (
		candidates.sort(
			(a, b) => haversineMeters(a, desired) - haversineMeters(b, desired),
		)[0] ?? green
	);
}

export type LayUp = { kind: "water" | "leave"; meters: number; at: LatLng };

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
	bag: readonly Club[],
): LayUp[] {
	const line = lineOfPlay(player, pin, geometry.holeLine);
	const choices: LayUp[] = [];
	const hazards = [...geometry.water, ...geometry.bunkers];
	const reach = Math.max(0, ...bag.map(playingDistance));
	function playable(at: LatLng) {
		const shot = haversineMeters(player, at);
		return (
			shot > 5 &&
			shot <= reach &&
			!hazards.some((ring) => pointInPolygon(at, ring))
		);
	}
	// A ditch at the tee, a GPS fix in water or a bunker at the intended
	// landing must not hide a later crossing that we can actually lay up to.
	const entries = geometry.water
		.flatMap((ring) => {
			const firstEntry = pointInPolygon(player, ring) ? 1 : 0;
			return polylineCrossings(line, ring)
				.filter((_, i) => i % 2 === firstEntry)
				.map((entry) => locateOnPolyline(entry, line).along);
		})
		.sort((a, b) => a - b);
	for (const entry of entries) {
		if (entry <= WATER_MARGIN_M) continue;
		const at = pointAlongPolyline(line, entry - WATER_MARGIN_M);
		if (!playable(at)) continue;
		choices.push({ kind: "water", meters: WATER_MARGIN_M, at });
		break;
	}
	for (const distance of [50, 75, 100, 125]) {
		const meters = units === "yd" ? distance / metersToYards(1) : distance;
		const at = leaveDistance(line, pin, meters);
		if (at && playable(at)) choices.push({ kind: "leave", meters, at });
	}
	return choices;
}
