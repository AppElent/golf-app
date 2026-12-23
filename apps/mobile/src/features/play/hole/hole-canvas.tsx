import { HAS_MAP_IMAGERY } from "../../location/map/map-imagery";
import type { HoleCanvasProps } from "./hole-canvas-props";
import { HoleSatellite } from "./hole-satellite";
import { HoleSchematic } from "./hole-schematic";

export function HoleCanvas(props: HoleCanvasProps) {
	return HAS_MAP_IMAGERY ? (
		<HoleSatellite {...props} />
	) : (
		<HoleSchematic {...props} />
	);
}
