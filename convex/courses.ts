import {
	checkMissingClub,
	inNetherlands,
	MAX_OPEN_MISSING_COURSES,
	MAX_SUGGESTION_LENGTH,
	missingCourseMessage,
	RETRY_KEY,
} from "@fairway/core/course-suggestion";
import {
	detailIssues,
	isScorecardCourse,
	MAX_SCORECARD_COURSES,
	type Scorecard,
	type ScorecardIssue,
	sameClub,
	scorecardIssues,
	teeColor,
	teeRowName,
} from "@fairway/core/scorecard";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
	type MutationCtx,
	mutation,
	type QueryCtx,
	query,
} from "./_generated/server";
import { getOptionalUserId, getUserId } from "./lib";
import { deleteRoundData } from "./rounds";
import { latLng } from "./validators";

/**
 * Courses come from the catalog (convex/catalog, read-only, everyone sees
 * them), are a user's own copy of one (`ownerId` and `forkedFrom`, private,
 * editable), or a course the user typed in from a scorecard (`ownerId`
 * without `forkedFrom`, APP-1251). Corrections to the catalog go through
 * `suggest`, not through edits; a scorecard course is offered for the catalog
 * with a `new-course` suggestion.
 */

/** The tables whose rows belong to one course: copied and deleted with it. */
const COURSE_CHILD_TABLES = ["tees", "holes", "holeGeometry"] as const;

/** Catalog courses are visible to all; a copy only to its owner. */
export function canSee(course: Doc<"courses">, userId: string | null) {
	return course.ownerId === undefined || course.ownerId === userId;
}

/** The course, if the signed-in user may edit it (their own copy). */
async function requireOwnCourse(
	ctx: QueryCtx,
	courseId: Id<"courses">,
): Promise<Doc<"courses">> {
	const userId = await getUserId(ctx);
	const course = await ctx.db.get(courseId);
	if (!course) throw new Error("Course not found.");
	if (course.ownerId === undefined) {
		throw new Error(
			"Catalog courses are read-only. Make your own copy, or suggest a correction.",
		);
	}
	if (course.ownerId !== userId) throw new Error("Course not found.");
	return course;
}

/** A copy the per-field editor may change: never a scorecard course, which
 *  saves its whole card at once through `saveScorecard`. */
async function requireOwnCopy(
	ctx: QueryCtx,
	courseId: Id<"courses">,
): Promise<Doc<"courses">> {
	const course = await requireOwnCourse(ctx, courseId);
	if (isScorecardCourse(course)) {
		throw new Error("Save a scorecard course from its card.");
	}
	return course;
}

/** A tee no round uses is deleted; one a round uses is retired, kept for
 *  that round's history. */
export async function retireOrDeleteTee(ctx: MutationCtx, tee: Doc<"tees">) {
	const used = await ctx.db
		.query("rounds")
		.withIndex("by_tee", (q) => q.eq("teeId", tee._id))
		.first();
	if (used) await ctx.db.patch(tee._id, { retired: true });
	else await ctx.db.delete(tee._id);
}

/** Every round played on the course (rounds reach a course through its tees). */
export async function roundsOnCourse(
	ctx: QueryCtx,
	courseId: Id<"courses">,
): Promise<Doc<"rounds">[]> {
	const tees = await ctx.db
		.query("tees")
		.withIndex("by_course", (q) => q.eq("courseId", courseId))
		.collect();
	const rounds = await Promise.all(
		tees.map((tee) =>
			ctx.db
				.query("rounds")
				.withIndex("by_tee", (q) => q.eq("teeId", tee._id))
				.collect(),
		),
	);
	return rounds.flat();
}

function courseNotes(ctx: QueryCtx, userId: string, courseId: Id<"courses">) {
	return ctx.db
		.query("holeNotes")
		.withIndex("by_user_course", (q) =>
			q.eq("userId", userId).eq("courseId", courseId),
		);
}

/** The golfer's own reminders, regardless of tee, round or playing order. */
export const holeNotes = query({
	args: { courseId: v.id("courses") },
	handler: async (ctx, { courseId }) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const course = await ctx.db.get(courseId);
		if (!course || !canSee(course, userId)) return [];
		const notes = await courseNotes(ctx, userId, courseId).collect();
		return notes.map(({ holeNumber, text }) => ({ holeNumber, text }));
	},
});

