import type { Auth, UserIdentity } from "convex/server";
import { ConvexError } from "convex/values";

export const MCP_READ_SCOPE = "fairway:read";
export const MCP_WRITE_SCOPE = "fairway:write";

/**
 * Scopes of a Clerk OAuth access token (a connected app such as Claude over
 * MCP), or null for the app's own session token. OAuth tokens carry
 * `client_id`. Convex trusts them directly (`auth.config.ts`), so a client
 * holding one could skip the MCP endpoint: the scopes are enforced here too.
 */
function connectedAppScopes(identity: UserIdentity): Set<string> | null {
	if (typeof identity.client_id !== "string") return null;
	const scope = typeof identity.scope === "string" ? identity.scope : "";
	return new Set(scope.split(" ").filter(Boolean));
}

/**
 * How a function lets connected apps in. Reads take any Fairway scope. A
 * context that can write (mutations, actions) refuses connected apps unless
 * it is one of the writes the MCP tools make and passes
 * `{ connectedApps: "write" }`; those still need `fairway:write`. So a token
 * sent straight to Convex cannot delete or change what the tools cannot.
 */
export type IdentityOptions = { connectedApps?: "write" };

/**
 * The verified identity, or null without one. The only reader of `ctx.auth`
 * (`functions.test.ts` guards that). A connected app needs a Fairway scope;
 * see `IdentityOptions` for writes.
 */
export async function getIdentity(
	ctx: { auth: Auth },
	options: IdentityOptions = {},
): Promise<UserIdentity | null> {
	const identity = await ctx.auth.getUserIdentity();
	const scopes = identity && connectedAppScopes(identity);
	if (!scopes) return identity;
	if (!scopes.has(MCP_READ_SCOPE) && !scopes.has(MCP_WRITE_SCOPE)) {
		throw new ConvexError({
			code: "unauthenticated",
			message: "This connected app has no access to Fairway.",
		});
	}
	if (!("runMutation" in ctx)) return identity;
	if (!scopes.has(MCP_WRITE_SCOPE)) {
		throw new ConvexError({
			code: "readOnly",
			message: "This connected app has read-only access to Fairway.",
		});
	}
	if (options.connectedApps !== "write") {
		throw new ConvexError({
			code: "readOnly",
			message:
				"Connected apps can only log past rounds and correct rounds; do this in the Fairway app.",
		});
	}
	return identity;
}

/** Account deletion stays in the Fairway app; connected apps may not run it. */
export async function rejectConnectedApps(ctx: { auth: Auth }) {
	const identity = await ctx.auth.getUserIdentity();
	if (identity && connectedAppScopes(identity)) {
		throw new ConvexError({
			code: "readOnly",
			message: "Connected apps cannot delete Fairway data.",
		});
	}
}

/** Whether the caller is a connected app (an OAuth token), not the app's own
 *  session. */
export async function isConnectedApp(ctx: { auth: Auth }): Promise<boolean> {
	const identity = await ctx.auth.getUserIdentity();
	return identity !== null && connectedAppScopes(identity) !== null;
}

/** Signed-in Clerk user id, or `null` without a session. For read queries a
 *  live screen subscribes to: Convex re-runs them without an identity when
 *  the Clerk token lapses, and they answer empty instead of throwing. */
export async function getOptionalUserId(
	ctx: { auth: Auth },
	options?: IdentityOptions,
): Promise<string | null> {
	return (await getIdentity(ctx, options))?.subject ?? null;
}

/** Signed-in Clerk user id. Every mutation goes through this, so an
 *  unauthenticated call fails instead of reading a shared fallback account.
 *  Per-user demo data comes from the internal `seed:seedDummyData`; see
 *  docs/runbooks/development.md for running it as a user. */
export async function getUserId(
	ctx: { auth: Auth },
	options?: IdentityOptions,
): Promise<string> {
	const userId = await getOptionalUserId(ctx, options);
	if (!userId) throw new Error("Not signed in.");
	return userId;
}
