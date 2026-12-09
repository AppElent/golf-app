import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import { course, radius, spacing } from "../../../theme";
import { AppText } from "../../../ui/text";
import { HudButton } from "../hud/hud-button";
import { HudGlass } from "../hud/hud-glass";
import { hudLayout } from "../hud/hud-layout";
import { hudTextCap } from "../hud/hud-styles";

export function PlayBottomBar({
	bottom,
	holeIndex,
	holeNumber,
	hasAnchors,
	greenView,
	onToggleGreenView,
	marking,
	onMarkShot,
	onBackToCurrent,
	offline = false,
}: {
	bottom: number;
	holeIndex: number;
	holeNumber: string | number;
	hasAnchors: boolean;
	greenView: boolean;
	onToggleGreenView: () => void;
	marking: boolean;
	onMarkShot: () => void;
	/** Set while previewing another hole: scoring waits, this goes back. */
	onBackToCurrent: { hole: string | number; onPress: () => void } | null;
	/** Display only: scoring and marking wait for a connection. */
	offline?: boolean;
}) {
	const { t } = useI18n();
	const router = useRouter();
	const action = onBackToCurrent
		? {
				label: fmt(t.play.backToHole, { n: onBackToCurrent.hole }),
				onPress: onBackToCurrent.onPress,
			}
		: offline
			? null
			: {
					label: fmt(t.play.scoreHole, { n: holeNumber }),
					onPress: () =>
						router.push({
							pathname: "/score",
							params: { hole: String(holeIndex) },
						}),
				};
	return (
		<View style={[styles.bottomBar, { bottom }]} pointerEvents="box-none">
			{hasAnchors ? (
				<HudButton
					symbol={{ ios: "flag.fill", android: "flag" }}
					label={t.play.greenView}
					active={greenView}
					onPress={onToggleGreenView}
				/>
			) : null}
			{action ? (
				<Pressable
					testID="play-action"
					accessibilityRole="button"
					accessibilityLabel={action.label}
					onPress={action.onPress}
					style={({ pressed }) => [
						styles.pill,
						styles.score,
						pressed && { opacity: 0.85 },
					]}
				>
					<AppText
						variant="row"
						numberOfLines={1}
						adjustsFontSizeToFit
						maxFontSizeMultiplier={hudTextCap.pill}
						style={styles.scoreLabel}
					>
						{action.label}
					</AppText>
				</Pressable>
			) : (
				<HudGlass style={styles.pill}>
					<AppText
						variant="body"
						numberOfLines={1}
						adjustsFontSizeToFit
						maxFontSizeMultiplier={hudTextCap.pill}
						style={styles.offlineLabel}
					>
						{t.play.offlineScoring}
					</AppText>
				</HudGlass>
			)}
			{offline ? null : (
				<HudButton
					symbol={{ ios: "mappin.and.ellipse", android: "add_location" }}
					label={t.play.markShot}
					onPress={onMarkShot}
					disabled={!hasAnchors || marking}
				/>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	bottomBar: {
		position: "absolute",
		left: hudLayout.gutter,
		right: hudLayout.gutter,
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.sm,
	},
	pill: {
		flex: 1,
		height: hudLayout.barHeight,
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: spacing.md,
	},
	score: { borderRadius: radius.pill, backgroundColor: course.target },
	scoreLabel: { color: course.onTarget, fontWeight: "700" },
	offlineLabel: { color: course.hudTextMuted, fontWeight: "600" },
});
