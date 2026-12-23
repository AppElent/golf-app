/**
 * "Record rounds for shot detection" (APP-2070, step 0 of APP-1252): a
 * developer switch in the course simulator. While it is on and a real round
 * is open on Play, every sample the Play watch and the background task already
 * receive, and every hand-marked shot, is appended to a file on this phone
 * (format: `@fairway/core/gps-trace`). Nothing is uploaded; "Deel opname"
 * hands the file to the share sheet.
 *
 * It only listens: it never starts, stops or tunes location, so a trace holds
 * exactly what detection will see. Off (the default), each sample costs one
 * boolean check. Every event is written at once, so a killed app keeps what
 * came before, and reopening the round appends to the same file.
 */

import type { LatLng } from "@fairway/core/geo";
import {
	TRACE_FORMAT,
	TRACE_VERSION,
	type TraceLine,
	type TraceSource,
	traceLine,
} from "@fairway/core/gps-trace";
import { Directory, File, Paths } from "expo-file-system";
import type { LocationObject } from "expo-location";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { share } from "../../../monitoring/native-presentation";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";

const FOLDER = "gps-traces";

let recording = readPreference(PREFERENCE_KEYS.traceRecording) === "on";
const listeners = new Set<() => void>();
/** Bumped by forgetTraces, so a shot still saving writes nothing after it. */
let generation = 0;

/** The real round open on Play, and the hole in play; null when none. */
let round: {
	roundId: string;
	courseId: string;
	courseName: string;
	hole: number;
	file: File | null;
} | null = null;

function notify() {
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function useTraceRecording(): boolean {
	return useSyncExternalStore(subscribe, () => recording);
}

export function setTraceRecording(on: boolean) {
	recording = on;
	writePreference(PREFERENCE_KEYS.traceRecording, on ? "on" : "off");
	notify();
}

/**
 * Play names its round while mounted. Never for a simulated round: its
 * positions are made up.
 */
export function useTraceRound({
	roundId,
	courseId,
	courseName,
	hole,
	enabled,
}: {
	roundId: string;
	courseId: string;
	courseName: string;
	/** The hole in play (round index), not the one browsed. */
	hole: number;
	enabled: boolean;
}) {
	const holeNow = useRef(hole);
	holeNow.current = hole;
	useEffect(() => {
		if (!enabled) return;
		round = {
			roundId,
			courseId,
			courseName,
			hole: holeNow.current,
			file: null,
		};
		return () => {
			round = null;
		};
	}, [roundId, courseId, courseName, enabled]);
	useEffect(() => {
		if (enabled && round?.roundId === roundId) round.hole = hole;
	}, [roundId, hole, enabled]);
}

/** Samples as the OS gave them; from the Play watch or the background task. */
export function recordFixes(fixes: LocationObject[], source: TraceSource) {
	if (!recording || !round || fixes.length === 0) return;
	const hole = round.hole;
	append(
		fixes.map((fix) => fixLine(fix, source, hole)),
		round,
	);
}

/**
 * Taken when a shot is marked; call the result once the server saved it. The
 * label keeps the tap's time and round, so a slow save, or Play closing
 * before it lands, neither moves nor loses it. Null while not recording.
 */
export function traceShot(position: LatLng, hole: number): (() => void) | null {
	const open = round;
	if (!recording || !open) return null;
	const at = Date.now();
	const taken = generation;
	return () => {
		if (taken !== generation) return;
		append(
			[{ type: "shot", at, lat: position.lat, lng: position.lng, hole }],
			open,
		);
	};
}

export function fixLine(
	fix: LocationObject,
	source: TraceSource,
	hole: number | null,
): TraceLine {
	const known = (value: number | null | undefined) =>
		value == null || value < 0 ? null : value;
	return {
		type: "fix",
		at: Math.round(fix.timestamp),
		lat: fix.coords.latitude,
		lng: fix.coords.longitude,
		accuracy: known(fix.coords.accuracy),
		speed: known(fix.coords.speed),
		source,
		hole,
	};
}

function append(lines: TraceLine[], open: NonNullable<typeof round>) {
	try {
		open.file ??= openFile(open);
		open.file.writeSync(lines.map(traceLine).join(""), { append: true });
	} catch {
		// Best effort: a trace with a gap still tests detection.
	}
}

/** This round's file, created with its first line when there is none yet. */
function openFile(open: NonNullable<typeof round>): File {
	const dir = folder();
	if (!dir.exists) dir.create({ intermediates: true });
	const suffix = `-${open.roundId}.jsonl`;
	const existing = dir
		.list()
		.find(
			(entry): entry is File =>
				entry instanceof File && entry.name.endsWith(suffix),
		);
	if (existing) {
		// A kill can cut the last line short: never glue the next one onto it.
		const text = existing.textSync();
		if (text && !text.endsWith("\n")) {
			existing.writeSync("\n", { append: true });
		}
		return existing;
	}
	const now = new Date();
	const file = new File(dir, `${traceDate(now)}${suffix}`);
	file.create();
	file.writeSync(
		traceLine({
			type: "round",
			format: TRACE_FORMAT,
			version: TRACE_VERSION,
			roundId: open.roundId,
			courseId: open.courseId,
			courseName: open.courseName,
			at: now.getTime(),
		}),
	);
	return file;
}

/** `fairway-trace-2026-12-28-1012`, local time: sorts and reads well on the Mac. */
function traceDate(date: Date) {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `fairway-trace-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function folder() {
	return new Directory(Paths.document, FOLDER);
}

export interface RecordedTrace {
	uri: string;
	name: string;
	/** Bytes, when known. */
	size: number | null;
	modified: number;
}

/** Recorded rounds on this phone, newest first. */
export function listTraces(): RecordedTrace[] {
	try {
		const dir = folder();
		if (!dir.exists) return [];
		return dir
			.list()
			.filter((entry): entry is File => entry instanceof File)
			.map((file) => ({
				uri: file.uri,
				name: file.name,
				size: file.size,
				modified: file.modificationTime ?? 0,
			}))
			.sort((a, b) => b.modified - a.modified);
	} catch {
		return [];
	}
}

/** "Deel opname": AirDrop to the Mac, or save to Files. */
export async function shareTrace(trace: RecordedTrace) {
	// React Native's Android share takes text only, not a file.
	if (Platform.OS === "android") {
		await share({ message: new File(trace.uri).textSync() });
		return;
	}
	await share({ url: trace.uri });
}

/**
 * Signed out, by any path, or account deleted: the next account on this
 * phone neither inherits the switch nor sees these positions, and a shot
 * still saving for the last one is dropped.
 */
export function forgetTraces() {
	generation += 1;
	setTraceRecording(false);
	if (round) round.file = null;
	try {
		const dir = folder();
		if (dir.exists) dir.delete();
	} catch {
		// Nothing more can be done.
	}
}

export function deleteTrace(trace: RecordedTrace) {
	try {
		const file = new File(trace.uri);
		if (round?.file?.uri === file.uri) round.file = null;
		file.delete();
	} catch {
		// Already gone.
	}
}
