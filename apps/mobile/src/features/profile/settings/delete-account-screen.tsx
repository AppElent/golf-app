import { useAuth, useClerk, useUser } from "@clerk/expo";
import {
	assertSameAccount,
	hasRecentSignIn,
} from "@fairway/core/account-deletion";
import { useMutation } from "convex/react";
import { Stack } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { api } from "../../../convex/api";
import { clearLastKnown } from "../../../convex/last-known";
import { useI18n } from "../../../i18n";
import { showAlert } from "../../../monitoring/native-presentation";
import { metrics, spacing } from "../../../theme";
import { useConfirm } from "../../../ui/confirm-dialog";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { AppText } from "../../../ui/text";
import { useToast } from "../../../ui/toast";
import { forgetTraces } from "../../location/trace/trace-recorder";
import { clearOutbox } from "../../rounds/outbox/outbox-store";
import { useConfirmUnsynced } from "../../rounds/outbox/use-confirm-unsynced";
import { forgetRoundReminder } from "../../rounds/reminder/round-reminder";
import { clearWatchRound } from "../../watch/round/clear-watch-round";
import {
	type DeletionChoice,
	runAccountDeletion,
} from "./account-deletion-model";

/**
 * Account deletion's choice step (Profile → Delete account): Fairway's data
 * only, keeping the shared AppElent login, or the whole AppElent account.
 * Each choice then asks once more in a system alert. Deleting needs a
 * sign-in from the last 5 minutes; an older one deletes nothing and offers to
 * sign out, so signing in again gives a fresh one (Clerk's verify dialog is
 * web-only).
 */
export function DeleteAccountScreen() {
	const { t } = useI18n();
	const toast = useToast();
	const confirm = useConfirm();
	const { signOut } = useAuth();
	const confirmUnsynced = useConfirmUnsynced();
	const clerk = useClerk();
	const { user } = useUser();
	const deleteMyData = useMutation(api.account.deleteMyData);
	const [deleting, setDeleting] = useState<DeletionChoice | null>(null);
	/** The Clerk user whose Fairway data a run deleted, with more left to do. */
	const dataGoneFor = useRef<string | null>(null);

	async function onDelete(choice: DeletionChoice) {
		if (!user) return;
		const app = choice === "app";
		const ok = await confirm({
			title: app ? t.profile.deleteAppTitle : t.profile.deleteWholeTitle,
			message: app ? t.profile.deleteAppMessage : t.profile.deleteWholeMessage,
			confirmLabel: app
				? t.profile.deleteAppConfirm
				: t.profile.deleteWholeConfirm,
			destructive: true,
		});
		if (!ok) return;
		// The account and session the golfer confirmed in; a switch since stops it.
		const sessionId = clerk.session?.id;
		const account = sessionId ? { userId: user.id, sessionId } : null;
		setDeleting(choice);
		const result = await runAccountDeletion(choice, {
			hasRecentSignIn: async () => {
				if (!account) throw new Error("No session to delete from.");
				return hasRecentSignIn(clerk, account);
			},
			deleteBatch: async () => {
				const batch = await deleteMyData({ expectedSubject: user.id });
				// Some data is gone from the first batch on.
				dataGoneFor.current = user.id;
				return batch;
			},
			// The saved round copy, its account marker and the watch's round go
			// with the data.
			clearLocalCopy: () => {
				clearLastKnown();
				// Scores waiting to sync belong to the deleted data.
				clearOutbox(user.id);
				clearWatchRound();
				forgetRoundReminder();
				forgetTraces();
			},
			signOut: async () => {
				// Another account signed in while the last batch ran: leave it be.
				if (account) assertSameAccount(clerk, account);
				await signOut();
			},
			// Clerk deletes whoever is signed in now: only the one confirmed.
			deleteLogin: async () => {
				if (!account) throw new Error("No session to delete from.");
				assertSameAccount(clerk, account);
				return clerk.user?.delete();
			},
		});
		if (result === "done") {
			// Signed out or deleted: the auth stack replaces this screen.
			if (app) {
				showAlert(t.profile.deleteAppDoneTitle, t.profile.deleteAppDoneMessage);
			}
			return;
		}
		setDeleting(null);
		// A retry stopped before deleting more: the data may already be gone.
		const finishing = dataGoneFor.current === user.id;
		if (result === "sign-in") {
			// Nothing (more) was deleted. Cancelling keeps the golfer signed in.
			const signOutNow = await confirm({
				title: finishing
					? t.profile.deleteFinishTitle
					: t.profile.deleteSignInTitle,
				message: finishing
					? t.profile.deleteFinishMessage
					: t.profile.deleteSignInMessage,
				confirmLabel: t.profile.deleteSignInConfirm,
			});
			if (!signOutNow) return;
			// As Profile's own sign-out: writes still waiting on this phone are
			// discarded only when the golfer says so. Once the data is deleted
			// they have no round to go to (APP-1244).
			const discard = finishing
				? () => clearOutbox(user.id)
				: await confirmUnsynced();
			if (!discard) return;
			// The auth stack replaces this screen.
			signOut().then(discard, () => toast.error(t.outbox.signOutFailed));
			return;
		}
		toast.error(
			{
				check: finishing
					? t.profile.deleteFinishCheckError
					: t.profile.deleteCheckError,
				changed: t.profile.deleteChangedError,
				data: t.profile.deleteError,
				"sign-out": t.profile.deleteSignOutError,
				login: t.profile.deleteLoginError,
			}[result],
		);
	}

	const label = (choice: DeletionChoice, title: string) =>
		deleting === choice ? `${title}…` : title;

	return (
		<ScrollView
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.content}
		>
			<Stack.Screen options={{ title: t.profile.deleteAccount }} />
			<AppText variant="footnote">{t.profile.deleteIntro}</AppText>
			<InsetList footer={t.profile.deleteAppOnlyHint}>
				<InsetRow
					leading={{ symbol: "trash" }}
					title={label("app", t.profile.deleteAppOnly)}
					destructive
					onPress={deleting ? undefined : () => void onDelete("app")}
				/>
			</InsetList>
			<InsetList footer={t.profile.deleteWholeHint}>
				<InsetRow
					leading={{ symbol: "person.crop.circle.badge.xmark" }}
					title={label("account", t.profile.deleteWhole)}
					destructive
					onPress={deleting ? undefined : () => void onDelete("account")}
				/>
			</InsetList>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	content: {
		paddingHorizontal: metrics.screenGutter,
		paddingBottom: spacing.xxl,
		gap: spacing.lg,
	},
});
