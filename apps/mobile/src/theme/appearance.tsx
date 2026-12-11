import {
	createContext,
	type ReactNode,
	use,
	useCallback,
	useLayoutEffect,
	useMemo,
	useState,
} from "react";
import { Appearance, useColorScheme, useWindowDimensions } from "react-native";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../prefs/local-preference";
import { darkColors, lightColors, type Tokens } from "./tokens";

export type AppearancePreference = "system" | "light" | "dark";
type ColorScheme = "light" | "dark";

function readAppearance(): AppearancePreference {
	const saved = readPreference(PREFERENCE_KEYS.appearance);
	return saved === "light" || saved === "dark" ? saved : "system";
}

type AppearanceValue = {
	preference: AppearancePreference;
	scheme: ColorScheme;
	colors: Tokens;
	setPreference: (next: AppearancePreference) => boolean;
};

const AppearanceContext = createContext<AppearanceValue | null>(null);

/** Apart from the palette, so a new text size reaches only the text. */
const FontScaleContext = createContext<number>(1);

function overrideNativeScheme(preference: AppearancePreference) {
	Appearance.setColorScheme(
		preference === "system" ? "unspecified" : preference,
	);
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
	const [preference, setStoredPreference] = useState(readAppearance);
	const nativeScheme = useColorScheme();
	const { fontScale } = useWindowDimensions();
	const scheme =
		preference === "system"
			? nativeScheme === "dark"
				? "dark"
				: "light"
			: preference;

	useLayoutEffect(() => {
		overrideNativeScheme(preference);
	}, [preference]);

	const setPreference = useCallback((next: AppearancePreference) => {
		// Reset the native override before rendering System. RN reads the device
		// preference synchronously when its override becomes unspecified.
		overrideNativeScheme(next);
		const persisted = writePreference(PREFERENCE_KEYS.appearance, next);
		setStoredPreference(next);
		return persisted;
	}, []);

	const value = useMemo(
		() => ({
			preference,
			scheme,
			colors: scheme === "dark" ? darkColors : lightColors,
			setPreference,
		}),
		[preference, scheme, setPreference],
	);

	return (
		<AppearanceContext value={value}>
			<FontScaleContext value={fontScale}>{children}</FontScaleContext>
		</AppearanceContext>
	);
}

export function useAppearance(): AppearanceValue {
	const value = use(AppearanceContext);
	if (!value)
		throw new Error("useAppearance must be used within AppearanceProvider");
	return value;
}

export function useTokens(): Tokens {
	return useAppearance().colors;
}

/**
 * The system text size, for `AppText`: one listener for all text. Layouts that
 * depend on the text size read `useWindowDimensions` themselves.
 */
export function useFontScale(): number {
	return use(FontScaleContext);
}

/** Cache each stylesheet until the semantic palette changes. */
export function useThemedStyles<T>(createStyles: (colors: Tokens) => T): T {
	const colors = useTokens();
	return useMemo(() => createStyles(colors), [createStyles, colors]);
}
