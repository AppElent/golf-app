import {
	applyHoleChanges,
	CODE_LENGTH,
	type CompetitionHole,
	type CompetitionTee,
	cleanName,
	codeFromBytes,
	competitionPlayingHandicap,
	type HoleChange,
	type HoleResult,
	isValidDay,
	isValidKey,
	keyFromBytes,
	MAX_FLIGHTS,
	MAX_PLAYERS,
	NAME_MAX,
	normalizeCode,
	PLAYER_NAME_MAX,
	validHoleChanges,
} from "@fairway/core/competition";
import { checkHoleRefs } from "@fairway/core/loops";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { canSee } from "./courses";
import { getOptionalUserId, getUserId, isConnectedApp } from "./lib";
import {
	competitionFormat,
	competitionScoring,
	holeResult,
} from "./validators";

/**
 * Live scoring for competitions (APP-1731). The organiser runs a competition
 * from the app (signed in); anyone with its code reads the leaderboard and,
 * while sign-up is open, registers a flight; a flight's scorer writes its
 * card with the flight's key. No account is needed for the public half.
 *
 * Public answers never carry `ownerId` or a flight `key`. A wrong code and a
 * deleted competition answer the same (`null`, or `notFound`). Connected apps
 * (MCP) may read the organiser's list but write nothing: every organiser
 * mutation goes through `getUserId`, which refuses them.
 */

type Refused =
	| "notFound"
	| "signupClosed"
	| "busy"
	| "full"
	| "finished"
	| "wrongKey"
	| "invalid";

function refuse(code: Refused, message?: string): never {
	throw new ConvexError({ code, message: message ?? code });
}

const playerInput = v.object({
	name: v.string(),
	handicapIndex: v.optional(v.number()),
	tee: v.number(),
});

/** The public writes are for people with the code in a browser, not for a
 *  connected app acting for a signed-in golfer. */
async function refuseConnectedApps(ctx: MutationCtx) {
	if (await isConnectedApp(ctx)) {
		throw new ConvexError({
			code: "readOnly",
			message: "Connected apps cannot sign up flights or enter scores.",
		});
	}
}

function randomBytes(n: number): Uint8Array {
	return crypto.getRandomValues(new Uint8Array(n));
}

function byCode(ctx: QueryCtx, text: string) {
	const code = normalizeCode(text);
	if (!code) return null;
	return ctx.db
		.query("competitions")
		.withIndex("by_code", (q) => q.eq("code", code))
		.unique();
}

function flightsOf(ctx: QueryCtx, competitionId: Id<"competitions">) {
	return ctx.db
		.query("competitionFlights")
		.withIndex("by_competition", (q) => q.eq("competitionId", competitionId))
		.collect();
}

async function requireByCode(ctx: QueryCtx, code: string) {
	const competition = await byCode(ctx, code);
	if (!competition) refuse("notFound");
	return competition;
}

/** The competition, if it is the signed-in organiser's. */
async function requireOwn(ctx: QueryCtx, competitionId: Id<"competitions">) {
	const userId = await getUserId(ctx);
	const competition = await ctx.db.get(competitionId);
	if (!competition || competition.ownerId !== userId) refuse("notFound");
	return competition;
}

/** The flight and its competition, if the competition is the organiser's. */
async function requireOwnFlight(
	ctx: QueryCtx,
	flightId: Id<"competitionFlights">,
) {
	const userId = await getUserId(ctx);
	const flight = await ctx.db.get(flightId);
	const competition = flight && (await ctx.db.get(flight.competitionId));
	if (!flight || !competition || competition.ownerId !== userId) {
		refuse("notFound");
	}
	return { flight, competition };
}

/** A flight as anyone with the code sees it: no key, no ids. */
function publicFlight(flight: Doc<"competitionFlights">) {
	return {
		number: flight.number,
		startHoleIndex: flight.startHoleIndex,
		players: flight.players,
	};
}

function publicCompetition(
	competition: Doc<"competitions">,
	flights: Doc<"competitionFlights">[],
) {
	return {
		name: competition.name,
		date: competition.date,
		code: competition.code,
		courseName: competition.courseName,
		holes: competition.holes,
		tees: competition.tees,
		format: competition.format,
		scoring: competition.scoring,
		signupOpen: competition.signupOpen,
		finished: competition.finishedAt !== undefined,
		flights: flights.sort((a, b) => a.number - b.number).map(publicFlight),
	};
}