export const saveHoleNote = mutation({
	args: { courseId: v.id("courses"), holeNumber: v.number(), text: v.string() },
	handler: async (ctx, { courseId, holeNumber, text }) => {
		const userId = await getUserId(ctx);
		const course = await ctx.db.get(courseId);
		if (
			!course ||
			!canSee(course, userId) ||
			!Number.isInteger(holeNumber) ||
			holeNumber < 1 ||
			holeNumber > 18 ||
			text.length > 280
		) {
			throw new ConvexError({ code: "invalidHoleNote" });
		}
		const holes = await ctx.db
			.query("holes")
			.withIndex("by_course", (q) => q.eq("courseId", courseId))
			.collect();
		if (!holes.some((h) => !h.retired && h.number === holeNumber)) {
			throw new ConvexError({ code: "invalidHoleNote" });
		}
		const prior = await ctx.db
			.query("holeNotes")
			.withIndex("by_user_course", (q) =>
				q
					.eq("userId", userId)
					.eq("courseId", courseId)
					.eq("holeNumber", holeNumber),
			)
			.unique();
		const note = { text: text.trim(), updatedAt: Date.now() };
		if (!note.text) {
			if (prior) await ctx.db.delete(prior._id);
		} else if (prior) await ctx.db.patch(prior._id, note);
		else
			await ctx.db.insert("holeNotes", {
				userId,
				courseId,
				holeNumber,
				...note,
			});
	},
});

/** Delete a course with its tees, holes and geometry. */
export async function deleteCourseData(
	ctx: MutationCtx,
	courseId: Id<"courses">,
) {
	for (const table of COURSE_CHILD_TABLES) {
		const docs = await ctx.db
			.query(table)
			.withIndex("by_course", (q) => q.eq("courseId", courseId))
			.collect();
		await Promise.all(docs.map((doc) => ctx.db.delete(doc._id)));
	}
	await ctx.db.delete(courseId);
}

/** Catalog courses plus the viewer's own copies, name-sorted. */
export const list = query({
	args: {},
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		const catalog = await ctx.db
			.query("courses")
			.withIndex("by_owner", (q) => q.eq("ownerId", undefined))
			.collect();
		const own = userId
			? await ctx.db
					.query("courses")
					.withIndex("by_owner", (q) => q.eq("ownerId", userId))
					.collect()
			: [];
		return [...catalog, ...own.filter((c) => !c.retired)].sort((a, b) =>
			a.name.localeCompare(b.name),
		);
	},
});

/** One course with its tees (current only), holes (number-sorted), geometry. */
export const get = query({
	args: { courseId: v.id("courses") },
	handler: async (ctx, { courseId }) => {
		const course = await ctx.db.get(courseId);
		if (!course || !canSee(course, await getOptionalUserId(ctx))) return null;
		const [tees, holes, geometry] = await Promise.all([
			ctx.db
				.query("tees")
				.withIndex("by_course", (q) => q.eq("courseId", courseId))
				.collect(),
			ctx.db
				.query("holes")
				.withIndex("by_course", (q) => q.eq("courseId", courseId))
				.collect(),
			ctx.db
				.query("holeGeometry")
				.withIndex("by_course", (q) => q.eq("courseId", courseId))
				.collect(),
		]);
		const suggested = isScorecardCourse(course)
			? (await openNewCourseSuggestion(ctx, course)) !== null
			: undefined;
		return {
			course,
			suggested,
			tees: tees.filter((t) => !t.retired),
			holes: holes
				.filter((h) => !h.retired)
				.sort((a, b) => a.number - b.number),
			geometry,
		};
	},
});

/** Copy a course (tees, holes, geometry) into a private, editable course. */
export const fork = mutation({
	args: { courseId: v.id("courses"), name: v.optional(v.string()) },
	handler: async (ctx, { courseId, name }) => {
		const userId = await getUserId(ctx);
		const source = await ctx.db.get(courseId);
		if (!source || !canSee(source, userId))
			throw new Error("Course not found.");
		const copyId = await ctx.db.insert("courses", {
			name: name?.trim() || source.name,
			club: source.club,
			city: source.city,
			location: source.location,
			osmRelationId: source.osmRelationId,
			ownerId: userId,
			forkedFrom: source._id,
		});
		for (const table of COURSE_CHILD_TABLES) {
			const docs = await ctx.db
				.query(table)
				.withIndex("by_course", (q) => q.eq("courseId", courseId))
				.collect();
			for (const { _id, _creationTime, ...doc } of docs) {
				if ("retired" in doc && doc.retired) continue;
				await ctx.db.insert(table, { ...doc, courseId: copyId });
			}
		}
		return copyId;
	},
});

