/** One theme entry point. Import from `src/theme`, never from `tokens.ts`. */
export type { AppearancePreference } from "./appearance";
export {
	AppearanceProvider,
	useAppearance,
	useFontScale,
	useThemedStyles,
	useTokens,
} from "./appearance";
export type { Tokens } from "./tokens";
export {
	chrome,
	course,
	darkColors,
	metrics,
	radius,
	SECTION_FOOTER_INK,
	SECTION_HEADER_INK,
	spacing,
	type,
} from "./tokens";
