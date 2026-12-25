import { DEFAULT_BAG } from "@fairway/core/club-suggest";
import { distanceValue } from "@fairway/core/format";
import { haversineMeters, pointInPolygon } from "@fairway/core/geo";
import { act, renderHook } from "@testing-library/react-native";
import {
	PREFERENCE_KEYS,
	writePreference,
} from "../../../prefs/local-preference";
import { aimLegs } from "./play-model";
import { layUps, pinPoint } from "./shot-targets";
import { useRoundPins } from "./use-round-pins";

const at = (north: number, east = 0) => ({
	lat: north / 111195,
	lng: east / 111195,
});
const strip = (from: number, to: number) => [
	at(from, -10),
	at(from, 10),
	at(to, 10),
	at(to, -10),
];
const tee = at(0);
const anchors = {
	tee,
	green: at(150),
	greenRing: strip(135, 165),
	spanMeters: 150,
};

it("uses the chosen part of the green for distance, wind and club", () => {
	const pin = pinPoint(anchors, undefined, "back");
	expect(pinPoint(anchors, undefined, "center")).toBe(anchors.green);
	expect(
		haversineMeters(tee, pinPoint(anchors, undefined, "front")),
	).toBeCloseTo(140, 1);
	expect(aimLegs(tee, pin, pin, DEFAULT_BAG, "m")).toMatchObject({
		toTarget: "160",
		club: "6i",
		toGreen: null,
	});
	expect(
		aimLegs(tee, pin, pin, DEFAULT_BAG, "m", {
			samples: null,
			wind: { fromDegrees: 0, speedMs: 5 },
		}),
	).toMatchObject({ playsLike: "178", club: "4i" });
	expect(
		haversineMeters(
			tee,
			pinPoint({ ...anchors, greenRing: null }, undefined, "back"),
		),
	).toBeCloseTo(158, 1);
});

it("lays up before the first crossing and excludes wedge shots into water or sand", () => {
	const pin = at(300);
	const choices = layUps(
		tee,
		pin,
		{ water: [strip(190, 210), strip(173, 180)], bunkers: [strip(223, 230)] },
		"m",
		[{ name: "Driver", carryMeters: 260 }],
	);
	expect(choices.map((c) => c.meters)).toEqual([15, 50]);
	expect(aimLegs(tee, choices[0].at, pin, DEFAULT_BAG, "m")).toMatchObject({
		toTarget: "158",
		club: "6i",
		toGreen: "142",
	});
	expect(
		layUps(
			at(260),
			pin,
			{ water: [strip(173, 180)], bunkers: [] },
			"m",
			DEFAULT_BAG,
		),
	).toEqual([]);
});

it("leaves the selected direct distance in yards across a dogleg", () => {
	const pin = at(150, 60);
	const choices = layUps(
		tee,
		pin,
		{ holeLine: [tee, at(150), pin], water: [], bunkers: [] },
		"yd",
		DEFAULT_BAG,
	);
	const point = choices.find(
		(c) => distanceValue(c.meters, "yd") === "100",
	)?.at;
	if (!point) throw new Error("Missing wedge target");
	expect(point.lng).toBe(0);
	expect(aimLegs(tee, point, pin, DEFAULT_BAG, "yd").toGreen).toBe("100");
});

it("restores pins per hole only in this round and clears them with Center", async () => {
	writePreference(PREFERENCE_KEYS.pins, "{");
	const hook = () =>
		renderHook((hole: number) => useRoundPins("first", hole), {
			initialProps: 0,
		});
	const first = await hook();
	expect(first.result.current.pin).toBe("center");
	await act(async () => first.result.current.setPin("back"));
	await first.rerender(1);
	expect(first.result.current.pin).toBe("center");
	await act(async () => first.result.current.setPin("front"));
	await first.unmount();
	const resumed = await hook();
	expect(resumed.result.current.pin).toBe("back");
	await act(async () => resumed.result.current.setPin("center"));
	await resumed.rerender(1);
	expect(resumed.result.current.pin).toBe("front");
	expect((await hook()).result.current.pin).toBe("center");
	expect(
		(await renderHook(() => useRoundPins("next", 1))).result.current.pin,
	).toBe("center");
});

it("uses the last approach on a dogleg and keeps concave pins inside", () => {
	const back = pinPoint(anchors, [tee, at(150, -80), anchors.green], "back");
	expect(back.lat).toBe(anchors.green.lat);
	expect(back.lng).toBeGreaterThan(0);
	const greenRing = [
		at(135, -15),
		at(165, -15),
		at(165, 15),
		at(135, 15),
		at(135, 5),
		at(156, 5),
		at(156, -5),
		at(135, -5),
	];
	const front = pinPoint({ ...anchors, greenRing }, undefined, "front");
	expect(pointInPolygon(front, greenRing)).toBe(true);
	expect(front.lat).toBeLessThan(anchors.green.lat);
});
it("skips unusable crossings and shots longer than the bag", () => {
	for (const first of [strip(5, 12), strip(-5, 25), strip(80, 90)]) {
		const choices = layUps(
			tee,
			at(350),
			{ water: [first, strip(200, 220)], bunkers: [strip(60, 70)] },
			"m",
			DEFAULT_BAG,
		);
		expect(choices[0].kind).toBe("water");
		expect(haversineMeters(tee, choices[0].at)).toBeCloseTo(185, 1);
	}
	expect(
		layUps(
			tee,
			at(480),
			{ water: [strip(350, 360)], bunkers: [] },
			"m",
			DEFAULT_BAG,
		),
	).toEqual([]);
});
