import { MAX_UNATTACHED_PHOTOS } from "@fairway/core/course-suggestion";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
	internalMutation,
	internalQuery,
	type MutationCtx,
} from "./_generated/server";

/**
 * Scorecard photos for "Course not listed?" suggestions (APP-2064,
 * designs/catalog/datamodel.md § 3). The phone uploads through the
 * `POST /suggestions/photo` HTTP action (`http.ts`), which checks the caller,
 * the size and the image type and then calls `store`. Every stored file has a
 * `suggestionPhotos` row naming its owner, written in the same transaction.
 * Only maintainers see a photo (Convex dashboard); its owner can download it
 * for their data export. The file goes when the suggestion is handled
 * (`courseCatalog:resolveSuggestion`), when the account is deleted
 * (`userData.ts`), or, if never attached, after a day (`cleanup`).
 */

/** An unattached photo older than this is deleted by `cleanup`. */
export const UNATTACHED_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Store one uploaded photo for `userId`. A retry under the same `uploadKey`
 * returns the photo already stored and stores nothing; a user holding
 * `MAX_UNATTACHED_PHOTOS` unattached photos is refused. Storing in a mutation
 * is transactional: a failure keeps neither the file nor the row.
 */
export const store = internalMutation({
	args: {
		userId: v.string(),
		uploadKey: v.string(),
		bytes: v.bytes(),
		contentType: v.string(),
	},
	returns: v.id("suggestionPhotos"),
	handler: async (ctx, { userId, uploadKey, bytes, contentType }) => {
		const same = await ctx.db
			.query("suggestionPhotos")
			.withIndex("by_user_and_key", (q) =>
				q.eq("userId", userId).eq("uploadKey", uploadKey),
			)
			.first();
		if (same) return same._id;
		// Handled suggestions lose their photo, so a user holds a handful.
		const mine = await ctx.db
			.query("suggestionPhotos")
			.withIndex("by_user_and_key", (q) => q.eq("userId", userId))
			.take(100);
		const unattached = mine.filter((p) => p.suggestionId === undefined);
		if (unattached.length >= MAX_UNATTACHED_PHOTOS) {
			throw new ConvexError({ code: "suggestionLimit" });
		}
		const storageId = await ctx.storage.store(
			new Blob([bytes], { type: contentType }),
		);
		return await ctx.db.insert("suggestionPhotos", {
			userId,
			storageId,
			contentType,
			size: bytes.byteLength,
			uploadKey,
			createdAt: Date.now(),
		});
	},
});

/** The file of `photoId` when `userId` owns it, for the owner-only download. */
export const forDownload = internalQuery({
	args: { userId: v.string(), photoId: v.string() },
	handler: async (ctx, { userId, photoId }) => {
		const id = ctx.db.normalizeId("suggestionPhotos", photoId);
		const photo = id ? await ctx.db.get(id) : null;
		if (!photo || photo.userId !== userId) return null;
		return { storageId: photo.storageId, contentType: photo.contentType };
	},
});

/** Delete a photo's file and its row. */
export async function deletePhoto(
	ctx: MutationCtx,
	photo: Doc<"suggestionPhotos">,
) {
	await ctx.storage.delete(photo.storageId);
	await ctx.db.delete(photo._id);
}

/** Rows `cleanup` reads per run; it reschedules itself for the rest. */
const CLEANUP_PAGE = 100;

/**
 * Daily (`crons.ts`): delete photos never attached to a suggestion within a
 * day (the send failed, or the user left), and photos whose suggestion is no
 * longer open (handled by a dashboard edit instead of `resolveSuggestion`).
 * Walks `by_created` a page at a time and only ever touches files a
 * `suggestionPhotos` row names.
 */
export const cleanup = internalMutation({
	args: { paginationOpts: v.optional(paginationOptsValidator) },
	returns: v.null(),
	handler: async (ctx, { paginationOpts }) => {
		const cutoff = Date.now() - UNATTACHED_TTL_MS;
		const page = await ctx.db
			.query("suggestionPhotos")
			.withIndex("by_created")
			.paginate(paginationOpts ?? { cursor: null, numItems: CLEANUP_PAGE });
		for (const photo of page.page) {
			if (photo.suggestionId === undefined) {
				if (photo.createdAt < cutoff) await deletePhoto(ctx, photo);
				continue;
			}
			const suggestion = await ctx.db.get(photo.suggestionId);
			if (suggestion?.status !== "open") {
				await deletePhoto(ctx, photo);
			}
		}
		if (!page.isDone) {
			await ctx.scheduler.runAfter(0, internal.suggestionPhotos.cleanup, {
				paginationOpts: {
					cursor: page.continueCursor,
					numItems: CLEANUP_PAGE,
				},
			});
		}
		return null;
	},
});
