/**
 * Fairway Watch's link to the round (APP-1106): sends the round being played
 * to the watch and saves the scores entered on it. Mounted once in the
 * signed-in shell, so the watch follows the round from any screen; the play
 * screen adds its distances (`use-watch-distances.ts`).
 */
import { useConvexAuth, useMutation } from "convex/react";
import { useEffect, useMemo, useRef } from "react";
import { Platform } from "react-native";
import {
	addWatchMessageListener,
	replyToWatch,
	updateWatchContext,
	watchSupported,
} from "../../../../modules/watch-connectivity";
import { api, type Id } from "../../../convex/api";
import { reportWatchEntryRejected } from "../../../monitoring/report";
import { useUnits } from "../../profile/use-units";
import { useGame } from "../../rounds/formats/use-game";
import {
	type ActiveRound,
	useActiveRound,
} from "../../rounds/use-active-round";
import { useSimulationMode } from "../../simulation/mode/use-simulation-mode";
import { nextWatchRev } from "./watch-context-rev";
import { createWatchEntryRunner } from "./watch-entry-runner";
import {
	type WatchRound,
	watchContext,
	watchRound,
} from "./watch-round-context";
import { createWatchContextSender } from "./watch-round-sender";
import { useWatchRoundStore } from "./watch-round-store";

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
	const last = useRef<WatchRound | null>(null);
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
	const round = useMemo(() => {
		if (!active) return null;
		const standing = game(
			active.round,
			active.holes,
			active.scores,
		).cardStanding();
		return watchRound(active, { units, standing, distances });
	}, [active, units, game, distances]);
	if (round) last.current = round;

	useEffect(() => {
		// Loading: the watch keeps what it has.
		if (active === undefined) return;
		const ended = last.current;
		const finished = !round && !!ended && ended.id === finishedRoundId;
		sender.push(
			watchContext(round ?? (finished ? ended : null), finished, rev),
		);
	}, [active, round, finishedRoundId, sender, rev]);
}

function useWatchEntries(active: ActiveRound | null | undefined) {
	const saveHole = useMutation(api.rounds.saveHole);
	const setCurrentHole = useMutation(api.rounds.setCurrentHole);
	const { simulating } = useSimulationMode();
	const { isAuthenticated, isLoading } = useConvexAuth();
	// While the session refreshes, the server sees no user and the active
	// round reads null: entries then wait instead of being refused.
	const known = isAuthenticated && !isLoading ? active : undefined;
	const latest = useRef({ active: known, simulating });
	latest.current = { active: known, simulating };

	useEffect(() => {
		const handle = createWatchEntryRunner({
			active: () => latest.current.active,
			simulating: () => latest.current.simulating,
			saveHole: (args) =>
				saveHole({ ...args, roundId: args.roundId as Id<"rounds"> }),
			setCurrentHole: (args) =>
				setCurrentHole({ ...args, roundId: args.roundId as Id<"rounds"> }),
			reportRejected: reportWatchEntryRejected,
			rev: nextWatchRev,
		});
		const subscription = addWatchMessageListener(async ({ id, message }) => {
			const { result, rev } = await handle(message);
			replyToWatch(id, result, rev);
		});
		return () => subscription?.remove();
	}, [saveHole, setCurrentHole]);
}
