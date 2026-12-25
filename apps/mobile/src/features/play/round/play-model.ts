import {
	type Club,
	playingDistance,
	suggestClub,
} from "@fairway/core/club-suggest";
import { distanceValue, holeLabel, type Units } from "@fairway/core/format";
import {
	GPS_WEAK_ACCURACY_M,
	haversineMeters,
	interpolate,
	type LatLng,
	locateOnPolyline,
} from "@fairway/core/geo";
import {
	doglegAhead,
	type HoleAnchors,
	type HoleGeometry,
} from "@fairway/core/hole-view";
import {
	type ElevationSample,
	playsLike,
	riseBetween,
	showsPlaysLike,
	type Wind,
} from "@fairway/core/plays-like";
import {
	type HoleScore,
	hasResult,
	OWNER_INDEX,
	playerStrokes,
	type RecordedScore,
	scoreAt,
} from "@fairway/core/round";
import { formatVsPar, vsPar } from "@fairway/core/scoring";
import { fmt } from "../../../i18n/core";
import type { LiveHole } from "../../live/hole/live-hole";
import { nextHole } from "../../rounds/scoring/score-model";

/**
 * Where the ring starts: the green when it is in reach of your longest club,
 * otherwise the corner of a dogleg still ahead, otherwise a lay-up point that
 * far down the you → green line.
 */
export function defaultTarget(
	from: LatLng,
	green: LatLng,
	bag: ReadonlyArray<Club>,
	holeLine: ReadonlyArray<LatLng> | undefined,
): LatLng {
	const toGreen = haversineMeters(from, green);
	const longest = Math.max(0, ...bag.map(playingDistance));
	if (longest === 0 || toGreen <= longest + 10) return green;
	return (
		doglegAhead(from, green, holeLine) ??
		interpolate(from, green, longest / toGreen)
	);
}

/** The ring counts as moved, or as on a place, from this far apart. */
const MOVED_M = 1;
const SAME_PLACE_M = 2;

export const isMoved = (target: LatLng, home: LatLng) =>
	haversineMeters(target, home) > MOVED_M;

export const isAimedAt = (target: LatLng, place: LatLng) =>
	haversineMeters(target, place) <= SAME_PLACE_M;

/**
 * Whether this step took the player past the ring. Only the step itself: a ring
 * dragged to a place nearer the tee than you are stays where you put it.
 */
export function walkedPast(
	before: LatLng,
	now: LatLng,
	target: LatLng,
	green: LatLng,
): boolean {
	const ring = haversineMeters(target, green);
	return (
		haversineMeters(before, green) >= ring && haversineMeters(now, green) < ring
	);
}

/** Closer to the green than this, the ring has no second leg. */
const AT_GREEN_M = 10;

type ShotConditions = {
	samples: ReadonlyArray<ElevationSample> | null;
	wind: Wind | null;
};

function shotDistance(
	player: LatLng,
	target: LatLng,
	conditions?: ShotConditions,
) {
	const plays =
		conditions && (conditions.samples || conditions.wind)
			? playsLike(player, target, {
					rise: conditions.samples
						? riseBetween(player, target, conditions.samples)
						: null,
					wind: conditions.wind,
				})
			: null;
	const shown = plays && showsPlaysLike(plays) ? plays.playsMeters : null;
	return { plays, shown };
}

export function greenPlaysMeters(
	player: LatLng,
	anchors: HoleAnchors,
	conditions: ShotConditions,
) {
	return shotDistance(player, anchors.green, conditions).shown;
}

/**
 * The numbers on the line: you → ring with its club, ring → green. With
 * conditions (APP-237) leg 1 also says what it plays like, when that differs
 * by 2 m or more, and the club is picked for that distance.
 */
