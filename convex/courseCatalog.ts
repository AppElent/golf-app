import { type LatLng, polygonCentroid } from "@fairway/core/geo";
import { holeAnchors } from "@fairway/core/hole-view";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
	internalAction,
	internalMutation,
	internalQuery,
	type MutationCtx,
} from "./_generated/server";
import {
	CATALOG,
	type CatalogCourse,
	type CatalogHoleGeometry,
	projectGeometry,
} from "./catalog";
import { retireOrDeleteTee } from "./courses";
import { deletePhoto } from "./suggestionPhotos";

type SyncResult = { key: string; courseId: Id<"courses">; created: boolean };

/**
 * Close a course suggestion once handled (docs/runbooks/course-catalog.md,
 * "Handle a suggestion"): sets `applied` or `dismissed` and deletes its
 * scorecard photo, file and row, so no photo outlives the work it was for.
 *
 * `pnpm exec convex run courseCatalog:resolveSuggestion '{"id":"…","status":"applied"}'`
 */
export const resolveSuggestion = internalMutation({
	args: {
		id: v.id("courseSuggestions"),
		status: v.union(v.literal("applied"), v.literal("dismissed")),
	},
	returns: v.null(),
	handler: async (ctx, { id, status }) => {
		const suggestion = await ctx.db.get(id);
		if (!suggestion) throw new Error("Suggestion not found.");
		await ctx.db.patch(id, { status, photoId: undefined });
		const photo = suggestion.photoId
			? await ctx.db.get(suggestion.photoId)
			: null;
		if (photo) await deletePhoto(ctx, photo);
		return null;
	},
});

/**
 * Write the committed course catalog (convex/catalog) into the database, one
 * course per transaction. Idempotent and safe on every deploy: rows are
 * matched by stable keys (course `catalogKey`, tee name, hole ref) and patched
 * in place, so ids that rounds point at survive. The catalog always wins over
 * database edits.
 *
 * Geometry comes from the `catalogGeometry` table, which `convex import` fills
 * from convex/catalog/geometry. Run both with `pnpm courses:sync`
 * (scripts/course-data/sync.mjs), never this function alone after a geometry
 * change. PR previews run it through `seedPreview:seedPreview`.
 */
/**
 * The catalog hash recorded by the last completed `courseCatalog:sync`, or
 * null when no synced catalog course carries one yet. Checks the last entry
 * in `CATALOG` (written last by `sync`) so an interrupted sync never looks
 * complete. Reads a single course document so `scripts/course-data/sync.mjs`
 * can skip unchanged deploys.
 */
export const catalogHash = internalQuery({
	args: {},
	handler: async (ctx): Promise<string | null> => {
		const last = CATALOG.at(-1);
		if (!last) return null;
		const course = await ctx.db
			.query("courses")
			.withIndex("by_catalog_key", (q) => q.eq("catalogKey", last.key))
			.unique();
		return course?.catalogHash ?? null;
	},
});

/**
 * Records or clears the completion hash on the last catalog course.
 * Clearing it before `sync` begins ensures a failed sync never leaves an
 * earlier hash looking current on rollback.
 */
export const setCatalogHash = internalMutation({
	args: { catalogHash: v.optional(v.string()) },
	handler: async (ctx, { catalogHash }) => {
		const last = CATALOG.at(-1);
		if (!last) return;
		const course = await ctx.db
			.query("courses")
			.withIndex("by_catalog_key", (q) => q.eq("catalogKey", last.key))
			.unique();
		if (!course || course.catalogHash === catalogHash) return;
		await ctx.db.patch(course._id, { catalogHash });
	},
});

export const sync = internalAction({
	args: { catalogHash: v.optional(v.string()) },
	handler: async (ctx, { catalogHash }): Promise<SyncResult[]> => {
		await ctx.runMutation(internal.courseCatalog.setCatalogHash, {
			catalogHash: undefined,
		});
		const results: SyncResult[] = [];
		// Relations whose legacy course a catalog course already adopted, in
		// CATALOG order, so only the first course per relation adopts.
		const adopted: number[] = [];
		for (const entry of CATALOG) {
			const { courseId, created } = await ctx.runMutation(
				internal.courseCatalog.syncCourse,
				{ entry, adopted },
			);
			if (entry.osmRelationId !== undefined) {
				adopted.push(entry.osmRelationId);
			}
			results.push({ key: entry.key, courseId, created });
		}
		if (catalogHash !== undefined) {
			await ctx.runMutation(internal.courseCatalog.setCatalogHash, {
				catalogHash,
			});
		}
		return results;
	},
});

