import { type HoleGeometry, lineOfPlay } from "@fairway/core/hole-view";
import { Image, StyleSheet, View } from "react-native";
import Svg, { Polyline } from "react-native-svg";
import { course, radius, type Tokens, useThemedStyles } from "../../../theme";
import { HoleTurf } from "../hole/hole-turf";
import {
	SNAPSHOT_SIDE,
	THUMBNAIL,
	type ThumbnailFrame,
} from "./hole-thumbnail-frame";

/** The hole from above, tee at the bottom: its satellite picture, its drawing
 *  until there is one, or an empty tile without geometry. */
export function HoleListThumbnail({
	hole,
	picture,
}: {
	hole: { geometry: HoleGeometry; frame: ThumbnailFrame } | null;
	picture: string | undefined;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.tile}>
			{hole ? (
				<>
					{picture ? (
						<Image
							source={{ uri: picture }}
							style={[
								styles.picture,
								{ transform: [{ rotate: `${-hole.frame.heading}deg` }] },
							]}
						/>
					) : null}
					<Svg width={THUMBNAIL.width} height={THUMBNAIL.height}>
						{picture ? null : (
							<HoleTurf
								geometry={hole.geometry}
								projector={hole.frame.projector}
							/>
						)}
						<Polyline
							points={lineOfPlay(
								hole.frame.tee,
								hole.frame.green,
								hole.geometry.holeLine,
							)
								.map((at) => {
									const { x, y } = hole.frame.projector.project(at);
									return `${x.toFixed(1)},${y.toFixed(1)}`;
								})
								.join(" ")}
							fill="none"
							stroke={course.shotLine}
							strokeWidth={1.5}
							strokeLinecap="round"
							strokeLinejoin="round"
						/>
					</Svg>
				</>
			) : null}
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		tile: {
			...THUMBNAIL,
			borderRadius: radius.md,
			overflow: "hidden",
			backgroundColor: colors.surface2,
		},
		picture: {
			position: "absolute",
			left: (THUMBNAIL.width - SNAPSHOT_SIDE) / 2,
			top: (THUMBNAIL.height - SNAPSHOT_SIDE) / 2,
			width: SNAPSHOT_SIDE,
			height: SNAPSHOT_SIDE,
		},
	});
