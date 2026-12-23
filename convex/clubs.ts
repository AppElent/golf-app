import { BAG_PRESET_SIZES, bagPreset } from "@fairway/core/club-suggest";
import {
	type PaginationOptions,
	paginationOptsValidator,
	paginationResultValidator,
} from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
	internalMutation,
	type MutationCtx,
	mutation,
	query,
} from "./_generated/server";
import { getOptionalUserId, getUserId } from "./lib";

export const list = query({
	// Installed editors only accept whole metres. New clients opt into
	// precise values so yard entries survive the round trip.
	args: { exact: v.optional(v.boolean()) },
	handler: async (ctx, { exact }) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const clubs = await ctx.db
			.query("clubs")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.collect();
		clubs.sort((a, b) => a.sortOrder - b.sortOrder);
		return exact
			? clubs
			: clubs.map((club) => ({
					...club,
					carryMeters: Math.round(club.carryMeters),
				}));
	},
});

const historyFields = {
	userId: v.string(),
	clubId: v.id("clubs"),
	carryMeters: v.number(),
	totalMeters: v.optional(v.number()),
	source: v.union(v.literal("entered"), v.literal("measured")),
	shots: v.optional(v.number()),
	at: v.optional(v.number()),
	ordinal: v.optional(v.number()),
};

const change = v.object({
	...historyFields,
	_id: v.id("clubDistanceChanges"),
	_creationTime: v.number(),
});
export const history = query({
	args: { clubId: v.id("clubs") },
	returns: v.array(change),
	handler: async (ctx, { clubId }) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId || (await ctx.db.get(clubId))?.userId !== userId) return [];
		return ctx.db
			.query("clubDistanceChanges")
			.withIndex("by_club", (q) => q.eq("clubId", clubId))
			.order("desc")
			.take(3);
	},
});
// An end cursor can span more rows than numItems during reactive pagination.
export function historyLimits(options: PaginationOptions) {
	return {
		...options,
		numItems: Math.min(50, options.numItems),
		maximumRowsRead: 50,
	};
}

export const historyPage = query({
	args: { clubId: v.id("clubs"), paginationOpts: paginationOptsValidator },
	returns: paginationResultValidator(change),
	handler: async (ctx, { clubId, paginationOpts }) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId || (await ctx.db.get(clubId))?.userId !== userId)
			return { page: [], continueCursor: "", isDone: true };
		return ctx.db
			.query("clubDistanceChanges")
			.withIndex("by_club", (q) => q.eq("clubId", clubId))
			.order("desc")
			.paginate(historyLimits(paginationOpts));
	},
});

function validate(carry: number, total?: number, shots?: number) {
	if (
		!Number.isFinite(carry) ||
		carry <= 0 ||
		carry > 400 ||
		(total !== undefined &&
			(!Number.isFinite(total) || total < carry || total > 400)) ||
		(shots !== undefined &&
			(total === undefined || !Number.isSafeInteger(shots) || shots < 1))
	) {
		throw new ConvexError({ code: "invalidClubDistance" });
	}
}

async function record(
	ctx: MutationCtx,
	userId: string,
	clubId: Id<"clubs">,
	carryMeters: number,
	totalMeters?: number,
	shots?: number,
	ordinal = 1,
) {
	await ctx.db.insert("clubDistanceChanges", {
		userId,
		clubId,
		carryMeters,
		totalMeters,
		source: shots === undefined ? "entered" : "measured",
		shots,
		at: Date.now(),
		ordinal,
	});
}

export const create = mutation({
	args: {
		name: v.string(),
		carryMeters: v.number(),
		totalMeters: v.optional(v.number()),
	},
	returns: v.id("clubs"),
	handler: async (ctx, { name, carryMeters, totalMeters }) => {
		const userId = await getUserId(ctx);
		validate(carryMeters, totalMeters);
		const existing = await ctx.db
			.query("clubs")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.collect();
		const sortOrder =
			existing.reduce((max, c) => Math.max(max, c.sortOrder), -1) + 1;
		const clubId = await ctx.db.insert("clubs", {
			totalMeters,
			userId,
			name,
			carryMeters,
			sortOrder,
		});
		await record(ctx, userId, clubId, carryMeters, totalMeters);
		return clubId;
	},
});

/**
 * Add a starter bag from the first run (APP-1247) in one transaction. A club
 * whose name is already in the bag (any case) is skipped; the rest go after
 * the existing clubs, longest first. Returns how many were added.
 */
export const createPreset = mutation({
	args: {
		size: v.union(...BAG_PRESET_SIZES.map((n) => v.literal(n))),
	},
	returns: v.number(),
	handler: async (ctx, { size }) => {
		const userId = await getUserId(ctx);
		const existing = await ctx.db
			.query("clubs")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.collect();
		const names = new Set(existing.map((c) => c.name.trim().toLowerCase()));
		let sortOrder =
			existing.reduce((max, c) => Math.max(max, c.sortOrder), -1) + 1;
		const added = bagPreset(size).filter(
			(club) => !names.has(club.name.toLowerCase()),
		);
		for (const { name, carryMeters } of added) {
			const clubId = await ctx.db.insert("clubs", {
				userId,
				name,
				carryMeters,
				sortOrder: sortOrder++,
			});
			await record(ctx, userId, clubId, carryMeters, undefined);
		}
		return added.length;
	},
});

