import { effectiveBag } from "@fairway/core/club-suggest";
import { GPS_WEAK_ACCURACY_M, haversineMeters } from "@fairway/core/geo";
import {
	aimLegs,
	defaultTarget,
	isOnHole,
	isPreview,
	lockScreenHole,
	nextTeeAction,
	nextTeeHole,
	pillScore,
	playerPosition,
	playStatus,
	scoreSoFar,
	walkedPast,
	windDisplay,
} from "./play-model";

const tee = { lat: 52, lng: 5.9 };
const green = { lat: 52.004, lng: 5.9 }; // ~445 m
const bag = [
	{ name: "Driver", carryMeters: 230 },
	{ name: "7i", carryMeters: 150 },
];

describe("play model", () => {
	it("lays up at the longest club on a long hole, else targets the green", () => {
		const t = defaultTarget(tee, green, bag, undefined);
		expect(haversineMeters(tee, t)).toBeCloseTo(230, 0);
		const near = { lat: 52.0025, lng: 5.9 };
		expect(defaultTarget(near, green, bag, undefined)).toEqual(green);
		expect(defaultTarget(tee, green, [], undefined)).toEqual(green);
	});

	it("aims at the corner of a dogleg ahead, until it is behind you", () => {
		const corner = { lat: 52.002, lng: 5.902 };
		const line = [tee, corner, green];
		expect(defaultTarget(tee, green, bag, line)).toEqual(corner);
		// In reach from there, corner or not.
		const past = { lat: 52.0026, lng: 5.9015 };
		expect(defaultTarget(past, green, bag, line)).toEqual(green);
	});

	it("puts the club on the first leg and the rest on the second", () => {
		const at = (meters: number) => ({ lat: 52 + meters / 111_195, lng: 5.9 });
		expect(aimLegs(tee, at(148), at(300), bag, "m")).toEqual({
			toTarget: "148",
			club: "7i",
			playsLike: null,
			toGreen: "152",
		});
		expect(aimLegs(tee, at(148), at(300), [], "yd")).toEqual({
			toTarget: "162",
			club: null,
			playsLike: null,
			toGreen: "166",
		});
	});

	it("drops the second leg once the ring is at the green", () => {
		const at = (meters: number) => ({ lat: 52 + meters / 111_195, lng: 5.9 });
		expect(aimLegs(tee, at(141), at(150), bag, "m").toGreen).toBeNull();
		expect(aimLegs(tee, at(138), at(150), bag, "m").toGreen).toBe("12");
	});

	it("says what leg 1 plays like and picks the club for it (APP-237)", () => {
		const at = (meters: number) => ({ lat: 52 + meters / 111_195, lng: 5.9 });
		// 185 m into a 10 m/s headwind plays like 185 × 1.22 ≈ 226: a driver.
		const windy = aimLegs(tee, at(185), at(300), bag, "m", {
			samples: null,
			wind: { speedMs: 10, fromDegrees: 0 },
		});
		expect(windy.toTarget).toBe("185");
		expect(windy.playsLike).toBe("226");
		expect(windy.club).toBe("Driver");
		// 8 m uphill.
		const uphill = aimLegs(tee, at(150), at(300), bag, "m", {
			samples: [
				{ ...tee, meters: 2 },
				{ ...at(150), meters: 10 },
			],
			wind: null,
		});
		expect(uphill.playsLike).toBe("158");
	});

	it("leaves plays-like out when it differs by less than 2 m", () => {
		const at = (meters: number) => ({ lat: 52 + meters / 111_195, lng: 5.9 });
		const calm = aimLegs(tee, at(150), at(300), bag, "m", {
			samples: null,
			wind: { speedMs: 0.3, fromDegrees: 0 },
		});
		expect(calm.playsLike).toBeNull();
		expect(calm.club).toBe("7i");
	});

	it("lets the club follow plays-like even below the label's 2 m", () => {
		const at = (meters: number) => ({ lat: 52 + meters / 111_195, lng: 5.9 });
		expect(aimLegs(tee, at(189), at(300), bag, "m").club).toBe("7i");
		// 189 m into 0.4 m/s plays like ~190.7: past the 7i/Driver midpoint.
		const breeze = aimLegs(tee, at(189), at(300), bag, "m", {
			samples: null,
			wind: { speedMs: 0.4, fromDegrees: 0 },
		});
		expect(breeze.playsLike).toBeNull();
		expect(breeze.club).toBe("Driver");
	});
});

