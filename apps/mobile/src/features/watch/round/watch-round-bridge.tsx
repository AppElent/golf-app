/**
 * Fairway Watch's link to the round (APP-1106): sends the round being played
 * to the watch and saves the scores entered on it. Mounted once in the
 * signed-in shell, so the watch follows the round from any screen; the play
 * screen adds its distances (`use-watch-distances.ts`).
 */
import { useConvexAuth } from "convex/react";
import { useEffect, useMemo, useRef } from "react";
import { Platform } from "react-native";
import {
	addWatchMessageListener,
	replyToWatch,
	updateWatchContext,
	watchSupported,
} from "../../../../modules/watch-connectivity";
import type { Id } from "../../../convex/api";
import { reportWatchEntryRejected } from "../../../monitoring/report";
import { useUnits } from "../../profile/use-units";
import { useGame } from "../../rounds/formats/use-game";
import { addBeforeFinish } from "../../rounds/outbox/before-finish";
import { useOptionalOutbox } from "../../rounds/outbox/outbox-context";
import { finishWaits, WATCH_ID_PREFIX } from "../../rounds/outbox/outbox-model";
import { useRoundWrites } from "../../rounds/outbox/use-round-writes";
import {
	type ActiveRound,
	useActiveRound,
} from "../../rounds/use-active-round";
import { useSimulationMode } from "../../simulation/mode/use-simulation-mode";
import { nextWatchRev } from "./watch-context-rev";
import {
	createWatchEntryRunner,
	createWatchRunnerState,
} from "./watch-entry-runner";
import {
	contextFor,
	type WatchRoundRead,
	watchRound,
} from "./watch-round-context";
import { createWatchContextSender } from "./watch-round-sender";
import { useWatchRoundStore } from "./watch-round-store";

/**
 * The runner's memory of the entries it answered, kept across mounts: the
 * bridge remounts when Convex signs in again, and an entry it answered
 * "retry" before must still go ahead of a Finish (APP-2160).
 */
let runnerState = createWatchRunnerState();

/** Tests: a fresh runner memory. */
export function resetWatchRunnerState() {
	runnerState = createWatchRunnerState();
}

export function WatchRoundBridge() {
	if (Platform.OS !== "ios" || !watchSupported()) return null;
	return <Bridge />;
}

function Bridge() {
	const active = useActiveRound();
	useWatchContext(active);
	useWatchEntries(active);
	return null;
}

function useWatchContext(active: ActiveRound | null | undefined) {
	const units = useUnits();
	const game = useGame();
	const { distances, finishedRoundId } = useWatchRoundStore();
	const last = useRef<WatchRoundRead | null>(null);
	const sender = useMemo(
		() =>
			createWatchContextSender((context) => {
				updateWatchContext(context).catch(() => {
					// The module keeps the context and sends it again itself.
				});
			}),
		[],
	);
	useEffect(() => () => sender.stop(), [sender]);

	// Taken when the round is read from Convex, not for distances or units:
	// what orders this context against the "saved" answers (APP-1200).
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new revision for each new read of the round
	const rev = useMemo(() => nextWatchRev(), [active]);
	const read = useMemo((): WatchRoundRead | null => {
		if (!active) return null;
		const standing = game(
			active.round,
			active.holes,
			active.scores,
		).cardStanding();
		return { round: watchRound(active, { units, standing, distances }), rev };
	}, [active, units, game, distances, rev]);
	// The revision travels with its round, so the finished round keeps it.
	if (read) last.current = read;

	useEffect(() => {
		// Loading: the watch keeps what it has.
		if (active === undefined) return;
		sender.push(contextFor(read, last.current, finishedRoundId));
	}, [active, read, finishedRoundId, sender]);
}

function useWatchEntries(active: ActiveRound | null | undefined) {
	// Without signal the watch's entries wait in the phone's outbox, and the
	// watch is told they are saved (APP-1244).
	const writes = useRoundWrites();
	const writesRef = useRef(writes);
	writesRef.current = writes;
	const { simulating } = useSimulationMode();
	const { isAuthenticated, isLoading } = useConvexAuth();
	// While Convex is signed out (a token it could not refresh), the server
	// sees no user and the active round reads null: entries go to the round
	// last read signed in, and the outbox holds them until auth is back.
	// Before any such read they wait instead of being refused.
	const signedIn = isAuthenticated && !isLoading;
	const lastKnown = useRef<ActiveRound | null | undefined>(undefined);
	if (signedIn) lastKnown.current = active;
	// A finish queued for that round since: it is no longer in progress.
	const outbox = useOptionalOutbox();
	const stale = lastKnown.current;
	const known = signedIn
		? active
		: stale && outbox && finishWaits(outbox.entries, stale.round._id)
			? null
			: stale;
	const latest = useRef({ active: known, simulating });
	latest.current = { active: known, simulating };

	useEffect(() => {
		const handle = createWatchEntryRunner(
			{
				active: () => latest.current.active,
				simulating: () => latest.current.simulating,
				// The Watch's entry id names the write, so a resend after the phone
				// restarted (its answer lost) stores once.
				saveHole: ({ roundId, ...args }, id, options) =>
					writesRef.current.saveHole(
						{
							_id: roundId as Id<"rounds">,
							simulated: latest.current.simulating,
						},
						args,
						{ id: id && `${WATCH_ID_PREFIX}${id}`, ...options },
					),
				setCurrentHole: ({ roundId, holeIndex }, id, options) =>
					writesRef.current.setCurrentHole(
						{
							_id: roundId as Id<"rounds">,
							simulated: latest.current.simulating,
						},
						holeIndex,
						{ id: id && `${WATCH_ID_PREFIX}${id}`, ...options },
					),
				reportRejected: reportWatchEntryRejected,
				rev: nextWatchRev,
			},
			runnerState,
		);
		const subscription = addWatchMessageListener(async ({ id, message }) => {
			const { result, rev } = await handle(message);
			replyToWatch(id, result, rev);
		});
		// A phone Finish queues the watch's entries it answered "retry" first.
		const removeGate = addBeforeFinish(handle.beforeFinish);
		return () => {
			subscription?.remove();
			removeGate();
		};
	}, []);
}