export function aimLegs(
	player: LatLng,
	target: LatLng,
	green: LatLng,
	bag: ReadonlyArray<Club>,
	units: Units,
	conditions?: ShotConditions,
): {
	toTarget: string;
	club: string | null;
	playsLike: string | null;
	toGreen: string | null;
} {
	const first = haversineMeters(player, target);
	const second = haversineMeters(target, green);
	const { plays, shown } = shotDistance(player, target, conditions);
	return {
		toTarget: distanceValue(first, units),
		// The club follows the plays-like distance even below the label's 2 m.
		club: suggestClub(bag, plays?.playsMeters ?? first)?.name ?? null,
		playsLike: shown === null ? null : distanceValue(shown, units),
		toGreen: second <= AT_GREEN_M ? null : distanceValue(second, units),
	};
}

/** Slack beyond the hole's own reach (a wayward drive, the walk to the tee). */
const ON_HOLE_SLACK_M = 120;

/**
 * Whether a GPS fix belongs to this hole: no further from the green than any
 * part of the hole is, plus slack. Elsewhere on the course (or at home)
 * distances come from the tee instead of drawing a line across other holes.
 */
export function isOnHole(
	position: LatLng,
	anchors: { green: LatLng; spanMeters: number },
): boolean {
	return (
		haversineMeters(position, anchors.green) <=
		anchors.spanMeters + ON_HOLE_SLACK_M
	);
}

/**
 * Where distances are measured from. GPS counts as a `fix` only on (or near)
 * this hole; without one, the tee. A `chosen` spot (simulation mode) counts
 * wherever it is.
 */
export function playerPosition(
	position: LatLng | null,
	anchors: { tee: LatLng; green: LatLng; spanMeters: number } | null,
	chosen = false,
): { fix: LatLng | null; player: LatLng | null } {
	const fix =
		position && anchors && (chosen || isOnHole(position, anchors))
			? position
			: null;
	return { fix, player: anchors ? (fix ?? anchors.tee) : null };
}

export interface MappedHole {
	anchors: HoleAnchors | null;
	geometry: Pick<HoleGeometry, "holeLine"> | null;
}

const offLine = (position: LatLng, anchors: HoleAnchors, hole: MappedHole) =>
	locateOnPolyline(
		position,
		hole.geometry?.holeLine ?? [anchors.tee, anchors.green],
	).offset;

/**
 * Whether looking at another hole is only a preview: GPS puts you on the hole
 * in play, and nearer its line than the shown hole's. Otherwise (no GPS, off
 * the hole, arrived at the next one) the shown hole is the one to play.
 */
export function isPreview(
	position: LatLng | null,
	current: MappedHole,
	shown: MappedHole,
): boolean {
	if (!position || !current.anchors || !shown.anchors) return false;
	if (!isOnHole(position, current.anchors)) return false;
	return (
		!isOnHole(position, shown.anchors) ||
		offLine(position, shown.anchors, shown) >=
			offLine(position, current.anchors, current)
	);
}

export type PlayStatus =
	| { kind: "preview" | "offHole" | "noGps" | "offline" }
	| { kind: "weak"; meters: number };

/** The accuracy of a fix too weak to trust, else null. */
export const weakAccuracy = (meters: number | null): number | null =>
	meters && meters > GPS_WEAK_ACCURACY_M ? meters : null;

/** The one thing to know about the numbers on screen, if anything. */
export function playStatus({
	preview,
	hasAnchors,
	located,
	hasFix,
	accuracyMeters,
	offline,
}: {
	preview: boolean;
	hasAnchors: boolean;
	located: boolean;
	hasFix: boolean;
	accuracyMeters: number | null;
	offline: boolean;
}): PlayStatus | null {
	if (preview) return { kind: "preview" };
	if (!located && hasAnchors) return { kind: hasFix ? "offHole" : "noGps" };
	const weak = weakAccuracy(accuracyMeters);
	if (weak) return { kind: "weak", meters: Math.round(weak) };
	return offline ? { kind: "offline" } : null;
}