describe("walkedPast", () => {
	const at = (meters: number) => ({ lat: 52 + meters / 111_195, lng: 5.9 });
	it("is the step that takes you nearer the green than the ring", () => {
		expect(walkedPast(at(190), at(210), at(200), at(400))).toBe(true);
		expect(walkedPast(at(180), at(190), at(200), at(400))).toBe(false);
	});
	it("leaves a ring put behind you alone", () => {
		expect(walkedPast(at(390), at(392), at(380), at(400))).toBe(false);
	});
});

describe("isPreview", () => {
	// Two parallel holes, 70 m apart, played there and back.
	const east = (meters: number) => 5 + meters / 68_500;
	const hole = (x: number, from: number, to: number) => {
		const tee = { lat: 52 + from / 111_195, lng: east(x) };
		const green = { lat: 52 + to / 111_195, lng: east(x) };
		return {
			anchors: { tee, green, greenRing: null, spanMeters: 400 },
			geometry: { holeLine: [tee, green] },
		};
	};
	const current = hole(0, 0, 400);
	const next = hole(70, 400, 0);
	const spot = (x: number, y: number) => ({
		lat: 52 + y / 111_195,
		lng: east(x),
	});

	it("previews another hole while you play the current one", () => {
		expect(isPreview(spot(5, 200), current, next)).toBe(true);
	});
	it("plays the hole you have walked to", () => {
		expect(isPreview(spot(65, 395), current, next)).toBe(false);
	});
	it("plays what you pick when GPS does not place you on a hole", () => {
		expect(isPreview(null, current, next)).toBe(false);
		expect(isPreview(spot(5000, 0), current, next)).toBe(false);
	});
	it("plays a hole that is not mapped", () => {
		const unmapped = { anchors: null, geometry: null };
		expect(isPreview(spot(5, 200), current, unmapped)).toBe(false);
		expect(isPreview(spot(5, 200), unmapped, next)).toBe(false);
	});
});

describe("isOnHole", () => {
	const anchors = { green: { lat: 52.0036, lng: 5 }, spanMeters: 400 };
	it("counts a fix on or beside the hole", () => {
		expect(isOnHole({ lat: 52.001, lng: 5.001 }, anchors)).toBe(true);
		expect(isOnHole({ lat: 51.9995, lng: 5 }, anchors)).toBe(true);
	});
	it("ignores a fix two holes away", () => {
		expect(isOnHole({ lat: 51.996, lng: 5 }, anchors)).toBe(false);
	});
});

describe("playerPosition", () => {
	const anchors = {
		tee: { lat: 52, lng: 5 },
		green: { lat: 52.0036, lng: 5 },
		spanMeters: 400,
	};
	it("measures from a fix on the hole", () => {
		const onHole = { lat: 52.001, lng: 5 };
		expect(playerPosition(onHole, anchors)).toEqual({
			fix: onHole,
			player: onHole,
		});
	});
	it("falls back to the tee for no fix or one off the hole", () => {
		const tee = { fix: null, player: anchors.tee };
		expect(playerPosition(null, anchors)).toEqual(tee);
		expect(playerPosition({ lat: 51.9, lng: 5 }, anchors)).toEqual(tee);
	});
	it("stands a chosen spot where it was chosen, on the hole or not", () => {
		const offHole = { lat: 51.9, lng: 5 };
		expect(playerPosition(offHole, anchors, true)).toEqual({
			fix: offHole,
			player: offHole,
		});
	});
	it("has nothing to measure from without anchors", () => {
		expect(playerPosition({ lat: 52, lng: 5 }, null)).toEqual({
			fix: null,
			player: null,
		});
	});
});

