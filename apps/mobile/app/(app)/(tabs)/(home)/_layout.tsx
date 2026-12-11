import { Stack } from "expo-router";
import { useMemo } from "react";
import { useTokens } from "../../../../src/theme";
import { useLargeTitleOptions } from "../../../../src/ui/large-title-options";

export default function HomeStack() {
	const colors = useTokens();
	const options = useLargeTitleOptions();
	// Memoized: a new options object per render re-renders the header.
	const setupOptions = useMemo(
		() => ({
			headerLargeTitle: false,
			// Opaque: iOS lights up its own header once the content sits under it,
			// which half a point does after a larger text size and back.
			headerTransparent: false,
			headerStyle: { backgroundColor: colors.bg },
			headerShadowVisible: false,
		}),
		[colors.bg],
	);
	return (
		<Stack screenOptions={options}>
			<Stack.Screen name="setup/[courseId]" options={setupOptions} />
		</Stack>
	);
}