/** What the Lock Screen shows for this hole. */
export function lockScreenHole({
	anchors,
	title,
	holeRef,
	detail,
	par,
	score,
	units,
	labels,
	conditions,
	url,
}: {
	anchors: HoleAnchors;
	title: string;
	holeRef: string;
	detail: string;
	/** "Par 4". */
	par: string;
	/** From `scoreSoFar`. */
	score: string;
	units: Units;
	labels: { front: string; center: string; back: string; playsLike: string };
	conditions: ShotConditions;
	url: string;
}): LiveHole {
	return {
		anchors,
		props: {
			hole: title,
			holeShort: holeLabel(holeRef),
			detail,
			par,
			score,
			unit: units,
			frontLabel: labels.front,
			centerLabel: labels.center,
			backLabel: labels.back,
		},
		playsLike: (position) => {
			const meters = greenPlaysMeters(position, anchors, conditions);
			return meters === null
				? undefined
				: fmt(labels.playsLike, { d: distanceValue(meters, units) });
		},
		format: (meters) => distanceValue(meters, units),
		url,
		accepts: (fix) => isOnHole(fix, anchors),
	};
}

/**
 * The owner's gross score so far against par ("+3", "E", "−1"), over the
 * holes with strokes; "" before any. Picked-up holes don't count, as on the
 * card. In a scramble player 0 is the owner's team. Any format: gross to par.
 */
export function scoreSoFar(
	holes: readonly { par: number }[],
	scores: readonly HoleScore[],
): string {
	const strokes = playerStrokes(holes.length, scores, OWNER_INDEX);
	if (strokes.every((s) => s === null)) return "";
	return formatVsPar(vsPar(holes, strokes));
}

/**
 * What the Play pill does on a hole (APP-2061): score it, or, once the owner
 * has a result there, edit it with the saved strokes (null for a pick-up).
 */
export type PillScore =
	{ kind: "score" } | { kind: "edit"; strokes: number | null };

export function pillScore(
	scores: readonly HoleScore[],
	holeIndex: number,
): PillScore {
	const saved = scoreAt(scores, holeIndex, OWNER_INDEX);
	if (!hasResult(saved)) return { kind: "score" };
	return { kind: "edit", strokes: saved?.nr ? null : (saved?.strokes ?? null) };
}

/**
 * What the next-tee offer asks: score the hole being left when the owner has
 * no result on it yet (a picked-up hole counts as scored), otherwise move on.
 */
export function nextTeeAction(
	scores: readonly HoleScore[],
	holeIndex: number,
): "score" | "advance" {
	return hasResult(scoreAt(scores, holeIndex, OWNER_INDEX))
		? "advance"
		: "score";
}

/**
 * The hole whose tee is offered on leaving `holeIndex`, null on the last hole
 * played. The hole being left counts as entered now, scored or not, so a round
 * started on hole 10 offers hole 1 from hole 18 (APP-928).
 */
export function nextTeeHole(
	holeCount: number,
	scores: readonly RecordedScore[],
	holeIndex: number,
	startHoleIndex?: number,
): number | null {
	const leaving = { holeIndex, playerIndex: OWNER_INDEX, nr: true };
	return nextHole(holeCount, [...scores, leaving], holeIndex, startHoleIndex);
}

export type WindRelation = "head" | "tail" | "left" | "right";

/** Below this the wind is calm and the title leaves it out. */
const CALM_MS = 0.5;

/**
 * The wind as the hole title shows it: its speed in the player's units
 * (km/h with metres, mph with yards), the angle to turn an up arrow so it
 * points where the wind blows on a map with the line of play upwards, and
 * where it comes from for a player facing the green. Null when calm.
 */
export function windDisplay(
	wind: Wind | null,
	playBearing: number,
	units: Units,
): { speed: number; rotateDegrees: number; relation: WindRelation } | null {
	if (!wind || wind.speedMs < CALM_MS) return null;
	const speed = Math.round(wind.speedMs * (units === "yd" ? 2.23694 : 3.6));
	// From the line of play, -180..180: 0 straight at the player.
	const from = ((((wind.fromDegrees - playBearing) % 360) + 540) % 360) - 180;
	const relation: WindRelation =
		Math.abs(from) <= 45
			? "head"
			: Math.abs(from) >= 135
				? "tail"
				: from > 0
					? "right"
					: "left";
	return {
		speed,
		rotateDegrees: (((from + 180) % 360) + 360) % 360,
		relation,
	};
}
