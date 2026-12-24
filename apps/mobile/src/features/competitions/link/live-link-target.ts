import type { Id } from "../../../convex/api";

export type LiveLinkTarget =
	| { kind: "invalid" }
	| { kind: "waiting" }
	| { kind: "manage"; competitionId: Id<"competitions"> }
	| { kind: "browser" };

/**
 * Where a tapped `/live/<code>` link goes (APP-124): the organiser's manage
 * screen for their own competition, the web board for anyone else, signed
 * out included. It waits while Convex is still checking the session, so the
 * organiser is never sent to the browser by a race.
 */
export function liveLinkTarget({
	code,
	auth,
	mine,
}: {
	code: string | null;
	auth: { isLoading: boolean; isAuthenticated: boolean };
	/** `competitions.mineByCode`: undefined while loading or skipped. */
	mine: Id<"competitions"> | null | undefined;
}): LiveLinkTarget {
	if (!code) return { kind: "invalid" };
	if (auth.isLoading) return { kind: "waiting" };
	if (!auth.isAuthenticated) return { kind: "browser" };
	if (mine === undefined) return { kind: "waiting" };
	return mine ? { kind: "manage", competitionId: mine } : { kind: "browser" };
}
