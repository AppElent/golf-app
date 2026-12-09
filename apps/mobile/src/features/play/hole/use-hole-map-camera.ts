import { localToLatLng } from "@fairway/core/geo";
import {
	measuredProjector,
	movedProjector,
	type Point,
	type Projector,
} from "@fairway/core/hole-projection";
import { type RefObject, useEffect, useRef, useState } from "react";
import { Gesture } from "react-native-gesture-handler";
import type MapView from "react-native-maps";
import type { Camera } from "react-native-maps";
import { holeCamera, movedCamera, toCoord } from "./hole-camera";
import type { HoleCanvasProps } from "./hole-canvas-props";

/** Far enough apart to measure the map by, whatever its zoom. */
const MEASURE_OFFSET = 0.001;
/** How far you can pinch past the green view, and out of the hole view. */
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
	greenView,
	insets,
	height,
	frame,
	onCameraMoved,
	onZoomedIn,
}: Pick<
	HoleCanvasProps,
	"tee" | "green" | "greenView" | "insets" | "frame" | "onCameraMoved"
> & {
	map: RefObject<MapView | null>;
	height: number;
	/** A pinch ended closer in than it started. */
	onZoomedIn: (projector: Projector) => void;
}) {
	const frameOf = (toGreen: boolean) =>
		holeCamera({
			from: tee,
			green,
			height,
			insets,
			greenView: toGreen,
		});
	const framed = (toGreen: boolean): Camera => {
		const { center, heading, zoom, altitude } = frameOf(toGreen);
		return { center: toCoord(center), pitch: 0, heading, zoom, altitude };
	};
	const [camera, setCamera] = useState<Camera | null>(null);
	const [projector, setProjector] = useState<Projector | null>(null);
	const gesture = useRef<MapGesture | null>(null);

	/** Reads where the map really draws two places near the green. */
	const measure = async () => {
		const other = { ...green, lat: green.lat + MEASURE_OFFSET };
		try {
			const [a, b] = await Promise.all(
				[green, other].map((p) => map.current?.pointForCoordinate(toCoord(p))),
			);
			// During a pinch the gesture's own projector is ahead of the map.
			if (gesture.current || !a || !b) return;
			const measured = measuredProjector(
				{ at: green, point: a },
				{ at: other, point: b },
			);
			if (measured) setProjector(measured);
		} catch {
			// The map is not ready, or gone: the next region change measures again.
		}
	};

	// Re-frame on hole change, view toggle and reset, not on every GPS tick.
	const frameKey = `${tee.lat},${tee.lng},${green.lat},${green.lng},${greenView},${height},${frame}`;
	// biome-ignore lint/correctness/useExhaustiveDependencies: frameKey is the trigger
	useEffect(() => {
		if (height === 0) return;
		const next = framed(greenView);
		setCamera(next);
		onCameraMoved(false);
		map.current?.animateCamera(next, { duration: FRAME_MS });
	}, [frameKey]);

	/** Starts with whichever of the two gestures comes first. */
	const begin = (focal: Point) => {
		if (gesture.current || !projector || !camera) return;
		gesture.current = {
			projector,
			camera,
			from: focal,
			scale: 1,
			shift: { x: 0, y: 0 },
			active: 0,
		};
	};
	const move = (change: Partial<Pick<MapGesture, "scale" | "shift">>) => {
		const current = gesture.current;
		if (!current) return;
		Object.assign(current, change);
		const limited = limitScale(current, framed(false), framed(true));
		const moved = movedProjector(current.projector, {
			scale: limited,
			from: current.from,
			to: {
				x: current.from.x + current.shift.x,
				y: current.from.y + current.shift.y,
			},
		});
		const { latitude: lat, longitude: lng } = current.camera.center;
		const centre = current.projector.project({ lat, lng });
		const next = movedCamera(current.camera, moved.unproject(centre), limited);
		map.current?.setCamera(next);
		setCamera(next);
		setProjector(moved);
		onCameraMoved(true);
		current.latest = moved;
	};
	const end = () => {
		const done = gesture.current;
		if (!done || --done.active > 0) return;
		gesture.current = null;
		if (done.latest && done.latest.scale > done.projector.scale) {
			onZoomedIn(done.latest);
		}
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

	/** Where the framing will draw things, before the camera gets there. */
	const framedProjector = (width: number): Projector | null => {
		const { center, heading, metersPerPoint } = frameOf(greenView);
		const middle = {
			x: width / 2,
			y: (insets.top + height - insets.bottom) / 2,
		};
		const turn = (heading * Math.PI) / 180;
		return measuredProjector(
			{ at: center, point: middle },
			{
				at: localToLatLng(center, { x: 0, y: metersPerPoint * 100 }),
				point: {
					x: middle.x - Math.sin(turn) * 100,
					y: middle.y - Math.cos(turn) * 100,
				},
			},
		);
	};

	return {
		framedProjector,
		/** For the map's first mount. */
		initialCamera: framed(greenView),
		camera,
		projector,
		measure: () => void measure(),
		gesture: Gesture.Simultaneous(pinch, pan),
	};
}

interface MapGesture {
	/** The map as it was when the fingers landed. */
	projector: Projector;
	camera: Camera;
	from: Point;
	scale: number;
	shift: Point;
	/** How many of pinch and pan still run. */
	active: number;
	latest?: Projector;
}

/** Keeps the zoom between a bit wider than the hole and closer than the green. */
function limitScale(
	{ camera, scale }: MapGesture,
	hole: Camera,
	green: Camera,
): number {
	if (!camera.altitude || !hole.altitude || !green.altitude) return scale;
	const widest = camera.altitude / (hole.altitude * ZOOM_MARGIN);
	const closest = (camera.altitude * ZOOM_MARGIN) / green.altitude;
	return Math.max(widest, Math.min(closest, scale));
}
