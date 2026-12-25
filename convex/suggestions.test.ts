// @vitest-environment edge-runtime
/// <reference types="vite/client" />
/**
 * "Course not listed?" (APP-2064): the photo upload and download HTTP
 * actions, `courses.suggestMissing`, and the photo's lifecycle (handled,
 * stale, account deleted, exported).
 */

import {
	attachSuggestionPhotos,
	collectExport,
} from "@fairway/core/data-export";
import { ConvexError } from "convex/values";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { UNATTACHED_TTL_MS } from "./suggestionPhotos";

const modules = import.meta.glob([
	"./**/*.ts",
	"./_generated/*.js",
	"!./**/*.d.ts",
	"!./**/*.test.ts",
]);

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);
const PIN = { lat: 51.63, lng: 4.87 };

function setup() {
	const t = convexTest(schema, modules);
	return {
		t,
		alice: t.withIdentity({ subject: "user_alice" }),
		bob: t.withIdentity({ subject: "user_bob" }),
	};
}
type Who = ReturnType<typeof setup>["alice"];

function post(
	who: Who | ReturnType<typeof setup>["t"],
	key: string,
	body: BodyInit = JPEG,
) {
	return who.fetch(`/suggestions/photo?key=${key}`, {
		method: "POST",
		headers: { "Content-Type": "image/jpeg" },
		body,
	});
}

async function upload(who: Who, key: string) {
	const response = await post(who, key);
	expect(response.status).toBe(200);
	return ((await response.json()) as { photoId: Id<"suggestionPhotos"> })
		.photoId;
}

function code(error: unknown) {
	return error instanceof ConvexError
		? (error.data as { code: string }).code
		: String(error);
}

async function refusal(promise: Promise<unknown>) {
	try {
		await promise;
	} catch (error) {
		return code(error);
	}
	throw new Error("expected a refusal");
}

async function fileExists(
	t: ReturnType<typeof setup>["t"],
	photoId: Id<"suggestionPhotos">,
	storageId?: Id<"_storage">,
) {
	return await t.run(async (ctx) => {
		const id = storageId ?? (await ctx.db.get(photoId))?.storageId;
		return id ? (await ctx.storage.get(id)) !== null : false;
	});
}

describe("suggestion photo upload", () => {
	it("stores a JPEG for its owner, once per upload key", async () => {
		const { t, alice } = setup();
		const first = await upload(alice, "key-0001");
		expect(await upload(alice, "key-0001")).toBe(first);
		const rows = await t.run((ctx) =>
			ctx.db.query("suggestionPhotos").collect(),
		);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			userId: "user_alice",
			contentType: "image/jpeg",
			size: JPEG.byteLength,
			uploadKey: "key-0001",
		});
		expect(await fileExists(t, first)).toBe(true);
	});

	it("refuses no token, a bad key, a non-image and anything over 3 MB", async () => {
		const { t, alice } = setup();
		expect((await post(t, "key-0001")).status).toBe(401);
		expect((await post(alice, "x")).status).toBe(400);
		const text = await post(alice, "key-0002", "not an image");
		expect(text.status).toBe(415);
		expect(await text.json()).toEqual({ code: "suggestionPhoto" });
		const big = new Uint8Array(3 * 1024 * 1024 + 1);
		big.set(JPEG);
		expect((await post(alice, "key-0003", big)).status).toBe(413);
		expect(
			await t.run((ctx) => ctx.db.query("suggestionPhotos").collect()),
		).toEqual([]);
	});

	it("refuses a sixth unattached photo", async () => {
		const { alice } = setup();
		for (let i = 0; i < 5; i++) await upload(alice, `key-000${i}`);
		const sixth = await post(alice, "key-0009");
		expect(sixth.status).toBe(409);
		expect(await sixth.json()).toEqual({ code: "suggestionLimit" });
	});
});

describe("suggestion photo download", () => {
	it("serves the photo to its owner only", async () => {
		const { t, alice, bob } = setup();
		const photoId = await upload(alice, "key-0001");
		const own = await alice.fetch(`/suggestions/photo/${photoId}`);
		expect(own.status).toBe(200);
		expect(own.headers.get("Content-Type")).toBe("image/jpeg");
		expect(own.headers.get("Access-Control-Allow-Origin")).toBe("*");
		expect(new Uint8Array(await own.arrayBuffer())).toEqual(JPEG);
		expect((await bob.fetch(`/suggestions/photo/${photoId}`)).status).toBe(404);
		expect((await t.fetch(`/suggestions/photo/${photoId}`)).status).toBe(401);
		expect((await alice.fetch("/suggestions/photo/nonsense")).status).toBe(404);
		const preflight = await t.fetch(`/suggestions/photo/${photoId}`, {
			method: "OPTIONS",
		});
		expect(preflight.status).toBe(204);
		expect(preflight.headers.get("Access-Control-Allow-Headers")).toBe(
			"Authorization",
		);
	});
});

