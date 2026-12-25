import { holeLabel } from "@fairway/core/format";
import { formatVsPar, nineRanges } from "@fairway/core/scoring";
import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import {
	Pressable,
	type StyleProp,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewProps,
	type ViewStyle,
} from "react-native";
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
import type { GameCell, GameRow } from "../formats/game-text";
import { SCORE_FILLS } from "./score-fill";
import {
	type CardFairway,
	type CardHole,
	type CardPlayerRow,
	type CardStatRows,
	type CardStats,
	type CardStatTotals,
	statTotals,
} from "./scorecard-model";

const ROW = 34;
const GAME_ROW = 32;
const STAT_ROW = 26;
const DOT = 4;
/** Room above a score cell for the stroke dots and the 2 pt that keep them off the fill. */
const DOTS_ROOM = DOT + 2;
/** Nine cells share the card's width, so their numbers can only grow this much. */
const GRID_FONT_SCALE = 1.2;
/** Name and total columns; a single nine's total column fits "Totaal". */
const COLUMNS = { name: 42, total: 30 };
const SOLO_COLUMNS = { name: 38, total: 44 };
/** Names this short nearly fit their column; "Team 1" and "Team 2" must stay apart. */
const FIT_NAME = 6;
/** The stat rows under a side's scores, in this order. */
const STAT_KEYS = [
	"putts",
	"fairway",
	"green",
	"bunker",
	"penalties",
] as const satisfies readonly (keyof CardStatRows)[];
type StatKey = "toPar" | (typeof STAT_KEYS)[number];
const FAIRWAY_SYMBOLS = {
	hit: { ios: "arrow.up", android: "arrow_upward" },
	left: { ios: "arrow.up.left", android: "north_west" },
	right: { ios: "arrow.up.right", android: "north_east" },
	miss: { ios: "xmark", android: "close" },
} as const;

/** The holes of one block of the grid, each nine with its own total column. */
interface Block {
	nines: { from: number; to: number; nine: number }[];
	/** All 18 holes in one row, with a Total column after Out and In. */
	wide: boolean;
}

const HIDDEN: ViewProps = {
	accessibilityElementsHidden: true,
	importantForAccessibility: "no-hide-descendants",
};

/**
 * The hole-by-hole scorecard, as wide as the card it is in. With `onHolePress`
 * every cell is a button; without it a screen reader gets one element per side
 * per nine. From `STACK_FONT_SCALE` the names and totals move to a line of
 * their own, so nine cells get the whole width. In landscape an 18-hole round
 * is one row of holes with Out, In and Total (APP-1319).
 */
