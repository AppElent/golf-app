import { SymbolView } from "expo-symbols";
import {
	Children,
	createContext,
	type ReactNode,
	type Ref,
	useCallback,
	useContext,
	useRef,
} from "react";
import {
	Platform,
	Pressable,
	ScrollView,
	type ScrollViewInstance,
	StyleSheet,
	Switch,
	TextInput,
	type TextInputInstance,
	type TextInputProps,
	useWindowDimensions,
	View,
	type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fmt, useI18n } from "../i18n";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../theme";
import { PrimaryButton } from "./button";
import { KeyboardSpace } from "./keyboard-space";
import { Segmented } from "./segmented";
import type { SegmentedOption } from "./segmented.shared";
import { AppText } from "./text";
import { ACCESSIBILITY_FONT_SCALE, STACK_FONT_SCALE } from "./text-scale";

/**
 * Set by a FormScreen whose parent owns the keyboard: its fields call it on
 * focus so the scroll view can bring them into view, which UIKit only does
 * when the scroll view insets itself for the keyboard.
 */
const RevealFocused = createContext<(() => void) | null>(null);

function withReveal(
	reveal: (() => void) | null,
	onFocus: TextInputProps["onFocus"],
): TextInputProps["onFocus"] {
	if (!reveal) return onFocus;
	return (event) => {
		onFocus?.(event);
		reveal();
	};
}

type PrimaryAction = {
	label: string;
	onPress: () => void;
	loading?: boolean;
	disabled?: boolean;
};

/**
 * Owns the mechanics every long mobile form otherwise reimplements: keyboard
 * avoidance, safe-area footer, one scrolling content column and one primary
 * action. At the iOS accessibility text sizes that action scrolls as the last
 * item, because a fixed footer leaves the form too little room. Route-backed
 * screens use the navigator's header; a screen presented without one passes its
 * own as `header`, above the scrolling content.
 */
export function FormScreen({
	children,
	header,
	primaryAction,
	nativeSheet = false,
	avoidKeyboard = true,
	adjustKeyboardInsets = true,
}: {
	children: ReactNode;
	header?: ReactNode;
	primaryAction?: PrimaryAction;
	/** Keep the scroll view at the native sheet root so UIKit owns its gestures. */
	nativeSheet?: boolean;
	/**
	 * Keep the content above the keyboard. A screen with no inputs can
	 * turn this off: there is nothing for the keyboard to cover.
	 */
	avoidKeyboard?: boolean;
	/**
	 * In a native sheet, let the scroll view inset itself for the keyboard.
	 * Turn it off when a wrapper such as `KeyboardSpace` already owns the
	 * keyboard, so only one of them makes room. The form then keeps the
	 * focused field in view itself.
	 */
	adjustKeyboardInsets?: boolean;
}) {
	const styles = useThemedStyles(createStyles);
	const insets = useSafeAreaInsets();
	const { fontScale } = useWindowDimensions();
	const actionScrolls =
		Platform.OS === "ios" && fontScale >= ACCESSIBILITY_FONT_SCALE;
	const revealsFocused = nativeSheet && !adjustKeyboardInsets;
	const scrollRef = useRef<ScrollViewInstance>(null);
	const scrollY = useRef(0);
	const reveal = useCallback(() => {
		const scroll = scrollRef.current;
		const input = TextInput.State.currentlyFocusedInput();
		if (!scroll || !input) return;
		// Both in window coordinates, so only their difference matters.
		scroll.measureInWindow((_x, top, _w, height) => {
			input.measureInWindow((_ix, inputTop, _iw, inputHeight) => {
				const above = inputTop - top - spacing.md;
				const below = inputTop + inputHeight - (top + height) + spacing.md;
				const by = above < 0 ? above : Math.max(below, 0);
				if (by === 0) return;
				scroll.scrollTo({ y: Math.max(0, scrollY.current + by) });
			});
		});
	}, []);

	const action = primaryAction ? (
		<PrimaryButton
			label={primaryAction.label}
			onPress={primaryAction.onPress}
			loading={primaryAction.loading}
			disabled={primaryAction.disabled}
		/>
	) : null;
	const footer = actionScrolls ? null : action;
	const footerInset = Math.max(insets.bottom, spacing.sm);
	const content = (
		<>
			{header}
			<ScrollView
				ref={scrollRef}
				// The keyboard shrinks the view after the field took focus.
				onLayout={revealsFocused ? reveal : undefined}
				onScroll={
					revealsFocused
						? (event) => {
								scrollY.current = event.nativeEvent.contentOffset.y;
							}
						: undefined
				}
				scrollEventThrottle={revealsFocused ? 16 : undefined}
				style={nativeSheet ? styles.screen : undefined}
				automaticallyAdjustKeyboardInsets={nativeSheet && adjustKeyboardInsets}
				scrollToOverflowEnabled={nativeSheet}
				contentInsetAdjustmentBehavior="automatic"
				keyboardDismissMode="interactive"
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
				contentContainerStyle={styles.content}
			>
				<RevealFocused value={revealsFocused ? reveal : null}>
					{children}
				</RevealFocused>
				{actionScrolls ? action : null}
			</ScrollView>
			{footer ? (
				<View style={[styles.footer, { paddingBottom: footerInset }]}>
					{footer}
				</View>
			) : null}
		</>
	);
	if (nativeSheet) return content;
	return (
		<View style={styles.screen}>
			{avoidKeyboard ? (
				// Above the keyboard the button needs only its small gap.
				<KeyboardSpace coverable={footer ? footerInset - spacing.sm : 0}>
					{content}
				</KeyboardSpace>
			) : (
				content
			)}
		</View>
	);
}