describe("courses.suggestMissing", () => {
	it("files a missing-course suggestion and attaches the photo", async () => {
		const { t, alice } = setup();
		const photoId = await upload(alice, "key-0001");
		const id = await alice.mutation(api.courses.suggestMissing, {
			club: "  GC De Haar  ",
			location: PIN,
			photoId,
			submissionKey: "draft-0001",
		});
		const { suggestion, photo } = await t.run(async (ctx) => ({
			suggestion: await ctx.db.get(id),
			photo: await ctx.db.get(photoId),
		}));
		expect(suggestion).toMatchObject({
			kind: "missing-course",
			userId: "user_alice",
			club: "GC De Haar",
			location: PIN,
			photoId,
			status: "open",
			message: "Missing course: GC De Haar (51.63000, 4.87000)",
		});
		expect(suggestion?.courseId).toBeUndefined();
		expect(photo?.suggestionId).toBe(id);
	});

	it("returns the same suggestion for a retried draft", async () => {
		const { t, alice } = setup();
		const args = { club: "GC A", location: PIN, submissionKey: "draft-0001" };
		const first = await alice.mutation(api.courses.suggestMissing, args);
		expect(
			await alice.mutation(api.courses.suggestMissing, {
				...args,
				club: "changed",
			}),
		).toBe(first);
		expect(
			await t.run((ctx) => ctx.db.query("courseSuggestions").collect()),
		).toHaveLength(1);
	});

	it("refuses a bad club, a pin outside the Netherlands and someone else's photo", async () => {
		const { alice, bob } = setup();
		const base = { club: "GC A", location: PIN };
		expect(
			await refusal(
				alice.mutation(api.courses.suggestMissing, {
					...base,
					club: "   ",
					submissionKey: "draft-0001",
				}),
			),
		).toBe("suggestionClub");
		expect(
			await refusal(
				alice.mutation(api.courses.suggestMissing, {
					...base,
					club: "x".repeat(81),
					submissionKey: "draft-0002",
				}),
			),
		).toBe("suggestionClub");
		expect(
			await refusal(
				alice.mutation(api.courses.suggestMissing, {
					...base,
					location: { lat: 48.85, lng: 2.35 },
					submissionKey: "draft-0003",
				}),
			),
		).toBe("suggestionLocation");
		const bobs = await upload(bob, "key-0001");
		expect(
			await refusal(
				alice.mutation(api.courses.suggestMissing, {
					...base,
					photoId: bobs,
					submissionKey: "draft-0004",
				}),
			),
		).toBe("suggestionPhoto");
		const mine = await upload(alice, "key-0002");
		await alice.mutation(api.courses.suggestMissing, {
			...base,
			photoId: mine,
			submissionKey: "draft-0005",
		});
		expect(
			await refusal(
				alice.mutation(api.courses.suggestMissing, {
					...base,
					photoId: mine,
					submissionKey: "draft-0006",
				}),
			),
		).toBe("suggestionPhoto");
	});

	it("refuses a malformed retry key", async () => {
		const { alice } = setup();
		await expect(
			alice.mutation(api.courses.suggestMissing, {
				club: "GC A",
				location: PIN,
				submissionKey: "x".repeat(65),
			}),
		).rejects.toThrow("Invalid submission key.");
	});

	it("refuses a sixth open suggestion and needs a session", async () => {
		const { t, alice } = setup();
		for (let i = 0; i < 5; i++) {
			await alice.mutation(api.courses.suggestMissing, {
				club: `GC ${i}`,
				location: PIN,
				submissionKey: `draft-000${i}`,
			});
		}
		expect(
			await refusal(
				alice.mutation(api.courses.suggestMissing, {
					club: "GC 6",
					location: PIN,
					submissionKey: "draft-0006",
				}),
			),
		).toBe("suggestionLimit");
		await expect(
			t.mutation(api.courses.suggestMissing, {
				club: "GC",
				location: PIN,
				submissionKey: "draft-0007",
			}),
		).rejects.toThrow("Not signed in.");
	});
});

