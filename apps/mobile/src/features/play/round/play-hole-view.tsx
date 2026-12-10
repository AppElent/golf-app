import { SymbolView } from "expo-symbols";
import { StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { course, spacing } from "../../../theme";
import { AppText } from "../../../ui/text";
import { HoleCanvas } from "../hole/hole-canvas";
import type { HoleCanvasProps } from "../hole/hole-canvas-props";
import { hudLayout } from "../hud/hud-layout";
import { hudStyles } from "../hud/hud-styles";

export function PlayHoleView({
	creditBottom,
	...props
}: HoleCanvasProps & { creditBottom: number }) {
	const { t } = useI18n();
	return (
		<>
			<HoleCanvas {...props} />
			<AppText
				variant="caption"
				// Larger, it runs under the bottom bar; Apple's legal link does not
				// scale either.
				allowFontScaling={false}
				pointerEvents="none"
				style={[hudStyles.onHud, styles.credit, { bottom: creditBottom }]}
			>
				{t.play.osmCredit}
			</AppText>
		</>
	);
}

/** The hole has no geometry: scoring still works. */
export function PlayNoMap({ top }: { top: number }) {
	const { t } = useI18n();
	return (
		<View style={[styles.noMap, { paddingTop: top }]}>
			<SymbolView
				name={{ ios: "map", android: "map" }}
				size={40}
				tintColor={course.hudTextMuted}
			/>
			<AppText variant="row" style={[hudStyles.onHud, styles.noMapTitle]}>
				{t.play.noMap}
			</AppText>
			<AppText
				variant="footnote"
				style={[hudStyles.onHudMuted, styles.noMapHint]}
			>
				{t.play.noMapHint}
			</AppText>
		</View>
	);
}

const styles = StyleSheet.create({
	// The hole layouts come from OpenStreetMap; its licence requires the credit.
	credit: {
		position: "absolute",
		alignSelf: "center",
		lineHeight: hudLayout.credit,
		opacity: 0.85,
	},
	noMap: {
		flex: 1,
		alignItems: "center",
		gap: spacing.xs,
		padding: spacing.lg,
	},
	noMapTitle: { fontWeight: "700", textAlign: "center" },
	noMapHint: { textAlign: "center" },
});
