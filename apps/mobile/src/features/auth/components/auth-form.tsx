/**
 * `AuthInput` takes `ref` as a plain prop (React 19), so a screen can move
 * focus from one field to the next on "return".
 */
import {
	createContext,
	type ReactNode,
	type Ref,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
} from "react";
import {
	Image,
	Keyboard,
	Pressable,
	ScrollView,
	type ScrollViewInstance,
	StyleSheet,
	TextInput,
	type TextInputInstance,
	type TextInputProps,
	View,
	type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
	radius,
	spacing,
	type Tokens,
	type as typeRamp,
	useAppearance,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { PrimaryButton } from "../../../ui/button";
import { Screen } from "../../../ui/screen";
import { AppText } from "../../../ui/text";

/** The Fairway lockup from `docs/brand`: emerald wordmark, mint in dark mode. */
const LOGO = {
	light: require("../../../../assets/images/fairway-logo.png"),
	dark: require("../../../../assets/images/fairway-logo-dark.png"),
};
/** The lockup's own proportions (1200 × 320). */
const LOGO_RATIO = 1200 / 320;
const LOGO_HEIGHT = 56;

/** Clear space kept above the keyboard, and between the field and the top. */
const KEYBOARD_MARGIN = spacing.md;
/** Moving focus while the keyboard is up can still resize it; let it settle. */
const KEYBOARD_SETTLE_MS = 250;

/** How the fields and the main button tell the screen what to keep in view. */
type Reveal = {
	focus: (input: TextInputInstance | null) => void;
	blur: (input: TextInputInstance | null) => void;
	submit: Ref<ViewInstance>;
	submitMoved: () => void;
};
const RevealContext = createContext<Reveal | null>(null);

export function AuthScreen({
	title,
	subtitle,
	footer,
	children,
}: {
	/** Left out where the logo's wordmark already says it (sign-in). */
	title?: string;
	subtitle?: string;
	footer?: ReactNode;
	children: ReactNode;
}) {
	const styles = useThemedStyles(createStyles);
	const { scheme } = useAppearance();
	const scroll = useRef<ScrollViewInstance>(null);
	const offset = useRef(0);
	const focused = useRef<TextInputInstance | null>(null);
	const submit = useRef<ViewInstance | null>(null);
	const links = useRef<ViewInstance | null>(null);
	const settling = useRef<ReturnType<typeof setTimeout>>(undefined);
	const top = useSafeAreaInsets().top + KEYBOARD_MARGIN;
	// `automaticallyAdjustKeyboardInsets` scrolls a focused field only until its
	// bottom edge meets the keyboard, which can leave the main button and the
	// links under it behind the keyboard or its "Go" bar. Scroll the rest of the
	// way until the button is clear too, but never so far that the field leaves
	// the top of the screen. The links count only when they fit as well.
	const place = useCallback(() => {
		const keyboardTop = Keyboard.metrics()?.screenY;
		const input = focused.current;
		if (keyboardTop === undefined || !input) return;
		/** How far a view sits behind the keyboard; a view that is absent does not. */
		const measureHidden = (
			view: ViewInstance | null,
			done: (distance: number) => void,
		) => {
			if (!view) return done(0);
			view.measureInWindow((_x, y, _width, height) =>
				done(y + height + KEYBOARD_MARGIN - keyboardTop),
			);
		};
		input.measureInWindow((_x, y, _width, height) => {
			const field = y + height + KEYBOARD_MARGIN - keyboardTop;
			const room = y - top;
			measureHidden(submit.current, (button) =>
				measureHidden(links.current, (footer) => {
					const all = Math.max(button, footer);
					const rest = all <= room ? all : Math.min(button, room);
					const distance = Math.max(field, rest);
					if (distance > 0)
						scroll.current?.scrollTo({ y: offset.current + distance });
				}),
			);
		});
	}, [top]);
	useEffect(() => {
		const subscription = Keyboard.addListener("keyboardDidShow", place);
		return () => {
			subscription.remove();
			clearTimeout(settling.current);
		};
	}, [place]);
	const reveal = useMemo<Reveal>(
		() => ({
			focus: (input) => {
				focused.current = input;
				clearTimeout(settling.current);
				// With the keyboard still closed, `keyboardDidShow` follows.
				if (Keyboard.isVisible())
					settling.current = setTimeout(place, KEYBOARD_SETTLE_MS);
			},
			blur: (input) => {
				if (focused.current === input) focused.current = null;
			},
			submit,
			// A message above the button pushes it down.
			submitMoved: place,
		}),
		[place],
	);
	return (
		<Screen>
			{/* Scrolls so the links under the form stay reachable above the
			    keyboard; dragging the form down dismisses it. */}
			<ScrollView
				ref={scroll}
				onScroll={(event) => {
					offset.current = event.nativeEvent.contentOffset.y;
				}}
				scrollEventThrottle={16}
				contentContainerStyle={styles.root}
				keyboardShouldPersistTaps="handled"
				keyboardDismissMode="interactive"
				automaticallyAdjustKeyboardInsets
				showsVerticalScrollIndicator={false}
			>
				<View style={styles.brand}>
					<Image
						testID="auth-logo"
						source={LOGO[scheme]}
						style={styles.logo}
						resizeMode="contain"
						accessibilityRole={title ? "image" : "header"}
						accessibilityLabel="Fairway"
						accessible
					/>
					{title ? (
						<AppText variant="display" accessibilityRole="header">
							{title}
						</AppText>
					) : null}
					{subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
				</View>
				<RevealContext value={reveal}>{children}</RevealContext>
				{footer ? (
					<View
						ref={links}
						testID="auth-links"
						// A message or a taller button pushes the links down.
						onLayout={place}
						collapsable={false}
						style={styles.footer}
					>
						{footer}
					</View>
				) : null}
			</ScrollView>
		</Screen>
	);
}

export function AuthInput({
	ref,
	...rest
}: TextInputProps & { ref?: Ref<TextInputInstance> }) {
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const reveal = useContext(RevealContext);
	const own = useRef<TextInputInstance | null>(null);
	return (
		<TextInput
			ref={(node) => {
				own.current = node;
				if (typeof ref === "function") ref(node);
				else if (ref) ref.current = node;
			}}
			// A read-only field (the account name above a new password) reads
			// as information, not as something to fill in.
			style={[styles.input, rest.editable === false && styles.readOnly]}
			placeholderTextColor={colors.textFaint}
			accessibilityLabel={rest.accessibilityLabel ?? rest.placeholder}
			{...rest}
			onFocus={(event) => {
				rest.onFocus?.(event);
				reveal?.focus(own.current);
			}}
			onBlur={(event) => {
				rest.onBlur?.(event);
				reveal?.blur(own.current);
			}}
		/>
	);
}

export function AuthMessage({
	message,
	tone = "danger",
}: {
	message: string | null;
	tone?: "danger" | "muted";
}) {
	const colors = useTokens();
	if (!message) return null;
	return (
		<AppText
			variant="caption"
			accessibilityLiveRegion="polite"
			style={tone === "danger" ? { color: colors.danger } : undefined}
		>
			{message}
		</AppText>
	);
}

export function AuthSubmit({
	label,
	busy,
	disabled,
	onPress,
	testID,
}: {
	label: string;
	busy: boolean;
	disabled: boolean;
	onPress: () => void;
	testID?: string;
}) {
	const styles = useThemedStyles(createStyles);
	const reveal = useContext(RevealContext);
	return (
		<View
			ref={reveal?.submit}
			onLayout={reveal?.submitMoved}
			collapsable={false}
		>
			<PrimaryButton
				label={label}
				loading={busy}
				disabled={disabled}
				style={disabled && !busy && styles.disabled}
				onPress={onPress}
				testID={testID}
			/>
		</View>
	);
}

/** "No account? Create one" — the prompt is plain, only the label is pressable. */
export function AuthLink({
	prompt,
	label,
	onPress,
	disabled = false,
}: {
	prompt?: string;
	label: string;
	onPress: () => void;
	disabled?: boolean;
}) {
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.linkRow}>
			{prompt ? <AppText variant="caption">{prompt}</AppText> : null}
			<Pressable
				accessibilityRole="link"
				accessibilityState={{ disabled }}
				disabled={disabled}
				onPress={onPress}
				hitSlop={spacing.sm}
			>
				<AppText
					variant="caption"
					style={{ color: disabled ? colors.textMuted : colors.accent }}
				>
					{label}
				</AppText>
			</Pressable>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		root: {
			flexGrow: 1,
			justifyContent: "center",
			paddingHorizontal: spacing.lg,
			gap: spacing.sm,
		},
		brand: { gap: spacing.xs, marginBottom: spacing.lg },
		logo: {
			width: LOGO_HEIGHT * LOGO_RATIO,
			height: LOGO_HEIGHT,
			marginBottom: spacing.sm,
		},
		input: {
			borderWidth: 1,
			borderColor: colors.border,
			backgroundColor: colors.surface,
			borderRadius: radius.lg,
			paddingHorizontal: spacing.md,
			paddingVertical: 14,
			fontSize: typeRamp.control.fontSize,
			color: colors.text,
		},
		readOnly: { color: colors.textMuted, backgroundColor: colors.bg },
		disabled: { opacity: 0.5 },
		footer: { marginTop: spacing.md, alignItems: "center", gap: spacing.sm },
		linkRow: {
			flexDirection: "row",
			flexWrap: "wrap",
			justifyContent: "center",
			gap: spacing.xs,
		},
	});
