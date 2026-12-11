import {
	differentialTrend,
	MIN_DIFFERENTIALS,
	WHS_WINDOW,
	wouldBeFromHistory,
} from "@fairway/core/handicap";
import { useMemo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { fmt, plural, useI18n } from "../../../i18n";
import {
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { AppText } from "../../../ui/text";
import { STACK_FONT_SCALE } from "../../../ui/text-scale";
import { StepRing } from "./step-ring";
import { TrendChart, type TrendRound } from "./trend-chart";

/**
 * The would-be handicap with its trend, or how many rounds are still needed.
 * `rounds` are `TREND_ROUNDS` rows of `rounds.history`: the index looks at the
 * latest 20, as on Home, and the line at the ones before them too.
 */
export function HandicapCard({ rounds }: { rounds: readonly TrendRound[] }) {
	const { t, locale, numbers } = useI18n();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const { fontScale } = useWindowDimensions();
	const stacked = fontScale >= STACK_FONT_SCALE;
	const { index, counted } = wouldBeFromHistory(rounds.slice(0, WHS_WINDOW));
	const points = useMemo(() => differentialTrend(rounds), [rounds]);

	if (index === null) {
		return (
			<View
				testID="handicap-pending"
				style={[styles.card, styles.pending, stacked && styles.pendingStacked]}
			>
				<StepRing
					steps={MIN_DIFFERENTIALS}
					done={counted}
					color={colors.accent}
					track={colors.borderStrong}
					label={fmt(t.stats.wouldBeProgress, {
						count: counted,
						total: MIN_DIFFERENTIALS,
					})}
				/>
				{/* A new view when the layout switches: React Native keeps the size
				    Yoga cached along the old direction, and `flex: 1` would reuse the
				    height in the column as the width in the row (APP-1554). */}
				<View
					key={stacked ? "under" : "beside"}
					style={[styles.pendingText, !stacked && styles.pendingBeside]}
				>
					<AppText variant="label">{t.stats.wouldBe}</AppText>
					<AppText variant="row">
						{plural(
							locale,
							MIN_DIFFERENTIALS - counted,
							t.stats.wouldBeRemaining,
						)}
					</AppText>
				</View>
			</View>
		);
	}

	const adjustments: Partial<Record<number, string>> =
		t.stats.wouldBeAdjustment;
	return (
		<View style={[styles.card, styles.trend]}>
			<View style={styles.text}>
				<AppText variant="label">{t.stats.wouldBe}</AppText>
				<AppText
					variant="quantity"
					style={styles.value}
					// The largest text would break the number over two lines.
					numberOfLines={1}
					adjustsFontSizeToFit
				>
					{numbers.handicap(index)}
				</AppText>
				<AppText variant="footnote">
					{[fmt(t.stats.wouldBeHint, { count: counted }), adjustments[counted]]
						.filter(Boolean)
						.join(" ")}
				</AppText>
			</View>
			<TrendChart points={points} index={index} />
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		card: {
			borderRadius: radius.contentCard,
			backgroundColor: colors.surface,
		},
		pending: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			padding: spacing.lg,
		},
		// The smaller padding gives the longest word ("indicatieve") its room.
		pendingStacked: {
			flexDirection: "column",
			alignItems: "stretch",
			padding: spacing.md,
		},
		pendingText: { gap: spacing.xs },
		pendingBeside: { flex: 1 },
		trend: {
			gap: spacing.md,
			paddingTop: spacing.md,
			paddingHorizontal: spacing.md,
			// The round row runs to the bottom edge.
			overflow: "hidden",
		},
		text: { gap: spacing.xs },
		value: { fontVariant: ["tabular-nums"] },
	});
