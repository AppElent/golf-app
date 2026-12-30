import { ROUND_NOTES_MAX, TEE_CLUB_MAX } from "@fairway/core/round";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { defineTool, parseTimestamp, ToolInputError } from "./define";
import { loadRound, playerName, roundView } from "./read";

const hole = z
	.number()
	.int()
	.min(1)
	.max(36)
	.describe("Position in the round's holes, counting from 1");

/** One hole's result; the names match get_round. */
const resultFields = {
	strokes: z.number().int().min(1).max(20),
	putts: z.number().int().min(0).max(10),
	fir: z.boolean().describe("Fairway hit (par 4 and 5 only)"),
	firMiss: z
		.enum(["left", "right"])
		.describe("Side of a missed fairway, only with fir false"),
	gir: z.boolean().describe("Green in regulation"),
	bunker: z.boolean().describe("Was in a bunker on this hole"),
	teeClub: z
		.string()
		.trim()
		.min(1)
		.max(TEE_CLUB_MAX)
		.describe(
			"Club off the tee, par 4 and 5 only, as named in the bag (e.g. Driver, 3w)",
		),
};

const logScore = z.object({
	hole,
	strokes: resultFields.strokes.optional(),
	putts: resultFields.putts.optional(),
	fir: resultFields.fir.optional(),
	firMiss: resultFields.firMiss.optional(),
	gir: resultFields.gir.optional(),
	bunker: resultFields.bunker.optional(),
	teeClub: resultFields.teeClub.optional(),
	penalties: z.number().int().min(0).max(10).optional(),
	nr: z.boolean().optional().describe("Picked up: no score on this hole"),
});

const updateScore = z.object({
	hole,
	strokes: resultFields.strokes.nullable().optional(),
	putts: resultFields.putts.nullable().optional(),
	fir: resultFields.fir.nullable().optional(),
	firMiss: resultFields.firMiss.nullable().optional(),
	gir: resultFields.gir.nullable().optional(),
	bunker: resultFields.bunker.nullable().optional(),
	teeClub: resultFields.teeClub.nullable().optional(),
	penalties: z.number().int().min(0).max(10).optional(),
	nr: z.boolean().optional().describe("Picked up: no score on this hole"),
});

const notes = z.string().max(ROUND_NOTES_MAX);

const idempotencyKey = z
	.string()
	.min(1)
	.max(100)
	.describe(
		"A fresh UUID for this write; reuse it only to retry this same call",
	);

/** `hole` (from 1) to Convex's `holeIndex` (from 0). */
function toHoleIndex<T extends { hole: number }>({ hole, ...fields }: T) {
	return { holeIndex: hole - 1, ...fields };
}

function totalStrokes(scores: { strokes?: number | null }[]) {
	return scores.reduce((sum, score) => sum + (score.strokes ?? 0), 0);
}

export const writeTools = [
	defineTool({
		name: "log_past_round",
		title: "Log past round",
		description:
			"Record a round the user already played, with their own scores per hole, as a finished round in their history (it counts for the would-be handicap like a round played in the app). Get courseId, teeId and holeRefs from get_course. Only the user's own scores; stroke or stableford.",
		access: "write",
		annotations: { idempotentHint: true },
		input: {
			idempotencyKey,
			courseId: z.string().min(1),
			teeId: z.string().min(1),
			holeRefs: z
				.array(z.string().min(1))
				.min(1)
				.max(36)
				.describe("The holes played, in order: a loop from get_course"),
			playedAt: z
				.string()
				.describe("ISO 8601 start time of the round, in the past"),
			format: z
				.enum(["stroke", "stableford"])
				.optional()
				.describe("Default stableford"),
			handicapIndex: z
				.number()
				.min(-10)
				.max(54)
				.optional()
				.describe("Index played off; default the profile handicap"),
			scores: z.array(logScore).min(1).max(36),
			notes: notes.optional(),
		},
		async confirm(input, { backend }) {
			const course = await backend
				.query(api.courses.get, {
					courseId: input.courseId as Id<"courses">,
				})
				.catch(() => null);
			if (!course)
				throw new ToolInputError(
					"Course not found. Use an id from list_courses.",
				);
			const tee = course.tees.find((t) => t._id === input.teeId);
			const day = new Date(parseTimestamp(input.playedAt, "playedAt"))
				.toISOString()
				.slice(0, 10);
			return `Log a ${input.holeRefs.length}-hole ${input.format ?? "stableford"} round at ${course.course.name}${tee ? ` (${tee.name})` : ""} on ${day}: ${totalStrokes(input.scores)} strokes over ${input.scores.length} holes?`;
		},
		async run(input, { backend, userInfo }) {
			const startedAt = parseTimestamp(input.playedAt, "playedAt");
			const info = await userInfo().catch(() => undefined);
			const roundId = await backend.mutation(api.rounds.logPast, {
				operationId: `mcp:${input.idempotencyKey}`,
				courseId: input.courseId as Id<"courses">,
				teeId: input.teeId as Id<"tees">,
				holeRefs: input.holeRefs,
				format: input.format ?? "stableford",
				startedAt,
				playerName: playerName(info),
				handicapIndex: input.handicapIndex,
				scores: input.scores.map(toHoleIndex),
				notes: input.notes,
			});
			return roundView(await loadRound(backend, roundId));
		},
	}),
	defineTool({
		name: "update_round",
		title: "Update round",
		description:
			"Correct the user's own scores on holes of one of their rounds, or its notes. Fields left out keep their value; null clears strokes, putts, fir, firMiss, gir, bunker or teeClub; a teeClub set here counts as the golfer's choice in Stats; notes null clears the notes. A finished round's score differential is recomputed. A retry with the same idempotencyKey changes nothing again.",
		access: "write",
		annotations: { idempotentHint: true },
		input: {
			idempotencyKey,
			roundId: z.string().min(1).describe("From list_rounds"),
			scores: z.array(updateScore).max(36).optional(),
			notes: notes.nullable().optional(),
		},
		async confirm({ roundId, scores = [], notes }, { backend }) {
			const round = roundView(await loadRound(backend, roundId));
			const day = round.playedAt?.slice(0, 10);
			const changes = [
				...(scores.length > 0
					? [
							`scores on hole${scores.length > 1 ? "s" : ""} ${scores.map((s) => s.hole).join(", ")}`,
						]
					: []),
				...(notes === undefined
					? []
					: [notes === null ? "clear the notes" : "the notes"]),
			];
			return `Update ${changes.join(" and ")} of the round at ${round.course.name} on ${day}?`;
		},
		async run({ idempotencyKey, roundId, scores = [], notes }, { backend }) {
			if (scores.length === 0 && notes === undefined)
				throw new ToolInputError("Give scores or notes to change.");
			await loadRound(backend, roundId);
			await backend.mutation(api.rounds.amend, {
				operationId: `mcp:${idempotencyKey}`,
				roundId: roundId as Id<"rounds">,
				scores: scores.map(toHoleIndex),
				notes,
			});
			return roundView(await loadRound(backend, roundId));
		},
	}),
];
