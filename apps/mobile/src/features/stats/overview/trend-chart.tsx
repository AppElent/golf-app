import type { DifferentialPoint } from "@fairway/core/handicap";
import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import {
	type AccessibilityActionEvent,
	Pressable,
	StyleSheet,
	useWindowDimensions,
	View,
} from "react-native";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";
import type { Id } from "../../../convex/api";
import { dateLocale, fmt, plural, useI18n } from "../../../i18n";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	type as typeRamp,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { AppText } from "../../../ui/text";
import { STACK_FONT_SCALE } from "../../../ui/text-scale";
import {
	PLOT_HEIGHT,
	roundsKey,
	selectedIndex,
	slotAt,
	type TrendSelection,
	tickLabel,
	trendPlot,
} from "./trend-model";

export interface TrendRound {
	_id: Id<"rounds">;
	startedAt: number;
	courseName: string;
	differential: number | null;
}

/** Tick labels stop growing here: they share the width with 20 points. */
const MAX_TICK_SCALE = 2;
const TICK_BOX = 48;
/** From here a course name no longer fits beside its differential. */
const STACK_ROUND_SCALE = 2;

/**
 * The last 20 differentials, oldest left and better up: filled when they count
 * towards the would-be index, which runs through them as a line. A tap selects
 * a round; the row under the chart opens it.
 */
export function TrendChart({
	points,
	index,
}: {
	/** Oldest first, at least 3. */
	points: readonly DifferentialPoint<TrendRound>[];
	/** The current would-be index, for the spoken summary. */
	index: number;
}) {
	const router = useRouter();
	const { t, locale, numbers } = useI18n();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const { width: windowWidth, fontScale } = useWindowDimensions();
	// The card's width until the layout says otherwise, so nothing jumps.
	const [width, setWidth] = useState(
		windowWidth - 2 * (metrics.screenGutter + spacing.md),
	);
	const [selection, setSelection] = useState<TrendSelection | null>(null);

	const tickSize =
		typeRamp.caption.fontSize *
		Math.min(Math.max(fontScale, 1), MAX_TICK_SCALE);
	const gutter = Math.max(
		fontScale >= STACK_FONT_SCALE ? 34 : 26,
		tickSize * 2,
	);
	const plotWidth = width - gutter;
	const plot = trendPlot(points, plotWidth, tickSize * 1.2);

	const selected = selectedIndex(points, selection);
	const select = (next: number) =>
		setSelection({
			rounds: roundsKey(points),
			index: Math.min(points.length - 1, Math.max(0, next)),
		});

	const { round, differential, counts } = points[selected];
	const stackedRound = fontScale >= STACK_ROUND_SCALE;
	const counting = plural(
		locale,
		points.filter((p) => p.counts).length,
		t.stats.trendCounting,
	);
	const countsText = counts ? t.stats.roundCounts : t.stats.roundDoesNotCount;
	const date = new Date(round.startedAt).toLocaleDateString(
		dateLocale(locale),
		{ day: "numeric", month: "short" },
	);
	const roundSpoken = fmt(t.stats.trendRoundSpoken, {
		course: round.courseName,
		date,
		differential: numbers.handicap(differential),
		counts: countsText,
	});
	const onAction = ({ nativeEvent }: AccessibilityActionEvent) => {
		if (nativeEvent.actionName === "increment") select(selected + 1);
		if (nativeEvent.actionName === "decrement") select(selected - 1);
	};

	return (
		<>
			<View
				testID="trend-chart"
				accessible
				accessibilityRole="adjustable"
				accessibilityLabel={fmt(t.stats.trendSpoken, {
					index: numbers.handicap(index),
					n: points.length,
					counting,
					best: numbers.handicap(
						Math.min(...points.map((p) => p.differential)),
					),
				})}
				accessibilityValue={{ text: roundSpoken }}
				accessibilityActions={[
					{ name: "increment" },
					{ name: "decrement" },
					// Handled, so a double tap does not become a tap in the middle.
					{ name: "activate" },
				]}
				onAccessibilityAction={onAction}
				style={styles.chart}
			>
				<View style={styles.ends}>
					<AppText variant="caption">{t.stats.trendCaption}</AppText>
					<AppText variant="caption" style={styles.end}>
						{t.stats.trendBetter}
					</AppText>
				</View>
				{/* A press, not a touch: a scroll that starts here selects nothing. */}
				<Pressable
					testID="trend-plot"
					accessible={false}
					onPress={({ nativeEvent }) =>
						select(slotAt(nativeEvent.locationX, plotWidth, points.length))
					}
					onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
					style={styles.plot}
				>
					<Svg width={width} height={PLOT_HEIGHT} pointerEvents="none">
						{plot.ticks.map(({ value, y }) => (
							<Line
								key={value}
								x1={0}
								x2={plotWidth}
								y1={y}
								y2={y}
								stroke={colors.separator}
								strokeWidth={1}
							/>
						))}
						<Rect
							x={plot.points[selected].x - plot.bandWidth / 2}
							y={0}
							width={plot.bandWidth}
							height={PLOT_HEIGHT}
							rx={6}
							fill={colors.accentDim}
						/>
						{plot.line ? (
							<Path
								d={plot.line}
								stroke={colors.text}
								strokeWidth={2}
								strokeLinecap="round"
								strokeLinejoin="round"
								fill="none"
							/>
						) : null}
						{plot.points.map(({ x, y }, i) => {
							const isSelected = i === selected;
							const r = isSelected ? 6 : 4.5;
							return points[i].counts ? (
								<Circle
									key={points[i].round._id}
									cx={x}
									cy={y}
									r={r}
									fill={colors.accentFill}
									stroke={colors.surface}
									strokeWidth={1.5}
								/>
							) : (
								<Circle
									key={points[i].round._id}
									cx={x}
									cy={y}
									r={r - 0.75}
									fill={colors.surface}
									// On the band `chartOther` is below 3:1.
									stroke={isSelected ? colors.textMuted : colors.chartOther}
									strokeWidth={2}
								/>
							);
						})}
					</Svg>
					{plot.ticks.map(({ value, y }) => (
						<View
							key={value}
							pointerEvents="none"
							style={[styles.tick, { top: y - TICK_BOX / 2 }]}
						>
							<AppText
								variant="caption"
								maxFontSizeMultiplier={MAX_TICK_SCALE}
								style={styles.number}
							>
								{tickLabel(value)}
							</AppText>
						</View>
					))}
				</Pressable>
				<View style={[styles.ends, { paddingRight: gutter }]}>
					<AppText variant="caption">
						{fmt(t.stats.trendStart, { n: points.length })}
					</AppText>
					<AppText variant="caption" style={styles.end}>
						{t.stats.trendEnd}
					</AppText>
				</View>
			</View>

			<View
				style={styles.legend}
				accessibilityElementsHidden
				importantForAccessibility="no-hide-descendants"
			>
				<Legend swatch={<View style={styles.dot} />} text={counting} />
				<Legend
					swatch={<View style={styles.ring} />}
					text={t.stats.trendOther}
				/>
				<Legend
					swatch={<View style={styles.line} />}
					text={t.stats.trendLine}
				/>
			</View>

			<View style={styles.separator}>
				<Pressable
					testID="trend-round"
					onPress={() => router.push(`/rounds/${round._id}`)}
					accessibilityRole="button"
					accessibilityLabel={fmt(t.stats.trendOpenRound, {
						round: roundSpoken,
					})}
					style={({ pressed }) => [
						styles.round,
						!stackedRound && styles.roundInline,
						pressed && styles.pressed,
					]}
				>
					{/* A new view when the layout switches: React Native keeps the size
					    Yoga cached along the old direction, and `flex: 1` would reuse
					    the height in the column as the width in the row (APP-1554). */}
					<View
						key={stackedRound ? "above" : "beside"}
						style={!stackedRound && styles.roundText}
					>
						<AppText style={styles.course}>{round.courseName}</AppText>
						<AppText variant="footnote">
							{fmt(t.stats.trendRound, { date, counts: countsText })}
						</AppText>
					</View>
					<View style={styles.roundValue}>
						<AppText variant="row" style={styles.number}>
							{numbers.handicap(differential)}
						</AppText>
						<AppText variant="row" style={styles.chevron}>
							›
						</AppText>
					</View>
				</Pressable>
			</View>
		</>
	);
}

