/**
 * A grouped section whose content is not a list of rows: a chart, a form
 * control, a card of numbers. It draws the same header, footer, corners and
 * insets as `InsetList`, so a screen that mixes the two reads as one list.
 * Rows still go in `InsetList`.
 */
import type { ReactNode } from "react";
import { Platform, StyleSheet, View, type ViewStyle } from "react-native";
import {
	metrics,
	radius,
	SECTION_FOOTER_INK,
	SECTION_HEADER_INK,
	spacing,
	type Tokens,
	useThemedStyles,
} from "../theme";
import { AppText } from "./text";

/**
 * The section header `InsetList` draws. iOS: the SwiftUI inset-grouped header
 * (sentence case, subheadline semibold), so it sits level with a `List` header
 * beside it. Android: the RN list's uppercase footnote. Both in
 * `SECTION_HEADER_INK`, not `secondaryLabel` (3.3:1 on light `bg`).
 */
export function InsetSectionHeader({ title }: { title: string }) {
	const styles = useThemedStyles(createStyles);
	const ios = Platform.OS === "ios";
	return (
		<AppText
			variant={ios ? "secondary" : "footnote"}
			accessibilityRole="header"
			style={[styles.header, ios && styles.headerIos]}
		>
			{ios ? title : title.toUpperCase()}
		</AppText>
	);
}

export function InsetSection({
	header,
	footer,
	padded = true,
	children,
}: {
	header?: string;
	footer?: string;
	/** `false` lets the content run to the card's edge (it pads itself). */
	padded?: boolean;
	children: ReactNode;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.list}>
			{header ? <InsetSectionHeader title={header} /> : null}
			<View style={[styles.group, padded && styles.padded]}>{children}</View>
			{footer ? (
				<AppText variant="footnote" style={styles.footer}>
					{footer}
				</AppText>
			) : null}
		</View>
	);
}

/** The grouped card on its own, for a caller that lays out its header. */
export const insetGroup: ViewStyle = {
	borderRadius: radius.contentCard,
	borderCurve: "continuous",
	overflow: "hidden",
};

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		list: { gap: spacing.sm },
		header: {
			letterSpacing: 0.4,
			paddingHorizontal: metrics.formGutter,
			color: colors[SECTION_HEADER_INK],
		},
		headerIos: { letterSpacing: 0, fontWeight: "600" },
		footer: {
			paddingHorizontal: metrics.formGutter,
			color: colors[SECTION_FOOTER_INK],
		},
		group: { ...insetGroup, backgroundColor: colors.surface },
		padded: { padding: metrics.formGutter },
	});
