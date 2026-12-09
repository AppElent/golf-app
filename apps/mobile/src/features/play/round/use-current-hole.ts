import { useMutation } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../../convex/api";
import { haptics } from "../../../feedback/haptics";
import { useI18n } from "../../../i18n";
import { useToast } from "../../../ui/toast";
import type { ActiveRound } from "../../rounds/use-active-round";

/**
 * The hole in play (`currentIndex`) and the one on screen (`holeIndex`):
 * browsing with `goTo` changes only the second.
 */
function useShownHole(round: ActiveRound["round"]) {
	const [currentIndex, setCurrentIndex] = useState(round.currentHoleIndex);
	const [browsed, setBrowsed] = useState<number | null>(null);
	return {
		currentIndex,
		holeIndex: browsed ?? currentIndex,
		goTo: (next: number) => {
			if (next < 0 || next >= round.holeRefs.length) return;
			haptics.selectionChanged();
			setBrowsed(next);
		},
		setCurrent: (next: number) => {
			setCurrentIndex(next);
			setBrowsed(null);
		},
	};
}

/**
 * The current hole lives on the server so the web and a second phone agree;
 * this screen moves at once and reports a failed write.
 */
export function useCurrentHole(round: ActiveRound["round"]) {
	const { t } = useI18n();
	const toast = useToast();
	const setCurrentHole = useMutation(api.rounds.setCurrentHole);
	const { currentIndex, holeIndex, goTo, setCurrent } = useShownHole(round);
	// The hole this screen asked the server for, until the server has it:
	// acks of earlier taps must not snap the screen back.
	const requestedHole = useRef<number | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: on a server change only
	useEffect(() => {
		const server = round.currentHoleIndex;
		if (requestedHole.current !== null) {
			if (requestedHole.current === server) requestedHole.current = null;
			return;
		}
		if (server !== currentIndex) setCurrent(server);
	}, [round.currentHoleIndex]);

	/** Makes this the hole in play. */
	function play(next: number) {
		setCurrent(next);
		requestedHole.current = next;
		setCurrentHole({ roundId: round._id, holeIndex: next }).catch(() => {
			requestedHole.current = null;
			toast.error(t.play.holeError);
		});
	}

	return { currentIndex, holeIndex, goTo, play };
}

/** Offline: move between holes on this phone, with no server write. */
export function useLocalHole(round: ActiveRound["round"]) {
	const { currentIndex, holeIndex, goTo, setCurrent } = useShownHole(round);
	return { currentIndex, holeIndex, goTo, play: setCurrent };
}