export const updateMeta = mutation({
	args: {
		courseId: v.id("courses"),
		name: v.optional(v.string()),
		city: v.optional(v.string()),
	},
	handler: async (ctx, { courseId, name, city }) => {
		await requireOwnCopy(ctx, courseId);
		const patch: { name?: string; city?: string } = {};
		if (name !== undefined) patch.name = name;
		if (city !== undefined) patch.city = city;
		await ctx.db.patch(courseId, patch);
	},
});

export const upsertTee = mutation({
	args: {
		teeId: v.optional(v.id("tees")),
		courseId: v.id("courses"),
		name: v.string(),
		color: v.optional(v.string()),
		courseRating: v.number(),
		slopeRating: v.number(),
	},
	handler: async (ctx, { teeId, ...fields }) => {
		await requireOwnCopy(ctx, fields.courseId);
		if (teeId) {
			const tee = await ctx.db.get(teeId);
			if (!tee || tee.courseId !== fields.courseId) {
				throw new Error("Tee does not belong to this course.");
			}
			await ctx.db.patch(teeId, fields);
			return teeId;
		}
		return await ctx.db.insert("tees", fields);
	},
});

/**
 * Set par and stroke index for a hole of the user's own copy. Omitted fields
 * keep their value; `null` clears.
 */
export const upsertHole = mutation({
	args: {
		holeId: v.id("holes"),
		par: v.optional(v.union(v.number(), v.null())),
		strokeIndex: v.optional(v.union(v.number(), v.null())),
	},
	handler: async (ctx, { holeId, par, strokeIndex }) => {
		const hole = await ctx.db.get(holeId);
		if (!hole) throw new Error("Hole not found.");
		await requireOwnCopy(ctx, hole.courseId);
		await ctx.db.patch(holeId, {
			...(par !== undefined && { par: par ?? undefined }),
			...(strokeIndex !== undefined && {
				strokeIndex: strokeIndex ?? undefined,
			}),
		});
	},
});

/**
 * Delete one of the user's own courses (never a catalog course). Refused while
 * an active round is on it. A course finished rounds were played on is retired
 * instead: hidden from the list and new rounds, kept for their history. Its
 * open new-course suggestion is withdrawn.
 */
export const remove = mutation({
	args: { courseId: v.id("courses") },
	handler: async (ctx, { courseId }) => {
		const course = await requireOwnCourse(ctx, courseId);
		await removeOwnCourse(ctx, course);
	},
});

async function removeOwnCourse(ctx: MutationCtx, course: Doc<"courses">) {
	const all = await roundsOnCourse(ctx, course._id);
	const rounds = all.filter((r) => !r.simulated);
	if (rounds.some((r) => r.status === "active")) {
		// Clients map the code to their own copy (web course editor).
		throw new ConvexError({ code: "courseInActiveRound" });
	}
	// A simulation keeps nothing worth a course: it goes with the course.
	await Promise.all(
		all.filter((r) => r.simulated).map((r) => deleteRoundData(ctx, r._id)),
	);
	const suggestion = await openNewCourseSuggestion(ctx, course);
	if (suggestion) await ctx.db.delete(suggestion._id);
	if (rounds.length > 0) await ctx.db.patch(course._id, { retired: true });
	else {
		if (course.ownerId) {
			for (const note of await courseNotes(
				ctx,
				course.ownerId,
				course._id,
			).collect()) {
				await ctx.db.delete(note._id);
			}
		}
		await deleteCourseData(ctx, course._id);
	}
}

/**
 * Suggest a correction to a catalog course ("hole 7 is par 4", "the yellow
 * tee's slope is 129"). One sent from a copy attaches it as the worked-out fix.
 * Maintainers review open suggestions and edit convex/catalog.
 */