/** A grouped mobile section with a title outside and row separators inside. */
export function FormSection({
	title,
	footer,
	children,
}: {
	title?: string;
	footer?: string;
	children: ReactNode;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.section}>
			{title ? <AppText variant="label">{title}</AppText> : null}
			<View style={styles.group}>
				{/* `toArray` drops empty children, which get no separator either. */}
				{Children.map(Children.toArray(children), (row, index) => (
					<>
						{index > 0 ? <View style={styles.separator} /> : null}
						{row}
					</>
				))}
			</View>
			{footer ? <AppText variant="caption">{footer}</AppText> : null}
		</View>
	);
}

/** A grouped surface for composed content that should not receive row dividers. */
export function GroupedSurface({
	children,
	style,
}: {
	children: ReactNode;
	style?: ViewStyle;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={[styles.group, styles.surfacePadding, style]}>{children}</View>
	);
}

export function FormTextField({
	ref,
	label,
	suffix,
	error,
	appearance = "inset",
	style,
	...props
}: TextInputProps & {
	/** React 19 plain prop, so a form can move focus to the next field. */
	ref?: Ref<TextInputInstance>;
	label: string;
	suffix?: string;
	error?: string;
	appearance?: "inset" | "plain";
}) {
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const reveal = useContext(RevealFocused);
	const feedback = error ? (
		<AppText selectable accessibilityRole="alert" style={styles.error}>
			{error}
		</AppText>
	) : null;
	const input = (
		<TextInput
			ref={ref}
			{...props}
			onFocus={withReveal(reveal, props.onFocus)}
			accessibilityLabel={props.accessibilityLabel ?? label}
			placeholderTextColor={colors.textFaint}
			style={[
				styles.textInput,
				suffix && styles.suffixedInput,
				appearance === "plain" && styles.plainInput,
				// Read-only (the account name above a new password): information,
				// not a field to fill in.
				props.editable === false && styles.readOnlyInput,
				style,
			]}
		/>
	);
	return (
		<View
			style={[styles.fieldRow, appearance === "plain" && styles.plainField]}
		>
			<AppText variant="label">{label}</AppText>
			{suffix ? (
				<>
					{feedback}
					<View
						style={[
							styles.withSuffix,
							error && { borderWidth: 1, borderColor: colors.danger },
						]}
					>
						{input}
						<AppText variant="caption">{suffix}</AppText>
					</View>
				</>
			) : (
				<>
					{input}
					{feedback}
				</>
			)}
		</View>
	);
}

/**
 * A mutually exclusive choice set presented as one grouped form row. On iOS the
 * label sits beside the choices, and above them from `STACK_FONT_SCALE`.
 */
