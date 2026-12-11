import { useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { haptics } from "../../../feedback/haptics";
import { fmt, useI18n } from "../../../i18n";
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
	flightQuickStrokes,
	isOtherResult,
	pickStrokes,
	type ScoreDraft,
	type ScoreDraftPatch,
	stepOther,
} from "./score-model";

/** Below this the name needs the avatar's and gaps' room (iPhone SE). */
const NARROW_WIDTH = 390;
const BUTTON = 40;
/** The least height of a player's row. */
export const FLIGHT_ROW_HEIGHT = 64;

/** Another player's hole in one row: one tap for a score, ⋯ for the rest. */
export function FlightRow({
	name,
	initial,
	members,
	par,
	draft,
	detail,
	expanded,
	onExpandedChange,
	onChange,
}: {
	name: string;
	initial?: string;
	/** The players of a team. */
	members?: string;
	par: number;
	draft: ScoreDraft;
	/** "+1 stroke · net 4". */
	detail: string;
	/** The ⋯ part is open. Held by the sheet, which redraws its rows. */
	expanded: boolean;
	onExpandedChange: (expanded: boolean) => void;
	onChange: (patch: ScoreDraftPatch) => void;
}) {
	const { t } = useI18n();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const narrow = useWindowDimensions().width < NARROW_WIDTH;
	// Once a name needs its own line it keeps it, so the row never flips back.
	// A new text size redraws the row, which measures the name again.
	const [stacked, setStacked] = useState(false);
	const other = isOtherResult(draft, par);

	const set = (patch: ScoreDraftPatch) => {
		haptics.selectionChanged();
		onChange(patch);
	};
	const button = (selected: boolean, pressed: boolean) => [
		styles.button,
		selected && styles.selected,
		pressed && styles.pressed,
	];
	const digit = (selected: boolean) => [
		styles.digit,
		selected && styles.selectedText,
	];

	return (
		<View>
			<View
				style={[
					styles.row,
					narrow && styles.rowNarrow,
					stacked && styles.rowStacked,
				]}
			>
				<View
					style={[
						styles.identity,
						narrow && styles.identityNarrow,
						!stacked && styles.identityInline,
					]}
				>
					<PlayerAvatar name={name} initial={initial} size={narrow ? 28 : 34} />
					<View style={styles.text}>
						<AppText
							variant="control"
							// A long guest name wraps between words. When a word does
							// not fit beside the buttons, the name takes a line of
							// its own above them instead of being cut mid-word.
							numberOfLines={stacked ? 2 : undefined}
							onTextLayout={(event) => {
								const lines = event.nativeEvent.lines.map((l) => l.text);
								if (!stacked && (lines.length > 2 || splitsWord(lines)))
									setStacked(true);
							}}
							accessibilityLabel={name}
							maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
						>
							{name}
						</AppText>
						{members ? (
							<AppText
								variant="caption"
								numberOfLines={2}
								maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
							>
								{members}
							</AppText>
						) : null}
						{detail ? (
							<AppText
								variant="caption"
								// "+2 strokes · net 3 · 4 pt" beside the buttons.
								numberOfLines={3}
								maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
							>
								{detail}
							</AppText>
						) : null}
					</View>
				</View>
				<View
					style={styles.buttons}
					accessibilityRole="radiogroup"
					accessibilityLabel={fmt(t.score.strokesFor, { name })}
				>
					{flightQuickStrokes(par).map((n) => {
						const selected = !draft.nr && draft.strokes === n;
						return (
							<Pressable
								key={n}
								onPress={() => {
									set(pickStrokes(draft, n));
									onExpandedChange(false);
								}}
								accessibilityRole="radio"
								accessibilityLabel={`${name}: ${n}`}
								accessibilityState={{ checked: selected }}
								// A second tap clears it (pickStrokes).
								accessibilityHint={selected ? t.score.clearHint : undefined}
								hitSlop={HIT_SLOP}
								style={({ pressed }) => button(selected, pressed)}
							>
								<AppText
									variant="control"
									maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
									style={digit(selected)}
								>
									{n}
								</AppText>
							</Pressable>
						);
					})}
					<Pressable
						onPress={() => onExpandedChange(!expanded)}
						accessibilityRole="button"
						accessibilityLabel={fmt(t.score.otherFor, { name })}
						accessibilityValue={
							other
								? {
										text: draft.nr ? t.score.pickedUp : String(draft.strokes),
									}
								: undefined
						}
						accessibilityState={{ expanded, selected: other }}
						hitSlop={HIT_SLOP}
						style={({ pressed }) => button(other, pressed)}
					>
						<AppText
							variant="control"
							maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
							style={digit(other)}
						>
							{draft.nr ? "–" : other ? draft.strokes : "⋯"}
						</AppText>
					</Pressable>
				</View>
			</View>
			{expanded ? (
				<View style={styles.other}>
					<Pressable
						onPress={() => set({ nr: !draft.nr })}
						accessibilityRole="switch"
						accessibilityLabel={`${name}: ${t.score.pickedUp}`}
						accessibilityState={{ checked: draft.nr }}
						style={({ pressed }) => [
							styles.pickedUp,
							draft.nr && styles.selected,
							pressed && styles.pressed,
						]}
					>
						<AppText
							variant="label"
							maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
							style={digit(draft.nr)}
						>
							{t.score.pickedUp}
						</AppText>
					</Pressable>
					<View style={styles.stepper}>
						<RoundButton
							label={fmt(t.common.decrease, {
								label: fmt(t.score.strokesFor, { name }),
							})}
							glyph="−"
							size={BUTTON}
							background={colors.surface2}
							disabled={!draft.nr && draft.strokes === 1}
							onPress={() =>
								set({
									strokes: stepOther(draft, par, -1),
									nr: false,
								})
							}
						/>
						<AppText
							variant="title"
							maxFontSizeMultiplier={CIRCLE_FONT_SCALE}
							accessibilityLiveRegion="polite"
							style={styles.value}
						>
							{draft.nr ? "–" : (draft.strokes ?? "–")}
						</AppText>
						<RoundButton
							label={fmt(t.common.increase, {
								label: fmt(t.score.strokesFor, { name }),
							})}
							glyph="+"
							size={BUTTON}
							background={colors.surface2}
							onPress={() =>
								set({ strokes: stepOther(draft, par, 1), nr: false })
							}
						/>
					</View>
				</View>
			) : null}
		</View>
	);
}

