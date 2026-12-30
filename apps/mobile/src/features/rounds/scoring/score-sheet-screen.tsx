import { formatDistance, holeLabel } from "@fairway/core/format";
import {
	hasResult,
	OWNER_INDEX,
	playedHoles,
	scoreAt,
} from "@fairway/core/round";
import { useMutation } from "convex/react";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { Fragment, useMemo, useState } from "react";
import {
	Platform,
	ScrollView,
	StyleSheet,
	useWindowDimensions,
	View,
} from "react-native";
import { api, type Id } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { useSubmit } from "../../../convex/use-submit";
import { haptics } from "../../../feedback/haptics";
import { fmt, plural, useI18n } from "../../../i18n";
import { showAlert } from "../../../monitoring/native-presentation";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { FormScreen } from "../../../ui/form";
import { NavHeader } from "../../../ui/nav-header";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { ACCESSIBILITY_FONT_SCALE } from "../../../ui/text-scale";
import { useUnits } from "../../profile/use-units";
import { NoActiveRound } from "../components/no-active-round";
import { HoleResultBox, StandingBox } from "../formats/game-boxes";
import { newlyDecided, withHole } from "../formats/game-text";
import { useGame } from "../formats/use-game";
import { readRow } from "../outbox/outbox-model";
import { useRoundWrites } from "../outbox/use-round-writes";
import { type ActiveRound, useActiveRound } from "../use-active-round";
import { FLIGHT_ROW_HEIGHT, FlightRow } from "./flight-row";
import { OwnerScoreCard } from "./owner-score-card";
import {
	flightDetail,
	initialDrafts,
	nextHole,
	type ScoreDraftPatch,
	type SheetEdits,
	sheetDrafts,
	sheetUpdates,
} from "./score-model";
import { HoleTitle, ScoreSheetHeader } from "./score-sheet-header";
import { useFinishRound } from "./use-finish-round";
import { useTeeClub } from "./use-tee-club";

/** The sheet for a hole of the round being played, or, with `roundId`, of
 *  a finished round the owner corrects (APP-2065). */
export function ScoreSheetScreen() {
	const params = useLocalSearchParams<{ hole?: string; roundId?: string }>();
	return params.roundId ? (
		<AmendSheet roundId={params.roundId as Id<"rounds">} hole={params.hole} />
	) : (
		<PlaySheet hole={params.hole} />
	);
}

function PlaySheet({ hole }: { hole: string | undefined }) {
	const { t } = useI18n();
	const active = useActiveRound();
	if (active === undefined) return <SheetSkeleton />;
	if (active === null) {
		return <NoActiveRound title={t.score.noRound} closeLabel={t.common.done} />;
	}
	const holeIndex = holeOf(hole, active);
	// Keyed by hole so a sheet reused for another hole starts fresh.
	return <ScoreSheet key={holeIndex} active={active} holeIndex={holeIndex} />;
}

function AmendSheet({
	roundId,
	hole,
}: {
	roundId: Id<"rounds">;
	hole: string | undefined;
}) {
	const { t } = useI18n();
	// Live: the sheet seeds a form and decides a write from it.
	const detail = useLiveQuery(api.rounds.detail, { roundId });
	if (detail === undefined) return <SheetSkeleton />;
	// Gone, or not finished: only a finished round is corrected here.
	if (detail === null || detail.round.status !== "finished") {
		return (
			<NoActiveRound title={t.rounds.notFound} closeLabel={t.common.done} />
		);
	}
	const holeIndex = holeOf(hole, detail);
	return (
		<ScoreSheet key={holeIndex} active={detail} holeIndex={holeIndex} amend />
	);
}

function SheetSkeleton() {
	return (
		<View style={{ flex: 1, padding: spacing.lg }}>
			<SkeletonList rows={4} />
		</View>
	);
}

