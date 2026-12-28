/**
 * Keeping Convex signed in through a dead zone (APP-1244).
 *
 * Convex asks Clerk for a fresh token shortly before the old one expires.
 * Without signal that request fails, and Convex would drop its auth: the
 * signed-in screens would give way while the golfer is scoring. So the token
 * request waits instead: while Clerk is still signed in and the Convex socket
 * is down, a request that failed for want of a network is tried again with
 * backoff, for as long as the dead zone lasts. Convex keeps the old token
 * meanwhile, and on reconnect it signs in again with the fresh one itself.
 *
 * Convex holds its traffic while it waits for a token, so once there is a
 * network the wait is short: `CONNECTED_WAIT_MAX_MS` of Clerk still failing,
 * each attempt cut off after `ATTEMPT_MS`, and the request gives up. There
 * is a network when the Convex socket is up or Clerk answered at all (an
 * HTTP status, such as a 429): Convex stops its socket while it fetches a
 * token after the server rejected one, so the socket alone can't tell.
 *
 * The backstop: if Convex dropped its auth anyway (a refusal from Clerk, the
 * wait given up), `ConvexProviderWithClerk` sets auth again only when the
 * Clerk session changes. Once the socket is up with Clerk signed in and
 * Convex not, an epoch in the session id that provider watches makes it set
 * auth once more, retried on a timer: at once when Convex had this account
 * signed in during this run, else after `RETRY_MS` of the lapse, so a plain
 * sign-in still gets its own first try.
 *
 * The wake (APP-2146): Convex (1.51.2 and 1.52.0, `AuthenticationManager`)
 * stops its socket while it fetches a token after the server rejected one.
 * If auth is set again meanwhile (the backstop above, a session change), the
 * fetch it began is dropped as outdated before it restarts the socket, and
 * setting auth again only resumes a paused socket, never a stopped one: the
 * socket stays stopped, with no network listener, and the outbox never
 * drains. Back in the foreground, once the socket has had
 * `FOREGROUND_GRACE_MS` to come up on its own, a socket still down while
 * Clerk answers is woken: auth is set again with the first, cached token
 * request answered empty, so Convex fetches a fresh one the way that
 * restarts a stopped socket (and only resumes one that is not). It probes
 * Clerk past its cache, never while Convex has a token request out (setting
 * auth then would drop that one too), and only for the session it probed
 * for. While the app stays in front it reads the socket from the client
 * every `RETRY_MS`, as Convex stops it without telling the connection hook
 * (APP-2181); a socket newly seen down gets the same grace before a probe.
 */
import { useAuth } from "@clerk/expo";
import {
	type ConvexReactClient,
	useConvexAuth,
	useConvexConnectionState,
} from "convex/react";
import {
	useCallback,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { AppState } from "react-native";

/** Between two backstop attempts: a token Convex rejects must not loop. */
export const RETRY_MS = 30_000;
/** The longest wait between two token requests without a network. */
export const TOKEN_BACKOFF_MAX_MS = 30_000;
/** One token request from Clerk, before it counts as failed. */
export const ATTEMPT_MS = 60_000;
/** Clerk failing this long with the Convex socket up: give up. */
export const CONNECTED_WAIT_MAX_MS = 2 * 60_000;
/** How often a wait checks whether Clerk signed out. */
const SLICE_MS = 1000;
/** Back in the foreground, the socket's own reconnect gets this long. */
export const FOREGROUND_GRACE_MS = 10_000;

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

// The Clerk session whose next cached token request answers empty: see the
// wake above. Another session's request never consumes it.
let skipCachedFor: string | null = null;
// Token requests Convex has out: a wake waits for them, since setting auth
// during one drops it before it restarts the socket.
let inFlight = 0;

/** Sets auth again so that Convex restarts a stopped socket. */
function wake(sessionId: string) {
	skipCachedFor = sessionId;
	bump();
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
type Probe = Pick<Auth, "getToken" | "isSignedIn"> & {
	/** The Convex socket is up. */
	connected: boolean;
};

type Attempt =
	{ token: string } | { failed: "refused" | "answered" | "unreached" };

/** Clerk answered with an HTTP status: the network works. */
function answered(error: unknown) {
	return typeof (error as { status?: unknown } | null)?.status === "number";
}

/** One token request, cut off after `ATTEMPT_MS`. */
async function attempt(
	getToken: Auth["getToken"],
	options: Parameters<Auth["getToken"]>[0],
): Promise<Attempt> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const token = await Promise.race([
			getToken(options),
			new Promise<null>((resolve) => {
				timer = setTimeout(() => resolve(null), ATTEMPT_MS);
			}),
		]);
		return token ? { token } : { failed: "unreached" };
	} catch (error) {
		if (refused(error)) return { failed: "refused" };
		return { failed: answered(error) ? "answered" : "unreached" };
	} finally {
		clearTimeout(timer);
	}
}

/**
 * `getToken` that waits through a network failure while Clerk stays signed
 * in. Null when Clerk signed out or refused, or once Clerk kept failing for
 * `CONNECTED_WAIT_MAX_MS` with a network.
 */
