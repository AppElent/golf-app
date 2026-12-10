/**
 * The hole's own OSM geometry, where there is no imagery: an Android build
 * without a Google Maps key.
 */
import { haversineMeters, type LatLng } from "@fairway/core/geo";
import {
	buildProjector,
	movedProjector,
	type Projector,
} from "@fairway/core/hole-projection";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Circle, G, Line, Text as SvgText } from "react-native-svg";
import { course, type as typeRamp } from "../../../theme";
import { aimArea, inArea, shiftIntoReach } from "./aim-layout";
import { AimOverlay, RING_SIZE } from "./aim-overlay";
import { framingProjector, holeCamera, mapMiddle } from "./hole-camera";
import type { HoleCanvasProps } from "./hole-canvas-props";
import { HoleTurf } from "./hole-turf";
import { shotTrail } from "./shot-trail";
import { useAimGestures } from "./use-aim-gestures";

type Ring = ReadonlyArray<LatLng>;

export function HoleSchematic(props: HoleCanvasProps) {
	const { geometry, tee, green, target, onTargetChange, greenView, insets } =
		props;
	const [size, setSize] = useState({ width: 0, height: 0 });
	const innerHeight = size.height - insets.top - insets.bottom;
	const innerWidth = size.width - insets.left - insets.right;
	const area = aimArea(size, props.cover);

	const framed =
		innerWidth <= 0 || innerHeight <= 0
			? null
			: greenView
				? greenProjector({ ...props, innerWidth, innerHeight })
				: framingProjector(
						holeCamera({
							from: tee,
							green,
							...size,
							insets,
							greenView,
							content: {
								greenRing: props.greenRing,
								holeLine: geometry.holeLine,
								home: props.home,
							},
						}),
						mapMiddle(size, insets),
					);
	/** How far the ground went sideways to bring the ring beside the column. */
	const [slid, setSlid] = useState(0);
	const projector =
		framed &&
		movedProjector(framed, {
			scale: 1,
			from: { x: 0, y: 0 },
			to: { x: slid, y: 0 },
		});

	// The green view would otherwise open on a green without its ring.
	const opened = greenView ? projector?.project(target) : undefined;
	// biome-ignore lint/correctness/useExhaustiveDependencies: on opening the view only
	useEffect(() => {
		if (opened && !inArea(opened, area)) onTargetChange(green);
	}, [greenView]);

	const { finger, drag, tap } = useAimGestures({
		projector,
		area,
		onTargetChange,
		onTap: props.onTap,
	});

	// Not during a drag: that stops beside the column by itself.
	// biome-ignore lint/correctness/useExhaustiveDependencies: on a new target only
	useEffect(() => {
		if (!projector || finger || greenView) return;
		setSlid(slid + shiftIntoReach(projector, target, area));
	}, [target.lat, target.lng]);
	// After the one above: a new framing starts over.
	const frameKey = `${tee.lat},${tee.lng},${green.lat},${green.lng},${greenView},${size.height},${props.frame}`;
	// biome-ignore lint/correctness/useExhaustiveDependencies: frameKey is the trigger
	useEffect(() => {
		setSlid(framed && !greenView ? shiftIntoReach(framed, target, area) : 0);
	}, [frameKey]);

	/** The ground around the ring, as its glass shows it. */
	const magnified =
		projector &&
		movedProjector(projector, {
			scale: props.ringZoom,
			from: projector.project(target),
			to: { x: RING_SIZE / 2 - 3, y: RING_SIZE / 2 - 3 },
		});

	return (
		<GestureDetector gesture={Gesture.Race(drag, tap)}>
			<View
				style={[StyleSheet.absoluteFill, styles.ground]}
				collapsable={false}
				accessibilityElementsHidden
				importantForAccessibility="no-hide-descendants"
				onLayout={(e) =>
					setSize({
						width: e.nativeEvent.layout.width,
						height: e.nativeEvent.layout.height,
					})
				}
			>
				{projector && magnified ? (
					<>
						<Ground
							{...props}
							projector={projector}
							width={size.width}
							height={size.height}
						/>
						<AimOverlay
							projector={projector}
							area={area}
							player={props.player}
							start={props.start}
							green={green}
							target={target}
							legs={props.legs}
							finger={finger}
							lens={
								<Ground
									{...props}
									projector={magnified}
									width={RING_SIZE}
									height={RING_SIZE}
								/>
							}
						/>
					</>
				) : null}
			</View>
		</GestureDetector>
	);
}

/** The green and its bunkers, as large as they fit. */
function greenProjector({
	geometry,
	tee,
	green,
	insets,
	innerWidth,
	innerHeight,
}: Pick<HoleCanvasProps, "geometry" | "tee" | "green" | "insets"> & {
	innerWidth: number;
	innerHeight: number;
}): Projector {
	const nearGreen = (ring: Ring) =>
		ring.some((p) => haversineMeters(p, green) < 25);
	const features: Ring[] = [
		...geometry.greens,
		...geometry.bunkers.filter(nearGreen),
	];
	const inner = buildProjector({
		tee,
		green,
		features: features.length > 0 ? features : [[green]],
		width: innerWidth,
		height: innerHeight,
		padding: 48,
		includeTee: false,
	});
	return movedProjector(inner, {
		scale: 1,
		from: { x: 0, y: 0 },
		to: { x: insets.left, y: insets.top },
	});
}

function Ground({
	geometry,
	shots,
	player,
	start,
	projector,
	width,
	height,
}: Pick<HoleCanvasProps, "geometry" | "shots" | "player" | "start"> & {
	projector: Projector;
	width: number;
	height: number;
}) {
	const trail = shotTrail(shots, player, start);
	const { project } = projector;
	return (
		<Svg width={width} height={height}>
			<HoleTurf geometry={geometry} projector={projector} />
			{(geometry.teeBoxes ?? []).map((box) => {
				const at = project(box.position);
				return (
					<Circle
						key={`tb${box.position.lat},${box.position.lng}`}
						cx={at.x}
						cy={at.y}
						r={5}
						fill={course.teeMarker[box.colors[0]] ?? course.distanceText}
						stroke={course.labelFill}
						strokeWidth={1.5}
					/>
				);
			})}
			{trail.slice(1).map((p, i) => {
				const a = project(trail[i]);
				const b = project(p);
				return (
					<Line
						key={`trail-${trail[i].lat},${trail[i].lng}`}
						x1={a.x}
						y1={a.y}
						x2={b.x}
						y2={b.y}
						stroke={course.shotLine}
						strokeWidth={2}
						strokeDasharray="6 6"
					/>
				);
			})}
			{shots.map((shot, i) => {
				const s = project(shot);
				return (
					<G key={`shot-${shot.lat},${shot.lng}`} x={s.x} y={s.y}>
						<Circle
							r={9}
							fill={course.labelFill}
							stroke={course.shotLine}
							strokeWidth={1.5}
						/>
						<SvgText
							y={typeRamp.micro.fontSize * 0.36}
							textAnchor="middle"
							fontSize={typeRamp.micro.fontSize}
							fontWeight="800"
							fill={course.distanceText}
						>
							{i + 1}
						</SvgText>
					</G>
				);
			})}
		</Svg>
	);
}

const styles = StyleSheet.create({
	ground: { backgroundColor: course.rough },
});