describe("playStatus", () => {
	const calm = { preview: false, offline: false };
	const onHole = { ...calm, hasAnchors: true, located: true, hasFix: true };
	const weak = GPS_WEAK_ACCURACY_M + 1;

	it("says so when the fix is away from this hole", () => {
		expect(
			playStatus({ ...onHole, located: false, accuracyMeters: weak }),
		).toEqual({ kind: "offHole" });
	});
	it("says so when there is no fix", () => {
		expect(
			playStatus({
				...onHole,
				located: false,
				hasFix: false,
				accuracyMeters: null,
			}),
		).toEqual({ kind: "noGps" });
	});
	it("warns about a weak fix in whole metres", () => {
		expect(
			playStatus({ ...onHole, accuracyMeters: GPS_WEAK_ACCURACY_M + 5.4 }),
		).toEqual({ kind: "weak", meters: GPS_WEAK_ACCURACY_M + 5 });
	});
	it("is weak only beyond the threshold", () => {
		expect(
			playStatus({ ...onHole, accuracyMeters: GPS_WEAK_ACCURACY_M }),
		).toBeNull();
		expect(
			playStatus({ ...onHole, accuracyMeters: GPS_WEAK_ACCURACY_M + 0.1 })
				?.kind,
		).toBe("weak");
	});
	it("says nothing about a good fix or an unknown accuracy", () => {
		expect(playStatus({ ...onHole, accuracyMeters: 5 })).toBeNull();
		expect(playStatus({ ...onHole, accuracyMeters: null })).toBeNull();
	});
	it("with no hole to place the player on, only accuracy matters", () => {
		const noHole = {
			...calm,
			hasAnchors: false,
			located: false,
			hasFix: false,
		};
		expect(playStatus({ ...noHole, accuracyMeters: null })).toBeNull();
		expect(playStatus({ ...noHole, accuracyMeters: weak })?.kind).toBe("weak");
	});
});

describe("playStatus order", () => {
	const all = {
		preview: true,
		offline: true,
		hasAnchors: true,
		located: false,
		hasFix: false,
		accuracyMeters: 40,
	};
	it("says one thing: preview, then GPS, then the saved copy", () => {
		expect(playStatus(all)?.kind).toBe("preview");
		const playing = { ...all, preview: false };
		expect(playStatus(playing)?.kind).toBe("noGps");
		const located = { ...playing, located: true, hasFix: true };
		expect(playStatus(located)?.kind).toBe("weak");
		expect(playStatus({ ...located, accuracyMeters: 4 })?.kind).toBe("offline");
	});
});

describe("lockScreenHole", () => {
	const anchors = {
		tee: { lat: 52, lng: 5 },
		green: { lat: 52.0036, lng: 5 },
		greenRing: null,
		spanMeters: 445,
	};
	const input = {
		anchors,
		title: "Hole 6",
		holeRef: "(6)",
		detail: "Par 4 · Welderen",
		par: "Par 4",
		score: "+2",
		units: "yd" as const,
		labels: { front: "F", center: "C", back: "B", playsLike: "speelt {d}" },
		conditions: { samples: null, wind: null },
		url: "fairway://play",
	};

	it("describes the hole in the player's units", () => {
		const hole = lockScreenHole(input);
		expect(hole.props).toEqual({
			hole: "Hole 6",
			holeShort: "6",
			detail: "Par 4 · Welderen",
			par: "Par 4",
			score: "+2",
			unit: "yd",
			frontLabel: "F",
			centerLabel: "C",
			backLabel: "B",
		});
		expect(hole.format(150)).toBe("164");
		expect(hole.url).toBe("fairway://play");
	});
	it("uses the aim distance in yards from the 2 m threshold, before rounding", () => {
		const { tee, green } = anchors;
		for (const rise of [1.99, 2, 8]) {
			const conditions = {
				samples: [
					{ ...tee, meters: 0 },
					{ ...green, meters: rise },
				],
				wind: { speedMs: 0, fromDegrees: 0 },
			};
			const hole = lockScreenHole({ ...input, conditions });
			const aim = aimLegs(tee, green, green, [], "yd", conditions);
			expect(hole.playsLike?.(tee)).toBe(
				rise < 2 ? undefined : `speelt ${aim.playsLike}`,
			);
			expect(hole.playsLike?.(green)).toBeUndefined();
		}
	});
	it("accepts only fixes on the hole", () => {
		const hole = lockScreenHole(input);
		expect(hole.accepts({ lat: 52.001, lng: 5 })).toBe(true);
		expect(hole.accepts({ lat: 51.9, lng: 5 })).toBe(false);
	});
});

