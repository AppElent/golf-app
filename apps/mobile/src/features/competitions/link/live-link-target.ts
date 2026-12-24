import type { Id } from "../../../convex/api";

export type LiveLinkTarget =
	| { kind: "invalid" }
	| { kind: "waiting" }
	| { kind: "manage"; competitionId: Id<"competitions"> }
	| { kind: "browser" }
	| { kind: "home" };

/**
 * Where a tapped `/live/<code>` link goes (APP-124): the organiser's manage
 * screen for their own competition, the web board in the default browser for anyone else.
 *
 * Signed out is Clerk's answer, never Convex's: while Clerk is signed in and
 * Convex is still checking the session (the first handshake, or a lapse
 * `ReauthOnReconnect` is repairing), it waits, so the organiser is never sent
 * to the browser by a race. `resume` is the same link reopened after sign-in
 * (`pending-link.ts`): it was already shown in the browser, so anyone but the
 * organiser goes home instead of seeing it twice.
 */
export function liveLinkTarget({
	code,
	signedIn,
	auth,
	mine,
	resume,
}: {
	code: string | null;
	/** Clerk's `isSignedIn`: undefined while Clerk loads. */
	signedIn: boolean | undefined;
	auth: { isLoading: boolean; isAuthenticated: boolean };
	/** `competitions.mineByCode`: undefined while loading or skipped. */
	mine: Id<"competitions"> | null | undefined;
	resume: boolean;
}): LiveLinkTarget {
	if (!code) return { kind: "invalid" };
	if (signedIn === undefined) return { kind: "waiting" };
	if (!signedIn) return resume ? { kind: "home" } : { kind: "browser" };
	if (auth.isLoading || !auth.isAuthenticated) return { kind: "waiting" };
	if (mine === undefined) return { kind: "waiting" };
	if (mine) return { kind: "manage", competitionId: mine };
	return resume ? { kind: "home" } : { kind: "browser" };
}
