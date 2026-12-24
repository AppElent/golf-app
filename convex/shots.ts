import type { LatLng } from "@fairway/core/geo";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { getOptionalUserId, getUserId } from "./lib";
import {
	assertHoleOfRound,
	findOwnRound,
	type Refused,
	replayed,
	requireActiveRound,
} from "./rounds";
import { latLng } from "./validators";

/** Shots of one round, in marking order; `null` when the round is gone,
 *  someone else's, or nobody is signed in. */
export const forRound = query({
	args: { roundId: v.id("rounds") },
	handler: async (ctx, { roundId }) => {
		if (!(await findOwnRound(ctx, roundId))) return null;
		const shots = await ctx.db
			.query("shots")
			.withIndex("by_round", (q) => q.eq("roundId", roundId))
			.collect();
		return shots.sort((a, b) => a.markedAt - b.markedAt);
	},
});

/**
 * Every real shot the user has marked (input for learned club distances). In a
 * scramble the next mark can be a teammate's ball, so those say nothing.
 */
export const mine = query({
	args: {},
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const [shots, scrambles] = await Promise.all([
			ctx.db
				.query("shots")
				.withIndex("by_user", (q) => q.eq("userId", userId))
				.filter((q) => q.neq(q.field("simulated"), true))
				.collect(),
			ctx.db
				.query("rounds")
				.withIndex("by_user", (q) => q.eq("userId", userId))
				.filter((q) => q.eq(q.field("format"), "scramble"))
				.collect(),
		]);
		const teamRounds = new Set(scrambles.map((round) => round._id));
		return shots.filter((shot) => !teamRounds.has(shot.roundId));
	},
});

/**
 * The club is the bag's club name, a free string: bounded here by cutting it,
 * never by refusing the shot, so a queued mark is never lost to it. Far above any
 * real club name, so the name still matches the bag.
 */
const MAX_CLUB_LENGTH = 1000;

async function insertShot(
	ctx: MutationCtx,
	round: Doc<"rounds">,
	{
		holeIndex,
		position,
		club,
		markedAt,
	}: { holeIndex: number; position: LatLng; club?: string; markedAt: number },
) {
	assertHoleOfRound(round, holeIndex);
	return await ctx.db.insert("shots", {
		userId: round.userId,
		roundId: round._id,
		holeIndex,
		position,
		club: club?.slice(0, MAX_CLUB_LENGTH),
		markedAt,
		...(round.simulated ? { simulated: true } : {}),
	});
}

/** Mark the ball's position for the next shot on a hole of an active round. */
export const mark = mutation({
	args: {
		roundId: v.id("rounds"),
		holeIndex: v.number(),
		position: latLng,
		club: v.optional(v.string()),
	},
	handler: async (ctx, { roundId, ...shot }) => {
		const round = await requireActiveRound(ctx, roundId);
		return await insertShot(ctx, round, { ...shot, markedAt: Date.now() });
	},
});

/**
 * A mark replayed from the phone's outbox (APP-1244): once per
 * `operationId`, at the time it was marked so it keeps its place among the
 * round's shots, and refused rather than thrown when the round has gone.
 */
export const markQueued = mutation({
	args: {
		roundId: v.id("rounds"),
		holeIndex: v.number(),
		position: latLng,
		club: v.optional(v.string()),
		markedAt: v.number(),
		operationId: v.string(),
	},
	handler: async (
		ctx,
		{ roundId, operationId, ...shot },
	): Promise<{ refused?: Refused; shotId?: Id<"shots"> }> => {
		const { refused, value } = await replayed(
			ctx,
			roundId,
			operationId,
			{ kind: "mark", roundId, ...shot },
			(round) =>
				insertShot(ctx, round, {
					...shot,
					markedAt: Math.min(shot.markedAt, Date.now()),
				}),
		);
		return refused ? { refused } : value ? { shotId: value } : {};
	},
});

/** Change the club of a marked shot (any round, own shots only). */
export const setClub = mutation({
	args: { shotId: v.id("shots"), club: v.optional(v.string()) },
	handler: async (ctx, { shotId, club }) => {
		const userId = await getUserId(ctx);
		const shot = await ctx.db.get(shotId);
		// Deleted since (its round discarded elsewhere): nothing to set. A
		// club replayed from the phone's outbox must not hold up the rest.
		if (!shot) return;
		if (shot.userId !== userId) throw new Error("Shot not found.");
		await ctx.db.patch(shotId, { club: club?.slice(0, MAX_CLUB_LENGTH) });
	},
});