describe("scoreSoFar", () => {
	const holes = [{ par: 4 }, { par: 3 }, { par: 5 }];

	it("is empty before the owner has strokes on any hole", () => {
		expect(scoreSoFar(holes, [])).toBe("");
		expect(
			scoreSoFar(holes, [
				{ holeIndex: 0, playerIndex: 1, strokes: 5 },
				{ holeIndex: 1, playerIndex: 0, nr: true },
			]),
		).toBe("");
	});

	it("counts only the owner's scored holes against their par", () => {
		const scores = [
			{ holeIndex: 0, playerIndex: 0, strokes: 6 },
			{ holeIndex: 1, playerIndex: 0, strokes: 3 },
			{ holeIndex: 1, playerIndex: 1, strokes: 9 },
			{ holeIndex: 2, playerIndex: 0, nr: true },
		];
		expect(scoreSoFar(holes, scores)).toBe("+2");
	});

	it("reads even and under par as on the scorecard", () => {
		expect(
			scoreSoFar(holes, [{ holeIndex: 0, playerIndex: 0, strokes: 4 }]),
		).toBe("E");
		expect(
			scoreSoFar(holes, [{ holeIndex: 2, playerIndex: 0, strokes: 3 }]),
		).toBe("−2");
	});
});

describe("nextTeeAction", () => {
	it("asks to score the hole being left when the owner has no result", () => {
		expect(nextTeeAction([], 1)).toBe("score");
		// Another player's score or another hole's doesn't count.
		expect(
			nextTeeAction(
				[
					{ holeIndex: 1, playerIndex: 1, strokes: 5 },
					{ holeIndex: 0, playerIndex: 0, strokes: 4 },
				],
				1,
			),
		).toBe("score");
	});

	it("still asks for a score that was cleared", () => {
		expect(
			nextTeeAction([{ holeIndex: 1, playerIndex: 0, nr: false }], 1),
		).toBe("score");
	});

	it("moves on once the owner scored the hole, picked up included", () => {
		expect(
			nextTeeAction([{ holeIndex: 1, playerIndex: 0, strokes: 4 }], 1),
		).toBe("advance");
		expect(nextTeeAction([{ holeIndex: 1, playerIndex: 0, nr: true }], 1)).toBe(
			"advance",
		);
	});
});

describe("a sparse bag", () => {
	it("still suggests a driver from the tee of a 361 m par 4", () => {
		const sparse = effectiveBag([{ name: "7 iron", carryMeters: 145 }]);
		const far = { lat: 52 + 361 / 111_195, lng: 5.9 };
		const target = defaultTarget(tee, far, sparse, undefined);
		const meters = Math.round(haversineMeters(tee, target));
		expect(meters).toBe(230);
		expect(aimLegs(tee, target, far, sparse, "m").club).toBe("Driver");
	});
});

