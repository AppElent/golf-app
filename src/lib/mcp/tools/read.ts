import { wouldBeFromHistory } from "@fairway/core/handicap";
import { detectLoops } from "@fairway/core/loops";
import { aggregateStats } from "@fairway/core/stats";
import type { FunctionReturnType } from "convex/server";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
	defineTool,
	type FairwayBackend,
	isoTime,
	parseTimestamp,
	ToolInputError,
} from "./define";

/** Rounds the stats and date filters look through at most, newest first. */
export const HISTORY_SCAN = 200;

type HistoryRow = FunctionReturnType<typeof api.rounds.history>[number];
type RoundDetail = NonNullable<FunctionReturnType<typeof api.rounds.detail>>;

function displayName(info: Record<string, unknown> | undefined) {
	if (typeof info?.name === "string" && info.name) return info.name;
	const parts = [info?.given_name, info?.family_name].filter(
		(part): part is string => typeof part === "string" && part.length > 0,
	);
	return parts.join(" ") || undefined;
}

/** The owner's playing name on a new round: first name, as the phone uses. */
export function playerName(info: Record<string, unknown> | undefined) {
	if (typeof info?.given_name === "string" && info.given_name)
		return info.given_name;
	return displayName(info)?.split(" ")[0] ?? "You";
}

export async function handicapSummary(backend: FairwayBackend) {
	const [settings, history] = await Promise.all([
		backend.query(api.settings.get, {}),
		backend.query(api.rounds.history, {}),
	]);
	const wouldBe = wouldBeFromHistory(history);
	return {
		profileHandicapIndex: settings.handicapIndex,
		wouldBeIndex: wouldBe.index,
		countedDifferentials: wouldBe.counted,
		units: settings.units,
		homeCourseId: settings.homeCourseId,
	};
}

function dateRange(from: string | undefined, to: string | undefined) {
	const start = from === undefined ? -Infinity : parseTimestamp(from, "from");
	// A bare date for `to` includes that whole day.
	const end =
		to === undefined
			? Infinity
			: parseTimestamp(to, "to") +
				(/^\d{4}-\d{2}-\d{2}$/.test(to) ? 86_400_000 - 1 : 0);
	if (start > end) throw new ToolInputError("from must not be after to.");
	return {
		// Convex bounds the period before HISTORY_SCAN, so older rounds stay reachable.
		bounds: {
			...(from === undefined ? {} : { from: start }),
			...(to === undefined ? {} : { to: end }),
		},
		inRange: (row: { startedAt: number }) =>
			row.startedAt >= start && row.startedAt <= end,
	};
}

function roundSummary(row: HistoryRow) {
	return {
		roundId: row._id,
		playedAt: isoTime(row.startedAt),
		courseName: row.courseName,
		loopLabel: row.loopLabel,
		format: row.format,
		holeCount: row.holeCount,
		strokes: row.owner.strokes,
		vsPar: row.owner.vsPar,
		putts: row.owner.putts,
		scoreDifferential: row.differential,
	};
}

/** A round as tools return it: holes in card order, `hole` counted from 1. */
export function roundView(detail: RoundDetail) {
	const { round, course, tee, holes, scores } = detail;
	return {
		roundId: round._id,
		status: round.status,
		playedAt: isoTime(round.startedAt),
		course: { courseId: course._id, name: course.name },
		tee: {
			teeId: tee._id,
			name: tee.name,
			courseRating: tee.courseRating,
			slopeRating: tee.slopeRating,
		},
		loopLabel: round.loopLabel ?? null,
		format: round.format,
		players: round.players.map((player, index) => ({
			player: index,
			name: player.name,
			handicapIndex: player.handicapIndex ?? null,
			playingHandicap: player.playingHandicap ?? null,
		})),
		scoreDifferential: round.scoreDifferential ?? null,
		notes: round.notes ?? null,
		holes: holes.map((hole, holeIndex) => ({
			hole: holeIndex + 1,
			ref: hole.ref,
			par: hole.par,
			strokeIndex: hole.strokeIndex,
			lengthMeters: hole.lengthMeters ?? null,
			scores: scores
				.filter((score) => score.holeIndex === holeIndex)
				.sort((a, b) => a.playerIndex - b.playerIndex)
				.map(({ playerIndex, holeIndex: _, roundId: __, ...fields }) => {
					// The bag club's id is the server's own grouping key (APP-2344).
					const {
						_id,
						_creationTime,
						updatedAt: ___,
						teeClubId: ____,
						...result
					} = fields;
					return { player: playerIndex, ...result };
				}),
		})),
	};
}

export async function loadRound(backend: FairwayBackend, roundId: string) {
	const detail = await backend
		.query(api.rounds.detail, { roundId: roundId as Id<"rounds"> })
		.catch(() => null);
	// Simulated rounds are practice, not the golfer's record.
	if (!detail || detail.round.simulated)
		throw new ToolInputError("Round not found. Use an id from list_rounds.");
	return detail;
}

const dateInput = z
	.string()
	.optional()
	.describe(
		"ISO 8601 date or time; a bare YYYY-MM-DD for `to` includes that day",
	);

