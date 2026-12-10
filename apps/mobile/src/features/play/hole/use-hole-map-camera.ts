import { bearingDegrees } from "@fairway/core/geo";
import {
	measuredProjector,
	movedProjector,
	type Point,
	type Projector,
} from "@fairway/core/hole-projection";
import { type RefObject, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import type MapView from "react-native-maps";
import type { Camera } from "react-native-maps";
import { type AimArea, shiftIntoReach } from "./aim-layout";
import {
	appleClosestMetersPerPoint,
	cameraAt,
	framingProjector,
	holeCamera,
	mapMiddle,
	movedCamera,
	projectorAt,
	toCoord,
} from "./hole-camera";
import type { HoleCanvasProps } from "./hole-canvas-props";

/** Far enough apart to measure the map by, whatever its zoom. */
const MEASURE_OFFSET = 0.001;
/** How far you can pinch past the green view, and out of the hole view. Apple
 *  Maps may stop earlier than the first. */
const ZOOM_MARGIN = 1.5;
const FRAME_MS = 450;

/**
 * The satellite map's camera. Two fingers move it (one finger aims), so this
 * hook sets every camera itself and always knows where a coordinate is drawn.
 */
export function useHoleMapCamera({
	map,
	tee,
	green,
	greenRing,
	holeLine,
	home,
	target,
	greenView,
	insets,
	area,
	width,
	height,
	frame,
	onCameraMoved,
	onZoomedIn,
}: Pick<
	HoleCanvasProps,
	| "tee"
	| "green"
	| "greenRing"
	| "home"
	| "target"
	| "greenView"
	| "insets"
	| "frame"
	| "onCameraMoved"
> & {
	map: RefObject<MapView | null>;
	holeLine: HoleCanvasProps["geometry"]["holeLine"];
	/** Where the ring may be. */
	area: AimArea;
	width: number;
	height: number;
	/** A pinch ended closer in than it started. */
	onZoomedIn: (projector: Projector) => void;
}) {
	/** The closest the map can show the green, held at `heading`. */
	const closestMetersPerPoint = (heading: number) =>
		Platform.OS === "ios"
			? appleClosestMetersPerPoint({
					at: green,
					heading,
					width,
					height,
					insets,
				})
			: 0;
	const frameOf = (toGreen: boolean) =>
		holeCamera({
			from: tee,
			green,
			width,
			height,
			insets,
			greenView: toGreen,
			content: { greenRing, holeLine, home },
			closestMetersPerPoint: closestMetersPerPoint(bearingDegrees(tee, green)),
		});
	/** Where the map draws its camera's centre. */
	const middle = mapMiddle({ width, height }, insets);
	/** In the hole view a camera that leaves the ring in reach: the map goes
	 *  sideways when it would sit under the column. */
	const withRing = (camera: Camera): Camera => {
		const drawn = greenView ? null : projectorAt({ camera, middle, height });
		const shift = drawn ? shiftIntoReach(drawn, target, area) : 0;
		return drawn && shift !== 0
			? movedCamera(
					camera,
					drawn.unproject({ x: middle.x - shift, y: middle.y }),
					1,
				)
			: camera;
	};
	const framed = (): Camera => {
		const { center, heading, zoom, altitude } = frameOf(greenView);
		return withRing({
			center: toCoord(center),
			pitch: 0,
			heading,
			zoom,
			altitude,
		});
	};
	const [camera, setCamera] = useState<Camera | null>(null);
	const [projector, setProjector] = useState<Projector | null>(null);
	const gesture = useRef<MapGesture | null>(null);
	/** What the map was last asked to show; `camera` follows a render later. */
	const asked = useRef<Camera | null>(null);
	const ask = (next: Camera) => {
		asked.current = next;
		setCamera(next);
	};

	/** Reads where the map really draws two places near the green. */
	const readProjector = async () => {
		const other = { ...green, lat: green.lat + MEASURE_OFFSET };
		const [a, b] = await Promise.all(
			[green, other].map((p) => map.current?.pointForCoordinate(toCoord(p))),
		);
		return a && b
			? measuredProjector({ at: green, point: a }, { at: other, point: b })
			: null;
	};
	const measure = async () => {
		try {
			const measured = await readProjector();
			// During a pinch the gesture's own projector is ahead of the map.
			if (measured && !gesture.current) setProjector(measured);
		} catch {
			// The map is not ready, or gone: the next region change measures again.
		}
	};

	// Re-frame on hole change, view toggle and reset, not on every GPS tick.
	const frameKey = `${tee.lat},${tee.lng},${green.lat},${green.lng},${greenView},${width},${height},${insets.top},${insets.left},${frame}`;
	// biome-ignore lint/correctness/useExhaustiveDependencies: frameKey is the trigger
	useEffect(() => {
		if (height === 0) return;
		const next = framed();
		ask(next);
		onCameraMoved(false);
		map.current?.animateCamera(next, { duration: FRAME_MS });
	}, [frameKey]);

	/** Moves the map for a ring that was put down beyond its reach. */
	const reachRing = () => {
		if (!asked.current || gesture.current) return;
		const next = withRing(asked.current);
		if (next === asked.current) return;
		map.current?.setCamera(next);
		ask(next);
		setProjector(projectorAt({ camera: next, middle, height }));
		onCameraMoved(true);
	};

	/**
	 * Takes hold of the map as it is drawn now. It may still be animating to its
	 * framing: Apple Maps reports nothing until that is done, and its own camera
	 * can already be the end of it. The first `setCamera` stops the animation.
	 */
	const hold = async (current: MapGesture) => {
		try {
			const projector = await readProjector();
			if (!projector) return;
			const camera = cameraAt({ projector, middle, height });
			current.base = { camera, projector };
			// The fingers moved on while the map answered.
			apply(current);
		} catch {
			// The map is not ready, or gone: this gesture moves nothing.
		}
	};
	/** Starts with whichever of the two gestures comes first. */
	const begin = (focal: Point) => {
		if (gesture.current) return;
		const current: MapGesture = {
			from: focal,
			scale: 1,
			shift: { x: 0, y: 0 },
			active: 0,
			held: Promise.resolve(),
		};
		gesture.current = current;
		current.held = hold(current);
	};
	const move = (change: Partial<Pick<MapGesture, "scale" | "shift">>) => {
		if (!gesture.current) return;
		Object.assign(gesture.current, change);
		apply(gesture.current);
	};
	const apply = (current: MapGesture) => {
		const { base, from, shift } = current;
		if (!base) return;
		const limited = limitScale(current.scale, base.projector.scale, {
			widest: frameOf(false).metersPerPoint * ZOOM_MARGIN,
			// A bit past the green view, as far as the map can show it.
			closest: Math.max(
				frameOf(true).metersPerPoint / ZOOM_MARGIN,
				closestMetersPerPoint(base.camera.heading),
			),
		});
		const moved = movedProjector(base.projector, {
			scale: limited,
			from,
			to: { x: from.x + shift.x, y: from.y + shift.y },
		});
		const { latitude: lat, longitude: lng } = base.camera.center;
		const centre = base.projector.project({ lat, lng });
		const next = movedCamera(base.camera, moved.unproject(centre), limited);
		map.current?.setCamera(next);
		ask(next);
		setProjector(moved);
		onCameraMoved(true);
		current.latest = moved;
	};
	const end = async () => {
		const done = gesture.current;
		if (!done || --done.active > 0) return;
		await done.held;
		if (gesture.current !== done || done.active > 0) return;
		gesture.current = null;
		if (
			done.base &&
			done.latest &&
			done.latest.scale > done.base.projector.scale
		)
			onZoomedIn(done.latest);
		void measure();
	};
	const start = () => {
		if (gesture.current) gesture.current.active += 1;
	};
	const pinch = Gesture.Pinch()
		.runOnJS(true)
		.onStart(({ focalX, focalY }) => {
			begin({ x: focalX, y: focalY });
			start();
		})
		.onUpdate(({ scale }) => move({ scale }))
		.onEnd(end);
	const pan = Gesture.Pan()
		.runOnJS(true)
		.minPointers(2)
		.onStart(({ x, y }) => {
			begin({ x, y });
			start();
		})
		.onUpdate(({ translationX, translationY }) =>
			move({ shift: { x: translationX, y: translationY } }),
		)
		.onEnd(end);

	return {
		/** Where the framing will draw things, before the camera gets there. */
		framedProjector: () => framingProjector(frameOf(greenView), middle),
		reachRing,
		/** For the map's first mount. */
		initialCamera: framed(),
		camera,
		projector,
		measure: () => void measure(),
		gesture: Gesture.Simultaneous(pinch, pan),
	};
}

interface MapGesture {
	/** The map as the fingers took hold of it, once it has answered. */
	base?: { projector: Projector; camera: Camera };
	/** Settles when `base` is read, or could not be. */
	held: Promise<void>;
	from: Point;
	scale: number;
	shift: Point;
	/** How many of pinch and pan still run. */
	active: number;
	latest?: Projector;
}

/**
 * Keeps the zoom between two limits, in metres per point. A map caught outside
 * them, on its way from another hole, may only come back.
 */
function limitScale(
	scale: number,
	pointsPerMeter: number,
	limits: { widest: number; closest: number },
): number {
	const widest = 1 / (pointsPerMeter * limits.widest);
	const closest = 1 / (pointsPerMeter * limits.closest);
	return Math.max(Math.min(widest, 1), Math.min(Math.max(closest, 1), scale));
}
