/**
 * Pages anyone can open without signing in: `/` is "Open the Fairway app".
 * The root layout skips the sign-in gate and tab bar on them. The privacy
 * policy and support page live on appelent.nl (APP-630); src/server.ts
 * answers the old /privacy and /support with a 301 there.
 */
export const PUBLIC_PATHS = ["/"] as const;

export function isPublicPath(pathname: string): boolean {
	const path = pathname.replace(/\/+$/, "") || "/";
	return (PUBLIC_PATHS as readonly string[]).includes(path);
}
