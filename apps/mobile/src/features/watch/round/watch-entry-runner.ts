/**
 * Runs the entries the watch sends (APP-1106). The watch sends an entry
 * again until it has an answer; while the phone is offline a Convex mutation
 * neither settles nor fails, so each resend would queue one more. One
 * mutation runs per entry id: a resend while it runs is answered "retry", and
 * the next resend after it settles gets its result.
 *
 * An entry the server can never save is rejected and reported (APP-1200): the
 * watch sends its outbox oldest first, so one entry retried forever would
 * hold up every entry behind it.
 *
 * A "saved" answer carries the phone's context revision once the save
 * resolved (`watch-context-rev.ts`): the watch keeps the entry on top of any
 * context up to that revision, which may have been read before the save.
 *
 * A Finish on the phone first runs `beforeFinish` (APP-2160): an entry the
 * watch sent before it, still running or answered "retry" (the round still
 * loading, a live save that failed), takes its place in the outbox ahead of
 * the Finish, so the Finish never closes the round on it. Its next resend is
 * answered "saved". When one cannot be queued the Finish fails, retryable.
 * An entry the phone never received (the watch out of reach) cannot be
 * ordered: it is refused once the round is finished.
 *
 * The watch keeps one entry per slot (a hole's score, the current hole) and
 * replaces it when the golfer enters again: an entry for a slot supersedes
 * the ones before it, and runs only once the one running for it settled.
 */
import { errorClass } from "@fairway/core/convex-failures";
import type { WatchReply } from "../../../../modules/watch-connectivity";
import type { WatchEntryRejection } from "../../../monitoring/report";
import {
	planWatchEntry,
	readWatchEntry,
	type WatchEntry,
	type WatchEntryPlan,
} from "./watch-entry";

type Active = Parameters<typeof planWatchEntry>[1];
type Save = Extract<WatchEntryPlan, { action: "saveHole" }>["args"];
type Move = Extract<WatchEntryPlan, { action: "setCurrentHole" }>["args"];

export type WatchEntryRunnerDeps = {
	/** The live active round, read at the moment an entry arrives. */
	active: () => Active;
	/** In simulation mode a real round's entries wait, never dropped. */
	simulating: () => boolean;
	/**
	 * `id`: the Watch's entry id, the same on every resend. `queue`: before a
	 * Finish, the write takes its place in the outbox, never sent live.
	 */
	saveHole: (
		args: Save,
		id: string | undefined,
		options?: { queue?: true },
	) => Promise<unknown>;
	setCurrentHole: (
		args: Move,
		id: string | undefined,
		options?: { queue?: true },
	) => Promise<unknown>;
	/** Sentry: an entry rejected because saving it can never succeed. */
	reportRejected: (rejection: WatchEntryRejection) => void;
	/** The context revision clock (`watch-context-rev.ts`). */
	rev: () => number;
};

/** How the phone answers one entry; `rev` comes with "saved". */
export type WatchAnswer = { result: WatchReply; rev?: number };

const SETTLED_KEPT = 100;

/**
 * Server errors in a row after which one entry is rejected: an error that is
 * not a known refusal but never goes away (about five minutes of the watch's
 * 30 s resends).
 */
export const MAX_SERVER_FAILURES = 10;

type Failure =
	/** The server refused the arguments and will refuse them every time. */
	| { kind: "deterministic"; errorClass: string }
	/** The function failed on the server; it may pass next time. */
	| { kind: "server" }
	/** The connection or the client: says nothing about the entry. */
	| { kind: "other" };

/**
 * A thrown `ConvexError` and an argument validation error are refused the
 * same way on every resend. Any other error a function throws reaches the
 * client as `[CONVEX M(…)] [Request ID: …] Server Error`.
 */