export function ScorecardGrid({
	holes,
	players,
	rows,
	stats = [],
	received,
	gameRows = [],
	currentHole,
	waitingHoles,
	onHolePress,
}: {
	holes: readonly CardHole[];
	players: readonly { name: string }[];
	rows: readonly CardPlayerRow[];
	/** The stat rows under each side's scores; null or absent shows none. */
	stats?: readonly (CardStats | null)[];
	/** Strokes per side and hole, drawn as dots; left out when they don't matter. */
	received?: readonly (readonly number[])[];
	/** What the holes did in the game, under the players. */
	gameRows?: readonly GameRow[];
	currentHole?: number;
	/** Holes saved without signal, not yet on the server: a dot (APP-1244). */
	waitingHoles?: ReadonlySet<number>;
	onHolePress?: (holeIndex: number) => void;
}) {
	const { t, locale } = useI18n();
	const styles = useThemedStyles(createStyles);
	const { width, height, fontScale } = useWindowDimensions();
	const large = fontScale >= STACK_FONT_SCALE;
	const ranges = nineRanges(holes.length);
	const solo = ranges.length === 1;
	const wide = !large && !solo && width > height;
	const blocks: Block[] = wide
		? [{ nines: ranges.map((r, nine) => ({ ...r, nine })), wide }]
		: ranges.map((r, nine) => ({ nines: [{ ...r, nine }], wide }));
	const columns = large ? null : solo ? SOLO_COLUMNS : COLUMNS;
	const readOnly = !onHolePress;
	const label = (i: number) => holeLabel(holes[i].ref);
	const nineName = (nine: number) =>
		solo ? t.scorecard.total : nine === 0 ? t.scorecard.out : t.scorecard.in;
	const statName: Record<StatKey, string> = t.scorecard.stats;

	const strokesHint = (p: number, i: number) => {
		const count = received?.[p]?.[i] ?? 0;
		if (count === 0) return undefined;
		// A plus handicap gives strokes back on the easiest holes.
		const copy = count > 0 ? t.formats.getsStroke : t.formats.givesStroke;
		return fmt(plural(locale, Math.abs(count), copy), {
			name: players[p].name,
		});
	};
	const spokenStats = (p: number, i: number) => {
		const cell = stats[p]?.cells[i];
		if (!cell) return [];
		const spoken = t.scorecard.statsSpoken;
		const { toPar } = cell;
		return [
			toPar === null
				? null
				: toPar === 0
					? spoken.running.even
					: fmt(toPar > 0 ? spoken.running.over : spoken.running.under, {
							count: Math.abs(toPar),
						}),
			cell.putts === null ? null : plural(locale, cell.putts, spoken.putts),
			cell.fairway && spoken.fairway[cell.fairway],
			cell.green === null
				? null
				: cell.green
					? spoken.green.hit
					: spoken.green.miss,
			cell.bunker ? spoken.bunker : null,
			cell.penalties > 0
				? plural(locale, cell.penalties, spoken.penalties)
				: null,
		];
	};
	const spokenCell = (p: number, i: number) => {
		const { nr, missing, strokes } = rows[p].cells[i];
		if (nr)
			return [t.scorecard.pickedUp, ...spokenStats(p, i)]
				.filter(Boolean)
				.join(", ");
		if (missing) return fmt(t.scorecard.missing, { name: players[p].name });
		if (strokes === null) return t.scorecard.notPlayed;
		return [
			plural(locale, strokes, t.scorecard.strokesSpoken),
			...spokenStats(p, i),
		]
			.filter(Boolean)
			.join(", ");
	};
	// Read-only, the header with the waiting dot is hidden: the row says it.
	const spokenScore = (p: number, i: number) =>
		waitingHoles?.has(i)
			? `${spokenCell(p, i)}, ${t.outbox.waitingBadge}`
			: spokenCell(p, i);
	const spokenRow = (p: number, block: Block) =>
		fmt(t.scorecard.rowSpoken, {
			name: players[p].name,
			nine: block.nines
				.map(({ nine }) =>
					[nineName(nine), rows[p].nines[nine] || null]
						.filter(Boolean)
						.join(" "),
				)
				.join(", "),
			holes: block.nines
				.flatMap(({ from, to }) => range(from, to))
				.map((i) =>
					fmt(t.scorecard.holeSpoken, {
						n: label(i),
						score: spokenScore(p, i),
					}),
				)
				.join("; "),
		});
	const editLabel = (p: number, i: number) =>
		[
			fmt(t.scorecard.editHole, { n: label(i) }),
			// A missing score already names its player.
			rows[p].cells[i].missing ? null : players[p].name,
			spokenCell(p, i),
		]
			.filter(Boolean)
			.join(", ");

	return (
		<View style={styles.nines}>
			{blocks.map((block) => {
				const { nines } = block;
				const first = nines[0];
				const holePar = (from: number, to: number) =>
					range(from, to).reduce((sum, i) => sum + holes[i].par, 0);
				const par = holePar(first.from, nines[nines.length - 1].to);
				// Portrait: the nine's own total closes the row. Wide: each nine's
				// total follows its holes, and the round's total closes the row.
				const cellsWith = (
					cell: (i: number) => ReactNode,
					nineTotal: (n: (typeof nines)[number]) => ReactNode,
				) =>
					nines.flatMap((n) => [
						...range(n.from, n.to).map(cell),
						block.wide ? (
							<TotalColumn key={`total-${n.nine}`} columns={columns}>
								{nineTotal(n)}
							</TotalColumn>
						) : null,
					]);
				const rowTotal = (
					nineTotal: (n: (typeof nines)[number]) => ReactNode,
					grand: ReactNode,
				) => (block.wide ? grand : nineTotal(first));
				const total = (p: number) => rows[p].nines[first.nine] || "";
				const scoreTotal = (p: number, n: (typeof nines)[number]) =>
					rows[p].nines[n.nine] || "";
				return (
					<View key={first.from}>
						{large ? (
							<View
								{...(readOnly ? HIDDEN : undefined)}
								style={styles.aboveRow}
							>
								<AppText variant="secondary">
									{fmt(t.scorecard.nineLine, {
										nine: nineName(first.nine),
										par,
									})}
								</AppText>
								{rows.length === 1 ? (
									<AppText style={[styles.total, styles.aboveTotal]}>
										{total(0)}
									</AppText>
								) : null}
							</View>
						) : null}
						<Line
							{...(readOnly ? HIDDEN : undefined)}
							columns={columns}
							style={styles.headRow}
							name={<GridText strong>{t.scorecard.hole}</GridText>}
							total={
								<GridText strong fit>
									{rowTotal((n) => nineName(n.nine), t.scorecard.totalShort)}
								</GridText>
							}
						>
							{cellsWith(
								(i) => (
									<Cell
										key={i}
										onPress={onHolePress && (() => onHolePress(i))}
										label={[
											fmt(t.scorecard.editHole, { n: label(i) }),
											waitingHoles?.has(i) ? t.outbox.waitingBadge : null,
										]
											.filter(Boolean)
											.join(", ")}
										style={i === currentHole && styles.current}
									>
										<GridText strong>{label(i)}</GridText>
										{waitingHoles?.has(i) ? (
											<View testID={`waiting-${i}`} style={styles.waitingDot} />
										) : null}
									</Cell>
								),
								(n) => (
									<GridText strong fit>
										{nineName(n.nine)}
									</GridText>
								),
							)}
						</Line>
						<Line
							{...(readOnly ? HIDDEN : undefined)}
							columns={columns}
							name={<GridText>{t.scorecard.par}</GridText>}
							total={
								<GridText>
									{rowTotal((n) => holePar(n.from, n.to), par)}
								</GridText>
							}
						>
							{cellsWith(
								(i) => (
									<View key={i} style={styles.cell}>
										<GridText>{holes[i].par}</GridText>
									</View>
								),
								(n) => (
									<GridText>{holePar(n.from, n.to)}</GridText>
								),
							)}
						</Line>
						{rows.map((row, p) => {
							const side = stats[p];
							return (
								<View
									// biome-ignore lint/suspicious/noArrayIndexKey: players are fixed at round start
									key={p}
									accessible={readOnly}
									accessibilityLabel={
										readOnly ? spokenRow(p, block) : undefined
									}
								>
									{large && rows.length > 1 ? (
										<View style={styles.aboveRow}>
											<AppText style={styles.sideName}>
												{players[p].name}
											</AppText>
											<AppText style={[styles.total, styles.aboveTotal]}>
												{total(p)}
											</AppText>
										</View>
									) : null}
									<Line
										columns={columns}
										name={
											<GridText strong fit={players[p].name.length <= FIT_NAME}>
												{players[p].name}
											</GridText>
										}
										total={
											<TotalText>
												{rowTotal((n) => scoreTotal(p, n), row.total || "")}
											</TotalText>
										}
									>
										{cellsWith(
											(i) => (
												<Cell
													key={i}
													onPress={onHolePress && (() => onHolePress(i))}
													label={editLabel(p, i)}
													hint={strokesHint(p, i)}
													style={received && styles.underDots}
												>
													<StrokeDots count={received?.[p]?.[i] ?? 0} />
													<ScoreCell cell={row.cells[i]} />
												</Cell>
											),
											(n) => (
												<TotalText>{scoreTotal(p, n)}</TotalText>
											),
										)}
									</Line>
									{side ? (
										<View
											testID={`stats-${p}`}
											// Read-only, the side's element reads them per hole;
											// played, each score's button does.
											{...(readOnly ? undefined : HIDDEN)}
											style={styles.statBlock}
										>
											{(["toPar", ...STAT_KEYS] as const)
												.filter((key) => key === "toPar" || side.rows[key])
												.map((key) => {
													const totals = (from: number, to: number) =>
														statTotals(side, from, to);
													return (
														<View key={key}>
															{large ? (
																<View
																	style={[styles.aboveRow, styles.statAbove]}
																>
																	<StatText>{statName[key]}</StatText>
																	<View style={styles.aboveTotal}>
																		<StatTotal
																			stat={key}
																			totals={totals(first.from, first.to)}
																		/>
																	</View>
																</View>
															) : null}
															<Line
																testID={`stat-${key}`}
																columns={columns}
																style={styles.statLine}
																name={<StatText fit>{statName[key]}</StatText>}
																total={
																	<StatTotal
																		stat={key}
																		totals={
																			block.wide
																				? totals(0, holes.length)
																				: totals(first.from, first.to)
																		}
																	/>
																}
															>
																{cellsWith(
																	(i) => (
																		<View
																			key={i}
																			style={[styles.cell, styles.statCell]}
																		>
																			<StatCell
																				stat={key}
																				cell={side.cells[i]}
																			/>
																		</View>
																	),
																	(n) => (
																		<StatTotal
																			stat={key}
																			totals={totals(n.from, n.to)}
																		/>
																	),
																)}
															</Line>
														</View>
													);
												})}
										</View>
									) : null}
								</View>
							);
						})}
						{gameRows.map(({ label: name, cells }, g) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: one row per side, fixed order
							<View key={g} style={styles.gameRow}>
								{large ? (
									<AppText variant="secondary" style={styles.gameName}>
										{name}
									</AppText>
								) : null}
								<Line
									columns={columns}
									style={styles.gameLine}
									name={
										<GridText fit={name.length <= FIT_NAME}>{name}</GridText>
									}
								>
									{cellsWith(
										(i) => (
											<View key={i} style={[styles.cell, styles.gameCell]}>
												<GameChip cell={cells[i]} />
											</View>
										),
										() => null,
									)}
								</Line>
							</View>
						))}
					</View>
				);
			})}
		</View>
	);
}

