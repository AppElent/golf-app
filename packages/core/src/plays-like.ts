// Plays-like distance (APP-237): how far a shot plays once the height
// difference and the wind are counted. Pure: the phone fetches the inputs
// (see apps/mobile/src/features/play/conditions/) and passes them in.

import {
	bearingDegrees,
	haversineMeters,
	type LatLng,
	localToLatLng,
	pointAlongPolyline,
	polylineLength,
	projectToLocal,
} from "./geo";

/** Wind as weather services report it: where it blows from. */
export interface Wind {
	/** Mean wind speed at 10 m, in metres per second. */
	speedMs: number;
	/** Direction the wind comes from, degrees clockwise from north. */
	fromDegrees: number;
}

/** A terrain height at a point, in metres above sea level. */
export interface ElevationSample extends LatLng {
	meters: number;
}

/**
 * Rules of thumb most golf apps share: a metre up plays a metre longer, a
 * headwind adds about 1% per mph and a tailwind takes off about half that.
 * In metres per second: +2.2% and −1.1% per m/s of the wind along the shot.
 */
export const ELEVATION_FACTOR = 1;
export const HEADWIND_PER_MS = 0.022;
export const TAILWIND_PER_MS = 0.011;

/** Below this difference the plays-like number is not worth showing. */
export const PLAYS_LIKE_MIN_DIFF_M = 2;

/**
 * The wind along a shot from `from` to `to`, in m/s: positive into the
 * player's face, negative behind them. A crosswind counts for nothing.
 */
export function headwindMs(from: LatLng, to: LatLng, wind: Wind): number {
	const shot = bearingDegrees(from, to);
	const angle = ((wind.fromDegrees - shot) * Math.PI) / 180;
	return wind.speedMs * Math.cos(angle);
}

export interface PlaysLike {
	/** The distance on the ground, metres. */
	meters: number;
	/** What it plays like, metres. */
	playsMeters: number;
	/** Metres added by the height difference (negative downhill). */
	elevationMeters: number;
	/** Metres added by the wind (negative with the wind behind). */
	windMeters: number;
}

/**
 * How far a shot from `from` to `to` plays. Either input may be missing; the
 * other still counts. With neither, it plays its own length.
 */
export function playsLike(
	from: LatLng,
	to: LatLng,
	conditions: { rise?: number | null; wind?: Wind | null },
): PlaysLike {
	const meters = haversineMeters(from, to);
	const elevationMeters = (conditions.rise ?? 0) * ELEVATION_FACTOR;
	let windMeters = 0;
	if (conditions.wind && meters > 0) {
		const head = headwindMs(from, to, conditions.wind);
		const factor = head >= 0 ? head * HEADWIND_PER_MS : head * TAILWIND_PER_MS;
		windMeters = meters * factor;
	}
	return {
		meters,
		playsMeters: Math.max(0, meters + elevationMeters + windMeters),
		elevationMeters,
		windMeters,
	};
}

/** Whether the plays-like number differs enough from the real one to show. */
export const showsPlaysLike = (p: PlaysLike): boolean =>
	Math.abs(p.playsMeters - p.meters) >= PLAYS_LIKE_MIN_DIFF_M;

/** Spacing of the height samples along and beside the hole. */
const ALONG_STEP_M = 30;
const SIDE_OFFSET_M = 40;
/** Open-Meteo's elevation endpoint takes at most 100 points per call. */
export const MAX_ELEVATION_POINTS = 100;

/**
 * Where to sample the terrain for one hole: every 30 m along the line of
 * play, on the line and 40 m to either side. Enough to interpolate the
 * player's and the ring's height anywhere on the hole, in one request.
 */
export function elevationGrid(holeLine: ReadonlyArray<LatLng>): LatLng[] {
	if (holeLine.length < 2) return [...holeLine];
	const length = polylineLength(holeLine);
	const steps = Math.max(
		1,
		Math.min(
			Math.ceil(length / ALONG_STEP_M),
			Math.floor(MAX_ELEVATION_POINTS / 3) - 1,
		),
	);
	const points: LatLng[] = [];
	for (let i = 0; i <= steps; i++) {
		const along = (length * i) / steps;
		const at = pointAlongPolyline(holeLine, along);
		const ahead = pointAlongPolyline(holeLine, Math.min(length, along + 1));
		const behind = pointAlongPolyline(holeLine, Math.max(0, along - 1));
		const a = projectToLocal(at, behind);
		const b = projectToLocal(at, ahead);
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const norm = Math.hypot(dx, dy) || 1;
		// Perpendicular to the line, both sides.
		const px = (-dy / norm) * SIDE_OFFSET_M;
		const py = (dx / norm) * SIDE_OFFSET_M;
		points.push(at);
		points.push(localToLatLng(at, { x: px, y: py }));
		points.push(localToLatLng(at, { x: -px, y: -py }));
	}
	return points;
}