export function classifyFailure(error: unknown): Failure {
	if (
		typeof error === "object" &&
		error !== null &&
		(error as { name?: unknown }).name === "ConvexError"
	) {
		return { kind: "deterministic", errorClass: "ConvexError" };
	}
	const text = error instanceof Error ? error.message : String(error);
	const name = errorClass(text);
	if (name === "ArgumentValidationError") {
		return { kind: "deterministic", errorClass: name };
	}
	if (text.startsWith("[CONVEX ") || text.includes("Server Error")) {
		return { kind: "server" };
	}
	return { kind: "other" };
}

export type WatchEntryHandler = {
	(message: Record<string, unknown>): Promise<WatchAnswer>;
	/**
	 * Before `roundId`'s Finish is queued: waits for the entries for it still
	 * running, then queues the ones answered "retry" (see the top).
	 */
	beforeFinish: (roundId: string) => Promise<void>;
};

/**
 * What a runner knows of the entries it answered. Kept by the caller across
 * runners (the bridge remounts on a sign-in round trip): an entry answered
 * "retry" is still queued ahead of a Finish by the next one.
 */
export type WatchRunnerState = {
	/** The entries running, by id, with the round and slot they write. */
	running: Map<
		string,
		{ roundId: string; slot: string; done: Promise<unknown> }
	>;
	settled: Map<string, WatchAnswer>;
	/** Server errors in a row, per entry id. */
	failures: Map<string, number>;
	/** Entries answered "retry", by id: what `beforeFinish` queues. */
	retried: Map<string, Record<string, unknown>>;
};

export function createWatchRunnerState(): WatchRunnerState {
	return {
		running: new Map(),
		settled: new Map(),
		failures: new Map(),
		retried: new Map(),
	};
}

