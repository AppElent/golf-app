import { holeLabel } from "@fairway/core/format";
import { WHS_WINDOW } from "@fairway/core/handicap";
import { OWNER_INDEX } from "@fairway/core/round";
import { indexChange, personalBests } from "@fairway/core/round-complete";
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
import { usePaginatedQuery, useQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import { metrics, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { GhostButton, PrimaryButton } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm-dialog";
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

function useRoundHistory(roundId: Id<"rounds">) {
	const { results, status, loadMore } = usePaginatedQuery(
		api.rounds.personalBestPage,
		{ roundId },
		{ initialNumItems: 50 },
	);
	useEffect(() => {
		if (status === "CanLoadMore") loadMore(50);
	}, [status, loadMore]);
	const current = results.find((r) => r._id === roundId);
	if (!current) return { bests: [], change: null };
	const earlier = results.filter((r) => r._id !== roundId);
	const complete = status === "Exhausted";
	return {
		bests: complete ? personalBests(current, earlier) : [],
		change:
			complete || earlier.length >= WHS_WINDOW
				? indexChange([current, ...earlier.slice(0, WHS_WINDOW)], roundId)
				: null,
	};
}

function RoundComplete({ detail }: { detail: RoundDetail }) {
	const { t, numbers } = useI18n();
	const confirm = useConfirm();
	const router = useRouter();
	const styles = useThemedStyles(createStyles);
	const insets = useSafeAreaInsets();
	const cardRef = useRef<ComponentRef<typeof View>>(null);
	const notesRef = useRef<RoundNotesHandle>(null);
	const [noting, setNoting] = useState(false);
	const [closing, setClosing] = useState(false);
	const closingRef = useRef(false);
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	const { round, course, tee, holes } = detail;
	const { bests, change } = useRoundHistory(round._id);
	const lines = bests.map((best) =>
		personalBestLine(best, t.complete, tee.name),
	);
	const summary = useRoundSummary(detail, {
		highlight: lines[0]?.title ?? null,
	});
	const { recap, tiles, result, rows, net } = summary;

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
			title: summary.differentialTitle,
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
		const pending = notesRef.current?.flush();
		const saved = pending ? await waitForNote(pending) : true;
		if (!mounted.current) return false;
		closingRef.current = false;
		setClosing(false);
		if (saved) {
			router.dismissTo({
				pathname: "/rounds/[roundId]",
				params: { roundId: round._id },
			});
		}
		return saved;
	}
	// Convex queues offline mutations. Only stop waiting for the receipt,
	// never cancel the write or navigate a second time on reconnect.
	async function waitForNote(pending: Promise<boolean>) {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const timeout = new Promise<null>((resolve) => {
			timer = setTimeout(() => resolve(null), 4000);
		});
		const saved = await Promise.race([pending, timeout]);
		clearTimeout(timer);
		if (!mounted.current) return false;
		if (saved !== null) return saved;
		let failed = false;
		void pending.then((ok) => {
			failed = !ok;
		});
		const leave = await confirm({
			title: t.complete.savePending,
			message: t.complete.savePendingBody,
			confirmLabel: t.complete.leave,
			cancelLabel: t.complete.stay,
		});
		// A rejection while the dialog was open must keep the draft visible.
		if (!leave || failed || !mounted.current) return false;
		notesRef.current?.recoverOnFailure(pending);
		return true;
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
				{summary.partialText ? (
					<AppText variant="footnote" style={styles.partial}>
						{summary.partialText}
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
