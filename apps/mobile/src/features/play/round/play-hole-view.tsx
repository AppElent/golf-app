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
	weatherCredit = false,
	...props
}: HoleCanvasProps & {
	creditBottom: number;
	/** Open-Meteo's data is on screen: its licence asks for the credit too. */
	weatherCredit?: boolean;
}) {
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
				{weatherCredit
					? `${t.play.osmCredit} · ${t.play.weatherCredit}`
					: t.play.osmCredit}
			</AppText>
		</>
	);
}

/** The hole has no geometry: scoring still works. A course typed in from a
 *  scorecard (APP-1251) has no map at all, and says so for the course. In a
 *  simulated round only the banner speaks about saving (APP-2368). */
export function PlayNoMap({
	top,
	scorecard = false,
	simulated = false,
}: {
	top: number;
	scorecard?: boolean;
	simulated?: boolean;
}) {
	const { t } = useI18n();
	return (
		<View style={[styles.noMap, { paddingTop: top }]}>
			<SymbolView
				name={{ ios: "map", android: "map" }}
				size={40}
				tintColor={course.hudTextMuted}
			/>
			<AppText variant="row" style={[hudStyles.onHud, styles.noMapTitle]}>
				{scorecard ? t.play.noMapCourse : t.play.noMap}
			</AppText>
			<AppText
				variant="footnote"
				style={[hudStyles.onHudMuted, styles.noMapHint]}
			>
				{scorecard
					? simulated
						? t.play.noMapCourseSimHint
						: t.play.noMapCourseHint
					: t.play.noMapHint}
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
