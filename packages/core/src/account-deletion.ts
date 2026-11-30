/**
 * Account deletion runs in bounded batches (`account.deleteMyData`, convex
 * standard): the client repeats the call until the server says `done`. Shared
 * by "Delete Fairway data only" and "Delete my whole AppElent account" on the
 * web and the phone.
 *
 * Clerk deletes a user only after a recent sign-in ("strict"
 * reverification). Both clients check it before the first batch, so a stale
 * session can't delete the data and then fail on the login, and nobody else
 * holding the device can delete either. The Arcade Club reference
 * (`AppElent/games` `packages/core/src/account-deletion.ts`) does the same.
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
		/** Clerk replaces it with every session it reads from the server. */
		readonly factorVerificationAge: readonly number[] | null;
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

/** Throws `AccountChangedError` once another account or session is signed in. */
export function assertSameAccount(clerk: LiveClerk, account: DeletingAccount) {
	if (
		clerk.user?.id !== account.userId ||
		clerk.session?.id !== account.sessionId
	) {
		throw new AccountChangedError();
	}
}

/**
 * Whether deleting stopped because another account is signed in: Clerk's
 * (`assertSameAccount`) or Convex's (`deleteMyData`'s `expectedSubject`).
 * Deleting again would delete that other account, so it must not be advised.
 */
export function isAccountChanged(error: unknown): boolean {
	if (error instanceof AccountChangedError) return true;
	const data = (error as { data?: { code?: unknown } } | null)?.data;
	return data?.code === "accountChanged";
}

/**
 * How long a reload may take before its answer counts as stale. Clerk can also
 * update the session from a focus touch that answered while the reload ran;
 * bounding the reload bounds that answer's age too, well inside the 5 minutes.
 */
export const RELOAD_BUDGET_MS = 30_000;

/** Thrown when Clerk answered a reload from its own copy, or too slowly. */
export class StaleSessionError extends Error {
	constructor() {
		super("Clerk couldn't reload the session.");
		this.name = "StaleSessionError";
	}
}

/**
 * Whether the session's sign-in is recent enough for Clerk to delete the
 * user. Reloads the session first: the sign-in age is only as fresh as the
 * last reload, so a long-open page or app could otherwise pass long after the
 * window. Checks the account before and after, since another tab can sign in
 * to another account meanwhile.
 *
 * When a reload's request fails and Clerk judges the browser offline or
 * "invalid" (a bot user agent, webdriver, some in-app browsers), `reload()`
 * resolves with the session it already had. A server answer always brings a
 * new `factorVerificationAge` array, so the same array means the sign-in age
 * is stale. A stale `null` never passes `checkAuthorization` anyway. The age
 * is read from the object that was reloaded. A touch can still replace that
 * array while a reload hangs (a laptop asleep offline), so a reload slower than
 * `RELOAD_BUDGET_MS` counts as stale as well.
 */
export async function hasRecentSignIn(
	clerk: LiveClerk,
	account: DeletingAccount,
): Promise<boolean> {
	assertSameAccount(clerk, account);
	// This session object, not `clerk.session`: Clerk can swap in a new object
	// for the same session (a touch on window focus) while the reload runs.
	const session = clerk.session;
	if (!session) return false;
	const before = session.factorVerificationAge;
	const started = Date.now();
	await session.reload();
	assertSameAccount(clerk, account);
	if (
		(before && session.factorVerificationAge === before) ||
		Date.now() - started > RELOAD_BUDGET_MS
	) {
		throw new StaleSessionError();
	}
	return session.checkAuthorization({ reverification: RECENT_SIGN_IN });
}
