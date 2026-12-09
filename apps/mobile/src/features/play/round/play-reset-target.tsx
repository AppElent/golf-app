import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet } from "react-native";
import { haptics } from "../../../feedback/haptics";
import { useI18n } from "../../../i18n";
import { course } from "../../../theme";
import { AppText } from "../../../ui/text";
import { HudGlass } from "../hud/hud-glass";
import { hudStyles, hudTextCap } from "../hud/hud-styles";

/** Ring and camera back to where this view starts. */
export function PlayResetTarget({ onPress }: { onPress: () => void }) {
	const { t } = useI18n();
	return (
		<Pressable
			testID="target-reset"
			accessibilityRole="button"
			accessibilityLabel={t.play.targetReset}
			onPress={() => {
				haptics.selectionChanged();
				onPress();
			}}
			hitSlop={4}
			style={({ pressed }) => pressed && hudStyles.pressed}
		>
			<HudGlass style={styles.pill}>
				<SymbolView
					name={{ ios: "arrow.counterclockwise", android: "replay" }}
					size={18}
					tintColor={course.target}
				/>
				<AppText
					variant="body"
					numberOfLines={1}
					maxFontSizeMultiplier={hudTextCap.reset}
					style={[hudStyles.onHud, styles.text]}
				>
					{t.play.targetReset}
				</AppText>
			</HudGlass>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	pill: {
		height: 40,
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		paddingLeft: 12,
		paddingRight: 16,
	},
	text: { fontWeight: "600" },
});
