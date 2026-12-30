import { describe, expect, it } from "vitest";
import { haversineMeters, type LatLng } from "./geo";
import {
	doglegAhead,
	greenNumbers,
	hazardsInPlay,
	holeAnchors,
	holeTees,
	metersFromTees,
	railTargets,
	stepAlongPlay,
} from "./hole-view";

// A hole running due north: tee at 0, green ~330 m north (0.003°).
const p = (dLat: number, dLng = 0) => ({ lat: 52 + dLat, lng: 5.9 + dLng });
const square = (dLat: number, dLng: number, r = 0.0001) => [
	p(dLat - r, dLng - r),
	p(dLat - r, dLng + r),
	p(dLat + r, dLng + r),
	p(dLat + r, dLng - r),
];
const geo = {
	holeLine: [p(0), p(0.003)],
	tees: [square(0, 0)],
	greens: [square(0.003, 0, 0.0001)],
	fairways: [],
	bunkers: [square(0.0018, 0.0002), square(0.0034, 0)],
	water: [square(0.0025, -0.0003), square(-0.0005, 0)],
};

describe("holeAnchors", () => {
	it("uses tee box and green centroids", () => {
		const a = holeAnchors(geo);
		expect(a?.tee.lat).toBeCloseTo(52, 6);
		expect(a?.green.lat).toBeCloseTo(52.003, 6);
		expect(a?.greenRing).toHaveLength(4);
	});
	it("plays from the tee box of the round's color, else the back tee", () => {
		const teeBoxes = [
			{ position: p(0.0005), colors: ["red", "orange"] },
			{ position: p(-0.0005), colors: ["white"] },
		];
		const withBoxes = { ...geo, teeBoxes };
		expect(holeAnchors(withBoxes, "red")?.tee).toEqual(p(0.0005));
		expect(holeAnchors(withBoxes, "white")?.tee).toEqual(p(-0.0005));
		expect(holeAnchors(withBoxes, "blue")?.tee).toEqual(p(-0.0005));
		expect(holeAnchors(withBoxes)?.tee).toEqual(p(-0.0005));
	});
	it("takes the farthest mapped tee when one was bucketed from a nearby hole", () => {
		const a = holeAnchors({ ...geo, tees: [square(0.0028, 0), square(0, 0)] });
		expect(a?.tee.lat).toBeCloseTo(52, 6);
	});
	it("spans the hole to its farthest tee or corner, whichever is played", () => {
		const teeBoxes = [
			{ position: p(0.0005), colors: ["red"] },
			{ position: p(-0.0005), colors: ["white"] },
		];
		const span = holeAnchors({ ...geo, teeBoxes }, "red")?.spanMeters;
		expect(Math.round(span ?? 0)).toBe(Math.round(0.0035 * 111195));
		const dogleg = [p(0.002), p(0.002, 0.01), p(0.003)];
		const corner = holeAnchors({ ...geo, holeLine: dogleg }, "red");
		expect(corner?.spanMeters).toBeGreaterThan(680);
	});
	it("falls back to the hole line, and to null", () => {
		const a = holeAnchors({ ...geo, tees: [], greens: [] });
		expect(a?.tee).toEqual(p(0));
		expect(a?.green).toEqual(p(0.003));
		expect(a?.greenRing).toBeNull();
		expect(
			holeAnchors({ ...geo, holeLine: [], tees: [], greens: [] }),
		).toBeNull();
	});
});

