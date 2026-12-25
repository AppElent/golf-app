import { useState } from "react";
import { Button, Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
	modalAnimation,
	useReduceMotion,
} from "../../../feedback/reduce-motion";
import { fmt, useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { FormScreen, FormTextField, TextAction } from "../../../ui/form";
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
	const [status, setStatus] = useState<
		"editing" | "saving" | "failed" | "discard"
	>("editing");
	const dirty = text.trim() !== draft.text;
	const pending = status === "saving";
	const removing = dirty && !text.trim();
	function cancel() {
		if (pending) return;
		if (dirty) setStatus("discard");
		else onClose();
	}
	async function done() {
		if (!dirty) {
			onClose();
			return;
		}
		if (!save || pending) return;
		setStatus("saving");
		try {
			await save(draft.holeNumber, text);
			onClose();
		} catch {
			setStatus("failed");
		}
	}
	return (
		<Modal
			visible
			presentationStyle="pageSheet"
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
							{!draft.readOnly && (
								<Button
									title={t.common.cancel}
									disabled={pending}
									color={colors.accent}
									onPress={cancel}
								/>
							)}
							<AppText variant="control">
								{fmt(t.play.hole, { n: draft.label })}
							</AppText>
							<Button
								title={removing ? t.common.delete : t.common.done}
								color={removing ? colors.danger : colors.accent}
								disabled={pending || status === "discard" || (dirty && !save)}
								onPress={done}
							/>
						</View>
					}
				>
					{status === "discard" ? (
						<View>
							<AppText accessibilityRole="alert">{copy.discardTitle}</AppText>
							<TextAction
								label={copy.resume}
								onPress={() => setStatus("editing")}
							/>
							<TextAction label={copy.discard} destructive onPress={onClose} />
						</View>
					) : draft.readOnly ? (
						<AppText selectable>{draft.text}</AppText>
					) : (
						<>
							<FormTextField
								autoFocus
								multiline
								label={copy.label}
								value={text}
								editable={!pending}
								onChangeText={setText}
								maxLength={280}
								style={styles.input}
								error={status === "failed" ? copy.failed : undefined}
							/>
							<AppText variant="footnote">{text.length} / 280</AppText>
						</>
					)}
					<AppText variant="footnote">
						{draft.readOnly || !save ? copy.offline : copy.hint}
					</AppText>
				</FormScreen>
			</View>
		</Modal>
	);
}
const styles = StyleSheet.create({
	sheet: { flex: 1 },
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
