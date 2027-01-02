import {
	distanceValue,
	formatDistance,
	type Units,
} from "@fairway/core/format";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
	Platform,
	Pressable,
	StyleSheet,
	useWindowDimensions,
	View,
} from "react-native";
import { fmt, useI18n } from "../../../i18n";
import { course, spacing, type as typeRamp } from "../../../theme";
import { AppText } from "../../../ui/text";
import type { LockedGps } from "../../location/background/use-locked-gps";
import { RING_ZOOMS, type RingZoom } from "../hole/ring-zoom";
import { HudButton } from "../hud/hud-button";
import { HudGlass } from "../hud/hud-glass";
import { hudLayout, isLargeHudText } from "../hud/hud-layout";
import { type HudMenuAction, HudMenuButton } from "../hud/hud-menu-button";
import { hudStyles, hudTextCap } from "../hud/hud-styles";
import type { WindRelation } from "./play-model";
import type { PlayNotice } from "./play-notice";
import { PlayNoticeLine } from "./play-notice-line";
import type { LayUp, Pin } from "./shot-targets";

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
	targets,
	playsLike,
	wind,
	lockedGps,
	notice,
	offline = false,
	note,
	onClosed,
	onInvite,
	onShareLive,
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
	targets?: {
		pin: Pin;
		onPin: (pin: Pin) => void;
		layUps: LayUp[];
		onLayUp: (choice: LayUp) => void;
	};
	ringZoom: RingZoom;
	onRingZoom: (zoom: RingZoom) => void;
	/** The menu's plays-like switch (APP-237). */
	playsLike: { on: boolean; setOn: (on: boolean) => void };
	/** The wind on this hole, when plays-like knows it and it is not calm. */
	wind: {
		speed: number;
		rotateDegrees: number;
		relation: WindRelation;
	} | null;
	/** "GPS while locked", for the live hole card. Never in a simulation. */
	lockedGps?: LockedGps;
	/** One line inside the hole title, which grows for it. */
	notice: PlayNotice | null;
	/** No close or scorecard: the offline fallback has nowhere else to go. */
	offline?: boolean;
	/** Runs once Play has closed through its close button. */
	note?: { exists: boolean; editable: boolean; open: () => void };
	onClosed?: () => void;
	/** "Deel live" (APP-1249); absent in a simulation. */
	onInvite?: () => void;
	onShareLive?: () => void;
}) {
	const { t, numbers } = useI18n();
	const router = useRouter();
	const large = isLargeHudText(useWindowDimensions().fontScale);
	const height = !notice
		? hudLayout.barHeight
		: large
			? hudLayout.titleWithNoticeLarge
			: hudLayout.titleWithNotice;
	const titleHeight = !notice
		? height
		: large
			? hudLayout.titleAboveNoticeLarge
			: hudLayout.titleAboveNotice;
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
	const plays: HudMenuAction = {
		id: "plays-like",
		title: t.play.playsLikeMenu,
		image: "wind",
		selected: playsLike.on,
		onPress: () => playsLike.setOn(!playsLike.on),
	};
	// The same switch as in Profile. iPhone only: the card is a Live Activity.
	const phone: HudMenuAction[] =
		lockedGps && Platform.OS === "ios"
			? [
					magnification,
					plays,
					{
						id: "locked-gps",
						title: t.profile.locationLocked,
						image: "location",
						selected: lockedGps.on,
						onPress: () => lockedGps.setOn(!lockedGps.on),
					},
				]
			: [magnification, plays];
	if (targets) {
		if (targets.layUps.length)
			phone.unshift({
				id: "lay-up",
				title: t.play.layUp,
				image: "scope",
				submenu: targets.layUps.map((choice) => ({
					id: `lay-${choice.kind}-${choice.meters}`,
					title: fmt(
						choice.kind === "water" ? t.play.shortWater : t.play.leave,
						{ distance: formatDistance(choice.meters, units) },
					),
					onPress: () => targets.onLayUp(choice),
				})),
			});
		phone.unshift({
			id: "pin",
			title: t.play.pinPosition,
			image: "flag",
			submenu: (["front", "center", "back"] as const).map((pin) => ({
				id: `pin-${pin}`,
				title: t.play[pin],
				selected: targets.pin === pin,
				onPress: () => targets.onPin(pin),
			})),
		});
	}
	const noteActions: HudMenuAction[] = note
		? [
				{
					id: "hole-note",
					title: !note.exists
						? t.play.note.add
						: note.editable
							? t.play.note.edit
							: t.play.note.view,
					image: "note.text",
					onPress: note.open,
				},
			]
		: [];
	const windUnit = t.play.windUnit[units];
	const windLabel = wind
		? fmt(t.play.windSpoken, {
				speed: wind.speed,
				unit: t.play.windUnitLong[units],
				relation: t.play.windRelation[wind.relation],
			})
		: "";
	const isLast = holeIndex >= holeCount - 1;
	return (
		<View style={[styles.topBar, { top }]} pointerEvents="box-none">
			{offline ? null : (
				<View style={styles.button}>
					<HudButton
						symbol={{ ios: "xmark", android: "close" }}
						label={t.play.close}
						onPress={() => {
							router.back();
							onClosed?.();
						}}
					/>
				</View>
			)}
			<HudGlass
				capsule={false}
				cornerRadius={hudLayout.barHeight / 2}
				style={[styles.switcher, { height }]}
			>
				<View style={[styles.switcherRow, { height: titleHeight }]}>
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
						accessibilityLabel={
							fmt(t.play.holeTitleLabel, {
								n: holeNumber,
								par: par.par,
							}) + windLabel
						}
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
						<View style={styles.titleLine}>
							<AppText
								variant="caption"
								numberOfLines={1}
								adjustsFontSizeToFit
								maxFontSizeMultiplier={hudTextCap.subtitle}
								style={[hudStyles.onHudMuted, styles.meta]}
							>
								{meta?.lengthMeters
									? fmt(t.play.holeMetaLength, {
											...par,
											length: distanceValue(meta.lengthMeters, units),
											units,
										})
									: fmt(t.play.holeMeta, par)}
							</AppText>
							{wind ? (
								<View style={styles.wind} testID="hole-wind">
									<SymbolView
										name={{ ios: "location.north.fill", android: "navigation" }}
										size={10}
										tintColor={course.hudTextMuted}
										style={{
											transform: [{ rotate: `${wind.rotateDegrees}deg` }],
										}}
									/>
									<AppText
										variant="caption"
										numberOfLines={1}
										maxFontSizeMultiplier={hudTextCap.subtitle}
										style={hudStyles.onHudMuted}
									>
										{fmt(t.play.windSpeed, {
											speed: wind.speed,
											unit: windUnit,
										})}
									</AppText>
								</View>
							) : null}
						</View>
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
				</View>
			</HudGlass>
			<View style={styles.button}>
				<HudMenuButton
					symbol={{ ios: "list.number", android: "format_list_numbered" }}
					hasNote={note?.exists}
					label={
						note?.exists
							? `${t.play.roundMenu}. ${t.play.note.label}`
							: t.play.roundMenu
					}
					actions={
						offline
							? [...noteActions, ...phone]
							: [
									...noteActions,
									{
										id: "scorecard",
										title: t.play.scorecard,
										image: "list.number",
										onPress: () => router.push("/scorecard"),
									},
									...(onInvite
										? [
												{
													id: "invite",
													title: t.invite.title,
													image: "person.badge.plus" as const,
													onPress: onInvite,
												},
											]
										: []),
									...(onShareLive
										? [
												{
													id: "share-live",
													title: t.liveShare.menu,
													image: "dot.radiowaves.left.and.right" as const,
													onPress: onShareLive,
												},
											]
										: []),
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
			{/* Last, so it is read after the menu; it lies on the title. */}
			{notice ? (
				<PlayNoticeLine
					notice={notice}
					style={[
						styles.notice,
						offline && styles.noticeWithoutClose,
						{ top: titleHeight - 2, bottom: 2 },
					]}
				/>
			) : null}
		</View>
	);
}

const BUTTON_GAP = spacing.sm;
/** Where the title starts, from the bar's edge. */
const BESIDE_BUTTON = hudLayout.button + BUTTON_GAP;

const styles = StyleSheet.create({
	topBar: {
		position: "absolute",
		left: hudLayout.gutter,
		right: hudLayout.gutter,
		flexDirection: "row",
		// The title grows downward; the buttons stay level with its first lines.
		alignItems: "flex-start",
		gap: BUTTON_GAP,
	},
	button: { marginTop: (hudLayout.barHeight - hudLayout.button) / 2 },
	switcher: { flex: 1 },
	switcherRow: { flexDirection: "row", alignItems: "center" },
	notice: {
		position: "absolute",
		left: BESIDE_BUTTON,
		right: BESIDE_BUTTON,
	},
	noticeWithoutClose: { left: 0 },
	switcherText: {
		flex: 1,
		alignSelf: "stretch",
		alignItems: "center",
		justifyContent: "center",
	},
	pressed: { opacity: 0.7 },
	titleLine: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
	meta: { flexShrink: 1 },
	wind: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 0 },
	title: { fontWeight: "700" },
	chevron: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
	chevronGlyph: { ...typeRamp.title, color: course.hudText },
	disabled: { opacity: 0.3 },
});
