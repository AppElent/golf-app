import {
	haversineMeters,
	type LatLng,
	polygonCentroid,
} from "@fairway/core/geo";
import {
	roundDifferential,
	roundPlayingHandicap,
	WHS_WINDOW,
} from "@fairway/core/handicap";
import { LEAK_WINDOW, type LeakRound } from "@fairway/core/leak";
import { checkHoleRefs } from "@fairway/core/loops";
import {
	chosenTeeClub,
	completedHoles,
	countedStrokes,
	derivedGir,
	type FormatOptions,
	type HoleScore,
	hasResult,
	hasTeeClub,
	OWNER_INDEX,
	ownerRoundStats,
	playerStrokes,
	ROUND_NOTES_MAX,
	type RoundFormat,
	type RoundTeam,
	type ScoreUpdate,
	scoreAt,
	TEE_CLUB_MAX,
} from "@fairway/core/round";
import {
	canQualify,
	cleanMarker,
	personalBests as findPersonalBests,
} from "@fairway/core/round-complete";
import {
	comparedScores,
	countsForPlayer,
	formatFits,
	hasFormatOptions,
	sideCount,
	validTeams,
} from "@fairway/core/round-formats";
import { type HoleAverages, holeAverages } from "@fairway/core/stats";
import {
	paginationOptsValidator,
	paginationResultValidator,
} from "convex/server";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { canSee } from "./courses";
import { getOptionalUserId, getUserId, isConnectedApp } from "./lib";
import { runOnce, withRoundReceipt } from "./receipts";
import {
	formatOptions,
	loggedScoreFields,
	roundFormat,
	roundTeam,
	scoreUpdateFields,
} from "./validators";

const playerInput = v.object({
	name: v.string(),
	handicapIndex: v.optional(v.number()),
});

/** The round being played for real; a simulation runs alongside it. */
function findActiveRound(ctx: QueryCtx, userId: string) {
	return ctx.db
		.query("rounds")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.filter((q) =>
			q.and(
				q.eq(q.field("status"), "active"),
				q.neq(q.field("simulated"), true),
			),
		)
		.first();
}

function findSimulation(ctx: QueryCtx, userId: string) {
	return ctx.db
		.query("rounds")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.filter((q) => q.eq(q.field("simulated"), true))
		.first();
}

/**
 * The user's latest `limit` finished rounds, newest first. `teamRounds` adds the
 * scrambles among them, which never push out a round that counts.
 */
async function finishedRounds(
	ctx: QueryCtx,
	userId: string,
	{
		limit = WHS_WINDOW,
		teamRounds = false,
		from = -Infinity,
		to = Infinity,
	}: { limit?: number; teamRounds?: boolean; from?: number; to?: number } = {},
) {
	const rounds = (
		await ctx.db
			.query("rounds")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.filter((q) => q.eq(q.field("status"), "finished"))
			.collect()
	).filter((round) => round.startedAt >= from && round.startedAt <= to);
	rounds.sort((a, b) => b.startedAt - a.startedAt);
	let counted = 0;
	return rounds.filter((round) => {
		if (counted >= limit) return false;
		if (!countsForPlayer(round.format)) return teamRounds;
		counted++;
		return true;
	});
}

function courseHoles(ctx: QueryCtx, courseId: Id<"courses">) {
	return ctx.db
		.query("holes")
		.withIndex("by_course", (q) => q.eq("courseId", courseId))
		.collect();
}

function roundScores(ctx: QueryCtx, roundId: Id<"rounds">) {
	return ctx.db
		.query("holeScores")
		.withIndex("by_round", (q) => q.eq("roundId", roundId))
		.collect();
}

/** The round's own holes in play order. `start` guarantees each has par and
 *  stroke index, and a catalog sync retires holes rounds use rather than
 *  deleting them; a value since cleared on a user's copy reads as 0. */
function holesOfRound(
	round: Doc<"rounds">,
	holes: Doc<"holes">[],
	teeMarker?: string,
) {
	const byRef = new Map(holes.map((h) => [h.ref, h]));
	return round.holeRefs.map((ref) => {
		const hole = byRef.get(ref);
		return {
			ref,
			par: hole?.par ?? 0,
			strokeIndex: hole?.strokeIndex ?? 0,
			lengthMeters:
				(teeMarker ? hole?.lengths?.[teeMarker] : undefined) ??
				hole?.lengthMeters,
		};
	});
}

/** A round with everything the round screens show. */
async function assembleRound(ctx: QueryCtx, round: Doc<"rounds">) {
	const [course, tee, holes, scores] = await Promise.all([
		ctx.db.get(round.courseId),
		ctx.db.get(round.teeId),
		courseHoles(ctx, round.courseId),
		roundScores(ctx, round._id),
	]);
	if (!course || !tee) return null;
	return {
		round: { ...round, currentHoleIndex: round.currentHoleIndex ?? 0 },
		course,
		tee,
		holes: holesOfRound(round, holes, tee.marker),
		scores,
	};
}

/** Load once per course within one query: a golfer's rounds share few courses. */
function perCourse<T>(load: (courseId: Id<"courses">) => Promise<T>) {
	const loaded = new Map<Id<"courses">, Promise<T>>();
	return (courseId: Id<"courses">) => {
		const value = loaded.get(courseId) ?? load(courseId);
		loaded.set(courseId, value);
		return value;
	};
}

/** The round, if it is the signed-in user's; `null` when it is gone (deleted
 *  while a screen still subscribes), someone else's, or nobody is signed in.
 *  For read queries; writes use `requireOwnRound`. */
export async function findOwnRound(ctx: QueryCtx, roundId: Id<"rounds">) {
	const userId = await getOptionalUserId(ctx);
	if (!userId) return null;
	const round = await ctx.db.get(roundId);
	return round && round.userId === userId ? round : null;
}

/**
 * Fairway refusing a call on purpose, with a message written for the caller
 * ("Course not found."). Thrown like any `Error`; `withReadableErrors` passes
 * only these to a connected app, so an unexpected fault stays hidden.
 */
export class Refusal extends Error {}

/** The round, if it is the signed-in user's. */
export async function requireOwnRound(ctx: QueryCtx, roundId: Id<"rounds">) {
	await getUserId(ctx);
	const round = await findOwnRound(ctx, roundId);
	if (!round) throw new Refusal("Round not found.");
	return round;
}

/** The round, if it is the signed-in user's and being played. */
export async function requireActiveRound(ctx: QueryCtx, roundId: Id<"rounds">) {
	const round = await requireOwnRound(ctx, roundId);
	if (round.status !== "active") throw new Error("Round is not active.");
	return round;
}

export function assertHoleOfRound(round: Doc<"rounds">, holeIndex: number) {
	if (holeIndex < 0 || holeIndex >= round.holeRefs.length) {
		throw new Refusal("holeIndex out of range.");
	}
}

