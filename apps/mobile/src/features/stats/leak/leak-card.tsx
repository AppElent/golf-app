import type { LeakAnalysis } from "@fairway/core/leak";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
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
import { barWidths } from "./leak-model";

/** From this text size a row with a bar stacks: label and value over the bar. */
export const STACK_FONT_SCALE = 1.35;

/** "Je grootste lek" on Stats: the leak against the best rounds, or none. */
export function LeakCard({ analysis }: { analysis: LeakAnalysis }) {
	const router = useRouter();
	const { t, numbers } = useI18n();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const { fontScale } = useWindowDimensions();
	const stacked = fontScale >= STACK_FONT_SCALE;
	const { leak } = analysis;
	const n = analysis.rounds.length;
	const open = () =>
		router.push(leak ? `/stats/leak?category=${leak.category}` : "/stats/leak");

	const header = (
		<View style={styles.header}>
			<AppText variant="label">{t.leak.cardTitle}</AppText>
			<AppText
				variant="row"
				style={styles.chevron}
				accessibilityElementsHidden
				importantForAccessibility="no"
			>
				›
			</AppText>
		</View>
	);

	if (!leak) {
		return (
			<Pressable
				onPress={open}
				accessibilityRole="button"
				accessibilityLabel={t.leak.cardNoLeakSpoken}
				style={({ pressed }) => [styles.card, pressed && styles.pressed]}
			>
				{header}
				<View style={styles.calm}>
					<View style={styles.check}>
						<SymbolView
							name={{ ios: "checkmark", android: "check" }}
							size={14}
							tintColor={colors.accent}
						/>
					</View>
					<AppText variant="row" style={styles.calmText}>
						{t.leak.noLeak}
					</AppText>
				</View>
				<AppText variant="footnote">{t.leak.noLeakBody}</AppText>
			</Pressable>
		);
	}

	const name = t.leak.names[leak.category];
	const rate = numbers.decimal(leak.rate);
	const base = numbers.decimal(leak.baseline);
	const cost = numbers.decimal(leak.gap);
	const [nowWidth, bestWidth] = barWidths(leak.rate, leak.baseline);
	const rows = [
		{
			label: fmt(t.leak.lastRounds, { n }),
			value: rate,
			width: nowWidth,
			color: colors.danger,
		},
		{
			label: t.leak.bestRounds,
			value: base,
			width: bestWidth,
			color: colors.accentFill,
		},
	];

	return (
		<Pressable
			onPress={open}
			accessibilityRole="button"
			accessibilityLabel={fmt(t.leak.cardSpoken, {
				name: name.toLowerCase(),
				rate,
				base,
				x: cost,
			})}
			style={({ pressed }) => [styles.card, pressed && styles.pressed]}
		>
			{header}
			<AppText variant="titleSm">{name}</AppText>
			<View style={styles.rows}>
				{rows.map((row) =>
					stacked ? (
						<View key={row.label} style={styles.stack}>
							<View style={styles.stackLine}>
								<AppText variant="secondary" style={styles.label}>
									{row.label}
								</AppText>
								<AppText style={styles.value}>{row.value}</AppText>
							</View>
							<Track width={row.width} color={row.color} stacked />
						</View>
					) : (
						<View key={row.label} style={styles.row}>
							<AppText
								variant="secondary"
								style={[styles.label, styles.labelColumn]}
							>
								{row.label}
							</AppText>
							<Track width={row.width} color={row.color} />
							<AppText style={[styles.value, styles.valueColumn]}>
								{row.value}
							</AppText>
						</View>
					),
				)}
			</View>
			<AppText variant="footnote">
				{leak.category === "greenInside100"
					? `${t.leak.per18} ${fmt(t.leak.markedShots, { n: leak.rounds, total: n })}`
					: t.leak.per18}
			</AppText>
			<AppText style={styles.cost}>{fmt(t.leak.cost, { x: cost })}</AppText>
		</Pressable>
	);
}

function Track({
	width,
	color,
	stacked = false,
}: {
	width: number;
	color: string;
	/** Under its label: full width instead of the space between label and value. */
	stacked?: boolean;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={[styles.track, stacked && styles.trackStacked]}>
			<View
				style={[
					styles.bar,
					{ width: `${width * 100}%`, backgroundColor: color },
				]}
			/>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		card: {
			gap: spacing.sm,
			padding: spacing.md,
			borderRadius: radius.contentCard,
			backgroundColor: colors.surface,
		},
		pressed: { backgroundColor: colors.surface2 },
		header: {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
		},
		chevron: { color: colors.textFaint },
		rows: { gap: 6 },
		row: { flexDirection: "row", alignItems: "center", gap: 10 },
		label: { color: colors.text },
		labelColumn: { width: 128 },
		stack: { gap: spacing.xs },
		stackLine: {
			flexDirection: "row",
			justifyContent: "space-between",
			gap: spacing.sm,
		},
		track: {
			flex: 1,
			minHeight: 10,
			height: 10,
			borderRadius: radius.pill,
			backgroundColor: colors.surface2,
			overflow: "hidden",
		},
		trackStacked: { flex: 0, alignSelf: "stretch" },
		bar: { height: "100%", borderRadius: radius.pill },
		value: { fontWeight: "600", fontVariant: ["tabular-nums"] },
		valueColumn: { minWidth: 34, textAlign: "right" },
		cost: { color: colors.danger, fontWeight: "600" },
		calm: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
		check: {
			width: 28,
			height: 28,
			borderRadius: radius.pill,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: colors.accentDim,
		},
		calmText: { flex: 1 },
	});
