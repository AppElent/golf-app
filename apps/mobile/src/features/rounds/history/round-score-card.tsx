import { StyleSheet, useWindowDimensions, View } from "react-native";
import { fmt, plural, useI18n } from "../../../i18n";
import { radius, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { AppText } from "../../../ui/text";
import { STACK_FONT_SCALE } from "../../../ui/text-scale";
import type { RoundTile, ScoreFigures } from "./round-detail-model";

const STAT_COLUMNS = 3;
/** The figures already lead at the default size: they need little of the growth. */
const FIGURE_FONT_SCALE = 1.3;

const spoken = ({ label, value, sub }: RoundTile) =>
	[label, value, sub].filter(Boolean).join(", ");

/** The two figures that lead a round's detail, with its other stats under them. */
export function RoundScoreCard({ figures, partial, stats }: ScoreFigures) {
	const { t, locale } = useI18n();
	const styles = useThemedStyles(createStyles);
	const stacked = useWindowDimensions().fontScale >= STACK_FONT_SCALE;
	const rows = Array.from(
		{ length: Math.ceil(stats.length / STAT_COLUMNS) },
		(_, row) => stats.slice(row * STAT_COLUMNS, (row + 1) * STAT_COLUMNS),
	);

	return (
		<View style={styles.card}>
			<View style={styles.lead}>
				<View style={stacked ? styles.figuresStacked : styles.figures}>
					{figures.map((figure) => (
						<View
							// A new view when the layout switches: React Native keeps the
							// size Yoga cached along the old direction, and `flex: 1`
							// would reuse it as the column's width (APP-1554).
							key={`${figure.label}-${stacked ? "row" : "column"}`}
							accessible
							accessibilityLabel={spoken(figure)}
							style={stacked ? styles.cell : [styles.cell, styles.column]}
						>
							<View style={styles.figure}>
								<AppText
									variant="quantity"
									numberOfLines={1}
									adjustsFontSizeToFit
									maxFontSizeMultiplier={FIGURE_FONT_SCALE}
									style={[styles.tabular, styles.shrink]}
								>
									{figure.value}
								</AppText>
								{figure.sub ? (
									<AppText
										variant="titleSm"
										maxFontSizeMultiplier={FIGURE_FONT_SCALE}
										style={[styles.tabular, styles.muted]}
									>
										{figure.sub}
									</AppText>
								) : null}
							</View>
							<AppText variant="secondary">{figure.label}</AppText>
						</View>
					))}
				</View>
				{partial ? (
					<AppText variant="footnote">
						{[
							fmt(t.rounds.partial, { n: partial.scored, m: partial.holes }),
							partial.pickedUp > 0
								? plural(locale, partial.pickedUp, t.rounds.pickedUp)
								: null,
						]
							.filter(Boolean)
							.join(" · ")}
					</AppText>
				) : null}
			</View>
			{stats.length === 0 ? null : stacked ? (
				<View style={[styles.stats, styles.statsStacked]}>
					{stats.map((stat) => (
						<View
							key={stat.label}
							accessible
							accessibilityLabel={spoken(stat)}
							style={styles.statLine}
						>
							<AppText variant="secondary">{stat.label}</AppText>
							<View style={styles.statLineValue}>
								<StatValue stat={stat} />
							</View>
						</View>
					))}
				</View>
			) : (
				<View style={styles.stats}>
					{rows.map((row) => (
						<View key={row[0].label} style={styles.statRow}>
							{Array.from({ length: STAT_COLUMNS }, (_, i) => {
								const stat = row[i];
								// An empty column keeps the last row in line with the first.
								if (!stat)
									// biome-ignore lint/suspicious/noArrayIndexKey: an empty column
									return <View key={i} style={styles.column} />;
								return (
									<View
										key={stat.label}
										accessible
										accessibilityLabel={spoken(stat)}
										style={styles.column}
									>
										<StatValue stat={stat} />
										<AppText variant="footnote">{stat.label}</AppText>
									</View>
								);
							})}
						</View>
					))}
				</View>
			)}
		</View>
	);
}

function StatValue({ stat: { value, sub } }: { stat: RoundTile }) {
	const styles = useThemedStyles(createStyles);
	return (
		<AppText variant="heading" style={styles.tabular}>
			{value}
			{sub ? <AppText variant="footnote">{` ${sub}`}</AppText> : null}
		</AppText>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		card: {
			gap: spacing.md,
			padding: spacing.md,
			backgroundColor: colors.surface,
			borderRadius: radius.contentCard,
			borderCurve: "continuous",
		},
		lead: { gap: spacing.sm },
		// Bottom-aligned: a figure that had to shrink keeps its label on the line.
		figures: { flexDirection: "row", alignItems: "flex-end", gap: spacing.md },
		figuresStacked: { gap: spacing.md },
		column: { flex: 1 },
		cell: { gap: 2 },
		figure: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
		stats: {
			gap: 14,
			paddingTop: 14,
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.separator,
		},
		statsStacked: { gap: 10 },
		statRow: { flexDirection: "row", gap: 12 },
		// The value wraps under its label rather than breaking "Differential".
		statLine: {
			flexDirection: "row",
			flexWrap: "wrap",
			alignItems: "baseline",
			columnGap: 12,
		},
		statLineValue: { marginLeft: "auto" },
		shrink: { flexShrink: 1 },
		tabular: { fontVariant: ["tabular-nums"] },
		muted: { color: colors.textMuted },
	});
