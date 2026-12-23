import { parseTrace } from "@fairway/core/gps-trace";
import { renderHook } from "@testing-library/react-native";
import type { LocationObject } from "expo-location";
import { Share } from "react-native";
import {
	deleteTrace,
	forgetTraces,
	listTraces,
	recordFixes,
	setTraceRecording,
	shareTrace,
	traceShot,
	useTraceRound,
} from "./trace-recorder";

/** The phone's files, by URI. */
const mockDisk = new Map<string, string>();

jest.mock("expo-file-system", () => {
	class File {
		uri: string;
		constructor(dir: { uri: string } | string, name?: string) {
			this.uri = typeof dir === "string" ? dir : `${dir.uri}/${name}`;
		}
		get name() {
			return this.uri.split("/").at(-1) ?? "";
		}
		get exists() {
			return mockDisk.has(this.uri);
		}
		get size() {
			return mockDisk.get(this.uri)?.length ?? null;
		}
		modificationTime = 0;
		create() {
			mockDisk.set(this.uri, "");
		}
		writeSync(text: string, options?: { append?: boolean }) {
			mockDisk.set(
				this.uri,
				(options?.append ? mockDisk.get(this.uri) : "") + text,
			);
		}
		textSync() {
			return mockDisk.get(this.uri) ?? "";
		}
		delete() {
			mockDisk.delete(this.uri);
		}
	}
	class Directory {
		uri: string;
		constructor(parent: { uri: string }, name: string) {
			this.uri = `${parent.uri}/${name}`;
		}
		get exists() {
			return true;
		}
		create() {}
		delete() {
			for (const uri of [...mockDisk.keys()]) {
				if (uri.startsWith(`${this.uri}/`)) mockDisk.delete(uri);
			}
		}
		list() {
			return [...mockDisk.keys()]
				.filter((uri) => uri.startsWith(`${this.uri}/`))
				.map((uri) => new File(uri));
		}
	}
	return { Directory, File, Paths: { document: { uri: "file:///docs" } } };
});

const fix = (at: number, extra: Partial<LocationObject["coords"]> = {}) =>
	({
		timestamp: at,
		coords: {
			latitude: 52.1,
			longitude: 5.1,
			accuracy: 6,
			speed: 1.2,
			altitude: null,
			altitudeAccuracy: null,
			heading: null,
			...extra,
		},
	}) as LocationObject;

const ROUND = {
	roundId: "round1",
	courseId: "course1",
	courseName: "De Wélderen",
	hole: 0,
	enabled: true,
};

function onlyTrace() {
	const files = [...mockDisk.values()];
	expect(files).toHaveLength(1);
	return parseTrace(files[0] ?? "");
}

beforeEach(() => {
	mockDisk.clear();
	setTraceRecording(false);
});

it("writes nothing while off, even during a round", async () => {
	await renderHook(() => useTraceRound(ROUND));
	recordFixes([fix(1)], "foreground");
	expect(traceShot({ lat: 52.1, lng: 5.1 }, 0)).toBeNull();
	expect(mockDisk.size).toBe(0);
});

it("writes nothing without a real round on Play", async () => {
	setTraceRecording(true);
	recordFixes([fix(1)], "background");
	await renderHook(() => useTraceRound({ ...ROUND, enabled: false }));
	recordFixes([fix(2)], "foreground");
	expect(mockDisk.size).toBe(0);
});

it("drops a shot still saving when the golfer signs out", async () => {
	setTraceRecording(true);
	await renderHook(() => useTraceRound(ROUND));
	const saved = traceShot({ lat: 52, lng: 5 }, 0);
	forgetTraces();
	saved?.();
	expect(mockDisk.size).toBe(0);
});

