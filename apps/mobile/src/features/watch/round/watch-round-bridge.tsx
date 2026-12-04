/**
 * Fairway Watch's link to the round (APP-1106): sends the round being played
 * to the watch and saves the scores entered on it. Mounted once in the
 * signed-in shell, so the watch follows the round from any screen; the play
 * screen adds its distances (`use-watch-distances.ts`).
 */
import { useMutation } from "convex/react";
import { useEffect, useMemo, useRef } from "react";
import { Platform } from "react-native";
import {
	addWatchMessageListener,
	replyToWatch,
	updateWatchContext,
	watchSupported,
} from "../../../../modules/watch-connectivity";
import { api, type Id } from "../../../convex/api";
import { useUnits } from "../../profile/use-units";
import { useGame } from "../../rounds/formats/use-game";
import {
	type ActiveRound,
	useActiveRound,
} from "../../rounds/use-active-round";
import { planWatchEntry, readWatchEntry } from "./watch-entry";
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
		sender.push(watchContext(round ?? (finished ? ended : null), finished));
	}, [active, round, finishedRoundId, sender]);
}

function useWatchEntries(active: ActiveRound | null | undefined) {
	const saveHole = useMutation(api.rounds.saveHole);
	const setCurrentHole = useMutation(api.rounds.setCurrentHole);
	const latest = useRef(active);
	latest.current = active;

	useEffect(() => {
		const subscription = addWatchMessageListener(async ({ id, message }) => {
			const plan = planWatchEntry(readWatchEntry(message), latest.current);
			try {
				switch (plan.action) {
					case "retry":
						return replyToWatch(id, "retry");
					case "reject":
						return replyToWatch(id, "rejected");
					case "saveHole":
						await saveHole({
							...plan.args,
							roundId: plan.args.roundId as Id<"rounds">,
						});
						return replyToWatch(id, "saved");
					case "setCurrentHole":
						await setCurrentHole({
							...plan.args,
							roundId: plan.args.roundId as Id<"rounds">,
						});
						return replyToWatch(id, "saved");
				}
			} catch {
				// Offline or a server error: the watch keeps the entry and
				// sends it again. A round gone since is rejected next time.
				replyToWatch(id, "retry");
			}
		});
		return () => subscription?.remove();
	}, [saveHole, setCurrentHole]);
}