export function FormSegmentedRow<Value extends string>({
	label,
	options,
	value,
	onChange,
}: {
	label?: string;
	options: readonly SegmentedOption<Value>[];
	value: Value;
	onChange: (next: Value) => void;
}) {
	const styles = useThemedStyles(createStyles);
	const { fontScale } = useWindowDimensions();
	const inline =
		!!label && Platform.OS === "ios" && fontScale < STACK_FONT_SCALE;
	return (
		<View
			// A new text size can swap the layout while the screen is open. Without a
			// remount the native row keeps part of its old widths.
			key={inline ? "beside" : "stacked"}
			style={inline ? styles.inlineRow : styles.segmentedRow}
		>
			{inline ? (
				// VoiceOver reads from the top down, then from the leading edge. The
				// label is one element as tall as the row. Otherwise the choices, which
				// are taller than its text and so start higher, are read first.
				<View
					accessible
					accessibilityRole="text"
					style={[styles.rowLabel, styles.fullHeightLabel]}
				>
					<AppText>{label}</AppText>
				</View>
			) : label ? (
				<AppText>{label}</AppText>
			) : null}
			<View style={inline && styles.inlineChoices}>
				<Segmented options={options} value={value} onChange={onChange} />
			</View>
		</View>
	);
}

/** On iOS a label and its control no longer fit side by side at large text. */
/**
 * From `STACK_FONT_SCALE` a row stacks its label over its value. Text fields
 * stack on Android too: a long label beside a field leaves it no room there.
 */
function useStackedRow(onAndroid = false) {
	const { fontScale } = useWindowDimensions();
	return (Platform.OS === "ios" || onAndroid) && fontScale >= STACK_FONT_SCALE;
}

/**
 * An on/off setting as one grouped form row: the label, then a native switch.
 * On iOS the switch sits under its label from `STACK_FONT_SCALE`. A soft hyphen
 * in the label lets iOS hyphenate a word wider than the row; it is never read out.
 */
export function FormSwitchRow({
	label,
	value,
	onValueChange,
	disabled,
}: {
	label: string;
	value: boolean;
	onValueChange: (next: boolean) => void;
	disabled?: boolean;
}) {
	const styles = useThemedStyles(createStyles);
	const stacked = useStackedRow();
	const spoken = label.replaceAll("\u00AD", "");
	return (
		<View style={stacked ? styles.stackedRow : styles.inlineRow}>
			<AppText
				accessibilityLabel={spoken}
				style={stacked ? undefined : styles.rowLabel}
			>
				{stacked ? label : spoken}
			</AppText>
			<Switch
				value={value}
				onValueChange={onValueChange}
				disabled={disabled}
				accessibilityLabel={spoken}
				// On iOS React Native's own style puts the switch at the top of the row.
				style={stacked ? undefined : styles.centredSwitch}
			/>
		</View>
	);
}

/**
 * A text field on one line with its label; the value sits at the trailing edge.
 * On iOS the field sits under its label from `STACK_FONT_SCALE`. The field is not
 * remounted when that changes, so it keeps the keyboard. `invalid` outlines the
 * row; its message is the form's to show (under the group). `unit` follows
 * the value, such as "m".
 */
export function FormInlineTextRow({
	ref,
	label,
	invalid = false,
	unit,
	...props
}: TextInputProps & {
	/** React 19 plain prop, so a form can move focus to this field. */
	ref?: Ref<TextInputInstance>;
	label: string;
	invalid?: boolean;
	unit?: string;
}) {
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const stacked = useStackedRow(true);
	const reveal = useContext(RevealFocused);
	return (
		<View
			style={[
				stacked ? styles.stackedField : styles.inlineRow,
				invalid && [styles.invalidRow, { borderColor: colors.danger }],
			]}
		>
			<AppText variant="row" style={styles.inlineLabel}>
				{label}
			</AppText>
			<View style={[styles.rowValue, !stacked && styles.inlineValue]}>
				<TextInput
					ref={ref}
					{...props}
					onFocus={withReveal(reveal, props.onFocus)}
					accessibilityLabel={props.accessibilityLabel ?? label}
					placeholderTextColor={colors.textFaint}
					style={[
						styles.rowInput,
						stacked && styles.rowInputFill,
						!stacked && styles.inlineInput,
						props.editable === false && { color: colors.textMuted },
					]}
				/>
				{unit ? <AppText variant="secondary">{unit}</AppText> : null}
			</View>
		</View>
	);
}

