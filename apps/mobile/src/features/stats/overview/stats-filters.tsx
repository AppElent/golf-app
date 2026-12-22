import { type MenuAction, MenuView } from "@expo/ui/community/menu";
import {
	Host,
	RNHostView,
	Section,
	Menu as SwiftMenu,
	Toggle,
} from "@expo/ui/swift-ui";
import {
	accessibilityLabel,
	accessibilityValue,
} from "@expo/ui/swift-ui/modifiers";
import { WHS_WINDOW } from "@fairway/core/handicap";
import { filterRounds, periods, type StatsPeriod } from "@fairway/core/stats";
import { useState } from "react";
import { Platform, Pressable, useWindowDimensions, View } from "react-native";
import { api } from "../../../convex/api";
import { useQuery, useQueryBatches } from "../../../convex/query-cache";
import { fmt, plural, useI18n } from "../../../i18n";
import {
	PREFERENCE_KEYS,
	readPreference,
	writePreference,
} from "../../../prefs/local-preference";
import { radius, spacing, useTokens } from "../../../theme";
import { AppText } from "../../../ui/text";
import { STACK_FONT_SCALE } from "../../../ui/text-scale";

function initialPeriod() {
	const saved = readPreference(PREFERENCE_KEYS.statsPeriod);
	return periods.find((p) => p === saved) ?? "recent";
}

export function useStatsFilters() {
	const {
		t: { stats: t },
		locale,
	} = useI18n();
	const index = useQuery(api.rounds.statsIndex, {});
	const [period, setPeriod] = useState<StatsPeriod>(initialPeriod);
	const [course, setCourse] = useState(
		() => readPreference(PREFERENCE_KEYS.statsCourse) || null,
	);
	const courses = new Map<string, { name: string; count: number }>();
	for (const r of index ?? []) {
		const item = courses.get(r.courseId);
		if (item) item.count++;
		else courses.set(r.courseId, { name: r.courseName, count: 1 });
	}
	const courseId = course && courses.has(course) ? course : null;
	const today = new Date();
	const selected = filterRounds(index ?? [], period, courseId, today);
	const batches = [];
	for (let i = 0; i < selected.length; i += 40)
		batches.push({ ids: selected.slice(i, i + 40).map((r) => r._id) });
	const data = useQueryBatches(api.rounds.statsBatch, batches);
	const periodTitle = (p: StatsPeriod) =>
		p === "recent" ? fmt(t.averagesWindow, { n: WHS_WINDOW }) : t[p];
	const courseTitle = courseId ? courses.get(courseId)?.name : t.anyCourse;
	const count = (n: number) => plural(locale, n, t.roundCount);
	const change = (p: StatsPeriod, c: string | null) => {
		setPeriod(p);
		setCourse(c);
		writePreference(PREFERENCE_KEYS.statsPeriod, p);
		writePreference(PREFERENCE_KEYS.statsCourse, c ?? "");
	};
	return {
		history: index ? data?.flat() : undefined,
		emptyHint:
			courseId && period === "year"
				? fmt(t.noneYear, { course: courseTitle ?? t.anyCourse })
				: t.noneHint,
		selection: [periodTitle(period), courseId ? courseTitle : null]
			.filter(Boolean)
			.join(" · "),
		changed: period !== "recent" || !!courseId,
		reset: () => change("recent", null),
		period: {
			label: t.period,
			value: periodTitle(period),
			changed: period !== "recent",
			actions: periods.map((id) => ({
				id,
				title:
					periodTitle(id) +
					(id === "recent"
						? ""
						: " · " +
							count(filterRounds(index ?? [], id, courseId, today).length)),
				state: id === period ? ("on" as const) : ("off" as const),
			})),
			choose: (id: string) => {
				const p = periods.find((p) => p === id);
				if (p) change(p, courseId);
			},
		},
		course: {
			label: t.course,
			value: courseTitle ?? t.anyCourse,
			changed: !!courseId,
			actions: [
				{
					id: "all",
					title: t.anyCourse,
					state: courseId ? ("off" as const) : ("on" as const),
				},
				{
					title: "",
					displayInline: true,
					subactions: [...courses]
						.sort((a, b) => b[1].count - a[1].count)
						.map(([id, c]) => ({
							id,
							title: `${c.name} · ${count(c.count)}`,
							state: id === courseId ? ("on" as const) : ("off" as const),
						})),
				},
			],
			choose: (id: string) => change(period, id === "all" ? null : id),
		},
	};
}

