import { Pressable, StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { course, spacing } from "../../../theme";
import { AppText } from "../../../ui/text";
import { HudGlass } from "../hud/hud-glass";
import { hudLayout } from "../hud/hud-layout";
import { hudStyles, hudTextCap } from "../hud/hud-styles";

/** Always on screen in simulation mode: nothing here is the real round. */
export function PlaySimulationBanner({
	top,
	onExit,
}: {
	top: number;
	onExit: () => void;
}) {
	const { t } = useI18n();
	return (
		<View style={[styles.place, { top }]} pointerEvents="box-none">
			<HudGlass style={styles.banner}>
				<AppText
					variant="label"
					numberOfLines={1}
					maxFontSizeMultiplier={hudTextCap.chip}
					style={[hudStyles.onHud, styles.message]}
				>
					{t.play.simulationBanner}
				</AppText>
				<Pressable
					testID="simulation-exit"
					accessibilityRole="button"
					accessibilityLabel={t.play.simulationExitLabel}
					onPress={onExit}
					hitSlop={4}
					style={({ pressed }) => [styles.exit, pressed && hudStyles.pressed]}
				>
					<AppText
						variant="label"
						maxFontSizeMultiplier={hudTextCap.chip}
						style={styles.exitLabel}
					>
						{t.play.simulationExit}
					</AppText>
				</Pressable>
			</HudGlass>
		</View>
	);
}

const styles = StyleSheet.create({
	place: {
		position: "absolute",
		left: hudLayout.gutter,
		right: hudLayout.gutter,
	},
	banner: {
		height: hudLayout.bannerHeight,
		flexDirection: "row",
		alignItems: "center",
		paddingLeft: 14,
		paddingRight: spacing.xs,
	},
	message: { flex: 1 },
	exit: {
		alignSelf: "stretch",
		justifyContent: "center",
		paddingHorizontal: spacing.sm,
	},
	exitLabel: { color: course.target, fontWeight: "700" },
});
