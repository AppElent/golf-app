import { wouldBeFromHistory } from "@fairway/core/handicap";
import { useNavigation, useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet } from "react-native";
import { api } from "../../../convex/api";
import { convexErrorMessage } from "../../../convex/error-message";
import { useQuery } from "../../../convex/query-cache";
import { dateLocale, fmt, useI18n } from "../../../i18n";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
} from "../../../theme";
import { GhostButton, PrimaryButton } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm-dialog";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { SkeletonCard } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { useToast } from "../../../ui/toast";
import { useAppUpdate } from "../../../updates/use-app-update";
import { useAnnounceRelease } from "../../profile/whats-new/use-announce-release";
import { OpenRoundCard } from "../../rounds/components/open-round-card";
import { RoundRow } from "../../rounds/components/round-row";
import { teamRoundName } from "../../rounds/components/round-row-model";
import { newRoundQuestion } from "../../rounds/discard-round-question";
import { useAbandoning, useAbandonRound } from "../../rounds/use-abandon-round";
import { useActiveRound } from "../../rounds/use-active-round";
import { useEndSimulation } from "../../simulation/mode/use-end-simulation";

const RECENT = 3;

export function HomeSummaryScreen() {
	const router = useRouter();
	const navigation = useNavigation();
	const styles = useThemedStyles(createStyles);
	const { t, locale, numbers } = useI18n();
	const active = useActiveRound();
	const settings = useQuery(api.settings.get);
	const history = useQuery(api.rounds.history, { teamRounds: true });
	const update = useAppUpdate();
	useAnnounceRelease();
	const confirm = useConfirm();
	const toast = useToast();
	const abandon = useAbandonRound();
	const endSimulation = useEndSimulation();
	// Also while "Round in progress" on the picker or round setup stops it.
	const stopping = useAbandoning(active?.round._id);

	const wouldBe = wouldBeFromHistory(history ?? []);
	const recent = history?.slice(0, RECENT) ?? [];
	const index = settings?.handicapIndex ?? null;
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

	return (
		<ScrollView
			testID="home-summary"
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.content}
		>
			{active ? <OpenRoundCard active={active} disabled={stopping} /> : null}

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

			<Pressable
				accessibilityRole="button"
				accessibilityHint={t.home.handicapEdit}
				onPress={() => router.push("/profile/handicap")}
				style={({ pressed }) => [styles.hero, pressed && styles.pressed]}
			>
				<AppText variant="label">{t.home.handicap}</AppText>
				{settings === undefined ? (
					<SkeletonCard lines={1} />
				) : (
					<AppText
						variant={index === null ? "title" : "quantity"}
						style={styles.heroValue}
						// The largest text would break the number, or a word of "Not set".
						numberOfLines={index === null ? 2 : 1}
						adjustsFontSizeToFit
					>
						{index === null ? t.home.handicapUnset : numbers.handicap(index)}
					</AppText>
				)}
				{wouldBe.index !== null ? (
					<AppText variant="footnote">
						{fmt(t.home.wouldBe, {
							value: numbers.handicap(wouldBe.index),
						})}
						{" · "}
						{fmt(t.home.wouldBeHint, { count: wouldBe.counted })}
					</AppText>
				) : index === null && settings !== undefined ? (
					<AppText variant="footnote">{t.home.handicapUnsetHint}</AppText>
				) : null}
			</Pressable>

			{active === null ? (
				<PrimaryButton
					size="lg"
					label={t.home.startRound}
					onPress={() => router.push("/courses")}
				/>
			) : active ? (
				<GhostButton
					label={t.home.startNewRound}
					onPress={() => void onStartNew()}
					loading={stopping}
				/>
			) : null}

			{history === undefined ? (
				<SkeletonCard lines={2} />
			) : recent.length > 0 ? (
				<InsetList header={t.home.recentRounds}>
					{recent.map((round) => (
						<RoundRow
							key={round._id}
							round={round}
							secondary={[
								new Date(round.startedAt).toLocaleDateString(
									dateLocale(locale),
									{ day: "numeric", month: "long" },
								),
								round.holeCount === 9 ? t.home.nineHoles : null,
								teamRoundName(round, t),
							]
								.filter(Boolean)
								.join(" · ")}
						/>
					))}
					{history.length > recent.length ? (
						<InsetRow
							title={t.home.allRounds}
							chevron
							onPress={() => router.navigate("/rounds")}
						/>
					) : null}
				</InsetList>
			) : (
				<InsetList header={t.home.recentRounds}>
					<InsetRow title={t.home.noRounds} secondary={t.home.noRoundsHint} />
				</InsetList>
			)}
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
		pressed: { opacity: 0.85 },
		hero: {
			gap: spacing.xs,
			padding: spacing.lg,
			borderRadius: radius.contentCard,
			backgroundColor: colors.surface,
		},
		heroValue: { fontVariant: ["tabular-nums"] },
	});
