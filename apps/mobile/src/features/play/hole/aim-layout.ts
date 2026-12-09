/** Where the target ring and its leg labels may sit on screen. Pure. */
import type { LatLng } from "@fairway/core/geo";
import type { Point, Projector } from "@fairway/core/hole-projection";

/** The part of the map the ring works in: between the HUD's bars. */
export interface AimArea {
	width: number;
	top: number;
	bottom: number;
}

const RING_GUTTER = 10;
const LABEL_GUTTER = 8;
const LINE_GUTTER = 4;
/** Room a label needs to its right: with a club, and for the bare number. */
const CLUB_LABEL_ROOM = 120;
const CLUB_LABEL_ROOM_LARGE = 150;
const NUMBER_LABEL_ROOM = 70;
const LABEL_HEIGHT = 22;

const clamp = (n: number, min: number, max: number) =>
	Math.max(min, Math.min(max, n));

export function inArea({ x, y }: Point, area: AimArea): boolean {
	return (
		x >= RING_GUTTER &&
		x <= area.width - RING_GUTTER &&
		y >= area.top &&
		y <= area.bottom
	);
}

export function clampToArea({ x, y }: Point, area: AimArea): Point {
	return {
		x: clamp(x, RING_GUTTER, area.width - RING_GUTTER),
		y: clamp(y, area.top, area.bottom),
	};
}

/** The ring is off screen while the green, where it can go, is on it. */
export function ringLeftBehind(
	projector: Projector,
	{ target, green }: { target: LatLng; green: LatLng },
	area: AimArea,
): boolean {
	return (
		!inArea(projector.project(target), area) &&
		inArea(projector.project(green), area)
	);
}

/** Where the line from the ring toward `to` leaves the visible map. */
function clipped(ring: Point, to: Point, area: AimArea): Point {
	const dx = to.x - ring.x;
	const dy = to.y - ring.y;
	const part = (from: number, d: number, min: number, max: number) =>
		from + d < min ? (min - from) / d : from + d > max ? (max - from) / d : 1;
	const t = clamp(
		Math.min(
			part(ring.x, dx, LINE_GUTTER, area.width - LINE_GUTTER),
			part(ring.y, dy, area.top, area.bottom),
		),
		0,
		1,
	);
	return { x: ring.x + dx * t, y: ring.y + dy * t };
}

/**
 * Top left of a leg's label: beside the middle of the part of the leg you can
 * see, so it stays up when the player is off the bottom of the screen.
 */
export function legLabelPosition({
	ring,
	end,
	area,
	withClub,
	largeText,
}: {
	ring: Point;
	/** The leg's other end: the player or the green. */
	end: Point;
	area: AimArea;
	withClub: boolean;
	largeText: boolean;
}): Point {
	const seen = clipped(ring, end, area);
	const room = !withClub
		? NUMBER_LABEL_ROOM
		: largeText
			? CLUB_LABEL_ROOM_LARGE
			: CLUB_LABEL_ROOM;
	return {
		x: clamp((ring.x + seen.x) / 2 + 8, LABEL_GUTTER, area.width - room),
		y: clamp(
			(ring.y + seen.y) / 2 - 13,
			area.top + 2,
			area.bottom - LABEL_HEIGHT,
		),
	};
}
