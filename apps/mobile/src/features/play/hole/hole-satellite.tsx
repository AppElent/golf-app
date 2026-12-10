// Apple Maps on iOS, Google Maps on Android.
import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import MapView from "react-native-maps";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { aimArea, inArea, ringLeftBehind } from "./aim-layout";
import { AimOverlay } from "./aim-overlay";
import { APPLE_ZOOM_RANGE } from "./hole-camera";
import type { HoleCanvasProps } from "./hole-canvas-props";
import { HoleSatelliteOverlays } from "./hole-satellite-overlays";
import { RingMap } from "./ring-map";
import { useAimGestures } from "./use-aim-gestures";
import { useHoleMapCamera } from "./use-hole-map-camera";

export function HoleSatellite(props: HoleCanvasProps) {
	const { green, target, onTargetChange, onTap, greenView, insets } = props;
	const safeArea = useSafeAreaInsets();
	// Apple Maps adds the safe area to the padding by itself.
	const mapPadding =
		Platform.OS === "ios"
			? {
					...insets,
					top: insets.top - safeArea.top,
					bottom: insets.bottom - safeArea.bottom,
				}
			: insets;
	const map = useRef<MapView>(null);
	const [size, setSize] = useState({ width: 0, height: 0 });
	const area = aimArea(size, props.cover);
	const view = useHoleMapCamera({
		map,
		tee: props.tee,
		green,
		greenRing: props.greenRing,
		holeLine: props.geometry.holeLine,
		home: props.home,
		target,
		greenView,
		insets,
		area,
		...size,
		frame: props.frame,
		onCameraMoved: props.onCameraMoved,
		onZoomedIn: (projector) => {
			if (ringLeftBehind(projector, { target, green }, area))
				onTargetChange(green);
		},
	});
	const { projector, camera, framedProjector } = view;
	// The green view would otherwise open on a green without its ring.
	const opened =
		greenView && size.height > 0
			? framedProjector()?.project(target)
			: undefined;
	// biome-ignore lint/correctness/useExhaustiveDependencies: on opening the view only
	useEffect(() => {
		if (opened && !inArea(opened, area)) onTargetChange(green);
	}, [greenView, size.height]);

	const { finger, drag, tap } = useAimGestures({
		projector,
		area,
		onTargetChange,
		onTap,
	});

	// Not during a drag: that stops beside the column by itself.
	// biome-ignore lint/correctness/useExhaustiveDependencies: on a new target only
	useEffect(() => {
		if (!finger) view.reachRing();
	}, [target.lat, target.lng]);

	return (
		<GestureDetector gesture={Gesture.Race(view.gesture, drag, tap)}>
			<View
				style={StyleSheet.absoluteFill}
				collapsable={false}
				// The pins are drawing, not content: VoiceOver read ~35 "Map pin"s.
				// The HUD carries the same distances accessibly.
				accessibilityElementsHidden
				importantForAccessibility="no-hide-descendants"
				onLayout={(e) =>
					setSize({
						width: e.nativeEvent.layout.width,
						height: e.nativeEvent.layout.height,
					})
				}
			>
				{size.height > 0 ? (
					<MapView
						ref={map}
						style={StyleSheet.absoluteFill}
						// Apple Maps' own tap recognizer would cancel the aiming tap.
						pointerEvents="none"
						mapType="satellite"
						initialCamera={view.initialCamera}
						mapPadding={mapPadding}
						cameraZoomRange={APPLE_ZOOM_RANGE}
						// One finger aims and two move the map, both by gesture.
						scrollEnabled={false}
						zoomEnabled={false}
						rotateEnabled={false}
						pitchEnabled={false}
						showsCompass={false}
						showsPointsOfInterests={false}
						showsBuildings={false}
						toolbarEnabled={false}
						moveOnMarkerPress={false}
						onMapReady={view.measure}
						onRegionChange={view.measure}
						onRegionChangeComplete={view.measure}
					>
						<HoleSatelliteOverlays
							geometry={props.geometry}
							green={green}
							player={props.player}
							start={props.start}
							shots={props.shots}
							dimmed={!greenView}
						/>
					</MapView>
				) : null}
				{projector && camera ? (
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
							<RingMap
								camera={camera}
								mapHeight={size.height}
								target={target}
								magnification={props.ringZoom}
							/>
						}
					/>
				) : null}
			</View>
		</GestureDetector>
	);
}
