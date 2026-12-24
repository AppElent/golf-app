/**
 * Sends the outbox to the server, oldest first, one write at a time
 * (APP-1244). Pure apart from its deps, so the rules are tested here:
 *
 * - stored: the entry goes;
 * - a conflict (a result stored elsewhere since): the entry goes and the
 *   user hears which hole kept the server's value; later queued saves of
 *   those rows go too (`afterConflict`), as they read this write's revision;
 * - refused (its round deleted or finished since): the entry goes and the
 *   user hears it, except a finish of a round that is finished already;
 * - an error the server gives every time: the entry goes and is reported,
 *   as the Watch runner does (APP-1200), so it cannot hold up the rest;
 * - anything else (no connection, a passing fault): stop and try again on
 *   the next connect, the entry kept. After `MAX_SERVER_FAILURES` server
 *   faults in a row the entry goes too;
 * - a held entry (its live request still out): wait; its place holds the
 *   order, and whichever of the two settles it first reports the outcome.
 */
import {
	classifyFailure,
	MAX_SERVER_FAILURES,
} from "../../watch/round/watch-entry-runner";
import { afterConflict, type OutboxEntry } from "./outbox-model";

export type SendResult = {
	conflicts?: ReadonlyArray<{ holeIndex: number; playerIndex: number }>;
	refused?: "gone" | "finished";
	/** A stored mark's shot. */
	shotId?: string;
};

export type ReplayDeps = {
	/** The outbox as it is now; read again after every write. */
	entries: () => readonly OutboxEntry[];
	send: (entry: OutboxEntry) => Promise<SendResult>;
	/**
	 * Removes the entry and applies `changes` in one write. True when the
	 * entry was still there: then this replay reports it. `result`: what the
	 * server answered, when it stored it.
	 */
	settle: (
		id: string,
		changes?: ReadonlyMap<string, OutboxEntry | null>,
		result?: SendResult,
	) => boolean;
	onConflict: (
		entry: OutboxEntry,
		conflicts: NonNullable<SendResult["conflicts"]>,
	) => void;
	onRefused: (entry: OutboxEntry, refused: "gone" | "finished") => void;
	onRejected: (entry: OutboxEntry, error: unknown) => void;
	/** Server faults per entry id, kept across runs by the caller. */
	failures: Map<string, number>;
};

export async function replayOutbox(
	deps: ReplayDeps,
): Promise<"drained" | "stopped" | "held"> {
	for (;;) {
		const entry = deps.entries()[0];
		if (!entry) return "drained";
		if (entry.held) return "held";
		let result: SendResult;
		try {
			result = await deps.send(entry);
		} catch (error) {
			const failure = classifyFailure(error);
			const faults =
				failure.kind === "server" ? (deps.failures.get(entry.id) ?? 0) + 1 : 0;
			if (failure.kind === "deterministic" || faults >= MAX_SERVER_FAILURES) {
				deps.failures.delete(entry.id);
				if (deps.settle(entry.id)) deps.onRejected(entry, error);
				continue;
			}
			if (failure.kind === "server") deps.failures.set(entry.id, faults);
			return "stopped";
		}
		deps.failures.delete(entry.id);
		// Gone already: its live request settled it and told the user.
		if (
			!deps.settle(
				entry.id,
				outcomeChanges(deps.entries(), entry, result),
				result,
			)
		) {
			continue;
		}
		reportOutcome(deps, entry, result);
	}
}

/** What a stored write's outcome changes behind it in the outbox. */
export function outcomeChanges(
	entries: readonly OutboxEntry[],
	entry: OutboxEntry,
	{ refused, conflicts }: SendResult,
): Map<string, OutboxEntry | null> {
	return !refused && conflicts && conflicts.length > 0
		? afterConflict(entries, entry, conflicts)
		: new Map();
}

/** What the user hears about a stored write. */
export function reportOutcome(
	deps: Pick<ReplayDeps, "onConflict" | "onRefused">,
	entry: OutboxEntry,
	{ refused, conflicts }: SendResult,
) {
	if (refused) {
		if (!(entry.kind === "finish" && refused === "finished")) {
			deps.onRefused(entry, refused);
		}
	} else if (conflicts && conflicts.length > 0) {
		deps.onConflict(entry, conflicts);
	}
}
