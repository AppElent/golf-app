import { haversineMeters } from "@fairway/core/geo";
import {
	appleClosestMetersPerPoint,
	framingProjector,
	holeCamera,
	mapMiddle,
	movedCamera,
	projectorAt,
	ringCamera,
	toCoord,
} from "./hole-camera";

const tee = { lat: 52, lng: 5.9 };
const green = { lat: 52.003, lng: 5.9 }; // ~334 m due north
const base = {
	from: tee,
	green,
	width: 400,
	height: 800,
	insets: { top: 100, bottom: 100, left: 0, right: 0 },
	greenView: false,
};

/** Metres of map per point at a Google zoom level (256-pt Web Mercator tiles). */
const metersPerPoint = (zoom: number, lat: number) =>
	(156_543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;

describe("holeCamera", () => {
	it("points up the hole, centred just past half way", () => {
		const cam = holeCamera(base);
		expect(cam.heading).toBeCloseTo(0, 3);
		expect(cam.center.lat).toBeGreaterThan(52.0015);
		expect(cam.center.lat).toBeLessThan(52.0018);
	});

	it("fits the whole hole between the HUDs without leaving it small", () => {
		const cam = holeCamera(base);
		const visible = metersPerPoint(cam.zoom, cam.center.lat) * 600;
		const length = haversineMeters(tee, green);
		expect(visible).toBeGreaterThanOrEqual(length);
		expect(visible).toBeLessThan(length * 1.5);
	});

	it("zooms in further for the green view, centred on the green", () => {
		const hole = holeCamera(base);
		const view = holeCamera({ ...base, greenView: true });
		expect(view.center).toEqual(green);
		expect(view.zoom).toBeGreaterThan(hole.zoom);
		expect(view.altitude).toBeLessThan(hole.altitude);
	});
});

describe("holeCamera with what has to fit", () => {
	const beside = { ...base, insets: { ...base.insets, left: 96, right: 8 } };
	const content = { greenRing: null, holeLine: undefined, home: green };
	const at = (p: typeof tee, options: Parameters<typeof holeCamera>[0]) =>
		framingProjector(
			holeCamera(options),
			mapMiddle(options, options.insets),
		)?.project(p);

	it("puts a straight hole up the middle of the room beside the column", () => {
		const options = { ...beside, content };
		expect(at(tee, options)?.x).toBeCloseTo(244, 0);
		expect(at(green, options)?.x).toBeCloseTo(244, 0);
		// The whole ring, under the title.
		expect(at(green, options)?.y).toBeGreaterThanOrEqual(138);
	});

	it("shows more ground for a line of play far to the side", () => {
		const bend = { lat: 52.0015, lng: 5.8965 }; // ~240 m to the left
		const options = {
			...beside,
			content: { ...content, holeLine: [tee, bend, green], home: bend },
		};
		expect(at(bend, options)?.x).toBeGreaterThanOrEqual(96 + 38 - 0.5);
		expect(at(green, options)?.x).toBeLessThanOrEqual(392);
		expect(holeCamera(options).metersPerPoint).toBeGreaterThan(
			holeCamera(beside).metersPerPoint,
		);
	});

	it("finds a camera's framing back, sideways too", () => {
		const middle = mapMiddle(beside, beside.insets);
		const { center, heading, altitude, ...camera } = holeCamera(beside);
		const projector = projectorAt({
			camera: { center: toCoord(center), heading, altitude, pitch: 0 },
			middle,
			height: beside.height,
		});
		expect(projector?.project(center).x).toBeCloseTo(244);
		expect(1 / (projector?.scale ?? 0)).toBeCloseTo(camera.metersPerPoint, 3);
	});
});

describe("appleClosestMetersPerPoint", () => {
	// Where Apple Maps turned north up on a 402 × 874 pt map (iOS 27.0).
	it.each([
		{ lat: 51.9085, covered: 96, heading: 0.5, apple: 0.0461 },
		{ lat: 51.9085, covered: 96, heading: 90, apple: 0.0507 },
		{ lat: 51.9085, covered: 446, heading: 10, apple: 0.0533 },
		{ lat: 51.9085, covered: 446, heading: 40, apple: 0.0676 },
		{ lat: 51.9085, covered: 446, heading: 90, apple: 0.0921 },
		{ lat: 51.9085, covered: 446, heading: 225, apple: 0.0697 },
		{ lat: 51.9085, covered: 446, heading: 345, apple: 0.0564 },
		{ lat: 40.4531, covered: 446, heading: 40, apple: 0.0836 },
	])(
		"stays just short of it at $lat°, $heading°, $covered pt covered",
		({ lat, covered, heading, apple }) => {
			const closest = appleClosestMetersPerPoint({
				at: { lat, lng: 5.9 },
				heading,
				width: 402,
				height: 874,
				insets: { top: covered - 50, bottom: 50, left: 0, right: 0 },
			});
			expect(closest / apple).toBeGreaterThan(1.01);
			expect(closest / apple).toBeLessThan(1.05);
		},
	);
});

describe("ringCamera", () => {
	const camera = {
		center: toCoord(tee),
		pitch: 0,
		heading: 40,
		zoom: 17,
		altitude: 800,
	};
	const ring = (magnification: number) =>
		ringCamera({
			camera,
			at: green,
			magnification,
			mapHeight: 1360,
			size: 136,
		});

	it("keeps the map's scale and heading at 1×, around the ring", () => {
		const { apple, google } = ring(1);
		const at = { center: toCoord(green), heading: 40, pitch: 0 };
		// Apple's altitude spans the whole view, and the ring's is smaller.
		expect(apple).toEqual({ camera: { ...at, altitude: 80 }, scale: 1 });
		expect(google).toEqual({ camera: { ...at, zoom: 17 }, scale: 1 });
	});
	it("comes closer by the magnification", () => {
		expect(ring(2).apple.camera.altitude).toBe(40);
		expect(ring(2).google.camera.zoom).toBe(18);
	});
	it("draws the map larger where it cannot zoom any further", () => {
		const { apple, google } = ring(32);
		expect(apple.camera.altitude).toBeCloseTo(11.9, 1);
		// Together they still make the asked 32×.
		expect((apple.camera.altitude ?? 0) / apple.scale).toBeCloseTo(80 / 32);
		expect(google).toMatchObject({ camera: { zoom: 21 }, scale: 2 });
	});
	// Where Apple Maps turned the 136 pt map north up (iOS 27.0).
	it.each([
		{ lat: 40.4531, heading: 5, apple: 14.32 },
		{ lat: 40.4531, heading: 45, apple: 13.75 },
		{ lat: 40.4531, heading: 90, apple: 13.09 },
		{ lat: 27.76, heading: 5, apple: 16.58 },
		{ lat: 51.6168, heading: 5, apple: 11.68 },
	])(
		"stays off the height where Apple turns it at $lat°, $heading°",
		({ lat, heading, apple }) => {
			const closest = ringCamera({
				camera: { ...camera, heading },
				at: { lat, lng: 5.9 },
				magnification: 100,
				mapHeight: 874,
				size: 136,
			}).apple;
			expect(closest.camera.heading).toBe(heading);
			expect(closest.camera.altitude).toBeGreaterThan(apple * 1.01);
			expect((closest.camera.altitude ?? 0) / closest.scale).toBeCloseTo(
				(800 / 100) * (136 / 874),
			);
		},
	);
	it("leaves out what the platform does not use", () => {
		const { altitude: _, ...google } = camera;
		expect(movedCamera(google, green, 2).altitude).toBeUndefined();
	});
});