export const suggest = mutation({
	args: {
		courseId: v.id("courses"),
		message: v.string(),
	},
	handler: async (ctx, { courseId, message }) => {
		const userId = await getUserId(ctx);
		const course = await ctx.db.get(courseId);
		if (!course || !canSee(course, userId))
			throw new Error("Course not found.");
		// Suggestions on a copy are about the catalog course it came from.
		const isCopy = course.ownerId !== undefined;
		const catalogId = isCopy ? course.forkedFrom : course._id;
		// A copy of a user's own course has no catalog course behind it.
		const catalog = catalogId ? await ctx.db.get(catalogId) : null;
		if (!catalogId || !catalog || catalog.ownerId !== undefined) {
			throw new Error("Only catalog courses take suggestions.");
		}
		const text = message.trim();
		if (text.length === 0) throw new Error("Describe what is wrong.");
		if (text.length > MAX_SUGGESTION_LENGTH) {
			throw new Error(
				`Keep the suggestion under ${MAX_SUGGESTION_LENGTH} characters.`,
			);
		}
		return await ctx.db.insert("courseSuggestions", {
			courseId: catalogId,
			kind: "correction",
			userId,
			message: text,
			forkId: isCopy ? course._id : undefined,
			status: "open",
			createdAt: Date.now(),
		});
	},
});

/**
 * "Course not listed?" (APP-2064, designs/catalog/datamodel.md § 3): ask
 * Fairway to add a club that has no course here yet, with the pin the user
 * placed on it and an optional scorecard photo they uploaded first
 * (`POST /suggestions/photo`). A retry with the same `submissionKey` returns
 * the suggestion already sent and changes nothing. Refusals are
 * `ConvexError` codes the phone shows at their field.
 */
export const suggestMissing = mutation({
	args: {
		club: v.string(),
		location: latLng,
		photoId: v.optional(v.id("suggestionPhotos")),
		submissionKey: v.string(),
	},
	handler: async (ctx, { club, location, photoId, submissionKey }) => {
		const userId = await getUserId(ctx);
		if (!RETRY_KEY.test(submissionKey)) {
			throw new Error("Invalid submission key.");
		}
		const sent = await ctx.db
			.query("courseSuggestions")
			.withIndex("by_user_and_key", (q) =>
				q.eq("userId", userId).eq("submissionKey", submissionKey),
			)
			.first();
		if (sent) return sent._id;
		const checked = checkMissingClub(club);
		if ("error" in checked) throw new ConvexError({ code: checked.error });
		if (!inNetherlands(location)) {
			throw new ConvexError({ code: "suggestionLocation" });
		}
		const photo = photoId ? await ctx.db.get(photoId) : null;
		if (
			photoId &&
			(!photo || photo.userId !== userId || photo.suggestionId !== undefined)
		) {
			throw new ConvexError({ code: "suggestionPhoto" });
		}
		const open = await ctx.db
			.query("courseSuggestions")
			.withIndex("by_user_kind_and_status", (q) =>
				q
					.eq("userId", userId)
					.eq("kind", "missing-course")
					.eq("status", "open"),
			)
			.take(MAX_OPEN_MISSING_COURSES);
		if (open.length >= MAX_OPEN_MISSING_COURSES) {
			throw new ConvexError({ code: "suggestionLimit" });
		}
		const id = await ctx.db.insert("courseSuggestions", {
			kind: "missing-course",
			userId,
			message: missingCourseMessage(checked.club, location),
			club: checked.club,
			location,
			photoId,
			submissionKey,
			status: "open",
			createdAt: Date.now(),
		});
		if (photo) await ctx.db.patch(photo._id, { suggestionId: id });
		return id;
	},
});

// --- Scorecard courses (APP-1251) ---------------------------------------

const rating = v.object({ courseRating: v.number(), slopeRating: v.number() });
// SCORECARD_TEES' markers.
const teeMarker = v.union(
	v.literal("white"),
	v.literal("yellow"),
	v.literal("blue"),
	v.literal("red"),
	v.literal("orange"),
);
const scorecardTee = v.object({
	marker: teeMarker,
	men: v.optional(rating),
	women: v.optional(rating),
});
const scorecardHole = v.object({
	number: v.number(),
	par: v.optional(v.number()),
	strokeIndex: v.optional(v.number()),
	lengths: v.record(v.string(), v.number()),
});

/** The card breaks a rule: the client shows each issue at its field. */
function refuse(issues: ScorecardIssue[]): never {
	throw new ConvexError({
		code: "invalidScorecard",
		issues,
	});
}