/** A picked-up hole in a stat row. */
const PICKED_UP = "–";

const range = (from: number, to: number) =>
	Array.from({ length: to - from }, (_, i) => from + i);

/** A nine's total column in the middle of a wide row. */
function TotalColumn({
	columns,
	children,
}: {
	columns: { name: number; total: number } | null;
	children: ReactNode;
}) {
	const styles = useThemedStyles(createStyles);
	if (!columns) return null;
	return (
		<View style={[styles.totalCell, styles.midTotal, { width: columns.total }]}>
			{children}
		</View>
	);
}

function TotalText({ children }: { children: ReactNode }) {
	const styles = useThemedStyles(createStyles);
	return (
		<AppText
			numberOfLines={1}
			adjustsFontSizeToFit
			maxFontSizeMultiplier={GRID_FONT_SCALE}
			style={styles.total}
		>
			{children}
		</AppText>
	);
}

function StatText({
	fit,
	strong,
	children,
}: {
	fit?: boolean;
	strong?: boolean;
	children: ReactNode;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<AppText
			variant="caption"
			numberOfLines={1}
			adjustsFontSizeToFit={fit}
			maxFontSizeMultiplier={GRID_FONT_SCALE}
			style={[styles.tabular, styles.statText, strong && styles.statStrong]}
		>
			{children}
		</AppText>
	);
}

