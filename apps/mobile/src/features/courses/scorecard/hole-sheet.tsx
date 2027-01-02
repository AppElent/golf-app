import { teeColor } from "@fairway/core/scorecard";
import type { HoleDraft, ScorecardDraft } from "@fairway/core/scorecard-draft";
import { useEffect, useRef, useState } from "react";
import {
	Platform,
	StyleSheet,
	type TextInputInstance,
	View,
} from "react-native";
import { haptics } from "../../../feedback/haptics";
import { fmt, useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { ChoiceChip } from "../../../ui/choice-tile";
import { FormInlineTextRow, FormSection } from "../../../ui/form";
import { AppText } from "../../../ui/text";
import {
	fieldValue,
	firstEmptyField,
	holeFields,
	holeIssueField,
	nextStep,
	teeName,
} from "./scorecard-model";
import {
	FieldAccessory,
	ScorecardSheet,
	TeeDot,
	useShownErrors,
} from "./scorecard-sheet";

const PARS = ["3", "4", "5", "6"] as const;

/**
 * One hole of the card (boards b8–b11): par in one tap, then SI and each tee's
 * length, walked with Next. After the last field Next opens the next hole in
 * the same sheet, so the keyboard and its accessory stay; on the last hole it
 * reads Done and closes.
 */
export function HoleSheet({
	draft,
	number,
	byField: allErrors,
	onHole,
	setHole,
	onClose,
}: {
	draft: ScorecardDraft;
	number: number;
	byField: ReadonlyMap<string, string>;
	onHole: (number: number) => void;
	setHole: (number: number, change: (h: HoleDraft) => HoleDraft) => void;
	onClose: () => void;
}) {
	const { t, locale } = useI18n();
	const copy = t.courses;
	const colors = useTokens();
	const total = draft.holes.length;
	const hole = draft.holes.find((h) => h.number === number);
	const fields = holeFields(draft);
	const { visible: byField, reveal } = useShownErrors(allErrors);
	const [field, setField] = useState(() => firstEmptyField(draft, number));
	// Keyed by field, not by hole: the same inputs serve every hole, so moving
	// on keeps the keyboard up.
	const inputs = useRef<Record<string, TextInputInstance | null>>({});
	const focus = (target: string) => {
		setField(target);
		inputs.current[target]?.focus();
	};
	// Focus follows a hole change once its fields have rendered.
	const pending = useRef<string | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs after each hole change, when the target field has rendered
	useEffect(() => {
		if (pending.current === null) return;
		const target = pending.current;
		pending.current = null;
		inputs.current[target]?.focus();
	}, [number]);

	if (!hole) return null;

	const step = nextStep(draft, number, field);
	const next = () => {
		if (step.kind === "field") focus(step.field);
		else if (step.kind === "hole") {
			// Reaching a hole is like opening it: what's already wrong there shows.
			reveal(allErrors.keys());
			const target = firstEmptyField(draft, step.number);
			pending.current = target;
			setField(target);
			onHole(step.number);
		} else onClose();
	};
	const index = fields.indexOf(field);
	const set = (key: string, value: string) =>
		setHole(number, (h) =>
			key === "si"
				? { ...h, strokeIndex: value }
				: {
						...h,
						lengths: { ...h.lengths, [key.slice("length.".length)]: value },
					},
		);

	const message = (key: string) => byField.get(holeIssueField(number, key));
	const scoreMessages = [message("par"), message("si")].filter(
		(m): m is string => !!m,
	);
	const lengthMessages = [
		...new Set(
			draft.tees
				.map((tee) => message(`length.${tee.marker}`))
				.filter((m): m is string => !!m),
		),
	];
	const errorLines = (lines: string[]) =>
		lines.map((m) => (
			<AppText
				key={m}
				accessibilityRole="alert"
				style={[styles.error, { color: colors.danger }]}
			>
				{m}
			</AppText>
		));

	const input = (key: string, label: string, unit?: string) => (
		<FormInlineTextRow
			key={key}
			ref={(node) => {
				inputs.current[key] = node;
			}}
			label={label}
			unit={unit}
			value={fieldValue(hole, key)}
			invalid={message(key) !== undefined}
			accessibilityHint={message(key)}
			onChangeText={(value) => set(key, value)}
			onFocus={() => setField(key)}
			onBlur={() => reveal([holeIssueField(number, key)])}
			keyboardType="number-pad"
			selectTextOnFocus={false}
		/>
	);

	return (
		<ScorecardSheet
			testID="scorecard-hole-sheet"
			title={
				<AppText variant="control" accessibilityRole="header">
					{fmt(copy.cardHoleTitle, { n: number, total })}
				</AppText>
			}
			onClose={onClose}
			onShow={() => inputs.current[field]?.focus()}
			accessory={
				<FieldAccessory
					onPrevious={index > 0 ? () => focus(fields[index - 1]) : undefined}
					onNextField={
						index < fields.length - 1
							? () => focus(fields[index + 1])
							: undefined
					}
					next={
						step.kind === "field"
							? copy.cardNext
							: step.kind === "hole"
								? fmt(copy.cardNextHole, { n: step.number })
								: copy.cardDone
					}
					onNext={next}
				/>
			}
		>
			<View style={styles.group}>
				<AppText variant="label">{copy.cardPar}</AppText>
				<View
					style={styles.pars}
					accessibilityRole="radiogroup"
					accessibilityLabel={copy.cardPar}
				>
					{PARS.map((par) => (
						<View key={par} style={styles.par}>
							<ChoiceChip
								label={par}
								selected={hole.par.trim() === par}
								onPress={() => {
									haptics.selectionChanged();
									setHole(number, (h) => ({ ...h, par }));
								}}
							/>
						</View>
					))}
				</View>
				<FormSection>{input("si", copy.cardStrokeIndex)}</FormSection>
				{errorLines(scoreMessages)}
			</View>
			{draft.tees.length > 0 ? (
				<View style={styles.group}>
					<FormSection footer={copy.cardHoleLengths}>
						{draft.tees.map((tee) => (
							<View key={tee.marker} style={styles.lengthRow}>
								<View style={styles.lengthDot}>
									<TeeDot color={teeColor(tee.marker)} />
								</View>
								<View style={styles.flex}>
									{input(
										`length.${tee.marker}`,
										fmt(copy.cardLength, { tee: teeName(tee.marker, locale) }),
										copy.cardMeters,
									)}
								</View>
							</View>
						))}
					</FormSection>
					{errorLines(lengthMessages)}
				</View>
			) : null}
			{/* Room for the Android bar under the last field. */}
			{Platform.OS === "android" ? <View style={styles.androidSpace} /> : null}
		</ScorecardSheet>
	);
}

const styles = StyleSheet.create({
	group: { gap: spacing.sm },
	pars: { flexDirection: "row", gap: spacing.sm },
	par: { flex: 1 },
	error: { fontWeight: "600", paddingHorizontal: spacing.md },
	lengthRow: { flexDirection: "row", alignItems: "center" },
	lengthDot: { paddingLeft: spacing.md },
	flex: { flex: 1 },
	androidSpace: { height: spacing.md },
});
