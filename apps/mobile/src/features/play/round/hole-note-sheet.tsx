import { useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSubmit } from "../../../convex/use-submit";
import {
	modalAnimation,
	useReduceMotion,
} from "../../../feedback/reduce-motion";
import { fmt, useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { useConfirm } from "../../../ui/confirm-dialog";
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
	const [editing, setEditing] = useState(!draft.readOnly && !draft.text);
	const [text, setText] = useState(draft.text);
	const confirm = useConfirm();
	const { pending, error, setError, run } = useSubmit();
	// A system confirmation can outlive the connection or the entire sheet.
	const editor = useRef<{ draft: NoteDraft; save: typeof save } | null>(null);
	useLayoutEffect(() => {
		editor.current = { draft, save };
		return () => {
			editor.current = null;
		};
	}, [draft, save]);
	const dirty = text.trim() !== draft.text;
	const removing = dirty && !text.trim();
	async function cancel() {
		if (
			dirty &&
			!pending &&
			!(await confirm({
				title: copy.discardTitle,
				confirmLabel: copy.discard,
				cancelLabel: copy.resume,
				destructive: true,
			}))
		)
			return;
		if (editor.current?.draft === draft) onClose();
	}
	async function remove() {
		if (
			await confirm({
				title: fmt(copy.deleteTitle, { n: draft.label }),
				confirmLabel: t.common.delete,
				cancelLabel: t.common.cancel,
				destructive: true,
			})
		)
			submit("");
	}
	function done() {
		if (!dirty) onClose();
		else submit(text);
	}
	function submit(value: string) {
		const current = editor.current;
		if (current?.draft !== draft || !current.save) return;
		const write = current.save;
		void run(() => write(draft.holeNumber, value), {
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
						<View style={styles.bar}>
							{editing && (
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
									onPress={removing ? remove : done}
								/>
							)}
						</View>
					}
				>
					{!editing ? (
						<>
							<GroupedSurface>
								<AppText selectable>{draft.text}</AppText>
							</GroupedSurface>
							{save && !draft.readOnly ? (
								<TextAction
									label={copy.startEdit}
									onPress={() => setEditing(true)}
								/>
							) : (
								<AppText variant="footnote">{copy.offline}</AppText>
							)}
						</>
					) : (
						<FormSection
							footer={
								pending ? copy.savingHint : !save ? copy.offline : copy.hint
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
							<View style={styles.actions}>
								{draft.text && save && !pending && !removing ? (
									<TextAction
										label={copy.deleteNote}
										destructive
										onPress={() => void remove()}
									/>
								) : null}
								<AppText variant="footnote" style={styles.counter}>
									{text.length} / 280
								</AppText>
							</View>
						</FormSection>
					)}
				</FormScreen>
			</View>
		</Modal>
	);
}
const styles = StyleSheet.create({
	sheet: { flex: 1 },
	actions: {
		flexDirection: "row",
		alignItems: "center",
		flexWrap: "wrap",
		paddingHorizontal: spacing.md,
	},
	counter: { paddingVertical: spacing.md, marginLeft: "auto" },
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