/** The user's scorecard course, if the signed-in user owns it. */
async function requireOwnScorecardCourse(
	ctx: QueryCtx,
	courseId: Id<"courses">,
): Promise<Doc<"courses">> {
	const course = await requireOwnCourse(ctx, courseId);
	if (!isScorecardCourse(course)) {
		throw new Error("This is not a course typed in from a scorecard.");
	}
	if (course.retired) throw new Error("This course was deleted.");
	return course;
}

async function openNewCourseSuggestion(ctx: QueryCtx, course: Doc<"courses">) {
	if (course.ownerId === undefined) return null;
	const ownerId = course.ownerId;
	const mine = await ctx.db
		.query("courseSuggestions")
		.withIndex("by_user", (q) => q.eq("userId", ownerId))
		.collect();
	return (
		mine.find(
			(s) =>
				s.courseId === course._id &&
				s.kind === "new-course" &&
				s.status === "open",
		) ?? null
	);
}

function newCourseMessage(
	course: Pick<Doc<"courses">, "club" | "name" | "city">,
) {
	return `New course from a scorecard: ${course.club ?? ""} · ${course.name}, ${course.city ?? ""}`;
}

async function fileNewCourseSuggestion(
	ctx: MutationCtx,
	course: Doc<"courses">,
	userId: string,
) {
	if (await openNewCourseSuggestion(ctx, course)) return;
	await ctx.db.insert("courseSuggestions", {
		courseId: course._id,
		kind: "new-course",
		userId,
		message: newCourseMessage(course),
		status: "open",
		createdAt: Date.now(),
	});
}

/**
 * Make a course from a club's scorecard: owner-only, with its numbered holes
 * and no tees yet. `suggest` also offers it for the catalog.
 */
export const create = mutation({
	args: {
		name: v.string(),
		club: v.string(),
		city: v.string(),
		holeCount: v.union(v.literal(9), v.literal(18)),
		suggest: v.boolean(),
	},
	handler: async (ctx, { holeCount, suggest: suggestIt, ...text }) => {
		const userId = await getUserId(ctx);
		const issues = detailIssues(text);
		if (issues.length > 0) refuse(issues);
		const own = await ctx.db
			.query("courses")
			.withIndex("by_owner", (q) => q.eq("ownerId", userId))
			.collect();
		const kept = own.filter((c) => isScorecardCourse(c) && !c.retired);
		if (kept.length >= MAX_SCORECARD_COURSES) {
			throw new ConvexError({ code: "tooManyCourses" });
		}
		const courseId = await ctx.db.insert("courses", {
			name: text.name.trim(),
			club: text.club.trim(),
			city: text.city.trim(),
			ownerId: userId,
		});
		for (let number = 1; number <= holeCount; number++) {
			await ctx.db.insert("holes", { courseId, number, ref: String(number) });
		}
		if (suggestIt) {
			const course = await ctx.db.get(courseId);
			if (course) await fileNewCourseSuggestion(ctx, course, userId);
		}
		return courseId;
	},
});

/**
 * Save a scorecard course's whole card: details, tees and holes in one
 * transaction. An incomplete card saves; a card that breaks a rule is
 * refused with every issue. A removed tee a round used is retired.
 */
export const saveScorecard = mutation({
	args: {
		courseId: v.id("courses"),
		name: v.string(),
		club: v.string(),
		city: v.string(),
		tees: v.array(scorecardTee),
		holes: v.array(scorecardHole),
	},
	handler: async (ctx, { courseId, ...card }) => {
		const course = await requireOwnScorecardCourse(ctx, courseId);
		const [teeRows, holeRows] = await Promise.all([
			ctx.db
				.query("tees")
				.withIndex("by_course", (q) => q.eq("courseId", courseId))
				.collect(),
			ctx.db
				.query("holes")
				.withIndex("by_course", (q) => q.eq("courseId", courseId))
				.collect(),
		]);
		const current = holeRows.filter((h) => !h.retired);
		const issues = scorecardIssues(card as Scorecard, current.length);
		if (issues.length > 0) refuse(issues);

		const details = {
			name: card.name.trim(),
			club: card.club.trim(),
			city: card.city.trim(),
		};
		await ctx.db.patch(course._id, details);
		// An open suggestion names the course as it is now.
		const suggestion = await openNewCourseSuggestion(ctx, course);
		if (suggestion) {
			await ctx.db.patch(suggestion._id, {
				message: newCourseMessage(details),
			});
		}

		const wanted = card.tees.flatMap((tee) =>
			(["men", "women"] as const).flatMap((gender) => {
				const r = tee[gender];
				return r
					? [
							{
								name: teeRowName(tee.marker, gender),
								color: teeColor(tee.marker),
								marker: tee.marker,
								courseRating: r.courseRating,
								slopeRating: r.slopeRating,
							},
						]
					: [];
			}),
		);
		for (const tee of wanted) {
			const match = teeRows.find((t) => t.name === tee.name);
			if (match) await ctx.db.patch(match._id, { ...tee, retired: undefined });
			else await ctx.db.insert("tees", { courseId, ...tee });
		}
		const names = new Set(wanted.map((t) => t.name));
		for (const tee of teeRows) {
			if (!names.has(tee.name) && !tee.retired) {
				await retireOrDeleteTee(ctx, tee);
			}
		}

		const first = card.tees[0]?.marker;
		for (const hole of card.holes) {
			const row = current.find((h) => h.number === hole.number);
			if (!row) continue;
			const lengths = Object.keys(hole.lengths).length
				? hole.lengths
				: undefined;
			await ctx.db.patch(row._id, {
				par: hole.par,
				strokeIndex: hole.strokeIndex,
				lengths,
				lengthMeters: first ? hole.lengths[first] : undefined,
			});
		}
	},
});

