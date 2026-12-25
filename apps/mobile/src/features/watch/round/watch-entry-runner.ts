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
	/** `id`: the Watch's entry id, the same on every resend. */
	saveHole: (args: Save, id: string | undefined) => Promise<unknown>;
	setCurrentHole: (args: Move, id: string | undefined) => Promise<unknown>;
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

export function createWatchEntryRunner(deps: WatchEntryRunnerDeps) {
	const running = new Set<string>();
	const settled = new Map<string, WatchAnswer>();
	/** Server errors in a row, per entry id. */
	const failures = new Map<string, number>();

	async function run(plan: WatchEntryPlan, id?: string): Promise<WatchAnswer> {
		switch (plan.action) {
			case "retry":
				return { result: "retry" };
			case "reject":
				return { result: "rejected" };
			case "saveHole":
				await deps.saveHole(plan.args, id);
				return saved();
			case "setCurrentHole":
				await deps.setCurrentHole(plan.args, id);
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

	return async function handle(
		message: Record<string, unknown>,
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
		const plan = planWatchEntry(entry, deps.active(), deps.simulating());
		if (plan.action === "retry" || plan.action === "reject") {
			return run(plan);
		}
		if (id) running.add(id);
		let answer: WatchAnswer;
		try {
			answer = await run(plan, id ?? undefined);
		} catch (error) {
			answer = { result: afterFailure(id, entry, plan, error) };
		}
		if (id) {
			running.delete(id);
			if (answer.result !== "retry") failures.delete(id);
			// This reply may come after the watch stopped waiting for it: the
			// entry's next resend is answered with it.
			if (answer.result !== "retry") remember(id, answer);
		}
		return answer;
	};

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
