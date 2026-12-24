import { useNavigation, useRouter } from "expo-router";
import {
	Pressable,
	ScrollView,
	StyleSheet,
	useWindowDimensions,
	View,
} from "react-native";
import { api } from "../../../convex/api";
import { convexErrorMessage } from "../../../convex/error-message";
import { useLiveQuery, useQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
} from "../../../theme";
import { GhostButton } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm-dialog";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { SkeletonCard } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { STACK_FONT_SCALE } from "../../../ui/text-scale";
import { useToast } from "../../../ui/toast";
import { useAppUpdate } from "../../../updates/use-app-update";
import { useCurrentPosition } from "../../location/position/use-current-position";
import { useAnnounceRelease } from "../../profile/whats-new/use-announce-release";
import { OpenRoundCard } from "../../rounds/components/open-round-card";
import { newRoundQuestion } from "../../rounds/discard-round-question";
import { useFinishWaitingRound } from "../../rounds/outbox/use-finish-waiting-round";
import { useAbandoning, useAbandonRound } from "../../rounds/use-abandon-round";
import { useActiveRound } from "../../rounds/use-active-round";
import { useEndSimulation } from "../../simulation/mode/use-end-simulation";
import { useOpenFirstRun } from "../first-run/use-open-first-run";
import { HandicapCard, LastRoundCard } from "./home-cards";
import { nextRound, openSetupSteps, type SetupStep } from "./home-model";

const SETUP_ROUTES = {
	handicap: "/profile/handicap",
	homeCourse: "/profile/home-course",
	bag: "/profile/clubs",
} as const;

const SETUP_SYMBOLS = {
	handicap: "plusminus",
	homeCourse: "flag",
	bag: "bag",
} as const;

