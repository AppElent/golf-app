/**
 * Writes that must reach the outbox before a round's finish (APP-2160).
 * Fairway Watch registers here: an entry it sent before the golfer tapped
 * Finish on the phone, not yet queued, is queued first, so the finish never
 * closes the round on it. Kept apart from the watch so the round writes need
 * nothing of it.
 */

type Gate = (roundId: string) => Promise<void>;

const gates = new Set<Gate>();

/**
 * The longest a finish waits for the gates: a live write hands over to the
 * outbox within `HANDOFF_MS`, so this is only a guard against one that
 * never settles.
 */
export const BEFORE_FINISH_MS = 6000;

/** Adds `gate`; returns its removal. */
export function addBeforeFinish(gate: Gate): () => void {
	gates.add(gate);
	return () => {
		gates.delete(gate);
	};
}

/**
 * Runs every gate for `roundId`; a gate that fails or hangs never stops the
 * finish. Undefined with no gate: the finish then goes on in the same tick.
 */
export function beforeFinish(roundId: string): Promise<void> | undefined {
	if (gates.size === 0) return undefined;
	return runGates(roundId);
}

async function runGates(roundId: string): Promise<void> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<void>((resolve) => {
		timer = setTimeout(resolve, BEFORE_FINISH_MS);
	});
	const all = Promise.all(
		[...gates].map((gate) => gate(roundId).catch(() => undefined)),
	);
	await Promise.race([all, timeout]).finally(() => clearTimeout(timer));
}