/** One hole of a stat row; "–" on a picked-up hole. */
function StatCell({
	stat,
	cell,
}: {
	stat: StatKey;
	cell: CardStats["cells"][number];
}) {
	const styles = useThemedStyles(createStyles);
	// A pick-up's tee shot and green still count; its other rows read "–".
	if (cell.nr && stat !== "fairway" && stat !== "green")
		return <StatText>{PICKED_UP}</StatText>;
	if (stat === "fairway" && cell.fairway === null) return null;
	switch (stat) {
		case "toPar":
			return cell.toPar === null ? null : (
				<StatText fit>{formatVsPar(cell.toPar)}</StatText>
			);
		case "putts":
			return cell.putts === null ? null : <StatText>{cell.putts}</StatText>;
		case "fairway":
			return <FairwayMark fairway={cell.fairway as CardFairway} />;
		case "green":
			return cell.green === null ? null : (
				<View
					testID={cell.green ? "green-hit" : "green-missed"}
					style={[styles.mark, cell.green ? styles.markOn : styles.markOff]}
				/>
			);
		case "bunker":
			return cell.bunker ? (
				<View testID="bunker" style={[styles.mark, styles.markOn]} />
			) : null;
		case "penalties":
			return cell.penalties > 0 ? <StatText>{cell.penalties}</StatText> : null;
	}
}

function FairwayMark({ fairway }: { fairway: CardFairway }) {
	const colors = useTokens();
	return (
		<View testID={`fairway-${fairway}`}>
			<SymbolView
				name={FAIRWAY_SYMBOLS[fairway]}
				size={12}
				weight="bold"
				tintColor={fairway === "hit" ? colors.text : colors.textMuted}
			/>
		</View>
	);
}