describe("nextTeeHole", () => {
	/** The owner's results on these holes, entered in this order. */
	const entered = (holes: number[]) =>
		holes.map((holeIndex, i) => ({
			holeIndex,
			playerIndex: 0,
			strokes: 4,
			_creationTime: 1000 + i,
		}));
	const from10 = [9, 10, 11, 12, 13, 14, 15, 16];

	it("offers hole 1 from hole 18 on a round started on hole 10", () => {
		// Hole 18 not scored yet: the golfer walks on before entering it.
		expect(nextTeeHole(18, entered(from10), 17)).toBe(0);
		expect(nextTeeHole(18, entered([...from10, 17]), 17)).toBe(0);
		// And no next tee after hole 9, the last hole played.
		const all = [...from10, 17, 0, 1, 2, 3, 4, 5, 6, 7];
		expect(nextTeeHole(18, entered(all), 8)).toBeNull();
	});

	it("goes on in card order, and offers nothing from the last hole", () => {
		expect(nextTeeHole(18, [], 0)).toBe(1);
		expect(nextTeeHole(18, entered([0, 1, 2]), 3)).toBe(4);
		const card = Array.from({ length: 17 }, (_, i) => i);
		expect(nextTeeHole(18, entered(card), 17)).toBeNull();
		// A round started on hole 10 still goes 10 → 11 before anything wraps.
		expect(nextTeeHole(18, [], 9)).toBe(10);
	});

	it("follows a stored start hole, whatever was entered first (APP-913)", () => {
		// Hole 1 scored first by mistake on a round started on hole 3.
		expect(nextTeeHole(18, entered([0, 2, 3]), 17, 2)).toBe(0);
		expect(nextTeeHole(18, entered([0, 2, 3]), 1, 2)).toBeNull();
		expect(nextTeeHole(18, [], 2, 2)).toBe(3);
	});
});

describe("pillScore (APP-2061)", () => {
	it("scores an unscored hole and edits a scored one with its strokes", () => {
		const scores = [
			{ holeIndex: 0, playerIndex: 0, strokes: 5 },
			{ holeIndex: 1, playerIndex: 0, nr: true },
			{ holeIndex: 2, playerIndex: 1, strokes: 4 },
			{ holeIndex: 3, playerIndex: 0, putts: 2 },
		];
		expect(pillScore(scores, 0)).toEqual({ kind: "edit", strokes: 5 });
		expect(pillScore(scores, 1)).toEqual({ kind: "edit", strokes: null });
		// Another player's score or putts alone leave the hole to score.
		expect(pillScore(scores, 2)).toEqual({ kind: "score" });
		expect(pillScore(scores, 3)).toEqual({ kind: "score" });
	});
});

describe("windDisplay", () => {
	it("is calm below half a metre per second", () => {
		expect(windDisplay({ speedMs: 0.4, fromDegrees: 0 }, 0, "m")).toBeNull();
		expect(windDisplay(null, 0, "m")).toBeNull();
	});

	it("shows km/h with metres and mph with yards", () => {
		const wind = { speedMs: 5, fromDegrees: 0 };
		expect(windDisplay(wind, 0, "m")?.speed).toBe(18);
		expect(windDisplay(wind, 0, "yd")?.speed).toBe(11);
	});

	it("turns the arrow to where the wind blows, the line of play up", () => {
		// Playing north into a north wind: the arrow points down at the player.
		expect(windDisplay({ speedMs: 5, fromDegrees: 0 }, 0, "m")).toMatchObject({
			rotateDegrees: 180,
			relation: "head",
		});
		// Playing east with a west wind: behind you, the arrow points up.
		expect(
			windDisplay({ speedMs: 5, fromDegrees: 270 }, 90, "m"),
		).toMatchObject({ rotateDegrees: 0, relation: "tail" });
		// Playing north with an east wind: from the right, blowing to the left.
		expect(windDisplay({ speedMs: 5, fromDegrees: 90 }, 0, "m")).toMatchObject({
			rotateDegrees: 270,
			relation: "right",
		});
		expect(
			windDisplay({ speedMs: 5, fromDegrees: 270 }, 0, "m")?.relation,
		).toBe("left");
	});
});
