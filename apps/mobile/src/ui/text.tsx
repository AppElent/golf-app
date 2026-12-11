/** How screens set a font size: they pass a `variant` from the type ramp. */
import { Platform, Text, type TextProps } from "react-native";
import { type as typeRamp, useFontScale, useTokens } from "../theme";

type Variant = keyof typeof typeRamp;
type Props = TextProps & { variant?: Variant };

/** Variants whose ink is the secondary colour; everything else is primary. */
const MUTED: ReadonlySet<Variant> = new Set<Variant>([
	"label",
	"caption",
	"secondary",
	"footnote",
]);

/**
 * On iOS a new system text size draws the text again, through its `key`.
 *
 * React Native should measure text again by itself. It marks the text dirty and
 * passes that up to the root, but stops at the first node that is already dirty.
 * react-native-screens sets the size of its screen on every clone, which marks
 * the screen dirty and not the nodes above it. So the update stops at the
 * screen, the root reuses its old layout and the text keeps its old size until
 * React changes something else on that screen. New text is always measured.
 *
 * The key is on the text only: a field keeps its value and the keyboard, and a
 * list its scroll position.
 */
export function AppText({ variant = "body", style, ...rest }: Props) {
	const tokens = useTokens();
	const fontScale = useFontScale();
	const color = MUTED.has(variant) ? tokens.textMuted : tokens.text;
	return (
		<Text
			key={Platform.OS === "ios" ? fontScale : undefined}
			style={[typeRamp[variant], { color }, style]}
			{...rest}
		/>
	);
}
