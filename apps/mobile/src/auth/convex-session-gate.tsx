/**
 * Holds the signed-in subtree until the Convex websocket is actually
 * authenticated.
 *
 * Clerk and Convex answer "is this user signed in?" at different moments.
 * Clerk's `isSignedIn` flips as soon as the session token is readable from
 * SecureStore; Convex only counts as authenticated once that token has been
 * minted for the Convex template, pushed over the websocket and accepted by
 * the backend. Between those two instants every `useQuery` in the subtree is
 * live and unauthenticated, and each one throws `Unauthenticated` out of
 * render — the red box the user sees on a cold start or when a stale session
 * is being refreshed.
 *
 * `(app)/_layout` keeps guarding *navigation* on Clerk's `isSignedIn` (see the
 * comment there: guarding the redirect on Convex bounces forever). This gate
 * is the other half of that split — navigation follows Clerk, data follows
 * Convex — and it sits below the redirect so the two never fight.
 *
 * It renders a bare themed surface rather than a spinner: on the common path
 * the handshake is a few hundred milliseconds behind a splash screen that is
 * still up, and a spinner that flashes for one frame reads as a glitch.
 *
 * **Offline fallback (APP-146).** When the socket cannot connect, Convex never
 * authenticates. If this phone holds a saved copy of the active round for the
 * account Clerk restored, and Convex last confirmed that account here, the
 * gate draws the play screen from it, display only (`features/play/offline`).
 * It stays up until Convex authenticates; then the real screens mount and
 * open the live play screen (on the hole the server has). A round finished
 * on this phone whose finish still waits draws its scorecard instead, and
 * reconnecting opens its round detail (APP-2152).
 *
 * **Auth lapsing without signal (APP-1244).** Convex drops its auth when a
 * token refresh fails offline, minutes into a dead zone. For the account
 * Convex already confirmed in this run, the screens stay mounted while the
 * socket is down, so scoring goes on into the outbox. Back in signal they
 * wait for Convex to sign in again (`convex/reauth.tsx`), then reopen play.
 * The fallback shown meanwhile is read again with the outbox as it is now:
 * a round finished on the kept screens draws its scorecard, not play
 * (APP-2146).
 */
import { useAuth } from "@clerk/expo";
import { useConvexAuth, useConvexConnectionState } from "convex/react";
import { usePathname, useRouter } from "expo-router";
import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useMemo,
	useState,
	useSyncExternalStore,
} from "react";
import { StyleSheet, View } from "react-native";
import { OfflineBanner, useStalledOffline } from "../convex/offline-banner";
import { OfflinePlay } from "../features/play/offline/offline-play";
import {
	type OfflineRound,
	offlineRound,
	type OfflineWaitingRound as WaitingRound,
} from "../features/play/offline/offline-round";
import { OfflineWaitingRound } from "../features/play/offline/offline-waiting-round";
import { finishWaits } from "../features/rounds/outbox/outbox-model";
import {
	readOutbox,
	subscribeOutbox,
} from "../features/rounds/outbox/outbox-store";
import { useReminderOpening } from "../features/rounds/reminder/round-reminder";
import { type Tokens, useThemedStyles } from "../theme";

/** Where to go once Convex is back: play, or a waiting round's detail. */
type ResumeTarget =
	| { pathname: "/play" }
	| { pathname: "/rounds/[roundId]"; params: { roundId: string } };

/**
 * Where the held round goes, read again from the outbox now: with the auth
 * lapsed the real screens stayed up, and the golfer may have finished the
 * round on them since the copy was held.
 */
function resumeTarget(held: OfflineRound | WaitingRound): ResumeTarget {
	const roundId = held.active.round._id;
	return held.waiting || finishWaits(readOutbox(held.account), roundId)
		? { pathname: "/rounds/[roundId]", params: { roundId } }
		: { pathname: "/play" };
}

const ResumePlayContext = createContext<{
	resume: ResumeTarget | null;
	done: () => void;
}>({ resume: null, done: () => {} });

