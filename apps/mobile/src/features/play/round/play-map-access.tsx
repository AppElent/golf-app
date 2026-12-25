import type { Units } from "@fairway/core/format";
import type { AccessibilityActionEvent } from "react-native";
import { StyleSheet, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import type { AimLegs } from "../hole/hole-canvas-props";

const STEP_M = 10;

/**
 * The map for VoiceOver: one adjustable element that says where the ring is and
 * steps it along the hole. The drawing itself is hidden from it.
 */
export function PlayMapAccess({
	top,
	bottom,
	left,
	legs,
	units,
	onStep,
}: {
	top: number;
	bottom: number;
	/** Beside the rail. */
	left: number;
	legs: AimLegs;
	units: Units;
	/** Toward the green, or back from it when negative. */
	onStep: (meters: number) => void;
}) {
	const { t } = useI18n();
	const unitsLong = t.play.unitsLong[units];
	const onAction = ({ nativeEvent }: AccessibilityActionEvent) => {
		if (nativeEvent.actionName === "increment") onStep(STEP_M);
		if (nativeEvent.actionName === "decrement") onStep(-STEP_M);
	};
	return (
		<View
			testID="map-target"
			accessible
			accessibilityRole="adjustable"
			accessibilityLabel={t.play.mapTargetLabel}
			// The value, not the label: VoiceOver speaks it after every step.
			accessibilityValue={{
				text: fmt(t.play.mapTargetValue, {
					d1: legs.toTarget,
					unitsLong,
					club:
						(legs.playsLike
							? fmt(t.play.playsLikeSpoken, { d: legs.playsLike, unitsLong })
							: "") + (legs.club ? `, ${legs.club}` : ""),
					rest: legs.toGreen
						? fmt(t.play.mapTargetThen, { d2: legs.toGreen, unitsLong })
						: "",
				}),
			}}
			accessibilityHint={t.play.mapTargetHint}
			accessibilityActions={[
				{ name: "increment" },
				{ name: "decrement" },
				// Handled, so a double tap does not become a tap in the middle.
				{ name: "activate" },
			]}
			onAccessibilityAction={onAction}
			pointerEvents="none"
			style={[styles.map, { top, bottom, left }]}
		/>
	);
}

const styles = StyleSheet.create({
	map: { position: "absolute", right: 0 },
});