describe("hazardsInPlay", () => {
	it("keeps hazards ahead of you and short of the green, nearest first", () => {
		const hazards = hazardsInPlay(p(0), p(0.003), geo);
		expect(hazards.map((h) => h.kind)).toEqual(["bunker", "water"]);
		expect(hazards[0].reach).toBeLessThan(hazards[0].carry);
		expect(Math.round(hazards[0].reach)).toBeGreaterThan(185);
	});
	it("says which side of the line of play a hazard lies", () => {
		const hazards = hazardsInPlay(p(0), p(0.003), {
			holeLine: geo.holeLine,
			bunkers: [square(0.001, 0.0003)],
			water: [square(0.0015, -0.0003), square(0.002, 0)],
		});
		expect(hazards.map((h) => h.side)).toEqual(["right", "left", "center"]);
	});
	it("keeps a lake beside the line on its side, even curling past the green", () => {
		const crescent = [
			p(0.0025, 0.0001),
			p(0.0025, 0.0002),
			p(0.0035, 0.0002),
			p(0.0035, -0.0002),
			p(0.0033, -0.0002),
			p(0.0033, 0.0001),
		];
		const hazards = hazardsInPlay(p(0), p(0.003), {
			holeLine: [p(0), p(0.003)],
			bunkers: [],
			water: [crescent],
		});
		expect(hazards.map((h) => h.side)).toEqual(["right"]);
	});
	it("lists every hazard in play, however many", () => {
		const hazards = hazardsInPlay(p(0), p(0.003), {
			holeLine: [p(0), p(0.003)],
			bunkers: [square(0.0005, 0.0003), square(0.0025, 0.0003)],
			water: [
				square(0.001, 0.0003),
				square(0.0015, -0.0003),
				square(0.002, 0),
				square(0.0027, 0),
			],
		});
		expect(hazards.map((h) => [h.kind, h.side])).toEqual([
			["bunker", "right"],
			["water", "right"],
			["water", "left"],
			["water", "center"],
			["bunker", "right"],
			["water", "center"],
		]);
	});
	it("follows a dogleg instead of the straight line to the green", () => {
		// Up 330 m, then 137 m east. The bunker sits on the corner, far off the
		// direct tee-to-green line.
		const dogleg = [p(0), p(0.003), p(0.003, 0.002)];
		const onCorner = square(0.003, 0.0002);
		const hazards = hazardsInPlay(
			p(0),
			p(0.003, 0.002),
			{ holeLine: dogleg, bunkers: [onCorner], water: [] },
			{ maxMeters: 600 },
		);
		expect(hazards).toHaveLength(1);
	});
	it("ignores hazards behind you, and those well behind the green", () => {
		const behindYou = square(-0.0003, 0);
		const longPastGreen = square(0.001, 0);
		const justPastGreen = square(0.00032, 0, 0.00005);
		const from = p(0);
		const hazards = hazardsInPlay(from, p(0.0003), {
			holeLine: [from, p(0.0003)],
			bunkers: [behindYou, longPastGreen, justPastGreen],
			water: [],
		});
		expect(hazards.map((h) => Math.round(h.reach))).toEqual([
			Math.round(0.00027 * 111195),
		]);
	});
	it("reads touching pieces of a ditch as one water hazard", () => {
		const piece = (from: number, to: number) => [
			p(from, 0.0002),
			p(from, 0.00025),
			p(to, 0.00025),
			p(to, 0.0002),
		];
		const hazards = hazardsInPlay(p(0), p(0.003), {
			holeLine: geo.holeLine,
			bunkers: [],
			water: [piece(0.0005, 0.001), piece(0.001, 0.0016)],
		});
		expect(hazards).toHaveLength(1);
		expect(hazards[0].carry).toBeGreaterThan(0.0015 * 111195);
	});
	it("measures water across the line where the line crosses it", () => {
		// 33 m of the line is in this lake; its shore runs on 200 m beside the line.
		const lake = [
			p(0.0005, -0.0002),
			p(0.0005, 0.0005),
			p(0.0025, 0.0005),
			p(0.0025, 0.0002),
			p(0.0008, 0.0002),
			p(0.0008, -0.0002),
		];
		const [across, beside] = hazardsInPlay(p(0), p(0.003), {
			holeLine: geo.holeLine,
			bunkers: [],
			water: [lake],
		});
		expect(across.side).toBe("center");
		expect(Math.round(across.reach)).toBe(56);
		expect(Math.round(across.carry)).toBe(89);
		expect(beside.side).toBe("right");
		expect(Math.round(beside.carry)).toBeGreaterThan(270);
	});
	it("lists each stretch when the line crosses the same water twice", () => {
		const horseshoe = [
			p(0.0003, -0.0002),
			p(0.0003, 0.0002),
			p(0.0009, 0.0002),
			p(0.0009, -0.0002),
			p(0.0008, -0.0002),
			p(0.0008, 0.0001),
			p(0.0004, 0.0001),
			p(0.0004, -0.0002),
		];
		const across = hazardsInPlay(p(0), p(0.003), {
			holeLine: geo.holeLine,
			bunkers: [],
			water: [horseshoe],
		}).filter((h) => h.side === "center");
		expect(
			across.map((h) => [Math.round(h.reach), Math.round(h.carry)]),
		).toEqual([
			[33, 44],
			[89, 100],
		]);
	});
	it("measures water beside the line along its bank, not its far shore", () => {
		// The near bank runs 22 m off the line, the far shore 300 m away.
		const bank = [
			p(0.001, 0.0003),
			p(0.0015, 0.0003),
			p(0.0015, 0.005),
			p(0.001, 0.005),
		];
		const [beside] = hazardsInPlay(p(0), p(0.003), {
			holeLine: geo.holeLine,
			bunkers: [],
			water: [bank],
		});
		expect(beside.side).toBe("right");
		expect(beside.reach).toBeGreaterThan(110);
		expect(beside.carry).toBeLessThan(175);
	});
	it("drops hazards out of range", () => {
		expect(hazardsInPlay(p(0), p(0.003), geo, { maxMeters: 150 })).toEqual([]);
	});
});

describe("greenNumbers", () => {
	it("gives front < center < back to a polygon, center-only to a point", () => {
		const a = holeAnchors(geo);
		if (!a) throw new Error("no anchors");
		const n = greenNumbers(p(0), a);
		expect(n.front).toBeLessThan(n.center);
		expect(n.back).toBeGreaterThan(n.center);
		const bare = greenNumbers(p(0), { ...a, greenRing: null });
		expect(bare.front).toBe(bare.back);
	});
});

