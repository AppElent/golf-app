import type { ParTypeAverage } from "@fairway/core/par-stats";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { fmt, plural, useI18n } from "../../../i18n";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
} from "../../../theme";
import { InsetSection } from "../../../ui/inset-section";
import { AppText } from "../../../ui/text";
import { STACK_FONT_SCALE } from "../../../ui/text-scale";
import { signedStrokes } from "../leak/leak-model";
import { type ParStripRow, parStrip } from "./par-strip-model";

const NAME_WIDTH = 70;
const VALUE_WIDTH = 48;

/** The averages on par 3s, 4s and 5s against par, on one scale around par. */
export function ParStrip({ types }: { types: readonly ParTypeAverage[] }) {
	const { t, locale, numbers } = useI18n();
	const styles = useThemedStyles(createStyles);
	const { fontScale } = useWindowDimensions();
	const strip = parStrip(types);
	if (!strip) return null;
	const { rows, max } = strip;

	const stacked = fontScale >= STACK_FONT_SCALE;
	// The columns grow with their text up to the size where the rows stack.
	const column = (width: number) => ({ width: width * Math.max(1, fontScale) });
	const text = rows.map((row) => ({
		name: fmt(t.stats.parN, { n: row.par }),
		holes: plural(locale, row.holes, t.stats.parHoles),
		average: row.average === null ? null : numbers.decimal(row.average, 2),
		diff: row.diff === null ? "–" : signedStrokes(row.diff, numbers.decimal),
	}));
	const spoken = [
		t.stats.parSpoken,
		...rows.map((row, i) => {
			const { average, diff } = text[i];
			return average === null
				? fmt(t.stats.parRowNoneSpoken, { n: row.par })
				: fmt(t.stats.parRowSpoken, { n: row.par, x: average, diff });
		}),
	].join(" ");

	return (
		<InsetSection header={t.stats.parTypes} padded={false}>
			<View
				testID="par-strip"
				accessible
				accessibilityLabel={spoken}
				style={styles.card}
			>
				{rows.map((row, i) => {
					const { name, holes, average, diff } = text[i];
					return stacked ? (
						<View key={row.par} style={styles.stack}>
							<View style={styles.stackLine}>
								<AppText variant="row">{name}</AppText>
								<AppText variant="row" style={styles.number}>
									{diff}
								</AppText>
							</View>
							{average === null ? (
								<AppText variant="footnote">{t.stats.parNone}</AppText>
							) : (
								<>
									<Track row={row} />
									<AppText variant="footnote">
										{fmt(t.stats.parAverage, { x: average, holes })}
									</AppText>
								</>
							)}
						</View>
					) : (
						<View key={row.par} style={styles.row}>
							<View style={column(NAME_WIDTH)}>
								<AppText variant="row">{name}</AppText>
								<AppText variant="footnote">{holes}</AppText>
							</View>
							<View style={styles.middle}>
								{average === null ? (
									<AppText variant="footnote">{t.stats.parNone}</AppText>
								) : (
									<Track row={row} />
								)}
							</View>
							<View style={[styles.values, column(VALUE_WIDTH)]}>
								<AppText
									variant="row"
									style={[styles.number, average === null && styles.none]}
								>
									{diff}
								</AppText>
								{average === null ? null : (
									<AppText variant="footnote" style={styles.number}>
										{average}
									</AppText>
								)}
							</View>
						</View>
					);
				})}
				<View style={styles.scaleRow}>
					{stacked ? null : <View style={column(NAME_WIDTH)} />}
					<View style={styles.scale}>
						<AppText
							variant="caption"
							style={[styles.scaleText, styles.scaleStart]}
						>
							{`−${max}`}
						</AppText>
						<AppText variant="caption" style={styles.scaleText}>
							{t.stats.parScale}
						</AppText>
						<AppText
							variant="caption"
							style={[styles.scaleText, styles.scaleEnd]}
						>
							{`+${max}`}
						</AppText>
					</View>
					{stacked ? null : <View style={column(VALUE_WIDTH)} />}
				</View>
			</View>
		</InsetSection>
	);
}

/** Par in the middle; the bar runs right over par and left under it. */
function Track({ row }: { row: ParStripRow }) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.track}>
			{row.bar > 0 ? (
				<View
					style={[
						styles.bar,
						(row.diff ?? 0) > 0 ? styles.over : styles.under,
						{ width: `${row.bar * 50}%` },
					]}
				/>
			) : null}
			<View style={styles.centre} />
			{row.bar === 0 ? <View style={styles.onPar} /> : null}
		</View>
	);
}

const TRACK = 12;

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		card: {
			paddingHorizontal: metrics.formGutter,
			paddingTop: 10,
			paddingBottom: 12,
		},
		row: {
			flexDirection: "row",
			alignItems: "center",
			gap: 12,
			minHeight: 52,
		},
		middle: { flex: 1 },
		values: { alignItems: "flex-end" },
		number: { fontVariant: ["tabular-nums"] },
		none: { color: colors.textMuted },
		stack: { gap: spacing.sm, paddingVertical: spacing.sm },
		stackLine: {
			flexDirection: "row",
			justifyContent: "space-between",
			gap: spacing.sm,
		},
		track: {
			height: TRACK,
			borderRadius: radius.sm,
			backgroundColor: colors.surface2,
		},
		bar: { position: "absolute", top: 0, bottom: 0 },
		over: {
			left: "50%",
			borderTopRightRadius: radius.sm,
			borderBottomRightRadius: radius.sm,
			backgroundColor: colors.bogey,
		},
		under: {
			right: "50%",
			borderTopLeftRadius: radius.sm,
			borderBottomLeftRadius: radius.sm,
			backgroundColor: colors.birdie,
		},
		centre: {
			position: "absolute",
			left: "50%",
			top: -5,
			bottom: -5,
			width: 2,
			marginLeft: -1,
			borderRadius: 1,
			backgroundColor: colors.textMuted,
		},
		onPar: {
			position: "absolute",
			left: "50%",
			width: TRACK,
			height: TRACK,
			marginLeft: -TRACK / 2,
			borderRadius: TRACK / 2,
			backgroundColor: colors.par,
		},
		scaleRow: { flexDirection: "row", gap: 12, paddingTop: spacing.xs },
		// Equal thirds keep "Par" under the centre line.
		scale: { flex: 1, flexDirection: "row" },
		scaleText: {
			flex: 1,
			textAlign: "center",
			fontVariant: ["tabular-nums"],
		},
		scaleStart: { textAlign: "left" },
		scaleEnd: { textAlign: "right" },
	});
