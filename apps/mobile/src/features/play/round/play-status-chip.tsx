import { SymbolView } from "expo-symbols";
import { StyleSheet, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import { course, spacing } from "../../../theme";
import { AppText } from "../../../ui/text";
import { HudGlass } from "../hud/hud-glass";
import { hudStyles, hudTextCap } from "../hud/hud-styles";
import type { PlayStatus } from "./play-model";

/** What the player should know about the numbers on screen. */
export function PlayStatusChip({ status }: { status: PlayStatus }) {
	const { t } = useI18n();
	const message =
		status.kind === "weak"
			? fmt(t.play.gpsWeak, { m: status.meters })
			: status.kind === "offline"
				? t.play.offlineBanner
				: t.play[status.kind];
	return (
		<View pointerEvents="none" testID={`status-${status.kind}`}>
			<HudGlass style={styles.chip}>
				<SymbolView
					name={{ ios: "info.circle", android: "info" }}
					size={14}
					tintColor={course.target}
				/>
				<AppText
					variant="label"
					role="status"
					accessibilityLiveRegion="polite"
					maxFontSizeMultiplier={hudTextCap.chip}
					style={[hudStyles.onHud, styles.text]}
				>
					{message}
				</AppText>
			</HudGlass>
		</View>
	);
}

const styles = StyleSheet.create({
	chip: {
		minHeight: 32,
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		paddingHorizontal: 14,
		paddingVertical: spacing.xs,
	},
	text: { flexShrink: 1 },
});
