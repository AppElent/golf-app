import { derivedGir, hasFairway, hasTeeClub } from "@fairway/core/round";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { haptics } from "../../../feedback/haptics";
import { fmt, useI18n } from "../../../i18n";
import {
	showActionSheet,
	showAlert,
} from "../../../monitoring/native-presentation";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { AppText } from "../../../ui/text";
import { PlayerAvatar } from "./player-avatar";
import { CIRCLE_FONT_SCALE, RoundButton } from "./round-button";
import {
	fewerPutts,
	longestResult,
	ownerQuickStrokes,
	quickScoreLabel,
	resultBadge,
	type ScoreDraft,
	type ScoreDraftPatch,
} from "./score-model";
import { TeeShotBands } from "./tee-shot-bands";

/** The account owner's hole: score, tee shot, putts, bunker and penalties. */
export function OwnerScoreCard({
	name,
	par,
	draft,
	bag,
	received,
	stableford,
	stacked,
	game,
	onChange,
}: {
	name: string;
	par: number;
	draft: ScoreDraft;
	/** The clubs the tee club menu offers. */
	bag: readonly { name: string }[];
	/** Handicap strokes on this hole. */
	received: number;
	stableford: boolean;
	/**
	 * The result always goes under the name, and the avatar gives its width to
	 * the name. The card's height then follows the result.
	 */
	stacked: boolean;
	/** `hasPoints`: its holes earn points, once every player has a score. */
	game?: { points: number | null; hasPoints: boolean };
	onChange: (patch: ScoreDraftPatch) => void;
}) {
	const { t } = useI18n();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const strokes = draft.strokes ?? par;
	// The result's own line comes out of the space around the big number, so the
	// other players keep their room on an iPhone SE. Compact until measured: a
	// card that starts too tall makes the sheet think no player fits under it.
	const [resultUnder, setResultUnder] = useState(true);
	const compact = resultUnder && !stacked;

	const setStrokes = (next: number) => {
		haptics.selectionChanged();
		onChange({ strokes: next, nr: false });
	};
	const togglePickedUp = () => {
		haptics.selectionChanged();
		onChange({ nr: !draft.nr });
	};
	const openMenu = () => {
		const action = draft.nr ? t.score.undoPickedUp : t.score.pickedUp;
		if (Platform.OS === "ios") {
			showActionSheet(
				{ options: [action, t.common.cancel], cancelButtonIndex: 1 },
				(index) => index === 0 && togglePickedUp(),
			);
			return;
		}
		showAlert(name, undefined, [
			{ text: action, onPress: togglePickedUp },
			{ text: t.common.cancel, style: "cancel" },
		]);
	};

	const context = { par, received, stableford, copy: t.score };
	const result = resultBadge({ ...context, draft, game });
	const more = (
		<RoundButton
			label={t.score.more}
			glyph="⋯"
			size={34}
			background={colors.surface}
			onPress={openMenu}
		/>
	);

	return (
		<View style={[styles.card, compact && styles.cardCompact]}>
			{stacked ? (
				<View style={styles.headStacked}>
					<AppText variant="row">{name}</AppText>
					<View style={[styles.head, styles.resultLine]}>
						<ResultBadge text={result} rounded />
						{more}
					</View>
				</View>
			) : (
				<View style={styles.head}>
					<PlayerAvatar name={name} size={34} />
					<NameAndResult
						name={name}
						result={result}
						longest={longestResult({
							...context,
							game: game && {
								points: game.hasPoints ? (game.points ?? 0) : null,
							},
						})}
						under={resultUnder}
						onUnderChange={setResultUnder}
					/>
					{more}
				</View>
			)}

			<View style={styles.hero}>
				<RoundButton
					label={fmt(t.common.decrease, { label: t.score.strokes })}
					glyph="−"
					size={52}
					background={colors.surface2}
					disabled={!draft.nr && strokes <= 1}
					// Back from picked up: the score it had.
					onPress={() => setStrokes(draft.nr ? strokes : strokes - 1)}
				/>
				<Pressable
					onLongPress={togglePickedUp}
					accessibilityRole="text"
					accessibilityLabel={`${t.score.strokes}: ${draft.nr ? t.score.pickedUp : strokes}`}
					accessibilityHint={t.score.pickedUpHint}
					accessibilityLiveRegion="polite"
					style={styles.heroValue}
				>
					<AppText
						variant="hero"
						maxFontSizeMultiplier={1.1}
						style={[styles.heroNumber, compact && styles.heroNumberCompact]}
					>
						{draft.nr ? "–" : strokes}
					</AppText>
				</Pressable>
				<RoundButton
					label={fmt(t.common.increase, { label: t.score.strokes })}
					glyph="+"
					size={52}
					background={colors.surface2}
					onPress={() => setStrokes(draft.nr ? strokes : strokes + 1)}
				/>
			</View>

			<View
				style={styles.quickRow}
				accessibilityRole="radiogroup"
				accessibilityLabel={fmt(t.score.strokesFor, { name })}
			>
				{ownerQuickStrokes(par).map((n) => {
					const selected = !draft.nr && strokes === n;
					return (
						<Pressable
							key={n}
							onPress={() => setStrokes(n)}
							accessibilityRole="radio"
							accessibilityLabel={quickScoreLabel(n, par, t.score)}
							accessibilityState={{ checked: selected }}
							hitSlop={{ top: 2, bottom: 2 }}
							style={({ pressed }) => [
								styles.quick,
								selected && styles.selected,
								pressed && styles.pressed,
							]}
						>
							<AppText
								variant="control"
								maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
								style={[styles.digit, selected && styles.selectedText]}
							>
								{n}
							</AppText>
						</Pressable>
					);
				})}
			</View>

			{hasFairway(par) ? (
				<TeeShotBands
					draft={draft}
					bag={hasTeeClub(par) ? bag : null}
					onChange={onChange}
				/>
			) : null}

			<View style={styles.tiles}>
				<CountTile
					label={t.score.putts}
					value={draft.putts}
					startAt={2}
					onDecrease={(putts) => onChange({ putts: fewerPutts(putts) })}
					onChange={(putts) => onChange({ putts })}
				/>
				<View style={styles.tile}>
					<AppText
						variant="caption"
						numberOfLines={1}
						maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
						style={styles.tileLabel}
						importantForAccessibility="no"
						accessibilityElementsHidden
					>
						{t.score.bunker.toUpperCase()}
					</AppText>
					<Pressable
						onPress={() => {
							haptics.selectionChanged();
							onChange({ bunker: !draft.bunker });
						}}
						accessibilityRole="switch"
						accessibilityLabel={t.score.bunker}
						accessibilityState={{ checked: draft.bunker }}
						style={({ pressed }) => [
							styles.toggle,
							draft.bunker && styles.toggleOn,
							pressed && styles.pressed,
						]}
					>
						<SymbolView
							name={{
								ios: draft.bunker ? "checkmark" : "xmark",
								android: draft.bunker ? "check" : "close",
							}}
							size={14}
							tintColor={draft.bunker ? colors.onSand : colors.textMuted}
						/>
						<AppText
							variant="label"
							maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
							style={draft.bunker ? styles.toggleTextOn : styles.toggleText}
						>
							{draft.bunker ? t.score.yes : t.score.no}
						</AppText>
					</Pressable>
				</View>
				<CountTile
					label={t.score.penalties}
					value={draft.penalties}
					onChange={(penalties) => onChange({ penalties })}
				/>
			</View>
			{derivedGir(par, draft) === false ? (
				<View style={{ gap: spacing.xs }}>
					<AppText variant="label">{t.stats.miss.toUpperCase()}</AppText>
					<View
						accessibilityRole="radiogroup"
						accessibilityLabel={t.stats.direction}
						style={{
							flexDirection: stacked ? "column" : "row",
							gap: spacing.xs,
						}}
					>
						{(["left", "short", "long", "right"] as const).map((side, i) => {
							const selected = draft.girMiss === side;
							return (
								<Pressable
									key={side}
									accessibilityRole="radio"
									// iOS does not read the radiogroup's name, so each option carries
									// it; otherwise Left and Right sound like the tee shot's.
									accessibilityLabel={`${t.stats.miss}, ${t.stats[side]}`}
									accessibilityState={{ checked: selected }}
									onPress={() => {
										haptics.selectionChanged();
										onChange({ girMiss: selected ? null : side });
									}}
									style={{
										flex: stacked ? undefined : 1,
										minHeight: 52,
										alignItems: "center",
										justifyContent: "center",
										borderRadius: radius.md,
										backgroundColor: selected ? colors.text : colors.surface2,
									}}
								>
									<AppText
										variant="label"
										style={{ color: selected ? colors.bg : colors.text }}
									>
										{side === "right"
											? `${t.stats.right} →`
											: `${["←", "↓", "↑"][i]} ${t.stats[side]}`}
									</AppText>
								</Pressable>
							);
						})}
					</View>
				</View>
			) : null}
		</View>
	);
}