function StatTotal({
	stat,
	totals,
}: {
	stat: StatKey;
	totals: CardStatTotals;
}) {
	const value = totals[stat];
	if (value === null) return null;
	const text =
		stat === "toPar"
			? formatVsPar(value)
			: stat === "fairway" || stat === "green"
				? `${value}%`
				: String(value);
	return (
		<StatText strong fit>
			{text}
		</StatText>
	);
}

/** One row: name, nine equal cells, total. Without `columns` only the cells. */
function Line({
	columns,
	name,
	total,
	style,
	children,
	...rest
}: ViewProps & {
	columns: { name: number; total: number } | null;
	name: ReactNode;
	total?: ReactNode;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<View {...rest} style={[styles.line, style]}>
			{columns ? (
				<View style={[styles.name, { width: columns.name }]}>{name}</View>
			) : null}
			{children}
			{columns ? (
				<View style={[styles.totalCell, { width: columns.total }]}>
					{total}
				</View>
			) : null}
		</View>
	);
}

/** One of a row's nine cells: a button when there is something to edit. */
function Cell({
	onPress,
	label,
	hint,
	style,
	children,
}: {
	onPress?: () => void;
	/** What the button says; a read-only row speaks for its cells. */
	label: string;
	hint?: string;
	style?: StyleProp<ViewStyle>;
	children: ReactNode;
}) {
	const styles = useThemedStyles(createStyles);
	return onPress ? (
		<Pressable
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityHint={hint}
			style={[styles.cell, style]}
		>
			{children}
		</Pressable>
	) : (
		<View style={[styles.cell, style]}>{children}</View>
	);
}

function GridText({
	strong,
	fit,
	children,
}: {
	strong?: boolean;
	/** Shrinks instead of truncating, without a lower limit on iOS: short text only. */
	fit?: boolean;
	children: ReactNode;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<AppText
			variant="footnote"
			numberOfLines={1}
			adjustsFontSizeToFit={fit}
			maxFontSizeMultiplier={GRID_FONT_SCALE}
			style={[styles.tabular, strong && styles.strong]}
		>
			{children}
		</AppText>
	);
}

/**
 * Handicap strokes on a hole: a dot each above the score, filled for a stroke
 * received and hollow for one a plus handicap gives back.
 */
function StrokeDots({ count }: { count: number }) {
	const styles = useThemedStyles(createStyles);
	if (count === 0) return null;
	return (
		<View testID="stroke-dots" style={styles.dots} pointerEvents="none">
			{Array.from({ length: Math.abs(count) }, (_, i) => (
				<View
					// biome-ignore lint/suspicious/noArrayIndexKey: identical dots
					key={i}
					testID={count > 0 ? "stroke-dot" : "stroke-dot-given"}
					style={[styles.dot, count < 0 && styles.dotGiven]}
				/>
			))}
		</View>
	);
}

function GameChip({ cell }: { cell: GameCell | null }) {
	const styles = useThemedStyles(createStyles);
	if (!cell) return null;
	return (
		<View
			accessible
			accessibilityLabel={cell.spoken}
			style={[styles.chip, styles[CHIP_STYLES[cell.tone]]]}
		>
			<AppText
				variant="caption"
				numberOfLines={1}
				adjustsFontSizeToFit
				maxFontSizeMultiplier={1.1}
				style={[
					styles.chipText,
					cell.tone === "accent" && styles.onAccent,
					cell.tone === "ink" && styles.onInk,
					cell.tone === "plain" && styles.plainText,
				]}
			>
				{cell.text}
			</AppText>
		</View>
	);
}

const CHIP_STYLES = {
	accent: "chipAccent",
	ink: "chipInk",
	outline: "chipOutline",
	dashed: "chipDashed",
	plain: "chipPlain",
} as const;

/**
 * A result in its colour step: a filled circle under par, a filled square over
 * par, the bare number on par. "–" is a picked-up hole, "?" a missing score.
 */
