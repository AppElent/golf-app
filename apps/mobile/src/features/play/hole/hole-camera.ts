/**
 * Cameras for the satellite map. Both map SDKs draw a camera's centre in the
 * middle of the map's padded area, so a framing only says what belongs there.
 */
import { bearingDegrees, type LatLng, localToLatLng } from "@fairway/core/geo";
import {
	measuredProjector,
	type Point,
	type Projector,
} from "@fairway/core/hole-projection";
import type { Camera } from "react-native-maps";
import { type EdgeInsets, resetSpot } from "../hud/hud-layout";
import { frameHole, type HoleContent, plainHole } from "./hole-framing";

export const toCoord = (p: LatLng) => ({ latitude: p.lat, longitude: p.lng });

interface HoleCamera {
	center: LatLng;
	heading: number;
	/** Google Maps zoom level. */
	zoom: number;
	/** Apple Maps camera altitude in metres. */
	altitude: number;
	metersPerPoint: number;
}

/** Metres of map per point at zoom 0 on the equator (256-pt Web Mercator tile). */
const METERS_PER_POINT_Z0 = 156_543.03392;
/** Apple: camera altitude per metre of full map height (measured, iOS 27). */
const APPLE_ALTITUDE_PER_METER = 1.867;

const googleMetersPerPoint = (zoom: number, { lat }: LatLng) =>
	(METERS_PER_POINT_Z0 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
const googleZoom = (metersPerPoint: number, at: LatLng) =>
	Math.log2(googleMetersPerPoint(0, at) / metersPerPoint);
const appleAltitude = (metersPerPoint: number, height: number) =>
	metersPerPoint * Math.max(height, 1) * APPLE_ALTITUDE_PER_METER;

/** Apple Maps stops near 300 m by itself, too far off to fill the screen with a
 *  green or to magnify the ring there. */
export const APPLE_ZOOM_RANGE = {
	minCenterCoordinateDistance: 1,
	maxCenterCoordinateDistance: 100_000,
	animated: false,
};

/** Where a map this size draws its camera's centre. */
export const mapMiddle = (
	{ width, height }: { width: number; height: number },
	{ top, bottom, left, right }: EdgeInsets,
): Point => ({
	x: (left + width - right) / 2,
	y: (top + height - bottom) / 2,
});

export function holeCamera({
	from,
	green,
	width,
	height,
	insets,
	greenView,
	content,
	closestMetersPerPoint = 0,
}: {
	from: LatLng;
	green: LatLng;
	/** Full map size in points. */
	width: number;
	height: number;
	/** Points around the frame the hole goes in. */
	insets: EdgeInsets;
	greenView: boolean;
	/** What has to fit in the hole view; without it only tee and green do. */
	content?: HoleContent;
	/** The closest the map can show the green: it shows more ground instead. */
	closestMetersPerPoint?: number;
}): HoleCamera {
	const viewport = Math.max(height - insets.top - insets.bottom, 1);
	const framed = () => {
		// Green view: ~45 m around it.
		if (greenView) return { center: green, metersPerPoint: 45 / viewport };
		const { center, span } = plainHole(from, green);
		if (!content) return { center, metersPerPoint: span / viewport };
		const middle = mapMiddle({ width, height }, insets);
		const { x, y, radius } = resetSpot({ width, height }, insets);
		return frameHole({
			tee: from,
			green,
			content,
			span,
			box: { width: width - insets.left - insets.right, height: viewport },
			reset: { x: x - middle.x, y: y - middle.y, radius },
		});
	};
	const { center, metersPerPoint: wanted } = framed();
	const metersPerPoint = Math.max(wanted, closestMetersPerPoint);

	return {
		center,
		heading: bearingDegrees(from, green),
		zoom: Math.min(Math.max(googleZoom(metersPerPoint, center), 14), 21),
		altitude: appleAltitude(metersPerPoint, height),
		metersPerPoint,
	};
}

/** What a map shows where, from its framing. */
export function framingProjector(
	{
		center,
		heading,
		metersPerPoint,
	}: Pick<HoleCamera, "center" | "heading" | "metersPerPoint">,
	middle: Point,
): Projector | null {
	const turn = (heading * Math.PI) / 180;
	return measuredProjector(
		{ at: center, point: middle },
		{
			at: localToLatLng(center, { x: 0, y: metersPerPoint * 100 }),
			point: {
				x: middle.x - Math.sin(turn) * 100,
				y: middle.y - Math.cos(turn) * 100,
			},
		},
	);
}

/** What a map shows where once it is at `camera`: `cameraAt` backwards. */
export const projectorAt = ({
	camera: { center, heading, altitude = 0 },
	middle,
	height,
}: {
	camera: Camera;
	middle: Point;
	height: number;
}): Projector | null =>
	framingProjector(
		{
			center: { lat: center.latitude, lng: center.longitude },
			heading,
			metersPerPoint: altitude / appleAltitude(1, height),
		},
		middle,
	);

/** The camera of a map that draws what `projector` says. */
export function cameraAt({
	projector,
	middle,
	height,
}: {
	projector: Projector;
	/** Where the map draws its camera's centre. */
	middle: Point;
	/** Full map height in points. */
	height: number;
}): Camera {
	const center = projector.unproject(middle);
	const above = projector.unproject({ x: middle.x, y: middle.y - 100 });
	const metersPerPoint = 1 / projector.scale;
	return {
		center: toCoord(center),
		heading: bearingDegrees(center, above),
		pitch: 0,
		zoom: googleZoom(metersPerPoint, center),
		altitude: appleAltitude(metersPerPoint, height),
	};
}

/** Apple Maps' closest zoom, as a web map zoom level (measured, iOS 27). */
const APPLE_HIGHEST_ZOOM = 21;
/** Stay this much off it: at the limit itself Apple may already turn. */
const APPLE_ZOOM_SLACK = 1.02;

/**
 * The closest Apple Maps shows `at`. Asked to come closer it turns north up.
 * It holds the east-west extent of the uncovered part of the map to its
 * closest zoom, but scales the whole map by it. So the more of that extent
 * the HUD covers, as on a hole running east, the earlier it stops.
 */
export function appleClosestMetersPerPoint({
	at,
	heading,
	width,
	height,
	insets,
}: {
	at: LatLng;
	heading: number;
	/** Full map size in points. */
	width: number;
	height: number;
	/** Points covered by the HUD around the hole. */
	insets: EdgeInsets;
}): number {
	const turn = (heading * Math.PI) / 180;
	const eastWest = (wide: number, tall: number) =>
		wide * Math.abs(Math.cos(turn)) + tall * Math.abs(Math.sin(turn));
	const uncovered = eastWest(
		Math.max(width - insets.left - insets.right, 1),
		Math.max(height - insets.top - insets.bottom, 1),
	);
	return (
		googleMetersPerPoint(APPLE_HIGHEST_ZOOM, at) *
		(eastWest(width, height) / uncovered) *
		APPLE_ZOOM_SLACK
	);
}

/** Google Maps' closest zoom. */
const GOOGLE_HIGHEST_ZOOM = 21;

/**
 * The ring's map: the main map `magnification` times larger around `at`. Apple
 * measures altitude over the whole view, so the ring's smaller map sits
 * proportionally lower. `scale` is what the map cannot zoom by itself: the
 * view has to be drawn that much larger.
 */
export function ringCamera({
	camera,
	at,
	magnification,
	mapHeight,
	size,
}: {
	camera: Camera;
	at: LatLng;
	magnification: number;
	/** The main map's height in points. */
	mapHeight: number;
	/** The ring map's width and height in points. */
	size: number;
}): { apple: RingCamera; google: RingCamera } {
	const { altitude = 0, zoom = 0 } = movedCamera(camera, at, magnification);
	const wanted = altitude * (size / mapHeight);
	const closest = appleClosestMetersPerPoint({
		at,
		heading: camera.heading,
		width: size,
		height: size,
		insets: { top: 0, bottom: 0, left: 0, right: 0 },
	});
	const lowest = Math.max(wanted, appleAltitude(closest, size));
	const highest = Math.min(zoom, GOOGLE_HIGHEST_ZOOM);
	const base = { center: toCoord(at), heading: camera.heading, pitch: 0 };
	return {
		apple: { camera: { ...base, altitude: lowest }, scale: lowest / wanted },
		google: {
			camera: { ...base, zoom: highest },
			scale: 2 ** (zoom - highest),
		},
	};
}

interface RingCamera {
	camera: Camera;
	scale: number;
}

/** The camera after a pinch: `scale` times closer, looking at `center`. */
export function movedCamera(
	camera: Camera,
	center: LatLng,
	scale: number,
): Camera {
	return {
		center: toCoord(center),
		heading: camera.heading,
		pitch: 0,
		zoom:
			camera.zoom === undefined ? undefined : camera.zoom + Math.log2(scale),
		altitude:
			camera.altitude === undefined ? undefined : camera.altitude / scale,
	};
}