/** A format only starts with the players, options and teams it is played with. */
function assertFormat(round: {
	format: RoundFormat;
	formatOptions?: FormatOptions;
	teams?: RoundTeam[];
	players: unknown[];
}) {
	const { format, formatOptions: options, teams, players } = round;
	if (!formatFits(format, players.length)) {
		throw new Error("This format does not fit the number of players.");
	}
	if (options && !hasFormatOptions(format)) {
		throw new Error("This format has no options.");
	}
	if (options?.carryOver !== undefined && format !== "skins") {
		throw new Error("Only skins carry over.");
	}
	if (format !== "scramble") {
		if (teams) throw new Error("Only a scramble has teams.");
	} else if (!teams || !validTeams(teams, players.length)) {
		throw new Error("A scramble needs one or two complete teams.");
	}
}

/**
 * What starting or logging a round checks: players, format, a visible course
 * and its own tee, and par + stroke index on every selected hole (scoring
 * math needs them). Returns the players with each playing handicap computed
 * server-side from the tee's CR/slope and the selected holes' par total.
 */
async function checkSetup(
	ctx: QueryCtx,
	userId: string,
	args: {
		courseId: Id<"courses">;
		teeId: Id<"tees">;
		holeRefs: string[];
		format: RoundFormat;
		formatOptions?: FormatOptions;
		teams?: RoundTeam[];
		players: { name: string; handicapIndex?: number }[];
	},
) {
	if (args.players.length === 0) {
		throw new Refusal("A round needs at least one player.");
	}
	assertFormat(args);
	if (args.holeRefs.length === 0) {
		throw new Refusal("A round needs at least one hole.");
	}

	const course = await ctx.db.get(args.courseId);
	if (!course || course.retired || !canSee(course, userId)) {
		throw new Refusal("Course not found.");
	}
	const tee = await ctx.db.get(args.teeId);
	if (!tee || tee.courseId !== args.courseId || tee.retired) {
		throw new Refusal("Tee does not belong to this course.");
	}

	const { par, incomplete } = checkHoleRefs(
		args.holeRefs,
		(await courseHoles(ctx, args.courseId)).filter((h) => !h.retired),
	);
	if (incomplete.length > 0) {
		throw new Refusal(
			`Holes missing par/stroke index: ${incomplete.join(", ")}. Complete them in the course editor first.`,
		);
	}

	return args.players.map((p) => ({
		name: p.name,
		handicapIndex: p.handicapIndex,
		playingHandicap:
			p.handicapIndex === undefined
				? undefined
				: roundPlayingHandicap(p.handicapIndex, tee, par, args.holeRefs.length),
	}));
}

/**
 * Start a round. Validates every selected hole has par + stroke index
 * (scoring math needs them) and computes each player's playing handicap
 * server-side from the tee's CR/slope and the selected holes' par total.
 * Each player's handicap index is stored on the round only: the owner's never
 * changes the profile handicap, which the profile screen alone edits.
 * A `simulated` round replaces the user's previous simulation and leaves their
 * real round alone. A `startHoleIndex` is stored, and play opens on it.
 */
export const start = mutation({
	args: {
		courseId: v.id("courses"),
		teeId: v.id("tees"),
		holeRefs: v.array(v.string()),
		loopLabel: v.optional(v.string()),
		format: roundFormat,
		formatOptions: v.optional(formatOptions),
		teams: v.optional(v.array(roundTeam)),
		players: v.array(playerInput),
		simulated: v.optional(v.boolean()),
		startHoleIndex: v.optional(v.number()),
		/** A qualifying round, with the marker's name (APP-1250). */
		qualifying: v.optional(v.object({ marker: v.string() })),
	},
	handler: async (ctx, { simulated, startHoleIndex, qualifying, ...args }) => {
		const userId = await getUserId(ctx);

		const existing = await findActiveRound(ctx, userId);
		if (existing && !simulated) {
			throw new Error(
				"An active round already exists — finish or abandon it first.",
			);
		}
		if (
			startHoleIndex !== undefined &&
			!(
				Number.isInteger(startHoleIndex) &&
				startHoleIndex >= 0 &&
				startHoleIndex < args.holeRefs.length
			)
		) {
			throw new Error("startHoleIndex out of range.");
		}
		const players = await checkSetup(ctx, userId, args);
		const marker = qualifying ? cleanMarker(qualifying.marker) : null;
		if (qualifying) {
			const tee = await ctx.db.get(args.teeId);
			if (
				!canQualify({
					holeCount: args.holeRefs.length,
					rated: !!tee && tee.courseRating > 0 && tee.slopeRating > 0,
					ownBall: countsForPlayer(args.format),
					simulated: simulated === true,
				})
			) {
				throw new Refusal(
					"A qualifying round needs 9 or 18 holes on a rated tee, played with your own ball.",
				);
			}
			if (!marker) throw new Refusal("A qualifying round needs a marker.");
		}

		if (simulated) {
			const previous = await findSimulation(ctx, userId);
			if (previous) await deleteRoundData(ctx, previous._id);
		}

		return await ctx.db.insert("rounds", {
			userId,
			courseId: args.courseId,
			teeId: args.teeId,
			holeRefs: args.holeRefs,
			loopLabel: args.loopLabel,
			startedAt: Date.now(),
			format: args.format,
			formatOptions: args.formatOptions,
			teams: args.teams,
			status: "active",
			players,
			currentHoleIndex: startHoleIndex ?? 0,
			...(startHoleIndex !== undefined ? { startHoleIndex } : {}),
			...(simulated ? { simulated: true } : {}),
			...(marker ? { qualifying: { marker } } : {}),
		});
	},
});

/**
 * The tee of the user's latest real round on this course, for round setup to
 * preselect. Its own query, so the course detail Play subscribes to doesn't
 * re-run on every round write. `null` without one, or when that tee is retired.
 */
export const lastTee = query({
	args: { courseId: v.id("courses") },
	handler: async (ctx, { courseId }) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return null;
		// Newest first: a round is inserted when it starts.
		const round = await ctx.db
			.query("rounds")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.order("desc")
			.filter((q) =>
				q.and(
					q.eq(q.field("courseId"), courseId),
					q.neq(q.field("simulated"), true),
				),
			)
			.first();
		if (!round) return null;
		const tee = await ctx.db.get(round.teeId);
		return tee && !tee.retired ? tee._id : null;
	},
});

/** How many earlier guests round setup offers (APP-1247). */
const RECENT_GUESTS = 5;
/** How many of the latest rounds `recentGuests` looks through. */
const GUEST_ROUNDS = 50;
/** The name setup gives a guest left unnamed ("Guest 2", "Gast 2"). */
const UNNAMED_GUEST = /^(guest|gast) \d+$/;

/**
 * Guests of the user's latest real rounds, newest first, one per name (any
 * case): the name as last written, the index they last played off (`null`
 * without one) and when. For round setup to add them again with one tap.
 */
export const recentGuests = query({
	args: {},
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const rounds = await ctx.db
			.query("rounds")
			.withIndex("by_user", (q) => q.eq("userId", userId))
			.order("desc")
			.filter((q) => q.neq(q.field("simulated"), true))
			.take(GUEST_ROUNDS);
		const seen = new Set<string>();
		const guests: {
			name: string;
			handicapIndex: number | null;
			lastUsed: number;
		}[] = [];
		for (const round of rounds) {
			for (const player of round.players.slice(1)) {
				const key = player.name.trim().toLowerCase();
				if (key === "" || UNNAMED_GUEST.test(key) || seen.has(key)) continue;
				seen.add(key);
				guests.push({
					name: player.name.trim(),
					handicapIndex: player.handicapIndex ?? null,
					lastUsed: round.startedAt,
				});
				if (guests.length === RECENT_GUESTS) return guests;
			}
		}
		return guests;
	},
});

