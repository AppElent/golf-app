import type { ReactNode } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import { course, radius } from "../../../theme";

export interface HudGlassProps {
	children: ReactNode;
	style?: StyleProp<ViewStyle>;
	capsule?: boolean;
	/** Of the corners when it is not a capsule. */
	cornerRadius?: number;
}

export function HudGlassFallback({
	children,
	style,
	capsule = true,
	cornerRadius = radius.cardLg,
}: HudGlassProps) {
	return (
		<View
			style={[
				{
					backgroundColor: course.hudFill,
					borderRadius: capsule ? radius.pill : cornerRadius,
					borderCurve: "continuous",
				},
				style,
			]}
		>
			{children}
		</View>
	);
}
