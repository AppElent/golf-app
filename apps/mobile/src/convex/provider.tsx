/**
 * The phone as a second client of the same Convex deployment the web app
 * uses. No mobile backend, no mobile schema — see `api.ts`.
 *
 * **Static dot access on `process.env` is load-bearing**, for the same
 * reason it is in `auth/config.ts`: Metro substitutes `EXPO_PUBLIC_*`
 * textually at build time, so a computed read (`process.env[name]`,
 * destructuring) yields `undefined` in a release build while appearing to
 * work in dev.
 */
import { reportConvexCallFailures } from "@fairway/core/convex-failures";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { getFunctionName } from "convex/server";
import type { ReactNode } from "react";
import { reportConvexCallFailure } from "../monitoring/report";
import {
	ReauthOnReconnect,
	useAuthWithReauth,
	WakeOnForeground,
	watchConvexSocket,
} from "./reauth";

const CONVEX_URL = process.env.EXPO_PUBLIC_CONVEX_URL;

if (!CONVEX_URL) {
	throw new Error(
		"EXPO_PUBLIC_CONVEX_URL is not set. Run `pnpm env:apply local --only file` from the repo root.",
	);
}

// unsavedChangesWarning is a beforeunload handler and opt-*out*: left unset,
// the client reaches for `window.addEventListener`, which doesn't exist on
// this runtime.
const convex = new ConvexReactClient(CONVEX_URL, {
	unsavedChangesWarning: false,
});
// A failed call the UI catches and only shows still reaches Sentry (APP-1054).
reportConvexCallFailures(convex, {
	functionName: getFunctionName,
	report: reportConvexCallFailure,
});
watchConvexSocket(convex);

export function AppConvexProvider({ children }: { children: ReactNode }) {
	// `useAuth` here comes from `@clerk/expo` while the web passes
	// `@clerk/react`'s. Convex only ever calls the hook and reads a token off
	// it, so this is the entire seam between the two Clerk SDKs. Wrapped so
	// Convex signs in again after an offline token refresh (APP-1244), and
	// a socket Convex left stopped is woken in the foreground (APP-2146).
	return (
		<ConvexProviderWithClerk client={convex} useAuth={useAuthWithReauth}>
			<ReauthOnReconnect />
			<WakeOnForeground />
			{children}
		</ConvexProviderWithClerk>
	);
}
