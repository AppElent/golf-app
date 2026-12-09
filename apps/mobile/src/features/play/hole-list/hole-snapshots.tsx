import { useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import MapView from "react-native-maps";
import { SNAPSHOT_SIDE, type ThumbnailFrame } from "./hole-thumbnail-frame";

/** Satellite pictures by frame key, kept while the app runs. Only ever read
 *  and written here; a few kB each. */
const taken = new Map<string, string>();

/**
 * Satellite pictures of the holes, taken one after the other by a single map
 * off screen: a live map per row would be eighteen. A hole without one yet, or
 * without a connection, is missing from `pictures`.
 */
export function useHoleSnapshots(frames: readonly ThumbnailFrame[]) {
	const [pictures, setPictures] = useState<ReadonlyMap<string, string>>(
		() => new Map(taken),
	);
	const missing = frames.filter(({ key }) => !pictures.has(key));
	return {
		pictures,
		missing,
		onPicture: (key: string, uri: string) => {
			taken.set(key, uri);
			setPictures(new Map(taken));
		},
	};
}

/** The map that takes them. Mount it only while pictures are missing. iOS:
 *  Google's SDK can only photograph what its map shows. */
export function HoleSnapshots({
	frames,
	onPicture,
}: {
	/** The holes to photograph, read once: the first is taken first. */
	frames: readonly ThumbnailFrame[];
	onPicture: (key: string, uri: string) => void;
}) {
	const map = useRef<MapView>(null);
	const [ready, setReady] = useState(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: one run per mount; each picture changes `frames`
	useEffect(() => {
		if (!ready) return;
		let stopped = false;
		void (async () => {
			for (const { key, region } of frames) {
				if (stopped) return;
				try {
					const picture = await map.current?.takeSnapshot({
						width: SNAPSHOT_SIDE,
						height: SNAPSHOT_SIDE,
						region,
						format: "jpg",
						quality: 0.8,
						result: "base64",
					});
					if (picture && !stopped) {
						onPicture(key, `data:image/jpeg;base64,${picture}`);
					}
				} catch {
					// No imagery here or no connection: the row keeps its drawing.
				}
			}
		})();
		return () => {
			stopped = true;
		};
	}, [ready]);
	return (
		<MapView
			ref={map}
			style={styles.offScreen}
			pointerEvents="none"
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			mapType="satellite"
			onMapReady={() => setReady(true)}
		/>
	);
}

const styles = StyleSheet.create({
	offScreen: { position: "absolute", width: 1, height: 1, opacity: 0 },
});
