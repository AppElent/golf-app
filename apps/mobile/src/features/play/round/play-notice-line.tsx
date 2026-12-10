import { SymbolView } from "expo-symbols";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { course } from "../../../theme";
import { AppText } from "../../../ui/text";
import { hudStyles, hudTextCap } from "../hud/hud-styles";
import type { PlayNotice } from "./play-notice";

/** What the player should know about the numbers, or where the game stands. */
export function PlayNoticeLine({
	notice: { kind, text, spoken },
	style,
}: {
	notice: PlayNotice;
	style: StyleProp<ViewStyle>;
}) {
	const isStatus = kind !== "game";
	return (
		<View
			testID={`notice-${kind}`}
			accessible
			role="status"
			accessibilityLabel={spoken}
			accessibilityLiveRegion="polite"
			pointerEvents="none"
			style={[styles.line, style]}
		>
			{isStatus ? (
				<SymbolView
					name={{ ios: "info.circle", android: "info" }}
					size={14}
					tintColor={course.target}
				/>
			) : null}
			<AppText
				variant="label"
				numberOfLines={1}
				// A status always fits whole; a long standing ends in "…".
				adjustsFontSizeToFit
				minimumFontScale={isStatus ? 0.7 : 1 / hudTextCap.chip}
				maxFontSizeMultiplier={hudTextCap.chip}
				style={[hudStyles.onHud, styles.text]}
			>
				{text}
			</AppText>
		</View>
	);
}

const styles = StyleSheet.create({
	line: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 5,
		paddingHorizontal: 12,
	},
	text: { flexShrink: 1 },
});
