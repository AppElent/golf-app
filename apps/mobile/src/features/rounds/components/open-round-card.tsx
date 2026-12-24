import { holeLabel } from "@fairway/core/format";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import { radius, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { AppText } from "../../../ui/text";
import { STACK_FONT_SCALE } from "../../../ui/text-scale";
import type { ActiveRound } from "../use-active-round";
import { openRoundBadge } from "./round-row-model";

/**
 * The open round on Home and Rounds (APP-2061): its "In progress · 2/18"
 * badge with the running score, the course and the hole. A tap opens Play.
 * Finished without signal, it waits for sync (APP-1244) and a tap opens its
 * scorecard, read-only, in round detail (APP-2152).
 */
export function OpenRoundCard({
	active,
	disabled = false,
	finishWaiting = false,
}: {
	active: ActiveRound;
	/** While the round is being discarded: a slow discard still lands, and
	 *  would take new scores with it. */
	disabled?: boolean;
	/** Finished on this phone; the finish waits in the outbox. */
	finishWaiting?: boolean;
}) {
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const { t } = useI18n();
	const { fontScale } = useWindowDimensions();
	const stacked = fontScale >= STACK_FONT_SCALE;
	const badge = openRoundBadge(active, t);
	const simulated = active.round.simulated === true;
	const hole = finishWaiting
		? t.outbox.finishedWaiting
		: fmt(t.home.resumeDetail, {
				hole: holeLabel(active.holes[active.round.currentHoleIndex]?.ref ?? ""),
			});
	const badgeText = [
		finishWaiting ? t.outbox.waitingBadge : badge.text,
		badge.score,
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<Pressable
			testID="open-round"
			accessibilityRole="button"
			accessibilityLabel={[
				simulated ? t.home.resumeSimulation : null,
				finishWaiting ? t.outbox.waitingBadge : badge.spoken,
				active.course.name,
				hole,
			]
				.filter(Boolean)
				.join(". ")}
			accessibilityHint={
				finishWaiting ? t.rounds.openWaitingHint : t.rounds.openRoundHint
			}
			disabled={disabled}
			accessibilityState={{ disabled }}
			onPress={() =>
				finishWaiting
					? router.push({
							pathname: "/rounds/[roundId]",
							params: { roundId: active.round._id },
						})
					: router.push("/play")
			}
			style={({ pressed }) => [
				styles.card,
				stacked && styles.stacked,
				pressed && styles.pressed,
			]}
		>
			{/* A new view when the layout switches. React Native keeps the size
			    Yoga cached along the old direction, and `flex: 1` reuses it: the
			    height in the column became the width in the row (APP-1549). */}
			<View
				key={stacked ? "above" : "beside"}
				style={[styles.text, !stacked && styles.beside]}
			>
				{simulated ? (
					<AppText variant="label" style={styles.eyebrow}>
						{t.home.resumeSimulation}
					</AppText>
				) : null}
				<View style={styles.badge}>
					<AppText variant="label" style={styles.badgeText}>
						{badgeText}
					</AppText>
				</View>
				<AppText variant="heading" style={styles.onAccent}>
					{active.course.name}
				</AppText>
				<AppText variant="footnote" style={styles.onAccent}>
					{hole}
				</AppText>
			</View>
			<AppText variant="control" style={styles.onAccent}>
				{finishWaiting ? t.scorecard.title : t.home.resume}
			</AppText>
		</Pressable>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		card: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			padding: spacing.md,
			borderRadius: radius.contentCard,
			backgroundColor: colors.accentFill,
		},
		stacked: { flexDirection: "column", alignItems: "stretch" },
		pressed: { opacity: 0.85 },
		text: { gap: spacing.xs },
		beside: { flex: 1 },
		eyebrow: { color: colors.onAccent, opacity: 0.8 },
		badge: {
			alignSelf: "flex-start",
			paddingHorizontal: spacing.sm,
			paddingVertical: 2,
			borderRadius: radius.pill,
			backgroundColor: colors.onAccent,
		},
		badgeText: {
			color: colors.accentFill,
			fontWeight: "600",
			fontVariant: ["tabular-nums"],
		},
		onAccent: { color: colors.onAccent },
	});
