/**
 * The Last round and Handicap cards on Home (APP-1247,
 * `designs/home/home_final.md`).
 */
import { holeLabel } from "@fairway/core/format";
import { differentialTrend, wouldBeFromHistory } from "@fairway/core/handicap";
import { roundRecap } from "@fairway/core/recap";
import { OWNER_INDEX } from "@fairway/core/round";
import { isNet, sideHandicaps } from "@fairway/core/round-formats";
import { fillStep } from "@fairway/core/scoring";
import { useRouter } from "expo-router";
import {
	Platform,
	Pressable,
	StyleSheet,
	useWindowDimensions,
	View,
} from "react-native";
import Svg, { Circle, Polyline } from "react-native-svg";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { dateLocale, fmt, useI18n } from "../../../i18n";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { InsetSectionHeader, insetGroup } from "../../../ui/inset-section";
import { SkeletonCard } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { STACK_FONT_SCALE } from "../../../ui/text-scale";
import { SCORE_FILLS } from "../../rounds/components/score-fill";
import { cardRows } from "../../rounds/components/scorecard-model";
import { useGame } from "../../rounds/formats/use-game";

type HistoryRow = NonNullable<
	ReturnType<typeof useQuery<typeof api.rounds.history>>
>[number];

/** A section header with an action at its trailing edge. */
function HeaderWithAction({
	title,
	action,
	onPress,
}: {
	title: string;
	action: string;
	onPress: () => void;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.headerRow}>
			<View style={styles.headerTitle}>
				<InsetSectionHeader title={title} />
			</View>
			<Pressable
				accessibilityRole="link"
				onPress={onPress}
				hitSlop={spacing.sm}
				style={({ pressed }) => pressed && styles.pressed}
			>
				<AppText
					variant={Platform.OS === "ios" ? "secondary" : "footnote"}
					style={styles.link}
				>
					{action}
				</AppText>
			</Pressable>
		</View>
	);
}

/** The latest finished round: course, score, points, differential, best hole. */
export function LastRoundCard({
	history,
}: {
	history: readonly HistoryRow[] | undefined;
}) {
	const { t } = useI18n();
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const latest = history?.[0];
	return (
		<View style={styles.section}>
			{latest ? (
				<HeaderWithAction
					title={t.home.lastRound}
					action={t.home.allRounds}
					onPress={() => router.navigate("/rounds")}
				/>
			) : (
				<InsetSectionHeader title={t.home.lastRound} />
			)}
			{history === undefined ? (
				<SkeletonCard lines={2} />
			) : latest ? (
				<LastRound roundId={latest._id} differential={latest.differential} />
			) : (
				<View style={[styles.card, styles.padded]}>
					<AppText variant="row">{t.home.noRounds}</AppText>
					<AppText variant="secondary">{t.home.lastRoundEmpty}</AppText>
				</View>
			)}
		</View>
	);
}

