import { isShareToken, shareTokenFromBytes } from "@fairway/core/live-share";
import { playedHoles } from "@fairway/core/round";
import { formatFits } from "@fairway/core/round-formats";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
	internalMutation,
	mutation,
	type QueryCtx,
	query,
} from "./_generated/server";
import { getOptionalUserId, getUserId, isConnectedApp } from "./lib";
import { publicRound } from "./liveShares";
import { findOwnRound, requireActiveRound } from "./rounds";

const roundArgs = { roundId: v.id("rounds") };
const tokenArgs = { token: v.string() };
const lifetime = 5 * 60 * 1000;
function seats(ctx: QueryCtx, id: Id<"rounds">) {
	return ctx.db
		.query("roundSeats")
		.withIndex("by_round", (q) => q.eq("roundId", id))
		.collect();
}
function current(ctx: QueryCtx, id: Id<"rounds">) {
	return ctx.db
		.query("roundInvites")
		.withIndex("by_round", (q) => q.eq("roundId", id).eq("stopped", false))
		.unique();
}
function canAdd(round: Doc<"rounds">) {
	return (
		round.players.length < 4 &&
		round.format !== "scramble" &&
		formatFits(round.format, round.players.length + 1)
	);
}
export const manage = query({
	args: roundArgs,
	handler: async (ctx, { roundId }) => {
		if (await isConnectedApp(ctx)) return null;
		const round = await findOwnRound(ctx, roundId);
		if (!round || round.simulated || round.status !== "active") return null;
		const link = await current(ctx, roundId);
		const requests = (await seats(ctx, roundId))
			.filter((s) => s.pending)
			.map((s) => ({
				id: s._id,
				name: s.name,
				guest: round.players[s.playerIndex].name,
			}));
		return { token: link?.token, requests };
	},
});
export const create = mutation({
	args: roundArgs,
	handler: async (ctx, { roundId }) => {
		const round = await requireActiveRound(ctx, roundId);
		if (round.simulated || (await current(ctx, roundId))) return;
		await ctx.db.insert("roundInvites", {
			roundId,
			token: shareTokenFromBytes(crypto.getRandomValues(new Uint8Array(16))),
			stopped: false,
		});
	},
});
export const stop = mutation({
	args: { ...roundArgs, ...tokenArgs },
	handler: async (ctx, { roundId, token }) => {
		await requireActiveRound(ctx, roundId);
		const link = await current(ctx, roundId);
		if (!link || link.token !== token) return;
		await ctx.db.patch(link._id, { stopped: true });
		for (const s of await seats(ctx, roundId))
			if (s.pending) await ctx.db.delete(s._id);
	},
});
async function lookup(ctx: QueryCtx, token: string, userId: string) {
	if (!isShareToken(token)) return null;
	const link = await ctx.db
		.query("roundInvites")
		.withIndex("by_token", (q) => q.eq("token", token))
		.unique();
	if (!link) return null;
	const round = await ctx.db.get(link.roundId);
	if (!round || round.simulated) return null;
	const roster = await seats(ctx, round._id);
	const mine = roster.find((s) => s.userId === userId);
	// An old link can only resume an already approved participant's view.
	if (link.stopped && (!mine || mine.pending)) return null;
	return { round, roster, mine };
}
export const view = query({
	args: tokenArgs,
	handler: async (ctx, { token }) => {
		if (await isConnectedApp(ctx)) return null;
		const user = await getOptionalUserId(ctx);
		const data = user && (await lookup(ctx, token, user));
		if (!data) return null;
		const { round, roster, mine } = data;
		if (round.status !== "active") return { state: "finished" as const };
		if (round.userId === user) return { state: "owner" as const };
		if (mine?.pending) return { state: "waiting" as const, id: mine._id };
		if (mine)
			return {
				state: "joined" as const,
				index: mine.playerIndex,
				card: await publicRound(ctx, round, true),
			};
		return {
			state: "choose" as const,
			course: (await ctx.db.get(round.courseId))?.name,
			canAdd: canAdd(round),
			players: round.players.map(({ name }, i) => ({
				name,
				index: i,
				taken: i === 0 || roster.some((s) => s.playerIndex === i),
			})),
		};
	},
});
export const join = mutation({
	args: { ...tokenArgs, name: v.string(), index: v.optional(v.number()) },
	handler: async (ctx, { token, name, index }) => {
		const userId = await getUserId(ctx);
		const data = await lookup(ctx, token, userId);
		if (data?.round.status !== "active" || data.round.userId === userId)
			return false;
		const { round, roster, mine } = data;
		if (mine) return true;
		const label = name.trim();
		if (
			!label ||
			label.length > 60 ||
			Array.from(label).some((c) => c.charCodeAt(0) < 32)
		)
			return false;
		// Convex retries competing writes against the same roster read. Never reorder hole scores.
		if (index === undefined) {
			if (!canAdd(round)) return false;
			const scores = await ctx.db
				.query("holeScores")
				.withIndex("by_round", (q) => q.eq("roundId", round._id))
				.collect();
			const beforeJoin = playedHoles(round.holeRefs.length, scores);
			await ctx.db.patch(round._id, {
				players: [
					...round.players,
					{ name: label, playingHandicap: 0, beforeJoin },
				],
			});
		} else if (
			!Number.isInteger(index) ||
			index < 1 ||
			index >= round.players.length ||
			roster.some((s) => s.playerIndex === index)
		)
			return false;
		const id = await ctx.db.insert("roundSeats", {
			roundId: round._id,
			userId,
			name: label,
			playerIndex: index ?? round.players.length,
			pending: index !== undefined,
		});
		if (index !== undefined)
			await ctx.scheduler.runAfter(lifetime, internal.roundInvites.expire, {
				id,
			});
		return true;
	},
});
const request = { id: v.id("roundSeats") };
export const expire = internalMutation({
	args: request,
	handler: async (ctx, { id }) => {
		if ((await ctx.db.get(id))?.pending) await ctx.db.delete(id);
	},
});
export const withdraw = mutation({
	args: request,
	handler: async (ctx, { id }) => {
		const user = await getUserId(ctx);
		const seat = await ctx.db.get(id);
		if (seat?.pending && seat.userId === user) await ctx.db.delete(id);
	},
});
export const decide = mutation({
	args: { ...roundArgs, ...request, approve: v.boolean() },
	handler: async (ctx, { roundId, id, approve }) => {
		const round = await requireActiveRound(ctx, roundId);
		const seat = await ctx.db.get(id);
		if (
			round.simulated ||
			!seat?.pending ||
			seat.roundId !== roundId ||
			seat._creationTime + lifetime <= Date.now() ||
			!(await current(ctx, roundId))
		)
			return false;
		if (approve) await ctx.db.patch(id, { pending: false });
		else await ctx.db.delete(id);
		return true;
	},
});
