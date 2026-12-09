import { StyleSheet, View } from "react-native";
import { useAnnounceChange } from "../../../feedback/announce";
import { spacing } from "../../../theme";
import { AppText } from "../../../ui/text";
import { HudGlass } from "../hud/hud-glass";
import { hudStyles, hudTextCap } from "../hud/hud-styles";

/** Where the game stands; announced when it changes. */
export function PlayGameCapsule({ text }: { text: string }) {
	useAnnounceChange(text);
	return (
		<View pointerEvents="none">
			<HudGlass style={styles.capsule}>
				<AppText
					variant="label"
					role="status"
					accessibilityLiveRegion="polite"
					numberOfLines={1}
					maxFontSizeMultiplier={hudTextCap.chip}
					style={hudStyles.onHud}
				>
					{text}
				</AppText>
			</HudGlass>
		</View>
	);
}

const styles = StyleSheet.create({
	capsule: {
		minHeight: 32,
		justifyContent: "center",
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.xs,
	},
});