export const readTools = [
	defineTool({
		name: "get_current_user",
		title: "Get current user",
		description:
			"Return who this connection acts for (Fairway user ID, name, email), the access it was granted, the profile handicap index, the would-be handicap index from the latest rounds, and the server's current time. Call it to resolve 'today' and before logging a round.",
		access: "read",
		input: {},
		async run(_, { access, userInfo, now, backend }) {
			const [info, handicap] = await Promise.all([
				userInfo().catch(() => undefined),
				handicapSummary(backend),
			]);
			return {
				userId: access.userId,
				name: displayName(info),
				email: typeof info?.email === "string" ? info.email : undefined,
				scopes: [...access.scopes].sort(),
				serverTime: now().toISOString(),
				...handicap,
			};
		},
	}),
	defineTool({
		name: "list_courses",
		title: "List courses",
		description:
			"List the courses the user can play: Fairway's catalog and their own course copies. Filter by name or city with `query`.",
		access: "read",
		input: {
			query: z
				.string()
				.max(100)
				.optional()
				.describe("Part of the course name or city"),
		},
		async run({ query }, { backend }) {
			const needle = query?.trim().toLowerCase();
			const courses = (await backend.query(api.courses.list, {}))
				.filter(
					(course) =>
						!needle ||
						course.name.toLowerCase().includes(needle) ||
						course.city?.toLowerCase().includes(needle),
				)
				.map((course) => ({
					courseId: course._id,
					name: course.name,
					city: course.city ?? null,
					ownCopy: course.ownerId !== undefined,
				}));
			return { courses };
		},
	}),
	defineTool({
		name: "get_course",
		title: "Get course",
		description:
			"One course with its tees (course and slope rating), its holes (par, stroke index, length in meters) and its loops: the `holeRefs` a 9- or 18-hole round plays.",
		access: "read",
		input: { courseId: z.string().min(1).describe("From list_courses") },
		async run({ courseId }, { backend }) {
			const course = await backend
				.query(api.courses.get, { courseId: courseId as Id<"courses"> })
				.catch(() => null);
			if (!course)
				throw new ToolInputError(
					"Course not found. Use an id from list_courses.",
				);
			const loops = detectLoops(course.holes);
			const playable = course.holes.flatMap((h) => (h.ref ? [h.ref] : []));
			return {
				courseId: course.course._id,
				name: course.course.name,
				city: course.course.city ?? null,
				ownCopy: course.course.ownerId !== undefined,
				tees: course.tees.map((tee) => ({
					teeId: tee._id,
					name: tee.name,
					color: tee.color ?? null,
					courseRating: tee.courseRating,
					slopeRating: tee.slopeRating,
				})),
				holes: course.holes.map((hole) => ({
					ref: hole.ref ?? null,
					number: hole.number,
					par: hole.par ?? null,
					strokeIndex: hole.strokeIndex ?? null,
					lengthMeters: hole.lengthMeters ?? null,
				})),
				loops: [
					...loops.map((loop) => ({ label: loop.label, holeRefs: loop.refs })),
					...(loops.length > 1
						? [{ label: "All holes", holeRefs: playable }]
						: []),
				],
			};
		},
	}),
	defineTool({
		name: "list_rounds",
		title: "List rounds",
		description:
			"The user's finished rounds, newest first, with the owner's strokes, score to par, putts and WHS score differential. Filter by `from` and `to`. A round in progress is not listed.",
		access: "read",
		input: {
			from: dateInput,
			to: dateInput,
			limit: z.number().int().min(1).max(100).optional().describe("Default 20"),
		},
		async run({ from, to, limit = 20 }, { backend }) {
			const { bounds, inRange } = dateRange(from, to);
			const rows = await backend.query(api.rounds.history, {
				...bounds,
				limit: HISTORY_SCAN,
				teamRounds: true,
			});
			const matching = rows.filter(inRange);
			return {
				rounds: matching.slice(0, limit).map(roundSummary),
				more: matching.length > limit,
			};
		},
	}),
	defineTool({
		name: "get_round",
		title: "Get round",
		description:
			"One round with its course, tee, players, notes and every hole's par, stroke index and scores (strokes, putts, fairway, green in regulation, bunker, penalties, teeClub = the club off the tee on a par 4 or 5, teeClubDefault = true when the app saved its starting club without the golfer choosing it, so Stats skip it, nr = picked up). `hole` counts from 1 in playing-card order.",
		access: "read",
		input: { roundId: z.string().min(1).describe("From list_rounds") },
		async run({ roundId }, { backend }) {
			return roundView(await loadRound(backend, roundId));
		},
	}),
	defineTool({
		name: "get_stats",
		title: "Get stats",
		description:
			"Stats over the user's finished rounds in a period (default: all; at most the latest 200 in the period): rounds per month, average score and score to par per 18 and per 9 holes, putts per 18, fairways and greens hit, the best round, and the handicap summary.",
		access: "read",
		input: { from: dateInput, to: dateInput },
		async run({ from, to }, { backend }) {
			const { bounds, inRange } = dateRange(from, to);
			const [rows, handicap] = await Promise.all([
				backend.query(api.rounds.history, { ...bounds, limit: HISTORY_SCAN }),
				handicapSummary(backend),
			]);
			const rounds = rows.filter(inRange);
			const roundsPerMonth: Record<string, number> = {};
			for (const row of rounds) {
				const month = new Date(row.startedAt).toISOString().slice(0, 7);
				roundsPerMonth[month] = (roundsPerMonth[month] ?? 0) + 1;
			}
			const best = (holeCount: number) => {
				const [top] = rounds
					.filter((row) => row.holeCount === holeCount)
					.sort((a, b) => a.owner.vsPar - b.owner.vsPar);
				return top ? roundSummary(top) : null;
			};
			return {
				...aggregateStats(rounds),
				roundsPerMonth,
				bestRound18: best(18),
				bestRound9: best(9),
				handicap,
			};
		},
	}),
];
