import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { api } from "../../../convex/api";
import { useSubmit } from "../../../convex/use-submit";
import { fmt, useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { GhostButton } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm-dialog";
import { EmptyState } from "../../../ui/empty-state";
import { AppText } from "../../../ui/text";
import { useSimulationMode } from "../../simulation/mode/use-simulation-mode";
import { stopRoundQuestion } from "../stop-round-question";
import type { ActiveRound } from "../use-active-round";

/**
 * Stands in for the course picker and round setup while a real round is in
 * progress: the server allows one at a time, so offer the way back to it, or
 * to stop it, instead of a "Tee off" that can only fail. Once it is stopped,
 * the caller's live query has no round left and draws its own screen again.
 */
export function RoundInProgress({ active }: { active: ActiveRound }) {
	const { t } = useI18n();
	const colors = useTokens();
	const router = useRouter();
	const confirm = useConfirm();
	const abandon = useMutation(api.rounds.abandon);
	const submit = useSubmit();
	const { setSimulating } = useSimulationMode();

	async function onStop() {
		if (!(await confirm(stopRoundQuestion(active, t)))) return;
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
						if (submit.pending) return;
						setSimulating(false);
						router.dismissAll();
						router.push("/play");
					},
				}}
			/>
			<GhostButton
				label={t.home.stopRound}
				onPress={() => void onStop()}
				loading={submit.pending}
				tone="danger"
				style={styles.stop}
			/>
			{submit.error ? (
				// `abandon` only fails with technical text, so never show that.
				<AppText
					selectable
					variant="footnote"
					accessibilityRole="alert"
					style={{ color: colors.danger }}
				>
					{t.home.stopError}
				</AppText>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	root: { gap: spacing.sm },
	stop: { alignSelf: "flex-start" },
});