/** The user's active round, assembled for the scorecard/play screens. */
export const active = query({
	args: {},
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return null;
		const round = await findActiveRound(ctx, userId);
		return round ? assembleRound(ctx, round) : null;
	},
});

/**
 * The owner's tee clubs over their last finished rounds, with when each hole
 * was last saved, for the score sheet's starting club (APP-1320). Bounded by the
 * handicap window, so a long history never slows the sheet.
 */
export const teeClubs = query({
	args: {},
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const rounds = await finishedRounds(ctx, userId);
		const perRound = await Promise.all(
			rounds.map(async (round) =>
				(await roundScores(ctx, round._id)).flatMap((s) => {
					// Only clubs the golfer chose (APP-2344).
					const club = chosenTeeClub(s);
					return s.playerIndex === OWNER_INDEX && club
						? [
								{
									club,
									clubId: s.teeClubId,
									at: s.updatedAt ?? s._creationTime,
									roundId: round._id,
								},
							]
						: [];
				}),
			),
		);
		return perRound.flat();
	},
});

/** The user's simulated round, assembled like `active`. */
export const activeSimulation = query({
	args: {},
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return null;
		const round = await findSimulation(ctx, userId);
		return round ? assembleRound(ctx, round) : null;
	},
});

export async function deleteRoundData(ctx: MutationCtx, roundId: Id<"rounds">) {
	const [invites, seats, scores, shots, shares] = await Promise.all([
		ctx.db
			.query("roundInvites")
			.withIndex("by_round", (q) => q.eq("roundId", roundId))
			.collect(),
		ctx.db
			.query("roundSeats")
			.withIndex("by_round", (q) => q.eq("roundId", roundId))
			.collect(),
		roundScores(ctx, roundId),
		ctx.db
			.query("shots")
			.withIndex("by_round", (q) => q.eq("roundId", roundId))
			.collect(),
		// Its live links (APP-1249): the page then answers "no longer shared".
		ctx.db
			.query("roundShares")
			.withIndex("by_round", (q) => q.eq("roundId", roundId))
			.collect(),
	]);
	await Promise.all(
		[...invites, ...seats, ...scores, ...shots, ...shares].map((d) =>
			ctx.db.delete(d._id),
		),
	);
	await ctx.db.delete(roundId);
}

/** Longer than any Convex id: such a string is no club. */
const CLUB_ID_MAX = 64;

/**
 * The owner's bag club a tee club is (APP-2344), so a club renamed since
 * keeps its id:
 * - the one sent, when it is theirs;
 * - else the one stored on the row, while the name stays its saved name;
 * - else the only one with this name, ignoring case and surrounding spaces;
 * - null when none has it, or two share it.
 */
async function bagClubId(
	ctx: MutationCtx,
	userId: string,
	name: string,
	sentId: string | null | undefined,
	row: Pick<HoleScore, "teeClub" | "teeClubId"> | null,
): Promise<string | null> {
	const id =
		sentId && sentId.length <= CLUB_ID_MAX
			? ctx.db.normalizeId("clubs", sentId)
			: null;
	const sent = id ? await ctx.db.get(id) : null;
	if (sent?.userId === userId) return sent._id;
	const key = name.trim().toLowerCase();
	if (row?.teeClubId && row.teeClub?.trim().toLowerCase() === key) {
		return row.teeClubId;
	}
	const clubs = await ctx.db
		.query("clubs")
		.withIndex("by_user", (q) => q.eq("userId", userId))
		.collect();
	const named = clubs.filter((c) => c.name.trim().toLowerCase() === key);
	return named.length === 1 ? named[0]._id : null;
}