export function createWatchEntryRunner(
	deps: WatchEntryRunnerDeps,
	state: WatchRunnerState = createWatchRunnerState(),
): WatchEntryHandler {
	const { running, settled, failures, retried } = state;

	async function run(
		plan: WatchEntryPlan,
		id?: string,
		options?: { queue?: true },
	): Promise<WatchAnswer> {
		switch (plan.action) {
			case "retry":
				return { result: "retry" };
			case "reject":
				return { result: "rejected" };
			case "stored":
				return saved();
			case "saveHole":
				await deps.saveHole(plan.args, id, options);
				return saved();
			case "setCurrentHole":
				await deps.setCurrentHole(plan.args, id, options);
				return saved();
		}
	}

	/**
	 * Taken once the mutation resolved: Convex resolves it after the query
	 * results that include it, so every context read from here on shows it.
	 * A resend gets this same answer, never a later revision.
	 */
	function saved(): WatchAnswer {
		return { result: "saved", rev: deps.rev() };
	}

	async function handle(
		message: Record<string, unknown>,
		options?: { queue?: true },
	): Promise<WatchAnswer> {
		const id = typeof message.id === "string" ? message.id : null;
		if (id) {
			// Kept after it is read: that reply can be lost too. The limit
			// below evicts it.
			const done = settled.get(id);
			if (done) return done;
			if (running.has(id)) return { result: "retry" };
		}
		const entry = readWatchEntry(message);
		if (id && entry) {
			supersede(id, entry);
			// One write per slot at a time: this one reads what that one stores.
			if ([...running.values()].some((other) => other.slot === slotOf(entry))) {
				note(id, message, "retry");
				return { result: "retry" };
			}
		}
		const plan = planWatchEntry(entry, deps.active(), deps.simulating());
		if (
			plan.action === "retry" ||
			plan.action === "reject" ||
			plan.action === "stored"
		) {
			if (id && entry) note(id, message, plan.action);
			return run(plan);
		}
		let answer: WatchAnswer;
		const attempt = run(plan, id ?? undefined, options).catch(
			(error: unknown): WatchAnswer =>
				// The server ran this entry's write once already, with the row
				// read then (its answer lost): it is saved. No revision: a later
				// phone edit may be in the context already, and it wins.
				id && receiptTaken(error)
					? { result: "saved" }
					: { result: afterFailure(id, entry, plan, error) },
		);
		if (id && entry) {
			running.set(id, {
				roundId: plan.args.roundId,
				slot: slotOf(entry),
				done: attempt,
			});
		}
		try {
			answer = await attempt;
		} finally {
			if (id) running.delete(id);
		}
		if (id) {
			note(id, message, answer.result);
			if (answer.result !== "retry") failures.delete(id);
			// This reply may come after the watch stopped waiting for it: the
			// entry's next resend is answered with it.
			if (answer.result !== "retry") remember(id, answer);
		}
		return answer;
	}

	/** Keeps an entry answered "retry" for `beforeFinish`; drops it otherwise. */
	function note(id: string, message: Record<string, unknown>, result: string) {
		retried.delete(id);
		if (result !== "retry") return;
		retried.set(id, message);
		if (retried.size > SETTLED_KEPT) {
			const oldest = retried.keys().next().value;
			if (oldest !== undefined) retried.delete(oldest);
		}
	}

	/** Drops the entries answered "retry" that `entry` replaced. */
	function supersede(id: string, entry: WatchEntry) {
		const slot = slotOf(entry);
		for (const [other, message] of [...retried]) {
			if (other === id) continue;
			const earlier = readWatchEntry(message);
			if (earlier && slotOf(earlier) === slot) retried.delete(other);
		}
	}

	async function beforeFinish(roundId: string): Promise<void> {
		// A live save running now holds its place already; one that fails
		// lands in `retried`, so it is waited for first.
		await Promise.all(
			[...running.values()]
				.filter((run) => run.roundId === roundId)
				.map((run) => run.done),
		);
		for (const [id, message] of [...retried]) {
			if (message.roundId !== roundId) continue;
			// Resent by the watch meanwhile: its own run settles it.
			await running.get(id)?.done;
			if (!retried.has(id)) continue;
			const answer = await handle(message, { queue: true });
			if (answer.result === "retry") {
				throw new Error("A Watch entry could not be queued.");
			}
		}
	}

	return Object.assign((message: Record<string, unknown>) => handle(message), {
		beforeFinish,
	});

	function afterFailure(
		id: string | null,
		entry: WatchEntry | null,
		plan: Extract<WatchEntryPlan, { action: "saveHole" | "setCurrentHole" }>,
		error: unknown,
	): WatchReply {
		// A refusal (the round finished elsewhere since) shows in the live
		// round by now: the watch shows it as refused, as expected.
		const again = planWatchEntry(entry, deps.active(), deps.simulating());
		if (again.action === "reject") return "rejected";
		const failure = classifyFailure(error);
		const kind = plan.action === "saveHole" ? "score" : "hole";
		const reject = (reason: string): WatchReply => {
			deps.reportRejected({ kind, roundId: plan.args.roundId, reason });
			return "rejected";
		};
		if (failure.kind === "deterministic") return reject(failure.errorClass);
		if (!id) return "retry";
		if (failure.kind === "other") {
			// Not the server's answer: the run of server errors is broken.
			failures.delete(id);
			return "retry";
		}
		const count = (failures.get(id) ?? 0) + 1;
		failures.set(id, count);
		if (count < MAX_SERVER_FAILURES) return "retry";
		return reject("repeated");
	}

	function remember(id: string, answer: WatchAnswer) {
		settled.set(id, answer);
		// Entries answered in time are never sent again; keep only the latest.
		if (settled.size > SETTLED_KEPT) {
			const oldest = settled.keys().next().value;
			if (oldest !== undefined) settled.delete(oldest);
		}
	}
}

/** The server's answer to a write id used before with other arguments. */
function receiptTaken(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		(error as { name?: unknown }).name === "ConvexError" &&
		(error as { data?: { code?: unknown } }).data?.code === "operationConflict"
	);
}

/** What an entry writes: the watch keeps one entry per slot. */
function slotOf(entry: WatchEntry): string {
	return entry.kind === "score"
		? `${entry.roundId}:score:${entry.holeIndex}`
		: `${entry.roundId}:hole`;
}