export type LiveCompetition = ReturnType<typeof publicCompetition>;

/** The leaderboard: the competition and every flight, or null for a code
 *  that names none (unknown, or deleted). */
export const live = query({
	args: { code: v.string() },
	handler: async (ctx, { code }) => {
		const competition = await byCode(ctx, code);
		if (!competition) return null;
		return publicCompetition(
			competition,
			await flightsOf(ctx, competition._id),
		);
	},
});

/** The scorer's own flight by its key, or null when the key names none in
 *  this competition (wrong, or the flight was removed). */
export const myFlight = query({
	args: { code: v.string(), key: v.string() },
	handler: async (ctx, { code, key }) => {
		if (!isValidKey(key)) return null;
		const competition = await byCode(ctx, code);
		if (!competition) return null;
		const flight = (await flightsOf(ctx, competition._id)).find(
			(f) => f.key === key,
		);
		return flight ? publicFlight(flight) : null;
	},
});

/** Checked players with each playing handicap computed on their tee. */
function checkPlayers(
	competition: Pick<Doc<"competitions">, "holes" | "tees">,
	players: { name: string; handicapIndex?: number; tee: number }[],
) {
	if (players.length < 1 || players.length > MAX_PLAYERS) {
		refuse("invalid", `A flight has 1 to ${MAX_PLAYERS} players.`);
	}
	return players.map((p) => {
		const name = cleanName(p.name);
		if (name.length === 0 || name.length > PLAYER_NAME_MAX) {
			refuse("invalid", "Every player needs a name.");
		}
		const tee: CompetitionTee | undefined = competition.tees[p.tee];
		if (!Number.isInteger(p.tee) || !tee) refuse("invalid", "Unknown tee.");
		if (
			p.handicapIndex !== undefined &&
			!(
				Number.isFinite(p.handicapIndex) &&
				p.handicapIndex >= -10 &&
				p.handicapIndex <= 54
			)
		) {
			refuse("invalid", "Handicap index out of range.");
		}
		return {
			name,
			handicapIndex: p.handicapIndex,
			playingHandicap: competitionPlayingHandicap(
				p.handicapIndex,
				tee,
				competition.holes,
			),
			tee: p.tee,
			results: competition.holes.map((): HoleResult => null),
		};
	});
}

/**
 * Register a flight while sign-up is open. Returns the flight's key, which
 * the scorer's browser keeps; it is the only way to write this card without
 * the organiser.
 */
export const register = mutation({
	args: {
		code: v.string(),
		startHoleIndex: v.number(),
		players: v.array(playerInput),
	},
	handler: async (ctx, args) => {
		await refuseConnectedApps(ctx);
		const competition = await requireByCode(ctx, args.code);
		if (competition.finishedAt !== undefined) refuse("finished");
		if (!competition.signupOpen) refuse("signupClosed");
		if (
			!Number.isInteger(args.startHoleIndex) ||
			args.startHoleIndex < 0 ||
			args.startHoleIndex >= competition.holes.length
		) {
			refuse("invalid", "Start hole out of range.");
		}
		const players = checkPlayers(competition, args.players);
		const flights = await flightsOf(ctx, competition._id);
		if (flights.length >= MAX_FLIGHTS) refuse("full");
		// The transaction already reads this competition's bounded flight list.
		// A concurrent signup changes that read and Convex retries the count.
		const since = Date.now() - 10_000;
		if (flights.filter((f) => f._creationTime > since).length >= 12) {
			refuse("busy");
		}
		const number = Math.max(0, ...flights.map((f) => f.number)) + 1;
		const key = keyFromBytes(randomBytes(16));
		await ctx.db.insert("competitionFlights", {
			competitionId: competition._id,
			number,
			key,
			startHoleIndex: args.startHoleIndex,
			players,
		});
		return { key, number };
	},
});

/** Apply one hole's per-player changes to a flight as it is now. Players a
 *  save does not name keep what is saved, whoever entered it. */
