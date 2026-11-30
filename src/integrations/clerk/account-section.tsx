import { useClerk, useReverification, useUser } from "@clerk/react";
import { isReverificationCancelledError } from "@clerk/react/errors";
import {
	assertSameAccount,
	type DeletingAccount,
	deleteInBatches,
	hasRecentSignIn,
	isAccountChanged,
	NEEDS_RECENT_SIGN_IN,
} from "@fairway/core/account-deletion";
import { ACCOUNT_PORTAL_URL } from "@fairway/core/account-portal";
import { useMutation } from "convex/react";
import { ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { ConfirmPanel } from "../../components/ConfirmPanel";
import { CONTROL } from "../../components/classes";
import { Section } from "../../components/Page";
import { forgetDataDeleted, rememberDataDeleted } from "./data-deleted-notice";

/** What the golfer chose to delete. The login is shared by every AppElent
 *  app, so "app" keeps it and "account" deletes it everywhere. */
type Choice = "app" | "account";

type Step = "closed" | "choose" | Choice;

type Failure =
	| "cancelled"
	| "sign-in"
	| "check"
	| "finish"
	| "changed"
	| "sign-out"
	| "data"
	| "account";

const FAILURE_TEXT: Record<Failure, string> = {
	cancelled:
		"Nothing was deleted. Confirm it's you to delete, or cancel to keep everything.",
	"sign-in":
		"Nothing was deleted: your sign-in is too old to delete with. Sign out, sign in again, then delete.",
	check:
		"Couldn't check your sign-in. Nothing was deleted. Check your connection and try again.",
	finish:
		"Deleting your Fairway data already started, and nothing more was deleted. Confirm it's you, or sign out and sign in again, then delete again to finish.",
	changed:
		"Another account is signed in now, so nothing more was deleted. Don't delete again unless you mean that account.",
	"sign-out": "Couldn't sign out. Check your connection and try again.",
	data: "Couldn't finish deleting your Fairway data. Your login wasn't touched. Check your connection and try again.",
	account:
		"Your Fairway data was deleted, but your AppElent login wasn't. Try again to finish deleting it.",
};

const CONFIRM: Record<
	Choice,
	{ title: string; body: string; action: string; busy: string }
> = {
	app: {
		title: "Delete your Fairway data?",
		body: "Your rounds, scores, shots, clubs, settings, course copies and suggestions are deleted, and you're signed out here. Your AppElent login keeps working in Gather, Foundry and Arcade Club. This can't be undone.",
		action: "Delete Fairway data",
		busy: "Deleting…",
	},
	account: {
		title: "Delete your whole AppElent account?",
		body: "Your AppElent login is deleted, and with it your data in Gather, Foundry, Fairway and Arcade Club. You can't sign in to any of them with it again. This can't be undone.",
		action: "Delete AppElent account",
		busy: "Deleting…",
	},
};

/** Who is signed in, the web's sign-out (features.ts `sign-out`) and account
 *  deletion (`account-deletion`). Clerk ends the session and sends the tab to
 *  `afterSignOutUrl` (`/`), to `/profile` after "Fairway data only" (the
 *  public `/` has no sign-in card for the notice), or drops it when the user
 *  is deleted; on a protected path `AuthGate` then shows the sign-in card. */
export function AccountSection() {
	const { user } = useUser();
	const clerk = useClerk();
	const { signOut } = clerk;
	const deleteMyData = useMutation(api.account.deleteMyData);
	// A sign-in from the last 5 minutes before anything is deleted: an older one
	// opens Clerk's verify dialog, and Clerk runs this again after it.
	const checkSignIn = useReverification(async (account: DeletingAccount) =>
		(await hasRecentSignIn(clerk, account)) ? true : NEEDS_RECENT_SIGN_IN,
	);
	// The window can still lapse during a long deletion: Clerk asks again. Clerk
	// deletes whoever is signed in now, so the account is checked each time.
	const deleteUser = useReverification(async (account: DeletingAccount) => {
		assertSameAccount(clerk, account);
		return clerk.user?.delete();
	});
	const [busy, setBusy] = useState<
		"signing-out" | "checking" | "deleting" | null
	>(null);
	const [step, setStep] = useState<Step>("closed");
	const [failed, setFailed] = useState<Failure | null>(null);
	const email = user?.primaryEmailAddress?.emailAddress;
	/** The Clerk user whose Fairway data a run deleted, with more left to do. */
	const dataGoneFor = useRef<string | null>(null);

	// Another account signed in (another tab): its deletion starts afresh.
	const userId = user?.id;
	useEffect(() => {
		if (userId === undefined) return;
		setStep("closed");
	}, [userId]);

	const deleteButton = useRef<HTMLButtonElement>(null);

	function goTo(next: Step) {
		setStep(next);
		setFailed(null);
	}

	async function onSignOut() {
		setBusy("signing-out");
		setFailed(null);
		try {
			await signOut();
		} catch {
			setFailed("sign-out");
			setBusy(null);
		}
	}

	async function onDelete(choice: Choice) {
		if (!user) return;
		setBusy("checking");
		setFailed(null);
		const dataGone = dataGoneFor.current === user.id;
		const stop = (failure: Failure) => {
			setFailed(failure);
			setBusy(null);
			// Deleting again would delete the other account: leave the panel.
			if (failure === "changed") setStep("closed");
		};
		const sessionId = clerk.session?.id;
		const stopped = sessionId
			? await confirmRecentSignIn({ userId: user.id, sessionId })
			: "check";
		if (stopped || !sessionId) {
			// Nothing (more) was deleted.
			stop(dataGone && stopped !== "changed" ? "finish" : (stopped ?? "check"));
			return;
		}
		const account = { userId: user.id, sessionId };
		setBusy("deleting");
		// App data first, while the session can still authenticate with Convex,
		// batch by batch; a different signed-in account is refused.
		try {
			await deleteInBatches(async () => {
				const batch = await deleteMyData({ expectedSubject: user.id });
				// Some data is gone from the first batch on.
				dataGoneFor.current = user.id;
				return batch;
			});
		} catch (caught) {
			// The login is untouched; a retry deletes what is left.
			stop(isAccountChanged(caught) ? "changed" : "data");
			return;
		}
		try {
			// Another account signed in while the last batch ran: leave it be.
			assertSameAccount(clerk, account);
		} catch {
			stop("changed");
			return;
		}
		if (choice === "app") {
			// The shared login stays: no user.delete(), no Apple revocation.
			// The sign-in card says what happened (AuthGate). The public `/`
			// (APP-235) has no sign-in card, so land on this gated page instead.
			rememberDataDeleted();
			try {
				await signOut({ redirectUrl: "/profile" });
			} catch {
				// Data is gone; signing out is all that is left to retry.
				forgetDataDeleted();
				stop("sign-out");
			}
			return;
		}
		try {
			// Clerk hands back its refusal hint when the retry is refused too.
			if (isClerkHint(await deleteUser(account))) throw new Error("refused");
		} catch (caught) {
			// Still signed in. A retry deletes no more data and tries Clerk again.
			stop(isAccountChanged(caught) ? "changed" : "account");
		}
	}

	/** `null` once the sign-in is recent; otherwise why nothing was deleted. */
	async function confirmRecentSignIn(
		account: DeletingAccount,
	): Promise<"cancelled" | "sign-in" | "check" | "changed" | null> {
		try {
			// Clerk returns its retry hint as is: anything but `true` is still old.
			return (await checkSignIn(account)) === true ? null : "sign-in";
		} catch (caught) {
			if (isReverificationCancelledError(caught)) return "cancelled";
			return isAccountChanged(caught) ? "changed" : "check";
		}
	}

	const disabled = busy !== null;
	const optionClass = `w-full rounded-xl border ${CONTROL} px-4 py-3 text-left disabled:opacity-40`;

	return (
		<Section title="Account">
			{email ? (
				<p className="mb-3 text-label text-moss">
					Signed in as <span className="font-semibold text-ink">{email}</span>
				</p>
			) : null}
			{/* The full AppElent account lives in the portal (APP-667); this
			    page keeps Fairway's own sign-out, export and deletion. */}
			<a
				href={ACCOUNT_PORTAL_URL}
				target="_blank"
				rel="noopener noreferrer"
				className={`mb-3 flex w-full items-center justify-between gap-3 rounded-xl border ${CONTROL} px-4 py-3 font-display text-callout font-semibold text-ink no-underline`}
			>
				Manage your AppElent account
				<ExternalLink
					aria-hidden="true"
					className="size-4 shrink-0 text-moss"
				/>
				<span className="sr-only"> (opens in a new tab)</span>
			</a>
			<button
				type="button"
				disabled={disabled}
				onClick={onSignOut}
				className={`w-full rounded-xl border ${CONTROL} px-4 py-3 font-display text-callout font-semibold text-flag-ink disabled:opacity-40`}
			>
				{busy === "signing-out" ? "Signing out…" : "Sign out"}
			</button>
			{step === "choose" ? (
				<ConfirmPanel
					title="What do you want to delete?"
					description="Gather, Foundry, Fairway and Arcade Club share one AppElent login."
					onCancel={() => goTo("closed")}
					disabled={disabled}
					returnFocusTo={deleteButton}
					className="mt-3"
				>
					<button
						type="button"
						disabled={disabled}
						onClick={() => goTo("app")}
						className={optionClass}
					>
						<span className="block font-display text-callout font-semibold text-flag-ink">
							Delete Fairway data only
						</span>
						<span className="mt-0.5 block text-label text-moss">
							Your rounds, scores, clubs and course copies go. Your login stays,
							so your other AppElent apps keep working.
						</span>
					</button>
					<button
						type="button"
						disabled={disabled}
						onClick={() => goTo("account")}
						className={optionClass}
					>
						<span className="block font-display text-callout font-semibold text-flag-ink">
							Delete my whole AppElent account
						</span>
						<span className="mt-0.5 block text-label text-moss">
							Also deletes your login and your data in Gather, Foundry, Fairway
							and Arcade Club.
						</span>
					</button>
				</ConfirmPanel>
			) : step === "app" || step === "account" ? (
				<ConfirmPanel
					key={step}
					title={CONFIRM[step].title}
					description={CONFIRM[step].body}
					confirmLabel={
						busy === "checking"
							? "Checking your sign-in…"
							: busy === "deleting"
								? CONFIRM[step].busy
								: CONFIRM[step].action
					}
					onConfirm={() => onDelete(step)}
					onCancel={() => goTo("closed")}
					disabled={disabled}
					returnFocusTo={deleteButton}
					className="mt-3"
				/>
			) : (
				<button
					ref={deleteButton}
					type="button"
					disabled={disabled || !user}
					onClick={() => goTo("choose")}
					className={`mt-3 w-full rounded-xl border ${CONTROL} px-4 py-3 font-display text-callout font-semibold text-flag-ink disabled:opacity-40`}
				>
					Delete account…
				</button>
			)}
			{failed ? (
				<p role="alert" className="mt-2 text-label font-semibold text-flag-ink">
					{FAILURE_TEXT[failed]}
				</p>
			) : null}
		</Section>
	);
}

/** Clerk's reverification hint, which `useReverification` hands back on a second refusal. */
function isClerkHint(value: unknown) {
	return typeof value === "object" && value !== null && "clerk_error" in value;
}
