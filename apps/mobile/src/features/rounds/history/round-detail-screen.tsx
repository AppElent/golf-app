import { noDifferentialReason } from "@fairway/core/handicap";
import { roundRecap } from "@fairway/core/recap";
import {
	completedHoles,
	OWNER_INDEX,
	ownerRoundStats,
} from "@fairway/core/round";
import {
	countsForPlayer,
	isNet,
	sideCount,
	sideHandicaps,
} from "@fairway/core/round-formats";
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
import { ScorecardGrid } from "../components/scorecard-grid";
import { cardRows } from "../components/scorecard-model";
import { formatName } from "../formats/game-text";
import { GameResultCard } from "../formats/game-totals";
import { useGame } from "../formats/use-game";
import {
	markCounts,
	roundTiles,
	scoreFigures,
	shareCardStats,
	shareFileName,
	shareMessage,
} from "./round-detail-model";
import { RoundDetailSkeleton } from "./round-detail-skeleton";
import { RoundNotes } from "./round-notes";
import { RoundRecapCard } from "./round-recap-card";
import { RoundScoreCard } from "./round-score-card";
import { shareRound } from "./round-share";
import { ShareCard } from "./share-card";
import { useDeleteRound } from "./use-delete-round";

export function RoundDetailScreen() {
	const { t, locale, numbers } = useI18n();
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const { roundId } = useLocalSearchParams<{ roundId: string }>();
	const detail = useQuery(api.rounds.detail, {
		roundId: roundId as Id<"rounds">,
	});
	const remove = useDeleteRound({ onDeleted: () => router.back() });
	const game = useGame();
	const cardRef = useRef<ComponentRef<typeof View>>(null);
	const [editing, setEditing] = useState(false);
	const header = <NavHeader title={t.rounds.detailTitle} />;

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

	const { round, course, tee, holes, scores } = detail;
	const text = game(round, holes, scores);
	const rows = cardRows(holes, scores, text.received);
	const teams = round.format === "scramble";
	const owner = rows[OWNER_INDEX];
	const recap = roundRecap(
		holes,
		owner.cells.map((c) => c.strokes),
		teams
			? isNet(round.formatOptions)
				? sideHandicaps(round)[OWNER_INDEX]
				: undefined
			: round.players[OWNER_INDEX]?.playingHandicap,
	);
	const nineLabels =
		recap.nines.length > 1
			? [t.scorecard.out, t.scorecard.in]
			: [t.scorecard.total];

	const complete = completedHoles(
		holes.length,
		scores,
		sideCount(round),
	).length;
	// Finished with fewer than 9 holes: saved, but not for the handicap.
	const notCounting =
		round.status === "finished" &&
		countsForPlayer(round.format) &&
		// A round finished before APP-2061 may hold a differential anyway.
		round.scoreDifferential == null &&
		noDifferentialReason(holes.length, complete) !== null;
	const compared = text.comparedTotal(OWNER_INDEX);
	const tiles = roundTiles({
		owner: { ...owner, ...compared },
		recap: recap.net !== null && compared ? compared : recap,
		extra: ownerRoundStats(holes, scores),
		format: round.format,
		holeCount: round.holeRefs.length,
		completedHoles: round.status === "finished" ? complete : undefined,
		differential: round.scoreDifferential,
		decimal: numbers.decimal,
		vsPar: numbers.vsPar,
		copy: t.rounds,
	});

	const figures = scoreFigures({
		tiles,
		format: round.format,
		scored: (compared ?? owner).scored,
		holes: holes.length,
		pickedUp: owner.cells.filter((cell) => cell.nr).length,
		copy: t.rounds,
	});

	const dateText = new Date(round.startedAt).toLocaleDateString(
		dateLocale(locale),
		{ weekday: "long", day: "numeric", month: "long", year: "numeric" },
	);
	const finished = round.status === "finished";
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
	const editHole =
		finished && editing
			? (hole: number) =>
					router.push({
						pathname: "/score",
						params: { hole: String(hole), roundId: round._id },
					})
			: undefined;
	const shareDetail = [dateText, round.loopLabel, tee.name]
		.filter(Boolean)
		.join(" · ");

	const result = text.result();
	const share = text.share(
		rows.map((row) => (row.scored > 0 ? String(row.total) : "–")),
	);
	// Out + In is the whole card, not the holes two scramble teams compare.
	const wholeCard = !compared || compared.scored === owner.scored;
	const ninesText =
		recap.nines.length > 1 && wholeCard
			? recap.nines.map((n, i) => `${nineLabels[i]} ${n.strokes}`).join(" · ")
			: null;

	const onShare = () =>
		shareRound(
			cardRef,
			shareMessage({
				courseName: course.name,
				detail: shareDetail,
				game: share,
				tiles,
				ninesText,
				marks: recap.marks,
				copy: t.rounds,
			}),
			shareFileName(course.name, new Date(round.startedAt)),
		);

	return (
		<ScrollView
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.content}
			// The notes field sits low: keep it above the keyboard.
			automaticallyAdjustKeyboardInsets
			keyboardShouldPersistTaps="handled"
		>
			<NavHeader
				title={t.rounds.detailTitle}
				right={
					recap.scored > 0
						? { label: t.rounds.share, onPress: onShare }
						: undefined
				}
			/>
			<View style={styles.heading}>
				<AppText variant="heading">{course.name}</AppText>
				<AppText variant="secondary">
					{[
						dateText,
						round.loopLabel,
						tee.name,
						formatName(round, t),
						round.status === "active" ? t.rounds.inProgress : null,
					]
						.filter(Boolean)
						.join(" · ")}
				</AppText>
				{amendedText ? (
					<AppText variant="footnote">{amendedText}</AppText>
				) : null}
			</View>
			{result ? <GameResultCard {...result} /> : null}
			<RoundScoreCard {...figures} />
			{notCounting ? (
				<AppText variant="footnote">{t.rounds.notCounting}</AppText>
			) : null}
			<InsetSection
				header={t.scorecard.title}
				footer={editHole ? t.rounds.editHint : undefined}
			>
				<RoundRecapCard
					recap={recap}
					holes={holes}
					vsPar={numbers.vsPar}
					grid={
						<ScorecardGrid
							holes={holes}
							players={text.sides}
							rows={rows}
							received={text.standing ? text.received : undefined}
							gameRows={text.cardRows()}
							onHolePress={editHole}
						/>
					}
					footer={finished ? <RoundLeakLine roundId={round._id} /> : null}
				/>
			</InsetSection>
			{finished ? (
				<GhostButton
					label={editing ? t.common.done : t.rounds.editScores}
					onPress={() => setEditing((on) => !on)}
				/>
			) : null}
			<RoundNotes key={round._id} roundId={round._id} notes={round.notes} />
			{recap.scored > 0 ? (
				<View
					style={styles.offscreen}
					pointerEvents="none"
					// Off-screen for view-shot only; screen readers must not land on it.
					accessibilityElementsHidden
					importantForAccessibility="no-hide-descendants"
				>
					<ShareCard
						ref={cardRef}
						course={course.name}
						detail={shareDetail}
						game={share}
						score={tiles.score.value}
						toPar={tiles.toPar.value}
						stats={shareCardStats(tiles)}
						marks={markCounts(recap.marks, t.rounds.markShort)}
						nines={ninesText}
					/>
				</View>
			) : null}
			{remove.error ? (
				<AppText selectable accessibilityRole="alert" style={styles.error}>
					{remove.error}
				</AppText>
			) : null}
			{round.status === "finished" ? (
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
		error: { color: colors.danger },
		// Rendered off-screen rather than hidden: view-shot needs it laid out.
		offscreen: { position: "absolute", left: -10_000, top: 0 },
	});
