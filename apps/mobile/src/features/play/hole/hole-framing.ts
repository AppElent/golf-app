/** Which ground the hole view shows, and how large. Pure. */
import {
	bearingDegrees,
	haversineMeters,
	interpolate,
	type LatLng,
	localToLatLng,
	projectToLocal,
} from "@fairway/core/geo";
import { lineOfPlay } from "@fairway/core/hole-view";
import { RING_RADIUS } from "./aim-layout";

/** What the hole view keeps on screen, besides its tee and green. */
export interface HoleContent {
	greenRing: readonly LatLng[] | null;
	holeLine: readonly LatLng[] | undefined;
	/** Where the ring starts from the tee. */
	home: LatLng;
}

/** How far up the hole the middle of the screen is. */
const HALFWAY = 0.53;
/** Points kept free around each part of the hole. */
const ROOM = { tee: 12, green: 6, line: 6, ring: RING_RADIUS + 4 };
/** The line of play stays this far off the reset button. */
const CLEAR_OF_RESET = 8;
/** Both take effect only before the map has its size. */
const MIN_BOX = 100;
const MAX_STEPS = 100;

/** Metres from the tee: `up` toward the green, `x` to the right of that. */
interface Local {
	x: number;
	up: number;
}
interface Placed extends Local {
	room: number;
}

const ends = (content: readonly Placed[], axis: keyof Local, scale: number) => [
	Math.min(...content.map((c) => c[axis] * scale - c.room)),
	Math.max(...content.map((c) => c[axis] * scale + c.room)),
];

/** The most points per metre at which everything fits in `size` points. */
const scaleFor = (
	content: readonly Placed[],
	axis: keyof Local,
	size: number,
) =>
	Math.min(
		...content.flatMap((a) =>
			content.map((b) => {
				const apart = a[axis] - b[axis];
				return apart > 0.01 ? (size - a.room - b.room) / apart : Infinity;
			}),
		),
	);

function toSegment(
	p: { x: number; y: number },
	a: { x: number; y: number },
	b: { x: number; y: number },
): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const along =
		((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx ** 2 + dy ** 2 || 1);
	const t = Math.max(0, Math.min(1, along));
	return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/**
 * The whole hole in a box of the screen: as large as the plain framing
 * (`span` metres over the box), smaller when the green, the line of play or
 * the ring would not fit or the line would run under the reset button.
 */
export function frameHole({
	tee,
	green,
	content: { greenRing, holeLine, home },
	span,
	box,
	reset,
}: {
	tee: LatLng;
	green: LatLng;
	content: HoleContent;
	/** Metres the box is high at most zoomed in. */
	span: number;
	box: { width: number; height: number };
	/** The reset button, from the middle of the box. */
	reset: { x: number; y: number; radius: number };
}): { center: LatLng; metersPerPoint: number } {
	const turn = (bearingDegrees(tee, green) * Math.PI) / 180;
	const local = (p: LatLng): Local => {
		const { x, y } = projectToLocal(tee, p);
		return {
			x: x * Math.cos(turn) - y * Math.sin(turn),
			up: x * Math.sin(turn) + y * Math.cos(turn),
		};
	};
	const placed = (room: number) => (p: LatLng) => ({ ...local(p), room });
	const content: Placed[] = [
		placed(ROOM.tee)(tee),
		...(greenRing ?? [green]).map(placed(ROOM.green)),
		...lineOfPlay(tee, green, holeLine).map(placed(ROOM.line)),
		placed(ROOM.ring)(home),
	];
	const width = Math.max(box.width, MIN_BOX);
	const height = Math.max(box.height, MIN_BOX);
	let scale = Math.min(
		height / span,
		scaleFor(content, "x", width),
		scaleFor(content, "up", height),
	);

	// Sideways in the middle of the box. Up and down as in the plain framing,
	// moved only as far as the content needs.
	const [left, right] = ends(content, "x", scale);
	const [low, high] = ends(content, "up", scale);
	const { up: halfway } = local(interpolate(tee, green, HALFWAY));
	const middle = Math.max(
		Math.min(halfway * scale, low + height / 2),
		high - height / 2,
	);
	const center: Local = { x: (left + right) / 2 / scale, up: middle / scale };

	const route = [tee, home, green].map(local);
	const offReset = () => {
		const [a, b, c] = route.map((p) => ({
			x: (p.x - center.x) * scale,
			y: (center.up - p.up) * scale,
		}));
		return Math.min(toSegment(reset, a, b), toSegment(reset, b, c));
	};
	for (
		let step = 0;
		step < MAX_STEPS && offReset() < reset.radius + CLEAR_OF_RESET;
		step++
	) {
		scale *= 0.98;
	}
	return {
		center: localToLatLng(tee, {
			x: center.x * Math.cos(turn) + center.up * Math.sin(turn),
			y: center.up * Math.cos(turn) - center.x * Math.sin(turn),
		}),
		metersPerPoint: 1 / scale,
	};
}

/** The plain framing: the hole straight up the middle. */
export const plainHole = (tee: LatLng, green: LatLng) => ({
	center: interpolate(tee, green, HALFWAY),
	/** Tee to just past the green. */
	span: Math.max(haversineMeters(tee, green) * 1.18, 80),
});
