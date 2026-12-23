import { ROUND_NOTES_MAX } from "@fairway/core/round";
import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { convexErrorMessage } from "../../../convex/error-message";
import { fmt, useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { FormTextField } from "../../../ui/form";
import { AppText } from "../../../ui/text";
import { useToast } from "../../../ui/toast";

/** One receipt per save, so a retried request is stored once. */
function operationId(roundId: string): string {
	return `notes:${roundId}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

/** What `rounds.amend` stores for a text: trimmed, null to clear. */
export function notesToSave(text: string): string | null {
	return text.trim() || null;
}

/**
 * The round's notes (APP-2061): up to 500 characters, saved on blur through
 * `rounds.amend`. The server trims them; a save that fails says so and keeps
 * the text, so leaving the field again retries.
 */
export function RoundNotes({
	roundId,
	notes,
}: {
	roundId: Id<"rounds">;
	notes: string | undefined;
}) {
	const { t } = useI18n();
	const toast = useToast();
	const amend = useMutation(api.rounds.amend);
	const [text, setText] = useState(notes ?? "");
	// The last value sent, so a save still in flight counts: reverting to the
	// old text then sends it again. Mutations from one client run in order.
	const sent = useRef(notesToSave(notes ?? ""));

	async function save() {
		const next = notesToSave(text);
		const before = sent.current;
		if (next === before) return;
		sent.current = next;
		try {
			await amend({ operationId: operationId(roundId), roundId, notes: next });
		} catch (e) {
			// Leaving the field again retries.
			if (sent.current === next) sent.current = before;
			toast.error(convexErrorMessage(e, t.rounds.notesError));
		}
	}

	return (
		<View style={styles.root}>
			<FormTextField
				label={t.rounds.notes}
				value={text}
				onChangeText={setText}
				onBlur={() => void save()}
				placeholder={t.rounds.notesPlaceholder}
				multiline
				maxLength={ROUND_NOTES_MAX}
				textAlignVertical="top"
				style={styles.input}
			/>
			<AppText variant="footnote" style={styles.count}>
				{fmt(t.rounds.notesCount, { n: text.length, max: ROUND_NOTES_MAX })}
			</AppText>
		</View>
	);
}

const styles = StyleSheet.create({
	root: { gap: spacing.xs },
	input: { minHeight: 88 },
	count: { alignSelf: "flex-end" },
});
