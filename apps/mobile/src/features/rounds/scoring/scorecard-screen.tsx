import {
	Stack,
	useLocalSearchParams,
	usePreventRemove,
	useRouter,
} from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSubmit } from "../../../convex/use-submit";
import { fmt, useI18n } from "../../../i18n";
import {
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { GhostButton } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm-dialog";
import { FormScreen } from "../../../ui/form";
import { InsetSection } from "../../../ui/inset-section";
import { NavHeader } from "../../../ui/nav-header";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { useEndSimulation } from "../../simulation/mode/use-end-simulation";
import { NoActiveRound } from "../components/no-active-round";
import { ScorecardGrid } from "../components/scorecard-grid";
import { cardRows, cardStatsBySide } from "../components/scorecard-model";
import { useScorecardRotation } from "../components/scorecard-rotation";
import { discardRoundQuestion } from "../discard-round-question";
import { StandingBox } from "../formats/game-boxes";
import { GameTotals } from "../formats/game-totals";
import { useGame } from "../formats/use-game";
import { useOptionalOutbox } from "../outbox/outbox-context";
import { queuedHoles } from "../outbox/outbox-model";
import { useAbandonRound } from "../use-abandon-round";
import { useActiveRound } from "../use-active-round";
import { useFinishRound } from "./use-finish-round";

export function ScorecardScreen() {
	const { t, locale } = useI18n();
	const router = useRouter();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const confirm = useConfirm();
	const active = useActiveRound();
	const outbox = useOptionalOutbox();
	const endSimulation = useEndSimulation();
	const finish = useFinishRound();
	const game = useGame();
	// The open-round reminder opens this screen to finish its round
	// (APP-2062): once per opening, as soon as the live round is known, and
	// only when it is still that round. Another round, a practice round or
	// none just shows the scorecard.
	const { finish: finishRoundId } = useLocalSearchParams<{ finish?: string }>();
	const asked = useRef(false);
	useEffect(() => {
		if (!finishRoundId || asked.current || active === undefined) return;
		asked.current = true;
		if (
			active &&
			!active.round.simulated &&
			active.round._id === finishRoundId &&
			finish.canFinish(active)
		) {
			void finish.finishRound(active, active.scores);
		}
	}, [finishRoundId, active, finish]);
	useScorecardRotation();
	const abandon = useAbandonRound();
	const submit = useSubmit();
	// Discarding deletes the round with its scores, so until it settles nothing
	// here leads back to entering them. `submit` stays pending after a success;
	// `abandoned` lifts the hold then, so the screen can close.
	const [abandoned, setAbandoned] = useState(false);
	const abandoning = submit.pending && !abandoned;
	usePreventRemove(abandoning, () => {});

	// Memoized: a new options object per render re-renders the header.
	const headerOptions = useMemo(
		() => ({
			// Opaque: iOS lights up its own header once the content sits under it,
			// which half a point does after a larger text size and back.
			headerStyle: { backgroundColor: colors.bg },
			headerShadowVisible: false,
		}),
		[colors.bg],
	);
	const header = (
		<>
			<NavHeader
				title={t.scorecard.title}
				left={{
					label: t.common.done,
					onPress: () => router.back(),
					disabled: abandoning,
				}}
				right={
					active
						? {
								label: t.handicapTable.title,
								// A label this long pushes the title off-centre on small phones.
								icon: "tablecells",
								onPress: () => router.push("/handicap-table"),
							}
						: undefined
				}
			/>
			<Stack.Screen options={headerOptions} />
		</>
	);
	if (active === undefined) {
		return (
			<View style={{ flex: 1, padding: spacing.lg }}>
				{header}
				<SkeletonList rows={4} leading={false} />
			</View>
		);
	}
	if (active === null) {
		return (
			<>
				{header}
				<NoActiveRound title={t.play.noRound} closeLabel={t.common.done} />
			</>
		);
	}

	const { round, holes, scores, course } = active;
	const { sides, received, ...text } = game(round, holes, scores);
	const rows = cardRows(holes, scores, received);
	const standing = text.cardStanding();
	const tiles = rows.map((row, side) => text.comparedTotal(side) ?? row);
	const totals = text.totals();
	const pending = finish.pending || submit.pending;
	const error = finish.error ?? submit.error;
	const roundId = round._id;
	const waiting = queuedHoles(outbox?.entries ?? [], roundId);

	async function onAbandon() {
		const ok = await confirm(discardRoundQuestion({ scores }, t, locale));
		if (!ok) return;
		await submit.run(() => abandon({ roundId }), {
			errorFallback: t.scorecard.abandonError,
			onSuccess: () => {
				setAbandoned(true);
				if (round.simulated) endSimulation();
				router.dismissAll();
			},
		});
	}

	return (
		<>
			{header}
			<FormScreen
				avoidKeyboard={false}
				primaryAction={{
					label: finish.label(active),
					onPress: () => void finish.finishRound(active, scores),
					loading: finish.pending,
					disabled: pending || !finish.canFinish(active),
				}}
			>
				<View style={styles.heading}>
					<AppText variant="heading">{course.name}</AppText>
					{round.loopLabel ? (
						<AppText variant="secondary">{round.loopLabel}</AppText>
					) : null}
				</View>
				<View style={styles.totals}>
					{sides.map((side, p) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: sides are fixed at round start
						<View key={p} style={styles.total}>
							<AppText variant="label" numberOfLines={1}>
								{side.name}
							</AppText>
							<AppText variant="title" style={styles.totalNumber}>
								{tiles[p].scored > 0 ? tiles[p].total : "–"}
							</AppText>
							<AppText variant="footnote">
								{[
									tiles[p].toPar,
									round.format === "stableford"
										? fmt(t.scorecard.points, { n: rows[p].points })
										: null,
								]
									.filter(Boolean)
									.join(" · ")}
							</AppText>
						</View>
					))}
				</View>
				{standing ? <StandingBox {...standing} /> : null}
				<InsetSection>
					<ScorecardGrid
						holes={holes}
						players={sides}
						rows={rows}
						stats={cardStatsBySide(holes, scores, rows, round.startHoleIndex)}
						received={standing ? received : undefined}
						gameRows={text.cardRows()}
						currentHole={round.currentHoleIndex}
						waitingHoles={waiting}
						onHolePress={
							abandoning
								? undefined
								: (hole) =>
										router.push({
											pathname: "/score",
											params: { hole: String(hole) },
										})
						}
					/>
				</InsetSection>
				{totals ? <GameTotals {...totals} /> : null}
				{error ? (
					<AppText
						selectable
						accessibilityRole="alert"
						style={{ color: colors.danger }}
					>
						{error}
					</AppText>
				) : null}
				<GhostButton
					label={t.scorecard.abandon}
					onPress={() => void onAbandon()}
					loading={submit.pending}
					disabled={pending}
					tone="danger"
				/>
			</FormScreen>
		</>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		heading: { gap: spacing.xs },
		totals: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
		total: {
			flexGrow: 1,
			flexBasis: 140,
			padding: spacing.md,
			gap: spacing.xs,
			backgroundColor: colors.surface,
			borderRadius: radius.lg,
		},
		totalNumber: { fontVariant: ["tabular-nums"] },
	});
