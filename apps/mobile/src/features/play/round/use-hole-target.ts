import type { Club } from "@fairway/core/club-suggest";
import type { LatLng } from "@fairway/core/geo";
import type { HoleAnchors } from "@fairway/core/hole-view";
import { useEffect, useRef } from "react";
import { defaultTarget, isMoved, walkedPast } from "./play-model";
import { useHoleState } from "./use-hole-state";

/**
 * The target ring of the shown hole. It goes back to its default on a new
 * hole, after a marked shot (`aimFrom`), once you walk past it, and on `reset`.
 */
export function useHoleTarget({
	holeKey,
	anchors,
	holeLine,
	player,
	fix,
	bag,
	greenView,
}: {
	holeKey: string;
	anchors: HoleAnchors | null;
	holeLine: LatLng[] | undefined;
	player: LatLng | null;
	fix: LatLng | null;
	bag: ReadonlyArray<Club>;
	/** There the ring's default is the green: a lay-up would be off screen. */
	greenView: boolean;
}) {
	const aimedFrom = (from: LatLng | null) => {
		if (!anchors || !from) return null;
		const home = defaultTarget(from, anchors.green, bag, holeLine);
		return { target: greenView ? anchors.green : home, home };
	};
	const [aim, setAim] = useHoleState(holeKey, () => aimedFrom(player));
	const aimFrom = (from: LatLng) => setAim(aimedFrom(from));
	function changePin(pin: LatLng) {
		if (!player || !anchors || !aim) return;
		const home = defaultTarget(player, pin, bag, holeLine);
		const onFlag = !isMoved(aim.target, anchors.green);
		const manual = isMoved(aim.target, aim.home);
		const target = greenView || onFlag ? pin : manual ? aim.target : home;
		setAim({ target, home });
	}
	const setTarget = (target: LatLng) =>
		setAim((previous) => previous && { ...previous, target });

	const home = greenView && anchors ? anchors.green : aim?.home;
	const moved = !!aim && !!home && isMoved(aim.target, home);

	// Play opened mid-hole would otherwise draw the line backwards.
	const located = fix !== null;
	// biome-ignore lint/correctness/useExhaustiveDependencies: on gaining a fix only
	useEffect(() => {
		if (fix && aim && !isMoved(aim.target, aim.home)) aimFrom(fix);
	}, [located]);

	const before = useRef({ holeKey, player });
	// biome-ignore lint/correctness/useExhaustiveDependencies: on a step of the player only
	useEffect(() => {
		const last = before.current;
		before.current = { holeKey, player };
		if (last.holeKey !== holeKey || !last.player || !player) return;
		if (!aim || !anchors) return;
		if (walkedPast(last.player, player, aim.target, anchors.green)) {
			aimFrom(player);
		}
	}, [holeKey, player?.lat, player?.lng]);

	function reset() {
		if (player) aimFrom(player);
	}

	return {
		target: aim?.target ?? null,
		moved,
		setTarget,
		changePin,
		aimFrom,
		reset,
	};
}