async function writeHole(
	ctx: MutationCtx,
	competition: Doc<"competitions">,
	flight: Doc<"competitionFlights">,
	holeIndex: number,
	changes: HoleChange[],
) {
	if (competition.finishedAt !== undefined) refuse("finished");
	if (
		!Number.isInteger(holeIndex) ||
		holeIndex < 0 ||
		holeIndex >= competition.holes.length
	) {
		refuse("invalid", "Hole out of range.");
	}
	if (!validHoleChanges(changes, flight.players.length)) {
		refuse("invalid", "Invalid change.");
	}
	// Applied to the flight as it is now, so a late or retried save keeps
	// what someone else entered for the players it does not name.
	const results = applyHoleChanges(
		flight.players.map((p) => p.results[holeIndex] ?? null),
		changes,
	);
	await ctx.db.patch(flight._id, {
		players: flight.players.map((p, i) => ({
			...p,
			results: p.results.map((r, h) => (h === holeIndex ? results[i] : r)),
		})),
	});
}

const holeChange = v.object({
	player: v.number(),
	result: holeResult,
	ifEmpty: v.optional(v.boolean()),
});

/** The scorer saves a hole with the flight's key. */
export const saveHole = mutation({
	args: {
		code: v.string(),
		key: v.string(),
		holeIndex: v.number(),
		changes: v.array(holeChange),
	},
	handler: async (ctx, args) => {
		await refuseConnectedApps(ctx);
		const competition = await requireByCode(ctx, args.code);
		const flight = isValidKey(args.key)
			? (await flightsOf(ctx, competition._id)).find((f) => f.key === args.key)
			: undefined;
		if (!flight) refuse("wrongKey");
		await writeHole(ctx, competition, flight, args.holeIndex, args.changes);
	},
});

// ---- Organiser (signed in, the app) ----

/** The organiser's competitions, newest day first. Empty without a session. */
export const mine = query({
	args: {},
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const rows = await ctx.db
			.query("competitions")
			.withIndex("by_owner", (q) => q.eq("ownerId", userId))
			.collect();
		const withCounts = await Promise.all(
			rows.map(async (c) => {
				const flights = await flightsOf(ctx, c._id);
				return {
					_id: c._id,
					name: c.name,
					date: c.date,
					code: c.code,
					courseName: c.courseName,
					finished: c.finishedAt !== undefined,
					flights: flights.length,
					players: flights.reduce((n, f) => n + f.players.length, 0),
				};
			}),
		);
		return withCounts.sort(
			(a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name),
		);
	},
});

/** One of the organiser's competitions with its flights (ids, no keys), or
 *  null when it is gone or someone else's. */
export const get = query({
	args: { competitionId: v.id("competitions") },
	handler: async (ctx, { competitionId }) => {
		const userId = await getOptionalUserId(ctx);
		const competition = await ctx.db.get(competitionId);
		if (!userId || !competition || competition.ownerId !== userId) return null;
		const flights = await flightsOf(ctx, competitionId);
		return {
			...publicCompetition(competition, flights),
			_id: competition._id,
			flights: flights.map((f) => ({ _id: f._id, ...publicFlight(f) })),
		};
	},
});

/** The id of the organiser's own competition with this code, or null for
 *  any other code: the app opens a tapped `/live/<code>` link on its manage
 *  screen for the organiser, and in the browser for everyone else (APP-124). */
export const mineByCode = query({
	args: { code: v.string() },
	handler: async (ctx, { code }) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return null;
		const competition = await byCode(ctx, code);
		if (!competition || competition.ownerId !== userId) return null;
		return competition._id;
	},
});

async function uniqueCode(ctx: QueryCtx): Promise<string> {
	for (let attempt = 0; attempt < 8; attempt++) {
		const code = codeFromBytes(randomBytes(CODE_LENGTH));
		if (!(await byCode(ctx, code))) return code;
	}
	throw new Error("Could not find a free competition code.");
}

/**
 * Create a competition on a course the organiser can see. The chosen tee
 * becomes the default (index 0); the course's other tees follow, so each
 * player can pick their own.
 */
