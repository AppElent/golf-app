import { distanceValue, holeLabel, type Units } from "@fairway/core/format";
import type { HoleAverage } from "@fairway/core/stats";
import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import {
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { AppText } from "../../../ui/text";
import { averageValues, holeRowLabel, type ListHole } from "./hole-list-model";

/** Between the columns, so "100%" stays clear of its neighbour. */
export const COLUMN_GAP = 4;

/** Four columns beside the name, or one line under it. */
export function useHoleListColumns() {
	const { width, fontScale } = useWindowDimensions();
	return { columnWidth: width <= 375 ? 36 : 40, inline: fontScale > 1.2 };
}

export function HoleListRow({
	hasNote,
	hole,
	average,
	hasAverages,
	current,
	first,
	units,
	thumbnail,
	onPress,
}: {
	hasNote?: boolean;
	hole: ListHole;
	average: HoleAverage | undefined;
	/** Some hole of the list has averages, so this row keeps their place. */
	hasAverages: boolean;
	/** The hole in play. */
	current: boolean;
	/** First of its card: no line above. */
	first: boolean;
	units: Units;
	thumbnail: ReactNode;
	onPress: () => void;
}) {
	const { t, numbers } = useI18n();
	const copy = t.play.holeList;
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const { columnWidth, inline } = useHoleListColumns();
	const values = average && averageValues(average, numbers.decimal);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={
				holeRowLabel({
					hole,
					average,
					current,
					units,
					decimal: numbers.decimal,
					t,
				}) + (hasNote ? ` ${t.play.note.label}.` : "")
			}
			onPress={onPress}
			style={({ pressed }) => [
				styles.row,
				!first && styles.separated,
				current && styles.current,
				pressed && styles.pressed,
			]}
		>
			{thumbnail}
			<View style={styles.text}>
				<View style={styles.name}>
					<AppText variant="control">
						{fmt(t.play.hole, { n: holeLabel(hole.ref) })}
					</AppText>
					{hasNote ? (
						<SymbolView
							name={{ ios: "note.text", android: "description" }}
							size={16}
							tintColor={colors.accent}
						/>
					) : null}
					{current ? (
						<View style={styles.badge}>
							<AppText variant="railLabel" style={styles.badgeText}>
								{copy.now}
							</AppText>
						</View>
					) : null}
				</View>
				<AppText variant="footnote" style={styles.meta}>
					{hole.lengthMeters
						? fmt(copy.parLength, {
								par: hole.par,
								length: distanceValue(hole.lengthMeters, units),
								units,
							})
						: fmt(t.play.holePar, { par: hole.par })}
				</AppText>
				<AppText variant="footnote" style={styles.meta}>
					{fmt(copy.strokeIndex, { si: hole.strokeIndex })}
				</AppText>
				{inline && values ? (
					<AppText variant="label" style={styles.inline}>
						{[
							`${copy.avg} ${values.strokes}`,
							`${copy.fw} ${values.fir}`,
							`${copy.gir} ${values.gir}`,
							`${copy.putts} ${values.putts}`,
						].join(" · ")}
					</AppText>
				) : null}
			</View>
			{!inline && values ? (
				<View style={styles.columns}>
					{(["strokes", "fir", "gir", "putts"] as const).map((stat) => (
						<AppText
							key={stat}
							variant={stat === "strokes" ? "row" : "body"}
							numberOfLines={1}
							// "100%" is as wide as its column.
							adjustsFontSizeToFit
							style={[
								stat === "strokes" ? styles.average : styles.stat,
								{ width: columnWidth },
							]}
						>
							{values[stat]}
						</AppText>
					))}
				</View>
			) : null}
			{hasAverages ? null : (
				<SymbolView
					name={{ ios: "chevron.right", android: "chevron_right" }}
					size={16}
					tintColor={colors.textMuted}
				/>
			)}
		</Pressable>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		row: {
			flexDirection: "row",
			alignItems: "center",
			gap: 12,
			minHeight: 76,
			paddingVertical: spacing.sm,
			paddingHorizontal: 12,
		},
		separated: {
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.separator,
		},
		current: { backgroundColor: colors.accentDim },
		pressed: { backgroundColor: colors.surface2 },
		text: { flex: 1 },
		name: {
			flexDirection: "row",
			flexWrap: "wrap",
			alignItems: "center",
			columnGap: 6,
		},
		badge: {
			paddingHorizontal: 7,
			paddingVertical: 1,
			borderRadius: radius.md,
			backgroundColor: colors.accentInk,
		},
		badgeText: { fontWeight: "700", color: colors.onAccent },
		meta: { fontWeight: "500", fontVariant: ["tabular-nums"] },
		inline: {
			marginTop: spacing.xs,
			color: colors.text,
			fontVariant: ["tabular-nums"],
		},
		columns: {
			flexDirection: "row",
			alignItems: "baseline",
			gap: COLUMN_GAP,
		},
		average: {
			textAlign: "right",
			fontWeight: "700",
			fontVariant: ["tabular-nums"],
		},
		stat: {
			textAlign: "right",
			fontWeight: "600",
			fontVariant: ["tabular-nums"],
		},
	});
