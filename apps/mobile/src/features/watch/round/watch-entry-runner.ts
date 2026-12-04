/**
 * Runs the entries the watch sends (APP-1106). The watch sends an entry
 * again until it has an answer; while the phone is offline a Convex mutation
 * neither settles nor fails, so each resend would queue one more. One
 * mutation runs per entry id: a resend while it runs is answered "retry", and
 * the next resend after it settles gets its result.
 */
import type { WatchReply } from "../../../../modules/watch-connectivity";
import {
	planWatchEntry,
	readWatchEntry,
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
	saveHole: (args: Save) => Promise<unknown>;
	setCurrentHole: (args: Move) => Promise<unknown>;
};

const SETTLED_KEPT = 100;

export function createWatchEntryRunner(deps: WatchEntryRunnerDeps) {
	const running = new Set<string>();
	const settled = new Map<string, WatchReply>();

	async function run(plan: WatchEntryPlan): Promise<WatchReply> {
		switch (plan.action) {
			case "retry":
				return "retry";
			case "reject":
				return "rejected";
			case "saveHole":
				await deps.saveHole(plan.args);
				return "saved";
			case "setCurrentHole":
				await deps.setCurrentHole(plan.args);
				return "saved";
		}
	}

	return async function handle(
		message: Record<string, unknown>,
	): Promise<WatchReply> {
		const id = typeof message.id === "string" ? message.id : null;
		if (id) {
			// Kept after it is read: that reply can be lost too. The limit
			// below evicts it.
			const done = settled.get(id);
			if (done) return done;
			if (running.has(id)) return "retry";
		}
		const entry = readWatchEntry(message);
		const plan = planWatchEntry(entry, deps.active(), deps.simulating());
		if (plan.action === "retry" || plan.action === "reject") {
			return run(plan);
		}
		if (id) running.add(id);
		let reply: WatchReply;
		try {
			reply = await run(plan);
		} catch {
			// A refusal (the round finished elsewhere since) shows in the live
			// round by now; anything else is kept and sent again.
			const again = planWatchEntry(entry, deps.active(), deps.simulating());
			reply = again.action === "reject" ? "rejected" : "retry";
		}
		if (id) {
			running.delete(id);
			// This reply may come after the watch stopped waiting for it: the
			// entry's next resend is answered with it.
			if (reply !== "retry") remember(id, reply);
		}
		return reply;
	};

	function remember(id: string, reply: WatchReply) {
		settled.set(id, reply);
		// Entries answered in time are never sent again; keep only the latest.
		if (settled.size > SETTLED_KEPT) {
			const oldest = settled.keys().next().value;
			if (oldest !== undefined) settled.delete(oldest);
		}
	}
}
