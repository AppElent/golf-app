import { OWNER_INDEX } from "@fairway/core/round";
import { useLocalSearchParams, useRouter } from "expo-router";
import { type ComponentRef, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { dateLocale, fmt, useI18n } from "../../../i18n";
import { metrics, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { GhostButton } from "../../../ui/button";
import { EmptyState } from "../../../ui/empty-state";
import { InsetSection } from "../../../ui/inset-section";
import { NavHeader } from "../../../ui/nav-header";
import { AppText } from "../../../ui/text";
import { RoundLeakLine } from "../../stats/leak/round-leak-line";
import { qualifyingStatus } from "../complete/qualifying-model";
import { QualifyingSection } from "../complete/qualifying-section";
import { ScorecardGrid } from "../components/scorecard-grid";
import { cardStatsBySide } from "../components/scorecard-model";
import { useScorecardRotation } from "../components/scorecard-rotation";
import { formatName } from "../formats/game-text";
import { GameResultCard } from "../formats/game-totals";
import { LiveShareRow } from "../live-share/live-share-row";
import { useOptionalOutbox } from "../outbox/outbox-context";
import { finishWaits, queuedHoles, withOutbox } from "../outbox/outbox-model";
import { useFinishWaitingRound } from "../outbox/use-finish-waiting-round";
import { RoundDetailSkeleton } from "./round-detail-skeleton";
import { RoundNotes } from "./round-notes";
import { RoundRecapCard } from "./round-recap-card";
import { RoundScoreCard } from "./round-score-card";
import { shareRound } from "./round-share";
import { ShareCard } from "./share-card";
import { useDeleteRound } from "./use-delete-round";
import { type RoundDetail, useRoundSummary } from "./use-round-summary";

export function RoundDetailScreen() {
	const { t } = useI18n();
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const { roundId } = useLocalSearchParams<{ roundId: string }>();
	useScorecardRotation();
	const detail = useQuery(api.rounds.detail, {
		roundId: roundId as Id<"rounds">,
	});
	// Finished without signal, its finish still queued (APP-2152): the round
	// as it will be, with its queued holes, read-only until the outbox drains.
	// Offline the server's answer may never come: the active round's last
	// copy needs none. Finished elsewhere meanwhile, the server's detail
	// takes the queued writes the same way, and stays read-only too.
	const outbox = useOptionalOutbox();
	const entries = outbox?.entries ?? [];
	const pending = finishWaits(entries, roundId);
	const finishWaiting = useFinishWaitingRound();
	const live = finishWaiting?.round._id === roundId ? finishWaiting : null;
	const waiting =
		live ?? (pending && detail ? withOutbox(detail, entries) : null);
	// "Synced" for this round's own waiting finish landing (APP-2163), by the
	// replay or a late live answer, even when it landed before this screen
	// mounted: not for a refused finish (the round stays active) or a later
	// drain of other writes.
	const landed =
		!pending &&
		outbox?.justSettled === roundId &&
		detail?.round.status === "finished";
	const header = <NavHeader title={t.rounds.detailTitle} />;

	if (waiting) {
		return (
			<RoundDetailBody
				detail={waiting}
				sync="waiting"
				waitingHoles={queuedHoles(entries, roundId)}
			/>
		);
	}

	if (detail === undefined) {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				{header}
				<RoundDetailSkeleton />
			</ScrollView>
		);
	}
	if (detail === null) {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				{header}
				<EmptyState
					title={t.rounds.notFound}
					body={t.rounds.emptyHint}
					action={{ label: t.common.back, onPress: () => router.back() }}
				/>
			</ScrollView>
		);
	}

	return <RoundDetailBody detail={detail} sync={landed ? "synced" : null} />;
}

/**
 * A round's figures, scorecard and actions. `sync` says where a round
 * finished without signal stands: `waiting` keeps it read-only (no notes, no
 * amend: the server has not finished it yet), `synced` confirms it landed.
 * `standalone` draws no navigator header, for the session gate's offline
 * fallback, which sits outside the Stack.
 */
