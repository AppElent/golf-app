import type { Units } from "@fairway/core/format";
import { haversineMeters, type LatLng } from "@fairway/core/geo";
import type { HoleAnchors, HoleGeometry } from "@fairway/core/hole-view";
import { railTargets } from "@fairway/core/hole-view";
import {
	Pressable,
	ScrollView,
	StyleSheet,
	useWindowDimensions,
	View,
} from "react-native";
import { haptics } from "../../../feedback/haptics";
import { fmt, useI18n } from "../../../i18n";
import { course, radius } from "../../../theme";
import { AppText } from "../../../ui/text";
import { HudGlass } from "../hud/hud-glass";
import { hudLayout } from "../hud/hud-layout";
import { hudStyles } from "../hud/hud-styles";
import { isAimedAt } from "./play-model";
import {
	RAIL_GAP,
	RAIL_PADDING,
	type RailLayout,
	type RailRow,
	railLayout,
	railRowHeight,
} from "./rail-layout";
import { railRowText } from "./rail-text";

/** Every named target far to near; a tap puts the ring there. */
export function PlayRail({
	top,
	bottom,
	width,
	anchors,
	pin,
	geometry,
	player,
	target,
	units,
	onAim,
}: {
	top: number;
	/** Where the rail has to end, from the screen's bottom edge. */
	bottom: number;
	width: number;
	anchors: HoleAnchors;
	pin?: LatLng;
	geometry: HoleGeometry;
	player: LatLng;
	target: LatLng;
	units: Units;
	onAim: (target: LatLng) => void;
}) {
	const { height, fontScale } = useWindowDimensions();
	const room = height - top - bottom;
	const targets = railTargets(player, anchors, geometry);
	const middle = targets.find((row) => row.kind === "center");
	if (pin && middle) {
		middle.at = pin;
		middle.meters = haversineMeters(player, pin);
	}
	const layout = railLayout(targets, room, fontScale);
	// Two targets can share a place (the green without its outline).
	const selected =
		pin && isAimedAt(target, pin)
			? layout.rows.find((row) => row.kind === "center")
			: layout.rows.find((row) => isAimedAt(target, row.at));
	const rows = layout.rows.map((row) => (
		<Row
			key={`${row.kind}${row.side ?? ""}${row.at.lat},${row.at.lng}`}
			row={row}
			pinned={!!pin && row.kind === "center"}
			layout={layout}
			units={units}
			selected={row === selected}
			onPress={() => {
				haptics.selectionChanged();
				onAim(row.at);
			}}
		/>
	));
	return (
		<HudGlass capsule={false} style={[styles.rail, { top, width }]}>
			{layout.scrolls ? (
				<ScrollView
					testID="rail-scroll"
					style={{ maxHeight: room }}
					contentContainerStyle={styles.rows}
					indicatorStyle="white"
				>
					{rows}
				</ScrollView>
			) : (
				<View style={styles.rows}>{rows}</View>
			)}
		</HudGlass>
	);
}

function Row({
	pinned,
	row,
	layout: { form, scale },
	units,
	selected,
	onPress,
}: {
	pinned: boolean;
	row: RailRow;
	layout: RailLayout;
	units: Units;
	selected: boolean;
	onPress: () => void;
}) {
	const { t } = useI18n();
	const { label, number, carry, spoken } = railRowText(
		row,
		units,
		selected,
		pinned
			? { ...t.play, center: t.play.pin, railCenterLabel: t.play.pin }
			: t.play,
	);
	const size = row.kind === "center" ? form.big : form.number;
	const muted = selected ? styles.onSelected : hudStyles.onHudMuted;
	const carryStyle = [styles.carry, muted];
	return (
		<Pressable
			testID={`rail-${row.kind}`}
			accessibilityRole="button"
			accessibilityLabel={spoken}
			accessibilityState={{ selected }}
			onPress={onPress}
			style={({ pressed }) => [
				styles.row,
				// Not a minimum: the text measures a point more than its lines, and
				// the column was chosen to fit on these heights.
				{ height: railRowHeight(row, form, scale) },
				selected && styles.rowSelected,
				pressed && hudStyles.pressed,
			]}
		>
			<View style={styles.label}>
				{selected ? <View style={styles.ring} /> : null}
				<AppText
					variant={form.label.variant}
					numberOfLines={1}
					maxFontSizeMultiplier={scale}
					style={[{ lineHeight: form.label.lineHeight }, muted]}
				>
					{label}
				</AppText>
			</View>
			<AppText
				variant={size.variant}
				numberOfLines={1}
				adjustsFontSizeToFit
				maxFontSizeMultiplier={scale}
				style={[
					styles.number,
					{ lineHeight: size.lineHeight },
					selected && styles.onSelected,
				]}
			>
				{number}
				{carry && !form.carry.ownLine ? (
					<AppText
						variant={form.carry.variant}
						maxFontSizeMultiplier={scale}
						style={carryStyle}
					>
						{`–${carry}`}
					</AppText>
				) : null}
			</AppText>
			{carry && form.carry.ownLine ? (
				<AppText
					variant={form.carry.variant}
					numberOfLines={1}
					adjustsFontSizeToFit
					maxFontSizeMultiplier={scale}
					style={[{ lineHeight: form.carry.lineHeight }, carryStyle]}
				>
					{fmt(t.play.railCarry, { n: carry })}
				</AppText>
			) : null}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	rail: { position: "absolute", left: hudLayout.railLeft, overflow: "hidden" },
	rows: { paddingVertical: RAIL_PADDING, gap: RAIL_GAP },
	row: {
		marginHorizontal: 4,
		// Right-aligned; "412–421" needs what the left side can spare.
		paddingLeft: 2,
		paddingRight: 6,
		borderRadius: radius.lg,
		alignItems: "flex-end",
		justifyContent: "center",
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
	carry: { fontWeight: "600", letterSpacing: 0, fontVariant: ["tabular-nums"] },
	onSelected: { color: course.target },
});
