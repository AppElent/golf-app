import { formatCode } from "@fairway/core/competition";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { api } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { dateLocale, plural, useI18n } from "../../../i18n";
import { metrics, spacing } from "../../../theme";
import { PrimaryButton } from "../../../ui/button";
import { EmptyState } from "../../../ui/empty-state";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { SkeletonList } from "../../../ui/skeleton";

/** The organiser's competitions, newest day first (APP-1731). */
export function CompetitionsListScreen() {
	const { t, locale } = useI18n();
	const router = useRouter();
	const competitions = useQuery(api.competitions.mine);
	const create = (
		<PrimaryButton
			label={t.competitions.newCompetition}
			onPress={() => router.push("/competitions/new")}
		/>
	);

	if (competitions === undefined) {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				<SkeletonList rows={3} />
			</ScrollView>
		);
	}

	if (competitions.length === 0) {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				<EmptyState
					title={t.competitions.emptyTitle}
					body={t.competitions.emptyBody}
				/>
				<View style={styles.action}>{create}</View>
			</ScrollView>
		);
	}

	return (
		<ScrollView
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.content}
		>
			<View style={styles.action}>{create}</View>
			<InsetList>
				{competitions.map((c) => (
					<InsetRow
						key={c._id}
						leading={{ symbol: c.finished ? "flag.checkered" : "trophy" }}
						title={c.name}
						secondary={[
							new Date(`${c.date}T12:00:00`).toLocaleDateString(
								dateLocale(locale),
								{ day: "numeric", month: "short", year: "numeric" },
							),
							c.courseName,
							plural(locale, c.flights, t.competitions.listSummary),
							c.finished ? t.competitions.finishedBadge : null,
						]
							.filter(Boolean)
							.join(" · ")}
						value={formatCode(c.code)}
						chevron
						onPress={() =>
							router.push({
								pathname: "/competitions/[competitionId]",
								params: { competitionId: c._id },
							})
						}
					/>
				))}
			</InsetList>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	content: {
		paddingHorizontal: metrics.screenGutter,
		paddingBottom: spacing.xl,
		gap: spacing.md,
	},
	action: { paddingTop: spacing.sm },
});
