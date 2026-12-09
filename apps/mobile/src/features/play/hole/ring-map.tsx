import type { LatLng } from "@fairway/core/geo";
import { useEffect, useRef } from "react";
import { Platform, StyleSheet } from "react-native";
import MapView, { type Camera } from "react-native-maps";
import { RING_SIZE } from "./aim-overlay";
import { APPLE_ZOOM_RANGE, ringCamera } from "./hole-camera";

/** Twice the ring, so the map's logo and legal link fall outside the clip. */
const MAP_SIZE = RING_SIZE * 2;

/** The map inside the ring: the spot under its centre, magnified. */
export function RingMap({
	camera,
	mapHeight,
	target,
	magnification,
}: {
	/** The main map's camera. */
	camera: Camera;
	mapHeight: number;
	target: LatLng;
	magnification: number;
}) {
	const map = useRef<MapView>(null);
	const ring = ringCamera({
		camera,
		at: target,
		magnification,
		heightRatio: MAP_SIZE / mapHeight,
	})[Platform.OS === "ios" ? "apple" : "google"];
	// biome-ignore lint/correctness/useExhaustiveDependencies: what the camera is made of
	useEffect(() => {
		map.current?.setCamera(ring.camera);
	}, [target.lat, target.lng, camera, mapHeight, magnification]);
	return (
		<MapView
			ref={map}
			style={[styles.map, { transform: [{ scale: ring.scale }] }]}
			mapType="satellite"
			initialCamera={ring.camera}
			cameraZoomRange={APPLE_ZOOM_RANGE}
			scrollEnabled={false}
			zoomEnabled={false}
			rotateEnabled={false}
			pitchEnabled={false}
			showsCompass={false}
			showsPointsOfInterests={false}
			showsBuildings={false}
			toolbarEnabled={false}
		/>
	);
}

const styles = StyleSheet.create({
	map: {
		position: "absolute",
		// The ring's border shifts its content by 3.
		top: RING_SIZE / 2 - MAP_SIZE / 2 - 3,
		left: RING_SIZE / 2 - MAP_SIZE / 2 - 3,
		width: MAP_SIZE,
		height: MAP_SIZE,
	},
});