export function ConvexSessionGate({ children }: { children: ReactNode }) {
	const { isAuthenticated } = useConvexAuth();
	const { userId, sessionId } = useAuth();
	const session = userId && sessionId ? `${sessionId}:${userId}` : null;
	const { isWebSocketConnected } = useConvexConnectionState();
	// The Clerk session Convex confirmed. Signal back with auth not
	// yet restored, the screens give way to the offline fallback (held below,
	// as the dead zone lasted past its grace) until Convex signs in again.
	const [confirmed, setConfirmed] = useState<string | null>(null);
	const stalled = useStalledOffline();
	const styles = useThemedStyles(createStyles);
	const [held, setHeld] = useState<OfflineRound | WaitingRound | null>(null);
	const [resume, setResume] = useState<{
		account: string;
		target: ResumeTarget;
	} | null>(null);

	// Read once per offline spell, not on every render.
	const copy = useMemo(
		() => (!isAuthenticated && stalled ? offlineRound(userId) : null),
		[isAuthenticated, stalled, userId],
	);
	// Hold the copy through a reconnect until Convex authenticates, so the
	// screen does not blank while the handshake runs; drop it if the account
	// changed.
	const mine = held?.account === userId ? held : null;
	if (held && !mine) setHeld(null);
	else if (copy && !held) setHeld(copy);
	if (isAuthenticated && mine) {
		setHeld(null);
		setResume({ account: mine.account, target: resumeTarget(mine) });
	}
	// A resume is for the account it was held for.
	if (resume && resume.account !== userId) setResume(null);

	if (isAuthenticated && session && confirmed !== session)
		setConfirmed(session);
	const keep =
		!isAuthenticated &&
		!!session &&
		confirmed === session &&
		!isWebSocketConnected;

	// The writes made on the kept screens since the copy was held: what the
	// fallback draws is read again with them (a finish, scores).
	const entries = useSyncExternalStore(subscribeOutbox, () =>
		readOutbox(userId),
	);
	const shown = useMemo(() => {
		if (!mine || isAuthenticated || keep) return mine;
		// Unreadable now: never play for a round whose finish waits.
		const waits = finishWaits(entries, mine.active.round._id);
		return offlineRound(mine.account) ?? (waits ? null : mine);
	}, [mine, entries, isAuthenticated, keep]);

	const resumeValue = useMemo(
		() => ({
			resume: resume && resume.account === userId ? resume.target : null,
			done: () => setResume(null),
		}),
		[resume, userId],
	);

	if (isAuthenticated || keep) {
		return (
			<ResumePlayContext.Provider value={resumeValue}>
				{children}
			</ResumePlayContext.Provider>
		);
	}
	const blank = (
		<View style={styles.root}>{stalled ? <OfflineBanner /> : null}</View>
	);
	if (shown?.waiting) {
		return <OfflineWaitingRound round={shown} fallback={blank} />;
	}
	if (shown) return <OfflinePlay round={shown} fallback={blank} />;
	return blank;
}

/**
 * Mount beside the signed-in Stack: after the offline fallback was shown,
 * open the live play screen once (or the waiting round's detail), so
 * reconnecting does not drop the golfer on Home.
 */
export function ResumePlayAfterOffline() {
	const { resume, done } = useContext(ResumePlayContext);
	const router = useRouter();
	const pathname = usePathname();
	// A tapped open-round reminder is still opening the scorecard: wait for
	// it, however long the launch takes, rather than push Play over it.
	const reminderOpening = useReminderOpening();
	const waitForScorecard = reminderOpening && pathname !== "/scorecard";
	useEffect(() => {
		if (!resume || waitForScorecard) return;
		const frame = requestAnimationFrame(() => {
			done();
			if (resume.pathname === "/rounds/[roundId]") {
				const path = `/rounds/${resume.params.roundId}`;
				if (pathname !== path) router.push(resume);
				return;
			}
			// Already there (a notification opened it): no second copy. The
			// open-round reminder opened the scorecard to finish: stay there.
			if (pathname !== "/play" && pathname !== "/scorecard") {
				router.push("/play");
			}
		});
		return () => cancelAnimationFrame(frame);
	}, [resume, done, router, pathname, waitForScorecard]);
	return null;
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		root: { flex: 1, backgroundColor: colors.bg },
	});
