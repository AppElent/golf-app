import { distanceValue, formatDistance } from "@fairway/core/format";
import { TREND_ROUNDS } from "@fairway/core/handicap";
import { parTypeAverages, scoringDistribution } from "@fairway/core/par-stats";
import {
	aggregateStats,
	recoveryStats,
	type Sample,
	statSamples,
	teeClubFairways,
} from "@fairway/core/stats";
import { useRouter } from "expo-router";
import {
	ScrollView,
	StyleSheet,
	useWindowDimensions,
	View,
} from "react-native";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { fmt, plural, useI18n } from "../../../i18n";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { PrimaryButton } from "../../../ui/button";
import { EmptyState } from "../../../ui/empty-state";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { InsetSection } from "../../../ui/inset-section";
import { SkeletonCard, SkeletonChartCard } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { STACK_FONT_SCALE } from "../../../ui/text-scale";
import { useUnits } from "../../profile/use-units";
import { LeakCard } from "../leak/leak-card";
import { useLeak } from "../leak/use-leak";
import { GreenMisses } from "./green-misses";
import { HandicapCard } from "./handicap-card";
import { ParStrip } from "./par-strip";
import { StatsFilters, useStatsFilters } from "./stats-filters";
import { clubRows, distributionShares } from "./stats-model";

