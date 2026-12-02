import { type Club, suggestClub } from "@fairway/core/club-suggest";
import { distanceValue, holeLabel, type Units } from "@fairway/core/format";
import {
	GPS_WEAK_ACCURACY_M,
	haversineMeters,
	interpolate,
	type LatLng,
} from "@fairway/core/geo";
import type { HazardInPlay, HoleAnchors } from "@fairway/core/hole-view";
import {
	type HoleScore,
	hasResult,
	OWNER_INDEX,
	playerStrokes,
	type RecordedScore,
	scoreAt,
} from "@fairway/core/round";
import { formatVsPar, vsPar } from "@fairway/core/scoring";
import type { LiveHole } from "../../live/hole/live-hole";
import { nextHole } from "../../rounds/scoring/score-model";

/**
 * Golfshot's default: the green when it is in reach of your longest club,
 * otherwise a lay-up point that far down the you → green line.
 */
export function defaultTarget(
	from: LatLng,
	green: LatLng,
	bag: ReadonlyArray<Club>,
): LatLng {
	const toGreen = haversineMeters(from, green);
	const longest = Math.max(0, ...bag.map((c) => c.carryMeters));
	if (longest === 0 || toGreen <= longest + 10) return green;
	return interpolate(from, green, longest / toGreen);
}

/** "152 · 7i": the leg length with the club that carries it. */
export function legLabel(
	meters: number,
	units: Units,
	bag: ReadonlyArray<Club>,
	withClub: boolean,
): string {
	const club = withClub ? suggestClub(bag, meters) : null;
	const n = distanceValue(meters, units);
	return club ? `${n} · ${club.name}` : n;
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

export function hazardLabel(hazard: HazardInPlay, units: Units): string {
	return `${hazard.kind === "water" ? "W" : "B"} ${distanceValue(hazard.reach, units)}/${distanceValue(hazard.carry, units)}`;
}

export type GpsNotice =
	| { kind: "offHole" | "noGps" }
	| { kind: "weak"; meters: number };

/** What the player should know about their fix, if anything. */
export function gpsNotice({
	hasAnchors,
	located,
	hasFix,
	accuracyMeters,
}: {
	hasAnchors: boolean;
	located: boolean;
	hasFix: boolean;
	accuracyMeters: number | null;
}): GpsNotice | null {
	if (!located && hasAnchors) return { kind: hasFix ? "offHole" : "noGps" };
	return accuracyMeters && accuracyMeters > GPS_WEAK_ACCURACY_M
		? { kind: "weak", meters: Math.round(accuracyMeters) }
		: null;
}

/**
 * What the Lock Screen shows for this hole. Null with "GPS while locked" off:
 * nothing would update it while locked, and stale distances mislead.
 */
export function lockScreenHole({
	preferred,
	anchors,
	title,
	holeRef,
	detail,
	par,
	score,
	units,
	labels,
	url,
}: {
	preferred: boolean;
	anchors: HoleAnchors;
	title: string;
	holeRef: string;
	detail: string;
	/** "Par 4". */
	par: string;
	/** From `scoreSoFar`. */
	score: string;
	units: Units;
	labels: { front: string; center: string; back: string };
	url: string;
}): LiveHole | null {
	if (!preferred) return null;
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
