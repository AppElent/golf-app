import { useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSubmit } from "../../../convex/use-submit";
import {
	modalAnimation,
	useReduceMotion,
} from "../../../feedback/reduce-motion";
import { fmt, useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import {
	FormScreen,
	FormSection,
	FormTextField,
	GroupedSurface,
	TextAction,
} from "../../../ui/form";
import { Modal } from "../../../ui/modal";
import { AppText } from "../../../ui/text";

/** Freeze the browsed hole while the golfer writes, even if Play advances. */
export interface NoteDraft {
	holeNumber: number;
	label: string | number;
	text: string;
	readOnly: boolean;
}

export function HoleNoteSheet({
	draft,
	save,
	onClose,
}: {
	draft: NoteDraft;
	save?: (holeNumber: number, text: string) => Promise<unknown>;
	onClose: () => void;
}) {
	const { t } = useI18n();
	const copy = t.play.note;
	const colors = useTokens();
	const insets = useSafeAreaInsets();
	const reduce = useReduceMotion();
	const [text, setText] = useState(draft.text);
	const [discarding, setDiscarding] = useState(false);
	const { pending, error, setError, run } = useSubmit();
	const dirty = text.trim() !== draft.text;
	const removing = dirty && !text.trim();
	function cancel() {
		// Leaving cannot cancel a sent mutation. useSubmit ignores a late
		// success once this sheet unmounts, even if another note is open.
		if (dirty && !pending) setDiscarding(!discarding);
		else onClose();
	}
	function done() {
		if (!dirty) {
			onClose();
			return;
		}
		if (save)
			void run(() => save(draft.holeNumber, text), {
				errorFallback: copy.failed,
				onSuccess: onClose,
			});
	}
	return (
		<Modal
			testID="hole-note-sheet"
			visible
			presentationStyle="pageSheet"
			allowSwipeDismissal={!dirty || pending}
			animationType={modalAnimation(reduce)}
			onRequestClose={cancel}
		>
			<View
				style={[
					styles.sheet,
					{
						backgroundColor: colors.bg,
						paddingTop: Platform.OS === "ios" ? spacing.md : insets.top,
					},
				]}
			>
				<FormScreen
					nativeSheet={Platform.OS === "ios"}
					header={
						discarding ? undefined : (
							<View style={styles.bar}>
								{!draft.readOnly && (
									<TextAction
										label={pending ? t.play.close : t.common.cancel}
										onPress={cancel}
									/>
								)}
								<AppText variant="control">
									{fmt(t.play.hole, { n: draft.label })}
								</AppText>
								{pending ? (
									<ActivityIndicator
										accessibilityLabel={copy.saving}
										color={colors.accent}
									/>
								) : (
									<TextAction
										label={removing ? t.common.delete : t.common.done}
										destructive={removing}
										disabled={dirty && !save}
										onPress={done}
									/>
								)}
							</View>
						)
					}
				>
					{discarding ? (
						<FormSection title={copy.discardTitle}>
							<TextAction label={copy.resume} onPress={cancel} />
							<TextAction label={copy.discard} destructive onPress={onClose} />
						</FormSection>
					) : draft.readOnly ? (
						<>
							<GroupedSurface>
								<AppText selectable>{draft.text}</AppText>
							</GroupedSurface>
							<AppText variant="footnote">{copy.offline}</AppText>
						</>
					) : (
						<FormSection
							footer={
								pending
									? copy.savingHint
									: !save
										? copy.offline
										: draft.text
											? copy.removeHint
											: copy.hint
							}
						>
							<FormTextField
								autoFocus
								multiline
								label={copy.label}
								value={text}
								editable={!pending}
								onChangeText={(value) => {
									setError(null);
									setText(value);
								}}
								maxLength={280}
								style={styles.input}
								error={error ?? undefined}
							/>
							<AppText variant="footnote" style={styles.counter}>
								{text.length} / 280
							</AppText>
						</FormSection>
					)}
				</FormScreen>
			</View>
		</Modal>
	);
}
const styles = StyleSheet.create({
	sheet: { flex: 1 },
	counter: { padding: spacing.md },
	bar: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		flexWrap: "wrap",
		paddingHorizontal: spacing.md,
	},
	input: {
		minHeight: 120,
		textAlignVertical: "top",
		paddingVertical: spacing.md,
	},
});
