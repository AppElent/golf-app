/**
 * GPS traces of real rounds, recorded on the phone for shot detection
 * (APP-2070, step 0 of APP-1252). The phone appends one JSON line per event
 * (`traceLine`), so a round cut short by a killed app keeps everything written
 * before it. `traceFixture` turns an export into the trimmed fixture the
 * detector's tests read: the hand-marked shots are its truth.
 *
 * Erasable TypeScript only, without imports: `scripts/gps-trace-fixture.mjs`
 * loads this file straight into Node.
 */

/** The first line's `format`, so a reader can tell the file is a trace. */
export const TRACE_FORMAT = "fairway-gps-trace";

/** The fixture's `format`. */
export const FIXTURE_FORMAT = "fairway-gps-trace-fixture";

/** Bumped when a reader of an older file would misread a newer one. */
export const TRACE_VERSION = 1;

/** Kept before the first and after the last marked shot. */
export const TRIM_MARGIN_MS = 2 * 60_000;

/** Opens the file: which round and course it records. */
export interface TraceRoundLine {
	type: "round";
	format: typeof TRACE_FORMAT;
	version: number;
	roundId: string;
	courseId: string;
	courseName: string;
	/** When recording started, epoch ms. */
	at: number;
}

/** Where the watch (foreground) or the background task saw the phone. */
export type TraceSource = "foreground" | "background";

/** One GPS sample, as the OS gave it. */
export interface TraceFixLine {
	type: "fix";
	/** The fix's own timestamp, epoch ms. */
	at: number;
	lat: number;
	lng: number;
	/** Horizontal accuracy in meters, when the OS gave one. */
	accuracy: number | null;
	/** Meters per second, when the OS gave one (iOS reports -1 for unknown). */
	speed: number | null;
	source: TraceSource;
	/** The hole in play (round index), or null when not yet known. */
	hole: number | null;
}

/** A shot marked by hand at the ball: the label detection is measured against. */
export interface TraceShotLine {
	type: "shot";
	/** When the shot was saved, epoch ms. */
	at: number;
	lat: number;
	lng: number;
	hole: number;
}

export type TraceLine = TraceRoundLine | TraceFixLine | TraceShotLine;

/** One line of the file, newline included. */
export function traceLine(line: TraceLine): string {
	return `${JSON.stringify(line)}\n`;
}

export interface Trace {
	round: TraceRoundLine;
	/** In time order. */
	fixes: TraceFixLine[];
	/** In time order. */
	shots: TraceShotLine[];
	/** Lines that did not read as an event, such as one cut off by a kill. */
	skipped: number;
}

/**
 * Reads an export. Tolerates what a crash leaves behind (a half-written last
 * line) but not a file that is not a trace, or one that mixes rounds.
 */
export function parseTrace(text: string): Trace {
	let round: TraceRoundLine | null = null;
	const fixes: TraceFixLine[] = [];
	const shots: TraceShotLine[] = [];
	let skipped = 0;
	for (const raw of text.split("\n")) {
		if (!raw.trim()) continue;
		let line: unknown;
		try {
			line = JSON.parse(raw);
		} catch {
			skipped++;
			continue;
		}
		if (isRound(line)) {
			if (round && round.roundId !== line.roundId) {
				throw new Error(
					`Trace mixes rounds ${round.roundId} and ${line.roundId}`,
				);
			}
			round ??= line;
		} else if (isFix(line)) fixes.push(line);
		else if (isShot(line)) shots.push(line);
		else skipped++;
	}
	if (!round) throw new Error(`Not a ${TRACE_FORMAT} file: no round line`);
	if (round.version > TRACE_VERSION) {
		throw new Error(
			`Trace version ${round.version} is newer than ${TRACE_VERSION}`,
		);
	}
	const byTime = (a: { at: number }, b: { at: number }) => a.at - b.at;
	fixes.sort(byTime);
	shots.sort(byTime);
	return { round, fixes, shots, skipped };
}

/** A sample in a fixture: time since the fixture's start instead of a date. */
export interface FixtureFix {
	/** Milliseconds since `startedAt`. */
	t: number;
	lat: number;
	lng: number;
	accuracy: number | null;
	speed: number | null;
	source: TraceSource;
	hole: number | null;
}