export function StatsScreen() {
	const router = useRouter();
	const { t, locale, numbers } = useI18n();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const { fontScale } = useWindowDimensions();
	const stacked = fontScale >= STACK_FONT_SCALE;
	// Handicap and leak keep their own windows.
	const trendRounds = useQuery(api.rounds.history, { limit: TREND_ROUNDS });
	const filters = useStatsFilters();
	const history = filters.history ?? [];
	const results = history.flatMap((r) => r.results);
	const recovery = recoveryStats(results);
	const clubs = useQuery(api.clubs.list, { exact: true });
	const shots = useQuery(api.shots.mine);
	const leak = useLeak();
	const units = useUnits();

	if (trendRounds === undefined) {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				<SkeletonChartCard />
				<SkeletonCard lines={2} />
			</ScrollView>
		);
	}
	if (trendRounds.length === 0) {
		// Inside the scroll view, so it sits below the large title, not under
		// the status bar.
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				<EmptyState title={t.stats.empty} body={t.stats.emptyHint} />
			</ScrollView>
		);
	}

	const pct = (v: number) => `${Math.round(v * 100)}%`;
	const stats = aggregateStats(history);
	const samples = statSamples(history);
	const sample = ({ rounds, holes }: Sample) =>
		fmt(plural(locale, rounds, t.stats.sample), { holes });
	const shares = distributionShares(scoringDistribution(results));
	const distribution = shares.some((b) => b.count > 0) ? shares : null;
	// Under the bag's current names, so a renamed club stays one row (APP-2344).
	const teeClubs = teeClubFairways(results, clubs ?? []);
	const ids = new Set(history.map((r) => r._id));
	const bag =
		clubs && shots
			? clubRows(
					clubs,
					shots.filter((s) => ids.has(s.roundId)),
				)
			: null;

	return (
		<ScrollView
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.content}
		>
			<HandicapCard rounds={trendRounds} />

			{leak?.analysis ? <LeakCard analysis={leak.analysis} /> : null}

			<StatsFilters filters={filters} />
			{!filters.history ? (
				<SkeletonCard lines={4} />
			) : !history.length ? (
				<InsetSection>
					<View style={{ gap: spacing.md }}>
						<AppText variant="row">{t.stats.none}</AppText>
						<AppText variant="secondary">{filters.emptyHint}</AppText>
						<PrimaryButton
							label={t.stats.clearFilters}
							onPress={filters.reset}
						/>
					</View>
				</InsetSection>
			) : (
				<>
					<InsetList header={`${t.stats.averages} · ${filters.selection}`}>
						<InsetRow title={t.stats.rounds} value={String(stats.rounds)} />
						{stats.avgScore !== null && stats.avgVsPar !== null ? (
							<>
								<InsetRow
									title={t.stats.avgScore}
									secondary={sample(samples.score18)}
									value={numbers.decimal(stats.avgScore)}
								/>
								<InsetRow
									title={t.stats.avgToPar}
									secondary={sample(samples.score18)}
									value={numbers.vsPar(stats.avgVsPar)}
								/>
							</>
						) : null}
						{stats.avgScore9 !== null && stats.avgVsPar9 !== null ? (
							<>
								<InsetRow
									title={t.stats.avgScore9}
									secondary={sample(samples.score9)}
									value={numbers.decimal(stats.avgScore9)}
								/>
								<InsetRow
									title={t.stats.avgToPar9}
									secondary={sample(samples.score9)}
									value={numbers.vsPar(stats.avgVsPar9)}
								/>
							</>
						) : null}
						{stats.puttsPer18 !== null ? (
							<InsetRow
								title={t.stats.puttsPer18}
								secondary={[
									sample(samples.putts),
									samples.putts.nineOnly ? t.stats.fromNine : null,
								]
									.filter(Boolean)
									.join(" ")}
								value={numbers.decimal(stats.puttsPer18)}
							/>
						) : null}
						<InsetRow
							title={t.stats.fairways}
							secondary={
								stats.firPct === null
									? t.stats.fairwaysHint
									: [
											fmt(t.stats.madeOf, samples.fir),
											stats.firMissLeftPct === null
												? null
												: fmt(t.stats.fairwayMisses, {
														left: pct(stats.firMissLeftPct),
														// From the rounded left side, so the two add up to 100%.
														right: pct(
															1 - Math.round(stats.firMissLeftPct * 100) / 100,
														),
													}),
										]
											.filter(Boolean)
											.join(" · ")
							}
							value={stats.firPct === null ? undefined : pct(stats.firPct)}
						/>
						<InsetRow
							title={t.stats.greens}
							secondary={
								stats.girPct === null
									? t.stats.greensHint
									: fmt(t.stats.madeOf, samples.gir)
							}
							value={stats.girPct === null ? undefined : pct(stats.girPct)}
						/>
						<InsetRow
							title={t.stats.scrambling}
							secondary={
								recovery.scrambling.share === null
									? t.stats.scrambleHint
									: fmt(
											plural(
												locale,
												recovery.scrambling.of,
												t.stats.scrambleMade,
											),
											{
												made: recovery.scrambling.made,
											},
										)
							}
							value={
								recovery.scrambling.share === null
									? undefined
									: pct(recovery.scrambling.share)
							}
						/>
						<InsetRow
							title={t.stats.sand}
							secondary={
								recovery.sand.share === null
									? t.stats.sandHint
									: fmt(plural(locale, recovery.sand.of, t.stats.sandMade), {
											made: recovery.sand.made,
										})
							}
							value={
								recovery.sand.share === null
									? undefined
									: pct(recovery.sand.share)
							}
						/>
					</InsetList>
					<GreenMisses stats={recovery} stacked={stacked} />

					{teeClubs.length > 0 ? (
						<InsetList header={t.stats.teeClubs} footer={t.stats.teeClubFooter}>
							{teeClubs.map((row) => (
								<InsetRow
									key={row.club}
									title={row.club}
									secondary={[
										plural(locale, row.teeShots, t.stats.teeClubShots),
										row.known > 0
											? fmt(t.stats.teeClubHit, {
													hit: row.hit,
													known: row.known,
												})
											: t.stats.teeClubNoResult,
									].join(" · ")}
									value={row.share === null ? "—" : pct(row.share)}
								/>
							))}
						</InsetList>
					) : null}

					<ParStrip types={parTypeAverages(results)} />

					{distribution ? (
						<InsetSection header={t.stats.distribution}>
							<View style={styles.bars}>
								{distribution.map((bucket) => (
									<View
										key={bucket.key}
										style={[styles.barRow, stacked && styles.barRowStacked]}
										accessible
										accessibilityLabel={`${t.stats[bucket.key]}: ${bucket.count}, ${pct(bucket.share)}`}
									>
										<AppText style={!stacked && styles.barLabel}>
											{t.stats[bucket.key]}
										</AppText>
										<View
											style={[styles.barLine, !stacked && styles.barLineBeside]}
										>
											<View style={styles.barTrack}>
												<View
													style={[
														styles.bar,
														{
															width: `${Math.max(bucket.share * 100, bucket.count > 0 ? 2 : 0)}%`,
															// The scoring token of the bucket.
															backgroundColor: colors[bucket.key],
														},
													]}
												/>
											</View>
											<AppText
												variant="footnote"
												style={[
													styles.barValue,
													// Grows with its text, or "37%" breaks before the sign.
													{ width: 40 * Math.max(1, fontScale) },
												]}
											>
												{pct(bucket.share)}
											</AppText>
										</View>
									</View>
								))}
							</View>
						</InsetSection>
					) : null}

					{bag && bag.length > 0 ? (
						<InsetList header={t.stats.clubs} footer={t.stats.clubsHint}>
							{bag.map((club) => (
								<InsetRow
									key={club.name}
									title={club.name}
									secondary={
										club.learned
											? [
													t.clubs.measured,
													club.learned.shots >= 3 &&
														fmt(t.stats.typical, {
															low: distanceValue(club.learned.lowMeters, units),
															high: formatDistance(
																club.learned.highMeters,
																units,
															),
														}),
													plural(locale, club.learned.shots, t.stats.clubShots),
												]
													.filter(Boolean)
													.join(" · ")
											: club.totalMeters !== undefined
												? t.clubs.enteredTotal
												: t.clubs.enteredCarry
									}
									value={formatDistance(
										club.learned?.medianMeters ??
											club.totalMeters ??
											club.carryMeters,
										units,
									)}
								/>
							))}
						</InsetList>
					) : bag ? (
						<InsetList header={t.stats.clubs}>
							<InsetRow
								title={t.stats.noBag}
								secondary={t.stats.noBagHint}
								chevron
								onPress={() => router.navigate("/profile/clubs")}
							/>
						</InsetList>
					) : null}
				</>
			)}
		</ScrollView>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		content: {
			paddingHorizontal: metrics.screenGutter,
			paddingBottom: spacing.xxl,
			gap: spacing.lg,
		},
		bars: { gap: spacing.sm },
		barRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
		barRowStacked: {
			flexDirection: "column",
			alignItems: "stretch",
			gap: spacing.xs,
		},
		barLabel: { width: 132 },
		barLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
		barLineBeside: { flex: 1 },
		barTrack: {
			flex: 1,
			height: 10,
			borderRadius: radius.pill,
			backgroundColor: colors.accentDim,
			overflow: "hidden",
		},
		bar: { height: "100%", borderRadius: radius.pill },
		barValue: { textAlign: "right", fontVariant: ["tabular-nums"] },
	});