export function TextAction({
	label,
	onPress,
	destructive = false,
	disabled = false,
}: {
	label: string;
	onPress: () => void;
	destructive?: boolean;
	disabled?: boolean;
}) {
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	return (
		<Pressable
			onPress={onPress}
			disabled={disabled}
			accessibilityRole="button"
			accessibilityState={{ disabled }}
			style={({ pressed }) => [
				styles.textAction,
				pressed && !disabled && styles.pressedRow,
			]}
		>
			<AppText
				style={[
					styles.textActionLabel,
					destructive && { color: colors.danger },
					disabled && { color: colors.textMuted },
				]}
			>
				{label}
			</AppText>
		</Pressable>
	);
}

export function StepperField({
	label,
	value,
	min = 0,
	startAt = min,
	onChange,
}: {
	label: string;
	/** null: not entered yet, shown as "–"; the first tap lands on `startAt`. */
	value: number | null;
	min?: number;
	startAt?: number;
	onChange: (value: number) => void;
}) {
	const styles = useThemedStyles(createStyles);
	const { t } = useI18n();
	return (
		<View style={styles.stepperField}>
			<Pressable
				onPress={() => onChange(Math.max(min, (value ?? startAt) - 1))}
				accessibilityRole="button"
				accessibilityLabel={fmt(t.common.decrease, { label })}
				style={styles.stepperButton}
			>
				<AppText style={styles.stepperGlyph}>−</AppText>
			</Pressable>
			<View style={styles.stepperValue}>
				<AppText style={styles.tabularValue}>{value ?? "–"}</AppText>
				<AppText variant="caption">{label}</AppText>
			</View>
			<Pressable
				onPress={() => onChange(value === null ? startAt : value + 1)}
				accessibilityRole="button"
				accessibilityLabel={fmt(t.common.increase, { label })}
				style={styles.stepperButton}
			>
				<AppText style={styles.stepperGlyph}>＋</AppText>
			</Pressable>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		screen: { flex: 1, backgroundColor: colors.bg },
		content: {
			alignSelf: "center",
			width: "100%",
			maxWidth: 640,
			paddingHorizontal: metrics.screenGutter,
			paddingTop: spacing.sm,
			paddingBottom: spacing.xl,
			gap: metrics.sectionGap,
		},
		footer: {
			paddingTop: spacing.sm,
			paddingHorizontal: metrics.screenGutter,
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.border,
			backgroundColor: colors.bg,
		},
		section: { gap: spacing.sm },
		group: {
			backgroundColor: colors.surface,
			borderRadius: radius.lg,
			borderCurve: "continuous",
			overflow: "hidden",
		},
		surfacePadding: { padding: spacing.md },
		separator: {
			height: StyleSheet.hairlineWidth,
			marginLeft: spacing.md,
			backgroundColor: colors.borderStrong,
		},
		plainField: { paddingVertical: spacing.sm, gap: 0 },
		plainInput: {
			backgroundColor: "transparent",
			paddingHorizontal: 0,
			fontSize: 17,
		},
		fieldRow: { padding: spacing.md, gap: spacing.sm },
		segmentedRow: { padding: spacing.md },
		withSuffix: {
			flexDirection: "row",
			alignItems: "center",
			paddingRight: spacing.md,
			backgroundColor: colors.surface2,
			borderRadius: radius.md,
		},
		suffixedInput: { flex: 1 },
		textInput: {
			minHeight: metrics.fieldMinHeight,
			borderRadius: radius.md,
			borderCurve: "continuous",
			backgroundColor: colors.surface2,
			paddingHorizontal: spacing.md,
			color: colors.text,
			fontSize: 15,
		},
		readOnlyInput: { color: colors.textMuted, backgroundColor: "transparent" },
		error: { color: colors.danger },
		inlineRow: {
			minHeight: metrics.rowMinHeight,
			paddingHorizontal: spacing.md,
			paddingVertical: spacing.xs,
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.sm,
		},
		stackedRow: { padding: spacing.md, gap: spacing.sm },
		// Tight, so the player sheet opens with both of its values in view.
		stackedField: {
			paddingHorizontal: spacing.md,
			paddingVertical: spacing.sm,
		},
		rowLabel: { flex: 1, minWidth: 0 },
		centredSwitch: { alignSelf: "center" },
		fullHeightLabel: { alignSelf: "stretch", justifyContent: "center" },
		inlineChoices: { flex: 1.2 },
		inlineLabel: { fontWeight: "400" },
		rowInput: {
			minHeight: metrics.hitTarget,
			color: colors.text,
			fontSize: 17,
			fontVariant: ["tabular-nums"],
		},
		inlineInput: { flex: 1, textAlign: "right" },
		rowValue: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
		inlineValue: { flex: 1 },
		rowInputFill: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
		invalidRow: {
			borderWidth: 1.5,
			borderRadius: radius.lg,
			borderCurve: "continuous",
		},
		pressedRow: { backgroundColor: colors.surface2 },
		textAction: {
			minHeight: metrics.hitTarget,
			paddingHorizontal: spacing.md,
			alignItems: "center",
			justifyContent: "center",
			borderRadius: radius.md,
			borderCurve: "continuous",
		},
		textActionLabel: { color: colors.text, fontWeight: "700" },
		stepperField: {
			flex: 1,
			minWidth: 96,
			height: 48,
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
			borderRadius: radius.md,
			borderCurve: "continuous",
			backgroundColor: colors.surface2,
		},
		stepperButton: {
			width: 36,
			height: metrics.hitTarget,
			alignItems: "center",
			justifyContent: "center",
		},
		stepperGlyph: { color: colors.textMuted, fontSize: 18, fontWeight: "800" },
		stepperValue: { alignItems: "center" },
		tabularValue: { fontWeight: "800", fontVariant: ["tabular-nums"] },
	});