function LastRound({
	roundId,
	differential,
}: {
	roundId: Id<"rounds">;
	differential: number | null;
}) {
	const { t, locale, numbers } = useI18n();
	const router = useRouter();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const stacked = useWindowDimensions().fontScale >= STACK_FONT_SCALE;
	const detail = useQuery(api.rounds.detail, { roundId });
	const game = useGame();
	if (detail === undefined) return <SkeletonCard lines={2} />;
	if (detail === null) return null;

	const { round, course, tee, holes, scores } = detail;
	const text = game(round, holes, scores);
	const rows = cardRows(holes, scores, text.received);
	// Two scramble teams count only the holes both finished, like round detail.
	const owner = { ...rows[OWNER_INDEX], ...text.comparedTotal(OWNER_INDEX) };
	const recap = roundRecap(
		holes,
		owner.cells.map((c) => c.strokes),
		round.format === "scramble"
			? isNet(round.formatOptions)
				? sideHandicaps(round)[OWNER_INDEX]
				: undefined
			: round.players[OWNER_INDEX]?.playingHandicap,
	);
	const best = recap.best;
	const bestStrokes = best ? owner.cells[best.holeIndex].strokes : null;
	const bestFill = best ? SCORE_FILLS[fillStep(best.toPar)] : null;
	const date = new Date(round.startedAt).toLocaleDateString(
		dateLocale(locale),
		{
			weekday: "short",
			day: "numeric",
			month: "short",
		},
	);
	const figures = [
		{
			key: "score",
			value: owner.scored > 0 ? String(owner.total) : "–",
			label: owner.toPar ? `${t.home.score} ${owner.toPar}` : t.home.score,
		},
		{ key: "points", value: String(owner.points), label: t.home.points },
		{
			key: "differential",
			value: differential === null ? "–" : numbers.decimal(differential, 1),
			label: t.home.differential,
		},
	];
	const bestLabel = best
		? fmt(t.home.bestHole, { hole: holeLabel(holes[best.holeIndex].ref) })
		: null;
	const spoken = [
		course.name,
		date,
		...figures.map((f) => `${f.label}: ${f.value}`),
		best && bestStrokes !== null
			? fmt(t.home.bestHoleSpoken, {
					hole: holeLabel(holes[best.holeIndex].ref),
					strokes: bestStrokes,
				})
			: null,
	]
		.filter(Boolean)
		.join(". ");

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={spoken}
			onPress={() => router.push(`/rounds/${round._id}`)}
			style={({ pressed }) => [styles.card, pressed && styles.pressedCard]}
		>
			<View style={styles.courseLine}>
				<View style={styles.grow}>
					<AppText variant="row">{course.name}</AppText>
					<AppText variant="secondary">
						{[date, round.loopLabel, tee.name].filter(Boolean).join(" · ")}
					</AppText>
				</View>
				<AppText variant="secondary" style={styles.chevron}>
					›
				</AppText>
			</View>
			<View
				key={stacked ? "stacked" : "row"}
				style={stacked ? styles.figuresStacked : styles.figures}
			>
				{figures.map((f) => (
					<View key={f.key} style={stacked ? styles.figureLine : styles.figure}>
						<AppText variant="metric" style={styles.number}>
							{f.value}
						</AppText>
						<AppText variant="footnote" numberOfLines={stacked ? undefined : 1}>
							{f.label}
						</AppText>
					</View>
				))}
				{best && bestStrokes !== null ? (
					<View style={stacked ? styles.figureLine : styles.figure}>
						<View
							style={[
								styles.bestMark,
								bestFill
									? {
											backgroundColor: colors[bestFill.fill],
											borderRadius: bestFill.round ? radius.pill : spacing.xs,
										}
									: { borderWidth: 1, borderColor: colors.borderStrong },
							]}
						>
							<AppText
								variant="heading"
								style={[
									styles.number,
									bestFill ? { color: colors[bestFill.ink] } : null,
								]}
							>
								{bestStrokes}
							</AppText>
						</View>
						<AppText variant="footnote" numberOfLines={stacked ? undefined : 1}>
							{bestLabel}
						</AppText>
					</View>
				) : null}
			</View>
		</Pressable>
	);
}

const TREND_WIDTH = 96;
const TREND_HEIGHT = 44;
const TREND_PAD = 5;

