import type { Ref } from "react";
import {
	StyleSheet,
	TextInput,
	type TextInputInstance,
	View,
} from "react-native";
import { useI18n } from "../../../i18n";
import { spacing, type, useTokens } from "../../../theme";
import { Segmented } from "../../../ui/segmented";
import { AppText } from "../../../ui/text";
import {
	type HandicapFieldText,
	typeHandicapText,
} from "./handicap-field-model";

type Sign = "regular" | "plus";

/**
 * One handicap index field for the first run, Profile → Handicap and a
 * player in round setup (APP-1247): a Regular / Plus choice, then the digits
 * on the decimal pad, which has no "+". `joinHandicapText(value)` is the text
 * for `parseHandicapIndex`.
 */
export function HandicapField({
	ref,
	value,
	onChange,
	label,
	appearance = "row",
	error,
	autoFocus,
	onSubmitEditing,
}: {
	ref?: Ref<TextInputInstance>;
	value: HandicapFieldText;
	onChange: (next: HandicapFieldText) => void;
	label: string;
	/** `hero`: the large number of the first run. `row`: inside a form section. */
	appearance?: "hero" | "row";
	error?: string;
	autoFocus?: boolean;
	onSubmitEditing?: () => void;
}) {
	const { t, numbers } = useI18n();
	const colors = useTokens();
	const hero = appearance === "hero";
	return (
		<View style={[styles.field, hero && styles.hero]}>
			{hero ? null : <AppText variant="row">{label}</AppText>}
			<View style={styles.line}>
				<View style={styles.sign}>
					<Segmented<Sign>
						options={[
							{ value: "regular", label: t.profile.handicapRegular },
							{ value: "plus", label: t.profile.handicapPlus },
						]}
						value={value.plus ? "plus" : "regular"}
						onChange={(sign) => onChange({ ...value, plus: sign === "plus" })}
					/>
				</View>
				<View style={styles.number}>
					{value.plus ? (
						<AppText
							variant={hero ? "quantity" : "metric"}
							importantForAccessibility="no"
							accessibilityElementsHidden
						>
							+
						</AppText>
					) : null}
					<TextInput
						ref={ref}
						value={value.digits}
						onChangeText={(typed) => onChange(typeHandicapText(value, typed))}
						accessibilityLabel={label}
						accessibilityHint={
							value.plus ? t.profile.handicapPlusOn : undefined
						}
						placeholder={numbers.handicap(18.4)}
						placeholderTextColor={colors.textFaint}
						// The decimal pad shows the phone's own separator; a "," and a
						// "." both parse. The sign is the choice beside it.
						keyboardType="decimal-pad"
						autoFocus={autoFocus}
						autoCorrect={false}
						spellCheck={false}
						returnKeyType="done"
						onSubmitEditing={onSubmitEditing}
						style={[
							hero ? type.quantity : type.metric,
							styles.input,
							{ color: colors.text },
						]}
					/>
				</View>
			</View>
			{error ? (
				<AppText
					selectable
					variant="footnote"
					accessibilityRole="alert"
					style={{ color: colors.danger }}
				>
					{error}
				</AppText>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	field: {
		gap: spacing.sm,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	hero: { paddingVertical: spacing.md },
	line: { flexDirection: "row", alignItems: "center", gap: spacing.md },
	sign: { flexShrink: 0, minWidth: 150 },
	number: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "flex-end",
	},
	input: {
		flexShrink: 1,
		minWidth: 60,
		textAlign: "right",
		fontVariant: ["tabular-nums"],
		paddingVertical: 0,
	},
});
