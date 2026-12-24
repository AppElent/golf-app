/** Where the target ring and its leg labels may sit on screen. Pure. */
import type { LatLng } from "@fairway/core/geo";
import type { Point, Projector } from "@fairway/core/hole-projection";

/** The part of the map the HUD leaves free, in points from its top left. */
export interface AimArea {
	/** The map's width: it runs to the screen's right edge. */
	width: number;
	/** The right edge of the column, 0 without one. */
	left: number;
	top: number;
	bottom: number;
}

/** The free map of a canvas this size under `cover`. */
export const aimArea = (
	{ width, height }: { width: number; height: number },
	cover: { top: number; bottom: number; left: number },
): AimArea => ({
	width,
	left: cover.left,
	top: cover.top,
	bottom: height - cover.bottom,
});

/** From the ring's centre to its outer edge. */
export const RING_RADIUS = 34;
/** The ring stays this far off the column and the top bar. */
const RING_CLEAR = RING_RADIUS + 4;
/** Over the screen's edge and toward the bottom bar it may hang. */
const RING_GUTTER = 10;
const LABEL_GUTTER = 8;
const LINE_GUTTER = 4;
/** Room a label needs to its right: with a club, and for the bare number. */
const CLUB_LABEL_ROOM = 120;
const CLUB_LABEL_ROOM_LARGE = 150;
const NUMBER_LABEL_ROOM = 70;
const LABEL_HEIGHT = 22;
/** The "speelt 168" line under leg 1's distance (APP-237); taller with large text. */
const PLAYS_LINE_HEIGHT = 16;
const PLAYS_LINE_HEIGHT_LARGE = 26;

const clamp = (n: number, min: number, max: number) =>
	Math.max(min, Math.min(max, n));

/** Where the ring's centre may be. */
const ringLimits = ({ width, left, top, bottom }: AimArea) => ({
	left: left > 0 ? left + RING_CLEAR : RING_GUTTER,
	right: width - RING_GUTTER,
	top: top + RING_CLEAR,
	bottom: bottom - LINE_GUTTER,
});

export function inArea({ x, y }: Point, area: AimArea): boolean {
	const { left, right, top, bottom } = ringLimits(area);
	return x >= left && x <= right && y >= top && y <= bottom;
}

export function clampToArea({ x, y }: Point, area: AimArea): Point {
	const { left, right, top, bottom } = ringLimits(area);
	return { x: clamp(x, left, right), y: clamp(y, top, bottom) };
}

/** How far the map has to go to the right for the ring at `target` to be beside
 *  the column; negative at the other edge, 0 where it is in reach. */
export function shiftIntoReach(
	projector: Projector,
	target: LatLng,
	area: AimArea,
): number {
	const at = projector.project(target);
	const shift = clampToArea(at, area).x - at.x;
	return Math.abs(shift) < 0.5 ? 0 : shift;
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
			part(ring.x, dx, area.left + LINE_GUTTER, area.width - LINE_GUTTER),
			part(ring.y, dy, area.top + LINE_GUTTER, area.bottom - LINE_GUTTER),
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
	playsLine = false,
}: {
	ring: Point;
	/** The leg's other end: the player or the green. */
	end: Point;
	area: AimArea;
	withClub: boolean;
	largeText: boolean;
	/** The label has a plays-like line under it. */
	playsLine?: boolean;
}): Point {
	const seen = clipped(ring, end, area);
	const room = !withClub
		? NUMBER_LABEL_ROOM
		: largeText
			? CLUB_LABEL_ROOM_LARGE
			: CLUB_LABEL_ROOM;
	return {
		x: clamp(
			(ring.x + seen.x) / 2 + 8,
			area.left + LABEL_GUTTER,
			area.width - room,
		),
		y: clamp(
			(ring.y + seen.y) / 2 - 13,
			area.top + LABEL_GUTTER,
			area.bottom -
				LINE_GUTTER -
				LABEL_HEIGHT -
				(playsLine
					? largeText
						? PLAYS_LINE_HEIGHT_LARGE
						: PLAYS_LINE_HEIGHT
					: 0),
		),
	};
}
