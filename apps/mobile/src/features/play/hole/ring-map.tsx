import type { LatLng } from "@fairway/core/geo";
import { useEffect, useRef } from "react";
import { Platform, StyleSheet, View } from "react-native";
import MapView, { type Camera } from "react-native-maps";
import { RING_SIZE } from "./aim-overlay";
import { APPLE_ZOOM_RANGE, ringCamera } from "./hole-camera";

/** Twice the ring, so the map's logo and legal link fall outside the clip. */
const MAP_SIZE = RING_SIZE * 2;
/**
 * Empty room around the map, clipped by the ring. Apple Maps adds the safe area
 * to a map's margins: under the status bar or the home indicator it would draw
 * the ring's spot off centre and turn north up. iOS measures a view's safe area
 * from its parent's edges, so in here the map has none. Wide enough for the map
 * at its largest `scale`.
 */
const ROOM_SIZE = MAP_SIZE * 6;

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
		mapHeight,
		size: MAP_SIZE,
	})[Platform.OS === "ios" ? "apple" : "google"];
	// biome-ignore lint/correctness/useExhaustiveDependencies: what the camera is made of
	useEffect(() => {
		map.current?.setCamera(ring.camera);
	}, [target.lat, target.lng, camera, mapHeight, magnification]);
	return (
		<View
			style={styles.room}
			// Android has no such margins: there the view may go.
			collapsable={Platform.OS !== "ios"}
		>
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
		</View>
	);
}

const styles = StyleSheet.create({
	room: {
		position: "absolute",
		// The ring's border shifts its content by 3.
		top: RING_SIZE / 2 - ROOM_SIZE / 2 - 3,
		left: RING_SIZE / 2 - ROOM_SIZE / 2 - 3,
		width: ROOM_SIZE,
		height: ROOM_SIZE,
		alignItems: "center",
		justifyContent: "center",
	},
	map: { width: MAP_SIZE, height: MAP_SIZE },
});
