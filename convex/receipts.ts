import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";

/** JSON with object keys sorted, so equal input always compares equal. */
export function canonicalJson(value: unknown): string {
	const sort = (v: unknown): unknown => {
		if (Array.isArray(v)) return v.map(sort);
		if (!v || typeof v !== "object") return v;
		return Object.fromEntries(
			Object.entries(v as Record<string, unknown>)
				.filter(([, field]) => field !== undefined)
				.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
				.map(([key, field]) => [key, sort(field)]),
		);
	};
	return JSON.stringify(sort(value));
}

/**
 * Runs a round write at most once per idempotency key (mcp standard). A
 * retry with the same key and input returns the first result's round without
 * writing again, so it cannot undo a later change; the same key with other
 * input is refused. When that round was deleted since, the retry runs again:
 * a logged round is made anew (the receipt points at it), a correction finds
 * no round and fails.
 */
export async function withRoundReceipt(
	ctx: MutationCtx,
	userId: string,
	operationId: string,
	payload: unknown,
	create: () => Promise<Id<"rounds">>,
): Promise<Id<"rounds">> {
	if (!operationId.trim() || operationId.length > 200) {
		throw new ConvexError({
			code: "invalid",
			message: "The idempotency key must be 1 to 200 characters.",
		});
	}
	const json = canonicalJson(payload);
	const receipt = await ctx.db
		.query("mcpReceipts")
		.withIndex("by_user_and_operation", (q) =>
			q.eq("userId", userId).eq("operationId", operationId),
		)
		.unique();
	if (receipt) {
		if (receipt.payload !== json) {
			throw new ConvexError({
				code: "operationConflict",
				message:
					"This idempotency key was already used for a different write. Use a fresh key for each new write.",
			});
		}
		if (await ctx.db.get(receipt.roundId)) return receipt.roundId;
		const roundId = await create();
		await ctx.db.patch(receipt._id, { roundId });
		return roundId;
	}
	const roundId = await create();
	await ctx.db.insert("mcpReceipts", {
		userId,
		operationId,
		payload: json,
		roundId,
	});
	return roundId;
}

/**
 * Runs a write the phone replays from its outbox at most once (APP-1244),
 * keyed like the MCP receipts above and in the same table. A repeat of a key
 * that already ran with this input runs nothing and answers what the first
 * run answered (kept as JSON in the receipt), so a write sent twice (a lost
 * answer, the Convex client's own resend) counts once and still tells the
 * phone about a conflict it never heard.
 */
export async function runOnce<T>(
	ctx: MutationCtx,
	userId: string,
	operationId: string,
	payload: unknown,
	roundId: Id<"rounds">,
	run: () => Promise<T>,
): Promise<T | undefined> {
	if (!operationId.trim() || operationId.length > 200) {
		throw new ConvexError({
			code: "invalid",
			message: "The idempotency key must be 1 to 200 characters.",
		});
	}
	const json = canonicalJson(payload);
	const receipt = await ctx.db
		.query("mcpReceipts")
		.withIndex("by_user_and_operation", (q) =>
			q.eq("userId", userId).eq("operationId", operationId),
		)
		.unique();
	if (receipt) {
		if (receipt.payload !== json) {
			throw new ConvexError({
				code: "operationConflict",
				message:
					"This idempotency key was already used for a different write. Use a fresh key for each new write.",
			});
		}
		return receipt.result === undefined
			? undefined
			: (JSON.parse(receipt.result) as T);
	}
	const value = await run();
	const result = value === undefined ? undefined : JSON.stringify(value);
	await ctx.db.insert("mcpReceipts", {
		userId,
		operationId,
		payload: json,
		roundId,
		...(result === undefined ? {} : { result }),
	});
	return value;
}
