import type { TrendPoint } from "@fairway/core/leak";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import {
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { AppText } from "../../../ui/text";
import { chartMax } from "./leak-model";

const CHART_HEIGHT = 120;
/** A round with a rate of zero still shows it was counted. */
const MIN_BAR = 2;
const DASHES = 40;
/** The dot row under the bars (dot + gap): lines start above it. */
const DOT_ROW = 5 + 5;

/**
 * A category's rate per round, oldest left: best rounds in the accent with a
 * dot under them, a solid line at the window's average and a dashed one at
 * the best rounds' rate. A round that did not record the category shows "–".
 */
export function LeakChart({
	points,
	average,
	baseline,
	label,
}: {
	points: readonly TrendPoint[];
	average: number;
	baseline: number;
	/** Spoken for the whole chart, which is one image to a screen reader. */
	label: string;
}) {
	const { t, numbers } = useI18n();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const max = chartMax(points, [average, baseline]);
	const y = (value: number) => (value / max) * CHART_HEIGHT;

	return (
		<View style={styles.card}>
			<View accessible accessibilityRole="image" accessibilityLabel={label}>
				<View style={styles.chart}>
					{points.map((point) => (
						<View key={point.roundId} style={styles.column}>
							<View style={styles.slot}>
								{point.rate === null ? (
									<AppText variant="caption" style={styles.missing}>
										–
									</AppText>
								) : (
									<View
										style={[
											styles.bar,
											{
												height: Math.max(MIN_BAR, y(point.rate)),
												backgroundColor: point.best
													? colors.accentFill
													: colors.chartOther,
											},
										]}
									/>
								)}
							</View>
							<View
								style={[
									styles.dot,
									point.best && { backgroundColor: colors.accentFill },
								]}
							/>
						</View>
					))}
					<View
						pointerEvents="none"
						style={[
							styles.line,
							{ bottom: y(average) + DOT_ROW, backgroundColor: colors.danger },
						]}
					/>
					<View
						pointerEvents="none"
						style={[styles.dashes, { bottom: y(baseline) + DOT_ROW }]}
					>
						{Array.from({ length: DASHES }, (_, i) => (
							<View
								// biome-ignore lint/suspicious/noArrayIndexKey: identical dashes
								key={i}
								style={[styles.dash, { backgroundColor: colors.accent }]}
							/>
						))}
					</View>
				</View>
				<View style={styles.axis}>
					<AppText variant="caption">
						{fmt(t.leak.axisStart, { n: points.length })}
					</AppText>
					<AppText variant="caption">{t.leak.axisEnd}</AppText>
				</View>
			</View>
			<View
				style={styles.legend}
				accessibilityElementsHidden
				importantForAccessibility="no-hide-descendants"
			>
				<Legend
					swatch={
						<View
							style={[styles.swatch, { backgroundColor: colors.accentFill }]}
						/>
					}
					text={t.leak.legendBest}
				/>
				<Legend
					swatch={
						<View
							style={[styles.swatch, { backgroundColor: colors.chartOther }]}
						/>
					}
					text={t.leak.legendOther}
				/>
				<Legend
					swatch={
						<View style={[styles.stroke, { backgroundColor: colors.danger }]} />
					}
					text={fmt(t.leak.legendAverage, { x: numbers.decimal(average) })}
				/>
				<Legend
					swatch={
						<View style={styles.strokeDashed}>
							{[0, 1, 2].map((i) => (
								<View
									key={i}
									style={[styles.dashSmall, { backgroundColor: colors.accent }]}
								/>
							))}
						</View>
					}
					text={fmt(t.leak.legendBaseline, { x: numbers.decimal(baseline) })}
				/>
			</View>
		</View>
	);
}

function Legend({ swatch, text }: { swatch: ReactNode; text: string }) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.legendItem}>
			{swatch}
			<AppText variant="footnote">{text}</AppText>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		card: {
			padding: spacing.md,
			gap: spacing.md,
			borderRadius: radius.contentCard,
			backgroundColor: colors.surface,
		},
		chart: {
			flexDirection: "row",
			alignItems: "flex-end",
			gap: spacing.xs,
			height: CHART_HEIGHT + DOT_ROW,
		},
		column: { flex: 1, alignItems: "center", gap: 5 },
		slot: {
			height: CHART_HEIGHT,
			width: "100%",
			justifyContent: "flex-end",
			alignItems: "center",
		},
		bar: {
			width: "100%",
			borderTopLeftRadius: 3,
			borderTopRightRadius: 3,
		},
		missing: { lineHeight: 14 },
		dot: { width: 5, height: 5, borderRadius: 3 },
		line: { position: "absolute", left: 0, right: 0, height: 2 },
		dashes: {
			position: "absolute",
			left: 0,
			right: 0,
			height: 2,
			flexDirection: "row",
			justifyContent: "space-between",
			overflow: "hidden",
		},
		dash: { width: 5, height: 2 },
		axis: {
			flexDirection: "row",
			justifyContent: "space-between",
			marginTop: spacing.xs,
		},
		legend: {
			flexDirection: "row",
			flexWrap: "wrap",
			columnGap: 14,
			rowGap: 6,
		},
		legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
		swatch: { width: 14, height: 10, borderRadius: 2 },
		stroke: { width: 16, height: 2 },
		strokeDashed: { width: 16, flexDirection: "row", gap: 2 },
		dashSmall: { width: 4, height: 2 },
	});
