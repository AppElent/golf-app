/**
 * Cameras for the satellite map. Both map SDKs draw a camera's centre in the
 * middle of the map's padded area, so a framing only says what belongs there.
 */
import {
	bearingDegrees,
	haversineMeters,
	interpolate,
	type LatLng,
} from "@fairway/core/geo";
import type { Point, Projector } from "@fairway/core/hole-projection";
import type { Camera } from "react-native-maps";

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

export function holeCamera({
	from,
	green,
	height,
	insets,
	greenView,
	closestMetersPerPoint = 0,
}: {
	from: LatLng;
	green: LatLng;
	/** Full map height in points. */
	height: number;
	/** Points covered by the HUD above and below the hole. */
	insets: { top: number; bottom: number };
	greenView: boolean;
	/** The closest the map can show the green: it shows more ground instead. */
	closestMetersPerPoint?: number;
}): HoleCamera {
	const heading = bearingDegrees(from, green);
	const length = haversineMeters(from, green);
	// Whole hole: tee to just past the green. Green view: ~45 m around it.
	const span = greenView ? 45 : Math.max(length * 1.18, 80);
	const center = greenView ? green : interpolate(from, green, 0.53);
	const viewport = Math.max(height - insets.top - insets.bottom, 1);
	const metersPerPoint = Math.max(span / viewport, closestMetersPerPoint);
	const zoom = googleZoom(metersPerPoint, center);

	return {
		center,
		heading,
		zoom: Math.min(Math.max(zoom, 14), 21),
		altitude: appleAltitude(metersPerPoint, height),
		metersPerPoint,
	};
}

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
	/** Points covered by the HUD above and below the hole. */
	insets: { top: number; bottom: number };
}): number {
	const turn = (heading * Math.PI) / 180;
	const eastWest = (tall: number) =>
		width * Math.abs(Math.cos(turn)) + tall * Math.abs(Math.sin(turn));
	const uncovered = Math.max(height - insets.top - insets.bottom, 1);
	return (
		googleMetersPerPoint(APPLE_HIGHEST_ZOOM, at) *
		(eastWest(height) / eastWest(uncovered)) *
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
		insets: { top: 0, bottom: 0 },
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
