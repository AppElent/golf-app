import { describe, expect, it } from "vitest";
import { haversineMeters, localToLatLng } from "./geo";
import {
	elevationGrid,
	elevationUrl,
	fetchElevations,
	fetchWind,
	headwindMs,
	heightAt,
	MAX_ELEVATION_POINTS,
	playsLike,
	riseBetween,
	showsPlaysLike,
	windUrl,
} from "./plays-like";

const tee = { lat: 52.0, lng: 5.0 };
// 150 m due north of the tee.
const north = localToLatLng(tee, { x: 0, y: 150 });

describe("headwindMs", () => {
	it("counts a wind from straight ahead in full", () => {
		expect(headwindMs(tee, north, { speedMs: 5, fromDegrees: 0 })).toBeCloseTo(
			5,
		);
	});

	it("counts a wind from behind as negative", () => {
		expect(
			headwindMs(tee, north, { speedMs: 5, fromDegrees: 180 }),
		).toBeCloseTo(-5);
	});

	it("counts a crosswind for nothing", () => {
		expect(headwindMs(tee, north, { speedMs: 5, fromDegrees: 90 })).toBeCloseTo(
			0,
		);
	});
});

describe("playsLike", () => {
	it("plays its own length without conditions", () => {
		const p = playsLike(tee, north, {});
		expect(p.playsMeters).toBeCloseTo(150, 0);
		expect(showsPlaysLike(p)).toBe(false);
	});

	it("adds a metre per metre uphill and takes one off downhill", () => {
		expect(playsLike(tee, north, { rise: 6 }).playsMeters).toBeCloseTo(156, 0);
		expect(playsLike(tee, north, { rise: -6 }).playsMeters).toBeCloseTo(144, 0);
	});

	it("weighs a headwind twice as heavily as a tailwind", () => {
		const head = playsLike(tee, north, {
			wind: { speedMs: 5, fromDegrees: 0 },
		});
		const tail = playsLike(tee, north, {
			wind: { speedMs: 5, fromDegrees: 180 },
		});
		// 150 × 5 × 2.2% = 16.5; 150 × 5 × 1.1% = 8.25.
		expect(head.windMeters).toBeCloseTo(16.5, 1);
		expect(tail.windMeters).toBeCloseTo(-8.25, 1);
	});

	it("adds height and wind together", () => {
		const p = playsLike(tee, north, {
			rise: 4,
			wind: { speedMs: 4, fromDegrees: 0 },
		});
		expect(p.playsMeters).toBeCloseTo(150 + 4 + 13.2, 0);
		expect(showsPlaysLike(p)).toBe(true);
	});

	it("never plays shorter than nothing", () => {
		const short = localToLatLng(tee, { x: 0, y: 3 });
		expect(playsLike(tee, short, { rise: -20 }).playsMeters).toBe(0);
	});
});

describe("elevationGrid", () => {
	const line = [tee, localToLatLng(tee, { x: 0, y: 400 })];

	it("samples the line and 40 m either side", () => {
		const grid = elevationGrid(line);
		expect(grid.length % 3).toBe(0);
		const [onLine, side, other] = grid;
		expect(haversineMeters(onLine, side)).toBeCloseTo(40, 0);
		expect(haversineMeters(onLine, other)).toBeCloseTo(40, 0);
		expect(haversineMeters(side, other)).toBeCloseTo(80, 0);
	});

	it("fits one request on a very long hole", () => {
		const long = [tee, localToLatLng(tee, { x: 0, y: 2000 })];
		expect(elevationGrid(long).length).toBeLessThanOrEqual(
			MAX_ELEVATION_POINTS,
		);
	});
});

describe("heightAt", () => {
	const samples = [
		{ ...tee, meters: 10 },
		{ ...north, meters: 16 },
	];

	it("returns a sample's own height on top of it", () => {
		expect(heightAt(tee, samples)).toBe(10);
	});

	it("blends between samples", () => {
		const mid = localToLatLng(tee, { x: 0, y: 75 });
		expect(heightAt(mid, samples)).toBeCloseTo(13, 0);
	});

	it("is null without samples", () => {
		expect(heightAt(tee, [])).toBeNull();
		expect(riseBetween(tee, north, [])).toBeNull();
	});

	it("gives the rise between two points", () => {
		expect(riseBetween(tee, north, samples)).toBeCloseTo(6, 5);
	});
});

describe("Open-Meteo", () => {
	const ok = (body: unknown) => async () => ({
		ok: true,
		json: async () => body,
	});

	it("reads the current wind", async () => {
		const wind = await fetchWind(
			ok({ current: { wind_speed_10m: 4.2, wind_direction_10m: 370 } }),
			tee,
		);
		expect(wind).toEqual({ speedMs: 4.2, fromDegrees: 10 });
	});

	it("asks only for the course point, in m/s", () => {
		expect(windUrl(tee)).toContain("latitude=52.00000&longitude=5.00000");
		expect(windUrl(tee)).toContain("wind_speed_unit=ms");
	});

	it("gives null for an error, a throw or a body it cannot read", async () => {
		expect(
			await fetchWind(async () => ({ ok: false, json: async () => ({}) }), tee),
		).toBeNull();
		expect(
			await fetchWind(async () => {
				throw new Error("offline");
			}, tee),
		).toBeNull();
		expect(await fetchWind(ok({ current: {} }), tee)).toBeNull();
	});

	it("pairs heights with their points", async () => {
		const samples = await fetchElevations(ok({ elevation: [3, 5.5] }), [
			tee,
			north,
		]);
		expect(samples).toEqual([
			{ ...tee, meters: 3 },
			{ ...north, meters: 5.5 },
		]);
		expect(elevationUrl([tee, north])).toContain("latitude=52.00000,");
	});

	it("refuses heights that do not match the points", async () => {
		expect(
			await fetchElevations(ok({ elevation: [3] }), [tee, north]),
		).toBeNull();
		expect(await fetchElevations(ok({ elevation: [3] }), [])).toBeNull();
	});
});