export function waitingGetToken(latest: () => Probe): Auth["getToken"] {
	return (async (options?: Parameters<Auth["getToken"]>[0]) => {
		let upSince: number | null = null;
		// Clerk answered the last attempt: there is a network.
		let reached = false;
		// False once the wait should end.
		const going = () => {
			const now = latest();
			if (!now.isSignedIn) return false;
			if (!now.connected && !reached) {
				upSince = null;
				return true;
			}
			upSince ??= Date.now();
			return Date.now() - upSince < CONNECTED_WAIT_MAX_MS;
		};
		for (let wait = 1000; ; wait = Math.min(wait * 2, TOKEN_BACKOFF_MAX_MS)) {
			const tried = await attempt(latest().getToken, options);
			if ("token" in tried) return tried.token;
			if (tried.failed === "refused") return null;
			reached = tried.failed === "answered";
			for (let slept = 0; slept < wait; slept += SLICE_MS) {
				if (!going()) return null;
				await sleep(Math.min(SLICE_MS, wait - slept));
			}
			if (!going()) return null;
		}
	}) as Auth["getToken"];
}

// Read straight from the client: the connection hook can lag while Convex
// holds its traffic for a token.
let socketUp = () => false;

/** The client whose socket the token wait watches. */
export function watchConvexSocket(client: ConvexReactClient) {
	socketUp = () => client.connectionState().isWebSocketConnected;
}

/** Clerk's `useAuth` for the provider: waiting token, epoch in the session. */
export function useAuthWithReauth(): Auth {
	const auth = useAuth();
	const latest = useRef(auth);
	latest.current = auth;
	const getToken = useCallback<Auth["getToken"]>((options) => {
		if (skipCachedFor !== null) {
			const mine = skipCachedFor === latest.current.sessionId;
			if (!mine || !options?.skipCache) skipCachedFor = null;
			if (mine && !options?.skipCache) return Promise.resolve(null);
		}
		inFlight += 1;
		return waitingGetToken(() => ({
			getToken: latest.current.getToken,
			isSignedIn: latest.current.isSignedIn,
			connected: socketUp(),
		}))(options).finally(() => {
			inFlight -= 1;
		});
	}, []);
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
	// Convex had this account signed in during this run: a lapse, not a
	// first sign-in still under way.
	const [had, setHad] = useState<string | null>(null);
	if (isAuthenticated && userId && had !== userId) setHad(userId);
	const last = useRef(0);
	const [tick, setTick] = useState(0);

	const lapsed =
		isWebSocketConnected &&
		!!isSignedIn &&
		!isLoading &&
		!isAuthenticated &&
		!!userId;
	const [lapsedAt, setLapsedAt] = useState<number | null>(null);
	if (lapsed && lapsedAt === null) setLapsedAt(Date.now());
	if (!lapsed && lapsedAt !== null) setLapsedAt(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: tick schedules the next try
	useEffect(() => {
		if (!lapsed || lapsedAt === null) return;
		// A lapse in this run tries at once; a first sign-in gets its own try.
		const first = had === userId ? 0 : lapsedAt + RETRY_MS;
		const wait = Math.max(first, last.current + RETRY_MS) - Date.now();
		if (wait > 0) {
			const timer = setTimeout(() => setTick((n) => n + 1), wait);
			return () => clearTimeout(timer);
		}
		last.current = Date.now();
		bump();
		const timer = setTimeout(() => setTick((n) => n + 1), RETRY_MS);
		return () => clearTimeout(timer);
	}, [lapsed, lapsedAt, tick]);
	return null;
}

/** Mount once inside the Convex provider: the wake described above. */
export function WakeOnForeground() {
	const auth = useAuth();
	const latest = useRef(auth);
	latest.current = auth;
	// When the app last came to the foreground, or mounted there; 0 while it
	// has not been in front.
	const [armedAt, setArmedAt] = useState(() =>
		AppState.currentState === "active" ? Date.now() : 0,
	);
	const [active, setActive] = useState(AppState.currentState === "active");
	useEffect(() => {
		const listener = AppState.addEventListener("change", (state) => {
			setActive(state === "active");
			if (state === "active") setArmedAt(Date.now());
		});
		return () => listener.remove();
	}, []);
	// Read the socket from the client, never the connection hook: Convex
	// stops its socket without telling the hook's subscribers, so the hook
	// can say up while the socket is stopped (APP-2181).
	useEffect(() => {
		if (!active || armedAt === 0) return;
		let stopped = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		// Since when the socket is seen down; the foreground counts as down,
		// so the socket gets its grace to come up on its own.
		let downSince: number | null = armedAt;
		const check = async () => {
			if (socketUp()) {
				downSince = null;
				timer = setTimeout(check, RETRY_MS);
				return;
			}
			if (downSince === null) {
				// Down since the last check: the same grace, then probe.
				downSince = Date.now();
				timer = setTimeout(check, FOREGROUND_GRACE_MS);
				return;
			}
			const sessionId = latest.current.sessionId;
			if (latest.current.isSignedIn && sessionId && inFlight === 0) {
				// Clerk answers from the network: so the socket should be up.
				const tried = await attempt(latest.current.getToken, {
					skipCache: true,
				});
				if (stopped) return;
				// Still the session it probed for, and Convex not fetching.
				const same =
					latest.current.isSignedIn && latest.current.sessionId === sessionId;
				if ("token" in tried && same && !socketUp() && inFlight === 0) {
					wake(sessionId);
				}
			}
			if (!stopped) timer = setTimeout(check, RETRY_MS);
		};
		timer = setTimeout(check, FOREGROUND_GRACE_MS);
		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	}, [active, armedAt]);
	return null;
}