it("records foreground and background samples and marked shots with their hole", async () => {
	setTraceRecording(true);
	const { rerender } = await renderHook(
		(props: typeof ROUND) => useTraceRound(props),
		{ initialProps: ROUND },
	);
	recordFixes([fix(10)], "foreground");
	traceShot({ lat: 52.2, lng: 5.2 }, 0)?.();
	await rerender({ ...ROUND, hole: 1 });
	recordFixes([fix(20), fix(30, { speed: -1, accuracy: null })], "background");

	const trace = onlyTrace();
	expect(trace.round).toMatchObject({
		roundId: "round1",
		courseId: "course1",
		courseName: "De Wélderen",
	});
	expect(trace.fixes).toEqual([
		expect.objectContaining({ at: 10, source: "foreground", hole: 0 }),
		expect.objectContaining({ at: 20, source: "background", hole: 1 }),
		// iOS's -1 for an unknown speed is no speed.
		expect.objectContaining({ at: 30, speed: null, accuracy: null }),
	]);
	expect(trace.shots).toEqual([
		expect.objectContaining({ lat: 52.2, lng: 5.2, hole: 0 }),
	]);
});

it("appends to the same file when the round is reopened", async () => {
	setTraceRecording(true);
	const first = await renderHook(() => useTraceRound(ROUND));
	recordFixes([fix(1)], "foreground");
	await first.unmount();
	// Play closed (or the app was killed): nothing to attach a sample to.
	recordFixes([fix(2)], "foreground");
	await renderHook(() => useTraceRound({ ...ROUND, hole: 4 }));
	recordFixes([fix(3)], "foreground");

	const trace = onlyTrace();
	expect(trace.fixes.map((f) => [f.at, f.hole])).toEqual([
		[1, 0],
		[3, 4],
	]);
	expect(trace.skipped).toBe(0);
});

it("lists, shares and deletes a recording", async () => {
	setTraceRecording(true);
	await renderHook(() => useTraceRound(ROUND));
	recordFixes([fix(1)], "foreground");
	const [trace] = listTraces();
	expect(trace?.name).toMatch(
		/^fairway-trace-\d{4}-\d\d-\d\d-\d{4}-round1\.jsonl$/,
	);

	const shared = jest
		.spyOn(Share, "share")
		.mockResolvedValue({ action: "sharedAction", activityType: undefined });
	if (!trace) throw new Error("no trace");
	await shareTrace(trace);
	expect(shared).toHaveBeenCalledWith({ url: trace.uri });

	deleteTrace(trace);
	expect(listTraces()).toEqual([]);
	// Recording carries on into a new file.
	recordFixes([fix(2)], "foreground");
	expect(onlyTrace().fixes).toHaveLength(1);
});

it("keeps a shot saved after Play closed, at the time it was marked", async () => {
	setTraceRecording(true);
	const now = jest.spyOn(Date, "now").mockReturnValue(1_000);
	const play = await renderHook(() => useTraceRound(ROUND));
	const saved = traceShot({ lat: 52.3, lng: 5.3 }, 2);
	await play.unmount();
	now.mockReturnValue(9_000);
	saved?.();
	now.mockRestore();
	expect(onlyTrace().shots).toEqual([
		{ type: "shot", at: 1_000, lat: 52.3, lng: 5.3, hole: 2 },
	]);
});

it("starts a new line after one a kill cut short", async () => {
	setTraceRecording(true);
	const first = await renderHook(() => useTraceRound(ROUND));
	recordFixes([fix(1)], "foreground");
	await first.unmount();
	const [uri] = [...mockDisk.keys()];
	if (!uri) throw new Error("no file");
	mockDisk.set(uri, `${mockDisk.get(uri)}{"type":"fix","at":2,"la`);
	await renderHook(() => useTraceRound(ROUND));
	recordFixes([fix(3)], "foreground");
	const trace = onlyTrace();
	expect(trace.fixes.map((f) => f.at)).toEqual([1, 3]);
	expect(trace.skipped).toBe(1);
});

it("forgets the switch and every recording on sign-out", async () => {
	setTraceRecording(true);
	await renderHook(() => useTraceRound(ROUND));
	recordFixes([fix(1)], "foreground");
	forgetTraces();
	expect(listTraces()).toEqual([]);
	recordFixes([fix(2)], "foreground");
	expect(mockDisk.size).toBe(0);
});
