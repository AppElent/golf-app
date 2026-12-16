import type { GreenMiss } from "@fairway/core/round";
import type { recoveryStats } from "@fairway/core/stats";
import { SymbolView } from "expo-symbols";
import { View } from "react-native";
import { fmt, useI18n } from "../../../i18n";
import { radius, spacing, useTokens } from "../../../theme";
import { InsetSection } from "../../../ui/inset-section";
import { AppText } from "../../../ui/text";

export function GreenMisses({
	stats,
	stacked,
}: {
	stats: ReturnType<typeof recoveryStats>;
	stacked: boolean;
}) {
	const {
		t: { stats: t },
	} = useI18n();
	const colors = useTokens();
	const { known, unknown, shares } = stats;
	const sides = ["short", "long", "left", "right"] as const;
	const sample = fmt(t.sampleMiss, { known, unknown });
	if (!known)
		return (
			<InsetSection header={t.miss}>
				<AppText variant="row">{t.unknown}</AppText>
				<AppText variant="secondary">
					{t.directionHint} {sample}
				</AppText>
			</InsetSection>
		);
	const max = Math.max(...sides.map((s) => shares[s] ?? 0));
	const leaders = sides.filter((s) => shares[s] === max);
	const pct = (s: GreenMiss) => `${Math.round((shares[s] ?? 0) * 100)}%`;
	const direction = (s: GreenMiss) => (
		<View
			key={s}
			style={{
				alignItems: "center",
				flexDirection: stacked ? "row" : "column",
				justifyContent: "space-between",
			}}
		>
			<AppText variant="secondary">{t[s]}</AppText>
			<AppText
				variant="titleSm"
				style={{
					fontVariant: ["tabular-nums"],
					color: shares[s] === max ? colors.accentInk : colors.text,
				}}
			>
				{pct(s)}
			</AppText>
		</View>
	);
	return (
		<InsetSection header={t.miss}>
			<View style={{ gap: spacing.sm }}>
				{leaders.length === 1 ? (
					<AppText variant="row">
						{fmt(t.leader, { side: t[leaders[0]].toLowerCase() })}
					</AppText>
				) : null}
				<View
					accessible
					accessibilityLabel={[
						t.miss,
						sample,
						...sides.map((s) => `${t[s]} ${pct(s)}`),
					].join(", ")}
					style={{ gap: spacing.sm }}
				>
					{stacked ? (
						sides.map(direction)
					) : (
						<>
							{direction("long")}
							<View
								style={{
									flexDirection: "row",
									justifyContent: "space-around",
									alignItems: "center",
								}}
							>
								{direction("left")}
								<View
									style={{
										padding: spacing.md,
										borderRadius: radius.pill,
										backgroundColor: colors.accentDim,
										alignItems: "center",
									}}
								>
									<SymbolView
										name={{ ios: "flag.fill", android: "flag" }}
										size={24}
										tintColor={colors.accentInk}
									/>
									<AppText variant="label" style={{ color: colors.accentInk }}>
										{t.green}
									</AppText>
								</View>
								{direction("right")}
							</View>
							{direction("short")}
						</>
					)}
				</View>
				<AppText variant="footnote" accessible={false}>
					{sample}
				</AppText>
			</View>
		</InsetSection>
	);
}