/** Upsert one player's (scramble: one team's) result on one active round's hole. */
async function writeScore(
	ctx: MutationCtx,
	round: Doc<"rounds">,
	holeIndex: number,
	playerIndex: number,
	fields: ScoreUpdate,
	/** The result is the sheet's untouched starting par: keep a stored one. */
	startingPar = false,
	/** Store `gir` as sent (connected apps), not derived as the sheet's is. */
	explicitGir = false,
	/**
	 * A write from the phone's outbox (APP-1244): the row as it read it, its
	 * `revision` and, when it read one, the `operationId` that made that
	 * revision (`readOperationId`). Another write since then wins, and this
	 * one is skipped. `operationId` is this write's own, kept on the row
	 * (APP-2146).
	 */
	replay: {
		revision?: number;
		readOperationId?: string;
		operationId?: string;
	} = {},
): Promise<boolean> {
	assertHoleOfRound(round, holeIndex);
	if (playerIndex < 0 || playerIndex >= sideCount(round)) {
		throw new Error("playerIndex out of range.");
	}
	if (
		(playerIndex !== OWNER_INDEX || !countsForPlayer(round.format)) &&
		(fields.girMiss !== undefined ||
			fields.bunker !== undefined ||
			fields.teeClub !== undefined ||
			fields.teeClubDefault !== undefined ||
			fields.teeClubId !== undefined)
	) {
		throw new Error("Only the owner can record personal stats.");
	}
	const existing = await ctx.db
		.query("holeScores")
		.withIndex("by_round_hole_player", (q) =>
			q
				.eq("roundId", round._id)
				.eq("holeIndex", holeIndex)
				.eq("playerIndex", playerIndex),
		)
		.first();
	const { teeClubDefault, teeClubId, ...rest } = fields;
	// The club's id and whether it was chosen go with its name, and only
	// with it (APP-2344).
	const club: {
		teeClub?: string | null;
		teeClubId?: string | null;
		teeClubDefault?: true | null;
	} = {};
	if (typeof fields.teeClub === "string") {
		// Only a par 4 or 5 has a tee club: Stats and the usual club count it
		// (APP-2262).
		const holes = holesOfRound(round, await courseHoles(ctx, round.courseId));
		if (!hasTeeClub(holes[holeIndex].par)) {
			throw new Refusal("A tee club is only recorded on a par 4 or 5.");
		}
		// A club name is a snapshot; a blank one clears it (APP-1320).
		const name = fields.teeClub.trim().slice(0, TEE_CLUB_MAX);
		club.teeClub = name || null;
		club.teeClubId = name
			? await bagClubId(ctx, round.userId, name, teeClubId, existing)
			: null;
		club.teeClubDefault = name && teeClubDefault === true ? true : null;
	} else if (fields.teeClub === null) {
		Object.assign(club, { teeClubId: null, teeClubDefault: null });
	}
	const stored = { ...rest, ...club };
	// Values to store; a null clears the field (patch() drops undefined).
	const set = Object.fromEntries(
		Object.entries(stored).filter(([, value]) => value != null),
	);
	const cleared = Object.fromEntries(
		Object.entries(stored)
			.filter(([, value]) => value === null)
			.map(([key]) => [key, undefined]),
	);
	const revision = existing?.revision ?? 0;
	// A revision the phone predicted over a save still queued there names
	// that save too: if another write took its place, the revision can match
	// by chance, the operation never does (APP-2146).
	if (
		replay.revision !== undefined &&
		(replay.revision !== revision ||
			(replay.readOperationId !== undefined &&
				replay.readOperationId !== existing?.operationId))
	) {
		return false;
	}
	// Another device can store the first result after this phone sent its
	// starting par; par never replaces it (APP-925).
	if (startingPar && hasResult(existing ?? undefined)) {
		// Putts entered with that par hole it out; a pick-up keeps none of
		// them. The tee shot stands whatever the result (APP-936).
		const kept = existing?.nr
			? (["strokes", "nr", "putts"] as const)
			: (["strokes", "nr"] as const);
		for (const key of kept) {
			delete set[key];
			delete cleared[key];
		}
		// The sheet's starting club goes with its starting par: the club, or
		// no club, stored with that result stays (APP-1320).
		for (const key of ["teeClub", "teeClubId", "teeClubDefault"]) {
			delete set[key];
			delete cleared[key];
		}
	}
	// The sheet derives GIR from its own copy of the strokes and putts, and
	// sends only the ones changed here. Another device can store the other one
	// meanwhile, so GIR is derived again from what will be stored (APP-934).
	// A save with both derived its GIR from them (older builds may have set it
	// by hand), so it keeps that GIR.
	// Reconcile legacy manual GIR when the phone records a direction alone.
	const recordingMiss = fields.girMiss != null && !explicitGir;
	const sent = (key: keyof ScoreUpdate) => key in set || key in cleared;
	if (
		recordingMiss ||
		(playerIndex === OWNER_INDEX &&
			countsForPlayer(round.format) &&
			// MCP may have supplied a manual GIR. Preserve omitted values unless
			// a recorded direction depends on the corrected score.
			(!explicitGir || existing?.girMiss !== undefined) &&
			fields.gir === undefined &&
			(sent("strokes") || sent("putts") || sent("nr"))) ||
		(!explicitGir &&
			fields.gir !== undefined &&
			!(sent("strokes") && sent("putts")))
	) {
		const value = <K extends "strokes" | "putts">(key: K) =>
			key in cleared ? undefined : (set[key] ?? existing?.[key]);
		const strokes = value("strokes") as number | undefined;
		const putts = value("putts") as number | undefined;
		const nr = (set.nr ?? existing?.nr ?? false) as boolean;
		delete set.gir;
		delete cleared.gir;
		// Nothing GIR rests on changes: the stored GIR stays.
		const changes =
			!existing ||
			strokes !== existing.strokes ||
			putts !== existing.putts ||
			nr !== (existing.nr ?? false);
		if (changes || recordingMiss) {
			const holes = holesOfRound(round, await courseHoles(ctx, round.courseId));
			const par = holes[holeIndex].par;
			const gir = derivedGir(par, {
				strokes: strokes ?? null,
				putts: putts ?? null,
				nr,
			});
			if (gir === null) cleared.gir = undefined;
			else set.gir = gir;
		}
	}
	const storedGir = "gir" in cleared ? undefined : (set.gir ?? existing?.gir);
	if (storedGir !== false) {
		delete set.girMiss;
		cleared.girMiss = undefined;
	}
	// A miss side belongs to a missed fairway only. An older app corrects `fir`
	// without knowing `firMiss`, so it is dropped here rather than rejected.
	const fir = fields.fir === undefined ? existing?.fir : fields.fir;
	if (fir !== false) {
		delete set.firMiss;
		cleared.firMiss = undefined;
	}
	// Every save, from any device, restarts the open-round reminder (APP-2090).
	const updatedAt = Date.now();
	if (existing) {
		await ctx.db.patch(existing._id, {
			...set,
			...cleared,
			updatedAt,
			revision: revision + 1,
			operationId: replay.operationId,
		});
	} else {
		await ctx.db.insert("holeScores", {
			roundId: round._id,
			holeIndex,
			playerIndex,
			...set,
			updatedAt,
			revision: 1,
			...(replay.operationId === undefined
				? {}
				: { operationId: replay.operationId }),
		});
	}
	return true;
}

/** Why a write replayed from the phone's outbox was not stored (APP-1244). */
export type Refused = "gone" | "finished";

/**
 * A write with an `operationId` (the phone's outbox, APP-1244): it runs once
 * per key, and is refused rather than thrown when its round was deleted or
 * finished since. The outbox drops a refused write and tells the user; a
 * throw would hold up every write queued behind it. A repeat of a key that
 * already ran answers what the first run answered.
 *
 * A round that is missing or someone else's is refused before any receipt
 * is written: nothing is stored for it.
 */
export async function replayed<T>(
	ctx: MutationCtx,
	roundId: Id<"rounds">,
	operationId: string,
	payload: unknown,
	run: (round: Doc<"rounds">) => Promise<T>,
): Promise<{ refused?: Refused; value?: T }> {
	const userId = await getUserId(ctx);
	const round = await ctx.db.get(roundId);
	if (!round || round.userId !== userId) return { refused: "gone" };
	const once = await runOnce(
		ctx,
		userId,
		operationId,
		payload,
		roundId,
		async (): Promise<{ refused?: Refused; value?: T }> => {
			if (round.status !== "active") return { refused: "finished" };
			return { value: await run(round) };
		},
	);
	return once ?? {};
}

/** One hole and player whose stored result won over a replayed write. */
export type ScoreConflict = { holeIndex: number; playerIndex: number };

async function writeHole(
	ctx: MutationCtx,
	round: Doc<"rounds">,
	holeIndex: number,
	scores: ReadonlyArray<
		ScoreUpdate & {
			playerIndex: number;
			startingPar?: boolean;
			revision?: number;
			readOperationId?: string;
		}
	>,
	advanceTo: number | undefined,
	/** The save's own, from the phone's outbox: kept on each row it writes. */
	operationId?: string,
): Promise<ScoreConflict[]> {
	const seen = new Set<number>();
	for (const { playerIndex, readOperationId } of scores) {
		if (seen.has(playerIndex)) throw new Error("Duplicate playerIndex.");
		seen.add(playerIndex);
		if (readOperationId !== undefined && readOperationId.length > 200) {
			throw new ConvexError({
				code: "invalid",
				message: "readOperationId must be at most 200 characters.",
			});
		}
	}
	if (advanceTo !== undefined) assertHoleOfRound(round, advanceTo);
	const conflicts: ScoreConflict[] = [];
	for (const {
		playerIndex,
		startingPar,
		revision,
		readOperationId,
		...fields
	} of scores) {
		const stored = await writeScore(
			ctx,
			round,
			holeIndex,
			playerIndex,
			fields,
			startingPar,
			false,
			{ revision, readOperationId, operationId },
		);
		if (!stored) conflicts.push({ holeIndex, playerIndex });
	}
	if (advanceTo !== undefined) {
		await ctx.db.patch(round._id, { currentHoleIndex: advanceTo });
	}
	return conflicts;
}

