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
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, {
	Circle,
	G,
	Line,
	Path,
	Rect,
	Text as SvgText,
} from "react-native-svg";
import { course, type as typeRamp } from "../../../theme";
import { type AimArea, inArea } from "./aim-layout";
import { AimOverlay, RING_SIZE } from "./aim-overlay";
import type { HoleCanvasProps } from "./hole-canvas-props";
import { shotTrail } from "./shot-trail";
import { useAimGestures } from "./use-aim-gestures";

type Ring = ReadonlyArray<LatLng>;

/** Stable key from a ring's own first point (OSM rings have no ids). */
const ringKey = (ring: Ring) =>
	ring.length > 0 ? `${ring[0].lat},${ring[0].lng},${ring.length}` : "empty";

export function HoleSchematic(props: HoleCanvasProps) {
	const { geometry, tee, green, target, onTargetChange, greenView, insets } =
		props;
	const [size, setSize] = useState({ width: 0, height: 0 });
	const innerHeight = size.height - insets.top - insets.bottom;
	const innerWidth = size.width - insets.left - insets.right;
	const area: AimArea = {
		width: size.width,
		top: props.ringInsets.top,
		bottom: size.height - props.ringInsets.bottom,
	};

	const projector = useMemo(() => {
		if (innerWidth <= 0 || innerHeight <= 0) return null;
		const nearGreen = (ring: Ring) =>
			ring.some((p) => haversineMeters(p, green) < 25);
		const features: Ring[] = greenView
			? [...geometry.greens, ...geometry.bunkers.filter(nearGreen)]
			: [...geometry.fairways, ...geometry.greens, ...geometry.tees, [tee]];
		const inner = buildProjector({
			tee,
			green,
			features: features.length > 0 ? features : [[green]],
			width: innerWidth,
			height: innerHeight,
			padding: greenView ? 48 : 28,
			includeTee: !greenView,
		});
		return movedProjector(inner, {
			scale: 1,
			from: { x: 0, y: 0 },
			to: { x: insets.left, y: insets.top },
		});
	}, [
		innerWidth,
		innerHeight,
		insets.left,
		insets.top,
		geometry,
		green,
		tee,
		greenView,
	]);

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
	const path = (ring: Ring) =>
		ring.length === 0
			? ""
			: `${ring
					.map((p, i) => {
						const s = project(p);
						return `${i === 0 ? "M" : "L"}${s.x.toFixed(1)} ${s.y.toFixed(1)}`;
					})
					.join(" ")} Z`;
	return (
		<Svg width={width} height={height}>
			<Rect width={width} height={height} fill={course.rough} />
			{geometry.fairways.map((r) => (
				<Path key={`f${ringKey(r)}`} d={path(r)} fill={course.fairway} />
			))}
			{geometry.tees.map((r) => (
				<Path key={`t${ringKey(r)}`} d={path(r)} fill={course.tee} />
			))}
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
			{geometry.water.map((r) => (
				<Path key={`w${ringKey(r)}`} d={path(r)} fill={course.water} />
			))}
			{geometry.bunkers.map((r) => (
				<Path key={`b${ringKey(r)}`} d={path(r)} fill={course.bunker} />
			))}
			{geometry.greens.map((r) => (
				<Path key={`g${ringKey(r)}`} d={path(r)} fill={course.greenFill} />
			))}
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