/**
 * The result beside the name, or under it when the longest result of the hole
 * does not fit there. The room is that of the longest result, so the buttons
 * below stay in place while the score changes.
 */
function NameAndResult({
	name,
	result,
	longest,
	under,
	onUnderChange,
}: {
	name: string;
	result: string;
	longest: string;
	/** Where the row wrapped the result to, as `onUnderChange` reported it. */
	under: boolean;
	onUnderChange: (under: boolean) => void;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.nameAndResult}>
			<AppText variant="row" style={styles.name}>
				{name}
			</AppText>
			<View
				testID="result-room"
				style={styles.resultRoom}
				onLayout={(event) => onUnderChange(event.nativeEvent.layout.x === 0)}
			>
				<View
					style={styles.hidden}
					accessibilityElementsHidden
					importantForAccessibility="no-hide-descendants"
				>
					<ResultBadge text={longest} rounded={under} />
				</View>
				<View style={[styles.result, under && styles.resultUnder]}>
					<ResultBadge text={result} rounded={under} />
				</View>
			</View>
		</View>
	);
}

function ResultBadge({
	text,
	rounded,
}: {
	text: string;
	/** A pill's round ends would cut the corners of a wrapped result. */
	rounded: boolean;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={[styles.badge, rounded && styles.badgeRounded]}>
			<AppText variant="label" style={styles.badgeText}>
				{text}
			</AppText>
		</View>
	);
}

