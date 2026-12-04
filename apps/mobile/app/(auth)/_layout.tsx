/**
 * The signed-out half of the app.
 *
 * The guard is Clerk's `isSignedIn`, never Convex's `isAuthenticated` — the
 * two disagree for the length of the JWT handshake right after a sign-in,
 * and guarding on the Convex side produces an infinite bounce between this
 * group and `(app)`.
 *
 * Signed out, it clears Fairway Watch's round (APP-1200), so a sign-out whose
 * clear was lost to an app kill still reaches the watch on the next launch.
 */
import { useAuth } from "@clerk/expo";
import { Redirect, Stack } from "expo-router";
import { useClearWatchRoundWhileSignedOut } from "../../src/features/watch/round/clear-watch-round";

export default function AuthLayout() {
	const { isSignedIn } = useAuth();
	useClearWatchRoundWhileSignedOut(isSignedIn === false);

	if (isSignedIn) {
		return <Redirect href="/" />;
	}

	return <Stack screenOptions={{ headerShown: false }} />;
}