export const update = mutation({
	args: {
		clubId: v.id("clubs"),
		name: v.optional(v.string()),
		carryMeters: v.optional(v.number()),
		expected: v.optional(
			v.object({
				carryMeters: v.number(),
				totalMeters: v.optional(v.number()),
			}),
		),
		// Omitted by installed clients. Only an explicit null clears the total.
		totalMeters: v.optional(v.union(v.number(), v.null())),
		shots: v.optional(v.number()),
	},
	returns: v.null(),
	handler: async (
		ctx,
		{ clubId, name, carryMeters, totalMeters, shots, expected },
	) => {
		const userId = await getUserId(ctx);
		const club = await ctx.db.get(clubId);
		if (!club || club.userId !== userId) throw new Error("Club not found.");
		if (
			expected &&
			(expected.carryMeters !== club.carryMeters ||
				expected.totalMeters !== club.totalMeters)
		)
			throw new ConvexError({ code: "clubChanged" });
		// A legacy rename echoes the rounded value from list.
		const legacyEcho =
			!expected &&
			totalMeters === undefined &&
			carryMeters === Math.round(club.carryMeters);
		const carry = legacyEcho
			? club.carryMeters
			: (carryMeters ?? club.carryMeters);
		const total =
			totalMeters === undefined
				? club.totalMeters !== undefined && club.totalMeters >= carry
					? club.totalMeters
					: undefined
				: (totalMeters ?? undefined);
		if (carry !== club.carryMeters || total !== club.totalMeters) {
			validate(carry, total, shots);
			// An old editor sends both fields even for an untouched form. Reject an
			// ambiguous echo of an earlier carry instead of overwriting newer data.
			if (
				!expected &&
				totalMeters === undefined &&
				name !== undefined &&
				carryMeters !== undefined
			) {
				const prior = await ctx.db
					.query("clubDistanceChanges")
					.withIndex("by_club_carry", (q) =>
						q
							.eq("clubId", clubId)
							.gte("carryMeters", carryMeters - 0.5)
							.lt("carryMeters", carryMeters + 0.5),
					)
					.first();
				if (prior) throw new ConvexError({ code: "clubChanged" });
			}
			const previous = await ctx.db
				.query("clubDistanceChanges")
				.withIndex("by_club", (q) => q.eq("clubId", clubId))
				.order("desc")
				.first();
			if (!previous)
				await ctx.db.insert("clubDistanceChanges", {
					clubId,
					userId,
					carryMeters: club.carryMeters,
					totalMeters: club.totalMeters,
					source: "entered",
					ordinal: 1,
				});
			await record(
				ctx,
				userId,
				clubId,
				carry,
				total,
				shots,
				(previous?.ordinal ?? 1) + 1,
			);
		}
		await ctx.db.patch(clubId, {
			name: name ?? club.name,
			carryMeters: carry,
			totalMeters: total,
		});
	},
});

export const remove = mutation({
	args: { clubId: v.id("clubs") },
	handler: async (ctx, { clubId }) => {
		const userId = await getUserId(ctx);
		const club = await ctx.db.get(clubId);
		if (!club || club.userId !== userId) throw new Error("Club not found.");
		await ctx.db.delete(clubId);
		await removeHistoryBatch(ctx, clubId);
	},
});

async function removeHistoryBatch(ctx: MutationCtx, clubId: Id<"clubs">) {
	const batch = 200;
	const rows = await ctx.db
		.query("clubDistanceChanges")
		.withIndex("by_club", (q) => q.eq("clubId", clubId))
		.take(batch);
	for (const row of rows) await ctx.db.delete(row._id);
	if (rows.length === batch)
		await ctx.scheduler.runAfter(0, internal.clubs.removeHistory, { clubId });
}
export const removeHistory = internalMutation({
	args: { clubId: v.id("clubs") },
	returns: v.null(),
	handler: async (ctx, { clubId }) => {
		if (!(await ctx.db.get(clubId))) await removeHistoryBatch(ctx, clubId);
	},
});

/** Rewrite sort order from a full ordered id list (owner's clubs only). */
export const reorder = mutation({
	args: { orderedIds: v.array(v.id("clubs")) },
	handler: async (ctx, { orderedIds }) => {
		const userId = await getUserId(ctx);
		await Promise.all(
			orderedIds.map(async (id, i) => {
				const club = await ctx.db.get(id);
				if (!club || club.userId !== userId) throw new Error("Club not found.");
				await ctx.db.patch(id, { sortOrder: i });
			}),
		);
	},
});