describe("suggestion photo lifecycle", () => {
	it("deletes the photo when the suggestion is handled", async () => {
		const { t, alice } = setup();
		const photoId = await upload(alice, "key-0001");
		const storageId = await t.run(
			async (ctx) => (await ctx.db.get(photoId))?.storageId,
		);
		const id = await alice.mutation(api.courses.suggestMissing, {
			club: "GC A",
			location: PIN,
			photoId,
			submissionKey: "draft-0001",
		});
		await t.mutation(internal.courseCatalog.resolveSuggestion, {
			id,
			status: "applied",
		});
		const { suggestion, photo } = await t.run(async (ctx) => ({
			suggestion: await ctx.db.get(id),
			photo: await ctx.db.get(photoId),
		}));
		expect(suggestion?.status).toBe("applied");
		expect(suggestion?.photoId).toBeUndefined();
		expect(photo).toBeNull();
		expect(await fileExists(t, photoId, storageId)).toBe(false);
	});

	it("cleans up stale unattached photos and photos of handled suggestions", async () => {
		const { t, alice } = setup();
		const fresh = await upload(alice, "key-0001");
		const stale = await upload(alice, "key-0002");
		const handled = await upload(alice, "key-0003");
		const kept = await upload(alice, "key-0004");
		const handledId = await alice.mutation(api.courses.suggestMissing, {
			club: "GC A",
			location: PIN,
			photoId: handled,
			submissionKey: "draft-0001",
		});
		await alice.mutation(api.courses.suggestMissing, {
			club: "GC B",
			location: PIN,
			photoId: kept,
			submissionKey: "draft-0002",
		});
		await t.run(async (ctx) => {
			await ctx.db.patch(stale, {
				createdAt: Date.now() - UNATTACHED_TTL_MS - 1,
			});
			// A dashboard edit instead of resolveSuggestion.
			await ctx.db.patch(handledId, { status: "dismissed" });
		});
		const staleFile = await t.run(
			async (ctx) => (await ctx.db.get(stale))?.storageId,
		);
		await t.mutation(internal.suggestionPhotos.cleanup, {});
		const left = await t.run((ctx) =>
			ctx.db.query("suggestionPhotos").collect(),
		);
		expect(left.map((p) => p._id).sort()).toEqual([fresh, kept].sort());
		expect(await fileExists(t, stale, staleFile)).toBe(false);
	});

	it("deletes every photo and its file with the account", async () => {
		const { t, alice, bob } = setup();
		const attached = await upload(alice, "key-0001");
		const loose = await upload(alice, "key-0002");
		const bobs = await upload(bob, "key-0001");
		await alice.mutation(api.courses.suggestMissing, {
			club: "GC A",
			location: PIN,
			photoId: attached,
			submissionKey: "draft-0001",
		});
		const files = await t.run(async (ctx) =>
			(await ctx.db.query("suggestionPhotos").collect()).map(
				(p) => p.storageId,
			),
		);
		await alice.mutation(api.account.deleteMyData, {
			expectedSubject: "user_alice",
		});
		const left = await t.run(async (ctx) => ({
			photos: await ctx.db.query("suggestionPhotos").collect(),
			suggestions: await ctx.db.query("courseSuggestions").collect(),
			files: await Promise.all(
				files.map(async (id) => (await ctx.storage.get(id)) !== null),
			),
		}));
		expect(left.photos.map((p) => p._id)).toEqual([bobs]);
		expect(left.suggestions).toEqual([]);
		// Alice's attached and loose photos are gone; Bob's stays.
		expect(left.files.filter(Boolean)).toHaveLength(1);
		expect(loose).not.toBe(bobs);
	});

	it("exports the suggestion linked to its photo, which comes through its owner-only download", async () => {
		const { alice } = setup();
		const photoId = await upload(alice, "key-0001");
		await alice.mutation(api.courses.suggestMissing, {
			club: "GC A",
			location: PIN,
			photoId,
			submissionKey: "draft-0001",
		});
		const data = await collectExport((step) =>
			alice.query(api.account.exportPage, { step }),
		);
		const [suggestion] = data.tables.courseSuggestions as Record<
			string,
			unknown
		>[];
		expect(suggestion).toMatchObject({
			kind: "missing-course",
			club: "GC A",
			location: PIN,
			status: "open",
			// Names the photo row below, so the two stay together.
			photoId,
		});
		for (const hidden of ["userId", "submissionKey"]) {
			expect(suggestion).not.toHaveProperty(hidden);
		}
		const [photo] = data.tables.suggestionPhotos as Record<string, unknown>[];
		expect(Object.keys(photo).sort()).toEqual(
			[
				"_creationTime",
				"_id",
				"contentType",
				"createdAt",
				"download",
				"size",
			].sort(),
		);
		expect(photo._id).toBe(photoId);
		expect(photo.download).toBe(`/suggestions/photo/${photoId}`);

		await attachSuggestionPhotos(data, async (path) => {
			const response = await alice.fetch(path);
			if (!response.ok) return null;
			return {
				contentType: response.headers.get("Content-Type") ?? "",
				bytes: new Uint8Array(await response.arrayBuffer()),
			};
		});
		expect(photo.photo).toBe("data:image/jpeg;base64,/9j/4AAQSkZJRg==");
	});
});
