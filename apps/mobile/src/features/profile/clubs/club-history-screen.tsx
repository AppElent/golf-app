import {
	distanceValue,
	formatDistance,
	type Units,
} from "@fairway/core/format";
import { useConvexConnectionState } from "convex/react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { api, type Doc } from "../../../convex/api";
import { useLiveQuery, useQuery } from "../../../convex/query-cache";
import { dateLocale, fmt, plural, useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { GhostButton } from "../../../ui/button";
import { FormScreen, FormSection } from "../../../ui/form";
import { NavHeader } from "../../../ui/nav-header";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { useUnits } from "../use-units";

type Change = Doc<"clubDistanceChanges">;

function HistoryRow({
	row,
	previous,
	units,
	current,
	preview,
}: {
	row: Change;
	previous?: Change;
	units: Units;
	current?: boolean;
	preview?: boolean;
}) {
	const {
		t: { clubs: t, stats },
		locale,
	} = useI18n();
	const date =
		row.at === undefined
			? t.unknownDate
			: new Date(row.at).toLocaleDateString(dateLocale(locale), {
					day: "numeric",
					month: "short",
					year: "numeric",
				});
	const source =
		row.at === undefined
			? t.legacy
			: row.source === "measured" && row.shots
				? fmt(t.fromShots, {
						shots: plural(locale, row.shots, stats.clubShots),
					})
				: t.entered;
	const changes: string[] = [];
	function difference(label: string, value: number, before: number) {
		const delta =
			Number(distanceValue(value, units)) -
			Number(distanceValue(before, units));
		if (delta)
			changes.push(`${label} ${delta > 0 ? "+" : ""}${delta} ${units}`);
	}
	if (previous) {
		difference(t.carry, row.carryMeters, previous.carryMeters);
		if (row.totalMeters !== undefined && previous.totalMeters !== undefined)
			difference(t.total, row.totalMeters, previous.totalMeters);
		else if (row.totalMeters !== previous.totalMeters)
			changes.push(
				row.totalMeters === undefined ? t.totalRemoved : t.totalAdded,
			);
	} else if (row.at !== undefined) changes.push(t.added);
	return (
		<View accessible style={{ padding: spacing.md, gap: spacing.xs }}>
			<AppText variant="label">
				{current ? (preview ? t.now : fmt(t.since, { date })) : date}
			</AppText>
			<AppText>
				{t.carry} {formatDistance(row.carryMeters, units)} · {t.total}{" "}
				{formatDistance(row.totalMeters, units)}
			</AppText>
			<AppText variant="caption">
				{[source, ...(preview ? [] : changes)].join(" · ")}
			</AppText>
		</View>
	);
}

export function HistoryPreview({
	club,
	units,
}: {
	club: Doc<"clubs">;
	units: Units;
}) {
	const {
		t: { clubs: t },
	} = useI18n();
	const router = useRouter();
	const { isWebSocketConnected } = useConvexConnectionState();
	const rows = useLiveQuery(api.clubs.history, { clubId: club._id });
	return (
		<FormSection title={t.history} footer={t.historyHelp}>
			{!isWebSocketConnected ? (
				<AppText style={{ padding: spacing.md }}>{t.offlineHistory}</AppText>
			) : !rows ? (
				<SkeletonList rows={2} />
			) : rows.length < 2 ? (
				<AppText style={{ padding: spacing.md }}>{t.emptyHistory}</AppText>
			) : (
				<>
					{rows.slice(0, 3).map((row, i) => (
						<HistoryRow
							key={row._id}
							row={row}
							units={units}
							current={i === 0}
							preview
						/>
					))}
					<GhostButton
						label={fmt(t.allChanges, { count: rows.length })}
						onPress={() =>
							router.push({
								pathname: "/profile/club-history",
								params: { clubId: club._id },
							})
						}
					/>
				</>
			)}
		</FormSection>
	);
}

export function ClubHistoryScreen() {
	const { clubId } = useLocalSearchParams<{ clubId: string }>();
	const clubs = useQuery(api.clubs.list, { exact: true });
	const club = clubs?.find((c) => c._id === clubId);
	const rows = useLiveQuery(
		api.clubs.history,
		club ? { clubId: club._id } : "skip",
	);
	const units = useUnits();
	const {
		t: { clubs: t },
	} = useI18n();
	const { isWebSocketConnected } = useConvexConnectionState();
	const years = new Map<string, { row: Change; previous?: Change }[]>();
	for (const [index, row] of (rows ?? []).entries()) {
		if (index === 0) continue;
		const year =
			row.at === undefined ? t.earlier : String(new Date(row.at).getFullYear());
		const group = years.get(year) ?? [];
		group.push({ row, previous: rows?.[index + 1] });
		years.set(year, group);
	}
	return (
		<>
			<NavHeader title={t.history} />
			<FormScreen>
				{!isWebSocketConnected ? (
					<AppText>{t.offlineHistory}</AppText>
				) : clubs && !club ? (
					<AppText>{t.missing}</AppText>
				) : !rows ? (
					<SkeletonList rows={4} />
				) : !rows.length ? (
					<AppText>{t.emptyHistory}</AppText>
				) : (
					<>
						<FormSection
							title={`${club?.name} · ${t.now}`}
							footer={t.measuredHelp}
						>
							<HistoryRow
								row={rows[0]}
								previous={rows[1]}
								units={units}
								current
							/>
						</FormSection>
						{Array.from(years, ([year, group]) => (
							<FormSection key={year} title={year}>
								{group.map(({ row, previous }) => (
									<HistoryRow
										key={row._id}
										row={row}
										previous={previous}
										units={units}
									/>
								))}
							</FormSection>
						))}
					</>
				)}
			</FormScreen>
		</>
	);
}