/** The hole asked for, else the round's current hole. */
function holeOf(param: string | undefined, round: ActiveRound): number {
	const parsed = Number(param);
	return Number.isInteger(parsed) && parsed >= 0 && parsed < round.holes.length
		? parsed
		: round.round.currentHoleIndex;
}

/** One receipt per save, so a retried request is stored once. */
function amendOperationId(roundId: string, holeIndex: number): string {
	return `scores:${roundId}:${holeIndex}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

function ScoreSheet({
	active,
	holeIndex,
	amend = false,
}: {
	active: ActiveRound;
	holeIndex: number;
	/** A finished round: save through `rounds.amend`, never advance or finish. */
	amend?: boolean;
}) {
	const { t, locale } = useI18n();
	const units = useUnits();
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const colors = useTokens();
	const { fontScale } = useWindowDimensions();
	// The text size at which the fixed owner card left the flight no room.
	const [crampedAt, setCrampedAt] = useState<number | null>(null);
	const navBarHeight = useHeaderHeight();
	const writes = useRoundWrites();
	const amendRound = useMutation(api.rounds.amend);
	const { round, holes, scores } = active;
	const hole = holes[holeIndex];
	const game = useGame();
	const saved = game(round, holes, scores);
	// A scramble is scored per team: no owner card, stats or starting par.
	const teams = round.format === "scramble";
	const teeClub = useTeeClub(active, holeIndex);
	// A starting club follows late shots and history only until the golfer
	// touches their card; from then on the one shown stays (APP-1320). It is
	// still only a starting club: a result stored meanwhile keeps its own.
	const [heldClub, setHeldClub] = useState<{
		club: string;
		marked: boolean;
		id: string | null;
	}>();
	const live = initialDrafts(
		scores,
		holeIndex,
		saved.sides.length,
		teams ? undefined : hole.par,
		heldClub?.club ?? teeClub.startingClub,
		heldClub?.marked ?? teeClub.startingClubMarked,
		heldClub ? heldClub.id : teeClub.startingClubId,
	);
	const [edits, setEdits] = useState<SheetEdits>({});
	// The flight rows with their ⋯ part open, kept here like the edits: a new
	// text size redraws the rows.
	const [openRows, setOpenRows] = useState<Record<number, boolean>>({});
	const drafts = sheetDrafts(live, edits);
	// A correction on a hole the owner never played: the starting par shown is
	// no result until the owner changes something on their card.
	const ownerUnplayed =
		amend &&
		!teams &&
		!hasResult(scoreAt(scores, holeIndex, OWNER_INDEX)) &&
		edits[OWNER_INDEX] === undefined;
	const entered = withHole(
		scores,
		holeIndex,
		ownerUnplayed
			? drafts.map((draft, side) =>
					side === OWNER_INDEX ? { ...draft, strokes: null, nr: false } : draft,
				)
			: drafts,
	);
	const preview = game(round, holes, entered);
	const finish = useFinishRound();
	const submit = useSubmit();
	// Saved, but finishing failed: Save only closes the sheet then.
	const saving = submit.pending && !finish.error;
	const next = nextHole(holes.length, entered, holeIndex, round.startHoleIndex);
	const isLast = next === null;
	// "Next hole" only on the first entry of your own score for the hole being
	// played; a correction (also after browsing back with the chevrons) stays
	// put. Guests scored first don't count, like the next-tee offer.
	const firstEntry = !hasResult(scoreAt(scores, holeIndex, OWNER_INDEX));
	const entersOwn =
		drafts[OWNER_INDEX].nr || drafts[OWNER_INDEX].strokes !== null;
	const advanceTo =
		!amend && firstEntry && entersOwn && holeIndex === round.currentHoleIndex
			? next
			: null;

	// A scramble sheet opens empty; there is nothing to save yet.
	const empty =
		teams &&
		drafts.every(
			(draft, side) =>
				!draft.nr &&
				draft.strokes === null &&
				!scoreAt(scores, holeIndex, side),
		);

	const rowAt = (playerIndex: number) =>
		scores.find(
			(row) => row.holeIndex === holeIndex && row.playerIndex === playerIndex,
		);
	// Each edited row as it was read when its edit began: a newer score
	// arriving while the sheet is open must not be overwritten by this draft;
	// the server keeps it and the golfer is told (APP-1244). Read over a save
	// still queued, it names that save, so its losing to another device makes
	// this edit a conflict too (APP-2146).
	const [readAt, setReadAt] = useState<
		Record<number, ReturnType<typeof readRow>>
	>({});
	const update = (playerIndex: number, patch: ScoreDraftPatch) => {
		setReadAt((all) =>
			playerIndex in all
				? all
				: { ...all, [playerIndex]: readRow(rowAt(playerIndex)) },
		);
		if (playerIndex === OWNER_INDEX) {
			setHeldClub(
				(held) =>
					held ??
					(teeClub.startingClub === undefined
						? undefined
						: {
								club: teeClub.startingClub,
								marked: teeClub.startingClubMarked,
								id: teeClub.startingClubId,
							}),
			);
		}
		setEdits((all) => ({
			...all,
			[playerIndex]: { ...all[playerIndex], ...patch },
		}));
	};

	// Playing out a decided match is the players' choice.
	const askToPlayOut = (winner: string, left: number) =>
		showAlert(winner, plural(locale, left, t.formats.decidedMessage), [
			{
				text: t.formats.finish,
				onPress: async () => {
					if (!(await finish.finishRound(active, entered))) router.back();
				},
			},
			{
				text: t.formats.keepPlaying,
				isPreferred: true,
				onPress: () => router.back(),
			},
		]);

	// One mutation for every player and the move to the next hole: one round
	// trip, and the round never advances without its scores.
	const onSave = async () => {
		if (empty) return;
		if (amend) return onAmend();
		if (finish.error) return router.back();
		await submit.run(
			() =>
				writes.saveHole(round, {
					holeIndex,
					// Each score with the revision it was read at: a write that
					// waited in the outbox stores only over that (APP-1244).
					scores: sheetUpdates(live, edits, scores, {
						holeIndex,
						par: hole.par,
						teams,
					}).map((update) => ({
						...update,
						...(readAt[update.playerIndex] ??
							readRow(rowAt(update.playerIndex))),
					})),
					...(advanceTo === null ? {} : { advanceTo }),
				}),
			{
				errorFallback: t.score.saveError,
				onSuccess: () => {
					haptics.saveConfirmed();
					const decided = newlyDecided(saved.standing, preview.standing);
					const left = holes.length - playedHoles(holes.length, entered).length;
					const standing = preview.cardStanding();
					if (decided && standing && left > 0) {
						askToPlayOut(standing.title, left);
					} else if (isLast && firstEntry) {
						router.replace("/scorecard");
					} else {
						router.back();
					}
				},
			},
		);
	};

	// A finished round: the changed sides in one correction. The owner's
	// starting par on a hole they never played counts only once they changed
	// something on their card (putts, a bunker), as it does in play; it stays
	// marked, so a result another device stored meanwhile is kept.
	const onAmend = async () => {
		const changes = sheetUpdates(live, edits, scores, {
			holeIndex,
			par: hole.par,
			teams,
		}).flatMap((update) =>
			update.startingPar && ownerUnplayed ? [] : [{ holeIndex, ...update }],
		);
		if (changes.length === 0) return router.back();
		await submit.run(
			() =>
				amendRound({
					operationId: amendOperationId(round._id, holeIndex),
					roundId: round._id,
					scores: changes,
				}),
			{
				errorFallback: t.score.saveError,
				onSuccess: () => {
					haptics.saveConfirmed();
					router.back();
				},
			},
		);
	};

	const title = fmt(t.score.title, { n: holeLabel(hole.ref) });
	const subtitle = [
		fmt(t.play.holeMeta, { par: hole.par, si: hole.strokeIndex }),
		hole.lengthMeters ? formatDistance(hole.lengthMeters, units) : null,
	]
		.filter(Boolean)
		.join(" · ");
	// Memoized: a new options object every render re-renders the header.
	const sheetOptions = useMemo(
		() => ({
			gestureEnabled: !saving,
			// Redrawn for a new text size, like the content (see below).
			headerTitle: () => (
				<HoleTitle key={fontScale} title={title} subtitle={subtitle} />
			),
			// Opaque, so the sheet's content starts below it and never slides
			// under the title (iPhone SE).
			headerTransparent: false,
			headerShadowVisible: false,
			headerStyle: { backgroundColor: colors.bg },
		}),
		[saving, title, subtitle, fontScale, colors.bg],
	);
	const stableford = round.format === "stableford";
	const received = saved.received.map((strokes) => strokes[holeIndex]);
	const gamePoints = (side: number) => {
		const { standing } = preview;
		return standing?.kind === "sixes"
			? (standing.holes[holeIndex]?.points[side] ?? null)
			: null;
	};
	const rows = saved.sides.flatMap((side, index) =>
		!teams && index === OWNER_INDEX ? [] : [{ side, index }],
	);
	const standing = saved.sheetStanding(holeIndex);
	const result = preview.holeResult(holeIndex);
	const error = submit.error ?? finish.error;
	const strokesLabel = (n: number) =>
		fmt(plural(locale, Math.abs(n), t.score.strokesReceived), {
			sign: n < 0 ? "−" : "+",
		});
	const saveLabel = saving ? t.score.saving : t.score.save;
	const ios = Platform.OS === "ios";
	const accessibilityText = ios && fontScale >= ACCESSIBILITY_FONT_SCALE;
	// The owner card scrolls with the flight instead of staying fixed above it
	// when it can fill an iPhone SE: at the accessibility text sizes, or when a
	// wrapped name or standing leaves no room for one player under it.
	const ownerScrolls = accessibilityText || crampedAt === fontScale;

	const top = (
		<>
			{writes.queueing && !amend ? (
				<AppText variant="footnote">{t.outbox.sheetHint}</AppText>
			) : null}
			{error ? (
				<AppText selectable accessibilityRole="alert" style={styles.error}>
					{error}
				</AppText>
			) : null}
			{standing ? <StandingBox {...standing} /> : null}
			{teams ? null : (
				<OwnerScoreCard
					name={round.players[OWNER_INDEX].name}
					par={hole.par}
					draft={drafts[OWNER_INDEX]}
					bag={teeClub.bag}
					received={received[OWNER_INDEX]}
					stableford={stableford}
					stacked={accessibilityText}
					game={
						saved.standing
							? {
									points: gamePoints(OWNER_INDEX),
									hasPoints: saved.standing.kind === "sixes",
								}
							: undefined
					}
					onChange={(patch) => update(OWNER_INDEX, patch)}
				/>
			)}
		</>
	);
	const rest = (
		<>
			{rows.length > 0 ? (
				<>
					<AppText variant="caption" style={styles.flightLabel}>
						{(teams ? t.setup.teams : t.score.flight).toUpperCase()}
					</AppText>
					<View style={styles.flight}>
						{rows.map(({ side, index }, row) => (
							<View key={index} style={row > 0 && styles.flightDivider}>
								<FlightRow
									name={side.name}
									initial={
										teams && rows.length > 1 ? String(index + 1) : undefined
									}
									par={hole.par}
									draft={drafts[index]}
									members={side.members ?? undefined}
									detail={flightDetail({
										draft: drafts[index],
										par: hole.par,
										received: received[index],
										stableford,
										gamePoints: gamePoints(index),
										copy: t.score,
										strokesLabel: strokesLabel(received[index]),
									})}
									expanded={openRows[index] ?? false}
									onExpandedChange={(expanded) =>
										setOpenRows((all) => ({ ...all, [index]: expanded }))
									}
									onChange={(patch) => update(index, patch)}
								/>
							</View>
						))}
					</View>
				</>
			) : null}
			{result ? <HoleResultBox {...result} /> : null}
		</>
	);

	return (
		<>
			{ios ? (
				// iOS: the sheet's own native header (an in-content header sits
				// under the sheet's root scroll view).
				<>
					<NavHeader
						title={title}
						left={{ label: t.common.cancel, onPress: () => router.back() }}
					/>
					<Stack.Screen options={sheetOptions} />
					<Stack.Toolbar placement="right">
						<Stack.Toolbar.Button
							onPress={() => void onSave()}
							disabled={saving || empty}
							variant="prominent"
						>
							{saveLabel}
						</Stack.Toolbar.Button>
					</Stack.Toolbar>
				</>
			) : null}
			{ios ? (
				// The owner card stays put; only the flight scrolls (iPhone SE).
				// A native form sheet sizes its ScrollView itself: it takes
				// exactly two children, a header that must not be flattened
				// (`collapsable={false}`) and then the ScrollView. Both stay when the
				// text size changes, the header empty when the owner card scrolls;
				// only what is in them is redrawn. The sheet leaves the navigation
				// bar out of that size, so the ScrollView runs off the bottom by its
				// height; the padding brings the last row into reach.
				//
				// Redrawn (the `key`s): react-native-screens marks its screen dirty
				// without its ancestors, so React Native's own update for a new text
				// size stops there and the text keeps its old size (APP-1520). New
				// text is always measured. State that must survive this lives in
				// ScoreSheet, not in the rows or the owner card.
				<>
					<View collapsable={false} style={styles.header}>
						{ownerScrolls ? null : (
							<View key={fontScale} style={[styles.column, styles.fixed]}>
								{top}
							</View>
						)}
					</View>
					<ScrollView
						onLayout={({ nativeEvent }) => {
							const { height } = nativeEvent.layout;
							if (
								rows.length > 0 &&
								!ownerScrolls &&
								height < FLIGHT_ROW_HEIGHT
							)
								setCrampedAt(fontScale);
						}}
						style={styles.sheet}
						contentContainerStyle={[
							styles.column,
							{ paddingBottom: spacing.xl + navBarHeight },
							ownerScrolls && styles.scrollWithOwner,
						]}
						showsVerticalScrollIndicator={false}
					>
						<Fragment key={fontScale}>
							{ownerScrolls ? top : null}
							{rest}
						</Fragment>
					</ScrollView>
				</>
			) : (
				<FormScreen
					header={
						// Save stays in view: the sheet can scroll past a footer button.
						<ScoreSheetHeader
							title={title}
							subtitle={subtitle}
							cancelLabel={t.common.cancel}
							onCancel={() => router.back()}
							saveLabel={saveLabel}
							onSave={onSave}
							saving={saving}
						/>
					}
				>
					<View style={styles.players}>
						{top}
						{rest}
					</View>
				</FormScreen>
			)}
		</>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		error: { color: colors.danger },
		// One child of the form, so its rows sit tighter than form sections.
		players: { gap: 10 },
		sheet: { flex: 1, backgroundColor: colors.bg },
		header: { backgroundColor: colors.bg },
		column: {
			alignSelf: "center",
			width: "100%",
			maxWidth: 640,
			paddingHorizontal: metrics.screenGutter,
			gap: 10,
		},
		fixed: { paddingTop: spacing.sm, paddingBottom: 10 },
		scrollWithOwner: { paddingTop: spacing.sm },
		flightLabel: {
			paddingHorizontal: spacing.xs,
			fontWeight: "700",
			letterSpacing: 0.2,
		},
		flight: {
			backgroundColor: colors.surface,
			borderRadius: radius.sheet,
			borderCurve: "continuous",
			overflow: "hidden",
		},
		flightDivider: {
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.separator,
		},
	});
