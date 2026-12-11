import { useEffect, useState } from "react";
import {
	Dimensions,
	Keyboard,
	LayoutAnimation,
	StyleSheet,
	View,
} from "react-native";
import type { KeyboardSpaceProps } from "./keyboard-space.shared";

/**
 * Keeps its children above the keyboard. It has to reach the bottom of the
 * screen, as a pushed screen and an iPhone sheet do: the space is how far the
 * keyboard comes up from there.
 *
 * Not React Native's `KeyboardAvoidingView`, which needs the distance to the
 * top of the screen. Inside a modal `measureInWindow` leaves out the gap above
 * the sheet, and the sheet gets its final height only after the keyboard event,
 * when `KeyboardAvoidingView` no longer reads a new offset (APP-1550).
 */
export function KeyboardSpace({ children, coverable = 0 }: KeyboardSpaceProps) {
	const [space, setSpace] = useState(0);

	useEffect(() => {
		let current = 0;
		const moveTo = (next: number, duration: number) => {
			// A repeated event would leave its animation for an unrelated layout.
			if (next === current) return;
			current = next;
			if (duration > 0) {
				LayoutAnimation.configureNext({
					duration,
					update: { duration, type: LayoutAnimation.Types.keyboard },
				});
			}
			setSpace(next);
		};
		const subscriptions = [
			Keyboard.addListener(
				"keyboardWillShow",
				({ duration, endCoordinates: { height, screenY } }) => {
					// Less than its height when a part is off the screen, as with a
					// hardware keyboard.
					const visible = Dimensions.get("window").height - screenY;
					moveTo(Math.max(0, Math.min(height, visible)), duration);
				},
			),
			Keyboard.addListener("keyboardWillHide", ({ duration }) =>
				moveTo(0, duration),
			),
		];
		return () => {
			for (const subscription of subscriptions) subscription.remove();
		};
	}, []);

	return (
		<View
			style={[styles.fill, { paddingBottom: Math.max(0, space - coverable) }]}
		>
			{children}
		</View>
	);
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