function CountTile({
	label,
	value,
	startAt = 1,
	onDecrease,
	onChange,
}: {
	label: string;
	/** null: not entered yet; the first + lands on `startAt`. */
	value: number | null;
	startAt?: number;
	/** Takes over −, also below zero. */
	onDecrease?: (value: number) => void;
	onChange: (value: number) => void;
}) {
	const { t } = useI18n();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const set = (next: number) => {
		haptics.selectionChanged();
		onChange(next);
	};
	const decrease = (from: number) => {
		if (!onDecrease) return set(from - 1);
		haptics.selectionChanged();
		onDecrease(from);
	};
	return (
		<View style={styles.tile}>
			<AppText
				variant="caption"
				numberOfLines={1}
				maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
				style={styles.tileLabel}
				importantForAccessibility="no"
				accessibilityElementsHidden
			>
				{label.toUpperCase()}
			</AppText>
			<View style={styles.count}>
				<RoundButton
					label={fmt(t.common.decrease, { label })}
					glyph="−"
					size={36}
					background={colors.surface}
					disabled={value === null || (value === 0 && !onDecrease)}
					onPress={() => value !== null && decrease(value)}
				/>
				<AppText
					variant="title"
					maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
					accessibilityLabel={`${label}: ${value ?? "–"}`}
					accessibilityLiveRegion="polite"
					style={styles.digitStrong}
				>
					{value ?? "–"}
				</AppText>
				<RoundButton
					label={fmt(t.common.increase, { label })}
					glyph="+"
					size={36}
					background={colors.surface}
					onPress={() => set(value === null ? startAt : value + 1)}
				/>
			</View>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		card: {
			backgroundColor: colors.surface,
			borderRadius: radius.contentCard,
			borderCurve: "continuous",
			padding: 14,
			gap: 12,
		},
		cardCompact: { gap: spacing.sm },
		head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
		headStacked: { gap: spacing.xs },
		resultLine: { justifyContent: "space-between" },
		nameAndResult: {
			flex: 1,
			flexDirection: "row",
			flexWrap: "wrap",
			alignItems: "center",
			columnGap: spacing.sm,
			rowGap: spacing.xs,
		},
		name: { flexGrow: 1, flexShrink: 1 },
		resultRoom: { flexShrink: 1 },
		hidden: { opacity: 0 },
		result: { ...StyleSheet.absoluteFill, alignItems: "flex-end" },
		resultUnder: { alignItems: "flex-start" },
		badge: {
			flexShrink: 1,
			backgroundColor: colors.accentDim,
			borderRadius: radius.pill,
			paddingHorizontal: 10,
			paddingVertical: spacing.xs,
		},
		badgeRounded: { borderRadius: radius.lg },
		badgeText: { color: colors.accentInk, fontWeight: "700" },
		hero: {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "center",
			gap: 28,
		},
		heroValue: {
			minWidth: 88,
			minHeight: metrics.hitTarget,
			alignItems: "center",
		},
		heroNumber: { fontVariant: ["tabular-nums"], lineHeight: 74 },
		// Only the empty part under the digits: a lower line height cuts them.
		heroNumberCompact: { marginBottom: -spacing.md },
		quickRow: {
			flexDirection: "row",
			justifyContent: "center",
			gap: spacing.sm,
		},
		quick: {
			width: 52,
			height: 40,
			borderRadius: radius.pill,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: colors.bg,
		},
		selected: { backgroundColor: colors.accentFill },
		selectedText: { color: colors.onAccent },
		pressed: { opacity: 0.7 },
		digit: {
			color: colors.textMuted,
			fontWeight: "700",
			fontVariant: ["tabular-nums"],
		},
		digitStrong: { fontVariant: ["tabular-nums"] },
		tiles: { flexDirection: "row", gap: spacing.sm },
		tile: {
			flex: 1,
			minHeight: 84,
			paddingVertical: spacing.sm,
			paddingHorizontal: 3,
			gap: 6,
			alignItems: "center",
			backgroundColor: colors.bg,
			borderRadius: 16,
			borderCurve: "continuous",
		},
		tileLabel: { fontWeight: "700", letterSpacing: 0.2 },
		count: {
			flex: 1,
			alignSelf: "stretch",
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-evenly",
		},
		toggle: {
			flex: 1,
			alignSelf: "stretch",
			minHeight: metrics.hitTarget,
			marginHorizontal: 3,
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "center",
			gap: 6,
			borderRadius: radius.lg,
			borderCurve: "continuous",
			backgroundColor: colors.surface,
		},
		toggleOn: { backgroundColor: colors.sand },
		toggleText: { color: colors.text },
		toggleTextOn: { color: colors.onSand },
	});
