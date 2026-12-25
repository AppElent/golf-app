/** React Native drawing of the inset grouped list: Android and tests. */
import { SymbolView } from "expo-symbols";
import { Children, Fragment } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import {
	metrics,
	radius,
	SECTION_FOOTER_INK,
	spacing,
	useFontScale,
	useTokens,
} from "../theme";
import {
	type InsetListProps,
	type InsetRowProps,
	ROW_AVATAR,
	type RowLeading,
	rowSpokenLabel,
} from "./inset-list.shared";
import { type RowAccessibilityProps, SwipeableRow } from "./swipeable-row";
import { AppText } from "./text";
import { STACK_FONT_SCALE } from "./text-scale";

export function InsetList({ header, footer, children }: InsetListProps) {
	const tokens = useTokens();
	return (
		<View style={styles.list}>
			{header ? (
				<AppText variant="footnote" style={styles.header}>
					{header.toUpperCase()}
				</AppText>
			) : null}
			<View style={[styles.group, { backgroundColor: tokens.surface }]}>
				{Children.toArray(children).map((row, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: rows are positional; the list re-keys by content anyway
					<Fragment key={index}>
						{index > 0 ? (
							<View
								style={[
									styles.separator,
									{ backgroundColor: tokens.separator },
								]}
							/>
						) : null}
						{row}
					</Fragment>
				))}
			</View>
			{footer ? (
				<AppText
					variant="footnote"
					style={[styles.footer, { color: tokens[SECTION_FOOTER_INK] }]}
				>
					{footer}
				</AppText>
			) : null}
		</View>
	);
}

export function InsetRow({
	leading,
	title,
	secondary,
	value,
	trailing,
	chevron = false,
	external = false,
	accessibilityHint,
	accent = false,
	destructive = false,
	onPress,
	actions,
}: InsetRowProps) {
	const tokens = useTokens();

	const illustrated = leading && "illustration" in leading;
	const fontScale = useFontScale();
	const stacked = illustrated && fontScale >= STACK_FONT_SCALE;
	const valueText =
		!trailing && value ? (
			<AppText variant="secondary" style={styles.value}>
				{value}
			</AppText>
		) : null;
	const body = (accessibility?: RowAccessibilityProps) => (
		<View style={{ flexDirection: "row", alignItems: "center" }}>
			<Pressable
				onPress={onPress}
				disabled={!onPress && !accessibility}
				accessibilityRole={onPress ? "button" : undefined}
				accessibilityLabel={rowSpokenLabel({
					leading,
					title,
					secondary,
					value,
				})}
				accessibilityHint={accessibilityHint}
				{...accessibility}
				style={({ pressed }) => [
					styles.row,
					illustrated && { gap: 11 },
					{ flex: 1 },
					pressed && onPress ? { backgroundColor: tokens.surface2 } : null,
				]}
			>
				{leading ? <Leading leading={leading} /> : null}
				<View style={styles.text}>
					<AppText
						variant="row"
						numberOfLines={illustrated ? undefined : 2}
						style={
							destructive
								? { color: tokens.danger }
								: accent
									? { color: tokens.accent }
									: null
						}
					>
						{title}
					</AppText>
					{secondary ? (
						<AppText variant="footnote" numberOfLines={2}>
							{secondary}
						</AppText>
					) : null}
					{stacked ? valueText : null}
				</View>
				{!stacked ? valueText : null}
				{chevron || external ? (
					<AppText
						variant="row"
						style={[styles.chevron, { color: tokens.textFaint }]}
						accessibilityElementsHidden
						importantForAccessibility="no"
					>
						{external ? "↗" : "›"}
					</AppText>
				) : null}
			</Pressable>
			{trailing}
		</View>
	);

	if (!actions || actions.length === 0) return body();
	return (
		<SwipeableRow actions={actions} menuTitle={title} closeMenuLabel="Close">
			{body}
		</SwipeableRow>
	);
}

function Leading({ leading }: { leading: RowLeading }) {
	const tokens = useTokens();
	if ("illustration" in leading) return leading.illustration;
	const circle = "initial" in leading || leading.circle;
	const mark =
		"initial" in leading ? (
			<AppText variant="label" style={{ color: tokens.accentInk }}>
				{leading.initial}
			</AppText>
		) : (
			<SymbolView
				name={leading.symbol}
				size={circle ? 16 : 22}
				tintColor={tokens.accentInk}
				style={circle ? undefined : styles.symbol}
			/>
		);
	if (!circle) return mark;
	return (
		<View style={[styles.avatar, { backgroundColor: tokens.accentDim }]}>
			{mark}
		</View>
	);
}

const styles = StyleSheet.create({
	list: { gap: spacing.sm },
	header: {
		letterSpacing: 0.4,
		paddingHorizontal: metrics.formGutter,
	},
	footer: { paddingHorizontal: metrics.formGutter },
	group: {
		borderRadius: radius.contentCard,
		borderCurve: "continuous",
		overflow: "hidden",
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: 12,
		minHeight: metrics.rowMinHeight,
		paddingVertical: spacing.sm,
		paddingHorizontal: metrics.formGutter,
	},
	text: { flex: 1, minWidth: 0, gap: 1 },
	value: { fontVariant: ["tabular-nums"] },
	chevron: { fontWeight: "400" },
	avatar: {
		width: ROW_AVATAR,
		height: ROW_AVATAR,
		borderRadius: ROW_AVATAR / 2,
		alignItems: "center",
		justifyContent: "center",
	},
	symbol: { width: 28, height: 28 },
	separator: {
		height: StyleSheet.hairlineWidth,
		marginLeft: metrics.separatorInset,
	},
});