const catalogCourse = v.object({
	key: v.string(),
	name: v.string(),
	club: v.string(),
	city: v.string(),
	osmRelationId: v.optional(v.number()),
	notes: v.string(),
	sources: v.array(v.string()),
	tees: v.array(
		v.object({
			name: v.string(),
			color: v.string(),
			marker: v.string(),
			courseRating: v.number(),
			slopeRating: v.number(),
		}),
	),
	holes: v.array(
		v.object({
			number: v.number(),
			ref: v.string(),
			par: v.number(),
			strokeIndex: v.number(),
			lengthMeters: v.number(),
			lengths: v.record(v.string(), v.number()),
		}),
	),
});

/**
 * Sync one catalog course: the course row, its tees, holes and geometry.
 * Throws, and writes nothing, when the course names an OSM relation that
 * `catalogGeometry` holds no rows for: a missing import must fail the deploy
 * step instead of wiping the course's map.
 */
export const syncCourse = internalMutation({
	args: {
		entry: catalogCourse,
		adopted: v.array(v.number()),
	},
	handler: async (ctx, { entry, adopted }) => {
		const geometry = await sourceGeometry(ctx, entry);
		const { courseId, created } = await upsertCourse(
			ctx,
			entry,
			geometry,
			new Set(adopted),
		);
		await syncTees(ctx, courseId, entry);
		await syncHoles(ctx, courseId, entry, geometry);
		await syncGeometry(ctx, courseId, geometry);
		return { courseId, created };
	},
});

/** The course's holes as projected from its relation's `catalogGeometry`. */
async function sourceGeometry(
	ctx: MutationCtx,
	entry: CatalogCourse,
): Promise<CatalogHoleGeometry[]> {
	const { osmRelationId } = entry;
	if (osmRelationId === undefined) return [];
	const rows = await ctx.db
		.query("catalogGeometry")
		.withIndex("by_relation", (q) => q.eq("osmRelationId", osmRelationId))
		.collect();
	if (rows.length === 0) {
		throw new Error(
			`No catalogGeometry rows for OSM relation ${osmRelationId} (${entry.key}). Run pnpm courses:sync, which imports convex/catalog/geometry first.`,
		);
	}
	const holes = rows.map(
		({ _id, _creationTime, osmRelationId: _, ...hole }) =>
			hole as CatalogHoleGeometry,
	);
	return projectGeometry(entry, holes);
}

async function upsertCourse(
	ctx: MutationCtx,
	entry: CatalogCourse,
	geometry: CatalogHoleGeometry[],
	adopted: Set<number>,
): Promise<{ courseId: Id<"courses">; created: boolean }> {
	const fields = {
		name: entry.name,
		club: entry.club,
		city: entry.city,
		osmRelationId: entry.osmRelationId,
		catalogKey: entry.key,
		location: courseLocation(geometry) ?? undefined,
		holesMapped: geometry.filter((g) => holeAnchors(g) !== null).length,
	};
	let existing = await ctx.db
		.query("courses")
		.withIndex("by_catalog_key", (q) => q.eq("catalogKey", entry.key))
		.unique();
	// A course imported before the catalog existed becomes the first catalog
	// course on its OSM relation, so its rounds stay attached.
	const { osmRelationId } = entry;
	if (!existing && osmRelationId !== undefined && !adopted.has(osmRelationId)) {
		existing = await ctx.db
			.query("courses")
			.withIndex("by_catalog_key", (q) => q.eq("catalogKey", undefined))
			.filter((q) =>
				q.and(
					q.eq(q.field("osmRelationId"), osmRelationId),
					q.eq(q.field("ownerId"), undefined),
				),
			)
			.first();
	}
	if (existing) {
		if (!matchesFields(existing, fields)) {
			await ctx.db.patch(existing._id, fields);
		}
		return { courseId: existing._id, created: false };
	}
	return { courseId: await ctx.db.insert("courses", fields), created: true };
}

async function syncTees(
	ctx: MutationCtx,
	courseId: Id<"courses">,
	entry: CatalogCourse,
) {
	const current = await ctx.db
		.query("tees")
		.withIndex("by_course", (q) => q.eq("courseId", courseId))
		.collect();
	for (const tee of entry.tees) {
		const match = current.find((t) => t.name === tee.name);
		const fields = { courseId, ...tee, retired: undefined };
		if (match) {
			if (!matchesFields(match, fields)) await ctx.db.patch(match._id, fields);
		} else {
			await ctx.db.insert("tees", fields);
		}
	}
	const wanted = new Set(entry.tees.map((t) => t.name));
	for (const tee of current) {
		if (wanted.has(tee.name)) continue;
		await retireOrDeleteTee(ctx, tee);
	}
}

