/**
 * Signing Convex in again after a token refresh failed without signal
 * (APP-1244).
 *
 * Convex asks Clerk for a fresh token shortly before the old one expires.
 * Without signal that request fails, Convex drops its auth, and
 * `ConvexProviderWithClerk` sets auth again only when the Clerk session
 * changes: back in signal, the app would stay signed out of Convex. Once the
 * socket is up again with Clerk signed in and Convex not, an epoch in the
 * session id that provider watches makes it set auth once more.
 */
import { useAuth } from "@clerk/expo";
import { useConvexAuth, useConvexConnectionState } from "convex/react";
import { useEffect, useRef, useSyncExternalStore } from "react";

/** A token Convex rejects must not set auth again on every reconnect. */
const RETRY_MS = 30_000;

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

/** Clerk's `useAuth`, its session id carrying the epoch. Pass to the provider. */
export function useAuthWithReauth(): ReturnType<typeof useAuth> {
	const auth = useAuth();
	const current = useSyncExternalStore(subscribe, () => epoch);
	if (current === 0 || !auth.sessionId) return auth;
	return { ...auth, sessionId: `${auth.sessionId}#${current}` } as ReturnType<
		typeof useAuth
	>;
}

/** Mount once inside the Convex provider. */
export function ReauthOnReconnect() {
	const { isAuthenticated, isLoading } = useConvexAuth();
	const { isSignedIn } = useAuth();
	const { isWebSocketConnected, connectionCount } = useConvexConnectionState();
	const last = useRef({ connection: -1, at: 0 });

	useEffect(() => {
		if (!isWebSocketConnected || !isSignedIn || isLoading || isAuthenticated) {
			return;
		}
		const now = Date.now();
		if (
			last.current.connection === connectionCount ||
			now - last.current.at < RETRY_MS
		) {
			return;
		}
		last.current = { connection: connectionCount, at: now };
		bump();
	}, [
		isWebSocketConnected,
		isSignedIn,
		isLoading,
		isAuthenticated,
		connectionCount,
	]);
	return null;
}
