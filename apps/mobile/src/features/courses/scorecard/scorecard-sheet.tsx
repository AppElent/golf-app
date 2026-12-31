import { type ReactNode, useCallback, useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReduceMotion } from "../../../feedback/reduce-motion";
import { useI18n } from "../../../i18n";
import {
	metrics,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { FormScreen, TextAction } from "../../../ui/form";
import { KeyboardSpace } from "../../../ui/keyboard-space";
import { Modal } from "../../../ui/modal";
import { AppText } from "../../../ui/text";

/**
 * A tee or hole sheet over the card editor (boards b6, b8): a local form
 * sheet with Done only. Done, a swipe and Android Back all close it and keep
 * what was typed, which is already in the editor's draft.
 */
export function ScorecardSheet({
	title,
	onClose,
	onShow,
	accessory,
	children,
	testID,
}: {
	title: ReactNode;
	onClose: () => void;
	onShow?: () => void;
	/** The ‹ › / Next bar under the form; on iOS kept above the keyboard. */
	accessory?: ReactNode;
	children: ReactNode;
	testID?: string;
}) {
	const { t } = useI18n();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const insets = useSafeAreaInsets();
	const reduce = useReduceMotion();
	const ios = Platform.OS === "ios";
	const body = (
		<>
			<FormScreen
				nativeSheet={ios}
				// KeyboardSpace below owns the keyboard on iOS.
				adjustKeyboardInsets={false}
				header={
					<View collapsable={false} style={styles.bar}>
						{/* An unseen twin of Done keeps the title centred. */}
						<View
							style={[styles.barSide, styles.twin]}
							accessibilityElementsHidden
							importantForAccessibility="no-hide-descendants"
							pointerEvents="none"
						>
							<TextAction label={t.courses.cardDone} onPress={() => {}} />
						</View>
						<View style={styles.title}>{title}</View>
						<View style={[styles.barSide, styles.barEnd]}>
							<TextAction label={t.courses.cardDone} onPress={onClose} />
						</View>
					</View>
				}
			>
				{children}
			</FormScreen>
			{accessory ? (
				<View style={[styles.fieldBar, { paddingBottom: insets.bottom }]}>
					{accessory}
				</View>
			) : null}
		</>
	);
	return (
		<Modal
			testID={testID}
			visible
			presentationStyle="pageSheet"
			allowSwipeDismissal
			animationType={reduce ? "none" : "slide"}
			onRequestClose={onClose}
			onDismiss={ios ? undefined : onClose}
			onShow={onShow}
		>
			<View
				style={[
					styles.sheet,
					{
						backgroundColor: colors.bg,
						paddingTop: ios ? spacing.md : insets.top,
					},
				]}
			>
				{ios ? (
					<KeyboardSpace coverable={insets.bottom}>{body}</KeyboardSpace>
				) : (
					body
				)}
			</View>
		</Modal>
	);
}

/** ‹ › between fields and Next (b8, b9). */
export function FieldAccessory({
	onPrevious,
	onNextField,
	next,
	onNext,
}: {
	onPrevious?: () => void;
	onNextField?: () => void;
	next: string;
	onNext: () => void;
}) {
	const { t } = useI18n();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const arrow = (glyph: string, label: string, onPress?: () => void) => (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled: !onPress }}
			disabled={!onPress}
			onPress={onPress}
			hitSlop={6}
			style={styles.arrow}
		>
			<AppText
				variant="title"
				style={{ color: onPress ? colors.accent : colors.textFaint }}
			>
				{glyph}
			</AppText>
		</Pressable>
	);
	return (
		<View style={styles.accessory}>
			{arrow("‹", t.courses.cardPrevious, onPrevious)}
			{arrow("›", t.courses.cardNextField, onNextField)}
			<View style={styles.flex} />
			<Pressable
				accessibilityRole="button"
				onPress={onNext}
				hitSlop={6}
				style={styles.next}
			>
				<AppText variant="control" style={{ color: colors.accent }}>
					{next}
				</AppText>
			</Pressable>
		</View>
	);
}

/** A tee's colour: a 14 pt dot with an edge, so white shows on white. */
export function TeeDot({ color }: { color: string }) {
	const colors = useTokens();
	return (
		<View
			style={[
				dotStyles.dot,
				{ backgroundColor: color, borderColor: colors.borderStrong },
			]}
		/>
	);
}

const dotStyles = StyleSheet.create({
	dot: {
		width: 14,
		height: 14,
		borderRadius: 7,
		borderWidth: StyleSheet.hairlineWidth * 2,
	},
});

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		sheet: { flex: 1 },
		bar: {
			flexDirection: "row",
			alignItems: "center",
			paddingHorizontal: spacing.md,
			paddingBottom: spacing.sm,
		},
		barSide: { flexGrow: 1, flexShrink: 0, flexBasis: "auto" },
		// Gives way first when the title and Done need the room.
		twin: { opacity: 0, flexShrink: 100, minWidth: 0, overflow: "hidden" },
		barEnd: { alignItems: "flex-end" },
		title: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.sm,
			flexShrink: 1,
		},
		fieldBar: {
			backgroundColor: colors.surface,
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.border,
		},
		accessory: {
			flexDirection: "row",
			alignItems: "center",
			minHeight: metrics.hitTarget,
			paddingHorizontal: spacing.sm,
		},
		arrow: {
			minWidth: metrics.hitTarget,
			minHeight: metrics.hitTarget,
			alignItems: "center",
			justifyContent: "center",
		},
		next: {
			minHeight: metrics.hitTarget,
			justifyContent: "center",
			paddingHorizontal: spacing.md,
		},
		flex: { flex: 1 },
	});

/**
 * The field errors a sheet shows (APP-2369). An error already there when the
 * sheet opened shows at once: Done or Save left it behind, and the editor
 * counts it. A field the golfer is filling in shows its error only once
 * left, so typing a course rating doesn't mark Slope before it's reached.
 * Once shown, an error goes as soon as the value is valid.
 */
export function useShownErrors(byField: ReadonlyMap<string, string>) {
	const [shown, setShown] = useState(() => new Set(byField.keys()));
	const reveal = useCallback((keys: Iterable<string>) => {
		setShown((prev) => {
			const add = [...keys].filter((k) => !prev.has(k));
			return add.length > 0 ? new Set([...prev, ...add]) : prev;
		});
	}, []);
	const visible = useMemo(
		() =>
			new Map([...byField].filter(([k]) => shown.has(k))) as ReadonlyMap<
				string,
				string
			>,
		[byField, shown],
	);
	return { visible, reveal };
}
