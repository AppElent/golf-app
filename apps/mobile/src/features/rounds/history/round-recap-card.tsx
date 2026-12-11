import { holeLabel } from "@fairway/core/format";
import type { RoundRecap } from "@fairway/core/recap";
import {
	RESULT_BUCKETS,
	type ResultBucket,
	resultBucket,
} from "@fairway/core/scoring";
import type { ReactNode } from "react";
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
import { SCORE_FILLS } from "../components/score-fill";

const SWATCH = 14;
/** How far a swatch grows with the text beside it. */
const SWATCH_SCALE = 1.4;

/** The round detail's scorecard: the grid, with what its results add up to. */
export function RoundRecapCard({
	recap,
	holes,
	vsPar,
	grid,
	footer,
}: {
	recap: RoundRecap;
	holes: readonly { ref: string }[];
	vsPar: (n: number) => string;
	grid: ReactNode;
	/** The last line of the card: the round's biggest leak. */
	footer?: ReactNode;
}) {
	const { t } = useI18n();
	const styles = useThemedStyles(createStyles);
	const resultName = (toPar: number) => {
		const bucket = resultBucket(toPar);
		return bucket === "albatross" ||
			bucket === "eagle" ||
			bucket === "birdie" ||
			bucket === "par"
			? t.rounds[bucket]
			: vsPar(toPar);
	};
	const holeResult = (h: { holeIndex: number; toPar: number }) =>
		fmt(t.rounds.holeResult, {
			result: resultName(h.toPar),
			hole: holeLabel(holes[h.holeIndex].ref),
		});

	return (
		<View style={styles.recap}>
			{recap.holesInOne.map((holeIndex) => (
				<AppText key={holeIndex} variant="row" style={styles.highlight}>
					{fmt(t.rounds.holeInOne, {
						hole: holeLabel(holes[holeIndex].ref),
					})}
				</AppText>
			))}
			{grid}
			{recap.scored > 0 ? (
				<>
					<ResultCounts marks={recap.marks} />
					<View style={styles.lines}>
						{recap.best ? (
							<RecapLine
								label={t.rounds.bestHole}
								value={holeResult(recap.best)}
							/>
						) : null}
						{recap.toughest ? (
							<RecapLine
								label={t.rounds.toughestHole}
								value={holeResult(recap.toughest)}
							/>
						) : null}
					</View>
					{footer}
				</>
			) : null}
		</View>
	);
}

/** How many of each result, beside the shape and colour it has in the grid. */
function ResultCounts({ marks }: { marks: RoundRecap["marks"] }) {
	const { t, locale } = useI18n();
	const styles = useThemedStyles(createStyles);
	const stacked = useWindowDimensions().fontScale >= STACK_FONT_SCALE;
	// An albatross is rare: its column only shows when the round has one, so
	// the usual five keep their width on a small screen.
	const buckets = RESULT_BUCKETS.filter(
		(b) => b !== "albatross" || marks.albatross > 0,
	);
	const spoken = buckets
		.filter((b) => marks[b] > 0)
		.map((b) => plural(locale, marks[b], t.rounds.marksSpoken[b]))
		.join(", ");
	return (
		<View
			accessible
			accessibilityLabel={spoken}
			style={stacked ? styles.marksStacked : styles.marks}
		>
			{buckets.map((bucket) => (
				<ResultCount
					// A new view when the layout switches: React Native keeps the size
					// Yoga cached along the old direction, and `flex: 1` would reuse
					// it as the column's width (APP-1554).
					key={`${bucket}-${stacked ? "row" : "column"}`}
					bucket={bucket}
					count={marks[bucket]}
					stacked={stacked}
				/>
			))}
		</View>
	);
}

function ResultCount({
	bucket,
	count,
	stacked,
}: {
	bucket: ResultBucket;
	count: number;
	/** One row per result instead of one column. */
	stacked: boolean;
}) {
	const { t } = useI18n();
	const styles = useThemedStyles(createStyles);
	const number = (
		<AppText variant="title" style={styles.value}>
			{count}
		</AppText>
	);
	return (
		<View style={stacked ? styles.markLine : styles.mark}>
			{stacked ? null : number}
			<Swatch bucket={bucket} />
			<AppText
				variant={stacked ? "secondary" : "footnote"}
				numberOfLines={1}
				adjustsFontSizeToFit
				style={stacked && styles.markName}
			>
				{t.rounds.markShort[bucket]}
			</AppText>
			{stacked ? number : null}
		</View>
	);
}

function Swatch({ bucket }: { bucket: ResultBucket }) {
	const colors = useTokens();
	const { fontScale } = useWindowDimensions();
	const fill = SCORE_FILLS[bucket === "albatross" ? "eagle" : bucket];
	const size = SWATCH * Math.min(Math.max(fontScale, 1), SWATCH_SCALE);
	return (
		<View
			testID={`recap-mark-${bucket}`}
			style={[
				{
					width: size,
					height: size,
					borderRadius: fill?.round ? radius.pill : spacing.xs,
				},
				fill
					? { backgroundColor: colors[fill.fill] }
					: { borderWidth: 1, borderColor: colors.borderStrong },
			]}
		/>
	);
}

function RecapLine({ label, value }: { label: string; value: string }) {
	const styles = useThemedStyles(createStyles);
	const stacked = useWindowDimensions().fontScale >= STACK_FONT_SCALE;
	return (
		<View accessible style={stacked ? null : styles.recapLine}>
			<AppText variant="secondary">{label}</AppText>
			<AppText style={styles.value}>{value}</AppText>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		recap: { gap: spacing.md },
		lines: { gap: spacing.sm },
		marks: { flexDirection: "row", justifyContent: "space-between" },
		mark: { alignItems: "center", flex: 1, gap: 3 },
		marksStacked: { gap: spacing.sm },
		markLine: { flexDirection: "row", alignItems: "center", gap: 12 },
		markName: { flex: 1 },
		value: { fontVariant: ["tabular-nums"] },
		highlight: { color: colors.accent },
		recapLine: {
			flexDirection: "row",
			justifyContent: "space-between",
			gap: spacing.md,
		},
	});
