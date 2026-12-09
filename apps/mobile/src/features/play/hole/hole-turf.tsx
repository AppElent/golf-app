import type { LatLng } from "@fairway/core/geo";
import type { Projector } from "@fairway/core/hole-projection";
import type { HoleGeometry } from "@fairway/core/hole-view";
import { Path, Rect } from "react-native-svg";
import { course } from "../../../theme";

type Ring = ReadonlyArray<LatLng>;

/** Stable key from a ring's own first point (OSM rings have no ids). */
const ringKey = (ring: Ring) =>
	ring.length > 0 ? `${ring[0].lat},${ring[0].lng},${ring.length}` : "empty";

/** A hole's ground drawn from its own geometry, inside an `Svg`. */
export function HoleTurf({
	geometry,
	projector,
}: {
	geometry: HoleGeometry;
	projector: Projector;
}) {
	const path = (ring: Ring) =>
		ring.length === 0
			? ""
			: `${ring
					.map((p, i) => {
						const s = projector.project(p);
						return `${i === 0 ? "M" : "L"}${s.x.toFixed(1)} ${s.y.toFixed(1)}`;
					})
					.join(" ")} Z`;
	return (
		<>
			<Rect width="100%" height="100%" fill={course.rough} />
			{geometry.fairways.map((r) => (
				<Path key={`f${ringKey(r)}`} d={path(r)} fill={course.fairway} />
			))}
			{geometry.tees.map((r) => (
				<Path key={`t${ringKey(r)}`} d={path(r)} fill={course.tee} />
			))}
			{geometry.water.map((r) => (
				<Path key={`w${ringKey(r)}`} d={path(r)} fill={course.water} />
			))}
			{geometry.bunkers.map((r) => (
				<Path key={`b${ringKey(r)}`} d={path(r)} fill={course.bunker} />
			))}
			{geometry.greens.map((r) => (
				<Path key={`g${ringKey(r)}`} d={path(r)} fill={course.greenFill} />
			))}
		</>
	);
}
