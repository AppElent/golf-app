import { holeLabel } from "@fairway/core/format";
import { WHS_WINDOW } from "@fairway/core/handicap";
import { OWNER_INDEX } from "@fairway/core/round";
import { indexChange } from "@fairway/core/round-complete";
import { useLocalSearchParams, useRouter } from "expo-router";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import {
	AccessibilityInfo,
	Animated,
	BackHandler,
	ScrollView,
	StyleSheet,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { fmt, plural, useI18n } from "../../../i18n";
import { metrics, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { GhostButton, PrimaryButton } from "../../../ui/button";
import { EmptyState } from "../../../ui/empty-state";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { SkeletonCard } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { RoundLeakLine } from "../../stats/leak/round-leak-line";
import { formatName } from "../formats/game-text";
import { GameResultCard } from "../formats/game-totals";
import { RoundNotes, type RoundNotesHandle } from "../history/round-notes";
import { shareRound } from "../history/round-share";
import { ShareCard } from "../history/share-card";
import {
	type RoundDetail,
	useRoundSummary,
} from "../history/use-round-summary";
import { personalBestLine } from "./qualifying-model";
import { QualifyingSection } from "./qualifying-section";

/**
 * Round complete (APP-1250): the full-screen summary a real round opens on
 * when it is finished. Klaar closes it onto the round's detail underneath.
 */
export function RoundCompleteScreen() {
	const { t } = useI18n();
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const { roundId } = useLocalSearchParams<{ roundId: string }>();
	const detail = useQuery(api.rounds.detail, {
		roundId: roundId as Id<"rounds">,
	});
	if (detail === undefined) {
		return (
			<View style={styles.screen}>
				<View style={styles.content}>
					<SkeletonCard />
					<SkeletonCard />
				</View>
			</View>
		);
	}
	if (detail === null) {
		return (
			<View style={styles.screen}>
				<EmptyState
					title={t.rounds.notFound}
					body={t.rounds.emptyHint}
					action={{ label: t.complete.done, onPress: () => router.back() }}
				/>
			</View>
		);
	}
	return <RoundComplete detail={detail} />;
}

function RoundComplete({ detail }: { detail: RoundDetail }) {
	const { t, numbers, locale } = useI18n();
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const insets = useSafeAreaInsets();
	const cardRef = useRef<ComponentRef<typeof View>>(null);
	const notesRef = useRef<RoundNotesHandle>(null);
	const [noting, setNoting] = useState(false);
	const [closing, setClosing] = useState(false);
	const closingRef = useRef(false);
	const { round, course, tee, holes } = detail;
	const bests = useQuery(api.rounds.personalBests, { roundId: round._id });
	// One more than the window, so the index before this round is known too.
	const history = useQuery(api.rounds.history, { limit: WHS_WINDOW + 1 });
	const lines = (bests ?? []).map((best) =>
		personalBestLine(best, t.complete, tee.name),
	);
	const summary = useRoundSummary(detail, {
		highlight: lines[0]?.title ?? null,
	});
	const { recap, tiles, result, rows, net } = summary;
	const change = history ? indexChange(history, round._id) : null;

	const facts: { title: string; value: string; secondary?: string }[] = [];
	if (tiles.points)
		facts.push({ title: tiles.points.label, value: tiles.points.value });
	if (net.net !== null && net.netToPar !== null)
		facts.push({
			title: t.rounds.net,
			value: String(net.net),
			secondary: numbers.vsPar(net.netToPar),
		});
	if (round.scoreDifferential != null) {
		facts.push({
			title: t.complete.differential,
			value: numbers.decimal(round.scoreDifferential),
			// Below three differentials there is no index to count towards.
			secondary:
				change?.after != null
					? change.counts
						? t.complete.counts
						: t.complete.notCounts
					: undefined,
		});
	}
	if (change?.before != null && change.after != null) {
		facts.push({
			title: t.complete.wouldBe,
			value: fmt(t.complete.wouldBeChange, {
				before: numbers.handicap(change.before),
				after: numbers.handicap(change.after),
			}),
		});
	}
	if (recap.best) {
		facts.push({
			title: t.complete.bestHole,
			value: fmt(t.complete.bestHoleValue, {
				hole: holeLabel(holes[recap.best.holeIndex]?.ref ?? ""),
				toPar: numbers.vsPar(recap.best.toPar),
			}),
		});
	}

	// Every way out (Klaar, the leak line, Android back) saves typed notes
	// first: they save on blur, and closing would drop them. The field is
	// locked meanwhile, so what is saved is what was typed. A failed save
	// keeps the screen open with the text, and says so.
	async function close(): Promise<boolean> {
		if (closingRef.current) return false;
		closingRef.current = true;
		setClosing(true);
		const saved = (await notesRef.current?.flush()) ?? true;
		closingRef.current = false;
		setClosing(false);
		if (saved) router.back();
		return saved;
	}
	const closeRef = useRef(close);
	closeRef.current = close;
	useEffect(() => {
		const sub = BackHandler.addEventListener("hardwareBackPress", () => {
			void closeRef.current();
			return true;
		});
		return () => sub.remove();
	}, []);

	return (
		<View style={styles.screen}>
			<ScrollView
				contentContainerStyle={[
					styles.content,
					{ paddingTop: insets.top + spacing.lg },
				]}
				automaticallyAdjustKeyboardInsets
				keyboardShouldPersistTaps="handled"
			>
				<View style={styles.heading}>
					<AppText variant="title" accessibilityRole="header">
						{t.complete.title}
					</AppText>
					<AppText variant="secondary">
						{[course.name, tee.name, formatName(round, t)]
							.filter(Boolean)
							.join(" · ")}
					</AppText>
				</View>
				<Hero score={tiles.score.value} toPar={tiles.toPar.value} />
				{summary.figures.partial ? (
					// The hero sums only the holes with strokes: say so.
					<AppText variant="footnote" style={styles.partial}>
						{[
							fmt(t.rounds.partial, {
								n: summary.figures.partial.scored,
								m: summary.figures.partial.holes,
							}),
							summary.figures.partial.pickedUp > 0
								? plural(
										locale,
										summary.figures.partial.pickedUp,
										t.rounds.pickedUp,
									)
								: null,
						]
							.filter(Boolean)
							.join(" · ")}
					</AppText>
				) : null}
				{summary.notCounting ? (
					<AppText variant="footnote">{t.rounds.notCounting}</AppText>
				) : null}
				{facts.length > 0 ? (
					<InsetList>
						{facts.map((fact) => (
							<InsetRow key={fact.title} {...fact} />
						))}
					</InsetList>
				) : null}
				{lines.length > 0 ? (
					<InsetList header={t.complete.personalBests}>
						{lines.map((line) => (
							<InsetRow
								key={line.title}
								leading={{ symbol: "trophy.fill" }}
								title={line.title}
								secondary={line.sub ?? undefined}
							/>
						))}
					</InsetList>
				) : null}
				{result ? <GameResultCard {...result} /> : null}
				<RoundLeakLine roundId={round._id} card onBeforeOpen={close} />
				{round.qualifying ? (
					<QualifyingSection
						detail={detail}
						scores={rows[OWNER_INDEX].cells.map((c) => ({
							strokes: c.strokes,
							played: c.nr || c.strokes !== null,
						}))}
					/>
				) : null}
				<View style={styles.actions}>
					{summary.shareable ? (
						<GhostButton
							label={t.complete.share}
							onPress={() =>
								void shareRound(cardRef, summary.message, summary.fileName)
							}
						/>
					) : null}
					{noting || round.notes ? (
						<RoundNotes
							ref={notesRef}
							key={round._id}
							roundId={round._id}
							notes={round.notes}
							autoFocus={noting}
							locked={closing}
						/>
					) : (
						<GhostButton
							label={t.complete.addNote}
							onPress={() => setNoting(true)}
						/>
					)}
				</View>
				{summary.shareable ? (
					<View
						style={styles.offscreen}
						pointerEvents="none"
						accessibilityElementsHidden
						importantForAccessibility="no-hide-descendants"
					>
						<ShareCard ref={cardRef} {...summary.shareCard} />
					</View>
				) : null}
			</ScrollView>
			<View style={[styles.bar, { paddingBottom: insets.bottom + spacing.md }]}>
				<PrimaryButton
					label={t.complete.done}
					size="lg"
					loading={closing}
					onPress={() => void close()}
				/>
			</View>
		</View>
	);
}

/**
 * The score and to-par, arriving with one spring. With Reduce Motion on they
 * are simply there: the setting is read before anything moves.
 */
function Hero({ score, toPar }: { score: string; toPar: string }) {
	const { t } = useI18n();
	const styles = useThemedStyles(createStyles);
	const [scale] = useState(() => new Animated.Value(HERO_FROM));
	useEffect(() => {
		let active = true;
		AccessibilityInfo.isReduceMotionEnabled()
			.catch(() => false)
			.then((reduce) => {
				if (!active) return;
				if (reduce) scale.setValue(1);
				else
					Animated.spring(scale, {
						toValue: 1,
						damping: 12,
						stiffness: 180,
						useNativeDriver: true,
					}).start();
			});
		return () => {
			active = false;
		};
	}, [scale]);
	return (
		<Animated.View
			style={[styles.hero, { transform: [{ scale }] }]}
			accessible
			accessibilityLabel={fmt(t.complete.heroSpoken, { score, toPar })}
		>
			<AppText variant="hero" style={styles.heroScore}>
				{score}
			</AppText>
			<AppText variant="display" style={styles.heroToPar}>
				{toPar}
			</AppText>
		</Animated.View>
	);
}

/** Where the hero's spring starts from. */
const HERO_FROM = 0.85;

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		screen: { flex: 1, backgroundColor: colors.bg },
		content: {
			paddingHorizontal: metrics.screenGutter,
			paddingBottom: spacing.xxl,
			gap: spacing.lg,
		},
		heading: { gap: spacing.xs },
		hero: {
			flexDirection: "row",
			alignItems: "baseline",
			justifyContent: "center",
			flexWrap: "wrap",
			gap: spacing.md,
			paddingVertical: spacing.md,
		},
		heroScore: { fontVariant: ["tabular-nums"] },
		heroToPar: { color: colors.accent, fontVariant: ["tabular-nums"] },
		partial: { textAlign: "center", marginTop: -spacing.md },
		actions: { gap: spacing.sm },
		bar: {
			paddingHorizontal: metrics.screenGutter,
			paddingTop: spacing.md,
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.separator,
			backgroundColor: colors.bg,
		},
		offscreen: { position: "absolute", left: -10_000, top: 0 },
	});