/** A checkbox or radio choice inside a grouped form section. */
export function FormChoiceRow({
	label,
	selected,
	onPress,
	leading,
	secondary,
	role = "checkbox",
}: {
	label: string;
	selected: boolean;
	onPress: () => void;
	leading?: ReactNode;
	secondary?: string;
	role?: "checkbox" | "radio";
}) {
	const colors = useTokens();
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole={role}
			accessibilityLabel={secondary ? `${label}, ${secondary}` : label}
			accessibilityState={{ checked: selected }}
			style={({ pressed }) => ({
				minHeight: 52,
				paddingHorizontal: spacing.md,
				paddingVertical: spacing.sm,
				flexDirection: "row",
				alignItems: "center",
				gap: spacing.sm,
				backgroundColor: pressed ? colors.surface2 : undefined,
			})}
		>
			{leading}
			<View style={{ flex: 1, gap: spacing.xs }}>
				<AppText variant="body">{label}</AppText>
				{secondary && <AppText variant="footnote">{secondary}</AppText>}
			</View>
			<View
				style={{
					width: 24,
					height: 24,
					borderRadius: 12,
					borderWidth: selected ? 0 : 1.5,
					borderColor: colors.textFaint,
					backgroundColor: selected ? colors.accentFill : undefined,
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				{selected ? (
					<AppText variant="label" style={{ color: colors.onAccent }}>
						✓
					</AppText>
				) : null}
			</View>
		</Pressable>
	);
}

export function FormSearchField({
	label,
	value,
	onChangeText,
}: {
	label: string;
	value: string;
	onChangeText: (text: string) => void;
}) {
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				paddingHorizontal: spacing.sm,
				gap: spacing.sm,
				minHeight: metrics.fieldMinHeight,
			}}
		>
			<SymbolView
				name={{ ios: "magnifyingglass", android: "search", web: "search" }}
				size={18}
				tintColor={colors.textMuted}
			/>
			<TextInput
				value={value}
				onChangeText={onChangeText}
				accessibilityLabel={label}
				placeholder={label}
				placeholderTextColor={colors.textFaint}
				style={[styles.textInput, { flex: 1 }]}
				autoCorrect={false}
				clearButtonMode="while-editing"
				returnKeyType="search"
			/>
		</View>
	);
}
