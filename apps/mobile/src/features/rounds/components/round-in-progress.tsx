import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useSubmit } from "../../../convex/use-submit";
import { fmt, useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { GhostButton } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm-dialog";
import { EmptyState } from "../../../ui/empty-state";
import { AppText } from "../../../ui/text";
import { useSimulationMode } from "../../simulation/mode/use-simulation-mode";
import { discardRoundQuestion } from "../discard-round-question";
import { useAbandoning, useAbandonRound } from "../use-abandon-round";
import type { ActiveRound } from "../use-active-round";

/**
 * Stands in for the course picker and round setup while a real round is in
 * progress: the server allows one at a time, so offer the way back to it, or
 * to discard it, instead of a "Tee off" that can only fail. Once it is discarded,
 * the caller's live query has no round left and draws its own screen again.
 */
export function RoundInProgress({ active }: { active: ActiveRound }) {
	const { t, locale } = useI18n();
	const colors = useTokens();
	const router = useRouter();
	const confirm = useConfirm();
	const abandon = useAbandonRound();
	const submit = useSubmit();
	// The other copy of this screen, on the picker or on round setup, may have
	// started the stop.
	const abandoning = useAbandoning(active.round._id);
	const stopping = submit.pending || abandoning;
	const { setSimulating } = useSimulationMode();

	async function onStop() {
		if (!(await confirm(discardRoundQuestion(active, t, locale)))) return;
		await submit.run(() => abandon({ roundId: active.round._id }), {
			errorFallback: t.home.stopError,
		});
	}

	return (
		<View style={styles.root}>
			<EmptyState
				title={t.home.inProgressTitle}
				body={fmt(t.home.inProgressBody, { course: active.course.name })}
				action={{
					label: t.home.resumeRound,
					onPress: () => {
						// A slow stop still lands, and would take new scores with it.
						if (stopping) return;
						setSimulating(false);
						router.dismissAll();
						router.push("/play");
					},
				}}
			/>
			<GhostButton
				label={t.home.stopRound}
				onPress={() => void onStop()}
				loading={stopping}
				tone="danger"
				style={styles.stop}
			/>
			{submit.error ? (
				<AppText
					selectable
					variant="footnote"
					accessibilityRole="alert"
					style={{ color: colors.danger }}
				>
					{submit.error}
				</AppText>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	root: { gap: spacing.sm },
	stop: { alignSelf: "flex-start" },
});
