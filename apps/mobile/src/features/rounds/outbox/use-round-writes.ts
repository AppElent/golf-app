/**
 * The round writes that work without signal (APP-1244): saving a hole,
 * moving to a hole, marking a shot and finishing. Each one is sent live when
 * Convex is connected and nothing older is waiting, and queued in the outbox
 * otherwise, so the order on the server is the order of the taps.
 *
 * A live write carries an `operationId` (a hole save also the revisions it
 * read) and takes its place in the outbox before it is sent, held: the
 * replay waits behind it and the screens don't count it. Answered, it leaves
 * the outbox. With no answer after `HANDOFF_MS` (signal fading, the socket
 * not yet known to be down, which Convex can take a minute to notice) the
 * hold goes and the screen moves on: the Convex client's own resend and the
 * outbox's replay then send the same write, stored once. Whichever answer
 * arrives first is the one the user hears.
 *
 * A simulated round always writes live: it is never on a course.
 */
import { useMutation } from "convex/react";
import * as Crypto from "expo-crypto";
import { api, type Id } from "../../../convex/api";
import { type NewEntry, useOptionalOutbox } from "./outbox-context";
import { type MarkArgs, operationId, type SaveHoleArgs } from "./outbox-model";
import type { SendResult } from "./outbox-replay";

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
	const markOnce = useMutation(api.shots.markQueued);
	const finishLive = useMutation(api.rounds.finish);

	const queues = (target: Target) =>
		!!outbox && !target.simulated && outbox.queueing;

	/** Queued now: null when the outbox did not keep it (the user was told). */
	function enqueue(entry: NewEntry) {
		if (!outbox) return null;
		const id = outbox.enqueue(entry);
		if (id === null) throw new Error("Outbox not kept.");
		return id;
	}

	/**
	 * Sends `entry` live under its own `operationId`, its place held in the
	 * outbox. Null when there is no outbox to hold it (the caller then writes
	 * as before). Answered within `HANDOFF_MS`: that answer, a refusal
	 * thrown. Otherwise "queued": the replay or the late answer settles it.
	 */
	async function handOff<R extends SendResult>(
		entry: NewEntry & { id: string },
		send: (operationId: string) => Promise<R>,
	): Promise<R | "queued" | null> {
		if (!outbox) return null;
		const id = outbox.enqueue({ ...entry, held: true });
		if (id === null) return null;
		const request = send(operationId({ id }));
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
			// Live: an error or refusal shows where the golfer tapped; a
			// conflict is told as from the replay.
			outbox.settle(id, first.ok && !first.result.refused ? first.result : {});
			if (!first.ok) throw first.error;
			refusedLive(first.result);
			return first.result;
		}
		outbox.update(id, ({ held: _held, ...rest }) => rest);
		// The replay sends it again if this fails; on success this answer
		// settles it, unless the replay's did first.
		void settled.then((outcome) => {
			if (outcome.ok) outbox.settle(id, outcome.result);
		});
		return "queued";
	}

	/**
	 * `id`: the write's own id when it has one (a Watch entry's), so a resend
	 * after a restart stores once.
	 */
	async function saveHole(
		target: Target,
		args: SaveHoleArgs,
		{ id }: { id?: string } = {},
	): Promise<WriteResult> {
		const roundId = target._id;
		if (queues(target)) {
			enqueue({ id, kind: "saveHole", roundId, args });
			return { queued: true };
		}
		if (!target.simulated) {
			const sent = await handOff(
				{ id: id ?? Crypto.randomUUID(), kind: "saveHole", roundId, args },
				(operationId) => saveHoleLive({ roundId, ...args, operationId }),
			);
			if (sent !== null) return { queued: sent === "queued" };
		}
		// No replay here, so no revision: last write wins, as before.
		const scores = args.scores.map(({ revision: _read, ...score }) => score);
		refusedLive(await saveHoleLive({ roundId, ...args, scores }));
		return { queued: false };
	}

	async function setCurrentHole(
		target: Target,
		holeIndex: number,
		{ id }: { id?: string } = {},
	): Promise<WriteResult> {
		const roundId = target._id;
		const args = { holeIndex };
		if (queues(target)) {
			enqueue({ id, kind: "setCurrentHole", roundId, args });
			return { queued: true };
		}
		if (!target.simulated) {
			const sent = await handOff(
				{
					id: id ?? Crypto.randomUUID(),
					kind: "setCurrentHole",
					roundId,
					args,
				},
				(operationId) =>
					setCurrentHoleLive({ roundId, holeIndex, operationId }),
			);
			if (sent !== null) return { queued: sent === "queued" };
		}
		await setCurrentHoleLive({ roundId, holeIndex });
		return { queued: false };
	}

	/** The shot's id, or a queued id `pickClub` can still change. */
	async function mark(
		target: Target,
		shot: Omit<MarkArgs, "markedAt">,
	): Promise<{ queued: boolean; shotId: string | null }> {
		const roundId = target._id;
		const args = { ...shot, markedAt: Date.now() };
		if (queues(target)) {
			const id = enqueue({ kind: "mark", roundId, args });
			return { queued: true, shotId: id === null ? null : `queued:${id}` };
		}
		if (!target.simulated) {
			const id = Crypto.randomUUID();
			const sent = await handOff(
				{ id, kind: "mark", roundId, args },
				(operationId) => markOnce({ roundId, ...args, operationId }),
			);
			if (sent === "queued") return { queued: true, shotId: `queued:${id}` };
			if (sent !== null) return { queued: false, shotId: sent.shotId ?? null };
		}
		const shotId = await markLive({ roundId, ...shot });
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
		const roundId = target._id;
		if (queues(target)) {
			enqueue({ kind: "finish", roundId, args: {} });
			return { queued: true };
		}
		if (!target.simulated) {
			const sent = await handOff(
				{ id: Crypto.randomUUID(), kind: "finish", roundId, args: {} },
				(operationId) => finishLive({ roundId, operationId }),
			);
			if (sent !== null) return { queued: sent === "queued" };
		}
		await finishLive({ roundId });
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
