import type { ReactNode } from "react";
import {
	InputAccessoryView,
	Platform,
	Pressable,
	StyleSheet,
	View,
} from "react-native";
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
import { Modal } from "../../../ui/modal";
import { AppText } from "../../../ui/text";

/** The iOS keyboard accessory shared by a sheet's number fields. */
export const ACCESSORY_ID = "scorecard-fields";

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
	/** The ‹ › / Next bar: on iOS above the keyboard, on Android under the form. */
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
				<FormScreen
					nativeSheet={ios}
					header={
						<View collapsable={false} style={styles.bar}>
							<View style={styles.barSide} />
							<View style={styles.title}>{title}</View>
							<View style={[styles.barSide, styles.barEnd]}>
								<TextAction label={t.courses.cardDone} onPress={onClose} />
							</View>
						</View>
					}
				>
					{children}
				</FormScreen>
				{!ios && accessory ? (
					<View style={[styles.androidBar, { paddingBottom: insets.bottom }]}>
						{accessory}
					</View>
				) : null}
			</View>
			{ios && accessory ? (
				<InputAccessoryView nativeID={ACCESSORY_ID}>
					<View style={styles.iosBar}>{accessory}</View>
				</InputAccessoryView>
			) : null}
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
		barSide: { flex: 1 },
		barEnd: { alignItems: "flex-end" },
		title: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.sm,
			flexShrink: 1,
		},
		iosBar: {
			backgroundColor: colors.surface,
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.border,
		},
		androidBar: {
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
			width: metrics.hitTarget,
			height: metrics.hitTarget,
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
