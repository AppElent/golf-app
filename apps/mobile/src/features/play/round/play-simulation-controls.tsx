import { Pressable, StyleSheet, View } from "react-native";
import { useI18n } from "../../../i18n";
import { course } from "../../../theme";
import { AppText } from "../../../ui/text";
import { HudGlass } from "../hud/hud-glass";
import { hudLayout } from "../hud/hud-layout";
import { hudStyles, hudTextCap } from "../hud/hud-styles";

/** Set where the player stands: jump, walk, tap the map, or play the shot. */
export function PlaySimulationControls({
	bottom,
	hasNextTee,
	walking,
	moving,
	busy,
	onTee,
	onApproach,
	onGreen,
	onNextTee,
	onToggleMove,
	onToggleWalk,
	onHit,
}: {
	bottom: number;
	hasNextTee: boolean;
	walking: boolean;
	moving: boolean;
	busy: boolean;
	onTee: () => void;
	onApproach: () => void;
	onGreen: () => void;
	onNextTee: () => void;
	onToggleMove: () => void;
	onToggleWalk: () => void;
	onHit: () => void;
}) {
	const { t } = useI18n();
	return (
		<View style={[styles.panel, { bottom }]} pointerEvents="box-none">
			<HudGlass capsule={false} style={styles.glass}>
				<Control id="tee" label={t.play.simTee} onPress={onTee} />
				<Control
					id="approach"
					label={t.play.simApproach}
					onPress={onApproach}
				/>
				<Control id="green" label={t.play.simGreen} onPress={onGreen} />
				<Control
					id="next-tee"
					label={t.play.simNextTee}
					onPress={onNextTee}
					disabled={!hasNextTee}
				/>
				<Control
					id="move"
					label={t.play.simMove}
					onPress={onToggleMove}
					active={moving}
				/>
				<Control
					id="walk"
					label={walking ? t.play.simStop : t.play.simWalk}
					onPress={onToggleWalk}
					active={walking}
				/>
				<Control
					id="hit"
					label={t.play.simHit}
					onPress={onHit}
					disabled={busy}
				/>
			</HudGlass>
		</View>
	);
}

function Control({
	id,
	label,
	onPress,
	active,
	disabled,
}: {
	id: string;
	label: string;
	onPress: () => void;
	active?: boolean;
	disabled?: boolean;
}) {
	return (
		<Pressable
			testID={`sim-${id}`}
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled, selected: active }}
			disabled={disabled}
			onPress={onPress}
			hitSlop={CHIP_GAP / 2}
			style={({ pressed }) => [
				styles.control,
				active && styles.controlActive,
				(pressed || disabled) && { opacity: disabled ? 0.35 : 0.7 },
			]}
		>
			<AppText
				variant="label"
				numberOfLines={1}
				maxFontSizeMultiplier={hudTextCap.chip}
				style={active ? styles.controlTextActive : hudStyles.onHud}
			>
				{label}
			</AppText>
		</Pressable>
	);
}

const CHIP_GAP = 6;
const CHIP_HEIGHT = 36;
const styles = StyleSheet.create({
	panel: {
		position: "absolute",
		left: hudLayout.gutter,
		right: hudLayout.gutter,
	},
	glass: {
		flexDirection: "row",
		flexWrap: "wrap",
		justifyContent: "center",
		padding: 8,
		gap: CHIP_GAP,
	},
	control: {
		height: CHIP_HEIGHT,
		justifyContent: "center",
		paddingHorizontal: 12,
		borderRadius: CHIP_HEIGHT / 2,
		backgroundColor: course.hudChip,
	},
	controlActive: { backgroundColor: course.target },
	controlTextActive: { color: course.onTarget },
});