type Filter = {
	label: string;
	value: string;
	changed: boolean;
	actions: MenuAction[];
	choose: (id: string) => void;
};

/** Toggles and inline sections, the only kinds of item the filters use. */
function menuItems(actions: MenuAction[], choose: (id: string) => void) {
	return actions.map((action, i) => {
		const id = action.id ?? action.title;
		return action.subactions ? (
			<Section key={id || i} title={action.title || undefined}>
				{menuItems(action.subactions, choose)}
			</Section>
		) : (
			<Toggle
				key={id}
				label={action.title}
				isOn={action.state === "on"}
				onIsOnChange={() => choose(id)}
			/>
		);
	});
}

function FilterMenu({ menu }: { menu: Filter }) {
	const colors = useTokens();
	const [expanded, setExpanded] = useState(false);
	const ink = menu.changed ? colors.accentInk : colors.text;
	const ios = Platform.OS === "ios";
	const pill = (
		<View
			// On iOS the SwiftUI menu is the button VoiceOver reads; this is only its look.
			{...(ios
				? {
						accessibilityElementsHidden: true,
						importantForAccessibility: "no-hide-descendants" as const,
					}
				: {
						accessible: true,
						accessibilityRole: "button" as const,
						// Only Android reports menu open and close events.
						accessibilityState: { expanded },
						accessibilityLabel: `${menu.label}: ${menu.value}`,
					})}
			style={{
				minHeight: 44,
				backgroundColor: menu.changed ? colors.accentDim : colors.surface,
				borderRadius: radius.pill,
				paddingHorizontal: spacing.md,
				flexDirection: "row",
				alignItems: "center",
				gap: spacing.xs,
			}}
		>
			<AppText
				variant="secondary"
				numberOfLines={1}
				style={{ color: ink, flexShrink: 1 }}
			>
				{menu.value}
			</AppText>
			<AppText style={{ color: ink }}>⌄</AppText>
		</View>
	);
	if (ios)
		// `MenuView` leaves the SwiftUI menu button without a name, so VoiceOver
		// met an unnamed button around the pill (APP-1788). A menu of our own
		// takes a label and value; iOS announces it as a pop-up button.
		return (
			<Host ignoreSafeArea="all">
				<SwiftMenu
					label={
						<RNHostView matchContents boundedByHost>
							{pill}
						</RNHostView>
					}
					modifiers={[
						accessibilityLabel(menu.label),
						accessibilityValue(menu.value),
					]}
				>
					{menuItems(menu.actions, menu.choose)}
				</SwiftMenu>
			</Host>
		);
	return (
		<MenuView
			actions={menu.actions}
			onOpenMenu={() => setExpanded(true)}
			onCloseMenu={() => setExpanded(false)}
			onPressAction={({ nativeEvent }) => menu.choose(nativeEvent.event)}
		>
			{pill}
		</MenuView>
	);
}

export function StatsFilters({
	filters: f,
}: {
	filters: ReturnType<typeof useStatsFilters>;
}) {
	const {
		t: { stats: t },
	} = useI18n();
	const colors = useTokens();
	const { fontScale } = useWindowDimensions();
	return (
		<View style={{ gap: spacing.xs }}>
			<View
				accessibilityLabel={t.filterGroup}
				style={{
					flexDirection: fontScale >= STACK_FONT_SCALE ? "column" : "row",
					flexWrap: "wrap",
					alignItems: "flex-start",
					gap: spacing.sm,
				}}
			>
				{[f.period, f.course].map((menu) => (
					<View key={menu.label} style={{ maxWidth: "100%" }}>
						<FilterMenu menu={menu} />
					</View>
				))}
				{f.changed ? (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={t.clearFilters}
						onPress={f.reset}
						style={{ minHeight: 44, justifyContent: "center" }}
					>
						<AppText style={{ color: colors.accentInk }}>× {t.clear}</AppText>
					</Pressable>
				) : null}
			</View>
			{f.changed ? <AppText variant="footnote">{t.fixed}</AppText> : null}
		</View>
	);
}
