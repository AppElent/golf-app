/**
 * Pages anyone can open without signing in: `/` is "Open the Fairway app".
 * The root layout skips the sign-in gate and tab bar on them. The privacy
 * policy and support page live on appelent.nl (APP-630); src/server.ts
 * answers the old /privacy and /support with a 301 there.
 */
export const PUBLIC_PATHS = ["/"] as const;

/**
 * Sections anyone can open, with every page below them: `/live` is live
 * scoring for competitions (APP-1731), joined with a code; `/r/<token>` is a
 * round's live link (APP-1249).
 */
export const PUBLIC_SECTIONS = ["/live", "/r"] as const;

export function isPublicPath(pathname: string): boolean {
	const path = pathname.replace(/\/+$/, "") || "/";
	return (
		(PUBLIC_PATHS as readonly string[]).includes(path) ||
		PUBLIC_SECTIONS.some((s) => path === s || path.startsWith(`${s}/`))
	);
}