/**
 * A hole the card dropped is retired, never deleted, and without reading
 * rounds: rounds keep hole refs and read par and stroke index from the hole
 * row, and the reads would grow with every round on the course. Holes that are
 * already retired are left alone.
 */
async function syncHoles(
	ctx: MutationCtx,
	courseId: Id<"courses">,
	entry: CatalogCourse,
	geometry: readonly CatalogHoleGeometry[],
) {
	const current = await ctx.db
		.query("holes")
		.withIndex("by_course", (q) => q.eq("courseId", courseId))
		.collect();
	const greenCentroids = new Map(
		geometry.flatMap((g) =>
			g.greens[0]?.length
				? [[g.ref, polygonCentroid(g.greens[0])] as const]
				: [],
		),
	);
	for (const hole of entry.holes) {
		const match = current.find((h) => h.ref === hole.ref);
		const fields = {
			courseId,
			...hole,
			greenCentroid: greenCentroids.get(hole.ref),
			retired: undefined,
		};
		if (match) {
			if (!matchesFields(match, fields)) await ctx.db.patch(match._id, fields);
		} else {
			await ctx.db.insert("holes", fields);
		}
	}
	const wanted = new Set(entry.holes.map((h) => h.ref));
	for (const hole of current) {
		if (hole.retired || (hole.ref !== undefined && wanted.has(hole.ref))) {
			continue;
		}
		await ctx.db.patch(hole._id, { retired: true });
	}
}

function matchesFields(
	existing: Record<string, unknown>,
	fields: Record<string, unknown>,
): boolean {
	return Object.entries(fields).every(([key, value]) =>
		sameValue(existing[key], value),
	);
}

/** Writes only the rows whose value differs, and deletes the rest. */
async function syncGeometry(
	ctx: MutationCtx,
	courseId: Id<"courses">,
	geometry: CatalogHoleGeometry[],
) {
	const current = await ctx.db
		.query("holeGeometry")
		.withIndex("by_course", (q) => q.eq("courseId", courseId))
		.collect();
	const changes = geometryChanges(
		current,
		geometry.map((g) => ({ courseId, ...g })),
	);
	for (const row of changes.insert) await ctx.db.insert("holeGeometry", row);
	for (const { id, row } of changes.replace) await ctx.db.replace(id, row);
	for (const id of changes.remove) await ctx.db.delete(id);
}

type GeometryRow = Omit<Doc<"holeGeometry">, "_id" | "_creationTime">;

/** What makes the stored rows equal the projection, matched by ref. */
export function geometryChanges(
	current: readonly Doc<"holeGeometry">[],
	wanted: readonly GeometryRow[],
): {
	insert: GeometryRow[];
	replace: { id: Id<"holeGeometry">; row: GeometryRow }[];
	remove: Id<"holeGeometry">[];
} {
	const insert: GeometryRow[] = [];
	const replace: { id: Id<"holeGeometry">; row: GeometryRow }[] = [];
	for (const row of wanted) {
		const match = current.find((x) => x.ref === row.ref);
		if (!match) insert.push(row);
		else {
			const { _id, _creationTime, ...stored } = match;
			if (!sameValue(stored, row)) replace.push({ id: _id, row });
		}
	}
	const refs = new Set(wanted.map((g) => g.ref));
	const remove = current.filter((g) => !refs.has(g.ref)).map((g) => g._id);
	return { insert, replace, remove };
}

/** Deep equality of stored values: key order and undefined fields ignored. */
function sameValue(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (Array.isArray(a) || Array.isArray(b)) {
		return (
			Array.isArray(a) &&
			Array.isArray(b) &&
			a.length === b.length &&
			a.every((x, i) => sameValue(x, b[i]))
		);
	}
	if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
	const entries = (o: object) =>
		Object.entries(o).filter(([, value]) => value !== undefined);
	const left = entries(a);
	const right = new Map(entries(b));
	return (
		left.length === right.size &&
		left.every(
			([key, value]) => right.has(key) && sameValue(value, right.get(key)),
		)
	);
}

/** The course's "where": the centroid of its greens (for nearby sorting). */
function courseLocation(
	geometry: ReadonlyArray<{ greens: ReadonlyArray<ReadonlyArray<LatLng>> }>,
): LatLng | null {
	const greens = geometry.flatMap((g) =>
		g.greens.filter((p) => p.length > 0).map(polygonCentroid),
	);
	return greens.length > 0 ? polygonCentroid(greens) : null;
}