/**
 * Whether wrapping broke a word across lines ("Maximili" / "aan"): a line
 * that ends in a letter, not a space or hyphen, followed by another line.
 */
export function splitsWord(lines: readonly string[]): boolean {
	return lines.some(
		(line, i) => i < lines.length - 1 && /[^\s\-‐–]$/.test(line),
	);
}

const HIT_SLOP = { top: 10, bottom: 10, left: 2, right: 2 };

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		row: {
			minHeight: FLIGHT_ROW_HEIGHT,
			flexDirection: "row",
			alignItems: "center",
			gap: 10,
			paddingLeft: 12,
			paddingRight: 10,
			paddingVertical: spacing.xs,
		},
		rowNarrow: { gap: 6, paddingLeft: spacing.sm, paddingRight: spacing.sm },
		// The name on its own line, the buttons under it on the right.
		rowStacked: {
			flexDirection: "column",
			alignItems: "flex-end",
			paddingVertical: spacing.sm,
		},
		identity: {
			alignSelf: "stretch",
			minWidth: 0,
			flexDirection: "row",
			alignItems: "center",
			gap: 10,
		},
		identityNarrow: { gap: 6 },
		identityInline: { flex: 1 },
		text: { flex: 1, minWidth: 0, gap: 1 },
		buttons: { flexDirection: "row", gap: spacing.xs },
		button: {
			width: BUTTON,
			height: BUTTON,
			borderRadius: BUTTON / 2,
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
		other: {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
			gap: spacing.sm,
			paddingHorizontal: 12,
			paddingBottom: 12,
		},
		pickedUp: {
			minHeight: metrics.hitTarget,
			justifyContent: "center",
			paddingHorizontal: spacing.md,
			borderRadius: radius.pill,
			backgroundColor: colors.bg,
		},
		stepper: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
		value: {
			minWidth: 40,
			textAlign: "center",
			fontVariant: ["tabular-nums"],
		},
	});
