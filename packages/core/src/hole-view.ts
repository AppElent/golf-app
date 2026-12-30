/**
 * What the on-course hole view needs from a hole's raw geometry: where the
 * tee and green are, which hazards are in play from where you stand, and the
 * F/C/B numbers. Pure; both the satellite and the schematic canvas use it.
 */
import {
	carryDistances,
	distancesToGreen,
	haversineMeters,
	interpolate,
	type LatLng,
	lineCorners,
	locateOnPolyline,
	type PolylineFix,
	pointAlongPolyline,
	pointInPolygon,
	polygonCentroid,
	polylineCrossings,
	projectToLocal,
} from "./geo";

/** One tee position: where the listed tee colors (`tee.marker`) play from. */
export interface TeeBox {
	position: LatLng;
	colors: string[];
}

/** A hole's renderable geometry in WGS84 (consumers project via a Projector). */
export interface HoleGeometry {
	holeLine?: LatLng[];
	fairways: LatLng[][];
	greens: LatLng[][];
	bunkers: LatLng[][];
	water: LatLng[][];
	tees: LatLng[][];
	teeBoxes?: TeeBox[];
}

export interface HoleAnchors {
	tee: LatLng;
	green: LatLng;
	greenRing: LatLng[] | null;
	/** How far the hole reaches from the green: its back tee, or a dogleg's
	 *  corner, whichever color is being played. */
	spanMeters: number;
}

/** Where a tee color plays from: its own box, else the hole's back tee. */
function teePosition(
	geo: HoleGeometry,
	green: LatLng,
	marker: string | undefined,
): LatLng | undefined {
	const boxes = geo.teeBoxes ?? [];
	const own = marker ? boxes.find((b) => b.colors.includes(marker)) : undefined;
	if (own) return own.position;
	const rings = geo.tees.filter((r) => r.length > 2).map(polygonCentroid);
	const known = [...boxes.map((b) => b.position), ...rings];
	if (known.length === 0) return geo.holeLine?.[0];
	return known.reduce((back, p) =>
		haversineMeters(p, green) > haversineMeters(back, green) ? p : back,
	);
}

/** Where the hole plays from: tee boxes and the hole line's start as spots,
 *  and the mapped tee areas. Both empty when none is known. */
export interface HoleTees {
	spots: LatLng[];
	areas: LatLng[][];
}

export function holeTees(
	geo: Pick<HoleGeometry, "teeBoxes" | "tees" | "holeLine">,
): HoleTees {
	const start = geo.holeLine?.[0];
	return {
		spots: [
			...(geo.teeBoxes ?? []).map((box) => box.position),
			...(start ? [start] : []),
		],
		areas: geo.tees.filter((ring) => ring.length > 2),
	};
}

/** Meters from `point` to the nearest tee spot or tee area (0 inside one);
 *  Infinity without any. */
export function metersFromTees(point: LatLng, tees: HoleTees): number {
	const toSpots = tees.spots.map((spot) => haversineMeters(point, spot));
	const toAreas = tees.areas.map((ring) =>
		pointInPolygon(point, ring) ? 0 : metersToRing(point, ring),
	);
	return Math.min(Infinity, ...toSpots, ...toAreas);
}

/** Meters from `point` to a ring's nearest edge, on a local meter grid. */
function metersToRing(point: LatLng, ring: readonly LatLng[]): number {
	const local = ring.map((p) => projectToLocal(point, p));
	return Math.min(
		...local.map((a, i) => {
			const b = local[(i + 1) % local.length];
			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const length2 = dx * dx + dy * dy;
			// The point is the grid's origin.
			const t =
				length2 === 0
					? 0
					: Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / length2));
			return Math.hypot(a.x + t * dx, a.y + t * dy);
		}),
	);
}

/** Green = first green centroid, else the hole line's end. Tee = the box of the
 *  played tee color (`marker`), else the farthest known tee, else the hole
 *  line's start. Null when either is unknown. */
export function holeAnchors(
	geo: HoleGeometry,
	marker?: string,
): HoleAnchors | null {
	const line = geo.holeLine ?? [];
	const greenRing = geo.greens.find((r) => r.length > 2) ?? null;
	const green = greenRing
		? polygonCentroid(greenRing)
		: line.length > 1
			? line[line.length - 1]
			: undefined;
	if (!green) return null;
	const tee = teePosition(geo, green, marker);
	if (!tee) return null;
	const spanMeters = Math.max(
		...[
			tee,
			...line,
			...(geo.teeBoxes ?? []).map((box) => box.position),
			...geo.tees.flat(),
		].map((p) => haversineMeters(p, green)),
	);
	return { tee, green, greenRing, spanMeters };
}

export type HazardKind = "water" | "bunker";

/** Side of the line of play, as the player looks toward the green. */
export type HazardSide = "left" | "right" | "center";

export interface HazardInPlay {
	kind: HazardKind;
	/** Distance to where it starts — what it takes to reach it. Water counts
	 *  only the part in play: where the line crosses it, or the bank beside it. */
	reach: number;
	/** Distance to where it ends — what it takes to carry it. */
	carry: number;
	/** Label anchor: the bunker's centroid, the water's edge nearest the line
	 *  of play (a pond or ditch can run far beyond this hole). */
	at: LatLng;
	side: HazardSide;
}