/** The index, the would-be index and a line of the latest differentials. */
export function HandicapCard({
	index,
	loading,
	history,
}: {
	index: number | null;
	loading: boolean;
	history: readonly HistoryRow[] | undefined;
}) {
	const { t, numbers } = useI18n();
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const stacked = useWindowDimensions().fontScale >= STACK_FONT_SCALE;
	const wouldBe = wouldBeFromHistory(history ?? []);
	const trend = differentialTrend(history ?? []).map((p) => p.differential);
	const value = index === null ? t.home.handicapUnset : numbers.handicap(index);
	const would =
		wouldBe.index !== null
			? [
					fmt(t.home.wouldBeShort, { value: numbers.handicap(wouldBe.index) }),
					fmt(t.home.fromRounds, { count: wouldBe.counted }),
				]
			: null;
	return (
		<View style={styles.section}>
			<InsetSectionHeader title={t.home.handicap} />
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={[t.home.handicap, value, ...(would ?? [])].join(
					", ",
				)}
				accessibilityHint={t.home.handicapEdit}
				onPress={() => router.push("/profile/handicap")}
				style={({ pressed }) => [
					styles.card,
					styles.handicap,
					stacked && styles.handicapStacked,
					pressed && styles.pressedCard,
				]}
			>
				{loading ? (
					<View style={styles.grow}>
						<SkeletonCard lines={1} />
					</View>
				) : (
					<>
						<AppText
							variant={index === null ? "title" : "quantity"}
							style={styles.number}
							numberOfLines={index === null ? 2 : 1}
							adjustsFontSizeToFit
						>
							{value}
						</AppText>
						<View style={stacked ? styles.stackedText : styles.grow}>
							{would?.map((line) => (
								<AppText key={line} variant="footnote">
									{line}
								</AppText>
							)) ??
								(index === null ? (
									<AppText variant="footnote">
										{t.home.handicapUnsetHint}
									</AppText>
								) : null)}
						</View>
						{trend.length >= 2 ? <TrendLine values={trend} /> : null}
					</>
				)}
			</Pressable>
		</View>
	);
}

/** Decoration: the card's label already speaks the numbers. */
function TrendLine({ values }: { values: readonly number[] }) {
	const colors = useTokens();
	const min = Math.min(...values);
	const span = Math.max(...values) - min || 1;
	const step = (TREND_WIDTH - 2 * TREND_PAD) / (values.length - 1);
	// A lower differential is better and sits higher, like the Stats trend.
	const points = values.map((v, i) => ({
		x: TREND_PAD + i * step,
		y: TREND_PAD + ((v - min) / span) * (TREND_HEIGHT - 2 * TREND_PAD),
	}));
	const last = points[points.length - 1];
	return (
		<View
			importantForAccessibility="no-hide-descendants"
			accessibilityElementsHidden
		>
			<Svg width={TREND_WIDTH} height={TREND_HEIGHT}>
				<Polyline
					points={points.map((p) => `${p.x},${p.y}`).join(" ")}
					fill="none"
					stroke={colors.chartOther}
					strokeWidth={1.5}
				/>
				{points.slice(0, -1).map((p) => (
					<Circle
						key={p.x}
						cx={p.x}
						cy={p.y}
						r={2.5}
						fill={colors.chartOther}
					/>
				))}
				<Circle cx={last.x} cy={last.y} r={4} fill={colors.accent} />
			</Svg>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		section: { gap: spacing.sm },
		headerRow: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			paddingRight: metrics.formGutter,
		},
		headerTitle: { flex: 1 },
		link: { color: colors.accent },
		pressed: { opacity: 0.6 },
		card: { ...insetGroup, backgroundColor: colors.surface },
		pressedCard: { backgroundColor: colors.surface2 },
		padded: { padding: spacing.md, gap: 2 },
		courseLine: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			paddingHorizontal: spacing.md,
			paddingTop: spacing.md,
		},
		grow: { flex: 1, gap: 2 },
		chevron: { color: colors.textFaint },
		figures: {
			flexDirection: "row",
			paddingHorizontal: spacing.sm,
			paddingVertical: spacing.md,
		},
		figuresStacked: { padding: spacing.md, gap: spacing.sm },
		figure: { flex: 1, alignItems: "center", gap: 2 },
		figureLine: {
			flexDirection: "row-reverse",
			justifyContent: "space-between",
			alignItems: "center",
			gap: spacing.md,
		},
		number: { fontVariant: ["tabular-nums"] },
		bestMark: {
			minWidth: 34,
			height: 34,
			alignItems: "center",
			justifyContent: "center",
		},
		handicapStacked: { flexDirection: "column", alignItems: "flex-start" },
		stackedText: { gap: 2 },
		handicap: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			padding: spacing.md,
		},
	});
