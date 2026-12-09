import { haversineMeters } from "@fairway/core/geo";
import { holeCamera, movedCamera, ringCamera, toCoord } from "./hole-camera";

const tee = { lat: 52, lng: 5.9 };
const green = { lat: 52.003, lng: 5.9 }; // ~334 m due north
const base = {
	from: tee,
	green,
	height: 800,
	insets: { top: 100, bottom: 100 },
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

describe("ringCamera", () => {
	const camera = {
		center: toCoord(tee),
		pitch: 0,
		heading: 40,
		zoom: 17,
		altitude: 800,
	};
	const ring = (magnification: number) =>
		ringCamera({ camera, at: green, magnification, heightRatio: 0.1 });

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
		expect(apple).toMatchObject({ camera: { altitude: 12 }, scale: 4.8 });
		expect(google).toMatchObject({ camera: { zoom: 21 }, scale: 2 });
	});
	it("leaves out what the platform does not use", () => {
		const { altitude: _, ...google } = camera;
		expect(movedCamera(google, green, 2).altitude).toBeUndefined();
	});
});
