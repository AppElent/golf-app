import { holeLabel } from "@fairway/core/format";
import { qualifyingLines } from "@fairway/core/round-complete";
import { useMutation } from "convex/react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { api } from "../../../convex/api";
import { convexErrorMessage } from "../../../convex/error-message";
import { haptics } from "../../../feedback/haptics";
import { dateLocale, fmt, useI18n } from "../../../i18n";
import { spacing, type Tokens, useThemedStyles } from "../../../theme";
import { FormSection, FormSwitchRow } from "../../../ui/form";
import { InsetSection } from "../../../ui/inset-section";
import { AppText } from "../../../ui/text";
import { STACK_FONT_SCALE } from "../../../ui/text-scale";
import { useToast } from "../../../ui/toast";
import type { RoundDetail } from "../history/use-round-summary";

/**
 * The qualifying card (APP-1250): what GOLF.NL's scorecard asks for, in large
 * type, so the golfer can type it over hole by hole; and a switch to mark
 * the scores as entered there. Fairway sends nothing to GOLF.NL.
 */
export function QualifyingSection({
	detail,
	scores,
}: {
	detail: RoundDetail;
	/** The owner's result per hole in card order: strokes (null for a
	 *  pick-up or no result) and whether the hole has a result at all. */
	scores: readonly { strokes: number | null; played: boolean }[];
}) {
	const { t, locale } = useI18n();
	const styles = useThemedStyles(createStyles);
	const stacked = useWindowDimensions().fontScale >= STACK_FONT_SCALE;
	const toast = useToast();
	const setEntered = useMutation(
		api.rounds.setQualifyingEntered,
	).withOptimisticUpdate((store, { roundId, entered }) => {
		const current = store.getQuery(api.rounds.detail, { roundId });
		if (!current?.round.qualifying) return;
		store.setQuery(
			api.rounds.detail,
			{ roundId },
			{
				...current,
				round: {
					...current.round,
					qualifying: {
						marker: current.round.qualifying.marker,
						...(entered ? { enteredAt: Date.now() } : {}),
					},
				},
			},
		);
	});
	const { round, course, tee, holes } = detail;
	const qualifying = round.qualifying;
	if (!qualifying) return null;
	const copy = t.complete.qualifying;
	const lines = qualifyingLines(holes, scores, holeLabel);
	const date = new Date(round.startedAt).toLocaleDateString(
		dateLocale(locale),
		{ day: "numeric", month: "long", year: "numeric" },
	);
	const playing = round.players[0]?.playingHandicap;
	const facts = [
		{ label: copy.marker, value: qualifying.marker },
		...(playing === undefined
			? []
			: [{ label: copy.playingHandicap, value: String(playing) }]),
	];

	async function toggle(next: boolean) {
		haptics.selectionChanged();
		try {
			await setEntered({ roundId: round._id, entered: next });
		} catch (e) {
			toast.error(convexErrorMessage(e, copy.error));
		}
	}

	return (
		<View style={styles.root}>
			<InsetSection
				header={copy.title}
				footer={[
					copy.footer,
					lines.some((line) => line.strokes === null && !line.unplayed)
						? copy.pickedUp
						: null,
					lines.some((line) => line.unplayed) ? copy.unplayedNote : null,
				]
					.filter(Boolean)
					.join(" ")}
			>
				<View style={styles.head}>
					<AppText variant="heading">{course.name}</AppText>
					<AppText variant="secondary">
						{[date, round.loopLabel, tee.name].filter(Boolean).join(" · ")}
					</AppText>
					{facts.map((fact) => (
						<View key={fact.label} style={styles.fact} accessible>
							<AppText variant="secondary">{fact.label}</AppText>
							<AppText variant="body" style={styles.factValue}>
								{fact.value}
							</AppText>
						</View>
					))}
				</View>
				<View style={styles.lines}>
					{lines.map((line) => {
						const name =
							line.pass === 2
								? fmt(copy.holeAgain, { hole: line.hole })
								: fmt(copy.hole, { hole: line.hole });
						const value = line.unplayed
							? copy.unplayed
							: (line.strokes ?? copy.pickedUpSpoken);
						return (
							<View
								key={line.key}
								// At large text sizes the label and strokes stack.
								style={[styles.line, stacked && styles.lineStacked]}
								accessible
								accessibilityLabel={`${name}: ${value}`}
							>
								<AppText variant="heading" style={styles.hole}>
									{name}
								</AppText>
								{line.unplayed ? (
									<AppText variant="secondary">{copy.unplayed}</AppText>
								) : (
									<AppText
										variant="metric"
										style={[styles.strokes, stacked && styles.strokesStacked]}
									>
										{line.strokes ?? "–"}
									</AppText>
								)}
							</View>
						);
					})}
				</View>
			</InsetSection>
			<FormSection>
				<FormSwitchRow
					label={copy.entered}
					value={qualifying.enteredAt !== undefined}
					onValueChange={(next) => void toggle(next)}
				/>
			</FormSection>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		root: { gap: spacing.md },
		head: { gap: spacing.xs, paddingBottom: spacing.sm },
		fact: {
			flexDirection: "row",
			justifyContent: "space-between",
			flexWrap: "wrap",
			gap: spacing.sm,
		},
		factValue: { fontVariant: ["tabular-nums"] },
		lines: {
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.separator,
		},
		line: {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "space-between",
			paddingVertical: spacing.xs,
			borderBottomWidth: StyleSheet.hairlineWidth,
			borderBottomColor: colors.separator,
		},
		lineStacked: { flexDirection: "column", alignItems: "flex-start" },
		strokesStacked: { textAlign: "left" },
		hole: { flexShrink: 1 },
		strokes: {
			fontVariant: ["tabular-nums"],
			minWidth: 44,
			textAlign: "right",
		},
	});
