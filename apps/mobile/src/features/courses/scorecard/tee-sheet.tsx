import { type TeeMarker, teeColor } from "@fairway/core/scorecard";
import type { TeeDraft } from "@fairway/core/scorecard-draft";
import { useRef, useState } from "react";
import { StyleSheet, type TextInputInstance, View } from "react-native";
import { useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { FormInlineTextRow, FormSection, TextAction } from "../../../ui/form";
import { AppText } from "../../../ui/text";
import {
	TEE_GENDERS,
	TEE_KEYS,
	type TeeGender,
	teeName,
} from "./scorecard-model";
import {
	FieldAccessory,
	ScorecardSheet,
	TeeDot,
	useShownErrors,
} from "./scorecard-sheet";

const FIELDS = TEE_GENDERS.flatMap((g) =>
	(["cr", "slope"] as const).map((k) => ({ gender: g, kind: k })),
);
const key = (f: { gender: TeeGender; kind: "cr" | "slope" }) =>
	`${f.gender}.${f.kind}`;

/**
 * A tee's ratings (boards b6, b7): course rating and slope for men and women,
 * and Remove tee. Writes straight into the editor's draft.
 */
export function TeeSheet({
	tee,
	byField: allErrors,
	setTee,
	onRemove,
	onClose,
}: {
	tee: TeeDraft;
	byField: ReadonlyMap<string, string>;
	setTee: (marker: TeeMarker, change: Partial<TeeDraft>) => void;
	onRemove: () => void;
	onClose: () => void;
}) {
	const { t, locale } = useI18n();
	const copy = t.courses;
	const colors = useTokens();
	const name = teeName(tee.marker, locale);
	const inputs = useRef<Record<string, TextInputInstance | null>>({});
	const [field, setField] = useState(key(FIELDS[0]));
	const index = FIELDS.findIndex((f) => key(f) === field);
	const focus = (i: number) => {
		const target = key(FIELDS[i]);
		setField(target);
		inputs.current[target]?.focus();
	};
	const { visible: byField, reveal } = useShownErrors(allErrors);
	const own = byField.get(`tee.${tee.marker}`);

	return (
		<ScorecardSheet
			testID="scorecard-tee-sheet"
			title={
				<>
					<TeeDot color={teeColor(tee.marker)} />
					<AppText variant="control" accessibilityRole="header">
						{name}
					</AppText>
				</>
			}
			onClose={onClose}
			accessory={
				<FieldAccessory
					onPrevious={index > 0 ? () => focus(index - 1) : undefined}
					onNextField={
						index < FIELDS.length - 1 ? () => focus(index + 1) : undefined
					}
					next={index < FIELDS.length - 1 ? copy.cardNext : copy.cardDone}
					onNext={() =>
						index < FIELDS.length - 1 ? focus(index + 1) : onClose()
					}
				/>
			}
		>
			{TEE_GENDERS.map((gender) => {
				const messages = [
					...new Set(
						(["cr", "slope"] as const).flatMap((kind) => {
							const m = byField.get(`tee.${tee.marker}.${gender}.${kind}`);
							return m ? [m] : [];
						}),
					),
				];
				return (
					<View key={gender} style={styles.group}>
						<FormSection
							title={gender === "men" ? copy.cardMen : copy.cardWomen}
						>
							{(["cr", "slope"] as const).map((kind) => {
								const draftKey = TEE_KEYS[gender][kind];
								const k = `${gender}.${kind}`;
								return (
									<FormInlineTextRow
										key={k}
										ref={(node) => {
											inputs.current[k] = node;
										}}
										label={
											kind === "cr" ? copy.cardCourseRating : copy.cardSlope
										}
										value={tee[draftKey]}
										accessibilityLabel={`${
											gender === "men" ? copy.cardMen : copy.cardWomen
										}, ${kind === "cr" ? copy.cardCourseRating : copy.cardSlope}`}
										accessibilityHint={byField.get(
											`tee.${tee.marker}.${gender}.${kind}`,
										)}
										invalid={byField.has(`tee.${tee.marker}.${gender}.${kind}`)}
										onChangeText={(value) =>
											setTee(tee.marker, { [draftKey]: value })
										}
										onFocus={() => setField(k)}
										onBlur={() =>
											reveal([`tee.${tee.marker}.${k}`, `tee.${tee.marker}`])
										}
										keyboardType={kind === "cr" ? "decimal-pad" : "number-pad"}
									/>
								);
							})}
						</FormSection>
						{messages.map((m) => (
							<AppText
								key={m}
								accessibilityRole="alert"
								style={[styles.error, { color: colors.danger }]}
							>
								{m}
							</AppText>
						))}
					</View>
				);
			})}
			<AppText variant="caption" style={styles.inset}>
				{copy.cardTeeFooter}
			</AppText>
			{own ? (
				<AppText
					accessibilityRole="alert"
					style={[styles.error, { color: colors.danger }]}
				>
					{own}
				</AppText>
			) : null}
			<FormSection footer={copy.cardRemoveTeeFooter}>
				<TextAction label={copy.cardRemoveTee} destructive onPress={onRemove} />
			</FormSection>
		</ScorecardSheet>
	);
}

const styles = StyleSheet.create({
	group: { gap: spacing.sm },
	inset: { paddingHorizontal: spacing.md },
	error: { fontWeight: "600", paddingHorizontal: spacing.md },
});