describe("aiming along a dogleg", () => {
	// 200 m north, then 150 m east.
	const north = (m: number) => m / 111_195;
	const east = (m: number) => m / 68_460;
	const tee = { lat: 52, lng: 5 };
	const corner = { lat: 52 + north(200), lng: 5 };
	const green = { lat: corner.lat, lng: 5 + east(150) };
	const holeLine = [tee, corner, green];
	const half = { lat: north(10), lng: east(10) };
	const square = (c: LatLng): LatLng[] => [
		{ lat: c.lat - half.lat, lng: c.lng - half.lng },
		{ lat: c.lat - half.lat, lng: c.lng + half.lng },
		{ lat: c.lat + half.lat, lng: c.lng + half.lng },
		{ lat: c.lat + half.lat, lng: c.lng - half.lng },
	];
	const geo = {
		holeLine,
		fairways: [],
		greens: [square(green)],
		tees: [],
		water: [],
		bunkers: [square({ lat: 52 + north(100), lng: 5 + east(25) })],
	};
	const anchors = holeAnchors(geo);
	if (!anchors) throw new Error("no anchors");

	it("finds the corner until you reach it", () => {
		expect(doglegAhead(tee, green, holeLine)).toEqual(corner);
		expect(doglegAhead(corner, green, holeLine)).toBeNull();
		expect(doglegAhead(tee, green, [tee, green])).toBeNull();
	});

	it("lists every target far to near, hazards with their side", () => {
		const rows = railTargets(tee, anchors, geo);
		expect(rows.map((r) => r.kind)).toEqual([
			"back",
			"center",
			"front",
			"dogleg",
			"bunker",
		]);
		const bunker = rows[4];
		expect(bunker.side).toBe("right");
		expect(bunker.carry).toBeGreaterThan(bunker.meters);
		expect(rows[3].meters).toBeCloseTo(200, 0);
	});

	it("aims the green's rows as far away as they say", () => {
		for (const row of railTargets(tee, anchors, geo).slice(0, 3)) {
			expect(haversineMeters(tee, row.at)).toBeCloseTo(row.meters, 0);
		}
	});

	it("leaves out what lies behind you", () => {
		const beyond = { lat: corner.lat, lng: 5 + east(40) };
		expect(railTargets(beyond, anchors, geo).map((r) => r.kind)).toEqual([
			"back",
			"center",
			"front",
		]);
	});

	it("lists only the middle of a green without an outline", () => {
		const bare = { ...geo, greens: [] };
		const point = holeAnchors(bare);
		if (!point) throw new Error("no anchors");
		const kinds = railTargets(tee, point, bare).map((r) => r.kind);
		expect(kinds).toEqual(["center", "dogleg", "bunker"]);
	});

	it("steps along the line of play and around the corner", () => {
		const at = { lat: 52 + north(195), lng: 5 };
		const next = stepAlongPlay(at, tee, green, holeLine, 10);
		expect(haversineMeters(corner, next)).toBeCloseTo(5, 0);
		expect(next.lng).toBeGreaterThan(5);
		const back = stepAlongPlay(at, tee, green, holeLine, -10);
		expect(haversineMeters(tee, back)).toBeCloseTo(185, 0);
		expect(stepAlongPlay(tee, tee, green, holeLine, -10)).toEqual(tee);
	});
});

describe("holeTees", () => {
	it("lists tee boxes and the hole line's start as spots, and tee areas", () => {
		const tees = holeTees({
			teeBoxes: [{ position: p(0), colors: ["yellow"] }],
			tees: [square(0.001, 0), [p(0), p(0.0001)]],
			holeLine: [p(-0.001), p(0.003)],
		});
		expect(tees.spots).toEqual([p(0), p(-0.001)]);
		expect(tees.areas).toEqual([square(0.001, 0)]);
		expect(holeTees({ tees: [] })).toEqual({ spots: [], areas: [] });
	});
});

describe("metersFromTees", () => {
	// A tee area about 22 m on a side, centred ~111 m north of p(0).
	const area = square(0.001, 0);
	const tees = { spots: [p(0)], areas: [area] };

	it("is 0 inside a tee area", () => {
		expect(metersFromTees(p(0.001), tees)).toBe(0);
	});

	it("measures to a tee area's edge, not its centre", () => {
		// 40 m north of the area's north edge: ~51 m from its centre.
		const north = p(0.0011 + 40 / 111_200);
		const fromEdge = metersFromTees(north, { spots: [], areas: [area] });
		expect(fromEdge).toBeGreaterThan(39);
		expect(fromEdge).toBeLessThan(41);
	});

	it("takes the nearest spot, and Infinity without any tee", () => {
		expect(metersFromTees(p(-0.0001), tees)).toBeLessThan(12);
		expect(metersFromTees(p(0), { spots: [], areas: [] })).toBe(Infinity);
	});
});
