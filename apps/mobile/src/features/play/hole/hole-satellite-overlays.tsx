import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Marker, Polygon, Polyline } from "react-native-maps";
import { course } from "../../../theme";
import { AppText } from "../../../ui/text";
import { hudTextCap } from "../hud/hud-styles";
import { toCoord } from "./hole-camera";
import type { HoleCanvasProps } from "./hole-canvas-props";
import { holeMask } from "./hole-mask";
import { shotTrail } from "./shot-trail";

/** What belongs to the ground: it moves with the map, under the aim. */
export function HoleSatelliteOverlays({
	geometry,
	green,
	player,
	start,
	shots,
	dimmed,
}: Pick<
	HoleCanvasProps,
	"geometry" | "green" | "player" | "start" | "shots"
> & {
	/** Dim everything but this hole. */
	dimmed: boolean;
}) {
	const trail = shotTrail(shots, player, start);
	const mask = useMemo(
		() => holeMask(geometry.holeLine, green),
		[geometry.holeLine, green],
	);
	return (
		<>
			{geometry.water.map((ring) => (
				<Polygon
					key={`water-${ring[0]?.lat},${ring[0]?.lng},${ring.length}`}
					coordinates={ring.map(toCoord)}
					fillColor={course.waterOverlay}
					strokeColor={course.water}
					strokeWidth={1}
					tappable={false}
				/>
			))}
			{geometry.bunkers.map((ring) => (
				<Polygon
					key={`bunker-${ring[0]?.lat},${ring[0]?.lng},${ring.length}`}
					coordinates={ring.map(toCoord)}
					fillColor={course.bunkerOverlay}
					strokeColor={course.bunker}
					strokeWidth={1}
					tappable={false}
				/>
			))}
			{dimmed && mask
				? mask.clear.map((clear, i) => (
						<Polygon
							// biome-ignore lint/suspicious/noArrayIndexKey: the layers are fixed
							key={`mask-${i}-${green.lat},${green.lng}`}
							holes={[clear.map(toCoord)]}
							coordinates={mask.outer.map(toCoord)}
							fillColor={mask.layerColor}
							// Apple draws a zero-width stroke as a wide black one.
							strokeColor="transparent"
							strokeWidth={0}
							tappable={false}
						/>
					))
				: null}
			{(geometry.teeBoxes ?? []).map((box) => (
				<Marker
					key={`tee-${box.position.lat},${box.position.lng}`}
					coordinate={toCoord(box.position)}
					anchor={{ x: 0.5, y: 0.5 }}
					tracksViewChanges={false}
					tappable={false}
				>
					<View
						style={[
							styles.teeBox,
							{
								backgroundColor:
									course.teeMarker[box.colors[0]] ?? course.distanceText,
							},
						]}
					/>
				</Marker>
			))}
			{trail.length > 1 ? (
				<Polyline
					coordinates={trail.map(toCoord)}
					strokeColor={course.shotLine}
					strokeWidth={2}
					lineDashPattern={[6, 6]}
				/>
			) : null}
			{shots.map((shot, i) => (
				<Marker
					// biome-ignore lint/suspicious/noArrayIndexKey: shots only append; a re-tee can repeat a spot
					key={`shot-${i}`}
					coordinate={toCoord(shot)}
					anchor={{ x: 0.5, y: 0.5 }}
					// Above the tee dots: the first shot is marked on one.
					zIndex={1}
					tracksViewChanges={false}
					tappable={false}
				>
					<View style={styles.shot}>
						<AppText
							variant="micro"
							style={styles.shotText}
							maxFontSizeMultiplier={hudTextCap.shot}
						>
							{i + 1}
						</AppText>
					</View>
				</Marker>
			))}
		</>
	);
}

const styles = StyleSheet.create({
	teeBox: {
		width: 10,
		height: 10,
		borderRadius: 5,
		borderWidth: 1.5,
		borderColor: course.labelFill,
	},
	shot: {
		width: 18,
		height: 18,
		borderRadius: 9,
		backgroundColor: course.labelFill,
		borderWidth: 1.5,
		borderColor: course.shotLine,
		alignItems: "center",
		justifyContent: "center",
	},
	shotText: {
		color: course.distanceText,
		fontWeight: "800",
	},
});
