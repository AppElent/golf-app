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
import { api, type Id } from "../../../convex/api";
import { beforeFinish } from "./before-finish";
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

	/**
	 * Admits `entry` to the outbox and, when it may go live, sends it under
	 * its own `operationId`, its place held. "plain" when there is no outbox
	 * to hold it (a simulated round, tests, a live write the disk refused):
	 * the caller then writes as before. Answered within `HANDOFF_MS`: that
	 * answer, a refusal thrown. Otherwise "queued": the replay or the late
	 * answer settles it.
	 */
	async function dispatch<R extends SendResult>(
		target: Target,
		entry: NewEntry,
		send: (operationId: string) => Promise<R>,
		options?: { queue?: true },
	): Promise<
		| { kind: "plain" }
		| { kind: "queued"; id: string }
		| { kind: "live"; result: R }
	> {
		if (!outbox || target.simulated) return { kind: "plain" };
		const { live, id } = options
			? outbox.admit(entry, options)
			: outbox.admit(entry);
		if (id === null) {
			if (live) return { kind: "plain" };
			throw new Error("Outbox not kept.");
		}
		if (!live) return { kind: "queued", id };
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
			return { kind: "live", result: first.result };
		}
		outbox.release(id);
		// The replay sends it again if this fails; on success this answer
		// settles it, unless the replay's did first.
		void settled.then((outcome) => {
			if (outcome.ok) outbox.settle(id, outcome.result);
		});
		return { kind: "queued", id };
	}

	/**
	 * `id`: the write's own id when it has one (a Watch entry's), so a resend
	 * after a restart stores once. `queue`: into the outbox, never live (a
	 * Watch entry ahead of a finish, APP-2160).
	 */
	async function saveHole(
		target: Target,
		args: SaveHoleArgs,
		{ id, queue }: { id?: string; queue?: true } = {},
	): Promise<WriteResult> {
		const roundId = target._id;
		const sent = await dispatch(
			target,
			{ id, kind: "saveHole", roundId, args },
			(operationId) => saveHoleLive({ roundId, ...args, operationId }),
			queue && { queue },
		);
		if (sent.kind !== "plain") return { queued: sent.kind === "queued" };
		if (outbox && !target.simulated) {
			// The disk refused the hold: sent live all the same, still only
			// over what the sheet read, and a conflict told as from the
			// replay (APP-2146).
			const result = await saveHoleLive({ roundId, ...args });
			refusedLive(result);
			if (result.conflicts.length > 0) {
				outbox.tellConflicts(roundId, result.conflicts);
			}
			return { queued: false };
		}
		// No outbox to tell a conflict: last write wins, as before.
		const scores = args.scores.map(
			({ revision: _read, readOperationId: _readOp, ...score }) => score,
		);
		refusedLive(await saveHoleLive({ roundId, ...args, scores }));
		return { queued: false };
	}

	async function setCurrentHole(
		target: Target,
		holeIndex: number,
		{ id, queue }: { id?: string; queue?: true } = {},
	): Promise<WriteResult> {
		const roundId = target._id;
		const sent = await dispatch(
			target,
			{ id, kind: "setCurrentHole", roundId, args: { holeIndex } },
			(operationId) => setCurrentHoleLive({ roundId, holeIndex, operationId }),
			queue && { queue },
		);
		if (sent.kind !== "plain") return { queued: sent.kind === "queued" };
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
		const sent = await dispatch(
			target,
			{ kind: "mark", roundId, args },
			(operationId) => markOnce({ roundId, ...args, operationId }),
		);
		if (sent.kind === "queued") {
			return { queued: true, shotId: `queued:${sent.id}` };
		}
		if (sent.kind === "live") {
			return { queued: false, shotId: sent.result.shotId ?? null };
		}
		const shotId = await markLive({ roundId, ...shot });
		return { queued: false, shotId };
	}

	/**
	 * A club for a mark `mark` answered as `queued:<id>`. True when the outbox
	 * took it (sent once the mark is stored, or after it if stored already);
	 * a shot id when the disk refused it and the caller sets it live; false
	 * when there is nothing to set it on (not a queued mark, or one lost
	 * unsaved).
	 */
	function setQueuedClub(shotId: string, club: string): true | string | false {
		if (!outbox || !shotId.startsWith("queued:")) return false;
		const picked = outbox.pickClub(shotId.slice("queued:".length), club);
		return picked === "pending" ? true : (picked ?? false);
	}

	async function finish(target: Target): Promise<WriteResult> {
		const roundId = target._id;
		// A Watch score sent before this tap goes first (APP-2160).
		const gate = beforeFinish(roundId);
		if (gate) await gate;
		const sent = await dispatch(
			target,
			{ kind: "finish", roundId, args: {} },
			(operationId) => finishLive({ roundId, operationId }),
		);
		if (sent.kind !== "plain") return { queued: sent.kind === "queued" };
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
