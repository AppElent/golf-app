import { distanceValue, type Units } from "@fairway/core/format";
import type { LatLng } from "@fairway/core/geo";
import type { HoleAnchors, HoleGeometry } from "@fairway/core/hole-view";
import { type RailTarget, railTargets } from "@fairway/core/hole-view";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { haptics } from "../../../feedback/haptics";
import { useI18n } from "../../../i18n";
import { course, radius } from "../../../theme";
import { AppText } from "../../../ui/text";
import { HudGlass } from "../hud/hud-glass";
import { hudLayout, isLargeHudText } from "../hud/hud-layout";
import { hudStyles, hudTextCap } from "../hud/hud-styles";
import { isAimedAt } from "./play-model";
import { railHazardLimit, railRowText } from "./rail-text";

/** Every named target far to near; a tap puts the ring there. */
export function PlayRail({
	top,
	bottom,
	anchors,
	geometry,
	player,
	target,
	units,
	onAim,
}: {
	top: number;
	/** Where the rail has to end, from the screen's bottom edge. */
	bottom: number;
	anchors: HoleAnchors;
	geometry: HoleGeometry;
	player: LatLng;
	target: LatLng;
	units: Units;
	onAim: (target: LatLng) => void;
}) {
	const { height, fontScale } = useWindowDimensions();
	const rows = railTargets(
		player,
		anchors,
		geometry,
		railHazardLimit(height - top - bottom, fontScale),
	);
	// Two targets can share a place (the green without its outline).
	const selected = rows.find((row) => isAimedAt(target, row.at));
	return (
		<HudGlass
			capsule={false}
			style={[
				styles.rail,
				{
					top,
					width:
						hudLayout[
							isLargeHudText(fontScale) ? "railWidthLarge" : "railWidth"
						],
				},
			]}
		>
			{rows.map((row) => (
				<RailRow
					key={`${row.kind}${row.side ?? ""}${row.at.lat},${row.at.lng}`}
					row={row}
					units={units}
					selected={row === selected}
					onPress={() => {
						haptics.selectionChanged();
						onAim(row.at);
					}}
				/>
			))}
		</HudGlass>
	);
}

function RailRow({
	row,
	units,
	selected,
	onPress,
}: {
	row: RailTarget;
	units: Units;
	selected: boolean;
	onPress: () => void;
}) {
	const { t } = useI18n();
	const { label, carry, spoken } = railRowText(row, units, selected, t.play);
	const big = row.kind === "center";
	return (
		<Pressable
			testID={`rail-${row.kind}`}
			accessibilityRole="button"
			accessibilityLabel={spoken}
			accessibilityState={{ selected }}
			onPress={onPress}
			style={({ pressed }) => [
				styles.row,
				selected && styles.rowSelected,
				pressed && hudStyles.pressed,
			]}
		>
			<View style={styles.label}>
				{selected ? <View style={styles.ring} /> : null}
				<AppText
					variant="railLabel"
					numberOfLines={1}
					maxFontSizeMultiplier={hudTextCap.railLabel}
					style={selected ? styles.onSelected : hudStyles.onHudMuted}
				>
					{label}
				</AppText>
			</View>
			<AppText
				variant={big ? "metric" : "titleSm"}
				numberOfLines={1}
				adjustsFontSizeToFit
				maxFontSizeMultiplier={
					big ? hudTextCap.railNumberBig : hudTextCap.railNumber
				}
				style={[styles.number, selected && styles.onSelected]}
			>
				{distanceValue(row.meters, units)}
			</AppText>
			{carry ? (
				<AppText
					variant="caption"
					numberOfLines={1}
					adjustsFontSizeToFit
					maxFontSizeMultiplier={hudTextCap.carry}
					style={[
						styles.carry,
						selected ? styles.onSelected : hudStyles.onHudMuted,
					]}
				>
					{carry}
				</AppText>
			) : null}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	rail: {
		position: "absolute",
		left: hudLayout.railLeft,
		paddingVertical: 4,
		gap: 2,
	},
	row: {
		marginHorizontal: 4,
		paddingVertical: 6,
		paddingHorizontal: 6,
		borderRadius: radius.lg,
		alignItems: "flex-end",
	},
	rowSelected: { backgroundColor: course.targetSelected },
	label: { flexDirection: "row", alignItems: "center", gap: 4 },
	ring: {
		width: 8,
		height: 8,
		borderRadius: 4,
		borderWidth: 2,
		borderColor: course.target,
	},
	number: { color: course.hudText, fontVariant: ["tabular-nums"] },
	carry: { fontWeight: "600", fontVariant: ["tabular-nums"] },
	onSelected: { color: course.target },
});
