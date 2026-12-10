import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { course } from "../../../theme";
import { HudGlass } from "./hud-glass";
import { hudLayout } from "./hud-layout";

type Symbol = ComponentProps<typeof SymbolView>["name"];

export function HudButton({
	symbol,
	label,
	onPress,
	disabled,
	active,
	tint = course.hudText,
	testID,
}: {
	symbol: Symbol;
	label: string;
	onPress: () => void;
	disabled?: boolean;
	active?: boolean;
	/** The symbol's colour while not active. */
	tint?: string;
	testID?: string;
}) {
	const icon = (
		<SymbolView
			name={symbol}
			size={20}
			tintColor={active ? course.onTarget : tint}
		/>
	);
	return (
		<Pressable
			testID={testID}
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled, selected: active }}
			disabled={disabled}
			onPress={onPress}
			hitSlop={6}
			style={({ pressed }) => [
				styles.hit,
				(pressed || disabled) && { opacity: disabled ? 0.35 : 0.7 },
			]}
		>
			{active ? (
				<View style={[styles.button, styles.active]}>{icon}</View>
			) : (
				<HudGlass style={styles.button}>{icon}</HudGlass>
			)}
		</Pressable>
	);
}

const SIZE = hudLayout.button;
const styles = StyleSheet.create({
	hit: { borderRadius: SIZE / 2 },
	button: {
		width: SIZE,
		height: SIZE,
		alignItems: "center",
		justifyContent: "center",
	},
	active: { borderRadius: SIZE / 2, backgroundColor: course.target },
});
