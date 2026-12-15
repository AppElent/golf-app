import {
	distanceValue,
	formatDistance,
	type Units,
} from "@fairway/core/format";
import { clubDistances } from "@fairway/core/shots";
import { useConvexConnectionState, useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { type TextInputInstance, View } from "react-native";
import { api, type Doc } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { useSubmit } from "../../../convex/use-submit";
import { fmt, plural, useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { GhostButton } from "../../../ui/button";
import { FormScreen, FormSection, FormTextField } from "../../../ui/form";
import { NavHeader } from "../../../ui/nav-header";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { HistoryPreview } from "./club-history-screen";
import { parseCarry } from "./club-model";
import { ClubPreview } from "./club-preview";

export function ClubEditorScreen() {
	const { clubId } = useLocalSearchParams<{ clubId?: string }>();
	const clubs = useLiveQuery(api.clubs.list, { exact: true });
	const units = useLiveQuery(api.settings.get)?.units;
	const { t } = useI18n();
	if (!units || (clubId && clubs === undefined)) {
		return (
			<>
				<NavHeader
					title={clubId ? t.clubs.edit : t.clubs.add}
					right={{ label: t.common.save, onPress: () => {}, disabled: true }}
				/>
				<FormScreen>
					<SkeletonList rows={3} />
				</FormScreen>
			</>
		);
	}
	const club = clubId ? clubs?.find((c) => c._id === clubId) : undefined;
	if (clubId && !club)
		return (
			<>
				<NavHeader title={t.clubs.edit} />
				<FormScreen>
					<AppText>{t.clubs.missing}</AppText>
				</FormScreen>
			</>
		);
	return (
		<ClubForm
			key={club?._id ?? "new"}
			initialUnits={units}
			initialClub={club}
		/>
	);
}

function ClubForm({
	initialClub,
	initialUnits,
}: {
	initialClub?: Doc<"clubs">;
	initialUnits: Units;
}) {
	const colors = useTokens();
	const [club] = useState(initialClub);
	const [units] = useState(initialUnits);
	const { t, locale } = useI18n();
	const { isWebSocketConnected } = useConvexConnectionState();
	const totalRef = useRef<TextInputInstance>(null);
	const carryRef = useRef<TextInputInstance>(null);
	const nameRef = useRef<TextInputInstance>(null);
	const [total, setTotal] = useState(
		club?.totalMeters === undefined
			? ""
			: distanceValue(club.totalMeters, units),
	);
	const [adopted, setAdopted] = useState<{ meters: number; shots: number }>();
	const router = useRouter();
	const create = useMutation(api.clubs.create);
	const update = useMutation(api.clubs.update);
	const [name, setName] = useState(club?.name ?? "");
	const [carry, setCarry] = useState(
		club ? distanceValue(club.carryMeters, units) : "",
	);
	const [errors, setErrors] = useState<{
		name?: string;
		carry?: string;
		total?: string;
		save?: string;
	}>({});
	const submit = useSubmit();
	const shots = useLiveQuery(api.shots.mine);
	const learned = club
		? clubDistances(shots ?? []).find((d) => d.club === club.name)
		: undefined;

	async function onSave() {
		const parsed = parseCarry(carry, units, club?.carryMeters);
		const parsedTotal = parseCarry(
			total,
			units,
			adopted?.meters ?? club?.totalMeters,
		);
		const totalMeters =
			total.trim() && parsedTotal.ok
				? parsed.ok && Number(carry) === Number(total)
					? Math.max(parsed.value, parsedTotal.value)
					: parsedTotal.value
				: undefined;
		const invalid = fmt(t.clubs.distanceInvalid, {
			max: distanceValue(400, units),
			unit: units,
		});
		const next = {
			name: !name.trim() ? t.clubs.nameRequired : undefined,
			carry: parsed.ok ? undefined : invalid,
			total:
				total.trim() && !parsedTotal.ok
					? invalid
					: parsed.ok && totalMeters !== undefined && totalMeters < parsed.value
						? fmt(t.clubs.shortTotal, {
								carry: formatDistance(parsed.value, units),
							})
						: undefined,
		};
		setErrors(next);
		if (next.name || !parsed.ok || next.total) {
			(next.name ? nameRef : !parsed.ok ? carryRef : totalRef).current?.focus();
			return;
		}
		if (!isWebSocketConnected) {
			setErrors({ save: t.clubs.saveError });
			return;
		}
		const values = { name: name.trim(), carryMeters: parsed.value };
		await submit.run(
			() =>
				club
					? update({
							clubId: club._id,
							...(values.carryMeters !== club.carryMeters ||
							totalMeters !== club.totalMeters
								? {
										expected: {
											carryMeters: club.carryMeters,
											totalMeters: club.totalMeters,
										},
									}
								: {}),
							...(values.name !== club.name ? { name: values.name } : {}),
							...(values.carryMeters !== club.carryMeters
								? { carryMeters: values.carryMeters }
								: {}),
							...(totalMeters === club.totalMeters
								? {}
								: { totalMeters: totalMeters ?? null, shots: adopted?.shots }),
						}).catch((error: unknown) => {
							if (
								error instanceof ConvexError &&
								error.data?.code === "clubChanged"
							)
								throw new ConvexError(t.clubs.changed);
							throw error;
						})
					: create({ ...values, totalMeters }),
			{
				errorFallback: t.clubs.saveError,
				onSuccess: () => router.back(),
				onError: (save) => setErrors({ save }),
			},
		);
	}

	return (
		<>
			<NavHeader
				title={club ? t.clubs.edit : t.clubs.add}
				right={{
					label: t.common.save,
					onPress: () => void onSave(),
					disabled: submit.pending,
				}}
			/>
			<FormScreen>
				<FormSection footer={t.clubs.distanceHelp}>
					<FormTextField
						ref={nameRef}
						label={t.clubs.name}
						onSubmitEditing={() => carryRef.current?.focus()}
						value={name}
						onChangeText={setName}
						placeholder={t.clubs.namePlaceholder}
						autoFocus={!club}
						returnKeyType="next"
						error={errors.name}
					/>
					<ClubPreview name={name} />
					<FormTextField
						ref={carryRef}
						label={t.clubs.carry}
						suffix={units}
						accessibilityLabel={`${t.clubs.carry} (${units})`}
						value={carry}
						onChangeText={(value) => {
							setCarry(value);
							setErrors({});
						}}
						placeholder="150"
						keyboardType="number-pad"
						error={errors.carry}
					/>
					<FormTextField
						ref={totalRef}
						label={t.clubs.total}
						suffix={units}
						accessibilityLabel={`${t.clubs.total} (${units})`}
						value={total}
						onChangeText={(value) => {
							setErrors({});
							setAdopted(undefined);
							setTotal(value);
						}}
						placeholder={t.clubs.optional}
						keyboardType="number-pad"
						error={errors.total}
					/>
				</FormSection>
				{errors.save ? (
					<AppText style={{ color: colors.danger }} accessibilityRole="alert">
						{errors.save}
					</AppText>
				) : null}
				{learned ? (
					<FormSection title={t.clubs.onCourse} footer={t.clubs.advice}>
						<View style={{ padding: spacing.md, gap: spacing.xs }}>
							<AppText variant="titleSm">
								{formatDistance(learned.medianMeters, units)}{" "}
								{t.clubs.total.toLocaleLowerCase()}
							</AppText>
							<AppText variant="caption">
								{[
									plural(locale, learned.shots, t.stats.clubShots),
									learned.shots === 1
										? t.clubs.twoMore
										: learned.shots === 2
											? t.clubs.oneMore
											: fmt(t.stats.typical, {
													low: distanceValue(learned.lowMeters, units),
													high: formatDistance(learned.highMeters, units),
												}),
								].join(" · ")}
							</AppText>
						</View>
						<GhostButton
							label={fmt(t.clubs.useLearned, {
								median: formatDistance(learned.medianMeters, units),
							})}
							onPress={() => {
								setTotal(distanceValue(learned.medianMeters, units));
								setAdopted({
									meters: learned.medianMeters,
									shots: learned.shots,
								});
								setErrors({});
							}}
						/>
					</FormSection>
				) : null}
				{club ? <HistoryPreview club={club} units={units} /> : null}
			</FormScreen>
		</>
	);
}