/**
 * Save every player's result on one hole and, with `advanceTo`, move the
 * round to that hole: one transaction, so the phone waits for one round trip.
 * Same checks as `setCurrentHole`. Omitted fields keep their value; `null`
 * clears what can be unknown.
 *
 * From the phone's outbox (APP-1244) a save carries an `operationId`, and
 * each score the `revision` it read (and the `readOperationId` that made
 * it): a result stored since wins, and comes back in `conflicts`. Without a
 * `revision` the last write wins. Each row keeps the save's `operationId`.
 */
export const saveHole = mutation({
	args: {
		roundId: v.id("rounds"),
		holeIndex: v.number(),
		scores: v.array(
			v.object({
				playerIndex: v.number(),
				// The strokes are the sheet's untouched starting par.
				startingPar: v.optional(v.boolean()),
				revision: v.optional(v.number()),
				// The `operationId` that made the revision read (APP-2146).
				readOperationId: v.optional(v.string()),
				...scoreUpdateFields,
			}),
		),
		advanceTo: v.optional(v.number()),
		operationId: v.optional(v.string()),
	},
	handler: async (
		ctx,
		{ roundId, holeIndex, scores, advanceTo, operationId },
	): Promise<{ conflicts: ScoreConflict[]; refused?: Refused }> => {
		if (operationId === undefined) {
			const round = await requireActiveRound(ctx, roundId);
			return {
				conflicts: await writeHole(ctx, round, holeIndex, scores, advanceTo),
			};
		}
		const { refused, value } = await replayed(
			ctx,
			roundId,
			operationId,
			{ kind: "saveHole", roundId, holeIndex, scores, advanceTo },
			(round) =>
				writeHole(ctx, round, holeIndex, scores, advanceTo, operationId),
		);
		return { conflicts: value ?? [], ...(refused ? { refused } : {}) };
	},
});

export const setCurrentHole = mutation({
	args: {
		roundId: v.id("rounds"),
		holeIndex: v.number(),
		operationId: v.optional(v.string()),
	},
	handler: async (
		ctx,
		{ roundId, holeIndex, operationId },
	): Promise<{ refused?: Refused }> => {
		const move = async (round: Doc<"rounds">) => {
			assertHoleOfRound(round, holeIndex);
			await ctx.db.patch(roundId, { currentHoleIndex: holeIndex });
		};
		if (operationId === undefined) {
			await move(await requireActiveRound(ctx, roundId));
			return {};
		}
		const { refused } = await replayed(
			ctx,
			roundId,
			operationId,
			{ kind: "setCurrentHole", roundId, holeIndex },
			move,
		);
		return refused ? { refused } : {};
	},
});

/** Delete the active round with its scores and shots. */
export const abandon = mutation({
	args: { roundId: v.id("rounds") },
	handler: async (ctx, { roundId }) => {
		await requireActiveRound(ctx, roundId);
		await deleteRoundData(ctx, roundId);
	},
});

/**
 * The owner's WHS score differential for a round as it is stored now, over
 * the holes every player finished, or null where the round cannot count for
 * one (fewer than 9 such holes, among others).
 */
async function ownerDifferential(ctx: QueryCtx, round: Doc<"rounds">) {
	const [tee, allHoles, scores] = await Promise.all([
		ctx.db.get(round.teeId),
		courseHoles(ctx, round.courseId),
		roundScores(ctx, round._id),
	]);
	if (!tee) throw new Error("Tee not found.");
	const holes = holesOfRound(round, allHoles);
	const owner = round.players[OWNER_INDEX];
	return owner.playingHandicap === undefined || !countsForPlayer(round.format)
		? null
		: roundDifferential({
				holes,
				strokes: playerStrokes(holes.length, scores, OWNER_INDEX),
				playingHandicap: owner.playingHandicap,
				handicapIndex: owner.handicapIndex,
				tee,
				// A round finished early counts its complete holes (APP-2061).
				played: completedHoles(
					holes.length,
					scores,
					sideCount(round),
					round.players,
				),
			});
}

/**
 * Finish the round, also early: stamp the owner's WHS score differential,
 * where the round can count for one; holes not every player finished count
 * as not played. Totals are computed from holeScores when read. A simulated
 * round is deleted instead, so it never reaches history or the handicap.
 */
export const finish = mutation({
	args: { roundId: v.id("rounds"), operationId: v.optional(v.string()) },
	handler: async (
		ctx,
		{ roundId, operationId },
	): Promise<{ refused?: Refused }> => {
		const close = async (round: Doc<"rounds">) => {
			if (round.simulated) {
				await deleteRoundData(ctx, roundId);
				return;
			}
			const differential = await ownerDifferential(ctx, round);
			await ctx.db.patch(roundId, {
				status: "finished",
				scoreDifferential: differential,
			});
		};
		if (operationId === undefined) {
			await close(await requireActiveRound(ctx, roundId));
			return {};
		}
		// From the outbox, a round finished since is what was asked: the phone
		// treats `finished` as done.
		const { refused } = await replayed(
			ctx,
			roundId,
			operationId,
			{ kind: "finish", roundId },
			close,
		);
		return refused ? { refused } : {};
	},
});

/**
 * Finished rounds, newest first, with the owner's summary, recomputed from
 * holeScores so rounds finished before a stat existed still have it. Scrambles
 * only with `teamRounds`, and then `owner` is team 0: stats and the handicap
 * leave them out, and so do older apps, which don't know the format.
 */
export const history = query({
	args: {
		limit: v.optional(v.number()),
		teamRounds: v.optional(v.boolean()),
		/** Started at or after this time (ms), applied before `limit`. */
		from: v.optional(v.number()),
		/** Started at or before this time (ms), applied before `limit`. */
		to: v.optional(v.number()),
	},
	handler: async (ctx, args) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const rounds = await finishedRounds(ctx, userId, args);
		const holesOf = perCourse((courseId) => courseHoles(ctx, courseId));
		const nameOf = perCourse(
			async (courseId) =>
				(await ctx.db.get(courseId))?.name ?? "Unknown course",
		);

		return await Promise.all(
			rounds.map(async (round) => {
				const [courseName, holes, scores] = await Promise.all([
					nameOf(round.courseId),
					holesOf(round.courseId),
					roundScores(ctx, round._id),
				]);
				return {
					_id: round._id,
					startedAt: round.startedAt,
					courseName,
					loopLabel: round.loopLabel ?? null,
					format: round.format,
					holeCount: round.holeRefs.length,
					differential: round.scoreDifferential ?? null,
					owner: ownerRoundStats(
						holesOfRound(round, holes),
						comparedScores(round, scores),
					),
				};
			}),
		);
	},
});

/** Lightweight choices for the Stats menus, including older courses. */
export const statsIndex = query({
	args: {},
	handler: async (ctx) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const rounds = await finishedRounds(ctx, userId, { limit: Infinity });
		const nameOf = perCourse(
			async (id) => (await ctx.db.get(id))?.name ?? "Unknown course",
		);
		return Promise.all(
			rounds.map(async (r) => ({
				_id: r._id,
				startedAt: r.startedAt,
				courseId: r.courseId,
				courseName: await nameOf(r.courseId),
			})),
		);
	},
});

