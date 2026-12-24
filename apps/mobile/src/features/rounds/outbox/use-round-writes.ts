/**
 * The round writes that work without signal (APP-1244): saving a hole,
 * moving to a hole, marking a shot and finishing. Each one is sent live when
 * Convex is connected and nothing older is waiting, and queued in the outbox
 * otherwise, so the order on the server is the order of the taps.
 *
 * A live hole save carries an `operationId`. When it has no answer after
 * `HANDOFF_MS` (signal fading, the socket not yet known to be down), it is
 * queued under that same id and the sheet closes: the Convex client's own
 * resend and the outbox's replay then store it once.
 *
 * A simulated round always writes live: it is never on a course.
 */
import { useMutation } from "convex/react";
import * as Crypto from "expo-crypto";
import { api, type Id } from "../../../convex/api";
import { useOptionalOutbox } from "./outbox-context";
import { type MarkArgs, operationId, type SaveHoleArgs } from "./outbox-model";

export const HANDOFF_MS = 4000;

/** The round written to: its document, or as much of it as a write needs. */
type Target = { _id: Id<"rounds">; simulated?: boolean };

/** A live write to a round that finished or went away meanwhile. */
function refusedLive(result: { refused?: string } | null | undefined) {
	if (result?.refused) throw new Error("Round is not active.");
}

/** How a write went: on the server, or in the outbox. */
export type WriteResult = { queued: boolean };

export function useRoundWrites() {
	const outbox = useOptionalOutbox();
	const saveHoleLive = useMutation(api.rounds.saveHole);
	const setCurrentHoleLive = useMutation(api.rounds.setCurrentHole);
	const markLive = useMutation(api.shots.mark);
	const finishLive = useMutation(api.rounds.finish);

	const queues = (target: Target) =>
		!!outbox && !target.simulated && outbox.queueing;

	async function saveHole(
		target: Target,
		args: SaveHoleArgs,
	): Promise<WriteResult> {
		if (queues(target) && outbox) {
			const id = outbox.enqueue({
				kind: "saveHole",
				roundId: target._id,
				args,
			});
			if (id === null) throw new Error("Outbox full.");
			return { queued: true };
		}
		// Live: last write wins, as before; the revision is for replays only.
		const live: SaveHoleArgs = {
			...args,
			scores: args.scores.map(({ revision: _read, ...score }) => score),
		};
		if (!outbox || target.simulated) {
			await saveHoleLive({ roundId: target._id, ...live });
			return { queued: false };
		}
		const id = Crypto.randomUUID();
		const request = saveHoleLive({
			roundId: target._id,
			...live,
			operationId: operationId({ id }),
		});
		// Settled either way, so a late failure is never an unhandled rejection.
		const settled = request.then(
			(result) => ({ ok: true as const, result }),
			(error: unknown) => ({ ok: false as const, error }),
		);
		let timer: ReturnType<typeof setTimeout> | undefined;
		const timeout = new Promise<"slow">((resolve) => {
			timer = setTimeout(() => resolve("slow"), HANDOFF_MS);
		});
		const first = await Promise.race([settled, timeout]).finally(() =>
			clearTimeout(timer),
		);
		if (first !== "slow") {
			if (!first.ok) throw first.error;
			refusedLive(first.result);
			return { queued: false };
		}
		const handedOff =
			outbox.enqueue({
				id,
				kind: "saveHole",
				roundId: target._id,
				args: live,
			}) !== null;
		if (!handedOff) {
			refusedLive(await request);
			return { queued: false };
		}
		// Whichever lands first stores it; the other finds the receipt.
		// On failure the replay sends it again and reports what it gets.
		void settled.then((outcome) => {
			if (outcome.ok) outbox.remove(id);
		});
		return { queued: true };
	}

	async function setCurrentHole(target: Target, holeIndex: number) {
		if (queues(target) && outbox) {
			outbox.enqueue({
				kind: "setCurrentHole",
				roundId: target._id,
				args: { holeIndex },
			});
			return { queued: true };
		}
		await setCurrentHoleLive({ roundId: target._id, holeIndex });
		return { queued: false };
	}

	/** The shot's id, or a queued id `pickClub` can still change. */
	async function mark(
		target: Target,
		args: Omit<MarkArgs, "markedAt">,
	): Promise<{ queued: boolean; shotId: string | null }> {
		if (queues(target) && outbox) {
			const id = outbox.enqueue({
				kind: "mark",
				roundId: target._id,
				args: { ...args, markedAt: Date.now() },
			});
			return { queued: true, shotId: id === null ? null : `queued:${id}` };
		}
		const shotId = await markLive({ roundId: target._id, ...args });
		return { queued: false, shotId };
	}

	/** True when it changed a queued mark (it never reached the server). */
	function setQueuedClub(shotId: string, club: string): boolean {
		if (!outbox || !shotId.startsWith("queued:")) return false;
		const id = shotId.slice("queued:".length);
		outbox.update(id, (entry) =>
			entry.kind === "mark"
				? { ...entry, args: { ...entry.args, club } }
				: entry,
		);
		return true;
	}

	async function finish(target: Target): Promise<WriteResult> {
		if (queues(target) && outbox) {
			const id = outbox.enqueue({
				kind: "finish",
				roundId: target._id,
				args: {},
			});
			if (id === null) throw new Error("Outbox full.");
			return { queued: true };
		}
		await finishLive({ roundId: target._id });
		return { queued: false };
	}

	return {
		/** A write now would queue: show the offline hint. */
		queueing: !!outbox?.queueing,
		saveHole,
		setCurrentHole,
		mark,
		setQueuedClub,
		finish,
	};
}
