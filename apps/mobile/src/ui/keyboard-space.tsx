import { useRef, useState } from "react";
import {
	KeyboardAvoidingView,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import type { KeyboardSpaceProps } from "./keyboard-space.shared";

/** Keeps its children above the keyboard (iOS: `keyboard-space.ios.tsx`). */
export function KeyboardSpace({ children }: KeyboardSpaceProps) {
	// How far below the top of the window this starts. A navigator header that
	// pushes the content down counts; a transparent one the content slides under
	// does not, so it is measured instead of read from the header height.
	const frame = useRef<ViewInstance>(null);
	const [windowTop, setWindowTop] = useState(0);
	const measureTop = () =>
		frame.current?.measureInWindow((_x, y) => setWindowTop(y));

	return (
		<View ref={frame} onLayout={measureTop} style={styles.fill}>
			<KeyboardAvoidingView
				behavior="height"
				keyboardVerticalOffset={windowTop}
				style={styles.fill}
			>
				{children}
			</KeyboardAvoidingView>
		</View>
	);
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
