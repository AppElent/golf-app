import { holeLabel } from "@fairway/core/format";
import {
	costliestHoles,
	type LeakCategory,
	leakTrend,
} from "@fairway/core/leak";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { fmt, plural, useI18n } from "../../../i18n";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
} from "../../../theme";
import { EmptyState } from "../../../ui/empty-state";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { NavHeader } from "../../../ui/nav-header";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { LeakChart } from "./leak-chart";
import { isLeakCategory, leakCount, signedStrokes } from "./leak-model";
import { useLeak } from "./use-leak";

/**
 * One category over the last 20 rounds: its rate per round, the holes where
 * it cost most and every category to switch to. `category` picks it; without
 * one, the biggest leak, or the category with the largest gap.
 */
export function LeakScreen() {
	const { t, locale, numbers } = useI18n();
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const params = useLocalSearchParams<{ category?: string }>();
	const state = useLeak();
	const header = <NavHeader title={t.leak.detailTitle} />;

	if (state === undefined) {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				{header}
				<SkeletonList rows={4} />
			</ScrollView>
		);
	}
	const { analysis } = state;
	const current = analysis?.categories.find((c) =>
		isLeakCategory(params.category)
			? c.category === params.category
			: c.category === (analysis.leak ?? analysis.categories[0])?.category,
	);
	if (!analysis || !current) {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				{header}
				<EmptyState title={t.stats.empty} body={t.stats.emptyHint} />
			</ScrollView>
		);
	}

	const n = analysis.rounds.length;
	const name = (category: LeakCategory) => t.leak.names[category];
	const field = t.leak.fields[current.category];
	const points = leakTrend(current.category, analysis);
	const skipped = points.filter((p) => p.rate === null).length;
	const holes = costliestHoles(current.category, analysis);
	const rate = numbers.decimal(current.rate);
	const base = numbers.decimal(current.baseline);
	const chartLabel = [
		fmt(t.leak.chartSpoken, {
			name: name(current.category),
			n,
			x: rate,
			y: base,
		}),
		skipped > 0
			? fmt(plural(locale, skipped, t.leak.chartSkipped), { field })
			: null,
	]
		.filter(Boolean)
		.join(" ");
	const tiles = [
		{ label: fmt(t.leak.tileLast, { n }), value: rate, bad: false },
		{ label: t.leak.tileBest, value: base, bad: false },
		{
			label: t.leak.tileCost,
			// The cost of a leak reads as a plain number, as on the card.
			value:
				current.gap > 0
					? numbers.decimal(current.gap)
					: signedStrokes(current.gap, numbers.decimal),
			bad: current.gap > 0,
		},
	];

	return (
		<ScrollView
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.content}
		>
			{header}
			<View style={styles.heading}>
				<AppText variant="metric" accessibilityRole="header">
					{name(current.category)}
				</AppText>
				<AppText variant="secondary">{fmt(t.leak.detailSub, { n })}</AppText>
			</View>
			<View style={styles.tiles}>
				{tiles.map((tile) => (
					<View
						key={tile.label}
						style={styles.tile}
						accessible
						accessibilityLabel={`${tile.label}, ${tile.value}`}
					>
						<AppText variant="footnote">{tile.label}</AppText>
						<AppText
							variant="title"
							style={[styles.tileValue, tile.bad && styles.bad]}
						>
							{tile.value}
						</AppText>
					</View>
				))}
			</View>

			<View style={styles.section}>
				<AppText variant="footnote" style={styles.sectionHeader}>
					{t.leak.perRound}
				</AppText>
				<LeakChart
					points={points}
					average={current.rate}
					baseline={current.baseline}
					label={chartLabel}
				/>
				<AppText variant="footnote" style={styles.sectionFooter}>
					{fmt(t.leak.chartFooter, { field })}
				</AppText>
			</View>

			{holes.length > 0 ? (
				<InsetList header={t.leak.holes}>
					{holes.map((hole) => (
						<InsetRow
							key={`${hole.courseId}:${hole.ref}`}
							leading={{ initial: holeLabel(hole.ref) }}
							title={fmt(t.leak.holeTitle, {
								n: holeLabel(hole.ref),
								course: hole.courseName,
							})}
							secondary={fmt(plural(locale, hole.played, t.leak.holePlayed), {
								par: hole.par,
							})}
							value={leakCount(locale, t.leak, current.category, hole.events)}
						/>
					))}
				</InsetList>
			) : null}

			<View style={styles.section}>
				<AppText variant="footnote" style={styles.sectionHeader}>
					{t.leak.categories}
				</AppText>
				<View style={styles.list}>
					{analysis.categories.map((c, index) => {
						const selected = c.category === current.category;
						const rowRate = numbers.decimal(c.rate);
						const rowBase = numbers.decimal(c.baseline);
						const gap = signedStrokes(c.gap, numbers.decimal);
						return (
							<Pressable
								key={c.category}
								onPress={() => router.setParams({ category: c.category })}
								accessibilityRole="button"
								accessibilityState={{ selected }}
								accessibilityLabel={fmt(t.leak.categorySpoken, {
									name: name(c.category),
									rate: rowRate,
									base: rowBase,
									gap,
								})}
								style={({ pressed }) => [
									styles.row,
									index > 0 && styles.rowSeparator,
									selected && styles.rowSelected,
									pressed && styles.rowPressed,
								]}
							>
								<View style={styles.rowText}>
									<AppText variant="body">{name(c.category)}</AppText>
									<AppText variant="footnote">
										{c.category === "greenInside100"
											? fmt(t.leak.categoryRowMarked, {
													n: c.rounds,
													total: n,
													rate: rowRate,
													base: rowBase,
												})
											: fmt(t.leak.categoryRow, {
													rate: rowRate,
													base: rowBase,
												})}
									</AppText>
								</View>
								<AppText
									style={[styles.gap, selected && c.gap > 0 && styles.bad]}
								>
									{gap}
								</AppText>
								<AppText
									variant="row"
									style={styles.chevron}
									accessibilityElementsHidden
									importantForAccessibility="no"
								>
									›
								</AppText>
							</Pressable>
						);
					})}
				</View>
				<AppText variant="footnote" style={styles.sectionFooter}>
					{fmt(t.leak.categoriesFooter, { n })}
				</AppText>
			</View>
		</ScrollView>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		content: {
			paddingHorizontal: metrics.screenGutter,
			paddingTop: spacing.md,
			paddingBottom: spacing.xxl,
			gap: metrics.sectionGap,
		},
		heading: { gap: spacing.xs },
		tiles: { flexDirection: "row", gap: spacing.sm },
		tile: {
			flex: 1,
			paddingVertical: 12,
			paddingHorizontal: 14,
			gap: 2,
			borderRadius: radius.lg,
			backgroundColor: colors.surface,
		},
		tileValue: { fontVariant: ["tabular-nums"] },
		bad: { color: colors.danger },
		section: { gap: 6 },
		sectionHeader: { paddingHorizontal: spacing.md },
		sectionFooter: { paddingHorizontal: spacing.md },
		list: {
			borderRadius: radius.contentCard,
			backgroundColor: colors.surface,
			overflow: "hidden",
		},
		row: {
			flexDirection: "row",
			alignItems: "center",
			gap: 10,
			minHeight: 58,
			paddingVertical: 6,
			paddingLeft: spacing.md,
			paddingRight: 12,
		},
		rowSeparator: {
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.separator,
		},
		rowSelected: { backgroundColor: colors.accentDim },
		rowPressed: { backgroundColor: colors.surface2 },
		rowText: { flex: 1, gap: 1 },
		gap: {
			minWidth: 38,
			textAlign: "right",
			fontWeight: "600",
			fontVariant: ["tabular-nums"],
		},
		chevron: { color: colors.textFaint },
	});
