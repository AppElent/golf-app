/**
 * Keeping Convex signed in through a dead zone (APP-1244).
 *
 * Convex asks Clerk for a fresh token shortly before the old one expires.
 * Without signal that request fails, and Convex would drop its auth: the
 * signed-in screens would give way while the golfer is scoring. So the token
 * request waits instead: while Clerk is still signed in, a request that
 * failed for want of a network is tried again with backoff until it
 * succeeds. Convex keeps the old token meanwhile, and on reconnect it signs
 * in again with the fresh one itself.
 *
 * The backstop: if Convex dropped its auth anyway (a refusal from Clerk, the
 * wait given up), `ConvexProviderWithClerk` sets auth again only when the
 * Clerk session changes. Once the socket is up with Clerk signed in and
 * Convex not, after this run had Convex signed in, an epoch in the session
 * id that provider watches makes it set auth once more, retried on a timer.
 */
import { useAuth } from "@clerk/expo";
import { useConvexAuth, useConvexConnectionState } from "convex/react";
import {
	useCallback,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";

/** Between two backstop attempts: a token Convex rejects must not loop. */
export const RETRY_MS = 30_000;
/** The longest wait between two token requests without a network. */
export const TOKEN_BACKOFF_MAX_MS = 30_000;
/** After this, a token request gives up and the backstop takes over. */
export const TOKEN_WAIT_MAX_MS = 30 * 60_000;

let epoch = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function bump() {
	epoch += 1;
	for (const listener of listeners) listener();
}

/** Clerk refused the request itself (a 4xx other than rate limiting). */
function refused(error: unknown) {
	const status = (error as { status?: unknown } | null)?.status;
	return (
		(error as { clerkError?: unknown } | null)?.clerkError === true &&
		typeof status === "number" &&
		status >= 400 &&
		status < 500 &&
		status !== 429
	);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Auth = ReturnType<typeof useAuth>;

/**
 * `getToken` that waits through a network failure while Clerk stays signed
 * in. Null when Clerk signed out or refused, or after `TOKEN_WAIT_MAX_MS`.
 */
export function waitingGetToken(
	latest: () => Pick<Auth, "getToken" | "isSignedIn">,
): Auth["getToken"] {
	return (async (options?: Parameters<Auth["getToken"]>[0]) => {
		const started = Date.now();
		for (let wait = 1000; ; wait = Math.min(wait * 2, TOKEN_BACKOFF_MAX_MS)) {
			try {
				const token = await latest().getToken(options);
				if (token) return token;
			} catch (error) {
				if (refused(error)) return null;
			}
			if (!latest().isSignedIn || Date.now() - started >= TOKEN_WAIT_MAX_MS) {
				return null;
			}
			await sleep(wait);
			if (!latest().isSignedIn) return null;
		}
	}) as Auth["getToken"];
}

/** Clerk's `useAuth` for the provider: waiting token, epoch in the session. */
export function useAuthWithReauth(): Auth {
	const auth = useAuth();
	const latest = useRef(auth);
	latest.current = auth;
	const getToken = useCallback<Auth["getToken"]>(
		(options) => waitingGetToken(() => latest.current)(options),
		[],
	);
	const current = useSyncExternalStore(subscribe, () => epoch);
	const sessionId =
		current === 0 || !auth.sessionId
			? auth.sessionId
			: `${auth.sessionId}#${current}`;
	return { ...auth, getToken, sessionId } as Auth;
}

/** Mount once inside the Convex provider. */
export function ReauthOnReconnect() {
	const { isAuthenticated, isLoading } = useConvexAuth();
	const { isSignedIn, userId } = useAuth();
	const { isWebSocketConnected } = useConvexConnectionState();
	// Convex had this account signed in during this run: a plain sign-in or
	// cold start is not a lapse, and needs no second attempt.
	const [had, setHad] = useState<string | null>(null);
	if (isAuthenticated && userId && had !== userId) setHad(userId);
	const last = useRef(0);
	const [tick, setTick] = useState(0);

	const lapsed =
		isWebSocketConnected &&
		!!isSignedIn &&
		!isLoading &&
		!isAuthenticated &&
		!!userId &&
		had === userId;

	// biome-ignore lint/correctness/useExhaustiveDependencies: tick schedules the next try
	useEffect(() => {
		if (!lapsed) return;
		const wait = last.current + RETRY_MS - Date.now();
		if (wait > 0) {
			const timer = setTimeout(() => setTick((n) => n + 1), wait);
			return () => clearTimeout(timer);
		}
		last.current = Date.now();
		bump();
		const timer = setTimeout(() => setTick((n) => n + 1), RETRY_MS);
		return () => clearTimeout(timer);
	}, [lapsed, tick]);
	return null;
}