/** Further than this from the line of play, a hazard is another hole's. */
const MAX_OFFSET_M = 45;
/** A hazard this close behind the green is still the green's. */
const BEHIND_GREEN_M = 25;
const WATER_EDGE_STEP_M = 10;
/** Shorter than this, a bank is only the shore where the line enters the water. */
const MIN_BANK_M = 10;

/** The line of play from `position` on: the hole line past it, or straight. */
export function lineOfPlay(
	position: LatLng,
	green: LatLng,
	holeLine: ReadonlyArray<LatLng> | undefined,
): LatLng[] {
	if (!holeLine || holeLine.length < 2) return [position, green];
	const from = locateOnPolyline(position, holeLine).along;
	let walked = 0;
	const rest: LatLng[] = [];
	for (let i = 0; i < holeLine.length; i++) {
		if (i > 0) walked += haversineMeters(holeLine[i - 1], holeLine[i]);
		if (walked > from) rest.push(holeLine[i]);
	}
	return [position, ...rest, green];
}

/** An odd count means the line starts in the water: you are standing in it. */
function crossingEdges(
	position: LatLng,
	crossings: ReadonlyArray<LatLng>,
): ReadonlyArray<LatLng> {
	return crossings.length % 2 === 1 ? [position, ...crossings] : crossings;
}

/** Each stretch of the line of play that runs through water. */
function waterAcross(
	position: LatLng,
	edges: ReadonlyArray<LatLng>,
): HazardInPlay[] {
	return edges.flatMap((enter, i): HazardInPlay[] =>
		i % 2 === 0
			? [
					{
						kind: "water",
						reach: haversineMeters(position, enter),
						carry: haversineMeters(position, edges[i + 1]),
						at: enter,
						side: "center",
					},
				]
			: [],
	);
}

/** A stretch of bank beside the line of play, as one hazard. */
function bankHazard(
	position: LatLng,
	bank: ReadonlyArray<{ p: LatLng; fix: PolylineFix }>,
): HazardInPlay[] {
	if (bank.length === 0) return [];
	const closest = bank.reduce((a, b) => (b.fix.offset < a.fix.offset ? b : a));
	return [
		{
			kind: "water",
			...carryDistances(
				position,
				bank.map(({ p }) => p),
			),
			at: closest.p,
			side: closest.fix.side,
		},
	];
}

/** The shore every few meters: a straight bank has no vertices of its own. */
function edgeSamples(ring: ReadonlyArray<LatLng>): LatLng[] {
	return ring.flatMap((a, i) => {
		const b = ring[(i + 1) % ring.length];
		const steps = Math.max(
			1,
			Math.ceil(haversineMeters(a, b) / WATER_EDGE_STEP_M),
		);
		return Array.from({ length: steps }, (_, s) =>
			interpolate(a, b, s / steps),
		);
	});
}

/** Ditches are mapped in pieces: read touching pieces as the one hazard. */
function mergeWater(hazards: readonly HazardInPlay[]): HazardInPlay[] {
	const merged: HazardInPlay[] = [];
	for (const hazard of hazards) {
		const previous = [...merged]
			.reverse()
			.find((h) => h.kind === "water" && h.side === hazard.side);
		if (
			hazard.kind === "water" &&
			previous &&
			hazard.reach <= previous.carry + 5
		) {
			previous.carry = Math.max(previous.carry, hazard.carry);
		} else {
			merged.push({ ...hazard });
		}
	}
	return merged;
}

/**
 * Hazards ahead of you on the line of play, up to just behind the green,
 * reachable within `maxMeters`. Nearest first. Follows the hole line, so the
 * hazards of a dogleg's far leg count, and neighbouring holes' hazards do not.
 */