function ScoreCell({
	cell: { strokes, step, nr, missing },
}: {
	cell: CardPlayerRow["cells"][number];
}) {
	const styles = useThemedStyles(createStyles);
	const colors = useTokens();
	const fill = step && SCORE_FILLS[step];
	return (
		<View
			testID={fill ? `fill-${step}` : undefined}
			style={[
				styles.score,
				fill && {
					backgroundColor: colors[fill.fill],
					borderRadius: fill.round ? radius.pill : radius.sm,
				},
			]}
		>
			<AppText
				numberOfLines={1}
				maxFontSizeMultiplier={GRID_FONT_SCALE}
				style={[
					styles.tabular,
					fill && [styles.onFill, { color: colors[fill.ink] }],
					missing && styles.missing,
				]}
			>
				{nr ? "–" : missing ? "?" : strokes}
			</AppText>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		nines: { gap: 14 },
		line: { flexDirection: "row", alignItems: "center", minHeight: ROW },
		headRow: {
			borderBottomWidth: StyleSheet.hairlineWidth,
			borderBottomColor: colors.separator,
		},
		gameRow: {
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.separator,
		},
		gameLine: { minHeight: GAME_ROW },
		statBlock: {
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.separator,
			paddingVertical: 2,
		},
		statLine: { minHeight: STAT_ROW },
		statCell: { minHeight: STAT_ROW },
		statAbove: { paddingVertical: 2 },
		statText: { color: colors.textMuted },
		statStrong: { color: colors.text, fontWeight: "700" },
		/** Out in a wide row: a little room on both sides of the total. */
		midTotal: { paddingRight: 4 },
		/** A green or bunker mark: a dot when made, a ring when missed. */
		mark: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5 },
		markOn: { backgroundColor: colors.text, borderColor: colors.text },
		markOff: { borderColor: colors.textMuted },
		gameCell: { minHeight: GAME_ROW },
		gameName: { paddingTop: spacing.xs },
		/** The large text sizes: what the name and total columns held. */
		aboveRow: {
			flexDirection: "row",
			flexWrap: "wrap",
			alignItems: "baseline",
			columnGap: spacing.md,
			paddingVertical: spacing.xs,
		},
		aboveTotal: { marginLeft: "auto" },
		sideName: { flexShrink: 1, fontWeight: "700" },
		name: { paddingRight: 2 },
		totalCell: { alignItems: "flex-end" },
		total: { fontWeight: "800", fontVariant: ["tabular-nums"] },
		cell: {
			flex: 1,
			alignSelf: "stretch",
			minHeight: ROW,
			paddingHorizontal: 1,
			alignItems: "center",
			justifyContent: "center",
		},
		// Every cell of a row with dots, so its numbers stay on one line.
		underDots: {
			justifyContent: "flex-start",
			paddingTop: DOTS_ROOM,
			paddingBottom: 2,
		},
		current: { backgroundColor: colors.accentDim, borderRadius: radius.sm },
		waitingDot: {
			position: "absolute",
			top: 2,
			right: 2,
			width: 6,
			height: 6,
			borderRadius: 3,
			backgroundColor: colors.warn,
		},
		score: {
			width: "100%",
			// Keeps a row a row on a wide screen.
			maxWidth: 36,
			aspectRatio: 1,
			alignItems: "center",
			justifyContent: "center",
		},
		dots: {
			position: "absolute",
			top: 0,
			left: 0,
			right: 0,
			flexDirection: "row",
			justifyContent: "center",
			gap: 2,
		},
		dot: {
			width: DOT,
			height: DOT,
			borderRadius: DOT / 2,
			backgroundColor: colors.accent,
		},
		dotGiven: {
			backgroundColor: "transparent",
			borderWidth: 1,
			borderColor: colors.accent,
		},
		chip: {
			alignSelf: "stretch",
			height: 20,
			alignItems: "center",
			justifyContent: "center",
			borderRadius: radius.sm,
			borderWidth: 1.5,
		},
		chipAccent: {
			backgroundColor: colors.accentFill,
			borderColor: colors.accentFill,
		},
		chipInk: { backgroundColor: colors.text, borderColor: colors.text },
		chipOutline: { borderColor: colors.text },
		chipDashed: { borderColor: colors.text, borderStyle: "dashed" },
		chipPlain: { borderColor: "transparent" },
		chipText: {
			color: colors.text,
			fontWeight: "700",
			fontVariant: ["tabular-nums"],
		},
		onAccent: { color: colors.onAccent },
		onInk: { color: colors.bg },
		plainText: { color: colors.textMuted },
		strong: { color: colors.text, fontWeight: "700" },
		tabular: { fontVariant: ["tabular-nums"] },
		onFill: { fontWeight: "700" },
		missing: { color: colors.danger, fontWeight: "700" },
	});