/** Bound score reads even when a player selects their entire history. */
export const statsBatch = query({
	args: { ids: v.array(v.id("rounds")) },
	handler: async (ctx, { ids }) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId || ids.length > 40) return [];
		const holesOf = perCourse((id) => courseHoles(ctx, id));
		const rows = [];
		for (const id of ids) {
			const r = await ctx.db.get(id);
			if (
				!r ||
				r.userId !== userId ||
				r.status !== "finished" ||
				!countsForPlayer(r.format)
			)
				continue;
			const holes = holesOfRound(r, await holesOf(r.courseId));
			const scores = await roundScores(ctx, id);
			const results = holes.flatMap(({ par }, i) => {
				const s = scoreAt(scores, i, OWNER_INDEX);
				return s
					? [
							{
								par,
								strokes: countedStrokes(s),
								gir: s.gir,
								girMiss: s.girMiss,
								bunker: s.bunker,
								fir: s.fir,
								teeClub: s.teeClub,
								teeClubId: s.teeClubId,
								teeClubDefault: s.teeClubDefault,
							},
						]
					: [];
			});
			rows.push({
				_id: id,
				holeCount: holes.length,
				owner: ownerRoundStats(holes, comparedScores(r, scores)),
				results,
			});
		}
		return rows;
	},
});

/** One of the user's rounds (any status) with course, tee, holes and scores. */
export const detail = query({
	args: { roundId: v.id("rounds") },
	handler: async (ctx, { roundId }) => {
		const round = await findOwnRound(ctx, roundId);
		return round ? assembleRound(ctx, round) : null;
	},
});

function bestRoundReader(ctx: QueryCtx) {
	const holesOf = perCourse((courseId) => courseHoles(ctx, courseId));
	return async (r: Doc<"rounds">) => {
		const [holes, scores] = await Promise.all([
			holesOf(r.courseId),
			roundScores(ctx, r._id),
		]);
		return {
			courseId: r.courseId,
			teeId: r.teeId,
			holes: holesOfRound(r, holes).map((hole, i) => {
				const score = scoreAt(scores, i, OWNER_INDEX);
				return {
					ref: hole.ref,
					par: hole.par,
					strokes: countedStrokes(score),
					putts: score?.putts,
					played: hasResult(score),
				};
			}),
		};
	};
}

// New clients compare only after the last page. Keep personalBests below for
// installed clients whose single query cannot safely read a lifetime of holes.
export const personalBestPage = query({
	args: { roundId: v.id("rounds"), paginationOpts: paginationOptsValidator },
	returns: paginationResultValidator(
		v.object({
			_id: v.id("rounds"),
			startedAt: v.number(),
			differential: v.union(v.number(), v.null()),
			courseId: v.string(),
			teeId: v.string(),
			holes: v.array(
				v.object({
					ref: v.string(),
					par: v.number(),
					strokes: v.union(v.number(), v.null()),
					putts: v.optional(v.number()),
					played: v.optional(v.boolean()),
				}),
			),
		}),
	),
	handler: async (ctx, { roundId, paginationOpts }) => {
		const round = await findOwnRound(ctx, roundId);
		if (
			round?.status !== "finished" ||
			round.simulated ||
			!countsForPlayer(round.format)
		)
			return { page: [], continueCursor: "", isDone: true };
		const result = await ctx.db
			.query("rounds")
			.withIndex("by_user_started", (q) =>
				q.eq("userId", round.userId).lte("startedAt", round.startedAt),
			)
			.order("desc")
			.paginate({
				...paginationOpts,
				numItems: Math.min(50, paginationOpts.numItems),
				maximumRowsRead: 50,
			});
		const asBest = bestRoundReader(ctx);
		const eligible = result.page.filter(
			(r) =>
				r.status === "finished" &&
				!r.simulated &&
				countsForPlayer(r.format) &&
				(r._id === roundId || r.startedAt < round.startedAt),
		);
		return {
			...result,
			page: await Promise.all(
				eligible.map(async (r) => ({
					_id: r._id,
					startedAt: r.startedAt,
					differential: r.scoreDifferential ?? null,
					...(await asBest(r)),
				})),
			),
		};
	},
});

/** The most earlier rounds personal bests compare against, so a query stays
 *  well within its read limits. Past it no bests are claimed: a lifetime
 *  record against only the newest rounds could be false. */
const BEST_WINDOW = 200;

/**
 * The personal bests a finished round set against the owner's earlier
 * rounds (APP-1250), for Round complete. Computed when read, never stored.
 * Empty for a team round, a round still being played, or someone else's.
 */
export const personalBests = query({
	args: { roundId: v.id("rounds") },
	handler: async (ctx, { roundId }) => {
		const round = await findOwnRound(ctx, roundId);
		if (round?.status !== "finished" || !countsForPlayer(round.format))
			return [];
		const asBest = bestRoundReader(ctx);
		const earlier = (
			await finishedRounds(ctx, round.userId, { limit: Infinity })
		).filter((r) => r._id !== roundId && r.startedAt < round.startedAt);
		if (earlier.length > BEST_WINDOW) return [];
		return findPersonalBests(
			await asBest(round),
			await Promise.all(earlier.map(asBest)),
		);
	},
});

/**
 * Mark a qualifying round's scores as entered in GOLF.NL, or not yet
 * (APP-1250). Refuses a round that is not qualifying.
 */
export const setQualifyingEntered = mutation({
	args: { roundId: v.id("rounds"), entered: v.boolean() },
	handler: async (ctx, { roundId, entered }) => {
		const round = await requireOwnRound(ctx, roundId);
		if (!round.qualifying) {
			throw new Refusal("This round is not a qualifying round.");
		}
		await ctx.db.patch(roundId, {
			qualifying: {
				marker: round.qualifying.marker,
				...(entered ? { enteredAt: Date.now() } : {}),
			},
		});
	},
});

/** Delete one of the user's rounds, whatever its status. */
export const remove = mutation({
	args: { roundId: v.id("rounds") },
	handler: async (ctx, { roundId }) => {
		await requireOwnRound(ctx, roundId);
		await deleteRoundData(ctx, roundId);
	},
});

/**
 * The owner's per-hole results (par + strokes, NR as null) over the latest
 * finished rounds played with their own ball — input for par-type averages and
 * the scoring distribution.
 */
export const holeResults = query({
	args: { limit: v.optional(v.number()) },
	handler: async (ctx, { limit }) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return [];
		const rounds = await finishedRounds(ctx, userId, { limit });
		const holesOf = perCourse((courseId) => courseHoles(ctx, courseId));
		const results: Array<{ par: number; strokes: number | null }> = [];
		for (const round of rounds) {
			const holes = holesOfRound(round, await holesOf(round.courseId));
			const scores = await roundScores(ctx, round._id);
			holes.forEach((hole, holeIndex) => {
				const s = scoreAt(scores, holeIndex, OWNER_INDEX);
				if (s) results.push({ par: hole.par, strokes: countedStrokes(s) });
			});
		}
		return results;
	},
});

/** The rounds `courseHoleAverages` reads: years of golf on one course, while
 *  the query stays far below Convex's read limit. */
const HOLE_AVERAGE_ROUNDS = 100;

/**
 * The owner's averages per hole on one course, from any tee, over their latest
 * finished rounds there with their own ball: the hole list on Play.
 */
