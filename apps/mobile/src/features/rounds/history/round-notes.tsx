import { ROUND_NOTES_MAX } from "@fairway/core/round";
import { useMutation } from "convex/react";
import { usePreventRemove } from "expo-router";
import {
	type Ref,
	useContext,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { convexErrorMessage } from "../../../convex/error-message";
import { fmt, useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { useConfirm } from "../../../ui/confirm-dialog";
import { FormTextField, TextAction } from "../../../ui/form";
import { AppText } from "../../../ui/text";
import { useToast } from "../../../ui/toast";

import { NoteRecovery } from "./note-recovery";

/** One receipt per save, so a retried request is stored once. */
function operationId(roundId: string): string {
	return `notes:${roundId}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

/** What `rounds.amend` stores for a text: trimmed, null to clear. */
export function notesToSave(text: string): string | null {
	return text.trim() || null;
}

/** Lets a screen save typed notes before it closes (APP-1250). */
export type RoundNotesHandle = {
	/** Saves what is typed; true once the server has it. */
	flush: () => Promise<boolean>;
	recoverOnFailure: (pending: Promise<boolean>) => void;
};

/**
 * The round's notes (APP-2061): up to 500 characters, saved on blur through
 * `rounds.amend`. The server trims them; a save that fails says so and keeps
 * the text, so leaving the field again retries. Notes saved elsewhere (Round
 * complete over this round's detail) replace the text while it is unedited.
 */
export function RoundNotes({
	roundId,
	notes,
	autoFocus,
	locked = false,
	guardExit = false,
	ref,
}: {
	roundId: Id<"rounds">;
	notes: string | undefined;
	/** Opened by "Notitie toevoegen" (Round complete): type straight away. */
	autoFocus?: boolean;
	/** Read-only while the screen saves the notes on its way out. */
	locked?: boolean;
	/** Detail can pop directly. Round complete owns its own flush on close. */
	guardExit?: boolean;
	ref?: Ref<RoundNotesHandle>;
}) {
	const { t } = useI18n();
	const toast = useToast();
	const recovery = useContext(NoteRecovery);
	const candidate = guardExit ? recovery?.drafts[roundId] : undefined;
	const amend = useMutation(api.rounds.amend);
	const [text, setText] = useState(notes ?? "");
	// What the server acknowledged, and what the golfer last left the field
	// with. One save runs at a time and the loop catches up to the latest
	// text, so a quick revert or a failed save never hides a later edit.
	const acked = useRef(notesToSave(notes ?? ""));
	const draft =
		candidate?.base === acked.current &&
		candidate.base === notesToSave(notes ?? "")
			? candidate.text
			: undefined;
	const wanted = useRef(acked.current);
	const saving = useRef<Promise<boolean> | null>(null);
	const [focused, setFocused] = useState(false);
	// Undefined means saving. Keep the acknowledged value in state so
	// even a save resolved within one render batch refreshes the exit guard.
	const [saved, setSaved] = useState<string | null | undefined>(acked.current);
	const [seen, setSeen] = useState(notes);
	const incoming = useRef(notes);
	useLayoutEffect(() => {
		incoming.current = notes;
	}, [notes]);
	// Defer incoming notes until the field is clean. A queued revert can
	// match the old acknowledgement while another value is still saving.
	if (
		!focused &&
		saved !== undefined &&
		notes !== seen &&
		notesToSave(text) === acked.current &&
		wanted.current === acked.current
	) {
		setSeen(notes);
		const next = notesToSave(notes ?? "");
		acked.current = next;
		wanted.current = next;
		setSaved(next);
		setText(notes ?? "");
	}

	function save(value = text): Promise<boolean> {
		wanted.current = notesToSave(value);
		// A save under way catches up to the latest text when it succeeds.
		if (saving.current) return saving.current;
		if (wanted.current === acked.current) return Promise.resolve(true);
		setSaved(undefined);
		const run$ = run().finally(() => {
			saving.current = null;
			setSaved(acked.current);
		});
		saving.current = run$;
		return run$;
	}

	useImperativeHandle(ref, () => ({
		// Queue the current draft immediately. Waiting for an earlier save
		// first could enqueue stale text after the golfer chose to stay.
		flush: save,
		recoverOnFailure(pending) {
			void pending.then((ok) => {
				if (!ok) recovery?.update(roundId, { text, base: acked.current });
			});
		},
	}));

	async function run(): Promise<boolean> {
		try {
			while (wanted.current !== acked.current) {
				const next = wanted.current;
				await amend({
					operationId: operationId(roundId),
					roundId,
					notes: next,
				});
				acked.current = next;
				recovery?.update(roundId, undefined);
				// The local commit supersedes any value rendered before its receipt.
				setSeen(incoming.current);
			}
			return true;
		} catch (e) {
			// Leaving the field again retries: wanted still differs from acked.
			toast.error(convexErrorMessage(e, t.rounds.notesError));
			return false;
		}
	}

	return (
		<View style={styles.root}>
			{guardExit ? <NoteExitGuard dirty={notesToSave(text) !== saved} /> : null}
			{draft !== undefined ? (
				<View>
					<AppText variant="footnote">{t.rounds.notesError}</AppText>
					<AppText selectable>{draft || t.rounds.clearedNote}</AppText>
					<TextAction
						label={t.rounds.retryNote}
						disabled={
							saved === undefined ||
							(text !== draft && notesToSave(text) !== saved)
						}
						onPress={() => {
							setText(draft);
							void save(draft).then((ok) => {
								if (ok) recovery?.update(roundId, undefined);
							});
						}}
					/>
					<TextAction
						label={t.common.cancel}
						onPress={() => recovery?.update(roundId, undefined)}
					/>
				</View>
			) : null}
			<FormTextField
				label={t.rounds.notes}
				value={text}
				onChangeText={setText}
				onFocus={() => setFocused(true)}
				onBlur={() => {
					setFocused(false);
					void save();
				}}
				placeholder={t.rounds.notesPlaceholder}
				multiline
				autoFocus={autoFocus}
				editable={!locked}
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

function NoteExitGuard({ dirty }: { dirty: boolean }) {
	const { t } = useI18n();
	const confirm = useConfirm();
	const [leaving, setLeaving] = useState(false);
	usePreventRemove(dirty && !leaving, async ({ repeat }) => {
		if (
			await confirm({
				title: t.rounds.leaveNotesTitle,
				message: t.rounds.leaveNotesMessage,
				confirmLabel: t.rounds.leaveNotes,
				cancelLabel: t.common.cancel,
				destructive: true,
			})
		) {
			setLeaving(true);
			repeat();
		}
	});
	return null;
}

const styles = StyleSheet.create({
	root: { gap: spacing.xs },
	input: { minHeight: 88 },
	count: { alignSelf: "flex-end" },
});
