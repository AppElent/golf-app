/**
 * The deployment's HTTP actions host (`<name>.convex.site`), for the few
 * calls that are not Convex functions: a scorecard photo upload and the
 * photo downloads of the data export (APP-2064). Static dot access on
 * `process.env`, as in `provider.tsx`: Metro substitutes it at build time.
 */
import { useAuth } from "@clerk/expo";
import { convexSiteUrl } from "@fairway/core/course-suggestion";
import { useCallback } from "react";

export const CONVEX_SITE_URL = convexSiteUrl(
	process.env.EXPO_PUBLIC_CONVEX_URL ?? "http://127.0.0.1:3210",
);

/**
 * The Clerk token Convex accepts, as `ConvexProviderWithClerk` fetches it:
 * the session token when it is already meant for Convex, else the `convex`
 * template. Null without a session.
 */
export function useConvexToken() {
	const { getToken, sessionClaims } = useAuth();
	const aud = sessionClaims?.aud;
	return useCallback(
		() => (aud === "convex" ? getToken() : getToken({ template: "convex" })),
		[aud, getToken],
	);
}