function Legend({ swatch, text }: { swatch: ReactNode; text: string }) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.legendItem}>
			{swatch}
			<AppText variant="caption">{text}</AppText>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		chart: { gap: spacing.xs },
		ends: {
			flexDirection: "row",
			flexWrap: "wrap",
			justifyContent: "space-between",
			columnGap: spacing.sm,
		},
		// Stays at its own end when large text wraps the line.
		end: { marginLeft: "auto", textAlign: "right" },
		plot: { height: PLOT_HEIGHT },
		tick: {
			position: "absolute",
			right: 0,
			height: TICK_BOX,
			justifyContent: "center",
		},
		number: { fontVariant: ["tabular-nums"] },
		legend: {
			flexDirection: "row",
			flexWrap: "wrap",
			columnGap: 14,
			rowGap: spacing.xs,
		},
		legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
		dot: {
			width: 9,
			height: 9,
			borderRadius: radius.pill,
			backgroundColor: colors.accentFill,
		},
		ring: {
			width: 9,
			height: 9,
			borderRadius: radius.pill,
			borderWidth: 2,
			borderColor: colors.chartOther,
		},
		line: {
			width: 16,
			height: 2,
			borderRadius: radius.pill,
			backgroundColor: colors.text,
		},
		separator: {
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.separator,
		},
		// To the card's edges, so the pressed fill has no loose corners.
		round: {
			minHeight: 64,
			paddingVertical: spacing.sm,
			paddingHorizontal: spacing.md,
			marginHorizontal: -spacing.md,
		},
		roundInline: { flexDirection: "row", alignItems: "center", gap: 12 },
		pressed: { backgroundColor: colors.surface2 },
		roundText: { flex: 1, gap: 2 },
		roundValue: {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
			gap: 12,
		},
		course: { fontWeight: "600" },
		chevron: { color: colors.textFaint },
	});