/** Offer, or withdraw, the user's scorecard course for the catalog. */
export const setSuggested = mutation({
	args: { courseId: v.id("courses"), suggested: v.boolean() },
	handler: async (ctx, { courseId, suggested }) => {
		const course = await requireOwnScorecardCourse(ctx, courseId);
		if (suggested) {
			await fileNewCourseSuggestion(ctx, course, course.ownerId as string);
			return;
		}
		const open = await openNewCourseSuggestion(ctx, course);
		if (open) await ctx.db.delete(open._id);
	},
});

/** Catalog courses that are the same club, with the same number of holes. */
async function catalogVersions(ctx: QueryCtx, course: Doc<"courses">) {
	const club = course.club ?? course.name;
	const holes = await ctx.db
		.query("holes")
		.withIndex("by_course", (q) => q.eq("courseId", course._id))
		.collect();
	const holeCount = holes.filter((h) => !h.retired).length;
	const catalog = await ctx.db
		.query("courses")
		.withIndex("by_owner", (q) => q.eq("ownerId", undefined))
		.collect();
	const sameNamed = catalog.filter((c) => sameClub(club, c.club ?? c.name));
	const counted = await Promise.all(
		sameNamed.map(async (c) => {
			const rows = await ctx.db
				.query("holes")
				.withIndex("by_course", (q) => q.eq("courseId", c._id))
				.collect();
			return { c, count: rows.filter((h) => !h.retired).length };
		}),
	);
	return counted.filter((x) => x.count === holeCount).map((x) => x.c);
}

/**
 * The catalog version of the user's scorecard course, once the catalog has
 * the same club: "Overstappen naar de kaartversie". Null when there is none,
 * or for anyone but the owner.
 */
export const mapVersion = query({
	args: { courseId: v.id("courses") },
	handler: async (ctx, { courseId }) => {
		const userId = await getOptionalUserId(ctx);
		const course = await ctx.db.get(courseId);
		if (!course || !userId || course.ownerId !== userId) return null;
		if (!isScorecardCourse(course) || course.retired) return null;
		const [first] = await catalogVersions(ctx, course);
		return first
			? { _id: first._id, name: first.name, city: first.city ?? null }
			: null;
	},
});

/**
 * Play the catalog version from now on: the scorecard course leaves the list
 * (deleted, or retired when finished rounds used it) and a home course on it
 * moves along. Past rounds keep their course. Refused during a round on it.
 */
export const switchToCatalog = mutation({
	args: { courseId: v.id("courses"), catalogId: v.id("courses") },
	handler: async (ctx, { courseId, catalogId }) => {
		const course = await requireOwnScorecardCourse(ctx, courseId);
		const versions = await catalogVersions(ctx, course);
		if (!versions.some((c) => c._id === catalogId)) {
			throw new Error("That course is not this club's catalog version.");
		}
		await removeOwnCourse(ctx, course);
		const settings = await ctx.db
			.query("userSettings")
			.withIndex("by_user", (q) => q.eq("userId", course.ownerId as string))
			.first();
		if (settings?.homeCourseId === courseId) {
			await ctx.db.patch(settings._id, { homeCourseId: catalogId });
		}
	},
});
