import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
	competitionFormat,
	competitionScoring,
	formatOptions,
	holeResult,
	holeScoreFields,
	latLng,
	roundFormat,
	roundTeam,
	unitPreference,
} from "./validators";

const polygon = v.array(latLng);

/** One hole's map: the same shape in the catalog source and the read model. */
const holeGeometryFields = {
	// Unique per physical hole (distinguishes loops that reuse a number,
	// e.g. Welderen's "1" and "(1)"). holeNumber is kept for display/sort.
	ref: v.string(),
	holeNumber: v.number(),
	holeLine: v.optional(polygon),
	fairways: v.array(polygon),
	greens: v.array(polygon),
	bunkers: v.array(polygon),
	tees: v.array(polygon),
	water: v.array(polygon),
	// Where each tee `marker` plays from.
	teeBoxes: v.optional(
		v.array(v.object({ position: latLng, colors: v.array(v.string()) })),
	),
};

export default defineSchema({
	// A catalog course (no ownerId) is synced from convex/catalog and read-only
	// to users; a course with an ownerId is that user's private, editable copy,
	// or (without forkedFrom) a course they typed in from a scorecard.
	courses: defineTable({
		name: v.string(),
		// The club the course belongs to, to find a scorecard course's catalog
		// version (APP-1251). Absent on older rows.
		club: v.optional(v.string()),
		catalogKey: v.optional(v.string()),
		ownerId: v.optional(v.string()),
		forkedFrom: v.optional(v.id("courses")),
		// A deleted copy that finished rounds still use: kept for their
		// history, hidden from the course list and new rounds.
		retired: v.optional(v.boolean()),
		city: v.optional(v.string()),
		location: v.optional(latLng),
		osmRelationId: v.optional(v.number()),
		// Catalog courses: how many holes have a map Play can draw. Absent means
		// unknown (synced before APP-2063).
		holesMapped: v.optional(v.number()),
		// SHA-256 of the committed catalog sources at the last sync, so
		// scripts/course-data/sync.mjs can skip unchanged deploys.
		catalogHash: v.optional(v.string()),
		// Existing rows may hold these two; nothing writes or reads them any more.
		externalRef: v.optional(v.object({ source: v.string(), id: v.string() })),
		importStatus: v.optional(
			v.union(v.literal("manual"), v.literal("imported"), v.literal("partial")),
		),
	})
		.index("by_catalog_key", ["catalogKey"])
		.index("by_owner", ["ownerId"]),

	tees: defineTable({
		courseId: v.id("courses"),
		name: v.string(),
		color: v.optional(v.string()),
		// The color's name in `holes.lengths` and `holeGeometry.teeBoxes`.
		marker: v.optional(v.string()),
		courseRating: v.number(),
		slopeRating: v.number(),
		// Dropped from the catalog but still referenced by a round: kept for
		// that round's history, hidden from new rounds.
		retired: v.optional(v.boolean()),
	}).index("by_course", ["courseId"]),

	holes: defineTable({
		courseId: v.id("courses"),
		number: v.number(),
		ref: v.optional(v.string()),
		par: v.optional(v.number()),
		strokeIndex: v.optional(v.number()),
		lengthMeters: v.optional(v.number()),
		// The card's length per tee `marker`; `lengthMeters` is the fallback.
		lengths: v.optional(v.record(v.string(), v.number())),
		// Centroid of the hole's primary green polygon, mirrored from
		// `holeGeometry` during catalog sync so leak queries skip polygon reads.
		greenCentroid: v.optional(latLng),
		// Dropped from the catalog but still in a round's holeRefs: kept for
		// that round's par and stroke index, hidden from the course.
		retired: v.optional(v.boolean()),
	}).index("by_course", ["courseId"]),

	holeGeometry: defineTable({
		courseId: v.id("courses"),
		...holeGeometryFields,
	}).index("by_course", ["courseId"]),

	// The catalog's hole geometry source, one row per OSM relation and hole:
	// convex/catalog/geometry/*.json, loaded by `convex import` in
	// scripts/course-data/sync.mjs so it stays out of the functions bundle.
	// courseCatalog:sync projects it into holeGeometry, which Play reads.
	catalogGeometry: defineTable({
		osmRelationId: v.number(),
		...holeGeometryFields,
	}).index("by_relation", ["osmRelationId"]),

	userSettings: defineTable({
		userId: v.string(),
		units: unitPreference,
		homeCourseId: v.optional(v.id("courses")),
		handicapIndex: v.optional(v.number()),
	}).index("by_user", ["userId"]),

	clubDistanceChanges: defineTable({
		userId: v.string(),
		clubId: v.id("clubs"),
		carryMeters: v.number(),
		totalMeters: v.optional(v.number()),
		source: v.union(v.literal("entered"), v.literal("measured")),
		shots: v.optional(v.number()),
		at: v.optional(v.number()),
		ordinal: v.optional(v.number()),
	})
		.index("by_club_carry", ["clubId", "carryMeters"])
		.index("by_club", ["clubId", "at"])
		.index("by_user", ["userId"]),

	clubs: defineTable({
		userId: v.string(),
		name: v.string(),
		carryMeters: v.number(),
		totalMeters: v.optional(v.number()),
		sortOrder: v.number(),
	}).index("by_user", ["userId"]),

	roundInvites: defineTable({
		roundId: v.id("rounds"),
		token: v.string(),
		stopped: v.boolean(),
	})
		.index("by_round", ["roundId", "stopped"])
		.index("by_token", ["token"]),
	roundSeats: defineTable({
		roundId: v.id("rounds"),
		userId: v.string(),
		playerIndex: v.number(),
		name: v.string(),
		pending: v.boolean(),
	})
		.index("by_round", ["roundId"])
		.index("by_user", ["userId"]),
	rounds: defineTable({
		userId: v.string(),
		courseId: v.id("courses"),
		teeId: v.id("tees"),
		loopLabel: v.optional(v.string()),
		holeRefs: v.array(v.string()),
		startedAt: v.number(),
		format: roundFormat,
		// Match, skins, sixes, scramble. Absent = net, carry-over on.
		formatOptions: v.optional(formatOptions),
		// Scramble only: 1 or 2 teams; team 0 holds the owner.
		teams: v.optional(v.array(roundTeam)),
		status: v.union(v.literal("active"), v.literal("finished")),
		players: v.array(
			v.object({
				name: v.string(),
				handicapIndex: v.optional(v.number()),
				playingHandicap: v.optional(v.number()),
				// Earlier holes do not require a score from a late entrant.
				beforeJoin: v.optional(v.array(v.number())),
			}),
		),
		currentHoleIndex: v.optional(v.number()),
		// The hole play began on, chosen at setup; the order wraps from it.
		// Absent (rounds from older phones): the order is inferred from when
		// scores were entered.
		startHoleIndex: v.optional(v.number()),
		// Rounds finished earlier still hold this; nothing writes or reads it.
		totals: v.optional(
			v.array(
				v.object({
					strokes: v.number(),
					points: v.optional(v.number()),
				}),
			),
		),
		scoreDifferential: v.optional(v.union(v.number(), v.null())),
		// A practice run in simulation mode: at most one per user, separate from
		// the real active round, deleted when finished, and never in any stats.
		simulated: v.optional(v.boolean()),
		// The golfer's own words about the round, at most 500 characters.
		// Written on round detail and by connected apps (MCP).
		notes: v.optional(v.string()),
		// When the owner last changed a finished round's scores (APP-2065);
		// absent on rounds never changed after finishing.
		amendedAt: v.optional(v.number()),
		// A qualifying round (APP-1250): set at setup with the marker's name.
		// `enteredAt` is when the golfer marked the scores as entered in
		// GOLF.NL; absent until then. Absent as a whole = not qualifying.
		qualifying: v.optional(
			v.object({ marker: v.string(), enteredAt: v.optional(v.number()) }),
		),
	})
		.index("by_user", ["userId"])
		.index("by_user_started", ["userId", "startedAt"])
		.index("by_tee", ["teeId"]),

	// One per round a connected app (MCP) logged: its idempotency key
	// (`mcp:<key>`) and input, so a retry returns the same round
	// (docs/runbooks/mcp.md). Deleted with the account, never exported.
	mcpReceipts: defineTable({
		userId: v.string(),
		operationId: v.string(),
		payload: v.string(),
		roundId: v.id("rounds"),
		// A replayed phone write's outcome (APP-1244), as JSON: a repeat of
		// its key answers with it, so a lost answer loses no conflict notice.
		result: v.optional(v.string()),
	}).index("by_user_and_operation", ["userId", "operationId"]),

	holeNotes: defineTable({
		userId: v.string(),
		courseId: v.id("courses"),
		holeNumber: v.number(),
		text: v.string(),
		updatedAt: v.number(),
	}).index("by_user_course", ["userId", "courseId", "holeNumber"]),

	holeScores: defineTable({
		roundId: v.id("rounds"),
		// 0-based position in the round's holeRefs.
		holeIndex: v.number(),
		// The team index in a scramble round.
		playerIndex: v.number(),
		...holeScoreFields,
		// Server time of the last write, insert or edit, from any device: an
		// edit keeps `_creationTime` (APP-2090). Absent on older rows.
		updatedAt: v.optional(v.number()),
		// Counts the writes to this row; absent is 0. A write replayed from the
		// phone's outbox applies only at the revision it read (APP-1244).
		revision: v.optional(v.number()),
		// The `operationId` of the write that made this revision, when it came
		// from the phone's outbox; any other write clears it. The outbox tells
		// by it that a save whose answer was lost is stored (APP-2146).
		operationId: v.optional(v.string()),
	})
		.index("by_round", ["roundId"])
		.index("by_round_hole_player", ["roundId", "holeIndex", "playerIndex"]),

	// A round's live link (APP-1249): anyone with `token` (128 random bits,
	// 32 hex characters) reads the round's display data through
	// `liveShares.view`, never the owner's id. One live row per round at a
	// time; stopping sets `revokedAt`, and sharing again makes a new token.
	// Deleted with the round and the account; exported without the token.
	roundShares: defineTable({
		roundId: v.id("rounds"),
		userId: v.string(),
		token: v.string(),
		// Players show as initials unless the owner turns names on.
		showNames: v.boolean(),
		revokedAt: v.optional(v.number()),
	})
		.index("by_token", ["token"])
		.index("by_round", ["roundId"]),

	// "This hole's par is wrong": a user's correction to a catalog course,
	// reviewed by a maintainer and applied to convex/catalog by hand. A
	// `new-course` suggestion offers a user's scorecard course (`courseId`)
	// for the catalog. Absent `kind` is a correction.
	courseSuggestions: defineTable({
		// Absent only for a `missing-course` suggestion (APP-2064).
		courseId: v.optional(v.id("courses")),
		kind: v.optional(
			v.union(
				v.literal("correction"),
				v.literal("new-course"),
				v.literal("missing-course"),
			),
		),
		userId: v.string(),
		message: v.string(),
		// Optional own copy with the fix already made, to diff against.
		forkId: v.optional(v.id("courses")),
		// `missing-course` only: the club, the pin the user placed on the map,
		// an optional scorecard photo, and the draft's retry key.
		club: v.optional(v.string()),
		location: v.optional(latLng),
		photoId: v.optional(v.id("suggestionPhotos")),
		submissionKey: v.optional(v.string()),
		status: v.union(
			v.literal("open"),
			v.literal("applied"),
			v.literal("dismissed"),
		),
		createdAt: v.number(),
	})
		.index("by_user", ["userId"])
		.index("by_user_kind_and_status", ["userId", "kind", "status"])
		.index("by_user_and_key", ["userId", "submissionKey"]),

	// A scorecard photo a signed-in user uploaded for a "Course not listed?"
	// suggestion (APP-2064). Owned by that user; only maintainers see the file.
	suggestionPhotos: defineTable({
		userId: v.string(),
		storageId: v.id("_storage"),
		contentType: v.string(),
		size: v.number(),
		// Client UUID per picked photo, so a retried upload stores once.
		uploadKey: v.string(),
		// Set when a suggestion attaches it.
		suggestionId: v.optional(v.id("courseSuggestions")),
		createdAt: v.number(),
	})
		.index("by_user_and_key", ["userId", "uploadKey"])
		.index("by_created", ["createdAt"]),

	// Marked ball positions (owner only). Consecutive shots on one hole give
	// the distance hit with the earlier shot's club.
	shots: defineTable({
		userId: v.string(),
		roundId: v.id("rounds"),
		// 0-based position in the round's holeRefs.
		holeIndex: v.number(),
		position: latLng,
		club: v.optional(v.string()),
		markedAt: v.number(),
		// From a simulated round: not a real distance, so not in the learned bag.
		simulated: v.optional(v.boolean()),
	})
		.index("by_round", ["roundId"])
		.index("by_user", ["userId"]),

	// Live scoring (APP-1731): a competition an organiser runs from the app.
	// Holes and tees are copied at creation, so a later course edit cannot
	// change a result. Anyone with `code` reads it; only the organiser changes
	// its settings.
	competitions: defineTable({
		ownerId: v.string(),
		name: v.string(),
		date: v.string(),
		code: v.string(),
		courseName: v.string(),
		holes: v.array(
			v.object({ ref: v.string(), par: v.number(), strokeIndex: v.number() }),
		),
		// Index 0 is the default tee.
		tees: v.array(
			v.object({
				name: v.string(),
				courseRating: v.number(),
				slopeRating: v.number(),
			}),
		),
		format: competitionFormat,
		scoring: competitionScoring,
		signupOpen: v.boolean(),
		// Set: scores are final. Reopening clears it.
		finishedAt: v.optional(v.number()),
	})
		.index("by_owner", ["ownerId"])
		.index("by_code", ["code"]),

	// One flight's card. `key` lets its scorer write it without an account;
	// it never leaves Convex in a public response or the export.
	competitionFlights: defineTable({
		competitionId: v.id("competitions"),
		number: v.number(),
		key: v.string(),
		startHoleIndex: v.number(),
		players: v.array(
			v.object({
				name: v.string(),
				handicapIndex: v.optional(v.number()),
				playingHandicap: v.optional(v.number()),
				tee: v.number(),
				// One per hole: strokes, "nr" (picked up) or null.
				results: v.array(holeResult),
			}),
		),
	}).index("by_competition", ["competitionId"]),

	// convex/jobFailures.ts (APP-1032): how far `report` has read
	// `_scheduled_functions`, one row.
	jobFailureCursor: defineTable({
		scannedThrough: v.number(),
		// The first run's time: an older failure is not sent.
		reportFailedAfter: v.number(),
	}),
	// Scheduled jobs that had not succeeded when `report` read them; each stays
	// until it succeeds or its failure reaches Sentry.
	jobFailureWatch: defineTable({ jobId: v.id("_scheduled_functions") }),
});
