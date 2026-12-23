import { useMutation } from "convex/react";
import { ScrollView, StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { convexErrorMessage } from "../../../convex/error-message";
import { useQuery } from "../../../convex/query-cache";
import { dateLocale, fmt, useI18n } from "../../../i18n";
import { metrics, spacing } from "../../../theme";
import { EmptyState } from "../../../ui/empty-state";
import { InsetList } from "../../../ui/inset-list";
import { SkeletonList } from "../../../ui/skeleton";
import { useToast } from "../../../ui/toast";
import { OpenRoundCard } from "../components/open-round-card";
import { RoundRow } from "../components/round-row";
import { teamRoundName } from "../components/round-row-model";
import { useAbandoning } from "../use-abandon-round";
import { useActiveRound } from "../use-active-round";
import { groupByMonth } from "./history-model";
import { useConfirmDeleteRound } from "./use-delete-round";

export function RoundsHistoryScreen() {
	const { t, locale } = useI18n();
	const toast = useToast();
	const history = useQuery(api.rounds.history, {
		limit: 200,
		teamRounds: true,
	});
	const confirmDelete = useConfirmDeleteRound();
	const remove = useMutation(api.rounds.remove);
	// The open round, above the finished ones (APP-2061).
	const active = useActiveRound();
	const discarding = useAbandoning(active?.round._id);
	const open = active ? (
		<OpenRoundCard active={active} disabled={discarding} />
	) : null;

	// Each row deletes on its own: one waiting for a connection blocks no other.
	async function deleteRound(roundId: Id<"rounds">) {
		if (!(await confirmDelete())) return;
		try {
			await remove({ roundId });
		} catch (e) {
			toast.error(convexErrorMessage(e, t.rounds.deleteError));
		}
	}

	if (history === undefined) {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				<SkeletonList rows={5} />
			</ScrollView>
		);
	}
	if (history.length === 0) {
		// Inside the scroll view, so it sits below the large title, not under
		// the status bar.
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				{open}
				<EmptyState title={t.rounds.empty} body={t.rounds.emptyHint} />
			</ScrollView>
		);
	}

	const locale_ = dateLocale(locale);
	return (
		<ScrollView
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.content}
		>
			{open}
			{groupByMonth(history, locale_).map((section) => (
				<View key={section.key}>
					<InsetList header={section.title}>
						{section.rounds.map((round) => (
							<RoundRow
								key={round._id}
								round={round}
								secondary={[
									new Date(round.startedAt).toLocaleDateString(locale_, {
										weekday: "short",
										day: "numeric",
									}),
									round.loopLabel ??
										fmt(t.rounds.holes, { n: round.holeCount }),
									teamRoundName(round, t),
								]
									.filter(Boolean)
									.join(" · ")}
								actions={[
									{
										key: "delete",
										label: t.common.delete,
										systemImage: "trash",
										destructive: true,
										onPress: () => void deleteRound(round._id),
									},
								]}
							/>
						))}
					</InsetList>
				</View>
			))}
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	content: {
		paddingHorizontal: metrics.screenGutter,
		paddingBottom: spacing.xxl,
		gap: spacing.lg,
	},
});
