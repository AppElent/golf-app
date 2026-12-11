import { StyleSheet } from "react-native";
import { course } from "../../../theme";

export const hudTextShadow = {
	textShadowColor: course.distanceShadow,
	textShadowOffset: { width: 0, height: 1 },
	textShadowRadius: 4,
};

export const hudStyles = StyleSheet.create({
	onHud: { color: course.hudText, ...hudTextShadow },
	onHudMuted: { color: course.hudTextMuted },
	pressed: { opacity: 0.7 },
});

/**
 * How far the HUD's text grows with Dynamic Type (`maxFontSizeMultiplier`):
 * it scales, then stops, so the map stays usable.
 */
export const hudTextCap = {
	title: 20 / 17,
	subtitle: 15 / 12,
	leg: 21 / 17,
	pill: 20 / 17,
	chip: 16 / 13,
	/** The widest shot number, "10", still fits its circle on the map. */
	shot: 11 / 10,
} as const;
