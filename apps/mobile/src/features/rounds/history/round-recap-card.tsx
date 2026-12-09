import { holeLabel } from "@fairway/core/format";
import type { RoundRecap } from "@fairway/core/recap";
import { RESULT_BUCKETS, resultBucket } from "@fairway/core/scoring";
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

/** What a round's results were, in the round detail's "How it went" section. */
export function RoundRecapCard({
	recap,
	holes,
	nineLabels,
	vsPar,
	footer,
}: {
	recap: RoundRecap;
	holes: readonly { ref: string }[];
	nineLabels: readonly string[];
	vsPar: (n: number) => string;
	/** The last line of the card: the round's biggest leak. */
	footer?: ReactNode;
}) {
	const { t } = useI18n();
	const colors = useTokens();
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

	// An albatross is rare: its column only shows when the round has one, so
	// the usual five keep their width on a small screen.
	const buckets = RESULT_BUCKETS.filter(
		(b) => b !== "albatross" || recap.marks.albatross > 0,
	);

	return (
		<View style={styles.recap}>
			{recap.holesInOne.map((holeIndex) => (
				<AppText key={holeIndex} variant="row" style={styles.highlight}>
					{fmt(t.rounds.holeInOne, {
						hole: holeLabel(holes[holeIndex].ref),
					})}
				</AppText>
			))}
			<View style={styles.marks}>
				{buckets.map((m) => (
					<View key={m} style={styles.mark}>
						<AppText variant="title" style={styles.value}>
							{recap.marks[m]}
						</AppText>
						<View
							testID={`recap-mark-${m}`}
							style={[styles.swatch, { backgroundColor: colors[m] }]}
						/>
						<AppText variant="footnote" numberOfLines={1} adjustsFontSizeToFit>
							{t.rounds.markShort[m]}
						</AppText>
					</View>
				))}
			</View>
			{recap.best ? (
				<RecapLine label={t.rounds.bestHole} value={holeResult(recap.best)} />
			) : null}
			{recap.toughest ? (
				<RecapLine
					label={t.rounds.toughestHole}
					value={holeResult(recap.toughest)}
				/>
			) : null}
			{recap.nines.length > 1
				? recap.nines.map((n, i) => (
						<RecapLine
							key={nineLabels[i]}
							label={nineLabels[i]}
							value={`${n.strokes} (${vsPar(n.toPar)})`}
						/>
					))
				: null}
			{footer}
		</View>
	);
}

function RecapLine({ label, value }: { label: string; value: string }) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.recapLine}>
			<AppText variant="secondary">{label}</AppText>
			<AppText style={styles.value}>{value}</AppText>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		recap: { gap: spacing.sm },
		marks: { flexDirection: "row", justifyContent: "space-between" },
		mark: { alignItems: "center", flex: 1, gap: 2 },
		/** The bucket's scoring colour, as on the Stats distribution. */
		swatch: { width: 20, height: 4, borderRadius: radius.pill },
		value: { fontVariant: ["tabular-nums"] },
		highlight: { color: colors.accent },
		recapLine: {
			flexDirection: "row",
			justifyContent: "space-between",
			gap: spacing.md,
		},
	});