export const courseHoleAverages = query({
	args: { courseId: v.id("courses") },
	handler: async (ctx, { courseId }): Promise<HoleAverages> => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return holeAverages([]);
		const rounds = (await finishedRounds(ctx, userId, { limit: Infinity }))
			.filter((round) => round.courseId === courseId && !round.simulated)
			.slice(0, HOLE_AVERAGE_ROUNDS);
		const holes = await courseHoles(ctx, courseId);
		return holeAverages(
			await Promise.all(
				rounds.map(async (round) => ({
					holes: holesOfRound(round, holes),
					scores: await roundScores(ctx, round._id),
				})),
			),
		);
	},
});

/**
 * The owner's per-hole fields of one finished round, with each marked shot's
 * distance to the green centre: the input of `@fairway/core/leak`.
 */
async function leakRound(
	ctx: QueryCtx,
	round: Doc<"rounds">,
	load: {
		holesOf: (courseId: Id<"courses">) => Promise<Doc<"holes">[]>;
		greensOf: (courseId: Id<"courses">) => Promise<Map<string, LatLng>>;
		nameOf: (courseId: Id<"courses">) => Promise<string>;
	},
): Promise<LeakRound> {
	const [courseName, allHoles, greens, scores, shots] = await Promise.all([
		load.nameOf(round.courseId),
		load.holesOf(round.courseId),
		load.greensOf(round.courseId),
		roundScores(ctx, round._id),
		ctx.db
			.query("shots")
			.withIndex("by_round", (q) => q.eq("roundId", round._id))
			.collect(),
	]);
	shots.sort((a, b) => a.markedAt - b.markedAt);
	return {
		id: round._id,
		startedAt: round.startedAt,
		courseId: round.courseId,
		courseName,
		differential: round.scoreDifferential ?? null,
		holes: holesOfRound(round, allHoles).map((hole, holeIndex) => {
			const s = scoreAt(scores, holeIndex, OWNER_INDEX);
			const green = greens.get(hole.ref);
			const marked = shots.filter(
				(shot) => shot.holeIndex === holeIndex && shot.userId === round.userId,
			);
			return {
				ref: hole.ref,
				par: hole.par,
				strokes: s?.strokes,
				putts: s?.putts,
				penalties: s?.penalties,
				nr: s?.nr,
				fir: s?.fir,
				firMiss: s?.firMiss,
				gir: s?.gir,
				// Convex leaves an `undefined` field out of the result.
				shotMeters:
					green && marked.length > 0
						? marked.map((shot) =>
								Math.round(haversineMeters(shot.position, green)),
							)
						: undefined,
			};
		}),
	};
}

/**
 * The owner's per-hole fields over their latest finished rounds played with
 * their own ball (the biggest-leak window), and `round` when asked for one of
 * their finished rounds, whether or not it is in the window. Owner only, like
 * `holeResults`.
 */
export const leakRounds = query({
	args: { roundId: v.optional(v.id("rounds")) },
	handler: async (ctx, { roundId }) => {
		const userId = await getOptionalUserId(ctx);
		if (!userId) return { rounds: [], round: null };
		const rounds = await finishedRounds(ctx, userId, { limit: LEAK_WINDOW });
		const courseOf = perCourse((courseId) => ctx.db.get(courseId));
		const holesOf = perCourse((courseId) => courseHoles(ctx, courseId));
		const load = {
			holesOf,
			greensOf: perCourse(async (courseId) => {
				const [holes, course] = await Promise.all([
					holesOf(courseId),
					courseOf(courseId),
				]);
				const fromHoles = new Map(
					holes.flatMap((h) =>
						h.ref && h.greenCentroid ? [[h.ref, h.greenCentroid] as const] : [],
					),
				);
				// Synced catalog courses store green centroids on `holes`, and
				// unmapped courses (`holesMapped === 0`) have no greens: only
				// fall back to reading polygon `holeGeometry` for older rows.
				if (fromHoles.size > 0 || course?.holesMapped === 0) return fromHoles;
				const geometry = await ctx.db
					.query("holeGeometry")
					.withIndex("by_course", (q) => q.eq("courseId", courseId))
					.collect();
				return new Map(
					geometry.flatMap((g) =>
						g.greens[0] ? [[g.ref, polygonCentroid(g.greens[0])] as const] : [],
					),
				);
			}),
			nameOf: perCourse(
				async (courseId) =>
					(await courseOf(courseId))?.name ?? "Unknown course",
			),
		};
		const asked = roundId ? await findOwnRound(ctx, roundId) : null;
		const one =
			asked?.status === "finished" && countsForPlayer(asked.format)
				? asked
				: null;
		return {
			rounds: await Promise.all(rounds.map((r) => leakRound(ctx, r, load))),
			round: one ? await leakRound(ctx, one, load) : null,
		};
	},
});

/**
 * Runs a connected-app write with its refusals as `ConvexError`s: production
 * Convex hides a plain `Error`'s text from clients, and the agent needs to
 * read why ("Course not found.", a hole without par) to fix the call.
 */
export async function withReadableErrors<T>(run: () => Promise<T>): Promise<T> {
	try {
		return await run();
	} catch (error) {
		if (!(error instanceof Refusal)) throw error;
		throw new ConvexError({ code: "invalid", message: error.message });
	}
}

/** The writes the MCP tools make; every other mutation refuses connected apps. */
const CONNECTED_WRITE = { connectedApps: "write" } as const;

/** Trimmed notes to store, `undefined` to clear; refuses overlong text. */
function cleanNotes(notes: string) {
	const text = notes.trim();
	if (text.length > ROUND_NOTES_MAX) {
		throw new Refusal(`Notes can be at most ${ROUND_NOTES_MAX} characters.`);
	}
	return text || undefined;
}

/** Each hole once, and only holes the round has. */
function assertScoredHoles(round: Doc<"rounds">, holeIndexes: number[]) {
	const seen = new Set<number>();
	for (const holeIndex of holeIndexes) {
		if (!Number.isInteger(holeIndex))
			throw new Refusal("holeIndex out of range.");
		assertHoleOfRound(round, holeIndex);
		if (seen.has(holeIndex)) throw new Refusal("Duplicate holeIndex.");
		seen.add(holeIndex);
	}
}

/** `amend`'s scores: each a hole and side of the round, at most once. */
/**
 * The stored values of the fields an amend sends, to tell whether it changed
 * any. Derived fields (GIR filled in for an old card) don't count.
 */
async function amendedCards(
	ctx: MutationCtx,
	round: Doc<"rounds">,
	scores: readonly ({
		holeIndex: number;
		playerIndex?: number;
		startingPar?: boolean;
	} & ScoreUpdate)[],
): Promise<string> {
	const cards = await Promise.all(
		scores.map(
			async ({
				holeIndex,
				playerIndex = OWNER_INDEX,
				startingPar: _,
				...fields
			}) => {
				const card = await ctx.db
					.query("holeScores")
					.withIndex("by_round_hole_player", (q) =>
						q
							.eq("roundId", round._id)
							.eq("holeIndex", holeIndex)
							.eq("playerIndex", playerIndex),
					)
					.first();
				// Which club and whether it was chosen change with the club.
				const keys = Object.keys(fields);
				if ("teeClub" in fields) keys.push("teeClubId", "teeClubDefault");
				return [...new Set(keys)].map(
					// No pick-up is stored as false or left out.
					(key) =>
						card?.[key as keyof ScoreUpdate] ?? (key === "nr" ? false : null),
				);
			},
		),
	);
	return JSON.stringify(cards);
}

