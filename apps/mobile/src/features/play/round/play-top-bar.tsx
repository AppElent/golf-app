import { distanceValue, type Units } from "@fairway/core/format";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import { course, spacing, type as typeRamp } from "../../../theme";
import { AppText } from "../../../ui/text";
import type { LockedGps } from "../../location/background/use-locked-gps";
import { RING_ZOOMS, type RingZoom } from "../hole/ring-zoom";
import { HudButton } from "../hud/hud-button";
import { HudGlass } from "../hud/hud-glass";
import { hudLayout } from "../hud/hud-layout";
import { type HudMenuAction, HudMenuButton } from "../hud/hud-menu-button";
import { hudStyles, hudTextCap } from "../hud/hud-styles";

export function PlayTopBar({
	top,
	holeNumber,
	meta,
	holeIndex,
	holeCount,
	units,
	onGoTo,
	onOpenHoles,
	ringZoom,
	onRingZoom,
	lockedGps,
	offline = false,
}: {
	top: number;
	holeNumber: string | number;
	meta: { par: number; strokeIndex: number; lengthMeters?: number } | undefined;
	holeIndex: number;
	holeCount: number;
	units: Units;
	onGoTo: (holeIndex: number) => void;
	/** The title was tapped: lists every hole. */
	onOpenHoles: () => void;
	ringZoom: RingZoom;
	onRingZoom: (zoom: RingZoom) => void;
	/** "GPS while locked", for the live hole card. Never in a simulation. */
	lockedGps?: LockedGps;
	/** No close or scorecard: the offline fallback has nowhere else to go. */
	offline?: boolean;
}) {
	const { t, numbers } = useI18n();
	const router = useRouter();
	const par = { par: meta?.par ?? "—", si: meta?.strokeIndex ?? "—" };
	const magnification: HudMenuAction = {
		id: "ring-zoom",
		title: t.play.ringZoom,
		image: "plus.magnifyingglass",
		submenu: RING_ZOOMS.map((zoom) => ({
			id: `ring-zoom-${zoom}`,
			title: `${Number.isInteger(zoom) ? zoom : numbers.decimal(zoom)}×`,
			selected: zoom === ringZoom,
			onPress: () => onRingZoom(zoom),
		})),
	};
	// The same switch as in Profile. iPhone only: the card is a Live Activity.
	const phone: HudMenuAction[] =
		lockedGps && Platform.OS === "ios"
			? [
					magnification,
					{
						id: "locked-gps",
						title: t.profile.locationLocked,
						image: "location",
						selected: lockedGps.on,
						onPress: () => lockedGps.setOn(!lockedGps.on),
					},
				]
			: [magnification];
	const isLast = holeIndex >= holeCount - 1;
	return (
		<View style={[styles.topBar, { top }]} pointerEvents="box-none">
			{offline ? null : (
				<HudButton
					symbol={{ ios: "xmark", android: "close" }}
					label={t.play.close}
					onPress={() => router.back()}
				/>
			)}
			<HudGlass style={styles.switcher}>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={t.play.previousHole}
					disabled={holeIndex === 0}
					onPress={() => onGoTo(holeIndex - 1)}
					hitSlop={8}
					style={[styles.chevron, holeIndex === 0 && styles.disabled]}
				>
					<AppText maxFontSizeMultiplier={1} style={styles.chevronGlyph}>
						‹
					</AppText>
				</Pressable>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={fmt(t.play.holeTitleLabel, {
						n: holeNumber,
						par: par.par,
					})}
					onPress={onOpenHoles}
					style={({ pressed }) => [
						styles.switcherText,
						pressed && styles.pressed,
					]}
				>
					<View style={styles.titleLine}>
						<AppText
							variant="row"
							numberOfLines={1}
							maxFontSizeMultiplier={hudTextCap.title}
							style={[hudStyles.onHud, styles.title]}
						>
							{fmt(t.play.hole, { n: holeNumber })}
						</AppText>
						<SymbolView
							name={{ ios: "chevron.down", android: "keyboard_arrow_down" }}
							size={14}
							tintColor={course.hudTextMuted}
						/>
					</View>
					<AppText
						variant="caption"
						numberOfLines={1}
						adjustsFontSizeToFit
						maxFontSizeMultiplier={hudTextCap.subtitle}
						style={hudStyles.onHudMuted}
					>
						{meta?.lengthMeters
							? fmt(t.play.holeMetaLength, {
									...par,
									length: distanceValue(meta.lengthMeters, units),
									units,
								})
							: fmt(t.play.holeMeta, par)}
					</AppText>
				</Pressable>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={t.play.nextHole}
					disabled={isLast}
					onPress={() => onGoTo(holeIndex + 1)}
					hitSlop={8}
					style={[styles.chevron, isLast && styles.disabled]}
				>
					<AppText maxFontSizeMultiplier={1} style={styles.chevronGlyph}>
						›
					</AppText>
				</Pressable>
			</HudGlass>
			<HudMenuButton
				symbol={{ ios: "list.number", android: "format_list_numbered" }}
				label={t.play.roundMenu}
				actions={
					offline
						? phone
						: [
								{
									id: "scorecard",
									title: t.play.scorecard,
									image: "list.number",
									onPress: () => router.push("/scorecard"),
								},
								{
									id: "handicap-table",
									title: t.handicapTable.title,
									image: "circle.grid.2x2",
									onPress: () =>
										router.push({
											pathname: "/handicap-table",
											params: { hole: String(holeIndex) },
										}),
								},
								...phone,
							]
				}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	topBar: {
		position: "absolute",
		left: hudLayout.gutter,
		right: hudLayout.gutter,
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.sm,
	},
	switcher: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		minHeight: hudLayout.barHeight,
	},
	switcherText: {
		flex: 1,
		alignSelf: "stretch",
		alignItems: "center",
		justifyContent: "center",
	},
	pressed: { opacity: 0.7 },
	titleLine: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
	title: { fontWeight: "700" },
	chevron: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
	chevronGlyph: { ...typeRamp.title, color: course.hudText },
	disabled: { opacity: 0.3 },
});