/**
 * The terrain height at `at`, from the hole's samples: inverse-distance
 * weighting of the three nearest. Null without samples.
 */
export function heightAt(
	at: LatLng,
	samples: ReadonlyArray<ElevationSample>,
): number | null {
	if (samples.length === 0) return null;
	const nearest = samples
		.map((s) => ({ s, d: haversineMeters(at, s) }))
		.sort((a, b) => a.d - b.d)
		.slice(0, 3);
	const first = nearest[0];
	if (first && first.d < 0.5) return first.s.meters;
	let weight = 0;
	let sum = 0;
	for (const { s, d } of nearest) {
		const w = 1 / (d * d);
		weight += w;
		sum += w * s.meters;
	}
	return sum / weight;
}

/** The rise from `from` to `to` in metres (negative downhill), or null. */
export function riseBetween(
	from: LatLng,
	to: LatLng,
	samples: ReadonlyArray<ElevationSample>,
): number | null {
	const a = heightAt(from, samples);
	const b = heightAt(to, samples);
	return a === null || b === null ? null : b - a;
}

// --- Open-Meteo -------------------------------------------------------------
// Free, keyless, CC BY 4.0 (credit on Play). Only course points are sent,
// never the player's position: the wind for the green, the heights of the
// hole's own grid.

export type ConditionsFetcher = (
	url: string,
) => Promise<{ readonly ok: boolean; json(): Promise<unknown> }>;

const OPEN_METEO = "https://api.open-meteo.com/v1";
/** Five decimals is about a metre: enough, and keeps the URLs short. */
const coord = (n: number) => n.toFixed(5);

export function windUrl(at: LatLng): string {
	return `${OPEN_METEO}/forecast?latitude=${coord(at.lat)}&longitude=${coord(at.lng)}&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms`;
}

export function elevationUrl(points: ReadonlyArray<LatLng>): string {
	const lats = points.map((p) => coord(p.lat)).join(",");
	const lngs = points.map((p) => coord(p.lng)).join(",");
	return `${OPEN_METEO}/elevation?latitude=${lats}&longitude=${lngs}`;
}

const isNumber = (v: unknown): v is number =>
	typeof v === "number" && Number.isFinite(v);

/** The current wind from a forecast response, or null if it has none. */
export function parseWind(body: unknown): Wind | null {
	if (typeof body !== "object" || body === null) return null;
	const current = (body as { current?: Record<string, unknown> }).current;
	const speed = current?.wind_speed_10m;
	const from = current?.wind_direction_10m;
	if (!isNumber(speed) || !isNumber(from) || speed < 0) return null;
	return { speedMs: speed, fromDegrees: ((from % 360) + 360) % 360 };
}

/** Heights for `points` from an elevation response, or null if they do not match. */
export function parseElevations(
	body: unknown,
	points: ReadonlyArray<LatLng>,
): ElevationSample[] | null {
	if (typeof body !== "object" || body === null) return null;
	const heights = (body as { elevation?: unknown }).elevation;
	if (!Array.isArray(heights) || heights.length !== points.length) return null;
	if (!heights.every(isNumber)) return null;
	return points.map((p, i) => ({ ...p, meters: heights[i] as number }));
}

/** Never throws: offline or an answer it cannot read gives null. */
export async function fetchWind(
	fetcher: ConditionsFetcher,
	at: LatLng,
): Promise<Wind | null> {
	try {
		const response = await fetcher(windUrl(at));
		return response.ok ? parseWind(await response.json()) : null;
	} catch {
		return null;
	}
}

/** Never throws: offline or an answer it cannot read gives null. */
export async function fetchElevations(
	fetcher: ConditionsFetcher,
	points: ReadonlyArray<LatLng>,
): Promise<ElevationSample[] | null> {
	if (points.length === 0 || points.length > MAX_ELEVATION_POINTS) return null;
	try {
		const response = await fetcher(elevationUrl(points));
		return response.ok ? parseElevations(await response.json(), points) : null;
	} catch {
		return null;
	}
}