function assertAmendedScores(
	round: Doc<"rounds">,
	scores: { holeIndex: number; playerIndex?: number }[],
) {
	const seen = new Set<string>();
	for (const { holeIndex, playerIndex = OWNER_INDEX } of scores) {
		if (!Number.isInteger(holeIndex))
			throw new Refusal("holeIndex out of range.");
		assertHoleOfRound(round, holeIndex);
		if (
			!Number.isInteger(playerIndex) ||
			playerIndex < 0 ||
			playerIndex >= sideCount(round)
		)
			throw new Refusal("playerIndex out of range.");
		const key = `${holeIndex}:${playerIndex}`;
		if (seen.has(key)) throw new Refusal("Duplicate holeIndex.");
		seen.add(key);
	}
}

/**
 * Record a round the user already played, finished at once with their own
 * scores (player 0 only, stroke or stableford) and the WHS differential, as
 * `finish` stamps it. Connected apps (MCP) log rounds this way: it never
 * touches the active round, and `operationId` makes a retry return the same
 * round (`receipts.ts`). The owner plays off `handicapIndex`, else the
 * profile handicap.
 */
export const logPast = mutation({
	args: {
		operationId: v.string(),
		courseId: v.id("courses"),
		teeId: v.id("tees"),
		holeRefs: v.array(v.string()),
		loopLabel: v.optional(v.string()),
		format: v.union(v.literal("stroke"), v.literal("stableford")),
		startedAt: v.number(),
		playerName: v.string(),
		handicapIndex: v.optional(v.number()),
		scores: v.array(v.object({ holeIndex: v.number(), ...loggedScoreFields })),
		notes: v.optional(v.string()),
	},
	handler: async (ctx, { operationId, ...args }) => {
		const userId = await getUserId(ctx, CONNECTED_WRITE);
		// The name comes from the caller's profile, not the request: a retry
		// that read it differently is still the same round.
		const { playerName: _, ...request } = args;
		const payload = { kind: "logPast", ...request };
		return await withReadableErrors(() =>
			withRoundReceipt(ctx, userId, operationId, payload, async () => {
				if (!Number.isFinite(args.startedAt) || args.startedAt > Date.now()) {
					throw new Refusal("A past round cannot start in the future.");
				}
				if (args.scores.length === 0) {
					throw new Refusal("A past round needs at least one score.");
				}
				const settings = await ctx.db
					.query("userSettings")
					.withIndex("by_user", (q) => q.eq("userId", userId))
					.first();
				const handicapIndex = args.handicapIndex ?? settings?.handicapIndex;
				const name = args.playerName.trim() || "You";
				const players = await checkSetup(ctx, userId, {
					...args,
					players: [{ name, handicapIndex }],
				});
				const notes =
					args.notes === undefined ? undefined : cleanNotes(args.notes);
				const roundId = await ctx.db.insert("rounds", {
					userId,
					courseId: args.courseId,
					teeId: args.teeId,
					holeRefs: args.holeRefs,
					loopLabel: args.loopLabel,
					startedAt: args.startedAt,
					format: args.format,
					status: "active",
					players,
					currentHoleIndex: 0,
					...(notes ? { notes } : {}),
				});
				const round = await ctx.db.get(roundId);
				if (!round) throw new Error("Round not found.");
				assertScoredHoles(
					round,
					args.scores.map((score) => score.holeIndex),
				);
				for (const { holeIndex, ...fields } of args.scores) {
					await writeScore(
						ctx,
						round,
						holeIndex,
						OWNER_INDEX,
						fields,
						false,
						true,
					);
				}
				await ctx.db.patch(roundId, {
					status: "finished",
					scoreDifferential: await ownerDifferential(ctx, round),
				});
				return roundId;
			}),
		);
	},
});

/**
 * Correct results on holes of one of the owner's rounds (active or finished)
 * and/or its notes (`null` clears them). A score without `playerIndex` is the
 * owner's; the app's own session may send any player's (APP-2065): the
 * owner keeps every card in their round. Connected apps keep to the owner's.
 * Per-field semantics as in `saveHole`, except that a connected app's `gir` is
 * stored as sent. A finished round's differential is
 * stamped again from the new scores, and `amendedAt` says when; points and
 * games are computed when read. Simulated rounds are not the user's record
 * and read as not found. `operationId` makes a retry a no-op, so it cannot
 * undo a change made since (`receipts.ts`).
 */
export const amend = mutation({
	args: {
		operationId: v.string(),
		roundId: v.id("rounds"),
		scores: v.optional(
			v.array(
				v.object({
					holeIndex: v.number(),
					playerIndex: v.optional(v.number()),
					// The app's untouched starting par: a stored result stays.
					startingPar: v.optional(v.boolean()),
					...scoreUpdateFields,
				}),
			),
		),
		notes: v.optional(v.union(v.string(), v.null())),
	},
	handler: async (ctx, { operationId, roundId, scores = [], notes }) => {
		const userId = await getUserId(ctx, CONNECTED_WRITE);
		const payload = { kind: "amend", roundId, scores, notes };
		await withReadableErrors(() =>
			withRoundReceipt(ctx, userId, operationId, payload, async () => {
				const round = await ctx.db.get(roundId);
				if (!round || round.userId !== userId || round.simulated) {
					throw new Refusal("Round not found.");
				}
				if (scores.length === 0 && notes === undefined) {
					throw new Refusal("Nothing to change.");
				}
				assertAmendedScores(round, scores);
				// Connected apps keep to the golfer's own card, as before, and
				// set GIR by hand; the app's sheet derives it as in play.
				const connected = await isConnectedApp(ctx);
				if (
					connected &&
					scores.some((s) => (s.playerIndex ?? OWNER_INDEX) !== OWNER_INDEX)
				) {
					throw new Refusal("Connected apps can only correct your own scores.");
				}
				const before = await amendedCards(ctx, round, scores);
				for (const {
					holeIndex,
					playerIndex = OWNER_INDEX,
					startingPar = false,
					teeClubDefault,
					teeClubId,
					...fields
				} of scores) {
					await writeScore(
						ctx,
						round,
						holeIndex,
						playerIndex,
						// A club a connected app names is the golfer's choice, found
						// in the bag by name (APP-2344).
						connected ? fields : { ...fields, teeClubDefault, teeClubId },
						startingPar,
						connected,
					);
				}
				if (notes !== undefined) {
					await ctx.db.patch(roundId, {
						notes: notes === null ? undefined : cleanNotes(notes),
					});
				}
				// Only a real change dates the round: saving what was stored
				// already leaves no "Gewijzigd op".
				if (
					round.status === "finished" &&
					scores.length > 0 &&
					(await amendedCards(ctx, round, scores)) !== before
				) {
					await ctx.db.patch(roundId, {
						scoreDifferential: await ownerDifferential(ctx, round),
						amendedAt: Date.now(),
					});
				}
				return roundId;
			}),
		);
	},
});
