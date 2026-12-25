import type { LatLng } from "@fairway/core/geo";
import { useMutation } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { haptics } from "../../../feedback/haptics";
import { useI18n } from "../../../i18n";
import { useToast } from "../../../ui/toast";
import { traceShot } from "../../location/trace/trace-recorder";
import { useOptionalOutbox } from "../../rounds/outbox/outbox-context";
import { withQueuedShots } from "../../rounds/outbox/outbox-model";
import { useRoundWrites } from "../../rounds/outbox/use-round-writes";
import { useHoleState } from "./use-hole-state";

/**
 * Marking saves the ball's position (server ack = saved) and then asks for the
 * club, which is what learns club distances. Without signal the mark and
 * its club wait in the outbox and show at once (APP-1244).
 */
export function useShotMarking({
	roundId,
	simulated,
	holeIndex,
	holeKey,
	fix,
	onMarked,
}: {
	roundId: Id<"rounds">;
	/** A simulated round always writes live (APP-1244). */
	simulated: boolean;
	holeIndex: number;
	holeKey: string;
	fix: LatLng | null;
	onMarked: (position: LatLng) => void;
}) {
	const { t } = useI18n();
	const toast = useToast();
	const writes = useRoundWrites();
	const setShotClub = useMutation(api.shots.setClub);
	const outbox = useOptionalOutbox();
	const storedShots = useQuery(api.shots.forRound, { roundId });
	const allShots = useMemo(
		() =>
			outbox
				? withQueuedShots(storedShots, outbox.entries, roundId)
				: storedShots,
		[storedShots, outbox, roundId],
	);
	const holeShots = useMemo(
		() =>
			(allShots ?? [])
				.filter((shot) => shot.holeIndex === holeIndex)
				.map((shot) => shot.position),
		[allShots, holeIndex],
	);
	// A stored shot's id, or `queued:<entry>` for a mark still in the outbox.
	const [pendingShot, setPendingShot] = useHoleState<string | null>(
		holeKey,
		() => null,
	);
	const [marking, setMarking] = useState(false);
	const holeInPlay = useRef(holeKey);
	useEffect(() => {
		holeInPlay.current = holeKey;
	}, [holeKey]);

	/** True if the shot was saved and play is still on its hole. */
	async function onMarkShot() {
		if (!fix) {
			toast.error(t.play.markNeedsGps);
			return false;
		}
		setMarking(true);
		const traced = traceShot(fix, holeIndex);
		try {
			const { shotId } = await writes.mark(
				{ _id: roundId, simulated },
				{ holeIndex, position: fix },
			);
			haptics.saveConfirmed();
			traced?.();
			setPendingShot(shotId);
			// A slow ack can land after play moved on: this aim was for the old hole.
			const stillOnHole = holeInPlay.current === holeKey;
			if (stillOnHole) onMarked(fix);
			return stillOnHole;
		} catch {
			toast.error(t.play.markError);
			return false;
		} finally {
			setMarking(false);
		}
	}

	function pickClub(club: string | undefined) {
		const shotId = pendingShot;
		setPendingShot(null);
		if (!shotId || club === undefined) return;
		haptics.selectionChanged();
		const queued = writes.setQueuedClub(shotId, club);
		if (queued === true) return;
		// A queued mark lost unsaved has no shot to take the club.
		if (queued === false && shotId.startsWith("queued:")) return;
		const stored = queued === false ? shotId : queued;
		setShotClub({ shotId: stored as Id<"shots">, club }).catch(() =>
			toast.error(t.play.markError),
		);
	}

	return { holeShots, pendingShot, marking, onMarkShot, pickClub };
}
