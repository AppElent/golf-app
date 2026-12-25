import { useRouter } from "expo-router";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import type { Id } from "../../../convex/api";
import { fmt, useI18n } from "../../../i18n";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
} from "../../../theme";
import { AppText } from "../../../ui/text";
import { STACK_FONT_SCALE } from "../../../ui/text-scale";
import { leakCount } from "./leak-model";
import { useLeak } from "./use-leak";

/**
 * "Grootste lek" at the end of a finished round's scorecard: that round's leak
 * against the best rounds, opening the leak detail. Nothing under 5 finished
 * rounds, nor for a round in play or a scramble. `card` draws it on a card of
 * its own (Round complete) instead of under a scorecard; `onBeforeOpen` runs
 * before the detail opens (Round complete saves its note and closes itself
 * first), and false from it keeps the detail closed.
 */
export function RoundLeakLine({
	roundId,
	card = false,
	onBeforeOpen,
}: {
	roundId: Id<"rounds">;
	card?: boolean;
	onBeforeOpen?: () => boolean | Promise<boolean>;
}) {
	const router = useRouter();
	const { t, locale, numbers } = useI18n();
	const styles = useThemedStyles(createStyles);
	const stacked = useWindowDimensions().fontScale >= STACK_FONT_SCALE;
	const state = useLeak(roundId);
	if (state?.round === undefined) return null;
	const leak = state.round;

	const count = leak
		? leakCount(locale, t.leak, leak.category, leak.events)
		: null;
	const base = leak ? numbers.decimal(leak.baseline) : null;
	return (
		<Pressable
			onPress={async () => {
				if (onBeforeOpen && !(await onBeforeOpen())) return;
				router.push(
					leak ? `/rounds/leak?category=${leak.category}` : "/rounds/leak",
				);
			}}
			accessibilityRole="button"
			accessibilityLabel={
				leak && count && base
					? fmt(t.leak.roundSpoken, { count, base })
					: t.leak.roundNoLeakSpoken
			}
			style={({ pressed }) => [
				styles.line,
				card && styles.card,
				pressed && styles.pressed,
			]}
		>
			<View style={styles.text}>
				<View style={stacked ? null : styles.top}>
					<AppText variant="secondary">{t.leak.roundLine}</AppText>
					<AppText
						style={[
							styles.value,
							!stacked && styles.right,
							leak ? styles.bad : null,
						]}
					>
						{count ?? t.leak.roundNoLeak}
					</AppText>
				</View>
				<AppText variant="footnote">
					{base ? fmt(t.leak.roundLeakSub, { base }) : t.leak.roundNoLeakSub}
				</AppText>
			</View>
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
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		line: {
			flexDirection: "row",
			alignItems: "center",
			gap: 10,
			minHeight: metrics.rowMinHeight,
			marginTop: 2,
			paddingTop: 10,
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.separator,
		},
		card: {
			marginTop: 0,
			paddingVertical: spacing.sm,
			paddingHorizontal: spacing.md,
			borderTopWidth: 0,
			borderRadius: radius.lg,
			backgroundColor: colors.surface,
		},
		pressed: { opacity: 0.6 },
		text: { flex: 1, gap: 2 },
		top: {
			flexDirection: "row",
			justifyContent: "space-between",
			gap: spacing.md,
		},
		value: { fontWeight: "600", flexShrink: 1 },
		right: { textAlign: "right" },
		bad: { color: colors.danger },
		chevron: { color: colors.textFaint },
	});
