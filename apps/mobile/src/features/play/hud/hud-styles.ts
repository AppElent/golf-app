import { StyleSheet } from "react-native";
import { course, spacing } from "../../../theme";

export const hudTextShadow = {
	textShadowColor: course.distanceShadow,
	textShadowOffset: { width: 0, height: 1 },
	textShadowRadius: 4,
};

export const hudStyles = StyleSheet.create({
	onHud: { color: course.hudText, ...hudTextShadow },
	onHudMuted: { color: course.hudTextMuted },
	pressed: { opacity: 0.7 },
	tray: { position: "absolute", left: spacing.md, right: spacing.md },
});

/**
 * How far the HUD's text grows with Dynamic Type (`maxFontSizeMultiplier`):
 * it scales, then stops, so the map stays usable.
 */
export const hudTextCap = {
	railLabel: 14 / 11,
	railNumber: 26 / 22,
	railNumberBig: 32 / 28,
	carry: 15 / 12,
	title: 20 / 17,
	subtitle: 15 / 12,
	leg: 21 / 17,
	pill: 20 / 17,
	reset: 18 / 15,
	chip: 16 / 13,
} as const;
