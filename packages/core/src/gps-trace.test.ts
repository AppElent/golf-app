// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	fixtureName,
	fixtureSummary,
	parseTrace,
	type TraceLine,
	traceFixture,
	traceLine,
} from "./gps-trace";

const sample = readFileSync(
	new URL("./__fixtures__/gps-trace-sample.jsonl", import.meta.url),
	"utf8",
);

const round: TraceLine = {
	type: "round",
	format: "fairway-gps-trace",
	version: 1,
	roundId: "r1",
	courseId: "c1",
	courseName: "De Wélderen",
	at: 0,
};

describe("parseTrace", () => {
	it("reads the sample export and skips the line a kill cut off", () => {
		const trace = parseTrace(sample);
		expect(trace.round.courseName).toBe("Golfbaan Sample");
		expect(trace.shots).toHaveLength(4);
		expect(trace.fixes).toHaveLength(17);
		expect(trace.skipped).toBe(1);
	});

	it("round-trips what the phone writes, in time order", () => {
		const text = [
			round,
			{
				type: "fix",
				at: 20,
				lat: 1,
				lng: 2,
				accuracy: null,
				speed: null,
				source: "background",
				hole: null,
			},
			{
				type: "fix",
				at: 10,
				lat: 1,
				lng: 2,
				accuracy: 4,
				speed: 0.5,
				source: "foreground",
				hole: 0,
			},
			{ type: "shot", at: 15, lat: 1, lng: 2, hole: 0 },
		]
			.map((line) => traceLine(line as TraceLine))
			.join("");
		const trace = parseTrace(text);
		expect(trace.fixes.map((fix) => fix.at)).toEqual([10, 20]);
		expect(trace.shots).toEqual([
			{ type: "shot", at: 15, lat: 1, lng: 2, hole: 0 },
		]);
		expect(trace.skipped).toBe(0);
	});

	it("refuses a file that is not a trace", () => {
		expect(() => parseTrace('{"format":"fairway-data-export"}\n')).toThrow(
			/no round line/,
		);
	});

	it("refuses a file that mixes rounds", () => {
		const text =
			traceLine(round) + traceLine({ ...round, roundId: "r2" } as TraceLine);
		expect(() => parseTrace(text)).toThrow(/mixes rounds/);
	});

	it("refuses a newer version", () => {
		expect(() =>
			parseTrace(traceLine({ ...round, version: 2 } as TraceLine)),
		).toThrow(/newer/);
	});
});

describe("traceFixture", () => {
	it("trims to two minutes around the marked shots and drops the round id", () => {
		const fixture = traceFixture(parseTrace(sample));
		expect(fixture.course).toEqual({ id: "c_sample", name: "Golfbaan Sample" });
		expect(JSON.stringify(fixture)).not.toContain("r_sample");
		// The drive in, the walk out and the cut-off line are gone.
		expect(fixture.fixes).toHaveLength(12);
		expect(fixture.fixes[0]?.t).toBe(0);
		expect(fixture.shots.map((shot) => shot.t)).toEqual([
			60_000, 300_000, 540_000, 780_000,
		]);
		expect(fixture.startedAt).toBe("2026-12-28T10:09:00.000Z");
		expect(fixture.fixes.some((fix) => fix.source === "background")).toBe(true);
	});

	it("refuses a trace without marked shots", () => {
		expect(() => traceFixture(parseTrace(traceLine(round)))).toThrow(
			/no marked shots/,
		);
	});

	it("names and summarises the fixture", () => {
		const fixture = traceFixture(parseTrace(sample));
		expect(fixtureName(fixture)).toBe("2026-12-28-golfbaan-sample");
		expect(
			fixtureName({ ...fixture, course: { id: "c", name: "Wélderen!" } }),
		).toBe("2026-12-28-welderen");
		expect(fixtureSummary(fixture)).toEqual({
			fixes: 12,
			foreground: 8,
			background: 4,
			shots: 4,
			shotsPerHole: [
				[0, 3],
				[1, 1],
			],
			durationMinutes: 15,
		});
	});
});
