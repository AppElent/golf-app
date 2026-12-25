import { SymbolView } from "expo-symbols";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { course } from "../../../theme";
import { AppText } from "../../../ui/text";
import { hudStyles, hudTextCap } from "../hud/hud-styles";
import type { PlayNotice } from "./play-notice";

const SYMBOLS = {
	waiting: { ios: "icloud.slash", android: "cloud_off" },
	sending: { ios: "arrow.triangle.2.circlepath", android: "sync" },
	synced: { ios: "checkmark.icloud", android: "cloud_done" },
} as const;
const INFO = { ios: "info.circle", android: "info" } as const;

/** What the player should know about the numbers, or where the game stands. */
export function PlayNoticeLine({
	notice: { kind, text, spoken, sync },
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
					name={kind in SYMBOLS ? SYMBOLS[kind as keyof typeof SYMBOLS] : INFO}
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
			{sync ? (
				// The count stays whole; the GPS notice beside it shrinks first.
				// A cloud and a number keep both on one line at 375 pt, large
				// text included; VoiceOver hears the full sentence.
				<View testID={`notice-sync-${sync.kind}`} style={styles.sync}>
					<SymbolView
						name={SYMBOLS[sync.kind]}
						size={14}
						tintColor={course.target}
					/>
					<AppText
						variant="label"
						numberOfLines={1}
						maxFontSizeMultiplier={hudTextCap.chip}
						style={hudStyles.onHud}
					>
						{sync.holes}
					</AppText>
				</View>
			) : null}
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
	sync: {
		flexDirection: "row",
		alignItems: "center",
		gap: 3,
		flexShrink: 0,
		marginLeft: 4,
	},
});
