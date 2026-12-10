import { interpolate, type LatLng, localToLatLng } from "@fairway/core/geo";
import {
	measuredProjector,
	type Point,
	type Projector,
} from "@fairway/core/hole-projection";
import { act, renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";
import type MapView from "react-native-maps";
import type { Camera } from "react-native-maps";
import {
	appleClosestMetersPerPoint,
	cameraAt,
	holeCamera,
	type toCoord,
} from "./hole-camera";
import { useHoleMapCamera } from "./use-hole-map-camera";

const tee = { lat: 52, lng: 5.9 };
const green = { lat: 52.003, lng: 5.903 };
const insets = { top: 100, bottom: 80, left: 0, right: 0 };
const size = { width: 400, height: 800 };
const middle = { x: 200, y: 410 };
const focal = { x: 150, y: 300 };
/** Somewhere on the hole, to follow across the screen. */
const spot = { lat: 52.002, lng: 5.9021 };

const content = {
	greenRing: null,
	holeLine: undefined,
	home: interpolate(tee, green, 0.6),
};
const area = { width: size.width, left: 0, top: 100, bottom: 720 };
const aim = { ...content, target: content.home, area };

const framing = (greenView: boolean) =>
	holeCamera({ from: tee, green, ...size, insets, greenView, content });
type Drawn = Pick<
	ReturnType<typeof framing>,
	"center" | "heading" | "metersPerPoint"
>;

/** What a map drawing this shows where. */
function projectorOf({ center, heading, metersPerPoint }: Drawn): Projector {
	const turn = (heading * Math.PI) / 180;
	const projector = measuredProjector(
		{ at: center, point: middle },
		{
			at: localToLatLng(center, { x: 0, y: metersPerPoint * 100 }),
			point: {
				x: middle.x - Math.sin(turn) * 100,
				y: middle.y - Math.cos(turn) * 100,
			},
		},
	);
	if (!projector) throw new Error("not a map");
	return projector;
}

/** What Apple Maps really stops at on this green (measured, iOS 27): a little
 *  closer than the app goes. */
const appleStopsAt =
	appleClosestMetersPerPoint({
		at: green,
		heading: framing(true).heading,
		...size,
		insets,
	}) / 1.02;

/** A native map: it animates on its own, and like Apple Maps it says so to
 *  nobody and already calls the end of the animation its camera. Asked to come
 *  closer than it can, Apple Maps turns north up. */
function nativeMap() {
	const altitudePerMeterPerPoint =
		framing(false).altitude / framing(false).metersPerPoint;
	const drawnBy = ({ center, heading, altitude = 0 }: Camera): Drawn => {
		const asked = altitude / altitudePerMeterPerPoint;
		const tooClose = Platform.OS === "ios" && asked < appleStopsAt;
		return {
			center: { lat: center.latitude, lng: center.longitude },
			heading: tooClose ? 0 : heading,
			metersPerPoint: tooClose ? appleStopsAt : asked,
		};
	};
	let drawn: Drawn = framing(false);
	let animating = false;
	const native = {
		pointForCoordinate: jest.fn(
			async ({ latitude, longitude }: ReturnType<typeof toCoord>) =>
				projectorOf(drawn).project({ lat: latitude, lng: longitude }),
		),
		setCamera: jest.fn((camera: Camera) => {
			animating = false;
			drawn = drawnBy(camera);
		}),
		animateCamera: jest.fn(() => {
			animating = true;
		}),
	};
	return {
		native,
		ref: { current: native as unknown as MapView },
		/** The animation gets this far, unless something stopped it. */
		animateTo: (next: Drawn) => {
			if (animating) drawn = next;
		},
		draws: () => projectorOf(drawn),
	};
}

async function play() {
	const map = nativeMap();
	const onCameraMoved = jest.fn();
	const onZoomedIn = jest.fn();
	const { result, rerender } = await renderHook(
		(props: { greenView: boolean }) =>
			useHoleMapCamera({
				map: map.ref,
				tee,
				green,
				...aim,
				insets,
				...size,
				frame: 0,
				onCameraMoved,
				onZoomedIn,
				...props,
			}),
		{ initialProps: { greenView: false } },
	);
	const read = () => act(async () => result.current.measure());
	map.animateTo(framing(false));
	await read();
	onCameraMoved.mockClear();

	const handlers = () => {
		// The builder keeps its callbacks to itself.
		const [pinch, pan] = result.current.gesture.toGestureArray() as unknown as {
			handlers: Record<"onStart" | "onUpdate" | "onEnd", unknown>;
		}[];
		return { pinch: pinch.handlers, pan: pan.handlers };
	};
	// Only the fields the hook reads.
	const fire = (handler: unknown, event: object) =>
		act(async () => {
			(handler as (event: object) => void)(event);
		});
	return {
		map,
		onCameraMoved,
		onZoomedIn,
		view: () => result.current,
		/** Opens the green view and stops the clock part of the way there. */
		async openGreenView() {
			await rerender({ greenView: true });
			const from = framing(false);
			map.animateTo({ ...from, metersPerPoint: from.metersPerPoint / 3 });
		},
		pinchStart: () =>
			fire(handlers().pinch.onStart, { focalX: focal.x, focalY: focal.y }),
		pinch: (scale: number) => fire(handlers().pinch.onUpdate, { scale }),
		pinchEnd: () => fire(handlers().pinch.onEnd, {}),
		panStart: () => fire(handlers().pan.onStart, focal),
		pan: ({ x, y }: Point) =>
			fire(handlers().pan.onUpdate, { translationX: x, translationY: y }),
		panEnd: () => fire(handlers().pan.onEnd, {}),
	};
}

function expectSpot(projector: Projector | null, { x, y }: Point) {
	const at = projector?.project(spot);
	expect(at?.x).toBeCloseTo(x, 0);
	expect(at?.y).toBeCloseTo(y, 0);
}
/** The spot after a pinch and a pan of a map that drew it at `from`. */
const moved = (from: Point, scale: number, shift: Point = { x: 0, y: 0 }) => ({
	x: focal.x + shift.x + (from.x - focal.x) * scale,
	y: focal.y + shift.y + (from.y - focal.y) * scale,
});

describe("cameraAt", () => {
	it.each([true, false])("finds a framing back (green view: %s)", (toGreen) => {
		const { center, heading, zoom, altitude } = framing(toGreen);
		const camera = cameraAt({
			projector: projectorOf(framing(toGreen)),
			middle,
			height: size.height,
		});
		expect(camera.center.latitude).toBeCloseTo(center.lat, 6);
		expect(camera.center.longitude).toBeCloseTo(center.lng, 6);
		expect(camera.heading).toBeCloseTo(heading, 1);
		expect(camera.zoom).toBeCloseTo(zoom, 2);
		expect(camera.altitude).toBeCloseTo(altitude, 0);
	});
});

describe("useHoleMapCamera", () => {
	it("pinches on from where the animation is", async () => {
		const round = await play();
		const { map } = round;
		await round.openGreenView();
		const seen = map.draws().project(spot);

		await round.pinchStart();
		await round.pinch(1);
		expectSpot(map.draws(), seen);
		await round.pinch(1.2);
		// What is left of the animation no longer moves the map.
		map.animateTo(framing(true));

		expectSpot(map.draws(), moved(seen, 1.2));
		// The ring is drawn with this one.
		expectSpot(round.view().projector, moved(seen, 1.2));
		expect(round.onCameraMoved).toHaveBeenLastCalledWith(true);
	});

	it("pans on from where the animation is", async () => {
		const round = await play();
		const { map } = round;
		await round.openGreenView();
		const seen = map.draws().project(spot);

		await round.panStart();
		await round.pan({ x: 30, y: -50 });
		map.animateTo(framing(true));

		expectSpot(map.draws(), moved(seen, 1, { x: 30, y: -50 }));
		expectSpot(round.view().projector, moved(seen, 1, { x: 30, y: -50 }));
	});

	it("catches up with fingers that moved before the map answered", async () => {
		const round = await play();
		const { map } = round;
		const answers: (() => void)[] = [];
		const seen = map.draws().project(spot);
		const answer = map.native.pointForCoordinate.getMockImplementation();
		map.native.pointForCoordinate.mockImplementation(async (at) => {
			await new Promise<void>((resolve) => answers.push(resolve));
			return answer?.(at) ?? { x: 0, y: 0 };
		});
		map.native.setCamera.mockClear();

		await round.pinchStart();
		await round.pinch(1.3);
		await round.pinchEnd();
		expect(map.native.setCamera).not.toHaveBeenCalled();
		await act(async () => {
			for (const resolve of answers) resolve();
		});

		expectSpot(map.draws(), moved(seen, 1.3));
		expect(round.onZoomedIn).toHaveBeenCalledTimes(1);
	});

	it("hands over between pinch and pan in one gesture", async () => {
		const round = await play();
		const { map } = round;
		const seen = map.draws().project(spot);

		await round.pinchStart();
		await round.pinch(1.4);
		await round.panStart();
		await round.pan({ x: 20, y: 40 });
		expectSpot(map.draws(), moved(seen, 1.4, { x: 20, y: 40 }));

		// The pan goes on when the pinch is over, from the same start.
		await round.pinchEnd();
		expect(round.onZoomedIn).not.toHaveBeenCalled();
		await round.pan({ x: 60, y: 40 });
		expectSpot(map.draws(), moved(seen, 1.4, { x: 60, y: 40 }));
		await round.panEnd();

		expect(round.onZoomedIn).toHaveBeenCalledTimes(1);
		const [zoomed] = round.onZoomedIn.mock.calls[0];
		expectSpot(zoomed, moved(seen, 1.4, { x: 60, y: 40 }));
		expectSpot(round.view().projector, moved(seen, 1.4, { x: 60, y: 40 }));
	});

	it("keeps the zoom between past the hole and past the green", async () => {
		const platform = jest.replaceProperty(Platform, "OS", "android");
		const round = await play();
		const scale = () => round.map.draws().scale;
		await round.pinchStart();
		await round.pinch(0.01);
		expect(scale() * framing(false).metersPerPoint).toBeCloseTo(1 / 1.5, 2);
		await round.pinch(1000);
		expect(scale() * framing(true).metersPerPoint).toBeCloseTo(1.5, 2);
		await round.pinchEnd();
		platform.restore();
	});

	it("stops on iOS at what Apple Maps can show, and keeps the hole up", async () => {
		const round = await play();
		const { map } = round;
		const drawn = () =>
			cameraAt({ projector: map.draws(), middle, height: size.height });
		const { heading, metersPerPoint } = framing(true);

		await round.pinchStart();
		await round.pinch(0.01);
		expect(map.draws().scale * framing(false).metersPerPoint).toBeCloseTo(
			1 / 1.5,
			2,
		);
		await round.pinch(1000);
		await round.pinchEnd();
		const closest = map.draws().scale;
		expect(drawn().heading).toBeCloseTo(heading, 1);
		// Past the green view, and just short of Apple's own limit.
		expect(closest).toBeGreaterThan(1 / metersPerPoint);
		expect(closest * appleStopsAt).toBeCloseTo(1 / 1.02, 3);
		// The ring is drawn where the map has it.
		expectSpot(round.view().projector, map.draws().project(spot));

		await round.pinchStart();
		await round.pinch(0.9);
		expect(map.draws().scale / closest).toBeCloseTo(0.9, 3);
		expect(drawn().heading).toBeCloseTo(heading, 1);
		await round.pinchEnd();
	});

	it("does not jump to its zoom limits from outside them", async () => {
		const round = await play();
		const { map } = round;
		await round.openGreenView();
		// On its way from a much longer hole.
		const far = framing(false);
		map.animateTo({ ...far, metersPerPoint: far.metersPerPoint * 4 });
		const before = map.draws().scale;

		await round.pinchStart();
		await round.pinch(0.5);
		expect(map.draws().scale / before).toBeCloseTo(1, 2);
		await round.pinch(2);
		expect(map.draws().scale / before).toBeCloseTo(2, 2);
	});

	it("reports no zoom after a pinch out", async () => {
		const round = await play();
		await round.pinchStart();
		await round.pinch(0.8);
		await round.pinchEnd();
		expect(round.onZoomedIn).not.toHaveBeenCalled();
	});

	describe("on a hole running east at 40° north", () => {
		const south = { lat: 40.4531, lng: -3.73 };
		const hole = {
			from: { ...south, lng: -3.734 },
			green: south,
			width: 402,
			height: 874,
			insets: { top: 122, bottom: 90, left: 0, right: 0 },
		};
		const home = {
			greenRing: null,
			holeLine: undefined,
			home: interpolate(hole.from, south, 0.6),
		};
		/** Metres per point where Apple Maps turned this north up (iOS 27.0). */
		const appleTurnsAt = 0.0731;
		const open = async (greenView: boolean) => {
			const animateCamera = jest.fn();
			const { result } = await renderHook(() =>
				useHoleMapCamera({
					map: { current: { animateCamera } as unknown as MapView },
					tee: hole.from,
					green: hole.green,
					...home,
					target: home.home,
					area: { width: hole.width, left: 0, top: 122, bottom: 784 },
					insets: hole.insets,
					width: hole.width,
					height: hole.height,
					greenView,
					frame: 0,
					onCameraMoved: jest.fn(),
					onZoomedIn: jest.fn(),
				}),
			);
			const [camera]: Camera[] = animateCamera.mock.calls[0];
			expect(result.current.initialCamera).toEqual(camera);
			return { camera, projector: result.current.framedProjector() };
		};

		it("opens the green view on iOS no closer than Apple Maps can show", async () => {
			const { camera, projector } = await open(true);
			const asked = holeCamera({ ...hole, greenView: true });
			const turnsAt = (asked.altitude / asked.metersPerPoint) * appleTurnsAt;
			expect(asked.altitude).toBeLessThan(turnsAt);
			expect(camera.altitude).toBeGreaterThan(turnsAt * 1.01);
			expect(camera.altitude).toBeLessThan(turnsAt * 1.06);
			expect(camera.heading).toBeCloseTo(90, 1);
			// The ring is placed by what the map will really show.
			expect(1 / (projector?.scale ?? 0)).toBeGreaterThan(appleTurnsAt);
		});

		it("leaves the whole hole, and Android, as they were", async () => {
			const framed = (greenView: boolean) => {
				const { zoom, altitude } = holeCamera({
					...hole,
					greenView,
					content: home,
				});
				return { zoom, altitude };
			};
			expect((await open(false)).camera).toMatchObject(framed(false));
			const platform = jest.replaceProperty(Platform, "OS", "android");
			expect((await open(true)).camera).toMatchObject(framed(true));
			platform.restore();
		});
	});

	describe("beside the column", () => {
		/** Somewhere on the hole, `x` points across the screen. */
		const across = (projector: Projector, x: number) =>
			projector.unproject({ x, y: 400 });
		const open = async (greenView = false) => {
			const setCamera = jest.fn();
			const onCameraMoved = jest.fn();
			const map = { animateCamera: jest.fn(), setCamera };
			const { result, rerender } = await renderHook(
				(target: LatLng) =>
					useHoleMapCamera({
						map: { current: map as unknown as MapView },
						tee,
						green,
						...content,
						target,
						area: { ...area, left: greenView ? 0 : 88 },
						insets: greenView ? insets : { ...insets, left: 96, right: 8 },
						...size,
						greenView,
						frame: 0,
						onCameraMoved,
						onZoomedIn: jest.fn(),
					}),
				{ initialProps: content.home },
			);
			const framed = result.current.framedProjector();
			if (!framed) throw new Error("not a map");
			onCameraMoved.mockClear();
			const aimAt = async (x: number) => {
				const target = across(framed, x);
				await rerender(target);
				await act(async () => result.current.reachRing());
				return result.current.projector?.project(target);
			};
			return { aimAt, setCamera, onCameraMoved };
		};

		it.each([
			{ x: 40, limit: 126 },
			{ x: 396, limit: 390 },
		])("moves the map sideways for a ring at $x", async ({ x, limit }) => {
			const { aimAt, setCamera, onCameraMoved } = await open();
			const ring = await aimAt(x);
			expect(ring?.x).toBeCloseTo(limit, 0);
			expect(ring?.y).toBeCloseTo(400, 0);
			expect(setCamera).toHaveBeenCalledTimes(1);
			expect(onCameraMoved).toHaveBeenLastCalledWith(true);
		});

		it("stays put for a ring in reach, and in the green view", async () => {
			const hole = await open();
			await hole.aimAt(200);
			expect(hole.setCamera).not.toHaveBeenCalled();
			const view = await open(true);
			await view.aimAt(40);
			expect(view.setCamera).not.toHaveBeenCalled();
		});
	});

	it("leaves the green view of a Dutch hole as it was", async () => {
		const round = await play();
		await round.openGreenView();
		const { altitude, heading } = framing(true);
		expect(round.map.native.animateCamera).toHaveBeenLastCalledWith(
			expect.objectContaining({ altitude, heading }),
			expect.anything(),
		);
	});
});
