import { parseHandicapIndex } from "@fairway/core/handicap";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { api } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { useSubmit } from "../../../convex/use-submit";
import { useI18n } from "../../../i18n";
import { FormScreen, FormSection } from "../../../ui/form";
import { NavHeader } from "../../../ui/nav-header";
import { SkeletonList } from "../../../ui/skeleton";
import { HandicapField } from "./handicap-field";
import { joinHandicapText, splitHandicapText } from "./handicap-field-model";

export function HandicapScreen() {
	const settings = useLiveQuery(api.settings.get);
	if (settings === undefined) {
		return (
			<FormScreen>
				<SkeletonList rows={1} />
			</FormScreen>
		);
	}
	return <HandicapForm initial={settings.handicapIndex} />;
}

function HandicapForm({ initial }: { initial: number | null }) {
	const { t, numbers } = useI18n();
	const router = useRouter();
	const update = useMutation(api.settings.update);
	const [value, setValue] = useState(() =>
		splitHandicapText(initial === null ? "" : numbers.handicap(initial)),
	);
	const submit = useSubmit();

	async function onSave() {
		const parsed = parseHandicapIndex(joinHandicapText(value));
		if (!parsed.valid) {
			submit.setError(t.profile.handicapInvalid);
			return;
		}
		await submit.run(() => update({ handicapIndex: parsed.value }), {
			errorFallback: t.profile.saveError,
			onSuccess: () => router.back(),
		});
	}

	return (
		<>
			<NavHeader
				title={t.profile.handicap}
				right={{
					label: t.common.save,
					onPress: () => void onSave(),
					disabled: submit.pending,
				}}
			/>
			<FormScreen>
				<FormSection footer={t.profile.handicapHint}>
					<HandicapField
						label={t.profile.handicap}
						value={value}
						onChange={(next) => {
							setValue(next);
							submit.setError(null);
						}}
						onSubmitEditing={() => void onSave()}
						autoFocus
						error={submit.error ?? undefined}
					/>
				</FormSection>
			</FormScreen>
		</>
	);
}