export function RoundDetailBody({
	detail,
	sync = null,
	waitingHoles,
	standalone = false,
}: {
	detail: RoundDetail;
	sync?: "waiting" | "synced" | null;
	waitingHoles?: ReadonlySet<number>;
	standalone?: boolean;
}) {
	const { t, locale, numbers } = useI18n();
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const remove = useDeleteRound({ onDeleted: () => router.back() });
	const cardRef = useRef<ComponentRef<typeof View>>(null);
	const [editing, setEditing] = useState(false);
	const { round, course, tee, holes } = detail;
	const summary = useRoundSummary(detail);
	const {
		text,
		rows,
		recap,
		figures,
		result,
		notCounting,
		dateText,
		finished,
	} = summary;
	const amendedText =
		finished && round.amendedAt !== undefined
			? fmt(t.rounds.amendedOn, {
					date: new Date(round.amendedAt).toLocaleDateString(
						dateLocale(locale),
						{ day: "numeric", month: "long", year: "numeric" },
					),
				})
			: null;
	// A finished round's scores are fixed on the score sheet (APP-2065),
	// after "Scores wijzigen": until then the card reads as one row per nine.
	const waiting = sync === "waiting";
	// Waiting, the server has not got the finish (or these scores): nothing
	// to amend, annotate or delete until the outbox has drained.
	const settled = finished && !waiting;
	const editHole =
		settled && editing
			? (hole: number) =>
					router.push({
						pathname: "/score",
						params: { hole: String(hole), roundId: round._id },
					})
			: undefined;
	const onShare = () => shareRound(cardRef, summary.message, summary.fileName);

	return (
		<ScrollView
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.content}
			// The notes field sits low: keep it above the keyboard.
			automaticallyAdjustKeyboardInsets
			keyboardShouldPersistTaps="handled"
		>
			{standalone ? null : (
				<NavHeader
					title={t.rounds.detailTitle}
					right={
						recap.scored > 0
							? { label: t.rounds.share, onPress: onShare }
							: undefined
					}
				/>
			)}
			<View style={styles.heading}>
				<AppText variant="heading">{course.name}</AppText>
				<AppText variant="secondary">
					{[
						dateText,
						round.loopLabel,
						tee.name,
						formatName(round, t),
						waiting
							? t.outbox.waitingBadge
							: round.status === "active"
								? t.rounds.inProgress
								: null,
						qualifyingStatus(round.qualifying, t.complete),
					]
						.filter(Boolean)
						.join(" · ")}
				</AppText>
				{amendedText ? (
					<AppText variant="footnote">{amendedText}</AppText>
				) : null}
				{sync ? (
					<AppText
						testID="round-sync"
						variant="footnote"
						accessibilityLiveRegion="polite"
					>
						{waiting ? t.outbox.finishedWaiting : t.outbox.synced}
					</AppText>
				) : null}
			</View>
			{result ? <GameResultCard {...result} /> : null}
			<RoundScoreCard {...figures} />
			{notCounting ? (
				<AppText variant="footnote">{t.rounds.notCounting}</AppText>
			) : null}
			{settled ? (
				<GhostButton
					label={editing ? t.common.done : t.rounds.editScores}
					onPress={() => setEditing((on) => !on)}
				/>
			) : null}
			<InsetSection header={t.scorecard.title}>
				{editHole ? (
					<AppText
						variant="control"
						accessibilityLiveRegion="polite"
						style={styles.editHint}
					>
						{t.rounds.editHint}
					</AppText>
				) : null}
				<RoundRecapCard
					recap={recap}
					holes={holes}
					vsPar={numbers.vsPar}
					grid={
						<ScorecardGrid
							holes={holes}
							players={text.sides}
							rows={rows}
							stats={cardStatsBySide(
								holes,
								detail.scores,
								rows,
								round.startHoleIndex,
							)}
							received={text.standing ? text.received : undefined}
							gameRows={text.cardRows()}
							waitingHoles={waitingHoles}
							onHolePress={editHole}
						/>
					}
					footer={settled ? <RoundLeakLine roundId={round._id} /> : null}
				/>
			</InsetSection>
			{settled && round.qualifying ? (
				<QualifyingSection
					detail={detail}
					scores={rows[OWNER_INDEX].cells.map((c) => ({
						strokes: c.strokes,
						played: c.nr || c.strokes !== null,
					}))}
				/>
			) : null}
			{waiting || standalone ? null : (
				<LiveShareRow roundId={round._id} course={course.name} />
			)}
			{waiting ? null : (
				<RoundNotes
					guardExit
					key={round._id}
					roundId={round._id}
					notes={round.notes}
				/>
			)}
			{recap.scored > 0 ? (
				<View
					style={styles.offscreen}
					pointerEvents="none"
					// Off-screen for view-shot only; screen readers must not land on it.
					accessibilityElementsHidden
					importantForAccessibility="no-hide-descendants"
				>
					<ShareCard ref={cardRef} {...summary.shareCard} />
				</View>
			) : null}
			{remove.error ? (
				<AppText selectable accessibilityRole="alert" style={styles.error}>
					{remove.error}
				</AppText>
			) : null}
			{settled && !editing ? (
				<GhostButton
					label={t.rounds.delete}
					onPress={() => void remove.deleteRound(round._id)}
					loading={remove.pending}
					disabled={remove.pending}
					tone="danger"
				/>
			) : null}
		</ScrollView>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		content: {
			paddingHorizontal: metrics.screenGutter,
			paddingTop: spacing.md,
			paddingBottom: spacing.xxl,
			gap: spacing.lg,
		},
		heading: { gap: spacing.xs },
		editHint: { color: colors.accentInk, marginBottom: spacing.md },
		error: { color: colors.danger },
		// Rendered off-screen rather than hidden: view-shot needs it laid out.
		offscreen: { position: "absolute", left: -10_000, top: 0 },
	});
