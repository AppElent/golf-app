import { formatTravelDistance } from "@fairway/core/format";
import { NEW_SCORECARD_COURSE_URL } from "@fairway/core/web-app";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { api } from "../../../convex/api";
import { useLiveQuery, useQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import { metrics, spacing } from "../../../theme";
import { GhostButton } from "../../../ui/button";
import { EmptyState } from "../../../ui/empty-state";
import { FormSearchField } from "../../../ui/form";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { HAS_MAP_IMAGERY } from "../../location/map/map-imagery";
import { useCurrentPosition } from "../../location/position/use-current-position";
import { openInBrowser } from "../../profile/open-in-browser";
import { useUnits } from "../../profile/use-units";
import { RoundInProgress } from "../../rounds/components/round-in-progress";
import { pickerGroups } from "./course-picker-model";

export function CoursePickerScreen() {
	const router = useRouter();
	const { t } = useI18n();
	const courses = useQuery(api.courses.list);
	const settings = useQuery(api.settings.get);
	// The real round, whatever simulation mode shows: only it blocks a start.
	const active = useLiveQuery(api.rounds.active);
	const { state, request } = useCurrentPosition();
	const [query, setQuery] = useState("");

	const position = state.status === "ready" ? state.position : null;
	const units = useUnits();
	const homeCourseId = settings?.homeCourseId ?? null;
	const groups = courses
		? pickerGroups(courses, { query, position, homeCourseId })
		: undefined;

	// "Course not listed?": ask Fairway to add the club (APP-2064), or type
	// its scorecard in on the web to play today (APP-1251).
	// With no results the first row names the query and prefills the club.
	const notListed = (typed = "") => (
		<InsetList header={t.courses.notListed}>
			{/* The suggestion needs a map to place its pin on. */}
			{HAS_MAP_IMAGERY ? (
				<InsetRow
					leading={{ symbol: "envelope" }}
					title={
						typed
							? fmt(t.courses.suggestClubQuery, { query: typed })
							: t.courses.suggestClub
					}
					secondary={t.courses.suggestClubHint}
					accent
					chevron
					onPress={() =>
						router.push(
							typed
								? { pathname: "/suggest-club", params: { club: typed } }
								: "/suggest-club",
						)
					}
				/>
			) : null}
			<InsetRow
				leading={{ symbol: "plus" }}
				title={t.courses.newFromCard}
				secondary={t.courses.newFromCardHint}
				accent
				external
				accessibilityHint={t.profile.opensInBrowser}
				onPress={() => {
					void openInBrowser(NEW_SCORECARD_COURSE_URL, {
						title: t.courses.newFromCard,
						message: t.profile.browserFailed,
					});
				}}
			/>
		</InsetList>
	);
	const newFromCard = notListed();

	if (active) {
		return (
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				<Stack.Screen options={{ title: t.courses.title }} />
				<RoundInProgress active={active} />
			</ScrollView>
		);
	}

	return (
		<ScrollView
			contentInsetAdjustmentBehavior="automatic"
			// Dragging the list puts the keyboard away, uncovering what's below.
			keyboardDismissMode="interactive"
			keyboardShouldPersistTaps="handled"
			contentContainerStyle={styles.content}
		>
			<Stack.Screen options={{ title: t.courses.title }} />
			<FormSearchField
				label={t.courses.search}
				value={query}
				onChangeText={setQuery}
			/>

			{state.status === "unknown" ||
			state.status === "denied" ||
			state.status === "unavailable" ? (
				<View style={styles.locationPrompt}>
					<AppText variant="footnote" style={styles.flex}>
						{state.status === "unavailable"
							? t.courses.locationUnavailable
							: t.courses.locationOff}
					</AppText>
					{state.status === "denied" ? null : (
						<GhostButton
							label={
								state.status === "unknown"
									? t.courses.allowLocation
									: t.common.retry
							}
							onPress={request}
						/>
					)}
				</View>
			) : state.status === "locating" && !position ? (
				<AppText variant="footnote">{t.courses.locating}</AppText>
			) : null}

			{groups === undefined ? (
				<SkeletonList rows={4} />
			) : courses?.length === 0 ? (
				<>
					<EmptyState title={t.courses.empty} body={t.courses.emptyHint} />
					{newFromCard}
				</>
			) : groups.yours.length + groups.others.length === 0 ? (
				<>
					{/* Inline, not the tall "search" state: "Course not listed?"
					    must stay in view on a small screen. */}
					<EmptyState body={fmt(t.courses.noMatch, { query })} />
					{notListed(query.trim())}
				</>
			) : (
				<>
					{groups.yours.length > 0 ? (
						<InsetList header={t.courses.yours}>
							{groups.yours.map((course) => (
								<InsetRow
									key={course._id}
									leading={{
										symbol:
											course._id === homeCourseId ? "house.fill" : "flag.fill",
									}}
									title={course.name}
									secondary={[
										course._id === homeCourseId ? t.courses.home : null,
										t.setup.myCourse,
										course.city,
									]
										.filter(Boolean)
										.join(" · ")}
									chevron
									onPress={() => router.push(`/setup/${course._id}`)}
								/>
							))}
						</InsetList>
					) : null}
					{groups.others.length > 0 ? (
						<InsetList header={position ? t.courses.nearby : t.courses.all}>
							{groups.others.map((course) => (
								<InsetRow
									key={course._id}
									leading={{
										symbol:
											course._id === homeCourseId ? "house.fill" : "flag.fill",
									}}
									title={course.name}
									secondary={[
										course._id === homeCourseId ? t.courses.home : null,
										course.ownerId ? t.setup.myCopy : null,
										course.city,
									]
										.filter(Boolean)
										.join(" · ")}
									value={
										course.distanceMeters === null
											? undefined
											: formatTravelDistance(course.distanceMeters, units)
									}
									chevron
									onPress={() => router.push(`/setup/${course._id}`)}
								/>
							))}
						</InsetList>
					) : null}
					{newFromCard}
				</>
			)}
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	content: {
		paddingHorizontal: metrics.screenGutter,
		paddingBottom: spacing.xxl,
		gap: spacing.md,
	},
	locationPrompt: {
		flexDirection: "row",
		alignItems: "center",
		gap: spacing.sm,
	},
	flex: { flex: 1 },
});