export function HomeSummaryScreen() {
	const router = useRouter();
	const navigation = useNavigation();
	const styles = useThemedStyles(createStyles);
	const { t, locale } = useI18n();
	const { fontScale } = useWindowDimensions();
	const stacked = fontScale >= STACK_FONT_SCALE;
	const active = useActiveRound();
	const finishWaiting = useFinishWaitingRound();
	const settings = useQuery(api.settings.get);
	const clubs = useQuery(api.clubs.list, {});
	const courses = useQuery(api.courses.list);
	const history = useQuery(api.rounds.history, { teamRounds: true });
	// Never asks: a fix only when location is already allowed.
	const { state: position } = useCurrentPosition({ passive: true });
	const update = useAppUpdate();
	const confirm = useConfirm();
	const toast = useToast();
	const abandon = useAbandonRound();
	const endSimulation = useEndSimulation();
	// Also while "Round in progress" on the picker or round setup stops it.
	const stopping = useAbandoning(active?.round._id);

	const account =
		settings && clubs
			? {
					handicapIndex: settings.handicapIndex,
					homeCourseId: settings.homeCourseId,
					clubCount: clubs.length,
				}
			: null;
	// The first run decides on live values only: a copy on disk from before
	// setup on another phone must not open it over a set-up account.
	const liveSettings = useLiveQuery(api.settings.get);
	const liveClubs = useLiveQuery(api.clubs.list, {});
	const { state: firstRun, seen: firstRunSeen } = useOpenFirstRun({
		account:
			liveSettings && liveClubs
				? {
						handicapIndex: liveSettings.handicapIndex,
						homeCourseId: liveSettings.homeCourseId,
						clubCount: liveClubs.length,
					}
				: null,
		active: active === undefined ? undefined : active !== null,
	});
	// The release notes wait while the first run may open over Home.
	useAnnounceRelease(firstRun === "closed");
	const openSteps =
		firstRunSeen && account ? openSetupSteps(account) : ([] as SetupStep[]);

	const next =
		active === undefined || courses === undefined || settings === undefined
			? null
			: nextRound({
					active: active !== null,
					courses,
					position: position.status === "ready" ? position.position : null,
					homeCourseId: settings.homeCourseId,
				});

	/** A stale round blocks a new one: resume it, or stop it and start over. */
	async function onStartNew() {
		if (!active) return;
		const { round } = active;
		const stop = await confirm({
			...newRoundQuestion(active, t, locale),
			alternative: {
				label: t.home.resume,
				onPress: () => router.push("/play"),
			},
		});
		if (!stop) return;
		// Not `useSubmit`: that stays pending after a success, and Home stays
		// mounted under the picker.
		try {
			await abandon({ roundId: round._id });
			if (round.simulated) endSimulation();
			// A slow stop must not yank the user away from where they went since.
			if (navigation.isFocused()) router.push("/courses");
		} catch (e) {
			toast.error(convexErrorMessage(e, t.home.stopError));
		}
	}

	const card = (() => {
		if (next === null) return null;
		// The open round has its own card (APP-2061).
		if (next.kind === "resume") return null;
		if (next.kind === "start") {
			return {
				eyebrow: t.home.next,
				title: fmt(t.home.startAt, { course: next.course.name }),
				detail: next.reason === "here" ? t.home.atCourse : t.home.homeCourse,
				action: null,
				onPress: () => router.push(`/setup/${next.course._id}`),
			};
		}
		return {
			eyebrow: t.home.next,
			title: t.home.chooseCourse,
			detail: t.home.chooseCourseHint,
			action: null,
			onPress: () => router.push("/courses"),
		};
	})();

	return (
		<ScrollView
			testID="home-summary"
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.content}
		>
			{update.ready ? (
				<InsetList>
					<InsetRow
						leading={{ symbol: "arrow.down.circle.fill" }}
						title={t.home.updateReady}
						secondary={t.home.updateReadyHint}
						onPress={update.restart}
					/>
				</InsetList>
			) : null}

			{openSteps.length > 0 ? (
				<InsetList header={t.home.setupTitle}>
					{openSteps.map((step) => (
						<InsetRow
							key={step}
							leading={{ symbol: SETUP_SYMBOLS[step] }}
							title={
								step === "handicap"
									? t.home.setupHandicap
									: step === "homeCourse"
										? t.home.setupHomeCourse
										: t.home.setupBag
							}
							chevron
							onPress={() => router.push(SETUP_ROUTES[step])}
						/>
					))}
				</InsetList>
			) : null}

			<View style={styles.next}>
				{active ? (
					<OpenRoundCard active={active} disabled={stopping} />
				) : finishWaiting ? (
					<OpenRoundCard active={finishWaiting} finishWaiting />
				) : card ? (
					<Pressable
						testID="home-next"
						accessibilityRole="button"
						accessibilityLabel={[card.eyebrow, card.title, card.detail].join(
							". ",
						)}
						// A slow stop still lands, and would take new scores with it.
						disabled={stopping}
						accessibilityState={{ disabled: stopping }}
						onPress={card.onPress}
						style={({ pressed }) => [
							styles.nextCard,
							stacked && styles.nextStacked,
							pressed && styles.pressed,
						]}
					>
						{/* A new view when the layout switches. React Native keeps the size
						    Yoga cached along the old direction, and `flex: 1` reuses it: the
						    height in the column became the width in the row (APP-1549). */}
						<View
							key={stacked ? "above" : "beside"}
							style={[styles.nextText, !stacked && styles.nextBeside]}
						>
							<AppText variant="label" style={styles.eyebrow}>
								{card.eyebrow}
							</AppText>
							<AppText variant="heading" style={styles.onAccent}>
								{card.title}
							</AppText>
							<AppText variant="footnote" style={styles.onAccent}>
								{card.detail}
							</AppText>
						</View>
						<AppText variant="control" style={styles.onAccent}>
							{card.action ?? "›"}
						</AppText>
					</Pressable>
				) : (
					<SkeletonCard lines={2} />
				)}
				{active ? (
					<GhostButton
						label={t.home.startNewRound}
						onPress={() => void onStartNew()}
						loading={stopping}
					/>
				) : next?.kind === "start" ? (
					// The suggestion is a shortcut, not the only way to a course.
					<GhostButton
						label={t.home.otherCourse}
						onPress={() => router.push("/courses")}
					/>
				) : null}
			</View>

			<LastRoundCard history={history} />

			<HandicapCard
				index={settings?.handicapIndex ?? null}
				loading={settings === undefined}
				history={history}
			/>
		</ScrollView>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		content: {
			paddingHorizontal: metrics.screenGutter,
			paddingBottom: spacing.xxl,
			gap: spacing.lg,
		},
		next: { gap: spacing.xs },
		nextCard: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			padding: spacing.md,
			borderRadius: radius.contentCard,
			backgroundColor: colors.accentFill,
		},
		nextStacked: { flexDirection: "column", alignItems: "stretch" },
		pressed: { opacity: 0.85 },
		nextText: { gap: 2 },
		nextBeside: { flex: 1 },
		eyebrow: { color: colors.onAccent, opacity: 0.8 },
		onAccent: { color: colors.onAccent },
	});