export function hazardsInPlay(
	position: LatLng,
	green: LatLng,
	geo: Pick<HoleGeometry, "water" | "bunkers" | "holeLine">,
	{ maxMeters = 330 }: { maxMeters?: number } = {},
): HazardInPlay[] {
	const line = lineOfPlay(position, green, geo.holeLine);
	const toGreen = locateOnPolyline(green, line).along;
	const inPlay = (fix: PolylineFix) =>
		fix.along > 0 &&
		fix.offset <= MAX_OFFSET_M &&
		(fix.along < toGreen || fix.offset <= BEHIND_GREEN_M);

	const water = geo.water
		.filter((ring) => ring.length > 2)
		.flatMap((ring): HazardInPlay[] => {
			const crossings = polylineCrossings(line, ring);
			const bank = edgeSamples(ring)
				.map((p) => ({ p, fix: locateOnPolyline(p, line) }))
				.filter(({ fix }) => inPlay(fix));
			if (crossings.length === 0) return bankHazard(position, bank);
			// The same water can line the fairway before and after the crossing.
			const edges = crossingEdges(position, crossings);
			const alongs = edges.map((p) => locateOnPolyline(p, line).along);
			const stretches = new Map<string, typeof bank>();
			for (const sample of bank) {
				const passed = alongs.filter((a) => a < sample.fix.along).length;
				if (passed % 2 === 1) continue;
				const key = `${passed} ${sample.fix.side}`;
				stretches.set(key, [...(stretches.get(key) ?? []), sample]);
			}
			return [
				...waterAcross(position, edges),
				...[...stretches.values()]
					.flatMap((stretch) => bankHazard(position, stretch))
					.filter((h) => h.carry - h.reach >= MIN_BANK_M),
			];
		});
	const bunkers = geo.bunkers
		.filter((ring) => ring.length > 2)
		.flatMap((ring): HazardInPlay[] => {
			const fixes = ring.map((p) => locateOnPolyline(p, line));
			const fix = fixes.reduce((a, b) => (b.offset < a.offset ? b : a));
			const behindYou = fixes.every((f) => f.along === 0);
			const pastGreen = fix.along >= toGreen && fix.offset > BEHIND_GREEN_M;
			if (behindYou || pastGreen || fix.offset > MAX_OFFSET_M) return [];
			return [
				{
					kind: "bunker",
					...carryDistances(position, ring),
					at: polygonCentroid(ring),
					side: polylineCrossings(line, ring).length > 0 ? "center" : fix.side,
				},
			];
		});
	const found = [...water, ...bunkers]
		.filter((h) => h.reach <= maxMeters)
		.sort((a, b) => a.reach - b.reach);
	return mergeWater(found);
}

export interface HoleNumbers {
	front: number;
	center: number;
	back: number;
}

/** F/C/B to the green polygon, or center-only (as all three) to a bare point. */
export function greenNumbers(
	position: LatLng,
	anchors: HoleAnchors,
): HoleNumbers {
	if (anchors.greenRing) return distancesToGreen(position, anchors.greenRing);
	const d = haversineMeters(position, anchors.green);
	return { front: d, center: d, back: d };
}

/** Closer than this you are standing on the corner, not aiming at it. */
const MIN_DOGLEG_M = 15;

/** The next corner of the hole line between you and the green, if it turns. */
export function doglegAhead(
	position: LatLng,
	green: LatLng,
	holeLine: ReadonlyArray<LatLng> | undefined,
): LatLng | null {
	if (!holeLine || holeLine.length < 3) return null;
	const from = locateOnPolyline(position, holeLine).along;
	const to = locateOnPolyline(green, holeLine).along;
	return (
		lineCorners(holeLine).find((corner) => {
			const { along } = locateOnPolyline(corner, holeLine);
			return (
				along > from &&
				along < to &&
				haversineMeters(position, corner) >= MIN_DOGLEG_M
			);
		}) ?? null
	);
}

/** A named place to aim at. `side` is set on hazards only. */
export interface RailTarget {
	kind: "back" | "center" | "front" | "dogleg" | HazardKind;
	at: LatLng;
	meters: number;
	/** Hazards: what it takes to carry it. */
	carry?: number;
	side?: HazardSide;
}

/** Hazards count on the whole hole, from any tee. */
const RAIL_HAZARD_MAX_M = 650;

/**
 * Everything worth aiming at from `position`, far to near: the green's back,
 * centre and front on the line you play, then the hazards and dogleg corner
 * still ahead of you.
 */
export function railTargets(
	position: LatLng,
	anchors: HoleAnchors,
	geo: Pick<HoleGeometry, "water" | "bunkers" | "holeLine">,
): RailTarget[] {
	const { front, center, back } = greenNumbers(position, anchors);
	const onAxis = (meters: number) =>
		center === 0
			? anchors.green
			: interpolate(position, anchors.green, meters / center);
	const green: RailTarget[] = [
		{ kind: "back", at: onAxis(back), meters: back },
		{ kind: "center", at: anchors.green, meters: center },
		{ kind: "front", at: onAxis(front), meters: front },
	];
	const corner = doglegAhead(position, anchors.green, geo.holeLine);
	const ahead: RailTarget[] = [
		...hazardsInPlay(position, anchors.green, geo, {
			maxMeters: RAIL_HAZARD_MAX_M,
		}).map(({ kind, at, reach, carry, side }) => ({
			kind,
			at,
			meters: reach,
			carry,
			side,
		})),
		...(corner
			? [
					{
						kind: "dogleg" as const,
						at: corner,
						meters: haversineMeters(position, corner),
					},
				]
			: []),
	].sort((a, b) => b.meters - a.meters);
	// Without the green's outline all three are the same number; on the green
	// its front edge is behind you.
	const edges = anchors.greenRing !== null;
	return [
		...green.filter(
			(row) =>
				row.kind === "center" ||
				(edges && (row.kind === "back" || row.meters > 0)),
		),
		...ahead,
	];
}

/** The target `meters` further along the line of play (negative: nearer). */
export function stepAlongPlay(
	target: LatLng,
	position: LatLng,
	green: LatLng,
	holeLine: ReadonlyArray<LatLng> | undefined,
	meters: number,
): LatLng {
	const line = lineOfPlay(position, green, holeLine);
	const { along } = locateOnPolyline(target, line);
	return pointAlongPolyline(line, Math.max(0, along + meters));
}