export const create = mutation({
	args: {
		name: v.string(),
		date: v.string(),
		courseId: v.id("courses"),
		teeId: v.id("tees"),
		holeRefs: v.array(v.string()),
		loopLabel: v.optional(v.string()),
		format: competitionFormat,
		scoring: competitionScoring,
	},
	handler: async (ctx, args) => {
		const ownerId = await getUserId(ctx);
		const name = cleanName(args.name);
		if (name.length === 0 || name.length > NAME_MAX) {
			refuse("invalid", "A competition needs a name of at most 60 characters.");
		}
		if (!isValidDay(args.date))
			refuse("invalid", "Date must be a real YYYY-MM-DD day.");
		if (args.holeRefs.length === 0)
			refuse("invalid", "Pick at least one hole.");

		const course = await ctx.db.get(args.courseId);
		if (!course || course.retired || !canSee(course, ownerId)) {
			refuse("notFound", "Course not found.");
		}
		const tees = (
			await ctx.db
				.query("tees")
				.withIndex("by_course", (q) => q.eq("courseId", args.courseId))
				.collect()
		).filter((t) => !t.retired && t.courseRating > 0 && t.slopeRating > 0);
		const chosen = tees.find((t) => t._id === args.teeId);
		if (!chosen) refuse("invalid", "Tee does not belong to this course.");

		const courseHoles = (
			await ctx.db
				.query("holes")
				.withIndex("by_course", (q) => q.eq("courseId", args.courseId))
				.collect()
		).filter((h) => !h.retired);
		const { incomplete } = checkHoleRefs(args.holeRefs, courseHoles);
		if (incomplete.length > 0) {
			refuse(
				"invalid",
				`Holes missing par/stroke index: ${incomplete.join(", ")}.`,
			);
		}
		const byRef = new Map(courseHoles.map((h) => [h.ref, h]));
		const holes: CompetitionHole[] = args.holeRefs.map((ref) => {
			const h = byRef.get(ref) as Doc<"holes">;
			return {
				ref,
				par: h.par as number,
				strokeIndex: h.strokeIndex as number,
			};
		});

		const code = await uniqueCode(ctx);
		const competitionId = await ctx.db.insert("competitions", {
			ownerId,
			name,
			date: args.date,
			code,
			courseName: args.loopLabel
				? `${course.name} · ${args.loopLabel}`
				: course.name,
			holes,
			tees: [chosen, ...tees.filter((t) => t._id !== chosen._id)].map((t) => ({
				name: t.name,
				courseRating: t.courseRating,
				slopeRating: t.slopeRating,
			})),
			format: args.format,
			scoring: args.scoring,
			signupOpen: true,
		});
		return { competitionId, code };
	},
});

export const setSignup = mutation({
	args: { competitionId: v.id("competitions"), open: v.boolean() },
	handler: async (ctx, { competitionId, open }) => {
		await requireOwn(ctx, competitionId);
		await ctx.db.patch(competitionId, { signupOpen: open });
	},
});

/** Finish (scores final, no more saves) or reopen. */
export const setFinished = mutation({
	args: { competitionId: v.id("competitions"), finished: v.boolean() },
	handler: async (ctx, { competitionId, finished }) => {
		await requireOwn(ctx, competitionId);
		await ctx.db.patch(competitionId, {
			finishedAt: finished ? Date.now() : undefined,
		});
	},
});

/** Delete the competition and every flight; its code then answers "not found". */
export const remove = mutation({
	args: { competitionId: v.id("competitions") },
	handler: async (ctx, { competitionId }) => {
		await requireOwn(ctx, competitionId);
		for (const flight of await flightsOf(ctx, competitionId)) {
			await ctx.db.delete(flight._id);
		}
		await ctx.db.delete(competitionId);
	},
});

export const removeFlight = mutation({
	args: { flightId: v.id("competitionFlights") },
	handler: async (ctx, { flightId }) => {
		await requireOwnFlight(ctx, flightId);
		await ctx.db.delete(flightId);
	},
});

/** The organiser corrects a hole on any flight. */
export const correctHole = mutation({
	args: {
		flightId: v.id("competitionFlights"),
		holeIndex: v.number(),
		changes: v.array(holeChange),
	},
	handler: async (ctx, args) => {
		const { flight, competition } = await requireOwnFlight(ctx, args.flightId);
		await writeHole(ctx, competition, flight, args.holeIndex, args.changes);
	},
});

/**
 * The flight's key, for the organiser to send the scorer link again. A
 * mutation, not a query: connected apps may read but never get a key, which
 * would let them write.
 */
export const flightKey = mutation({
	args: { flightId: v.id("competitionFlights") },
	handler: async (ctx, { flightId }) => {
		const { flight } = await requireOwnFlight(ctx, flightId);
		return flight.key;
	},
});
