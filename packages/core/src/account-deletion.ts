/**
 * Account deletion runs in bounded batches (`account.deleteMyData`, convex
 * standard): the client repeats the call until the server says `done`. Shared
 * by "Delete Fairway data only" and "Delete my whole AppElent account" on the
 * web and the phone.
 */

/** More batches than any real account needs; past it something is wrong. */
const MAX_BATCHES = 500;

export async function deleteInBatches(
	batch: () => Promise<{ done: boolean }>,
	maxBatches = MAX_BATCHES,
): Promise<void> {
	for (let i = 0; i < maxBatches; i += 1) {
		if ((await batch()).done) return;
	}
	throw new Error("Account deletion did not finish.");
}

/**
 * Clerk deletes a user only after a recent sign-in ("strict"
 * reverification). Both clients check it before the first batch, so a stale
 * session can't delete the data and then fail on the login, and nobody else
 * holding the device can delete either. The Arcade Club reference
 * (`AppElent/games` `packages/core/src/account-deletion.ts`) does the same.
 */

/** How recent the sign-in must be: half Clerk's 10-minute "strict" window, so it doesn't lapse while the data is deleted. */
export const RECENT_SIGN_IN = {
	level: "second_factor",
	afterMinutes: 5,
} as const;

/**
 * Clerk's reverification hint (`reverificationError("strict")` in
 * `@clerk/shared`). Returned from a `useReverification` fetcher on the web, it
 * opens Clerk's verify dialog and then runs the fetcher again.
 */
export const NEEDS_RECENT_SIGN_IN = {
	clerk_error: {
		type: "forbidden",
		reason: "reverification-error",
		metadata: { reverification: "strict" },
	},
} as const;

/** The Clerk account and session the golfer confirmed the deletion in. */
export type DeletingAccount = { userId: string; sessionId: string };

/** The parts of Clerk's live client the sign-in check reads. */
export type LiveClerk = {
	readonly user?: { id: string } | null;
	readonly session?: {
		id: string;
		reload: () => Promise<unknown>;
		checkAuthorization: (params: {
			reverification: typeof RECENT_SIGN_IN;
		}) => boolean;
	} | null;
};

/** Thrown once another account or session is signed in than the one deleting. */
export class AccountChangedError extends Error {
	constructor() {
		super("Another account is signed in.");
		this.name = "AccountChangedError";
	}
}

export function assertSameAccount(clerk: LiveClerk, account: DeletingAccount) {
	if (
		clerk.user?.id !== account.userId ||
		clerk.session?.id !== account.sessionId
	) {
		throw new AccountChangedError();
	}
}

/** Thrown when the browser is offline, so the session can't be reloaded. */
export class OfflineError extends Error {
	constructor() {
		super("Offline: the sign-in can't be checked.");
		this.name = "OfflineError";
	}
}

/**
 * Clerk's `reload()` resolves with the session it already has, instead of
 * failing, when a request fails while `navigator.onLine` is false: the sign-in
 * age would then be stale. Off a browser (React Native) `onLine` is not a
 * boolean and Clerk throws instead.
 */
function assertOnline() {
	const { navigator } = globalThis as { navigator?: { onLine?: unknown } };
	if (navigator?.onLine === false) throw new OfflineError();
}

/**
 * Whether the session's sign-in is recent enough for Clerk to delete the
 * user. Reloads the session first: the sign-in age is only as fresh as the
 * last reload, so a long-open page or app could otherwise pass long after the
 * window. Checks the account before and after, since another tab can sign in
 * to another account meanwhile, and that the reload reached Clerk.
 */
export async function hasRecentSignIn(
	clerk: LiveClerk,
	account: DeletingAccount,
): Promise<boolean> {
	assertSameAccount(clerk, account);
	assertOnline();
	await clerk.session?.reload();
	assertOnline();
	assertSameAccount(clerk, account);
	return (
		clerk.session?.checkAuthorization({ reverification: RECENT_SIGN_IN }) ??
		false
	);
}
