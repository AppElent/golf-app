import {
	isShareToken,
	playerLabels,
	shareTokenFromBytes,
} from "@fairway/core/live-share";
import { playingOrder } from "@fairway/core/round";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { isConnectedApp } from "./lib";
import { findOwnRound, Refusal, requireOwnRound } from "./rounds";

/**
 * A round's live link (APP-1249). The owner starts it from the round menu or
 * round detail; anyone with the link reads the round's display data through
 * `view`, signed out, with only the token. Stopping it, deleting the round and
 * a token that names nothing all answer the same `null`, so the page cannot
 * tell a guess from a stopped link.
 *
 * `view` returns course, tee, holes, player labels (initials unless the owner
 * turns names on), strokes per hole and, only where the format scores with
 * them (Stableford, net match, skins, sixes, scramble), playing handicaps
 * (0 otherwise): never the owner's
 * id, a handicap index, putts, fairways, greens, notes, shots or any
 * location. Rate limits sit at the Worker edge (`src/lib/live-share`), which
 * sees the visitor's address; a Convex query sees neither the address nor
 * may it write a counter (docs/contracts/app-shell-and-access.md).
 *
 * Owner functions go through `requireOwnRound` (mutations, which refuse
 * connected apps) or `findOwnRound`; connected apps never read a token.
 */

function activeShare(ctx: QueryCtx, roundId: Id<"rounds">) {
	return ctx.db
		.query("roundShares")
		.withIndex("by_round", (q) => q.eq("roundId", roundId))
		.filter((q) => q.eq(q.field("revokedAt"), undefined))
		.first();
}

async function requireShareable(ctx: MutationCtx, roundId: Id<"rounds">) {
	const round = await requireOwnRound(ctx, roundId);
	if (round.simulated) throw new Refusal("A practice round cannot be shared.");
	return round;
}

/** The round's live link as the owner sees it, or null when it is not
 *  shared (or not theirs, or the caller is a connected app). */
export const forRound = query({
	args: { roundId: v.id("rounds") },
	handler: async (ctx, { roundId }) => {
		if (await isConnectedApp(ctx)) return null;
		const round = await findOwnRound(ctx, roundId);
		if (!round) return null;
		const share = await activeShare(ctx, round._id);
		return share ? { token: share.token, showNames: share.showNames } : null;
	},
});

/** Shares the round live: its current link, or a new one with initials. */
export const start = mutation({
	args: { roundId: v.id("rounds") },
	handler: async (ctx, { roundId }) => {
		const round = await requireShareable(ctx, roundId);
		const current = await activeShare(ctx, round._id);
		if (current) return { token: current.token, showNames: current.showNames };
		const token = shareTokenFromBytes(
			crypto.getRandomValues(new Uint8Array(16)),
		);
		await ctx.db.insert("roundShares", {
			roundId: round._id,
			userId: round.userId,
			token,
			showNames: false,
		});
		return { token, showNames: false };
	},
});

/** Names or initials on the live page. `token` is the link the caller
 *  shows, so a stale screen cannot change a newer link. */
export const setShowNames = mutation({
	args: { roundId: v.id("rounds"), token: v.string(), showNames: v.boolean() },
	handler: async (ctx, { roundId, token, showNames }) => {
		const round = await requireOwnRound(ctx, roundId);
		const share = await activeShare(ctx, round._id);
		if (!share || share.token !== token) {
			throw new Refusal("This link is no longer shared.");
		}
		await ctx.db.patch(share._id, { showNames });
	},
});

/** Stops the live link the caller shows: the page then says the round is no
 *  longer shared. A link already stopped, or replaced by a newer one, is
 *  left alone, so a stale screen cannot stop the newer link: `stopped`
 *  says which happened. */
export const stop = mutation({
	args: { roundId: v.id("rounds"), token: v.string() },
	handler: async (ctx, { roundId, token }) => {
		const round = await requireOwnRound(ctx, roundId);
		const share = await activeShare(ctx, round._id);
		if (share?.token !== token) return { stopped: false };
		await ctx.db.patch(share._id, { revokedAt: Date.now() });
		return { stopped: true };
	},
});

/** The round as the live page shows it. */
export async function publicRound(
	ctx: QueryCtx,
	round: Doc<"rounds">,
	showNames: boolean,
) {
	// A gross or stroke round's page needs no handicap, so it shows none.
	const usesHandicaps =
		round.format === "stableford" ||
		(round.format !== "stroke" && round.formatOptions?.scoring !== "gross");
	const [course, tee, holes, scores] = await Promise.all([
		ctx.db.get(round.courseId),
		ctx.db.get(round.teeId),
		ctx.db
			.query("holes")
			.withIndex("by_course", (q) => q.eq("courseId", round.courseId))
			.collect(),
		ctx.db
			.query("holeScores")
			.withIndex("by_round", (q) => q.eq("roundId", round._id))
			.collect(),
	]);
	if (!course || !tee) return null;
	const byRef = new Map(holes.map((h) => [h.ref, h]));
	const labels = playerLabels(
		round.players.map((p) => p.name),
		showNames,
	);
	return {
		courseName: course.name,
		loopLabel: round.loopLabel,
		teeName: tee.name,
		startedAt: round.startedAt,
		format: round.format,
		formatOptions: round.formatOptions,
		teams: round.teams,
		finished: round.status === "finished",
		currentHoleIndex: round.currentHoleIndex ?? 0,
		startHoleIndex: round.startHoleIndex,
		// Inferred here from when each hole was saved: an older round has no
		// start hole, and the page never gets the scores' save times.
		playingOrder: playingOrder(
			round.holeRefs.length,
			scores,
			round.startHoleIndex,
		),
		holes: round.holeRefs.map((ref) => {
			const hole = byRef.get(ref);
			return {
				ref,
				par: hole?.par ?? 0,
				strokeIndex: hole?.strokeIndex ?? 0,
			};
		}),
		players: round.players.map((p, i) => ({
			label: labels[i],
			...(round.format === "skins" && p.beforeJoin
				? { beforeJoin: p.beforeJoin }
				: {}),
			playingHandicap: usesHandicaps ? p.playingHandicap : 0,
		})),
		scores: scores.map((s) => ({
			holeIndex: s.holeIndex,
			playerIndex: s.playerIndex,
			// A pick-up can keep the strokes typed before it; the page shows ×.
			strokes: s.nr ? undefined : s.strokes,
			nr: s.nr,
			// Penalties already count in `strokes`; kept off the page.
		})),
	};
}

export type LiveRound = NonNullable<Awaited<ReturnType<typeof publicRound>>>;

/**
 * The live page's round, signed out, by token alone; null for a token that
 * names no live share: stopped, deleted with its round, or never made.
 */
export const view = query({
	args: { token: v.string() },
	handler: async (ctx, { token }) => {
		if (!isShareToken(token)) return null;
		const share = await ctx.db
			.query("roundShares")
			.withIndex("by_token", (q) => q.eq("token", token))
			.unique();
		if (!share || share.revokedAt !== undefined) return null;
		const round = await ctx.db.get(share.roundId);
		if (!round || round.simulated) return null;
		return publicRound(ctx, round, share.showNames);
	},
});