export interface FixtureShot {
	t: number;
	lat: number;
	lng: number;
	hole: number;
}

/**
 * What the detector's tests read. No round id or account data: only the
 * course (public) and where and when the phone moved.
 */
export interface TraceFixture {
	format: typeof FIXTURE_FORMAT;
	version: number;
	course: { id: string; name: string };
	/** The first kept sample, ISO 8601: the date and the time of day. */
	startedAt: string;
	fixes: FixtureFix[];
	shots: FixtureShot[];
}

/**
 * Keeps the samples from `marginMs` before the first marked shot to
 * `marginMs` after the last (the drive to the course and the walk to the car
 * are not golf), and makes every time relative to the first kept one. A
 * trace without shots has no truth to test against, so it is refused.
 */
export function traceFixture(
	trace: Trace,
	marginMs: number = TRIM_MARGIN_MS,
): TraceFixture {
	const first = trace.shots[0];
	const last = trace.shots.at(-1);
	if (!first || !last) throw new Error("Trace has no marked shots");
	const from = first.at - marginMs;
	const to = last.at + marginMs;
	const kept = trace.fixes.filter((fix) => fix.at >= from && fix.at <= to);
	const start = Math.min(kept[0]?.at ?? first.at, first.at);
	return {
		format: FIXTURE_FORMAT,
		version: TRACE_VERSION,
		course: { id: trace.round.courseId, name: trace.round.courseName },
		startedAt: new Date(start).toISOString(),
		fixes: kept.map((fix) => ({
			t: fix.at - start,
			lat: fix.lat,
			lng: fix.lng,
			accuracy: fix.accuracy,
			speed: fix.speed,
			source: fix.source,
			hole: fix.hole,
		})),
		shots: trace.shots.map((shot) => ({
			t: shot.at - start,
			lat: shot.lat,
			lng: shot.lng,
			hole: shot.hole,
		})),
	};
}

/** `2026-12-28-de-welderen`: the fixture's file name, without extension. */
export function fixtureName(fixture: TraceFixture): string {
	const slug = fixture.course.name
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	return `${fixture.startedAt.slice(0, 10)}-${slug || "course"}`;
}

/** Counts for the round's README. */
export function fixtureSummary(fixture: TraceFixture) {
	const holes = new Map<number, number>();
	for (const shot of fixture.shots) {
		holes.set(shot.hole, (holes.get(shot.hole) ?? 0) + 1);
	}
	const lastFix = fixture.fixes.at(-1)?.t ?? 0;
	const lastShot = fixture.shots.at(-1)?.t ?? 0;
	return {
		fixes: fixture.fixes.length,
		foreground: fixture.fixes.filter((fix) => fix.source === "foreground")
			.length,
		background: fixture.fixes.filter((fix) => fix.source === "background")
			.length,
		shots: fixture.shots.length,
		/** Marked shots per hole (round index), in hole order. */
		shotsPerHole: [...holes].sort(([a], [b]) => a - b),
		durationMinutes: Math.round(Math.max(lastFix, lastShot) / 60_000),
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

const isNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value);

const isOptionalNumber = (value: unknown) => value === null || isNumber(value);

function isRound(line: unknown): line is TraceRoundLine {
	return (
		isRecord(line) &&
		line.type === "round" &&
		line.format === TRACE_FORMAT &&
		isNumber(line.version) &&
		typeof line.roundId === "string" &&
		typeof line.courseId === "string" &&
		typeof line.courseName === "string" &&
		isNumber(line.at)
	);
}

function isFix(line: unknown): line is TraceFixLine {
	return (
		isRecord(line) &&
		line.type === "fix" &&
		isNumber(line.at) &&
		isNumber(line.lat) &&
		isNumber(line.lng) &&
		isOptionalNumber(line.accuracy) &&
		isOptionalNumber(line.speed) &&
		(line.source === "foreground" || line.source === "background") &&
		isOptionalNumber(line.hole)
	);
}

function isShot(line: unknown): line is TraceShotLine {
	return (
		isRecord(line) &&
		line.type === "shot" &&
		isNumber(line.at) &&
		isNumber(line.lat) &&
		isNumber(line.lng) &&
		isNumber(line.hole)
	);
}
