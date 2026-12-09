/**
 * Hole-only view: everything but this hole is dimmed. The clear area is a
 * corridor along the hole line plus a disc around the green. Map polygons
 * cannot blur, so the soft edge is a few dark layers whose clear areas grow.
 */
import {
	type LatLng,
	localToLatLng,
	locateOnPolyline,
	projectToLocal,
} from "@fairway/core/geo";
import { course } from "../../../theme";

const CORRIDOR_M = 48;
const GREEN_M = 51;
/** Where each layer's edge runs, in meters from the corridor's own edge. */
const LAYER_EDGES_M = [-11, -7, -2.5, 2.5, 7, 11];
const GRID_M = 8;
/** The dark reaches this far past the hole: further than you can pan. */
const REACH_M = 4000;

type Local = { x: number; y: number };

export interface HoleMask {
	/** The dark area's outer edge. */
	outer: LatLng[];
	/** One clear area per layer; each layer is drawn over the others. */
	clear: LatLng[][];
	/** The colour of one layer; all of them together make `course.holeMask`. */
	layerColor: string;
}

export function holeMask(
	holeLine: readonly LatLng[] | undefined,
	green: LatLng,
): HoleMask | null {
	if (!holeLine || holeLine.length < 2) return null;
	const line = holeLine.map((p) => projectToLocal(green, p));
	/** Meters outside the clear area; negative inside it. */
	const outside = (p: Local) =>
		Math.min(
			locateOnPolyline(localToLatLng(green, p), holeLine).offset - CORRIDOR_M,
			Math.hypot(p.x, p.y) - GREEN_M,
		);
	const margin = GREEN_M + Math.max(...LAYER_EDGES_M) + GRID_M * 2;
	const xs = [0, ...line.map((p) => p.x)];
	const ys = [0, ...line.map((p) => p.y)];
	const grid = sampleGrid(
		{ x: Math.min(...xs) - margin, y: Math.min(...ys) - margin },
		{ x: Math.max(...xs) + margin, y: Math.max(...ys) + margin },
		outside,
	);
	const corner = (x: number, y: number) =>
		localToLatLng(green, { x: x * REACH_M, y: y * REACH_M });
	return {
		outer: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)],
		clear: LAYER_EDGES_M.map((edge) =>
			contour(grid, edge).map((p) => localToLatLng(green, p)),
		),
		layerColor: layerColor(course.holeMask, LAYER_EDGES_M.length),
	};
}

/** What `layers` of one colour must be for the stack to look like `color`. */
export function layerColor(color: string, layers: number): string {
	const [r, g, b, alpha] = (color.match(/[\d.]+/g) ?? []).map(Number);
	return `rgba(${r}, ${g}, ${b}, ${(1 - (1 - alpha) ** (1 / layers)).toFixed(4)})`;
}

interface Grid {
	origin: Local;
	columns: number;
	rows: number;
	at: (column: number, row: number) => number;
}

function sampleGrid(min: Local, max: Local, value: (p: Local) => number): Grid {
	const columns = Math.ceil((max.x - min.x) / GRID_M) + 1;
	const rows = Math.ceil((max.y - min.y) / GRID_M) + 1;
	const values = Array.from({ length: columns * rows }, (_, i) =>
		value({
			x: min.x + (i % columns) * GRID_M,
			y: min.y + Math.floor(i / columns) * GRID_M,
		}),
	);
	return {
		origin: min,
		columns,
		rows,
		at: (column, row) => values[row * columns + column],
	};
}

/**
 * The longest closed line where the grid equals `level` (marching squares).
 * Each crossed cell gives a step from the side it is entered by to the side it
 * is left by, with the low ground on the left, so the steps chain up.
 */
function contour(grid: Grid, level: number): Local[] {
	const next = new Map<string, { to: string; point: Local }>();
	for (let row = 0; row < grid.rows - 1; row++) {
		for (let column = 0; column < grid.columns - 1; column++) {
			const corners = [
				[column, row],
				[column + 1, row],
				[column + 1, row + 1],
				[column, row + 1],
			] as const;
			const values = corners.map(([c, r]) => grid.at(c, r) - level);
			const entries: Array<{ key: string; point: Local }> = [];
			const exits: string[] = [];
			for (let side = 0; side < 4; side++) {
				const a = values[side];
				const b = values[(side + 1) % 4];
				if (a < 0 === b < 0) continue;
				const [from, to] = [corners[side], corners[(side + 1) % 4]];
				const key = [from.join(), to.join()].sort().join("|");
				const t = a / (a - b);
				if (a < 0) exits.push(key);
				else
					entries.push({
						key,
						point: {
							x: grid.origin.x + (from[0] + (to[0] - from[0]) * t) * GRID_M,
							y: grid.origin.y + (from[1] + (to[1] - from[1]) * t) * GRID_M,
						},
					});
			}
			entries.forEach(({ key, point }, i) => {
				next.set(key, { to: exits[i], point });
			});
		}
	}
	let longest: Local[] = [];
	while (next.size > 0) {
		const loop: Local[] = [];
		let key: string | undefined = next.keys().next().value;
		while (key !== undefined) {
			const step = next.get(key);
			if (!step) break;
			next.delete(key);
			loop.push(step.point);
			key = step.to;
		}
		if (loop.length > longest.length) longest = loop;
	}
	return longest;
}
