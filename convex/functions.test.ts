// @vitest-environment edge-runtime
/// <reference types="vite/client" />
/**
 * Convex functions against an in-memory backend (convex-test): the auth and
 * ownership rules every per-user function relies on, a round from start to
 * history, and the catalog sync's idempotence.
 */

import type { HoleResult } from "@fairway/core/competition";
import { collectExport, type DataExport } from "@fairway/core/data-export";
import { roundDifferential, wouldBeFromHistory } from "@fairway/core/handicap";
import { matchStanding } from "@fairway/core/match-play";
import { playerStrokes } from "@fairway/core/round";
import { type BestRound, personalBests } from "@fairway/core/round-complete";
import { MAX_SCORECARD_COURSES } from "@fairway/core/scorecard";
import { stablefordTotal } from "@fairway/core/scoring";
import { aggregateStats } from "@fairway/core/stats";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { convexTest } from "convex-test";
import { Webhook } from "svix";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id, TableNames } from "./_generated/dataModel";
import { COUNT_KEYS, type PortalExportPage } from "./accountPortal";
import { CATALOG } from "./catalog";
import { catalogGeometryRows } from "./catalog/geometry.files";
import { historyLimits } from "./clubs";
import { geometryChanges } from "./courseCatalog";
import { Refusal, withReadableErrors } from "./rounds";
import schema from "./schema";
import * as seed from "./seed";
import * as seedPreview from "./seedPreview";
import {
	OWNED_TABLES,
	PURGE_BATCH,
	purgeUserData,
	USER_DATA,
} from "./userData";

// Function modules plus `_generated`, which convex-test uses to find the root.
const modules = import.meta.glob([
	"./**/*.ts",
	"./_generated/*.js",
	"!./**/*.d.ts",
	"!./**/*.test.ts",
]);

const newBackend = () => convexTest(schema, modules);
type Backend = ReturnType<typeof newBackend>;

/** What `pnpm courses:sync` does: `convex import --replace` of the geometry
 *  files into catalogGeometry, then the sync. */
async function syncCatalog(t: Backend) {
	await t.run(async (ctx) => {
		for (const row of await ctx.db.query("catalogGeometry").collect()) {
			await ctx.db.delete(row._id);
		}
		for (const row of catalogGeometryRows()) {
			await ctx.db.insert("catalogGeometry", row);
		}
	});
	return await t.action(internal.courseCatalog.sync, {});
}

const ALICE = { subject: "user_alice" };
const BOB = { subject: "user_bob" };

async function setup() {
	const t = convexTest(schema, modules);
	await syncCatalog(t);
	const alice = t.withIdentity(ALICE);
	const [summary] = await alice.query(api.courses.list, {});
	const course = await alice.query(api.courses.get, {
		courseId: summary._id,
	});
	if (!course) throw new Error("catalog course missing");
	return { t, alice, bob: t.withIdentity(BOB), course };
}

async function startRound(
	who: Awaited<ReturnType<typeof setup>>["alice"],
	course: NonNullable<Awaited<ReturnType<typeof setup>>["course"]>,
	holeCount = 9,
) {
	return await who.mutation(api.rounds.start, {
		courseId: course.course._id,
		teeId: course.tees[0]._id,
		holeRefs: course.holes
			.slice(0, holeCount)
			.flatMap((h) => (h.ref ? [h.ref] : [])),
		format: "stroke",
		players: [{ name: "Alice", handicapIndex: 18 }],
	});
}

/** One player's result on one hole, through the phone's `saveHole`. */
async function saveScore(
	who: Awaited<ReturnType<typeof setup>>["alice"],
	{
		roundId,
		holeIndex,
		playerIndex,
		...fields
	}: Omit<
		FunctionArgs<typeof api.rounds.saveHole>["scores"][number],
		"playerIndex"
	> & {
		roundId: Id<"rounds">;
		holeIndex: number;
		playerIndex: number;
	},
) {
	return await who.mutation(api.rounds.saveHole, {
		roundId,
		holeIndex,
		scores: [{ playerIndex, ...fields }],
	});
}

describe("private course hole notes", () => {
	it("rejects retired or missing holes and writes by connected apps", async () => {
		const { alice, course, t } = await setup();
		const args = {
			courseId: course.course._id,
			holeNumber: course.holes[0].number,
			text: "Oak",
		};
		const writer = t.withIdentity({
			...ALICE,
			client_id: "client_claude",
			scope: "fairway:read fairway:write",
		});
		await expect(
			writer.mutation(api.courses.saveHoleNote, args),
		).rejects.toThrow(/readOnly/);
		await t.run((ctx) => ctx.db.patch(course.holes[0]._id, { retired: true }));
		await expect(
			alice.mutation(api.courses.saveHoleNote, args),
		).rejects.toThrow(/invalidHoleNote/);
		await t.run((ctx) => ctx.db.delete(course.holes[0]._id));
		await expect(
			alice.mutation(api.courses.saveHoleNote, args),
		).rejects.toThrow(/invalidHoleNote/);
	});
	it("isolates golfers, courses and holes, upserts and clears without a round", async () => {
		const { alice, bob, t, course } = await setup();
		const args = { courseId: course.course._id };
		const first = { ...args, holeNumber: 1, text: "Oak" };
		await alice.mutation(api.courses.saveHoleNote, first);
		expect(await bob.query(api.courses.holeNotes, args)).toEqual([]);
		expect(await t.query(api.courses.holeNotes, args)).toEqual([]);
		await expect(t.mutation(api.courses.saveHoleNote, first)).rejects.toThrow();
		await bob.mutation(api.courses.saveHoleNote, { ...first, text: "Lake" });
		await alice.mutation(api.courses.saveHoleNote, {
			...first,
			text: " Left ",
		});
		await alice.mutation(api.courses.saveHoleNote, { ...first, holeNumber: 2 });
		expect(await alice.query(api.courses.holeNotes, args)).toEqual([
			{ holeNumber: 1, text: "Left" },
			{ holeNumber: 2, text: "Oak" },
		]);
		await alice.mutation(api.courses.saveHoleNote, { ...first, text: " " });
		expect(await alice.query(api.courses.holeNotes, args)).toEqual([
			{ holeNumber: 2, text: "Oak" },
		]);
		expect(await bob.query(api.courses.holeNotes, args)).toEqual([
			{ holeNumber: 1, text: "Lake" },
		]);
		const courseId = await alice.mutation(api.courses.fork, args);
		expect(await alice.query(api.courses.holeNotes, { courseId })).toEqual([]);
		await alice.mutation(api.courses.saveHoleNote, {
			...first,
			courseId,
			text: "a".repeat(280),
		});
		await expect(
			bob.mutation(api.courses.saveHoleNote, { ...first, courseId }),
		).rejects.toThrow();
		expect(await bob.query(api.courses.holeNotes, { courseId })).toEqual([]);
		for (const invalid of [
			{ holeNumber: 0 },
			{ holeNumber: 1.5 },
			{ holeNumber: 19 },
			{ text: "a".repeat(281) },
		]) {
			await expect(
				alice.mutation(api.courses.saveHoleNote, { ...first, ...invalid }),
			).rejects.toThrow();
		}
		await alice.mutation(api.courses.remove, { courseId });
		expect(
			await t.run((ctx) => ctx.db.query("holeNotes").collect()),
		).toHaveLength(2);
	});
});

describe("auth", () => {
	it("refuses per-user writes without a session", async () => {
		const t = convexTest(schema, modules);
		await expect(t.mutation(api.account.deleteMyData, {})).rejects.toThrow(
			"Not signed in.",
		);
	});

	it("answers live reads empty without a session, never another user's data", async () => {
		// Convex re-runs a screen's subscriptions without an identity when the
		// Clerk token lapses (APP-249): they answer empty rather than throw.
		const { t, alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await alice.mutation(api.clubs.create, { name: "7i", carryMeters: 150 });
		await alice.mutation(api.shots.mark, {
			roundId,
			holeIndex: 0,
			position: { lat: 51.6, lng: 4.87 },
		});
		await alice.mutation(api.settings.update, { units: "yd" });

		expect(await t.query(api.rounds.active, {})).toBeNull();
		expect(await t.query(api.rounds.activeSimulation, {})).toBeNull();
		expect(await t.query(api.rounds.detail, { roundId })).toBeNull();
		expect(
			await t.query(api.rounds.lastTee, { courseId: course.course._id }),
		).toBeNull();
		expect(await t.query(api.rounds.history, {})).toEqual([]);
		expect(await t.query(api.rounds.holeResults, {})).toEqual([]);
		expect(await t.query(api.shots.forRound, { roundId })).toBeNull();
		expect(await t.query(api.shots.mine, {})).toEqual([]);
		expect(await t.query(api.clubs.list, {})).toEqual([]);
		expect(await t.query(api.settings.get, {})).toEqual({
			units: "m",
			homeCourseId: null,
			handicapIndex: null,
		});
		await expect(
			t.mutation(api.shots.mark, {
				roundId,
				holeIndex: 0,
				position: { lat: 51.6, lng: 4.87 },
			}),
		).rejects.toThrow("Not signed in.");
		await expect(t.mutation(api.rounds.abandon, { roundId })).rejects.toThrow(
			"Not signed in.",
		);
	});

	it("refuses course writes without a session", async () => {
		const { t, course } = await setup();
		const courseId = course.course._id;
		const writes = [
			t.mutation(api.courses.fork, { courseId }),
			t.mutation(api.courses.updateMeta, { courseId, name: "x" }),
			t.mutation(api.courses.upsertTee, {
				courseId,
				name: "x",
				courseRating: 70,
				slopeRating: 120,
			}),
			t.mutation(api.courses.upsertHole, {
				holeId: course.holes[0]._id,
				par: 3,
			}),
			t.mutation(api.courses.remove, { courseId }),
			t.mutation(api.courses.suggest, { courseId, message: "x" }),
		];
		for (const write of writes)
			await expect(write).rejects.toThrow("Not signed in.");
	});

	it("keeps the seed entry points internal", () => {
		for (const fn of [seed.seedDummyData, seedPreview.seedPreview]) {
			expect(fn.isInternal).toBe(true);
		}
	});
});

describe("rounds", () => {
	it("keeps a round's handicap on the round, not the profile", async () => {
		const { alice, course } = await setup();
		await alice.mutation(api.settings.update, { handicapIndex: 12.4 });
		await startRound(alice, course);

		const active = await alice.query(api.rounds.active, {});
		expect(active?.round.players[0].handicapIndex).toBe(18);
		expect((await alice.query(api.settings.get, {})).handicapIndex).toBe(12.4);
	});

	it("leaves an empty profile handicap empty on a round start", async () => {
		const { alice, course } = await setup();
		await startRound(alice, course);
		expect((await alice.query(api.settings.get, {})).handicapIndex).toBeNull();
	});

	it("plays a round from start to history", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);

		const active = await alice.query(api.rounds.active, {});
		expect(active?.round._id).toBe(roundId);
		expect(active?.round.players[0].playingHandicap).toBeTypeOf("number");

		for (const [holeIndex, hole] of active?.holes.entries() ?? []) {
			await saveScore(alice, {
				roundId,
				holeIndex,
				playerIndex: 0,
				strokes: hole.par + 1,
				putts: 2,
			});
		}
		const parTotal = active?.holes.reduce((sum, h) => sum + h.par, 0) ?? 0;
		await alice.mutation(api.rounds.finish, { roundId });

		expect(await alice.query(api.rounds.active, {})).toBeNull();
		const history = await alice.query(api.rounds.history, {});
		expect(history.map((r) => r._id)).toEqual([roundId]);
		expect(history[0].owner.strokes).toBe(parTotal + 9);
		expect(history[0].differential).toBeTypeOf("number");
	});

	it("leaves a picked-up hole's putts out of putts per 18 (APP-946)", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		for (let holeIndex = 0; holeIndex < 9; holeIndex++) {
			await alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex,
				scores: [
					// Hole 1 picked up after four putts the owner still entered.
					holeIndex === 0
						? { playerIndex: 0, nr: true, putts: 4 }
						: { playerIndex: 0, strokes: 5, putts: 2 },
				],
			});
		}
		await alice.mutation(api.rounds.finish, { roundId });
		const [row] = await alice.query(api.rounds.history, {});
		expect(row.owner).toMatchObject({ putts: 16, holesWithPutts: 8 });
		expect(aggregateStats([row]).puttsPer18).toBe(36);
	});

	it("remembers the tee of the latest real round on a course", async () => {
		const { t, alice, bob, course } = await setup();
		const courseId = course.course._id;
		const holeRefs = course.holes
			.slice(0, 9)
			.flatMap((h) => (h.ref ? [h.ref] : []));
		const play = async (teeIndex: number, simulated?: boolean) => {
			const tee = course.tees[teeIndex] ?? course.tees[0];
			const roundId = await alice.mutation(api.rounds.start, {
				courseId,
				teeId: tee._id,
				holeRefs,
				format: "stroke",
				players: [{ name: "Alice" }],
				simulated,
			});
			return { roundId, teeId: tee._id };
		};
		expect(await alice.query(api.rounds.lastTee, { courseId })).toBeNull();
		expect(course.tees.length).toBeGreaterThan(1);

		const first = await play(0);
		await alice.mutation(api.rounds.finish, { roundId: first.roundId });
		const second = await play(course.tees.length - 1);
		expect(await alice.query(api.rounds.lastTee, { courseId })).toBe(
			second.teeId,
		);

		// A simulation beside it doesn't count.
		await play(0, true);
		expect(await alice.query(api.rounds.lastTee, { courseId })).toBe(
			second.teeId,
		);
		expect(await bob.query(api.rounds.lastTee, { courseId })).toBeNull();

		// A retired tee falls back to the app's default.
		await t.run((ctx) => ctx.db.patch(second.teeId, { retired: true }));
		expect(await alice.query(api.rounds.lastTee, { courseId })).toBeNull();
	});

	it("lists earlier guests once each, newest first (APP-1247)", async () => {
		const { t, alice, bob, course } = await setup();
		const courseId = course.course._id;
		const holeRefs = course.holes
			.slice(0, 9)
			.flatMap((h) => (h.ref ? [h.ref] : []));
		const play = async (
			at: number,
			players: { name: string; handicapIndex?: number }[],
			simulated?: boolean,
		) => {
			const roundId = await alice.mutation(api.rounds.start, {
				courseId,
				teeId: course.tees[0]._id,
				holeRefs,
				format: "stroke",
				players: [{ name: "Alice" }, ...players],
				simulated,
			});
			await t.run((ctx) => ctx.db.patch(roundId, { startedAt: at }));
			if (!simulated) await alice.mutation(api.rounds.finish, { roundId });
		};
		expect(await alice.query(api.rounds.recentGuests, {})).toEqual([]);
		await play(1_000, [
			{ name: "Jan", handicapIndex: 20.1 },
			{ name: "Gast 3" },
		]);
		await play(2_000, [
			{ name: " jan ", handicapIndex: 18.4 },
			{ name: "Piet" },
		]);
		await play(3_000, [{ name: "Sim", handicapIndex: 5 }], true);

		expect(await alice.query(api.rounds.recentGuests, {})).toEqual([
			{ name: "jan", handicapIndex: 18.4, lastUsed: 2_000 },
			{ name: "Piet", handicapIndex: null, lastUsed: 2_000 },
		]);
		expect(await bob.query(api.rounds.recentGuests, {})).toEqual([]);
	});

	describe("formats", () => {
		const names = ["Alice", "Carol", "Dan", "Erin"];
		type StartArgs = FunctionArgs<typeof api.rounds.start>;
		const starter =
			({ alice, course }: Awaited<ReturnType<typeof setup>>) =>
			(
				playerCount: number,
				format: StartArgs["format"],
				rest: Partial<StartArgs> = {},
			) =>
				alice.mutation(api.rounds.start, {
					courseId: course.course._id,
					teeId: course.tees[0]._id,
					holeRefs: course.holes
						.slice(0, 9)
						.flatMap((h) => (h.ref ? [h.ref] : [])),
					format,
					players: names
						.slice(0, playerCount)
						.map((name) => ({ name, handicapIndex: 18 })),
					...rest,
				});
		const team = (...playerIndexes: number[]) => ({ playerIndexes });

		it("starts with the options and teams it is played with", async () => {
			const context = await setup();
			const start = starter(context);
			const { alice } = context;
			const roundId = await start(2, "match", {
				formatOptions: { scoring: "gross" },
			});
			expect((await alice.query(api.rounds.active, {}))?.round).toMatchObject({
				format: "match",
				formatOptions: { scoring: "gross" },
			});
			await alice.mutation(api.rounds.abandon, { roundId });

			const skins = await start(4, "skins", {
				formatOptions: { scoring: "net", carryOver: false },
			});
			await alice.mutation(api.rounds.abandon, { roundId: skins });
			const sixes = await start(3, "sixes");
			await alice.mutation(api.rounds.abandon, { roundId: sixes });

			await start(4, "scramble", { teams: [team(0, 3), team(1, 2)] });
			expect((await alice.query(api.rounds.active, {}))?.round.teams).toEqual([
				team(0, 3),
				team(1, 2),
			]);
		});

		it("refuses players, options and teams a format isn't played with", async () => {
			const start = starter(await setup());
			const misfit = "does not fit the number of players";
			await expect(start(3, "match")).rejects.toThrow(misfit);
			await expect(start(1, "skins")).rejects.toThrow(misfit);
			await expect(start(2, "sixes")).rejects.toThrow(misfit);
			await expect(start(1, "scramble", { teams: [team(0)] })).rejects.toThrow(
				misfit,
			);
			await expect(
				start(2, "stroke", { formatOptions: { scoring: "net" } }),
			).rejects.toThrow("no options");
			await expect(
				start(2, "match", {
					formatOptions: { scoring: "net", carryOver: true },
				}),
			).rejects.toThrow("Only skins carry over");
			await expect(start(2, "skins", { teams: [team(0, 1)] })).rejects.toThrow(
				"Only a scramble has teams",
			);
			const teams = "one or two complete teams";
			await expect(start(2, "scramble")).rejects.toThrow(teams);
			await expect(
				start(4, "scramble", { teams: [team(1, 2), team(0, 3)] }),
			).rejects.toThrow(teams);
			await expect(
				start(3, "scramble", { teams: [team(0, 1), team(2)] }),
			).rejects.toThrow(teams);
		});

		it("keeps a match in the stats and the handicap", async () => {
			const context = await setup();
			const { alice } = context;
			const roundId = await starter(context)(2, "match");
			for (let holeIndex = 0; holeIndex < 9; holeIndex++) {
				await alice.mutation(api.rounds.saveHole, {
					roundId,
					holeIndex,
					scores: [
						{ playerIndex: 0, strokes: 5 },
						{ playerIndex: 1, strokes: 6 },
					],
				});
			}
			await alice.mutation(api.rounds.finish, { roundId });
			const [row] = await alice.query(api.rounds.history, {});
			expect(row.differential).toBeTypeOf("number");
			expect(await alice.query(api.rounds.holeResults, {})).toHaveLength(9);
		});

		it("scores a scramble per team and keeps it out of personal numbers", async () => {
			const context = await setup();
			const { t, alice, course } = context;
			const own = await startRound(alice, course);
			await alice.mutation(api.rounds.finish, { roundId: own });
			// Clearly older, not started in the same millisecond.
			await t.run((ctx) => ctx.db.patch(own, { startedAt: 1 }));

			const roundId = await starter(context)(4, "scramble", {
				teams: [team(0, 1), team(2, 3)],
			});
			const save = (holeIndex: number, ...sides: number[]) =>
				alice.mutation(api.rounds.saveHole, {
					roundId,
					holeIndex,
					scores: sides.map((playerIndex) => ({ playerIndex, strokes: 4 })),
				});
			await expect(save(0, 0, 1, 2)).rejects.toThrow(
				"playerIndex out of range",
			);
			for (let holeIndex = 0; holeIndex < 8; holeIndex++) {
				await save(holeIndex, 0, 1);
			}
			// The other team never enters the last hole: it doesn't count.
			await save(8, 0);
			await alice.mutation(api.shots.mark, {
				roundId,
				holeIndex: 0,
				position: { lat: 51.6, lng: 4.87 },
			});
			await alice.mutation(api.rounds.finish, { roundId });

			// An older app, the stats and the would-be index don't see it.
			const plain = await alice.query(api.rounds.history, {});
			expect(plain.map((r) => r._id)).toEqual([own]);
			expect(await alice.query(api.rounds.holeResults, {})).toEqual([]);
			expect(await alice.query(api.shots.mine, {})).toEqual([]);

			// The history list does, without taking a counting round's place.
			const all = await alice.query(api.rounds.history, {
				limit: 1,
				teamRounds: true,
			});
			expect(all.map((r) => r._id)).toEqual([roundId, own]);
			expect(all[0]).toMatchObject({ format: "scramble", differential: null });
			expect(all[0].owner.strokes).toBe(32);
			const detail = await alice.query(api.rounds.detail, { roundId });
			expect(detail?.round.scoreDifferential).toBeNull();
		});

		it("exports the options and teams", async () => {
			const context = await setup();
			const roundId = await starter(context)(2, "scramble", {
				formatOptions: { scoring: "gross" },
				teams: [team(0, 1)],
			});
			const data = await collectExport((step) =>
				context.alice.query(api.account.exportPage, { step }),
			);
			expect(data.tables.rounds).toEqual([
				expect.objectContaining({
					_id: roundId,
					format: "scramble",
					formatOptions: { scoring: "gross" },
					teams: [team(0, 1)],
				}),
			]);
		});
	});

	it("allows one active round at a time", async () => {
		const { alice, course } = await setup();
		await startRound(alice, course);
		await expect(startRound(alice, course)).rejects.toThrow(
			"An active round already exists",
		);
	});

	it("clears a field with null and keeps omitted ones", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		const score = { roundId, holeIndex: 0, playerIndex: 0 };
		await saveScore(alice, {
			...score,
			strokes: 5,
			putts: 2,
		});
		await saveScore(alice, { ...score, putts: null });
		const [row] = (await alice.query(api.rounds.active, {}))?.scores ?? [];
		expect(row).toMatchObject({ strokes: 5 });
		expect(row.putts).toBeUndefined();
	});

	it("stores a shotgun start hole and opens play on it (APP-913)", async () => {
		const { alice, course } = await setup();
		const holeRefs = course.holes
			.slice(0, 9)
			.flatMap((h) => (h.ref ? [h.ref] : []));
		const base = {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs,
			format: "stroke" as const,
			players: [{ name: "Alice" }],
		};
		for (const startHoleIndex of [-1, 1.5, holeRefs.length]) {
			await expect(
				alice.mutation(api.rounds.start, { ...base, startHoleIndex }),
			).rejects.toThrow("startHoleIndex out of range.");
		}
		const roundId = await alice.mutation(api.rounds.start, {
			...base,
			startHoleIndex: 4,
		});
		const active = await alice.query(api.rounds.active, {});
		expect(active?.round).toMatchObject({
			startHoleIndex: 4,
			currentHoleIndex: 4,
		});
		await alice.mutation(api.rounds.abandon, { roundId });

		// The first hole is stored too; only older phones send none.
		const firstId = await alice.mutation(api.rounds.start, {
			...base,
			startHoleIndex: 0,
		});
		const first = await alice.query(api.rounds.active, {});
		expect(first?.round).toMatchObject({
			startHoleIndex: 0,
			currentHoleIndex: 0,
		});
		await alice.mutation(api.rounds.abandon, { roundId: firstId });
		await alice.mutation(api.rounds.start, base);
		const older = await alice.query(api.rounds.active, {});
		expect(older?.round.startHoleIndex).toBeUndefined();
	});

	it("saves every player's score and advances in one call", async () => {
		const { alice, course } = await setup();
		const roundId = await alice.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke",
			players: [{ name: "Alice" }, { name: "Carol" }],
		});
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [
				{
					playerIndex: 0,
					strokes: 4,
					putts: 2,
					fir: true,
					gir: true,
					penalties: 0,
					nr: false,
				},
				{ playerIndex: 1, strokes: 6, putts: null, penalties: 1, nr: false },
			],
			advanceTo: 1,
		});
		let active = await alice.query(api.rounds.active, {});
		expect(active?.round.currentHoleIndex).toBe(1);
		const byPlayer = (i: number) =>
			active?.scores.find((s) => s.holeIndex === 0 && s.playerIndex === i);
		expect(byPlayer(0)).toMatchObject({ strokes: 4, putts: 2, gir: true });
		expect(byPlayer(1)).toMatchObject({ strokes: 6, penalties: 1 });

		// A correction without advanceTo stays put and clears with null.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, strokes: 5, fir: null }],
		});
		active = await alice.query(api.rounds.active, {});
		expect(active?.round.currentHoleIndex).toBe(1);
		expect(byPlayer(0)).toMatchObject({ strokes: 5, putts: 2 });
		expect(byPlayer(0)?.fir).toBeUndefined();
		expect(active?.scores).toHaveLength(2);
	});

	it("keeps the strokes another device stored when putts are saved (APP-924)", async () => {
		const { alice, course } = await setup();
		const roundId = await alice.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke",
			players: [{ name: "Alice" }],
		});
		const save = (score: { strokes?: number; putts?: number; gir?: boolean }) =>
			alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [{ playerIndex: 0, ...score }],
			});
		await save({ strokes: 4 });
		// The other device corrects the strokes while this sheet is open…
		await save({ strokes: 6 });
		// …and this sheet saves what the score sheet test sees it send.
		await save({ putts: 2, gir: false });
		const [score] = (await alice.query(api.rounds.active, {}))?.scores ?? [];
		expect(score).toMatchObject({ strokes: 6, putts: 2, gir: false });
	});

	it("derives GIR from the stored strokes and putts two devices saved (APP-934)", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		const par = course.holes[0].par ?? 0;
		const save = (score: {
			strokes?: number;
			putts?: number;
			gir: boolean | null;
		}) =>
			alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [{ playerIndex: 0, ...score }],
			});
		const stored = async () =>
			(await alice.query(api.rounds.active, {}))?.scores[0];
		await save({ strokes: par, gir: null });

		// One device saves two putts, its GIR worked out from the par it last
		// heard; another device has just stored a bogey without seeing them.
		await save({ strokes: par + 1, gir: null });
		await save({ putts: 2, gir: true });
		expect(await stored()).toMatchObject({
			strokes: par + 1,
			putts: 2,
			gir: false,
		});

		// The other way round: strokes saved over putts this device never saw.
		await save({ putts: 3, gir: false });
		expect(await stored()).toMatchObject({
			strokes: par + 1,
			putts: 3,
			gir: true,
		});
		await save({ strokes: par + 2, gir: null });
		expect(await stored()).toMatchObject({
			strokes: par + 2,
			putts: 3,
			gir: false,
		});

		// Clearing the putts leaves no GIR to derive.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, putts: null, gir: false }],
		});
		expect(await stored()).not.toHaveProperty("gir");

		// An older build sends strokes and putts with a GIR set by hand: kept.
		await save({ strokes: par + 2, putts: 2, gir: true });
		expect(await stored()).toMatchObject({ gir: true });
		// A save that changes nothing GIR rests on keeps the stored GIR too.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [
				{
					playerIndex: 0,
					startingPar: true,
					strokes: par,
					nr: false,
					gir: null,
				},
			],
		});
		expect(await stored()).toMatchObject({ strokes: par + 2, gir: true });
	});

	it("keeps a first result another device stored over the starting par (APP-925)", async () => {
		const { alice, course } = await setup();
		const roundId = await alice.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke",
			players: [{ name: "Alice" }],
		});
		const scoreOf = async (holeIndex: number) =>
			(await alice.query(api.rounds.active, {}))?.scores.find(
				(s) => s.holeIndex === holeIndex,
			);
		// This phone sent its untouched starting par with the putts entered here…
		const startingPar = {
			playerIndex: 0,
			startingPar: true,
			strokes: 4,
			nr: false,
			putts: 2,
			gir: true,
		};
		// …but another device's first score reached Convex first.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, strokes: 6, nr: false }],
		});
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [startingPar],
		});
		const kept = await scoreOf(0);
		// GIR follows the stored strokes, not the par it was sent with (APP-934).
		expect(kept).toMatchObject({ strokes: 6, nr: false, putts: 2, gir: false });

		// A pick-up stored first stays too.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 1,
			scores: [{ playerIndex: 0, nr: true }],
		});
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 1,
			scores: [{ ...startingPar, fir: true }],
		});
		// The putts holed out that par, so the pick-up gets none; the tee shot
		// stands (APP-936).
		expect(await scoreOf(1)).toMatchObject({ nr: true, fir: true });
		expect(await scoreOf(1)).not.toHaveProperty("strokes");
		expect(await scoreOf(1)).not.toHaveProperty("putts");
		expect(await scoreOf(1)).not.toHaveProperty("gir");

		// Without a result there, the starting par is the score.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 2,
			scores: [startingPar],
		});
		expect(await scoreOf(2)).toMatchObject({ strokes: 4, putts: 2, gir: true });

		// A par entered on the sheet (no flag) still corrects a stored result.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, strokes: 4, nr: false }],
		});
		expect(await scoreOf(0)).toMatchObject({ strokes: 4 });
	});

	it("keeps a guest another device picked up when the sheet saves (APP-1023)", async () => {
		const { alice, course } = await setup();
		const roundId = await alice.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke",
			players: [{ name: "Alice" }, { name: "Carol" }, { name: "Dave" }],
		});
		const scoreOf = async (playerIndex: number) =>
			(await alice.query(api.rounds.active, {}))?.scores.find(
				(s) => s.holeIndex === 0 && s.playerIndex === playerIndex,
			);
		// This phone opened the sheet on Carol's 5…
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 1, strokes: 5, nr: false }],
		});
		// …and another device then picked her up.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 1, nr: true }],
		});
		// The sheet saves what it changed: the owner's starting par and Dave
		// (that it leaves Carol out is score-model.test.ts, APP-894).
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [
				{ playerIndex: 0, startingPar: true, strokes: 4, nr: false },
				{ playerIndex: 2, strokes: 6, nr: false },
			],
			advanceTo: 1,
		});
		expect(await scoreOf(1)).toMatchObject({ nr: true, strokes: 5 });
		expect(await scoreOf(0)).toMatchObject({ strokes: 4 });
		expect(await scoreOf(2)).toMatchObject({ strokes: 6 });
	});

	it("clears a guest's stored score with null (APP-894)", async () => {
		const { alice, course } = await setup();
		const roundId = await alice.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke",
			players: [{ name: "Alice" }, { name: "Carol" }],
		});
		const save = (strokes: number | null) =>
			alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [{ playerIndex: 1, strokes, nr: false }],
			});
		await save(5);
		await save(null);
		const [score] = (await alice.query(api.rounds.active, {}))?.scores ?? [];
		expect(score).toMatchObject({ playerIndex: 1, nr: false });
		expect(score).not.toHaveProperty("strokes");
		await save(6);
		expect((await alice.query(api.rounds.active, {}))?.scores).toMatchObject([
			{ strokes: 6 },
		]);
	});

	it("stores the tee shot's miss side and the bunker, and clears them", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		const save = (score: {
			fir?: boolean | null;
			firMiss?: "left" | "right" | null;
			bunker?: boolean | null;
			strokes?: number;
		}) =>
			alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [{ playerIndex: 0, ...score }],
			});
		const row = async () =>
			(await alice.query(api.rounds.active, {}))?.scores[0];

		await save({ strokes: 5, fir: false, firMiss: "left", bunker: true });
		expect(await row()).toMatchObject({
			fir: false,
			firMiss: "left",
			bunker: true,
		});
		// Omitted fields keep their value, as from a build that predates them.
		await save({ strokes: 6, fir: false });
		expect(await row()).toMatchObject({ firMiss: "left", bunker: true });
		await save({ strokes: 4 });
		expect(await row()).toMatchObject({ firMiss: "left", bunker: true });
		await save({ firMiss: null, bunker: null });
		expect(await row()).not.toHaveProperty("firMiss");
		expect(await row()).not.toHaveProperty("bunker");
		// A side never outlives its missed fairway.
		await save({ fir: false, firMiss: "right" });
		await save({ fir: true });
		expect(await row()).not.toHaveProperty("firMiss");
		await save({ fir: false, firMiss: "right" });
		await save({ fir: null });
		expect(await row()).not.toHaveProperty("firMiss");
		await save({ fir: true, firMiss: "left" });
		expect(await row()).not.toHaveProperty("firMiss");
		await save({ bunker: false });
		expect(await row()).toMatchObject({ bunker: false });
	});

	it("rejects a bad saveHole without writing anything", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await expect(
			alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [
					{ playerIndex: 0, strokes: 4 },
					{ playerIndex: 3, strokes: 4 },
				],
				advanceTo: 1,
			}),
		).rejects.toThrow("playerIndex out of range.");
		await expect(
			alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [
					{ playerIndex: 0, strokes: 4 },
					{ playerIndex: 0, strokes: 5 },
				],
			}),
		).rejects.toThrow("Duplicate playerIndex.");
		await expect(
			alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [{ playerIndex: 0, strokes: 4 }],
				advanceTo: 99,
			}),
		).rejects.toThrow("holeIndex out of range.");
		const active = await alice.query(api.rounds.active, {});
		expect(active?.scores).toEqual([]);
		expect(active?.round.currentHoleIndex).toBe(0);
	});

	it("answers a deleted round's reads with null, as a play screen still subscribed sees it", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await alice.mutation(api.shots.mark, {
			roundId,
			holeIndex: 0,
			position: { lat: 51.6, lng: 4.87 },
		});
		expect(await alice.query(api.shots.forRound, { roundId })).toHaveLength(1);
		await alice.mutation(api.rounds.abandon, { roundId });

		expect(await alice.query(api.shots.forRound, { roundId })).toBeNull();
		expect(await alice.query(api.rounds.detail, { roundId })).toBeNull();
		expect(await alice.query(api.rounds.active, {})).toBeNull();
		await expect(
			alice.mutation(api.shots.mark, {
				roundId,
				holeIndex: 0,
				position: { lat: 51.6, lng: 4.87 },
			}),
		).rejects.toThrow("Round not found.");
	});

	it("hides one player's round from another", async () => {
		const { alice, bob, course } = await setup();
		const roundId = await startRound(alice, course);
		expect(await bob.query(api.rounds.active, {})).toBeNull();
		await expect(
			bob.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [{ playerIndex: 0, strokes: 1 }],
				advanceTo: 1,
			}),
		).rejects.toThrow("Round not found.");
		expect((await alice.query(api.rounds.active, {}))?.round).toMatchObject({
			currentHoleIndex: 0,
		});
		await expect(bob.mutation(api.rounds.remove, { roundId })).rejects.toThrow(
			"Round not found.",
		);
		await expect(
			bob.mutation(api.shots.mark, {
				roundId,
				holeIndex: 0,
				position: { lat: 51.6, lng: 4.87 },
			}),
		).rejects.toThrow();
	});
});

describe("courses", () => {
	it("keeps catalog courses read-only", async () => {
		const { alice, course } = await setup();
		await expect(
			alice.mutation(api.courses.upsertHole, {
				holeId: course.holes[0]._id,
				par: 3,
			}),
		).rejects.toThrow("Catalog courses are read-only.");
	});

	it("gives a fork to its owner only", async () => {
		const { alice, bob, course } = await setup();
		const copyId = await alice.mutation(api.courses.fork, {
			courseId: course.course._id,
			name: "Mine",
		});
		const copy = await alice.query(api.courses.get, { courseId: copyId });
		expect(copy?.holes).toHaveLength(course.holes.length);
		await alice.mutation(api.courses.upsertHole, {
			holeId: copy?.holes[0]._id ?? course.holes[0]._id,
			par: 3,
			strokeIndex: 1,
		});

		expect(await bob.query(api.courses.get, { courseId: copyId })).toBeNull();
		const bobList = await bob.query(api.courses.list, {});
		expect(bobList.map((c) => c._id)).not.toContain(copyId);
	});

	it("clears a hole's field with null and keeps omitted ones", async () => {
		const { alice, course } = await setup();
		const courseId = await alice.mutation(api.courses.fork, {
			courseId: course.course._id,
		});
		const copy = await alice.query(api.courses.get, { courseId });
		const holeId = copy?.holes[0]._id ?? course.holes[0]._id;
		const hole = async () => {
			const row = await alice.query(api.courses.get, { courseId });
			const found = row?.holes.find((h) => h._id === holeId);
			return { par: found?.par, strokeIndex: found?.strokeIndex };
		};

		await alice.mutation(api.courses.upsertHole, {
			holeId,
			par: 5,
			strokeIndex: 7,
		});
		await alice.mutation(api.courses.upsertHole, { holeId, par: null });
		expect(await hole()).toEqual({ par: undefined, strokeIndex: 7 });

		await alice.mutation(api.courses.upsertHole, { holeId, par: 4 });
		expect(await hole()).toEqual({ par: 4, strokeIndex: 7 });

		await alice.mutation(api.courses.upsertHole, { holeId, strokeIndex: null });
		expect(await hole()).toEqual({ par: 4, strokeIndex: undefined });
	});

	it("keeps another user's copy out of reach", async () => {
		const { alice, bob, course } = await setup();
		const copyId = await alice.mutation(api.courses.fork, {
			courseId: course.course._id,
		});
		const copy = await alice.query(api.courses.get, { courseId: copyId });
		const notFound = "Course not found.";
		await expect(
			bob.mutation(api.courses.updateMeta, { courseId: copyId, name: "x" }),
		).rejects.toThrow(notFound);
		await expect(
			bob.mutation(api.courses.upsertHole, {
				holeId: copy?.holes[0]._id ?? course.holes[0]._id,
				par: 3,
			}),
		).rejects.toThrow(notFound);
		await expect(
			bob.mutation(api.courses.remove, { courseId: copyId }),
		).rejects.toThrow(notFound);
		await expect(
			bob.mutation(api.courses.fork, { courseId: copyId }),
		).rejects.toThrow(notFound);
		await expect(
			bob.mutation(api.settings.update, { homeCourseId: copyId }),
		).rejects.toThrow(notFound);
		await expect(
			bob.mutation(api.rounds.start, {
				courseId: copyId,
				teeId: course.tees[0]._id,
				holeRefs: ["1"],
				format: "stroke",
				players: [{ name: "Bob" }],
			}),
		).rejects.toThrow(notFound);
	});

	it("syncs the catalog idempotently", async () => {
		const { t, alice } = await setup();
		const before = await alice.query(api.courses.list, {});
		const results = await syncCatalog(t);
		expect(results.every((r) => !r.created)).toBe(true);
		const after = await alice.query(api.courses.list, {});
		expect(after.map((c) => c._id)).toEqual(before.map((c) => c._id));
	});
});

describe("legacy catalog adoption", () => {
	const loopRefs = Array.from({ length: 9 }, (_, i) => `(${i + 1})`);

	/** A pre-catalog Welderen: one OSM import holding both layouts, with a
	 *  finished round and an active one on the par-3 loop. */
	async function legacyDeployment() {
		const t = convexTest(schema, modules);
		const ids = await t.run(async (ctx) => {
			const courseId = await ctx.db.insert("courses", {
				name: "Golfbaan Landgoed Welderen",
				osmRelationId: 901850,
				importStatus: "imported",
			});
			for (let n = 1; n <= 18; n++) {
				await ctx.db.insert("holes", {
					courseId,
					number: n,
					ref: String(n),
					par: 4,
					strokeIndex: n,
				});
			}
			for (const [i, ref] of loopRefs.entries()) {
				await ctx.db.insert("holes", {
					courseId,
					number: i + 1,
					ref,
					par: 3,
					strokeIndex: i + 1,
				});
			}
			const teeId = await ctx.db.insert("tees", {
				courseId,
				name: "Geel",
				courseRating: 60,
				slopeRating: 100,
			});
			const round = {
				courseId,
				teeId,
				holeRefs: loopRefs,
				startedAt: 1,
				format: "stroke" as const,
				players: [{ name: "Alice" }],
			};
			const finished = await ctx.db.insert("rounds", {
				...round,
				userId: ALICE.subject,
				status: "finished",
			});
			for (const [holeIndex] of loopRefs.entries()) {
				await ctx.db.insert("holeScores", {
					roundId: finished,
					holeIndex,
					playerIndex: 0,
					strokes: 4,
				});
			}
			const active = await ctx.db.insert("rounds", {
				...round,
				userId: BOB.subject,
				status: "active",
			});
			return { courseId, finished, active };
		});
		return { t, ...ids };
	}

	it("keeps the par of holes old rounds played", async () => {
		const { t, courseId, finished, active } = await legacyDeployment();
		await syncCatalog(t);
		await syncCatalog(t);

		const alice = t.withIdentity(ALICE);
		const detail = await alice.query(api.rounds.detail, { roundId: finished });
		if (!detail) throw new Error("legacy round missing");
		const finishedTee = detail.tee._id;
		expect(detail.holes.map((h) => h.par)).toEqual(loopRefs.map(() => 3));
		const [summary] = await alice.query(api.rounds.history, {});
		expect(summary.owner.vsPar).toBe(9);
		const bobRound = await t.withIdentity(BOB).query(api.rounds.active, {});
		expect(bobRound?.round._id).toBe(active);
		expect(bobRound?.holes.every((h) => h.par === 3)).toBe(true);

		// The adopted course now shows only its own 18 holes.
		const course = await alice.query(api.courses.get, { courseId });
		expect(course?.course.catalogKey).toBe("welderen");
		expect(course?.holes.map((h) => h.ref)).toEqual(
			Array.from({ length: 18 }, (_, i) => String(i + 1)),
		);
		await expect(
			alice.mutation(api.rounds.start, {
				courseId,
				teeId: course?.tees[0]._id ?? finishedTee,
				holeRefs: ["(1)"],
				format: "stroke",
				players: [{ name: "Alice" }],
			}),
		).rejects.toThrow("Holes missing par/stroke index: (1)");
	});

	// APP-2063: retiring reads no rounds, so the sync stays bounded however
	// many rounds a course has; a retired hole stays retired.
	it("retires dropped holes without reading rounds, and leaves them retired", async () => {
		const { t, courseId, finished, active } = await legacyDeployment();
		await syncCatalog(t);
		await t.withIdentity(ALICE).mutation(api.rounds.remove, {
			roundId: finished,
		});
		await t.withIdentity(BOB).mutation(api.rounds.abandon, { roundId: active });
		await syncCatalog(t);
		const holes = await t.run((ctx) =>
			ctx.db
				.query("holes")
				.withIndex("by_course", (q) => q.eq("courseId", courseId))
				.collect(),
		);
		expect(holes.filter((h) => !h.retired).map((h) => h.ref)).toEqual(
			Array.from({ length: 18 }, (_, i) => String(i + 1)),
		);
		expect(holes.filter((h) => h.retired).map((h) => h.ref)).toEqual(loopRefs);
	});
});

describe("catalog geometry from the catalogGeometry table (APP-2063)", () => {
	const par3 = CATALOG.find((c) => c.key === "welderen-par3");
	if (!par3) throw new Error("welderen-par3 missing from the catalog");

	const geometryOf = (t: Backend, courseId: Id<"courses">) =>
		t.run((ctx) =>
			ctx.db
				.query("holeGeometry")
				.withIndex("by_course", (q) => q.eq("courseId", courseId))
				.collect(),
		);

	it("records how many holes have a map Play can draw", async () => {
		const { t } = await setup();
		const courses = await t.run((ctx) => ctx.db.query("courses").collect());
		for (const entry of CATALOG) {
			const course = courses.find((c) => c.catalogKey === entry.key);
			const mapped = entry.osmRelationId === undefined ? 0 : entry.holes.length;
			expect(course?.holesMapped, entry.key).toBe(mapped);
		}
	});

	it("fails without the import and leaves the course's map untouched", async () => {
		const { t, course } = await setup();
		const before = await geometryOf(t, course.course._id);
		await t.run(async (ctx) => {
			for (const row of await ctx.db.query("catalogGeometry").collect()) {
				await ctx.db.delete(row._id);
			}
		});
		await expect(t.action(internal.courseCatalog.sync, {})).rejects.toThrow(
			/No catalogGeometry rows for OSM relation/,
		);
		expect(await geometryOf(t, course.course._id)).toEqual(before);
	});

	it("keeps a round's holes when its course gets a map later", async () => {
		const { t, alice } = await setup();
		const { osmRelationId, ...unmapped } = par3;
		const entry = { ...unmapped, key: "mapped-later", notes: "No map yet." };
		const { courseId } = await t.mutation(internal.courseCatalog.syncCourse, {
			entry,
			adopted: [],
		});
		const before = await alice.query(api.courses.get, { courseId });
		if (!before) throw new Error("unmapped course missing");
		expect(before.geometry).toEqual([]);
		expect(before.course.holesMapped).toBe(0);
		const holeRefs = before.holes.map((h) => h.ref ?? "");
		const roundId = await alice.mutation(api.rounds.start, {
			courseId,
			teeId: before.tees[0]._id,
			holeRefs,
			format: "stroke",
			players: [{ name: "Alice" }],
		});

		await t.mutation(internal.courseCatalog.syncCourse, {
			entry: { ...entry, osmRelationId },
			adopted: [osmRelationId ?? 0],
		});
		const after = await alice.query(api.courses.get, { courseId });
		expect(after?.course.holesMapped).toBe(holeRefs.length);
		expect(after?.holes.map((h) => h._id)).toEqual(
			before.holes.map((h) => h._id),
		);
		const round = await alice.query(api.rounds.detail, { roundId });
		expect(round?.round.holeRefs).toEqual(holeRefs);
		expect(after?.geometry.map((g) => g.ref).sort()).toEqual(
			[...holeRefs].sort(),
		);
	});
});

describe("geometryChanges", () => {
	const row = (ref: string, holeNumber: number) => ({
		courseId: "c" as Id<"courses">,
		ref,
		holeNumber,
		holeLine: [{ lat: 1, lng: 2 }],
		fairways: [],
		greens: [[{ lat: 1, lng: 2 }]],
		bunkers: [],
		tees: [],
		water: [],
		teeBoxes: [{ position: { lat: 1, lng: 2 }, colors: ["yellow"] }],
	});
	const stored = (r: ReturnType<typeof row>, id: string) => ({
		_id: id as Id<"holeGeometry">,
		_creationTime: 1,
		// Stored documents come back with their own key order.
		...(Object.fromEntries(Object.entries(r).reverse()) as typeof r),
	});

	it("writes nothing when the stored rows equal the projection", () => {
		const current = [stored(row("1", 1), "a"), stored(row("2", 2), "b")];
		expect(geometryChanges(current, [row("1", 1), row("2", 2)])).toEqual({
			insert: [],
			replace: [],
			remove: [],
		});
	});

	it("rewrites exactly the rows a card change touches", () => {
		const current = [stored(row("1", 1), "a"), stored(row("2", 2), "b")];
		const changes = geometryChanges(current, [
			row("1", 1),
			row("2", 3),
			row("3", 4),
		]);
		expect(changes.replace).toEqual([{ id: "b", row: row("2", 3) }]);
		expect(changes.insert).toEqual([row("3", 4)]);
		expect(changes.remove).toEqual([]);
		expect(geometryChanges(current, [row("2", 2)]).remove).toEqual(["a"]);
	});
});

describe("course copies", () => {
	async function playOnCopy() {
		const { t, alice, course } = await setup();
		const copyId = await alice.mutation(api.courses.fork, {
			courseId: course.course._id,
		});
		const copy = await alice.query(api.courses.get, { courseId: copyId });
		if (!copy) throw new Error("copy missing");
		const roundId = await startRound(alice, copy);
		return { t, alice, course, copyId, roundId };
	}

	it("refuses to delete a copy an active round is on", async () => {
		const { alice, copyId } = await playOnCopy();
		const error = await alice
			.mutation(api.courses.remove, { courseId: copyId })
			.catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ConvexError);
		expect((error as ConvexError<{ code: string }>).data.code).toBe(
			"courseInActiveRound",
		);
		expect(await alice.query(api.rounds.active, {})).not.toBeNull();
	});

	it("deletes a copy with only a simulation on it, simulation included", async () => {
		const { t, alice, course } = await setup();
		const copyId = await alice.mutation(api.courses.fork, {
			courseId: course.course._id,
		});
		const copy = await alice.query(api.courses.get, { courseId: copyId });
		if (!copy) throw new Error("copy missing");
		await alice.mutation(api.rounds.start, {
			courseId: copy.course._id,
			teeId: copy.tees[0]._id,
			holeRefs: copy.holes.flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke",
			players: [{ name: "Alice" }],
			simulated: true,
		});
		await alice.mutation(api.courses.remove, { courseId: copyId });
		expect(await alice.query(api.rounds.activeSimulation, {})).toBeNull();
		expect(await t.run((ctx) => ctx.db.get(copyId))).toBeNull();
	});

	it("retires a copy finished rounds were played on", async () => {
		const { alice, course, copyId, roundId } = await playOnCopy();
		await alice.mutation(api.rounds.finish, { roundId });
		await alice.mutation(api.courses.remove, { courseId: copyId });

		const list = await alice.query(api.courses.list, {});
		expect(list.map((c) => c._id)).not.toContain(copyId);
		const detail = await alice.query(api.rounds.detail, { roundId });
		expect(detail?.course._id).toBe(copyId);
		expect(detail?.holes.every((h) => h.par > 0)).toBe(true);
		await expect(
			alice.mutation(api.rounds.start, {
				courseId: copyId,
				teeId: detail?.tee._id ?? course.tees[0]._id,
				holeRefs: ["1"],
				format: "stroke",
				players: [{ name: "Alice" }],
			}),
		).rejects.toThrow("Course not found.");
	});

	it("deletes an unplayed copy with its tees, holes and geometry", async () => {
		const { t, alice, copyId, roundId } = await playOnCopy();
		await alice.mutation(api.rounds.abandon, { roundId });
		await alice.mutation(api.courses.remove, { courseId: copyId });
		const left = await t.run(async (ctx) => ({
			course: await ctx.db.get(copyId),
			rows: (
				await Promise.all(
					(["tees", "holes", "holeGeometry"] as const).map((table) =>
						ctx.db
							.query(table)
							.withIndex("by_course", (q) => q.eq("courseId", copyId))
							.collect(),
					),
				)
			).flat(),
		}));
		expect(left.course).toBeNull();
		expect(left.rows).toHaveLength(0);
	});
});

describe("scorecard courses (APP-1251)", () => {
	const SI = [7, 15, 3, 11, 1, 13, 17, 5, 9, 8, 4, 16, 12, 2, 10, 18, 6, 14];
	const details = {
		name: "De Vlietlanden",
		club: "Golfclub De Vlietlanden",
		city: "Leiden",
	};
	const card = (holeCount = 18) => ({
		...details,
		tees: [
			{
				marker: "yellow" as const,
				men: { courseRating: 70.9, slopeRating: 129 },
			},
			{
				marker: "red" as const,
				women: { courseRating: 71.8, slopeRating: 127 },
			},
		],
		holes: SI.slice(0, holeCount).map((strokeIndex, i) => ({
			number: i + 1,
			par: 4,
			strokeIndex: holeCount === 9 ? i * 2 + 1 : strokeIndex,
			lengths: { yellow: 350, red: 300 },
		})),
	});

	async function scorecardCourse(holeCount: 9 | 18 = 18, suggest = false) {
		const ctx = await setup();
		const courseId = await ctx.alice.mutation(api.courses.create, {
			...details,
			holeCount,
			suggest,
		});
		return { ...ctx, courseId };
	}

	async function refusal(p: Promise<unknown>) {
		const error = await p.catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ConvexError);
		return (
			error as ConvexError<{ code: string; issues?: { field: string }[] }>
		).data;
	}

	it("creates an owner-only course with numbered holes and no tees", async () => {
		const { alice, courseId } = await scorecardCourse();
		const course = await alice.query(api.courses.get, { courseId });
		expect(course?.course).toMatchObject({ ...details, ownerId: "user_alice" });
		expect(course?.course.forkedFrom).toBeUndefined();
		expect(course?.course.catalogKey).toBeUndefined();
		expect(course?.holes.map((h) => h.ref)).toEqual(
			Array.from({ length: 18 }, (_, i) => String(i + 1)),
		);
		expect(course?.tees).toEqual([]);
		expect(course?.suggested).toBe(false);
	});

	it("refuses an empty club or an overlong name", async () => {
		const { alice } = await setup();
		const data = await refusal(
			alice.mutation(api.courses.create, {
				...details,
				club: " ",
				name: "x".repeat(81),
				holeCount: 18,
				suggest: false,
			}),
		);
		expect(data.code).toBe("invalidScorecard");
		expect(data.issues?.map((i) => i.field)).toEqual(["club", "name"]);
	});

	it("saves the whole card and plays it with a differential", async () => {
		const { alice, courseId } = await scorecardCourse();
		await alice.mutation(api.courses.saveScorecard, { courseId, ...card() });
		const course = await alice.query(api.courses.get, { courseId });
		if (!course) throw new Error("course missing");
		expect(course.tees.map((t) => t.name).sort()).toEqual([
			"Geel · heren",
			"Rood · dames",
		]);
		expect(course.holes[4]).toMatchObject({
			par: 4,
			strokeIndex: 1,
			lengths: { yellow: 350, red: 300 },
			lengthMeters: 350,
		});

		const roundId = await alice.mutation(api.rounds.start, {
			courseId,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.map((h) => h.ref ?? ""),
			format: "stroke",
			players: [{ name: "Alice", handicapIndex: 18 }],
		});
		for (let holeIndex = 0; holeIndex < 18; holeIndex++) {
			await alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex,
				scores: [{ playerIndex: 0, strokes: 5 }],
			});
		}
		await alice.mutation(api.rounds.finish, { roundId });
		const [row] = await alice.query(api.rounds.history, {});
		expect(row.differential).toBeTypeOf("number");
	});

	it("finishes early over the holes every player finished (APP-2061)", async () => {
		const { alice, courseId } = await scorecardCourse();
		await alice.mutation(api.courses.saveScorecard, { courseId, ...card() });
		const course = await alice.query(api.courses.get, { courseId });
		if (!course) throw new Error("course missing");
		const play = async (complete: number) => {
			const roundId = await alice.mutation(api.rounds.start, {
				courseId,
				teeId: course.tees[0]._id,
				holeRefs: course.holes.map((h) => h.ref ?? ""),
				format: "stroke",
				players: [
					{ name: "Alice", handicapIndex: 18 },
					{ name: "Bob", handicapIndex: 10 },
				],
			});
			for (let holeIndex = 0; holeIndex <= complete; holeIndex++) {
				// The last hole only Alice scored: it counts as not played.
				await alice.mutation(api.rounds.saveHole, {
					roundId,
					holeIndex,
					scores:
						holeIndex === complete
							? [{ playerIndex: 0, strokes: 3 }]
							: [
									{ playerIndex: 0, strokes: 5 },
									{ playerIndex: 1, strokes: 4 },
								],
				});
			}
			await alice.mutation(api.rounds.finish, { roundId });
			const detail = await alice.query(api.rounds.detail, { roundId });
			return detail?.round;
		};

		const twelve = await play(12);
		expect(twelve?.status).toBe("finished");
		const holes = course.holes.map((h) => ({
			par: h.par ?? 4,
			strokeIndex: h.strokeIndex ?? 1,
		}));
		const owner = twelve?.players[0];
		expect(twelve?.scoreDifferential).toBe(
			roundDifferential({
				holes,
				strokes: holes.map((_, i) => (i < 12 ? 5 : null)),
				playingHandicap: owner?.playingHandicap ?? 0,
				handicapIndex: 18,
				tee: course.tees[0],
				played: Array.from({ length: 12 }, (_, i) => i),
			}),
		);
		expect(twelve?.scoreDifferential).toBeTypeOf("number");

		const eight = await play(8);
		expect(eight?.status).toBe("finished");
		expect(eight?.scoreDifferential).toBeNull();
	});

	it("saves a card without tees yet", async () => {
		const { alice, courseId } = await scorecardCourse();
		const { tees: _tees, ...rest } = card();
		await alice.mutation(api.courses.saveScorecard, {
			courseId,
			...rest,
			tees: [],
			holes: rest.holes.map((h) => ({ ...h, lengths: {} })),
		});
		const course = await alice.query(api.courses.get, { courseId });
		expect(course?.tees).toEqual([]);
		expect(course?.holes[0].par).toBe(4);
	});

	it("takes no edit or suggestion once deleted and kept for finished rounds", async () => {
		const { alice, courseId } = await scorecardCourse();
		await alice.mutation(api.courses.saveScorecard, { courseId, ...card() });
		const course = await alice.query(api.courses.get, { courseId });
		if (!course) throw new Error("course missing");
		const roundId = await alice.mutation(api.rounds.start, {
			courseId,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.map((h) => h.ref ?? ""),
			format: "stroke",
			players: [{ name: "Alice" }],
		});
		for (let holeIndex = 0; holeIndex < 18; holeIndex++) {
			await alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex,
				scores: [{ playerIndex: 0, strokes: 5 }],
			});
		}
		await alice.mutation(api.rounds.finish, { roundId });
		await alice.mutation(api.courses.remove, { courseId });
		await expect(
			alice.mutation(api.courses.saveScorecard, { courseId, ...card() }),
		).rejects.toThrow("This course was deleted.");
		await expect(
			alice.mutation(api.courses.setSuggested, { courseId, suggested: true }),
		).rejects.toThrow("This course was deleted.");
	});

	it("saves an incomplete card, but no round starts on it", async () => {
		const { alice, courseId } = await scorecardCourse();
		const partial = card();
		partial.holes[17] = { number: 18, lengths: {} } as never;
		await alice.mutation(api.courses.saveScorecard, { courseId, ...partial });
		const course = await alice.query(api.courses.get, { courseId });
		if (!course) throw new Error("course missing");
		await expect(
			alice.mutation(api.rounds.start, {
				courseId,
				teeId: course.tees[0]._id,
				holeRefs: course.holes.map((h) => h.ref ?? ""),
				format: "stroke",
				players: [{ name: "Alice" }],
			}),
		).rejects.toThrow("Holes missing par/stroke index: 18");
	});

	it("refuses a card that breaks a rule, saving nothing", async () => {
		const { alice, courseId } = await scorecardCourse();
		const bad = card();
		bad.holes[10].strokeIndex = 1;
		bad.holes[0].par = 7;
		bad.tees[0].men = { courseRating: 70.9, slopeRating: 29 };
		const data = await refusal(
			alice.mutation(api.courses.saveScorecard, { courseId, ...bad }),
		);
		expect(data.issues?.map((i) => i.field)).toEqual([
			"tee.yellow.men.slope",
			"hole.1.par",
			"hole.5.strokeIndex",
			"hole.11.strokeIndex",
		]);
		const course = await alice.query(api.courses.get, { courseId });
		expect(course?.tees).toEqual([]);
	});

	it("takes 9-hole ratings and odd stroke indexes on 9 holes", async () => {
		const { alice, courseId } = await scorecardCourse(9);
		const nine = card(9);
		nine.tees = [
			{ marker: "yellow", men: { courseRating: 33.1, slopeRating: 118 } },
		] as never;
		for (const h of nine.holes) h.lengths = { yellow: 300 } as never;
		await alice.mutation(api.courses.saveScorecard, { courseId, ...nine });
		const course = await alice.query(api.courses.get, { courseId });
		expect(course?.holes.map((h) => h.strokeIndex)).toEqual([
			1, 3, 5, 7, 9, 11, 13, 15, 17,
		]);
	});

	it("retires a removed tee a round used, and deletes an unused one", async () => {
		const { alice, courseId } = await scorecardCourse();
		await alice.mutation(api.courses.saveScorecard, { courseId, ...card() });
		const course = await alice.query(api.courses.get, { courseId });
		if (!course) throw new Error("course missing");
		const yellow = course.tees.find((t) => t.marker === "yellow");
		const roundId = await alice.mutation(api.rounds.start, {
			courseId,
			teeId: yellow?._id ?? course.tees[0]._id,
			holeRefs: ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
			format: "stroke",
			players: [{ name: "Alice" }],
		});
		await alice.mutation(api.rounds.abandon, { roundId }).catch(() => {});
		const without = card();
		without.tees = [] as never;
		for (const h of without.holes) h.lengths = {} as never;
		without.tees = [card().tees[1]] as never;
		for (const h of without.holes) h.lengths = { red: 300 } as never;
		await alice.mutation(api.courses.saveScorecard, { courseId, ...without });
		const after = await alice.query(api.courses.get, { courseId });
		expect(after?.tees.map((t) => t.name)).toEqual(["Rood · dames"]);
	});

	it("keeps the per-field editor off a scorecard course", async () => {
		const { alice, courseId } = await scorecardCourse();
		const course = await alice.query(api.courses.get, { courseId });
		await expect(
			alice.mutation(api.courses.upsertHole, {
				holeId: course?.holes[0]._id as never,
				par: 4,
			}),
		).rejects.toThrow("Save a scorecard course from its card.");
		await expect(
			alice.mutation(api.courses.upsertTee, {
				courseId,
				name: "x",
				courseRating: 70,
				slopeRating: 120,
			}),
		).rejects.toThrow("Save a scorecard course from its card.");
		await expect(
			alice.mutation(api.courses.updateMeta, { courseId, name: "x" }),
		).rejects.toThrow("Save a scorecard course from its card.");
	});

	it("is the owner's alone: another user and a signed-out caller get nothing", async () => {
		const { t, alice, bob, courseId } = await scorecardCourse(18, true);
		const notFound = "Course not found.";
		expect(await bob.query(api.courses.get, { courseId })).toBeNull();
		expect(await t.query(api.courses.get, { courseId })).toBeNull();
		expect(
			(await bob.query(api.courses.list, {})).map((c) => c._id),
		).not.toContain(courseId);
		expect(
			(await t.query(api.courses.list, {})).map((c) => c._id),
		).not.toContain(courseId);
		expect(await bob.query(api.courses.mapVersion, { courseId })).toBeNull();
		expect(await t.query(api.courses.mapVersion, { courseId })).toBeNull();
		for (const who of [bob, t]) {
			const error = who === t ? "Not signed in." : notFound;
			await expect(
				who.mutation(api.courses.saveScorecard, { courseId, ...card() }),
			).rejects.toThrow(error);
			await expect(
				who.mutation(api.courses.setSuggested, { courseId, suggested: false }),
			).rejects.toThrow(error);
			await expect(
				who.mutation(api.courses.remove, { courseId }),
			).rejects.toThrow(error);
			await expect(
				who.mutation(api.courses.fork, { courseId }),
			).rejects.toThrow(error);
		}
		await expect(
			t.mutation(api.courses.create, {
				...details,
				holeCount: 18,
				suggest: false,
			}),
		).rejects.toThrow("Not signed in.");
		expect((await alice.query(api.courses.get, { courseId }))?.course._id).toBe(
			courseId,
		);
	});

	it("files, withdraws and refiles a new-course suggestion", async () => {
		const { t, alice, courseId } = await scorecardCourse(18, true);
		const open = () =>
			t.run((ctx) =>
				ctx.db
					.query("courseSuggestions")
					.withIndex("by_user", (q) => q.eq("userId", "user_alice"))
					.collect(),
			);
		expect(await open()).toMatchObject([
			{ courseId, kind: "new-course", status: "open" },
		]);
		expect((await alice.query(api.courses.get, { courseId }))?.suggested).toBe(
			true,
		);
		await alice.mutation(api.courses.setSuggested, {
			courseId,
			suggested: true,
		});
		expect(await open()).toHaveLength(1);
		await alice.mutation(api.courses.setSuggested, {
			courseId,
			suggested: false,
		});
		expect(await open()).toEqual([]);
		await alice.mutation(api.courses.setSuggested, {
			courseId,
			suggested: true,
		});
		await alice.mutation(api.courses.saveScorecard, {
			courseId,
			...card(),
			name: "Vlietlanden Noord",
		});
		expect((await open())[0].message).toContain("Vlietlanden Noord");
		await alice.mutation(api.courses.remove, { courseId });
		expect(await open()).toEqual([]);
	});

	it("does not switch to the catalog version during a round on the course", async () => {
		const { alice, course } = await setup();
		const catalog = course.course;
		const holeCount = course.holes.length === 9 ? 9 : 18;
		const courseId = await alice.mutation(api.courses.create, {
			...details,
			club: catalog.club ?? "",
			holeCount,
			suggest: false,
		});
		await alice.mutation(api.courses.saveScorecard, {
			courseId,
			...card(holeCount),
			club: catalog.club ?? "",
		});
		const own = await alice.query(api.courses.get, { courseId });
		if (!own) throw new Error("course missing");
		await alice.mutation(api.rounds.start, {
			courseId,
			teeId: own.tees[0]._id,
			holeRefs: own.holes.map((h) => h.ref ?? ""),
			format: "stroke",
			players: [{ name: "Alice" }],
		});
		const error = await alice
			.mutation(api.courses.switchToCatalog, {
				courseId,
				catalogId: catalog._id,
			})
			.catch((e: unknown) => e);
		expect((error as ConvexError<{ code: string }>).data.code).toBe(
			"courseInActiveRound",
		);
		expect(await alice.query(api.courses.get, { courseId })).not.toBeNull();
	});

	it("takes no correction, nor one from a copy of it", async () => {
		const { alice, courseId } = await scorecardCourse();
		await expect(
			alice.mutation(api.courses.suggest, { courseId, message: "x" }),
		).rejects.toThrow("Only catalog courses take suggestions.");
		const copyId = await alice.mutation(api.courses.fork, { courseId });
		await expect(
			alice.mutation(api.courses.suggest, { courseId: copyId, message: "x" }),
		).rejects.toThrow("Only catalog courses take suggestions.");
	});

	it("offers the catalog version of the same club, and switches to it", async () => {
		const { t, alice, course } = await setup();
		const catalog = course.course;
		const holeCount = course.holes.length === 9 ? 9 : 18;
		const courseId = await alice.mutation(api.courses.create, {
			name: "Mijn baan",
			club: (catalog.club ?? "").toUpperCase(),
			city: "x",
			holeCount,
			suggest: true,
		});
		const other = await alice.mutation(api.courses.create, {
			...details,
			holeCount: 18,
			suggest: false,
		});
		expect(
			await alice.query(api.courses.mapVersion, { courseId: other }),
		).toBeNull();
		const version = await alice.query(api.courses.mapVersion, { courseId });
		expect(version?._id).toBe(catalog._id);

		await alice.mutation(api.settings.update, { homeCourseId: courseId });
		await expect(
			alice.mutation(api.courses.switchToCatalog, {
				courseId,
				catalogId: other,
			}),
		).rejects.toThrow("not this club's catalog version");
		await alice.mutation(api.courses.switchToCatalog, {
			courseId,
			catalogId: catalog._id,
		});
		expect(await t.run((ctx) => ctx.db.get(courseId))).toBeNull();
		expect((await alice.query(api.settings.get, {})).homeCourseId).toBe(
			catalog._id,
		);
	});

	it("is in the data export, and goes with the account", async () => {
		const { t, alice, bob, courseId } = await scorecardCourse(18, true);
		await alice.mutation(api.courses.saveScorecard, { courseId, ...card() });
		const bobs = await bob.mutation(api.courses.create, {
			...details,
			holeCount: 9,
			suggest: true,
		});

		const data = await collectExport((step) =>
			alice.query(api.account.exportPage, { step }),
		);
		expect(data.tables.courses).toEqual([
			expect.objectContaining({ _id: courseId, club: details.club }),
		]);
		expect(data.tables.courseSuggestions).toEqual([
			expect.objectContaining({ courseId, kind: "new-course" }),
		]);
		expect(data.tables.tees).toHaveLength(2);
		expect(data.tables.holes).toHaveLength(18);

		await alice.mutation(api.account.deleteMyData, {});
		const left = await t.run(async (ctx) => ({
			courses: await ctx.db.query("courses").collect(),
			suggestions: await ctx.db.query("courseSuggestions").collect(),
			rows: (
				await Promise.all(
					(["tees", "holes"] as const).map((table) =>
						ctx.db
							.query(table)
							.withIndex("by_course", (q) => q.eq("courseId", courseId))
							.collect(),
					),
				)
			).flat(),
		}));
		expect(left.courses.map((c) => c._id)).not.toContain(courseId);
		expect(left.courses.map((c) => c._id)).toContain(bobs);
		expect(left.rows).toHaveLength(0);
		expect(left.suggestions.map((s) => s.courseId)).toEqual([bobs]);
	});

	it("caps how many scorecard courses one golfer keeps", async () => {
		const { t, alice } = await setup();
		await t.run(async (ctx) => {
			for (let i = 0; i < MAX_SCORECARD_COURSES; i++) {
				await ctx.db.insert("courses", {
					name: `c${i}`,
					ownerId: "user_alice",
				});
			}
		});
		const data = await refusal(
			alice.mutation(api.courses.create, {
				...details,
				holeCount: 9,
				suggest: false,
			}),
		);
		expect(data.code).toBe("tooManyCourses");
	});
});

describe("clubs and shots", () => {
	it("adds a starter bag once, skipping names already in it (APP-1247)", async () => {
		const { alice, bob } = await setup();
		await alice.mutation(api.clubs.create, {
			name: "driver",
			carryMeters: 250,
		});
		expect(await alice.mutation(api.clubs.createPreset, { size: 7 })).toBe(6);
		const bag = await alice.query(api.clubs.list, {});
		expect(bag.map((c) => c.name)).toEqual([
			"driver",
			"5w",
			"5h",
			"7i",
			"9i",
			"PW",
			"SW",
		]);
		expect(bag[0].carryMeters).toBe(250);
		expect(await alice.mutation(api.clubs.createPreset, { size: 14 })).toBe(8);
		// The 14 has a 4h, not the 7's 5h: both stay.
		expect(await alice.query(api.clubs.list, {})).toHaveLength(15);
		await expect(bob.query(api.clubs.list, {})).resolves.toEqual([]);
	});

	it("protects a matching-name save from an old editor with a stale carry", async () => {
		const { alice } = await setup();
		const clubId = await alice.mutation(api.clubs.create, {
			name: "7i",
			carryMeters: 150,
		});
		await alice.mutation(api.clubs.update, {
			clubId,
			name: "Iron",
			carryMeters: 152,
		});
		await expect(
			alice.mutation(api.clubs.update, {
				clubId,
				name: "Iron",
				carryMeters: 150,
			}),
		).rejects.toThrow();
		expect(
			(await alice.query(api.clubs.history, { clubId }))[0].carryMeters,
		).toBe(152);
	});
	it("refuses a stale installed rename instead of silently restoring a previous carry", async () => {
		const { alice } = await setup();
		const clubId = await alice.mutation(api.clubs.create, {
			name: "7i",
			carryMeters: 150.4,
			totalMeters: 161,
		});
		const [old] = await alice.query(api.clubs.list, {});
		await alice.mutation(api.clubs.update, { clubId, carryMeters: 152.2 });
		await expect(
			alice.mutation(api.clubs.update, {
				clubId,
				name: "Iron",
				carryMeters: old.carryMeters,
			}),
		).rejects.toThrow();
		expect(await alice.query(api.clubs.history, { clubId })).toMatchObject([
			{ carryMeters: 152.2, totalMeters: 161 },
			{ carryMeters: 150.4 },
		]);
	});
	it("bounds a wide reactive range even when the caller requests a larger read budget", () => {
		expect(
			historyLimits({
				cursor: null,
				endCursor: "end",
				numItems: 500,
				maximumRowsRead: 1000,
			}),
		).toEqual({
			cursor: null,
			endCursor: "end",
			numItems: 50,
			maximumRowsRead: 50,
		});
	});
	it("bounds the preview, pages private history and drains deletion batches", async () => {
		const { alice, bob, t } = await setup();
		vi.useFakeTimers();
		try {
			const clubId = await alice.mutation(api.clubs.create, {
				name: "7i",
				carryMeters: 150,
			});
			await t.run(async (ctx) => {
				for (let i = 1; i <= 202; i++)
					await ctx.db.insert("clubDistanceChanges", {
						userId: ALICE.subject,
						clubId,
						carryMeters: 150 + (i % 10),
						source: "entered",
						at: Date.now() + i,
						ordinal: i + 1,
					});
			});
			const args = { clubId, paginationOpts: { numItems: 25, cursor: null } };
			expect(await alice.query(api.clubs.history, { clubId })).toMatchObject([
				{ ordinal: 203 },
				{ ordinal: 202 },
				{ ordinal: 201 },
			]);
			expect((await bob.query(api.clubs.historyPage, args)).page).toEqual([]);
			const first = await alice.query(api.clubs.historyPage, args);
			expect(first.page).toHaveLength(25);
			const next = await alice.query(api.clubs.historyPage, {
				clubId,
				paginationOpts: { numItems: 25, cursor: first.continueCursor },
			});
			expect(next.page[0].ordinal).toBe(178);
			await alice.mutation(api.clubs.remove, { clubId });
			expect((await alice.query(api.clubs.historyPage, args)).page).toEqual([]);
			await expect(
				alice.mutation(api.clubs.update, { clubId, carryMeters: 152 }),
			).rejects.toThrow();
			await t.finishAllScheduledFunctions(vi.runAllTimers);
			expect(
				await t.run((ctx) => ctx.db.query("clubDistanceChanges").collect()),
			).toEqual([]);
		} finally {
			vi.useRealTimers();
		}
	});

	it("lets installed editors rename a yard club without rounding its carry", async () => {
		const { alice } = await setup();
		const carryMeters = 165 / 1.09361;
		const clubId = await alice.mutation(api.clubs.create, {
			name: "7i",
			carryMeters,
			totalMeters: 160,
		});
		const [old] = await alice.query(api.clubs.list, {});
		expect(old.carryMeters).toBe(151);
		await alice.mutation(api.clubs.update, {
			clubId,
			name: "Iron",
			carryMeters: old.carryMeters,
		});
		expect(await alice.query(api.clubs.list, { exact: true })).toMatchObject([
			{ name: "Iron", carryMeters, totalMeters: 160 },
		]);
		expect(await alice.query(api.clubs.history, { clubId })).toHaveLength(1);
		await expect(
			alice.mutation(api.clubs.update, {
				clubId,
				carryMeters: 152,
				expected: { carryMeters: 150 },
			}),
		).rejects.toThrow();
		await alice.mutation(api.clubs.update, {
			clubId,
			carryMeters: 151,
			expected: { carryMeters, totalMeters: 160 },
		});
		expect(await alice.query(api.clubs.history, { clubId })).toMatchObject([
			{ carryMeters: 151 },
			{ carryMeters },
		]);
	});
	it("records only changed distances, protects history, and preserves compatible installed writes", async () => {
		const { alice, bob, t } = await setup();
		const clubId = await alice.mutation(api.clubs.create, {
			name: "7i",
			carryMeters: 150,
			totalMeters: 162,
		});
		const history = () => alice.query(api.clubs.history, { clubId });
		expect(await history()).toMatchObject([
			{
				carryMeters: 150,
				totalMeters: 162,
				source: "entered",
				at: expect.any(Number),
			},
		]);
		expect(await bob.query(api.clubs.history, { clubId })).toEqual([]);
		expect(await t.query(api.clubs.history, { clubId })).toEqual([]);
		await alice.mutation(api.clubs.update, {
			clubId,
			name: "Iron",
			carryMeters: 150,
		});
		expect(await history()).toHaveLength(1);
		await alice.mutation(api.clubs.update, {
			clubId,
			totalMeters: 164,
			shots: 11,
		});
		await alice.mutation(api.clubs.update, {
			clubId,
			name: "Iron",
			carryMeters: 151,
		});
		expect(await history()).toMatchObject([
			{ carryMeters: 151, totalMeters: 164 },
			{ source: "measured", shots: 11, totalMeters: 164 },
			{ carryMeters: 150 },
		]);
		await alice.mutation(api.clubs.update, { clubId, carryMeters: 165 });
		expect((await history())[0].totalMeters).toBeUndefined();
		await alice.mutation(api.clubs.update, { clubId, totalMeters: 170 });
		await alice.mutation(api.clubs.update, { clubId, totalMeters: null });
		expect((await history())[0].totalMeters).toBeUndefined();
		await alice.mutation(api.clubs.remove, { clubId });
		expect(
			await t.run((ctx) => ctx.db.query("clubDistanceChanges").collect()),
		).toEqual([]);
	});
	it("captures legacy carry without a fabricated date and rejects invalid totals atomically", async () => {
		const { t, alice } = await setup();
		const clubId = await t.run((ctx) =>
			ctx.db.insert("clubs", {
				userId: ALICE.subject,
				name: "7i",
				carryMeters: 150,
				sortOrder: 0,
			}),
		);
		await expect(
			alice.mutation(api.clubs.create, {
				name: "bad",
				carryMeters: 150,
				totalMeters: 145,
			}),
		).rejects.toThrow();
		await expect(
			alice.mutation(api.clubs.update, { clubId, totalMeters: 145 }),
		).rejects.toThrow();
		expect(await alice.query(api.clubs.history, { clubId })).toEqual([]);
		await alice.mutation(api.clubs.update, { clubId, totalMeters: 160 });
		const history = await alice.query(api.clubs.history, { clubId });
		expect(history).toMatchObject([{ totalMeters: 160 }, { carryMeters: 150 }]);
		expect(history[1].at).toBeUndefined();
	});
	it("keep one user's clubs and shots from another", async () => {
		const { alice, bob, course } = await setup();
		const clubId = await alice.mutation(api.clubs.create, {
			name: "7i",
			carryMeters: 150,
		});
		const roundId = await startRound(alice, course);
		const shotId = await alice.mutation(api.shots.mark, {
			roundId,
			holeIndex: 0,
			position: { lat: 51.6, lng: 4.87 },
		});

		expect(await bob.query(api.clubs.list, {})).toEqual([]);
		expect(await bob.query(api.shots.mine, {})).toEqual([]);
		expect(await bob.query(api.rounds.detail, { roundId })).toBeNull();
		await expect(
			bob.mutation(api.clubs.update, { clubId, carryMeters: 1 }),
		).rejects.toThrow("Club not found.");
		await expect(
			bob.mutation(api.clubs.reorder, { orderedIds: [clubId] }),
		).rejects.toThrow("Club not found.");
		await expect(bob.mutation(api.clubs.remove, { clubId })).rejects.toThrow(
			"Club not found.",
		);
		expect(await bob.query(api.shots.forRound, { roundId })).toBeNull();
		await expect(
			bob.mutation(api.shots.setClub, { shotId, club: "PW" }),
		).rejects.toThrow("Shot not found.");
		await expect(bob.mutation(api.rounds.finish, { roundId })).rejects.toThrow(
			"Round not found.",
		);
		await expect(bob.mutation(api.rounds.abandon, { roundId })).rejects.toThrow(
			"Round not found.",
		);
	});
});

describe("hole averages on a course", () => {
	type Who = Awaited<ReturnType<typeof setup>>["alice"];
	type Course = NonNullable<Awaited<ReturnType<typeof setup>>["course"]>;

	const firstNine = (course: Course) =>
		course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : []));

	/** A finished round with one result on its first hole. */
	async function played(
		who: Who,
		course: Course,
		result: { strokes?: number; putts?: number; nr?: boolean },
		options: {
			teeIndex?: number;
			refs?: string[];
			finish?: boolean;
			simulated?: boolean;
		} = {},
	) {
		const { teeIndex = 0, refs, finish = true, simulated } = options;
		const roundId = await who.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[teeIndex]._id,
			holeRefs: refs ?? firstNine(course),
			format: "stroke",
			players: [{ name: "Owner", handicapIndex: 18 }, { name: "Guest" }],
			simulated,
		});
		await who.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [
				{ playerIndex: 0, ...result },
				{ playerIndex: 1, strokes: 12 },
			],
		});
		if (finish) await who.mutation(api.rounds.finish, { roundId });
		return roundId;
	}

	it("averages the owner's finished rounds, from any tee", async () => {
		const { t, alice, course } = await setup();
		const args = { courseId: course.course._id };
		const first = course.holes[0].ref;
		expect(await alice.query(api.rounds.courseHoleAverages, args)).toEqual({
			rounds: 0,
			holes: [],
		});
		await played(alice, course, { strokes: 4, putts: 1 });
		await played(
			alice,
			course,
			{ strokes: 6, putts: 2 },
			{ teeIndex: course.tees.length - 1 },
		);
		await played(alice, course, { nr: true });
		const result = await alice.query(api.rounds.courseHoleAverages, args);
		expect(result.rounds).toBe(2);
		expect(result.holes).toHaveLength(1);
		expect(result.holes[0]).toMatchObject({
			ref: first,
			strokes: 5,
			putts: 1.5,
		});
		expect(course.tees.length).toBeGreaterThan(1);
		// Signed out: nothing.
		expect(await t.query(api.rounds.courseHoleAverages, args)).toEqual({
			rounds: 0,
			holes: [],
		});
	});

	it("never counts another user's rounds", async () => {
		const { alice, bob, course } = await setup();
		const args = { courseId: course.course._id };
		await played(alice, course, { strokes: 4 });
		await played(bob, course, { strokes: 9 });
		const [mine] = (await alice.query(api.rounds.courseHoleAverages, args))
			.holes;
		expect(mine.strokes).toBe(4);
		const his = await bob.query(api.rounds.courseHoleAverages, args);
		expect(his).toMatchObject({ rounds: 1, holes: [{ strokes: 9 }] });
	});

	it("matches holes by number, not by their place in the round", async () => {
		const { alice, course } = await setup();
		const refs = firstNine(course);
		// The second hole, played as the round's first.
		await played(
			alice,
			course,
			{ strokes: 7 },
			{ refs: [...refs.slice(1), refs[0]] },
		);
		const { holes } = await alice.query(api.rounds.courseHoleAverages, {
			courseId: course.course._id,
		});
		expect(holes).toMatchObject([{ ref: refs[1], strokes: 7 }]);
	});

	it("leaves out active and simulated rounds, scrambles and other courses", async () => {
		const { t, alice, course } = await setup();
		const args = { courseId: course.course._id };
		await played(
			alice,
			course,
			{ strokes: 4 },
			{ simulated: true, finish: false },
		);
		const simulated = await t.run((ctx) => ctx.db.query("rounds").first());
		if (!simulated) throw new Error("simulation missing");
		// Finishing deletes a simulation; one left behind still never counts.
		const { _id, _creationTime, ...copy } = simulated;
		await t.run(async (ctx) => {
			const left = await ctx.db.insert("rounds", {
				...copy,
				status: "finished",
				simulated: true,
			});
			const scramble = await ctx.db.insert("rounds", {
				...copy,
				status: "finished",
				simulated: undefined,
				format: "scramble",
			});
			for (const roundId of [left, scramble]) {
				await ctx.db.insert("holeScores", {
					roundId,
					holeIndex: 0,
					playerIndex: 0,
					strokes: 3,
				});
			}
		});
		await played(alice, course, { strokes: 5 }, { finish: false });
		const none = { rounds: 0, holes: [] };
		expect(await alice.query(api.rounds.courseHoleAverages, args)).toEqual(
			none,
		);

		const active = await alice.query(api.rounds.active, {});
		if (!active) throw new Error("active round missing");
		await alice.mutation(api.rounds.finish, { roundId: active.round._id });
		const other = (await alice.query(api.courses.list, {})).find(
			(c) => c._id !== course.course._id,
		);
		if (!other) throw new Error("second course missing");
		expect(
			await alice.query(api.rounds.courseHoleAverages, {
				courseId: other._id,
			}),
		).toEqual(none);
		expect(
			(await alice.query(api.rounds.courseHoleAverages, args)).rounds,
		).toBe(1);
	});
});

describe("biggest leak", () => {
	it("returns the owner's per-hole fields and never another user's", async () => {
		const { t, alice, bob, course } = await setup();
		const roundId = await startRound(alice, course);
		await saveScore(alice, {
			roundId,
			holeIndex: 0,
			playerIndex: 0,
			strokes: 6,
			putts: 3,
			penalties: 1,
			fir: false,
			firMiss: "left",
		});
		await alice.mutation(api.shots.mark, {
			roundId,
			holeIndex: 0,
			position: { lat: 51.6, lng: 4.87 },
		});
		const active = await alice.query(api.rounds.leakRounds, { roundId });
		// A round in play is neither in the window nor a round to look at.
		expect(active).toEqual({ rounds: [], round: null });
		await alice.mutation(api.rounds.finish, { roundId });

		const own = await alice.query(api.rounds.leakRounds, { roundId });
		expect(own.rounds).toHaveLength(1);
		expect(own.round?.id).toBe(roundId);
		const [first] = own.rounds[0].holes;
		expect(first).toMatchObject({
			ref: course.holes[0].ref,
			strokes: 6,
			putts: 3,
			penalties: 1,
			fir: false,
			firMiss: "left",
		});
		expect(first.par).toBeTypeOf("number");
		// The catalog course has green geometry, so the shot has a distance.
		const geometry = await t.run((ctx) =>
			ctx.db
				.query("holeGeometry")
				.withIndex("by_course", (q) => q.eq("courseId", course.course._id))
				.collect(),
		);
		expect(
			geometry.some((g) => g.ref === first.ref && g.greens.length > 0),
		).toBe(true);
		expect(first.shotMeters).toHaveLength(1);
		expect(own.rounds[0].holes[1].strokes).toBeUndefined();

		expect(await bob.query(api.rounds.leakRounds, { roundId })).toEqual({
			rounds: [],
			round: null,
		});
		expect(await t.query(api.rounds.leakRounds, { roundId })).toEqual({
			rounds: [],
			round: null,
		});

		// Synced holes carry greenCentroid so leakRounds stays exact even
		// without reading holeGeometry polygons.
		await t.run(async (ctx) => {
			for (const row of await ctx.db
				.query("holeGeometry")
				.withIndex("by_course", (q) => q.eq("courseId", course.course._id))
				.collect()) {
				await ctx.db.delete(row._id);
			}
		});
		const withoutGeometry = await alice.query(api.rounds.leakRounds, {
			roundId,
		});
		expect(withoutGeometry.rounds[0].holes[0].shotMeters).toEqual(
			first.shotMeters,
		);
	});

	it("courseCatalog:sync stamps catalogHash and skips unchanged writes", async () => {
		const { t } = await setup();
		expect(await t.query(internal.courseCatalog.catalogHash, {})).toBeNull();
		await t.run(async (ctx) => {
			for (const row of catalogGeometryRows()) {
				await ctx.db.insert("catalogGeometry", row);
			}
		});
		await t.action(internal.courseCatalog.sync, { catalogHash: "abc123" });
		expect(await t.query(internal.courseCatalog.catalogHash, {})).toBe(
			"abc123",
		);
		const holesWithCentroid = await t.run(async (ctx) =>
			(await ctx.db.query("holes").collect()).filter(
				(h) => h.greenCentroid !== undefined,
			),
		);
		expect(holesWithCentroid.length).toBeGreaterThan(0);

		// A subsequent sync that fails midway invalidates the previous hash so
		// rolling back to the earlier catalog still runs a full sync.
		await t.run(async (ctx) => {
			for (const row of await ctx.db.query("catalogGeometry").collect()) {
				await ctx.db.delete(row._id);
			}
		});
		await expect(
			t.action(internal.courseCatalog.sync, { catalogHash: "def456" }),
		).rejects.toThrow(/No catalogGeometry rows/);
		expect(await t.query(internal.courseCatalog.catalogHash, {})).toBeNull();
	});
});

describe("account", () => {
	it("drains large legacy history without deleting a newly created bag or another owner’s rows", async () => {
		const { alice, bob, t } = await setup();
		vi.useFakeTimers();
		try {
			const clubId = await alice.mutation(api.clubs.create, {
				name: "7i",
				carryMeters: 150,
			});
			const other = await bob.mutation(api.clubs.create, {
				name: "5i",
				carryMeters: 170,
			});
			await t.run(async (ctx) => {
				for (let i = 0; i < 405; i++)
					await ctx.db.insert("clubDistanceChanges", {
						userId: ALICE.subject,
						clubId,
						carryMeters: 150 + (i % 10),
						source: "entered",
					});
			});
			await alice.mutation(api.account.deleteMyData, {});
			expect(await alice.query(api.clubs.list, {})).toEqual([]);
			expect(
				await t.run((ctx) =>
					ctx.db
						.query("clubDistanceChanges")
						.withIndex("by_user", (q) => q.eq("userId", ALICE.subject))
						.collect(),
				),
			).toHaveLength(206);
			vi.setSystemTime(Date.now() + 1000);
			const fresh = await alice.mutation(api.clubs.create, {
				name: "PW",
				carryMeters: 100,
			});
			await t.finishAllScheduledFunctions(vi.runAllTimers);
			const ids = await t.run(async (ctx) =>
				(await ctx.db.query("clubDistanceChanges").collect()).map(
					(row) => row.clubId,
				),
			);
			expect(ids).toEqual([other, fresh]);
		} finally {
			vi.useRealTimers();
		}
	});
	it("names the verified caller, or nobody", async () => {
		const { t, alice } = await setup();
		expect(await alice.query(api.account.viewer, {})).toBe("user_alice");
		expect(await t.query(api.account.viewer, {})).toBeNull();
	});

	it("deletes the caller's data and nobody else's", async () => {
		const { t, alice, bob, course } = await setup();
		const aliceRound = await startRound(alice, course);
		await alice.mutation(api.shots.mark, {
			roundId: aliceRound,
			holeIndex: 0,
			position: { lat: 51.6, lng: 4.87 },
		});
		await alice.mutation(api.settings.update, { handicapIndex: 18 });
		await startRound(bob, course);
		await bob.mutation(api.settings.update, { handicapIndex: 18 });

		await alice.mutation(api.account.deleteMyData, {});

		expect(await alice.query(api.rounds.active, {})).toBeNull();
		expect(await bob.query(api.rounds.active, {})).not.toBeNull();
		const leftovers = await t.run(async (ctx) => ({
			shots: await ctx.db.query("shots").collect(),
			settings: await ctx.db.query("userSettings").collect(),
		}));
		expect(leftovers.shots).toHaveLength(0);
		expect(leftovers.settings.map((s) => s.userId)).toEqual([BOB.subject]);
	});

	it("deletes the caller's course copies and suggestions, not the catalog", async () => {
		const { t, alice, bob, course } = await setup();
		const catalogId = course.course._id;
		const aliceCopy = await alice.mutation(api.courses.fork, {
			courseId: catalogId,
		});
		await alice.mutation(api.courses.suggest, {
			courseId: aliceCopy,
			message: "hole 1 is a par 4",
		});
		const bobCopy = await bob.mutation(api.courses.fork, {
			courseId: catalogId,
		});
		await bob.mutation(api.courses.suggest, {
			courseId: catalogId,
			message: "hole 2 is a par 5",
		});

		await alice.mutation(api.account.deleteMyData, {});

		const left = await t.run(async (ctx) => ({
			courses: await ctx.db.query("courses").collect(),
			suggestions: await ctx.db.query("courseSuggestions").collect(),
			copyRows: (
				await Promise.all(
					(["tees", "holes", "holeGeometry"] as const).map((table) =>
						ctx.db
							.query(table)
							.withIndex("by_course", (q) => q.eq("courseId", aliceCopy))
							.collect(),
					),
				)
			).flat(),
		}));
		const ids = left.courses.map((c) => c._id);
		expect(ids).not.toContain(aliceCopy);
		expect(ids).toContain(bobCopy);
		expect(ids).toContain(catalogId);
		expect(left.copyRows).toHaveLength(0);
		expect(left.suggestions.map((s) => s.userId)).toEqual([BOB.subject]);
		expect(await alice.query(api.courses.get, { courseId: catalogId })).toEqual(
			course,
		);
	});
});

type Who = Awaited<ReturnType<typeof setup>>["alice"];
type Course = Awaited<ReturnType<typeof setup>>["course"];

/** A row in every user-owned table: settings, clubs, a scored round with
 *  a shot, a past round with notes logged by a connected app (and its
 *  receipt), two course copies (tees, holes, geometry) and a suggestion. */
async function fillEveryTable(who: Who, course: Course, name: string) {
	const catalogId = course.course._id;
	await who.mutation(api.courses.saveHoleNote, {
		courseId: catalogId,
		holeNumber: 1,
		text: name,
	});
	await who.mutation(api.settings.update, {
		homeCourseId: catalogId,
		handicapIndex: 12.4,
	});
	await who.mutation(api.clubs.create, { name: "7i", carryMeters: 150 });
	const roundId = await startRound(who, course);
	await saveScore(who, {
		roundId,
		holeIndex: 0,
		playerIndex: 0,
		strokes: 5,
		putts: 2,
		fir: false,
		firMiss: "left",
		bunker: true,
	});
	await who.mutation(api.shots.mark, {
		roundId,
		holeIndex: 0,
		position: { lat: 51.6, lng: 4.87 },
	});
	await who.mutation(api.liveShares.start, { roundId });
	await who.mutation(api.roundInvites.create, { roundId });
	await who.run((ctx) =>
		ctx.db.insert("roundSeats", {
			roundId,
			userId: "guest",
			playerIndex: 1,
			name: "Guest",
			pending: false,
		}),
	);
	const copyId = await who.mutation(api.courses.fork, {
		courseId: catalogId,
		name: `${name}'s copy`,
	});
	await who.mutation(api.courses.fork, { courseId: catalogId });
	await who.mutation(api.courses.suggest, {
		courseId: catalogId,
		message: `${name}: hole 1 is a par 4`,
	});
	const photoId = await uploadPhoto(who, `${name}-photo-1`);
	await who.mutation(api.courses.suggestMissing, {
		club: `${name}'s club`,
		location: { lat: 52.1, lng: 5.1 },
		photoId,
		submissionKey: `${name}-draft-1`,
	});
	const pastId = await who.mutation(
		api.rounds.logPast,
		pastRound(course, { notes: `${name}: windy` }),
	);
	const { code } = await who.mutation(
		api.competitions.create,
		competitionArgs(course, { name: `${name}'s cup` }),
	);
	await who.mutation(api.competitions.register, {
		code,
		startHoleIndex: 0,
		players: [{ name, tee: 0 }],
	});
	return { roundId, copyId, pastId };
}

/** The first bytes of a JPEG, which is all the upload checks. */
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);

/** Upload a scorecard photo as the phone does; its `suggestionPhotos` id. */
async function uploadPhoto(who: Who, key: string, body: BodyInit = JPEG) {
	const response = await who.fetch(`/suggestions/photo?key=${key}`, {
		method: "POST",
		headers: { "Content-Type": "image/jpeg" },
		body,
	});
	const json = (await response.json()) as { photoId?: string; code?: string };
	if (!json.photoId) throw new Error(`upload refused: ${json.code}`);
	return json.photoId as Id<"suggestionPhotos">;
}

/** `rounds.logPast` args for a 9-hole stroke round played a week ago. */
function pastRound(
	course: Course,
	overrides: Partial<FunctionArgs<typeof api.rounds.logPast>> = {},
): FunctionArgs<typeof api.rounds.logPast> {
	const holes = course.holes.slice(0, 9);
	return {
		operationId: "mcp:op-1",
		courseId: course.course._id,
		teeId: course.tees[0]._id,
		holeRefs: holes.flatMap((h) => (h.ref ? [h.ref] : [])),
		format: "stroke",
		startedAt: Date.now() - 7 * 86_400_000,
		playerName: "Alice",
		scores: holes.map((hole, holeIndex) => ({
			holeIndex,
			strokes: (hole.par ?? 4) + 1,
			putts: 2,
		})),
		...overrides,
	};
}

describe("data export", () => {
	const exportOf = (who: Who) =>
		collectExport((step) => who.query(api.account.exportPage, { step }));

	const rowIds = (data: DataExport) =>
		Object.values(data.tables).flatMap((rows) =>
			rows.map((row) => (row as { _id: string })._id),
		);

	it("refuses without a session", async () => {
		const t = convexTest(schema, modules);
		await expect(t.query(api.account.exportPage, {})).rejects.toThrow(
			"Not signed in.",
		);
	});

	it("classifies every table in the schema", () => {
		expect(Object.keys(USER_DATA).sort()).toEqual(
			Object.keys(schema.tables).sort(),
		);
		for (const treatment of Object.values(USER_DATA)) {
			if (treatment.kind === "child") {
				expect(OWNED_TABLES).toContain(treatment.parent);
			}
		}
	});

	it("exports a row of every user-owned table, and nobody else's", async () => {
		const { t, alice, bob, course } = await setup();
		const { roundId, copyId, pastId } = await fillEveryTable(
			alice,
			course,
			"Alice",
		);
		await fillEveryTable(bob, course, "Bob");

		const data = await exportOf(alice);

		expect(data.format).toBe("fairway-data-export");
		expect(data.version).toBe(1);
		expect(Date.parse(data.exportedAt)).not.toBeNaN();
		for (const [table, treatment] of Object.entries(USER_DATA)) {
			if (treatment.kind === "shared" || treatment.kind === "receipt") continue;
			expect(data.tables[table]?.length, table).toBeGreaterThan(0);
		}
		// Idempotency receipts are bookkeeping, not the user's data.
		expect(data.tables.mcpReceipts).toBeUndefined();
		// A flight's write key never leaves Convex (APP-1731).
		expect(data.tables.roundInvites[0]).not.toHaveProperty("token");
		expect(data.tables.roundSeats[0]).not.toHaveProperty("userId");
		expect(data.tables.competitionFlights).toHaveLength(1);
		expect(data.tables.competitionFlights[0]).not.toHaveProperty("key");
		expect(data.tables.competitions[0]).not.toHaveProperty("ownerId");
		// Two copies, one per page: the walk goes past the first page.
		expect(data.tables.courses).toHaveLength(2);
		expect(data.tables.rounds).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ _id: roundId }),
				expect.objectContaining({ _id: pastId, notes: "Alice: windy" }),
			]),
		);
		expect(data.tables.rounds).toHaveLength(2);
		expect(
			data.tables.holeScores.filter(
				(s) => (s as { roundId: string }).roundId === roundId,
			),
		).toEqual([
			expect.objectContaining({
				roundId,
				strokes: 5,
				putts: 2,
				fir: false,
				firMiss: "left",
				bunker: true,
			}),
		]);
		const copyHoles = data.tables.holes as { courseId: string }[];
		expect(copyHoles.length).toBe(course.holes.length * 2);
		expect(copyHoles.some((h) => h.courseId === copyId)).toBe(true);

		// Bob's rows are not in Alice's file, and no row carries a user id.
		const bobIds = await t.run(async (ctx) => {
			const rounds = await ctx.db
				.query("rounds")
				.withIndex("by_user", (q) => q.eq("userId", BOB.subject))
				.collect();
			const copies = await ctx.db
				.query("courses")
				.withIndex("by_owner", (q) => q.eq("ownerId", BOB.subject))
				.collect();
			return [...rounds, ...copies].map((d) => d._id as string);
		});
		const ids = rowIds(data);
		expect(ids.filter((id) => bobIds.includes(id))).toEqual([]);
		expect(new Set(ids).size).toBe(ids.length);
		const text = JSON.stringify(data);
		expect(text).not.toContain(BOB.subject);
		expect(text).not.toContain(ALICE.subject);
		expect(text).not.toContain("Bob: hole 1");

		// The catalog course the round, settings and suggestion name, by name.
		expect(data.catalog.courses).toEqual([
			{
				_id: course.course._id,
				name: course.course.name,
				city: course.course.city,
			},
		]);
		expect(data.catalog.tees).toEqual([
			expect.objectContaining({
				_id: course.tees[0]._id,
				name: course.tees[0].name,
			}),
		]);
	});

	it("is empty after the account's data is deleted", async () => {
		const { alice, bob, course } = await setup();
		await fillEveryTable(alice, course, "Alice");
		await fillEveryTable(bob, course, "Bob");

		await alice.mutation(api.account.deleteMyData, {});

		const data = await exportOf(alice);
		for (const [table, treatment] of Object.entries(USER_DATA)) {
			if (treatment.kind === "shared" || treatment.kind === "receipt") continue;
			expect(data.tables[table], table).toEqual([]);
		}
		expect(rowIds(await exportOf(bob)).length).toBeGreaterThan(0);
	});

	// The export reads child rows through their parents, so it cannot see a
	// score or hole left behind by a deleted round or copy. This reads every
	// table in the registry directly: after deletion each holds exactly the
	// rows it held before the caller wrote anything (the catalog and Bob's).
	it("deletes every row the caller wrote, in every table, and nothing else", async () => {
		const { t, alice, bob, course } = await setup();
		await fillEveryTable(bob, course, "Bob");
		const snapshot = () =>
			t.run(async (ctx) => {
				const ids: Record<string, string[]> = {};
				for (const table of Object.keys(USER_DATA) as TableNames[]) {
					const rows = await ctx.db.query(table).collect();
					ids[table] = rows.map((row) => row._id as string).sort();
				}
				return ids;
			});
		const before = await snapshot();
		await fillEveryTable(alice, course, "Alice");
		const filled = await snapshot();
		for (const [table, treatment] of Object.entries(USER_DATA)) {
			if (treatment.kind === "shared") continue;
			expect(filled[table].length, table).toBeGreaterThan(before[table].length);
		}

		await alice.mutation(api.account.deleteMyData, {});

		expect(await snapshot()).toEqual(before);
	});

	it("refuses a table it does not export", async () => {
		const { alice } = await setup();
		const refused = await alice
			.query(api.account.exportPage, {
				step: { table: "holes", cursor: null },
			})
			.catch((e: unknown) => e);
		expect(refused).toBeInstanceOf(ConvexError);
		expect((refused as ConvexError<{ code: string }>).data.code).toBe(
			"unknownExportTable",
		);
	});
});

describe("account portal", () => {
	/** Every page from the first (`cursor: null`) until `next` is null. */
	async function drain(who: Pick<Who, "query">): Promise<PortalExportPage[]> {
		const pages: PortalExportPage[] = [];
		let cursor: string | null = null;
		for (let i = 0; i < 1000; i++) {
			const page: PortalExportPage = await who.query(
				api.accountPortal.exportPage,
				{ cursor },
			);
			expect(page).toMatchObject({ contract: 1, app: "fairway" });
			pages.push(page);
			if (page.next === null) return pages;
			cursor = page.next;
		}
		throw new Error("Portal export did not finish.");
	}

	const merged = (pages: PortalExportPage[]) => {
		const tables: Record<string, unknown[]> = {};
		for (const page of pages) {
			for (const [table, rows] of Object.entries(page.tables)) {
				tables[table] = [...(tables[table] ?? []), ...rows];
			}
		}
		return tables;
	};

	/** Every row in the database, to show a portal call writes nothing. */
	const everything = (t: ReturnType<typeof convexTest>) =>
		t.run(async (ctx) => {
			const ids: Record<string, string[]> = {};
			for (const table of Object.keys(USER_DATA) as TableNames[]) {
				const rows = await ctx.db.query(table).collect();
				ids[table] = rows.map((row) => row._id as string).sort();
			}
			return ids;
		});

	it("exports only the participant's own submitted seat through both account paths", async () => {
		const { alice, bob, course, t } = await setup();
		const roundId = await startRound(alice, course);
		const a = api.roundInvites;
		await alice.mutation(a.create, { roundId });
		const token = (await alice.query(a.manage, { roundId }))?.token;
		if (!token) throw new Error("Missing invite");
		await bob.mutation(a.join, { token, name: "Bob on the green" });
		const other = t.withIdentity({ subject: "third" });
		await other.mutation(a.join, { token, name: "Another player" });
		const data = await collectExport((step) =>
			bob.query(api.account.exportPage, { step }),
		);
		const portal = merged(await drain(bob));
		expect(portal).toEqual({ roundSeats: data.tables.roundSeats });
		expect(portal.roundSeats).toEqual([
			{
				_id: expect.any(String),
				_creationTime: expect.any(Number),
				roundId,
				playerIndex: 1,
				name: "Bob on the green",
				pending: false,
			},
		]);
		expect(data.tables.rounds).toEqual([]);
		expect(data.tables.roundInvites).toEqual([]);
		expect(data.catalog).toEqual({ courses: [], tees: [] });
		expect(
			(await bob.query(api.accountPortal.summary, {}))?.counts,
		).toContainEqual({ key: "rounds", count: 1, more: false });
		const owner = merged(await drain(alice));
		for (const row of owner.roundSeats) expect(row).not.toHaveProperty("name");
	});

	it("keeps a pending guest's submitted name private in a mixed export", async () => {
		const { alice, bob, course } = await setup();
		const { roundId } = await fillEveryTable(alice, course, "Alice");
		const own = await startRound(bob, course);
		await bob.mutation(api.roundInvites.create, { roundId: own });
		const link = await bob.query(api.roundInvites.manage, { roundId: own });
		if (!link?.token) throw new Error("Missing invite");
		await bob.run(async (ctx) => {
			const round = await ctx.db.get(own);
			if (!round) throw new Error("Missing round");
			await ctx.db.patch(own, {
				players: [...round.players, { name: "Guest" }],
			});
		});
		expect(
			await alice.mutation(api.roundInvites.join, {
				token: link.token,
				index: 1,
				name: "Only in my export",
			}),
		).toBe(true);
		const tables = merged(await drain(alice));
		expect(tables.roundSeats).toEqual([
			expect.objectContaining({ roundId }),
			expect.objectContaining({
				roundId: own,
				name: "Only in my export",
				pending: true,
			}),
		]);
		expect(tables.roundSeats[0]).not.toHaveProperty("name");
		expect(JSON.stringify(merged(await drain(bob)))).not.toContain(
			"Only in my export",
		);
		expect(
			(
				await collectExport((step) =>
					alice.query(api.account.exportPage, { step }),
				)
			).tables.roundSeats,
		).toEqual(tables.roundSeats);
	});

	it("answers a never-used caller with null and an empty export, writing nothing", async () => {
		const { t, alice, bob, course } = await setup();
		await fillEveryTable(bob, course, "Bob");
		const before = await everything(t);

		expect(await alice.query(api.accountPortal.summary, {})).toBeNull();
		expect(await alice.query(api.accountPortal.deletionBlocker, {})).toBeNull();
		expect(await drain(alice)).toEqual([
			{ contract: 1, app: "fairway", tables: {}, next: null },
		]);

		expect(await everything(t)).toEqual(before);
	});

	it("answers without a session as a never-used caller", async () => {
		const t = convexTest(schema, modules);
		expect(await t.query(api.accountPortal.summary, {})).toBeNull();
		expect(await t.query(api.accountPortal.deletionBlocker, {})).toBeNull();
		expect(await drain(t)).toEqual([
			{ contract: 1, app: "fairway", tables: {}, next: null },
		]);
	});

	it("counts the caller's rows and exports them across pages to the end", async () => {
		const { alice, bob, course } = await setup();
		const { roundId, copyId } = await fillEveryTable(alice, course, "Alice");
		await fillEveryTable(bob, course, "Bob");

		expect(await alice.query(api.accountPortal.summary, {})).toEqual({
			contract: 1,
			lastActiveAt: null,
			counts: [
				{ key: "rounds", count: 2, more: false },
				{ key: "holeNotes", count: 1, more: false },
				{ key: "shots", count: 1, more: false },
				{ key: "clubs", count: 1, more: false },
				{ key: "clubDistanceChanges", count: 1, more: false },
				{ key: "courseCopies", count: 2, more: false },
				{ key: "courseSuggestions", count: 2, more: false },
				{ key: "suggestionPhotos", count: 1, more: false },
				{ key: "competitions", count: 1, more: false },
				{ key: "settings", count: 1, more: false },
			],
		});

		const pages = await drain(alice);
		// One course copy per page: the walk goes past several pages.
		expect(pages.length).toBeGreaterThan(2);
		for (const page of pages.slice(0, -1)) {
			expect(typeof page.next).toBe("string");
		}
		const tables = merged(pages);
		// The same rows as the in-app export, catalog rows under their own keys.
		const inApp = await collectExport((step) =>
			alice.query(api.account.exportPage, { step }),
		);
		for (const [table, rows] of Object.entries(inApp.tables)) {
			expect(tables[table] ?? [], table).toEqual(rows);
		}
		expect(tables.catalogCourses).toEqual(
			expect.arrayContaining(inApp.catalog.courses),
		);
		expect(new Set(tables.catalogTees)).toEqual(new Set(inApp.catalog.tees));
		expect(tables.rounds).toEqual(
			expect.arrayContaining([expect.objectContaining({ _id: roundId })]),
		);
		expect(tables.mcpReceipts).toBeUndefined();
		expect(tables.courses).toEqual(
			expect.arrayContaining([expect.objectContaining({ _id: copyId })]),
		);
		// Rows only: a cursor is opaque and goes back to the caller alone.
		const text = JSON.stringify(tables);
		expect(text).not.toContain(ALICE.subject);
		expect(text).not.toContain(BOB.subject);
		expect(text).not.toContain("Bob: hole 1");
	});

	it("caps a count at 1,000 rows and says there are more", async () => {
		const { t, alice } = await setup();
		await t.run(async (ctx) => {
			for (let i = 0; i < 1001; i++) {
				await ctx.db.insert("clubs", {
					userId: ALICE.subject,
					name: `Club ${i}`,
					carryMeters: 100,
					sortOrder: i,
				});
			}
		});
		const summary = await alice.query(api.accountPortal.summary, {});
		expect(summary?.counts).toContainEqual({
			key: "clubs",
			count: 1000,
			more: true,
		});
	});

	// Fairway has no deletion blocker: deleteMyData refuses no one, and an
	// open round (fillEveryTable leaves one active) is the caller's own.
	it("reports no blocker for a caller mid-round", async () => {
		const { alice, course } = await setup();
		await fillEveryTable(alice, course, "Alice");
		expect(await alice.query(api.rounds.active, {})).not.toBeNull();
		expect(await alice.query(api.accountPortal.deletionBlocker, {})).toBeNull();
	});

	it("shows a second account none of the first account's rows", async () => {
		const { t, alice, bob, course } = await setup();
		await fillEveryTable(alice, course, "Alice");
		await fillEveryTable(bob, course, "Bob");

		const aliceIds = await t.run(async (ctx) => {
			const ids: string[] = [];
			for (const table of OWNED_TABLES) {
				const owned = USER_DATA[table];
				if (owned.kind !== "owned") continue;
				const rows = await ctx.db.query(table).collect();
				for (const row of rows) {
					if ((row as Record<string, unknown>)[owned.field] === ALICE.subject) {
						ids.push(row._id);
					}
				}
			}
			return ids;
		});
		expect(aliceIds.length).toBeGreaterThan(0);

		const bobRows = Object.values(merged(await drain(bob))).flat();
		const bobIds = bobRows.map((row) => (row as { _id: string })._id);
		expect(bobIds.filter((id) => aliceIds.includes(id))).toEqual([]);
		const bobText = JSON.stringify(bobRows);
		expect(bobText).not.toContain("Alice: hole 1");
		expect(bobText).not.toContain("Alice's copy");
		expect(bobText).not.toContain(ALICE.subject);
		// Bob's counts are his own, not the sum of both accounts.
		const summary = await bob.query(api.accountPortal.summary, {});
		expect(summary?.counts).toContainEqual({
			key: "courseCopies",
			count: 2,
			more: false,
		});
	});

	it("names every owned table in the summary, each once", async () => {
		expect(COUNT_KEYS.map((c) => c.table).sort()).toEqual(
			[...OWNED_TABLES].sort(),
		);
		expect(new Set(COUNT_KEYS.map((c) => c.key)).size).toBe(COUNT_KEYS.length);
		const { alice, course } = await setup();
		await fillEveryTable(alice, course, "Alice");
		const summary = await alice.query(api.accountPortal.summary, {});
		expect(summary?.counts).toHaveLength(OWNED_TABLES.length);
		expect(summary?.counts.every((c) => c.count > 0)).toBe(true);
	});

	it("refuses a cursor it did not write", async () => {
		const { alice } = await setup();
		for (const cursor of [
			"not json",
			"null",
			JSON.stringify({ table: "holes", cursor: null }),
			JSON.stringify({ table: "rounds", cursor: 7 }),
		]) {
			await expect(
				alice.query(api.accountPortal.exportPage, { cursor }),
			).rejects.toThrow(ConvexError);
		}
	});

	describe("deleteAppData", () => {
		const codeOf = (e: unknown) =>
			(e as ConvexError<{ code: string }>).data.code;

		it("drains a populated caller batch by batch to done, then summary is null", async () => {
			const { t, alice, bob, course } = await setup();
			await fillEveryTable(bob, course, "Bob");
			const bobOnly = await everything(t);
			await fillEveryTable(alice, course, "Alice");
			// More rows than one batch deletes, so the portal has to repeat.
			await t.run(async (ctx) => {
				for (let i = 0; i < PURGE_BATCH + 5; i += 1) {
					await ctx.db.insert("clubs", {
						userId: ALICE.subject,
						name: `club ${i}`,
						carryMeters: 100,
						sortOrder: i,
					});
				}
			});
			expect(await alice.query(api.accountPortal.summary, {})).not.toBeNull();

			let calls = 0;
			for (let done = false; !done; ) {
				calls += 1;
				({ done } = await alice.mutation(api.accountPortal.deleteAppData, {
					expectedSubject: ALICE.subject,
				}));
				if (calls > 20) throw new Error("deleteAppData did not finish.");
			}
			expect(calls).toBeGreaterThan(1);
			expect(await alice.query(api.accountPortal.summary, {})).toBeNull();
			expect(await drain(alice)).toEqual([
				{ contract: 1, app: "fairway", tables: {}, next: null },
			]);
			// Only Bob's rows and the shared catalog remain.
			expect(await everything(t)).toEqual(bobOnly);
			// A repeat is a no-op, and signing in again starts empty.
			expect(
				await alice.mutation(api.accountPortal.deleteAppData, {
					expectedSubject: ALICE.subject,
				}),
			).toEqual({ done: true });
			expect(await alice.query(api.rounds.history, {})).toEqual([]);
			expect(await alice.query(api.clubs.list, {})).toEqual([]);
		});

		it("answers a never-used caller done, writing nothing", async () => {
			const { t, alice, bob, course } = await setup();
			await fillEveryTable(bob, course, "Bob");
			const before = await everything(t);
			expect(
				await alice.mutation(api.accountPortal.deleteAppData, {
					expectedSubject: ALICE.subject,
				}),
			).toEqual({ done: true });
			expect(await everything(t)).toEqual(before);
			expect(await alice.query(api.accountPortal.summary, {})).toBeNull();
		});

		it("refuses another subject, deleting nothing", async () => {
			const { t, alice, course } = await setup();
			await fillEveryTable(alice, course, "Alice");
			const before = await everything(t);
			const refused = await alice
				.mutation(api.accountPortal.deleteAppData, {
					expectedSubject: BOB.subject,
				})
				.catch((e: unknown) => e);
			expect(codeOf(refused)).toBe("accountChanged");
			expect(await everything(t)).toEqual(before);
		});

		it("refuses a caller without a session", async () => {
			const t = convexTest(schema, modules);
			await expect(
				t.mutation(api.accountPortal.deleteAppData, {
					expectedSubject: ALICE.subject,
				}),
			).rejects.toThrow("Not signed in.");
		});

		it("refuses a connected app, even with write scope", async () => {
			const { t, alice, course } = await setup();
			await fillEveryTable(alice, course, "Alice");
			const before = await everything(t);
			const writer = t.withIdentity({
				...ALICE,
				client_id: "client_claude",
				scope: "fairway:read fairway:write",
			});
			const refused = await writer
				.mutation(api.accountPortal.deleteAppData, {
					expectedSubject: ALICE.subject,
				})
				.catch((e: unknown) => e);
			expect(codeOf(refused)).toBe("readOnly");
			expect(await everything(t)).toEqual(before);
		});

		// Fairway has no deletion blocker: a caller mid-round may delete.
		it("deletes a caller mid-round, active round included", async () => {
			const { alice, course } = await setup();
			await fillEveryTable(alice, course, "Alice");
			expect(await alice.query(api.rounds.active, {})).not.toBeNull();
			expect(
				await alice.mutation(api.accountPortal.deleteAppData, {
					expectedSubject: ALICE.subject,
				}),
			).toEqual({ done: true });
			expect(await alice.query(api.rounds.active, {})).toBeNull();
		});
	});
});

describe("account deletion", () => {
	/** A fresh Svix-style signing secret, never a committed literal. */
	const randomSecret = () =>
		[
			"whsec",
			btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))),
		].join("_");
	const SECRET = randomSecret();

	/** Every registry table's row ids, to compare whole-database states. */
	const snapshot = (t: ReturnType<typeof convexTest>) =>
		t.run(async (ctx) => {
			const ids: Record<string, string[]> = {};
			for (const table of Object.keys(USER_DATA) as TableNames[]) {
				const rows = await ctx.db.query(table).collect();
				ids[table] = rows.map((row) => row._id as string).sort();
			}
			return ids;
		});

	/** Alice and Bob each fill every table; `before` holds only Bob's rows. */
	async function filled() {
		const ctx = await setup();
		await fillEveryTable(ctx.bob, ctx.course, "Bob");
		const before = await snapshot(ctx.t);
		await fillEveryTable(ctx.alice, ctx.course, "Alice");
		return { ...ctx, before };
	}

	/** A Clerk delivery signed the way Svix signs it. */
	function signed(
		body: unknown,
		{ secret = SECRET, id = "msg_1" }: { secret?: string; id?: string } = {},
	) {
		const payload = JSON.stringify(body);
		const now = new Date();
		return {
			method: "POST",
			headers: {
				"svix-id": id,
				"svix-timestamp": String(Math.floor(now.getTime() / 1000)),
				"svix-signature": new Webhook(secret).sign(id, now, payload),
			},
			body: payload,
		};
	}

	const deleted = (id: string) => ({
		type: "user.deleted",
		object: "event",
		data: { id, object: "user", deleted: true },
	});

	beforeEach(() => {
		vi.stubEnv("CLERK_WEBHOOK_SECRET", SECRET);
	});
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("deletes in batches until done, leaving only other people's rows", async () => {
		const { t, before } = await filled();
		let batches = 0;
		for (;;) {
			batches += 1;
			const { done } = await t.run((ctx) =>
				purgeUserData(ctx, ALICE.subject, 3),
			);
			if (done) break;
		}
		expect(batches).toBeGreaterThan(2);
		expect(await snapshot(t)).toEqual(before);
	});

	it("repeats with the caller's subject until it says done", async () => {
		const { t, alice, before } = await filled();
		expect(
			await alice.mutation(api.account.deleteMyData, {
				expectedSubject: ALICE.subject,
			}),
		).toEqual({ done: true });
		expect(await snapshot(t)).toEqual(before);
		// Nothing left: a repeat is a no-op, and the login can start afresh.
		expect(
			await alice.mutation(api.account.deleteMyData, {
				expectedSubject: ALICE.subject,
			}),
		).toEqual({ done: true });
		expect(await alice.query(api.settings.get, {})).toMatchObject({
			handicapIndex: null,
		});
		await alice.mutation(api.clubs.create, { name: "7i", carryMeters: 150 });
		expect(await alice.query(api.clubs.list, {})).toHaveLength(1);
	});

	it("refuses when another account is signed in, deleting nothing", async () => {
		const { t, alice } = await filled();
		const full = await snapshot(t);
		const refused = await alice
			.mutation(api.account.deleteMyData, { expectedSubject: BOB.subject })
			.catch((e: unknown) => e);
		expect(refused).toBeInstanceOf(ConvexError);
		expect((refused as ConvexError<{ code: string }>).data.code).toBe(
			"accountChanged",
		);
		expect(await snapshot(t)).toEqual(full);
	});

	it("purges the deleted Clerk user's data from a signed webhook, as in-app deletion does", async () => {
		const inApp = await filled();
		await inApp.alice.mutation(api.account.deleteMyData, {
			expectedSubject: ALICE.subject,
		});
		const viaWebhook = await filled();

		const res = await viaWebhook.t.fetch(
			"/clerk/webhook",
			signed(deleted(ALICE.subject)),
		);

		expect(res.status).toBe(200);
		expect(await snapshot(viaWebhook.t)).toEqual(viaWebhook.before);
		// Same rows survive either way: Bob's and the catalog.
		const counts = (ids: Record<string, string[]>) =>
			Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, v.length]));
		expect(counts(await snapshot(viaWebhook.t))).toEqual(
			counts(await snapshot(inApp.t)),
		);
	});

	it("finishes a purge too big for one batch through scheduled batches", async () => {
		vi.useFakeTimers();
		try {
			const { t, before } = await filled();
			// More rows than one batch deletes.
			await t.run(async (ctx) => {
				for (let i = 0; i < PURGE_BATCH + 5; i += 1) {
					await ctx.db.insert("clubs", {
						userId: ALICE.subject,
						name: `club ${i}`,
						carryMeters: 100,
						sortOrder: i,
					});
				}
			});
			const res = await t.fetch(
				"/clerk/webhook",
				signed(deleted(ALICE.subject)),
			);
			expect(res.status).toBe(200);
			await t.finishAllScheduledFunctions(vi.runAllTimers);
			expect(await snapshot(t)).toEqual(before);
		} finally {
			vi.useRealTimers();
		}
	});

	it("is idempotent: a second delivery and an unknown user are no-ops", async () => {
		const { t, before } = await filled();
		const first = await t.fetch(
			"/clerk/webhook",
			signed(deleted(ALICE.subject)),
		);
		const again = await t.fetch(
			"/clerk/webhook",
			signed(deleted(ALICE.subject)),
		);
		const stranger = await t.fetch(
			"/clerk/webhook",
			signed(deleted("user_never_used_fairway"), { id: "msg_2" }),
		);
		expect([first.status, again.status, stranger.status]).toEqual([
			200, 200, 200,
		]);
		expect(await snapshot(t)).toEqual(before);
	});

	it("acknowledges other events and does nothing", async () => {
		const { t } = await filled();
		const full = await snapshot(t);
		for (const type of ["user.created", "user.updated", "session.ended"]) {
			const res = await t.fetch(
				"/clerk/webhook",
				signed({ type, data: { id: ALICE.subject } }),
			);
			expect(res.status, type).toBe(200);
		}
		expect(await snapshot(t)).toEqual(full);
	});

	it("rejects bad, missing and stale signatures with no side effects", async () => {
		const { t } = await filled();
		const full = await snapshot(t);
		const body = deleted(ALICE.subject);
		const wrongSecret = signed(body, {
			secret: randomSecret(),
		});
		const tampered = {
			...signed(body),
			body: JSON.stringify(deleted(BOB.subject)),
		};
		const unsigned = { method: "POST", body: JSON.stringify(body) };
		const payload = JSON.stringify(body);
		const old = new Date(Date.now() - 60 * 60 * 1000);
		const stale = {
			method: "POST",
			headers: {
				"svix-id": "msg_old",
				"svix-timestamp": String(Math.floor(old.getTime() / 1000)),
				"svix-signature": new Webhook(SECRET).sign("msg_old", old, payload),
			},
			body: payload,
		};
		for (const [name, init] of Object.entries({
			wrongSecret,
			tampered,
			unsigned,
			stale,
		})) {
			const res = await t.fetch("/clerk/webhook", init);
			expect(res.status, name).toBe(401);
		}
		expect(await snapshot(t)).toEqual(full);
	});

	it("refuses every delivery while the secret is not configured", async () => {
		const { t } = await filled();
		const full = await snapshot(t);
		vi.stubEnv("CLERK_WEBHOOK_SECRET", "");
		const res = await t.fetch("/clerk/webhook", signed(deleted(ALICE.subject)));
		expect(res.status).toBe(500);
		expect(await snapshot(t)).toEqual(full);
	});
});

describe("simulated rounds", () => {
	async function startSimulation(
		who: Awaited<ReturnType<typeof setup>>["alice"],
		course: NonNullable<Awaited<ReturnType<typeof setup>>["course"]>,
	) {
		return await who.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke",
			players: [{ name: "Alice", handicapIndex: 3 }],
			simulated: true,
		});
	}

	it("runs alongside a real round without touching it", async () => {
		const { alice, course } = await setup();
		const real = await startRound(alice, course);
		const sim = await startSimulation(alice, course);
		expect((await alice.query(api.rounds.active, {}))?.round._id).toBe(real);
		expect(
			(await alice.query(api.rounds.activeSimulation, {}))?.round._id,
		).toBe(sim);
	});

	it("keeps out of the active round, and a real round can still start", async () => {
		const { alice, course } = await setup();
		await startSimulation(alice, course);
		expect(await alice.query(api.rounds.active, {})).toBeNull();
		await expect(startRound(alice, course)).resolves.toBeTruthy();
	});

	it("leaves the profile's handicap alone", async () => {
		const { alice, course } = await setup();
		await startSimulation(alice, course);
		expect((await alice.query(api.settings.get, {})).handicapIndex).toBeNull();
	});

	it("replaces the previous simulation, deleting its scores and shots", async () => {
		const { t, alice, course } = await setup();
		const first = await startSimulation(alice, course);
		await saveScore(alice, {
			roundId: first,
			holeIndex: 0,
			playerIndex: 0,
			strokes: 4,
		});
		await alice.mutation(api.shots.mark, {
			roundId: first,
			holeIndex: 0,
			position: { lat: 52, lng: 5.9 },
		});
		const second = await startSimulation(alice, course);
		expect(second).not.toBe(first);
		const left = await t.run(async (ctx) => ({
			round: await ctx.db.get(first),
			scores: await ctx.db.query("holeScores").collect(),
			shots: await ctx.db.query("shots").collect(),
		}));
		expect(left).toEqual({ round: null, scores: [], shots: [] });
	});

	it("never reaches history, stats or the learned bag", async () => {
		const { alice, course } = await setup();
		const roundId = await startSimulation(alice, course);
		await saveScore(alice, {
			roundId,
			holeIndex: 0,
			playerIndex: 0,
			strokes: 4,
		});
		await alice.mutation(api.shots.mark, {
			roundId,
			holeIndex: 0,
			position: { lat: 52, lng: 5.9 },
			club: "7i",
		});
		expect(await alice.query(api.shots.mine, {})).toEqual([]);
		expect(await alice.query(api.shots.forRound, { roundId })).toHaveLength(1);

		await alice.mutation(api.rounds.finish, { roundId });
		expect(await alice.query(api.rounds.activeSimulation, {})).toBeNull();
		expect(await alice.query(api.rounds.detail, { roundId })).toBeNull();
		expect(await alice.query(api.rounds.history, {})).toEqual([]);
		expect(await alice.query(api.rounds.holeResults, {})).toEqual([]);
	});

	it("is private to its owner, and empty without a session", async () => {
		const { t, alice, bob, course } = await setup();
		const roundId = await startSimulation(alice, course);
		expect(await bob.query(api.rounds.activeSimulation, {})).toBeNull();
		await expect(bob.mutation(api.rounds.finish, { roundId })).rejects.toThrow(
			"Round not found.",
		);
		expect(await t.query(api.rounds.activeSimulation, {})).toBeNull();
	});

	it("shows the card length of the round's tee", async () => {
		const { alice, course } = await setup();
		const white = course.tees.find((tee) => tee.marker === "white");
		if (!white) throw new Error("no white tee");
		await alice.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: white._id,
			holeRefs: ["1"],
			format: "stroke",
			players: [{ name: "Alice" }],
		});
		const active = await alice.query(api.rounds.active, {});
		const hole = course.holes.find((h) => h.ref === "1");
		expect(active?.holes[0].lengthMeters).toBe(hole?.lengths?.white);
		expect(active?.holes[0].lengthMeters).not.toBe(hole?.lengthMeters);
	});
});

describe("past rounds from a connected app", () => {
	type Test = Awaited<ReturnType<typeof setup>>["t"];
	const holeScoresOf = (t: Test, roundId: string) =>
		t.run((ctx) =>
			ctx.db
				.query("holeScores")
				.filter((q) => q.eq(q.field("roundId"), roundId))
				.collect(),
		);
	const roundsOf = (t: Test, userId: string) =>
		t.run((ctx) =>
			ctx.db
				.query("rounds")
				.withIndex("by_user", (q) => q.eq("userId", userId))
				.collect(),
		);

	it("bounds history by date before its limit, so older rounds stay reachable", async () => {
		const { alice, course } = await setup();
		const day = 86_400_000;
		const base = Date.UTC(2026, 0, 1);
		for (let i = 0; i < 4; i++) {
			await alice.mutation(
				api.rounds.logPast,
				pastRound(course, {
					operationId: `mcp:h-${i}`,
					startedAt: base + i * day,
				}),
			);
		}

		const latest = await alice.query(api.rounds.history, { limit: 2 });
		expect(latest.map((r) => r.startedAt)).toEqual([
			base + 3 * day,
			base + 2 * day,
		]);
		const older = await alice.query(api.rounds.history, {
			limit: 2,
			to: base + day,
		});
		expect(older.map((r) => r.startedAt)).toEqual([base + day, base]);
		const window = await alice.query(api.rounds.history, {
			from: base + day,
			to: base + 2 * day,
		});
		expect(window.map((r) => r.startedAt)).toEqual([
			base + 2 * day,
			base + day,
		]);
	});

	it("logs a finished round with its scores, differential and notes", async () => {
		const { t, alice, course } = await setup();
		await alice.mutation(api.settings.update, { handicapIndex: 14.2 });
		const args = pastRound(course, { notes: "  Windy back nine  " });

		const roundId = await alice.mutation(api.rounds.logPast, args);

		const detail = await alice.query(api.rounds.detail, { roundId });
		expect(detail?.round).toMatchObject({
			status: "finished",
			startedAt: args.startedAt,
			notes: "Windy back nine",
			players: [
				expect.objectContaining({ name: "Alice", handicapIndex: 14.2 }),
			],
		});
		expect(typeof detail?.round.scoreDifferential).toBe("number");
		expect(await holeScoresOf(t, roundId)).toHaveLength(9);
		expect(await alice.query(api.rounds.active, {})).toBeNull();
		const [row] = await alice.query(api.rounds.history, {});
		expect(row._id).toBe(roundId);
	});

	it("makes one round per idempotency key and refuses a reused key", async () => {
		const { t, alice, bob, course } = await setup();
		const args = pastRound(course);
		const first = await alice.mutation(api.rounds.logPast, args);
		expect(await alice.mutation(api.rounds.logPast, args)).toBe(first);
		expect(await roundsOf(t, ALICE.subject)).toHaveLength(1);
		expect(await holeScoresOf(t, first)).toHaveLength(9);

		const conflict = await alice
			.mutation(api.rounds.logPast, { ...args, notes: "other" })
			.catch((e: unknown) => e);
		expect(conflict).toBeInstanceOf(ConvexError);
		expect((conflict as ConvexError<{ code: string }>).data.code).toBe(
			"operationConflict",
		);

		// Keys are per user: Bob's same key is his own round.
		const bobs = await bob.mutation(api.rounds.logPast, args);
		expect(bobs).not.toBe(first);
	});

	it("logs the round again when its key's round was deleted", async () => {
		const { t, alice, course } = await setup();
		const args = pastRound(course);
		const first = await alice.mutation(api.rounds.logPast, args);
		await t.run(async (ctx) => {
			for (const score of await ctx.db
				.query("holeScores")
				.filter((q) => q.eq(q.field("roundId"), first))
				.collect())
				await ctx.db.delete(score._id);
			await ctx.db.delete(first);
		});

		const again = await alice.mutation(api.rounds.logPast, args);

		expect(again).not.toBe(first);
		expect(await alice.mutation(api.rounds.logPast, args)).toBe(again);
	});

	it("refuses a round in the future, without scores, or on a bad setup", async () => {
		const { alice, bob, course } = await setup();
		const copyId = await bob.mutation(api.courses.fork, {
			courseId: course.course._id,
		});
		const refusals: [
			Partial<FunctionArgs<typeof api.rounds.logPast>>,
			string,
		][] = [
			[{ startedAt: Date.now() + 86_400_000 }, "cannot start in the future"],
			[{ scores: [] }, "at least one score"],
			[{ notes: "x".repeat(501) }, "500"],
			[{ scores: [{ holeIndex: 9, strokes: 4 }] }, ""],
			[
				{
					scores: [
						{ holeIndex: 0, strokes: 4 },
						{ holeIndex: 0, strokes: 5 },
					],
				},
				"",
			],
			[{ courseId: copyId }, ""],
			[{ holeRefs: ["nope"] }, ""],
			[{ operationId: "" }, "idempotency key"],
		];
		for (const [override, message] of refusals) {
			const refused = await alice
				.mutation(
					api.rounds.logPast,
					pastRound(course, { operationId: `mcp:${message}`, ...override }),
				)
				.catch((e: unknown) => e);
			expect(refused, JSON.stringify(override)).toBeInstanceOf(ConvexError);
			expect(
				(refused as ConvexError<{ message: string }>).data.message,
			).toContain(message);
		}
		expect(await alice.query(api.rounds.history, {})).toEqual([]);
	});

	it("amends scores and notes, recomputing the differential", async () => {
		const { t, alice, course } = await setup();
		const roundId = await alice.mutation(
			api.rounds.logPast,
			pastRound(course, { notes: "first", handicapIndex: 18 }),
		);
		const before = await alice.query(api.rounds.detail, { roundId });

		await alice.mutation(api.rounds.amend, {
			operationId: "mcp:fix-1",
			roundId,
			scores: [{ holeIndex: 0, strokes: 9, putts: null }],
			notes: "second",
		});

		const after = await alice.query(api.rounds.detail, { roundId });
		expect(after?.round.notes).toBe("second");
		expect(after?.round.scoreDifferential).toBeGreaterThan(
			before?.round.scoreDifferential ?? Infinity,
		);
		const hole1 = (await holeScoresOf(t, roundId)).find(
			(s) => s.holeIndex === 0,
		);
		expect(hole1).toMatchObject({ strokes: 9 });
		expect(hole1?.putts).toBeUndefined();

		await alice.mutation(api.rounds.amend, {
			operationId: "mcp:fix-2",
			roundId,
			notes: null,
		});
		const cleared = await alice.query(api.rounds.detail, { roundId });
		expect(cleared?.round.notes).toBeUndefined();
	});

	it("keeps manual GIR on MCP corrections and clears invalidated directions", async () => {
		const { t, alice, course } = await setup();
		const roundId = await alice.mutation(
			api.rounds.logPast,
			pastRound(course, {
				scores: [
					{ holeIndex: 0, strokes: 5, gir: true },
					{ holeIndex: 1, strokes: 8, putts: 2, gir: false, girMiss: "short" },
					{ holeIndex: 2, strokes: 8, putts: 2, gir: false, girMiss: "long" },
				],
			}),
		);
		await t
			.withIdentity({
				...ALICE,
				client_id: "client_claude",
				scope: "fairway:read fairway:write",
			})
			.mutation(api.rounds.amend, {
				roundId,
				operationId: "mcp:score-only",
				scores: [
					{ holeIndex: 0, strokes: 6 },
					{ holeIndex: 1, putts: null },
					{ holeIndex: 2, gir: true },
				],
			});
		const rows = await holeScoresOf(t, roundId);
		const at = (i: number) => rows.find((s) => s.holeIndex === i);
		expect(at(0)).toMatchObject({ strokes: 6, gir: true });
		expect(at(1)?.gir).toBeUndefined();
		expect(at(1)?.girMiss).toBeUndefined();
		expect(at(2)?.gir).toBe(true);
		expect(at(2)?.girMiss).toBeUndefined();
	});

	it("stores gir as sent, even when nothing it rests on changes", async () => {
		const { t, alice, course } = await setup();
		const roundId = await alice.mutation(
			api.rounds.logPast,
			pastRound(course, {
				scores: [{ holeIndex: 0, strokes: 9, putts: 2, gir: true }],
			}),
		);
		const gir = async () =>
			(await holeScoresOf(t, roundId)).find((s) => s.holeIndex === 0)?.gir;
		expect(await gir()).toBe(true);

		await t
			.withIdentity({
				...ALICE,
				client_id: "client_claude",
				scope: "fairway:read fairway:write",
			})
			.mutation(api.rounds.amend, {
				operationId: "mcp:gir",
				roundId,
				scores: [{ holeIndex: 0, gir: null }],
			});

		expect(await gir()).toBeUndefined();
	});

	it("makes a retried correction a no-op that keeps later changes", async () => {
		const { t, alice, course } = await setup();
		const roundId = await alice.mutation(api.rounds.logPast, pastRound(course));
		const fix = {
			operationId: "mcp:fix",
			roundId,
			scores: [{ holeIndex: 0, strokes: 6 }],
		};
		await alice.mutation(api.rounds.amend, fix);
		// The golfer corrects the hole again in the app.
		await alice.mutation(api.rounds.amend, {
			...fix,
			operationId: "mcp:later",
			scores: [{ holeIndex: 0, strokes: 5 }],
		});

		await alice.mutation(api.rounds.amend, fix);

		const hole1 = (await holeScoresOf(t, roundId)).find(
			(s) => s.holeIndex === 0,
		);
		expect(hole1?.strokes).toBe(5);
		const conflict = await alice
			.mutation(api.rounds.amend, { ...fix, notes: "other" })
			.catch((e: unknown) => e);
		expect((conflict as ConvexError<{ code: string }>).data.code).toBe(
			"operationConflict",
		);
	});

	it("treats a retry whose profile name changed as the same round", async () => {
		const { t, alice, course } = await setup();
		const args = pastRound(course);
		const first = await alice.mutation(api.rounds.logPast, args);
		const retry = await alice.mutation(api.rounds.logPast, {
			...args,
			playerName: "You",
		});
		expect(retry).toBe(first);
		expect(await roundsOf(t, ALICE.subject)).toHaveLength(1);
	});

	it("shows a connected app only the refusals Fairway wrote", async () => {
		await expect(
			withReadableErrors(async () => {
				throw new Refusal("Course not found.");
			}),
		).rejects.toMatchObject({
			data: { code: "invalid", message: "Course not found." },
		});
		const fault = await withReadableErrors(async () => {
			throw new Error("Internal: index by_x missing");
		}).catch((e: unknown) => e);
		expect(fault).not.toBeInstanceOf(ConvexError);
	});

	it("refuses to amend a simulation, another user's round, or nothing", async () => {
		const { alice, bob, course } = await setup();
		const roundId = await alice.mutation(api.rounds.logPast, pastRound(course));
		const simulation = await alice.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke",
			players: [{ name: "Alice" }],
			simulated: true,
		});
		const refusals = [
			[bob, { roundId, notes: "mine now" }, "Round not found."],
			[alice, { roundId: simulation, notes: "x" }, "Round not found."],
			[alice, { roundId }, "Nothing to change."],
			[alice, { roundId, notes: "x".repeat(501) }, "500"],
		] as const;
		for (const [index, [who, args, message]] of refusals.entries()) {
			const refused = await who
				.mutation(api.rounds.amend, { operationId: `mcp:${index}`, ...args })
				.catch((e: unknown) => e);
			expect(refused).toBeInstanceOf(ConvexError);
			expect(
				(refused as ConvexError<{ message: string }>).data.message,
			).toContain(message);
		}
		const detail = await alice.query(api.rounds.detail, { roundId });
		expect(detail?.round.notes).toBeUndefined();
	});

	/** A finished 9-hole match: Alice and Bob, hole 1 Bob's, the rest halved. */
	async function finishedMatch(who: Who, course: Course) {
		const holes = course.holes.slice(0, 9);
		const roundId = await who.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: holes.flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "match",
			formatOptions: { scoring: "gross" },
			players: [
				{ name: "Alice", handicapIndex: 18 },
				{ name: "Bob", handicapIndex: 18 },
			],
		});
		for (const [holeIndex, hole] of holes.entries()) {
			const par = hole.par ?? 4;
			await who.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex,
				scores: [
					{ playerIndex: 0, strokes: par + 1 },
					{ playerIndex: 1, strokes: holeIndex === 0 ? par : par + 1 },
				],
			});
		}
		await who.mutation(api.rounds.finish, { roundId });
		return roundId;
	}

	const matchOf = async (who: Who, roundId: Id<"rounds">) => {
		const detail = await who.query(api.rounds.detail, { roundId });
		if (!detail) throw new Error("round missing");
		const zero = detail.holes.map(() => 0);
		return matchStanding(detail.holes.length, detail.scores, [zero, zero]);
	};

	const pointsOf = async (who: Who, roundId: Id<"rounds">) => {
		const detail = await who.query(api.rounds.detail, { roundId });
		if (!detail) throw new Error("round missing");
		return stablefordTotal(
			detail.holes,
			playerStrokes(detail.holes.length, detail.scores, 0),
			detail.round.players[0].playingHandicap ?? 0,
		);
	};

	it("lets the owner fix another player's score on a finished round", async () => {
		const { t, alice, course } = await setup();
		const roundId = await finishedMatch(alice, course);
		expect((await matchOf(alice, roundId)).leader).toBe(1);
		const before = await alice.query(api.rounds.detail, { roundId });
		expect(before?.round.amendedAt).toBeUndefined();

		// Bob's 4 on hole 1 was a 5: the hole is halved, the match all square.
		const par = course.holes[0].par ?? 4;
		await alice.mutation(api.rounds.amend, {
			operationId: "app:bob-hole-1",
			roundId,
			scores: [{ holeIndex: 0, playerIndex: 1, strokes: par + 1 }],
		});

		const after = await alice.query(api.rounds.detail, { roundId });
		const match = await matchOf(alice, roundId);
		expect(match.leader).toBeNull();
		expect(match.halved).toBe(true);
		expect(after?.round.amendedAt).toEqual(expect.any(Number));
		// Alice's own card did not change, so neither did her differential.
		expect(after?.round.scoreDifferential).toBe(
			before?.round.scoreDifferential,
		);
		const rows = await holeScoresOf(t, roundId);
		expect(
			rows.find((r) => r.holeIndex === 0 && r.playerIndex === 0)?.strokes,
		).toBe(par + 1);
		expect(
			rows.find((r) => r.holeIndex === 0 && r.playerIndex === 1)?.strokes,
		).toBe(par + 1);
	});

	it("recomputes the owner's points, differential and would-be index", async () => {
		const { alice, course } = await setup();
		// Three rounds: the fewest a would-be index is read from.
		for (const op of ["mcp:a", "mcp:b"]) {
			await alice.mutation(
				api.rounds.logPast,
				pastRound(course, { operationId: op, handicapIndex: 18 }),
			);
		}
		const roundId = await alice.mutation(
			api.rounds.logPast,
			pastRound(course, {
				format: "stableford",
				handicapIndex: 18,
				startedAt: Date.now() - 86_400_000,
			}),
		);
		const history = () => alice.query(api.rounds.history, {});
		const beforePoints = await pointsOf(alice, roundId);
		const beforeRows = await history();
		const [before] = beforeRows;

		await alice.mutation(api.rounds.amend, {
			operationId: "app:own-hole-3",
			roundId,
			// A bogey that was a birdie: the best of the three rounds now.
			scores: [
				{
					holeIndex: 2,
					playerIndex: 0,
					strokes: (course.holes[2].par ?? 4) - 1,
				},
			],
		});

		const afterRows = await history();
		const [after] = afterRows;
		expect(after._id).toBe(roundId);
		expect(after.differential).toBeLessThan(before.differential ?? -Infinity);
		// Points come from the stored scores when read: two more on hole 3.
		expect(await pointsOf(alice, roundId)).toBe(beforePoints + 2);
		// The would-be index is read from these differentials.
		const beforeIndex = wouldBeFromHistory(beforeRows).index;
		expect(beforeIndex).not.toBeNull();
		expect(wouldBeFromHistory(afterRows).index).toBeLessThan(
			beforeIndex ?? -Infinity,
		);
		const detail = await alice.query(api.rounds.detail, { roundId });
		expect(detail?.round.amendedAt).toEqual(expect.any(Number));
	});

	it("stamps amendedAt only when a finished round's scores change", async () => {
		const { alice, course } = await setup();
		const finished = await alice.mutation(
			api.rounds.logPast,
			pastRound(course),
		);
		await alice.mutation(api.rounds.amend, {
			operationId: "app:notes",
			roundId: finished,
			notes: "windy",
		});
		expect(
			(await alice.query(api.rounds.detail, { roundId: finished }))?.round
				.amendedAt,
		).toBeUndefined();

		const active = await startRound(alice, course);
		await alice.mutation(api.rounds.amend, {
			operationId: "mcp:active",
			roundId: active,
			scores: [{ holeIndex: 0, strokes: 5 }],
		});
		expect(
			(await alice.query(api.rounds.detail, { roundId: active }))?.round
				.amendedAt,
		).toBeUndefined();
	});

	it("leaves amendedAt alone when a correction stores what was there", async () => {
		const { alice, course } = await setup();
		const roundId = await alice.mutation(api.rounds.logPast, pastRound(course));
		const par = course.holes[0].par ?? 4;
		await alice.mutation(api.rounds.amend, {
			operationId: "app:same",
			roundId,
			scores: [{ holeIndex: 0, playerIndex: 0, strokes: par + 1, nr: false }],
		});
		expect(
			(await alice.query(api.rounds.detail, { roundId }))?.round.amendedAt,
		).toBeUndefined();
	});

	it("keeps a green-miss direction the app adds to a card logged by a connected app", async () => {
		const { alice, course } = await setup();
		// Par + 1 with two putts, logged without GIR: a missed green.
		const roundId = await alice.mutation(api.rounds.logPast, pastRound(course));
		await alice.mutation(api.rounds.amend, {
			operationId: "app:miss",
			roundId,
			scores: [{ holeIndex: 0, playerIndex: 0, girMiss: "left" }],
		});
		const detail = await alice.query(api.rounds.detail, { roundId });
		const card = detail?.scores.find(
			(s) => s.holeIndex === 0 && s.playerIndex === 0,
		);
		expect(card).toMatchObject({ gir: false, girMiss: "left" });
		expect(detail?.round.amendedAt).toEqual(expect.any(Number));
	});

	it("keeps a result stored meanwhile over the app's untouched starting par", async () => {
		const { alice, course } = await setup();
		const roundId = await finishedMatch(alice, course);
		const par = course.holes[0].par ?? 4;
		await alice.mutation(api.rounds.amend, {
			operationId: "app:par",
			roundId,
			scores: [
				{
					holeIndex: 0,
					playerIndex: 0,
					startingPar: true,
					strokes: par,
					nr: false,
					putts: 2,
				},
			],
		});
		const detail = await alice.query(api.rounds.detail, { roundId });
		const card = detail?.scores.find(
			(s) => s.holeIndex === 0 && s.playerIndex === 0,
		);
		// The par + 1 saved in play stays; the putts are added.
		expect(card).toMatchObject({ strokes: par + 1, putts: 2 });
	});

	it("exports amendedAt with the round", async () => {
		const { alice, course } = await setup();
		const roundId = await alice.mutation(api.rounds.logPast, pastRound(course));
		await alice.mutation(api.rounds.amend, {
			operationId: "app:fix",
			roundId,
			scores: [{ holeIndex: 0, playerIndex: 0, strokes: 7 }],
		});
		const data = await collectExport((step) =>
			alice.query(api.account.exportPage, { step }),
		);
		const [round] = data.tables.rounds as { amendedAt?: number }[];
		expect(round.amendedAt).toEqual(expect.any(Number));
	});

	it("refuses another user's round and a side the round does not have", async () => {
		const { alice, bob, course } = await setup();
		const roundId = await finishedMatch(alice, course);
		const refusals = [
			[bob, [{ holeIndex: 0, playerIndex: 1, strokes: 3 }], "Round not found."],
			[alice, [{ holeIndex: 0, playerIndex: 2, strokes: 3 }], "playerIndex"],
			[alice, [{ holeIndex: 0, playerIndex: -1, strokes: 3 }], "playerIndex"],
			[alice, [{ holeIndex: 0, playerIndex: 0.5, strokes: 3 }], "playerIndex"],
			[
				alice,
				[
					{ holeIndex: 0, playerIndex: 1, strokes: 3 },
					{ holeIndex: 0, playerIndex: 1, strokes: 4 },
				],
				"Duplicate",
			],
		] as const;
		for (const [index, [who, scores, message]] of refusals.entries()) {
			const refused = await who
				.mutation(api.rounds.amend, {
					operationId: `app:refuse-${index}`,
					roundId,
					scores: [...scores],
				})
				.catch((e: unknown) => e);
			expect(refused, message).toBeInstanceOf(ConvexError);
			expect(
				(refused as ConvexError<{ message: string }>).data.message,
			).toContain(message);
		}
		const detail = await alice.query(api.rounds.detail, { roundId });
		expect(detail?.round.amendedAt).toBeUndefined();
		expect((await matchOf(alice, roundId)).leader).toBe(1);
	});
});

describe("connected app scopes", () => {
	const app = (scope: string) => ({
		...ALICE,
		client_id: "client_claude",
		scope,
	});
	const codeOf = (e: unknown) => (e as ConvexError<{ code: string }>).data.code;

	it("lets a read-only app read but not write", async () => {
		const { t, alice, course } = await setup();
		await alice.mutation(api.rounds.logPast, pastRound(course));
		const reader = t.withIdentity(app("openid fairway:read"));

		expect(await reader.query(api.rounds.history, {})).toHaveLength(1);
		const refused = await reader
			.mutation(api.rounds.logPast, pastRound(course, { operationId: "mcp:2" }))
			.catch((e: unknown) => e);
		expect(codeOf(refused)).toBe("readOnly");
		expect(await alice.query(api.rounds.history, {})).toHaveLength(1);
	});

	it("lets a write app write", async () => {
		const { t, course } = await setup();
		const writer = t.withIdentity(app("fairway:read fairway:write"));
		const roundId = await writer.mutation(
			api.rounds.logPast,
			pastRound(course),
		);
		expect(await writer.query(api.rounds.detail, { roundId })).not.toBeNull();
	});

	it("refuses an app without a Fairway scope, even to read", async () => {
		const { t } = await setup();
		const other = t.withIdentity(app("openid profile email"));
		const refused = await other
			.query(api.rounds.history, {})
			.catch((e: unknown) => e);
		expect(codeOf(refused)).toBe("unauthenticated");
	});

	it("lets a write app make only the writes its tools make", async () => {
		const { t, alice, course } = await setup();
		const roundId = await alice.mutation(api.rounds.logPast, pastRound(course));
		const clubId = await alice.mutation(api.clubs.create, {
			name: "7i",
			carryMeters: 150,
		});
		const copyId = await alice.mutation(api.courses.fork, {
			courseId: course.course._id,
		});
		const writer = t.withIdentity(app("fairway:read fairway:write"));
		const refused = [
			writer.mutation(api.rounds.remove, { roundId }),
			writer.mutation(api.clubs.remove, { clubId }),
			writer.mutation(api.courses.remove, { courseId: copyId }),
			writer.mutation(api.settings.update, { units: "yd" }),
			writer.mutation(api.rounds.start, {
				courseId: course.course._id,
				teeId: course.tees[0]._id,
				holeRefs: [course.holes[0].ref ?? ""],
				format: "stroke",
				players: [{ name: "Alice" }],
			}),
		];
		for (const write of refused) {
			expect(codeOf(await write.catch((e: unknown) => e))).toBe("readOnly");
		}
		expect(await alice.query(api.rounds.history, {})).toHaveLength(1);
		expect(await alice.query(api.clubs.list, {})).toHaveLength(1);
		expect(await alice.query(api.settings.get, {})).toMatchObject({
			units: "m",
		});
		await writer.mutation(api.rounds.amend, {
			operationId: "mcp:ok",
			roundId,
			notes: "fine",
		});
		// Only the app's own session fixes another player's card (APP-2065).
		const flight = await alice.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: [course.holes[0].ref ?? ""],
			format: "stroke",
			players: [{ name: "Alice" }, { name: "Bob" }],
		});
		const otherCard = await writer
			.mutation(api.rounds.amend, {
				operationId: "mcp:other-card",
				roundId: flight,
				scores: [{ holeIndex: 0, playerIndex: 1, strokes: 3 }],
			})
			.catch((e: unknown) => e);
		expect(
			(otherCard as ConvexError<{ message: string }>).data.message,
		).toContain("your own scores");
		await writer.mutation(api.rounds.amend, {
			operationId: "mcp:own-card",
			roundId: flight,
			scores: [{ holeIndex: 0, playerIndex: 0, strokes: 6 }],
		});
		await alice.mutation(api.rounds.amend, {
			operationId: "app:other-card",
			roundId: flight,
			scores: [{ holeIndex: 0, playerIndex: 1, strokes: 3 }],
		});
	});

	it("never lets a connected app delete the account", async () => {
		const { t, alice, course } = await setup();
		await fillEveryTable(alice, course, "Alice");
		const writer = t.withIdentity(app("fairway:read fairway:write"));
		const refused = await writer
			.mutation(api.account.deleteMyData, {})
			.catch((e: unknown) => e);
		expect(codeOf(refused)).toBe("readOnly");
		expect(await alice.query(api.rounds.history, {})).toHaveLength(1);
	});

	it("reads ctx.auth only in lib.ts, where the scopes are checked", () => {
		const sources = import.meta.glob(
			["./**/*.ts", "!./**/*.test.ts", "!./_generated/**"],
			{
				query: "?raw",
				import: "default",
				eager: true,
			},
		) as Record<string, string>;
		const readers = Object.entries(sources)
			.filter(([, text]) => /ctx\.auth\b|\.auth\.getUserIdentity/.test(text))
			.map(([path]) => path);
		expect(readers).toEqual(["./lib.ts"]);
	});
});

it("protects personal recovery fields and reconciles direction with the stored score", async () => {
	const { alice, bob, course } = await setup();
	const roundId = await startRound(alice, course);
	const par = course.holes[0].par ?? 0;
	const base = { roundId, holeIndex: 0, playerIndex: 0 };
	for (const stat of [{ girMiss: "left" as const }, { bunker: true }]) {
		await expect(
			bob.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [{ playerIndex: 0, ...stat }],
			}),
		).rejects.toThrow();
	}
	const row = async () => (await alice.query(api.rounds.active, {}))?.scores[0];
	await saveScore(alice, {
		...base,
		strokes: par + 1,
		putts: 2,
		gir: true,
	});
	await saveScore(alice, {
		...base,
		girMiss: "left",
		bunker: true,
	});
	expect(await row()).toMatchObject({
		girMiss: "left",
		gir: false,
		bunker: true,
	});
	await saveScore(alice, { ...base, girMiss: null });
	expect(await row()).not.toHaveProperty("girMiss");
	await saveScore(alice, { ...base, girMiss: "long" });
	await saveScore(alice, { ...base, strokes: par });
	expect(await row()).toMatchObject({ gir: true });
	expect(await row()).not.toHaveProperty("girMiss");
	await saveScore(alice, { ...base, girMiss: "left" });
	expect(await row()).not.toHaveProperty("girMiss");
	await saveScore(alice, {
		...base,
		strokes: par + 1,
		girMiss: "short",
	});
	expect(await row()).toMatchObject({ girMiss: "short" });
	await saveScore(alice, { ...base, putts: null });
	expect(await row()).not.toHaveProperty("girMiss");
	expect(await row()).not.toHaveProperty("gir");
	await alice.mutation(api.rounds.finish, { roundId });
	expect(await bob.query(api.rounds.statsBatch, { ids: [roundId] })).toEqual(
		[],
	);
	expect(await alice.query(api.rounds.statsIndex, {})).toMatchObject([
		{ _id: roundId, courseId: course.course._id },
	]);
	expect(
		await alice.query(api.rounds.statsBatch, { ids: [roundId] }),
	).toMatchObject([{ results: [{ bunker: true }] }]);
});

describe("round complete (APP-1250)", () => {
	async function playNine(
		who: Awaited<ReturnType<typeof setup>>["alice"],
		course: NonNullable<Awaited<ReturnType<typeof setup>>["course"]>,
		over: number | ((holeIndex: number) => number | null),
		extra: Partial<
			Parameters<typeof who.mutation<typeof api.rounds.start>>[1]
		> = {},
	) {
		const roundId = await who.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke",
			players: [{ name: "Alice", handicapIndex: 18 }],
			...extra,
		});
		const active = await who.query(api.rounds.detail, { roundId });
		for (const [holeIndex, hole] of active?.holes.entries() ?? []) {
			const by = typeof over === "number" ? over : over(holeIndex);
			if (by === null) continue;
			await saveScore(who, {
				roundId,
				holeIndex,
				playerIndex: 0,
				strokes: hole.par + by,
				putts: 2,
			});
		}
		await who.mutation(api.rounds.finish, { roundId });
		return roundId;
	}

	it("stores a qualifying round's marker and when its scores were entered", async () => {
		const { alice, course } = await setup();
		const roundId = await playNine(alice, course, 1, {
			qualifying: { marker: "  Jan   de Vries " },
		});
		const read = async () =>
			(await alice.query(api.rounds.detail, { roundId }))?.round.qualifying;
		expect(await read()).toEqual({ marker: "Jan de Vries" });

		await alice.mutation(api.rounds.setQualifyingEntered, {
			roundId,
			entered: true,
		});
		expect((await read())?.enteredAt).toBeTypeOf("number");
		await alice.mutation(api.rounds.setQualifyingEntered, {
			roundId,
			entered: false,
		});
		expect(await read()).toEqual({ marker: "Jan de Vries" });
	});

	it("refuses a qualifying round that cannot count, or without a marker", async () => {
		const { alice, bob, course } = await setup();
		const base = {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke" as const,
			players: [{ name: "Alice" }],
		};
		await expect(
			alice.mutation(api.rounds.start, {
				...base,
				qualifying: { marker: "   " },
			}),
		).rejects.toThrow("marker");
		await expect(
			alice.mutation(api.rounds.start, {
				...base,
				holeRefs: base.holeRefs.slice(0, 6),
				qualifying: { marker: "Jan" },
			}),
		).rejects.toThrow("9 or 18 holes");
		await expect(
			alice.mutation(api.rounds.start, {
				...base,
				simulated: true,
				qualifying: { marker: "Jan" },
			}),
		).rejects.toThrow("9 or 18 holes");

		const plain = await playNine(alice, course, 1);
		await expect(
			alice.mutation(api.rounds.setQualifyingEntered, {
				roundId: plain,
				entered: true,
			}),
		).rejects.toThrow("not a qualifying round");
		const qualifying = await playNine(alice, course, 1, {
			qualifying: { marker: "Jan" },
		});
		await expect(
			bob.mutation(api.rounds.setQualifyingEntered, {
				roundId: qualifying,
				entered: true,
			}),
		).rejects.toThrow("Round not found.");
	});

	it("compares more than 200 earlier rounds in bounded pages for the owner alone", async () => {
		const { t, alice, bob, course } = await setup();
		const first = await playNine(alice, course, 2);
		await t.run(async (ctx) => {
			const original = await ctx.db.get(first);
			if (!original) throw new Error("Missing first round");
			const { _id, _creationTime, ...row } = original;
			for (let i = 0; i < 200; i++)
				await ctx.db.insert("rounds", {
					...row,
					startedAt: row.startedAt - i - 1,
				});
		});
		const roundId = await playNine(alice, course, 1);
		await playNine(alice, course, 0);
		const args = { roundId, paginationOpts: { cursor: null, numItems: 50 } };
		for (const client of [t, bob]) {
			expect(
				(await client.query(api.rounds.personalBestPage, args)).page,
			).toEqual([]);
		}
		const earlier: BestRound[] = [];
		let current: BestRound | undefined;
		let cursor: string | null = null;
		for (let i = 0; i < 6; i++) {
			const batch: FunctionReturnType<typeof api.rounds.personalBestPage> =
				await alice.query(api.rounds.personalBestPage, {
					roundId,
					paginationOpts: { cursor, numItems: 50 },
				});
			expect(batch.page.length).toBeLessThanOrEqual(50);
			if (i === 0) expect(batch.page[0]._id).toBe(roundId);
			for (const entry of batch.page) {
				if (entry._id === roundId) current = entry;
				else earlier.push(entry);
			}
			if (batch.isDone) break;
			cursor = batch.continueCursor;
		}
		expect(earlier).toHaveLength(201);
		expect(earlier[0].holes[0].strokes).toBeGreaterThan(0);
		if (!current) throw new Error("Missing target round");
		expect(personalBests(current, earlier)[0]).toMatchObject({
			kind: "bestEver",
			holeCount: 9,
		});
	});

	it("finds the personal bests a round set against earlier rounds only", async () => {
		const { alice, bob, course } = await setup();
		const first = await playNine(alice, course, 2);
		expect(
			await alice.query(api.rounds.personalBests, { roundId: first }),
		).toEqual([]);
		const better = await playNine(alice, course, 1);
		const bests = await alice.query(api.rounds.personalBests, {
			roundId: better,
		});
		expect(bests[0]).toMatchObject({ kind: "bestEver", holeCount: 9 });
		// The earlier round reads against the rounds before it, not after.
		expect(
			await alice.query(api.rounds.personalBests, { roundId: first }),
		).toEqual([]);
		expect(
			await bob.query(api.rounds.personalBests, { roundId: better }),
		).toEqual([]);
	});

	it("does not call a birdie a first on a hole an earlier round left unplayed", async () => {
		const { alice, course } = await setup();
		await playNine(alice, course, (i) => (i === 0 ? null : 1));
		const now = await playNine(alice, course, (i) => (i === 0 ? -1 : 1));
		const bests = await alice.query(api.rounds.personalBests, {
			roundId: now,
		});
		expect(bests.map((b) => b.kind)).not.toContain("firstBirdieOnHole");
	});
});

describe("score save time", () => {
	// The open-round reminder counts from the last save, and an edit keeps
	// `_creationTime`, so every write path stamps `updatedAt` (APP-2090).
	it("stamps every score write, insert or edit, from each path", async () => {
		const { t, alice, course } = await setup();
		const scoreAt = async (roundId: Id<"rounds">, holeIndex: number) =>
			(await t.run((ctx) => ctx.db.query("holeScores").collect())).find(
				(s) => s.roundId === roundId && s.holeIndex === holeIndex,
			);
		vi.useFakeTimers();
		try {
			// Ahead of the real clock: convex-test never stamps a time before it.
			const start = Date.UTC(2099, 11, 24, 10);
			vi.setSystemTime(start);
			const roundId = await startRound(alice, course);
			await saveScore(alice, {
				roundId,
				holeIndex: 0,
				playerIndex: 0,
				strokes: 5,
			});
			const saved = await scoreAt(roundId, 0);
			expect(saved?.updatedAt).toBe(start);

			// Corrected 70 minutes later: same row, `_creationTime` kept.
			vi.setSystemTime(start + 70 * 60_000);
			await saveScore(alice, {
				roundId,
				holeIndex: 0,
				playerIndex: 0,
				strokes: 4,
			});
			const edited = await scoreAt(roundId, 0);
			expect(edited?._creationTime).toBe(saved?._creationTime);
			expect(edited?.updatedAt).toBe(start + 70 * 60_000);

			vi.setSystemTime(start + 80 * 60_000);
			await alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [{ playerIndex: 0, strokes: 6 }],
			});
			expect((await scoreAt(roundId, 0))?.updatedAt).toBe(start + 80 * 60_000);
			vi.setSystemTime(start + 85 * 60_000);
			await alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 1,
				scores: [{ playerIndex: 0, strokes: 4, startingPar: true }],
			});
			expect((await scoreAt(roundId, 1))?.updatedAt).toBe(start + 85 * 60_000);

			vi.setSystemTime(start + 90 * 60_000);
			await alice.mutation(api.rounds.amend, {
				operationId: "mcp:stamp-1",
				roundId,
				scores: [{ holeIndex: 1, strokes: 3 }],
			});
			expect((await scoreAt(roundId, 1))?.updatedAt).toBe(start + 90 * 60_000);

			// A past round inserts more rows first, each a tick later here.
			vi.setSystemTime(start + 95 * 60_000);
			const past = await alice.mutation(
				api.rounds.logPast,
				pastRound(course, { operationId: "mcp:stamp-2" }),
			);
			const logged = (await scoreAt(past, 0))?.updatedAt ?? 0;
			expect(logged - (start + 95 * 60_000)).toBeGreaterThanOrEqual(0);
			expect(logged - (start + 95 * 60_000)).toBeLessThan(1000);
		} finally {
			vi.useRealTimers();
		}
	});
});

/** `competitions.create` args: 9 holes on the course's first tee, Stableford net. */
function competitionArgs(
	course: Course,
	overrides: Partial<FunctionArgs<typeof api.competitions.create>> = {},
): FunctionArgs<typeof api.competitions.create> {
	return {
		name: "Decembercup",
		date: "2026-12-19",
		courseId: course.course._id,
		teeId: course.tees[0]._id,
		holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
		format: "stableford",
		scoring: "net",
		...overrides,
	};
}

describe("competitions (APP-1731)", () => {
	const codeOf = (e: unknown) => (e as ConvexError<{ code: string }>).data.code;
	const refusal = (p: Promise<unknown>) => p.then(() => "ok", codeOf);

	/** A hole change for every player, in order. */
	const all = (...results: HoleResult[]) =>
		results.map((result, player) => ({ player, result }));

	async function withCompetition() {
		const env = await setup();
		const { competitionId, code } = await env.alice.mutation(
			api.competitions.create,
			competitionArgs(env.course),
		);
		const anon = env.t;
		const flight = await anon.mutation(api.competitions.register, {
			code,
			startHoleIndex: 0,
			players: [
				{ name: "Anouk", handicapIndex: 8.4, tee: 0 },
				{ name: "Joost", tee: 0 },
			],
		});
		return { ...env, anon, competitionId, code, flight };
	}

	it("creates a code of 6 symbols without look-alikes", async () => {
		const { code } = await withCompetition();
		expect(code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
	});

	it("serves the leaderboard to anyone, without ownerId or keys", async () => {
		const { anon, code, flight } = await withCompetition();
		const live = await anon.query(api.competitions.live, {
			code: code.toLowerCase(),
		});
		expect(live?.flights).toHaveLength(1);
		expect(live?.flights[0].players[0].playingHandicap).toEqual(
			expect.any(Number),
		);
		const text = JSON.stringify(live);
		expect(text).not.toContain("user_alice");
		expect(text).not.toContain(flight.key);
		expect(text).not.toContain('"key"');
		expect(text).not.toContain("ownerId");
		const mine = await anon.query(api.competitions.myFlight, {
			code,
			key: flight.key,
		});
		expect(JSON.stringify(mine)).not.toContain(flight.key);
	});

	it("answers an unknown and a deleted code the same", async () => {
		const { anon, alice, code, competitionId, flight } =
			await withCompetition();
		expect(
			await anon.query(api.competitions.live, { code: "ZZZZZZ" }),
		).toBeNull();
		expect(await anon.query(api.competitions.live, { code: "bad" })).toBeNull();
		await alice.mutation(api.competitions.remove, { competitionId });
		expect(await anon.query(api.competitions.live, { code })).toBeNull();
		expect(
			await refusal(
				anon.mutation(api.competitions.saveHole, {
					code,
					key: flight.key,
					holeIndex: 0,
					changes: all(4, 5),
				}),
			),
		).toBe("notFound");
		expect(
			await refusal(
				anon.mutation(api.competitions.register, {
					code: "ZZZZZZ",
					startHoleIndex: 0,
					players: [{ name: "X", tee: 0 }],
				}),
			),
		).toBe("notFound");
	});

	it("lets the key's scorer set a hole, idempotently", async () => {
		const { anon, code, flight } = await withCompetition();
		const save = () =>
			anon.mutation(api.competitions.saveHole, {
				code,
				key: flight.key,
				holeIndex: 2,
				changes: all(5, "nr"),
			});
		await save();
		await save();
		const mine = await anon.query(api.competitions.myFlight, {
			code,
			key: flight.key,
		});
		expect(mine?.players.map((p) => p.results[2])).toEqual([5, "nr"]);
		expect(mine?.players[0].results.filter((r) => r !== null)).toHaveLength(1);
	});

	it("refuses a wrong key, another flight's key in another competition, and bad results", async () => {
		const { anon, alice, course, code, flight } = await withCompetition();
		const other = await alice.mutation(
			api.competitions.create,
			competitionArgs(course, { name: "Other" }),
		);
		const save = (
			args: Partial<FunctionArgs<typeof api.competitions.saveHole>>,
		) =>
			refusal(
				anon.mutation(api.competitions.saveHole, {
					code,
					key: flight.key,
					holeIndex: 0,
					changes: all(4, 4),
					...args,
				}),
			);
		expect(await save({ key: "0".repeat(32) })).toBe("wrongKey");
		expect(await save({ key: "nope" })).toBe("wrongKey");
		expect(await save({ code: other.code })).toBe("wrongKey");
		expect(await save({ changes: [{ player: 2, result: 4 }] })).toBe("invalid");
		expect(await save({ changes: all(0, 4) })).toBe("invalid");
		expect(await save({ holeIndex: 9 })).toBe("invalid");
		expect(
			await anon.query(api.competitions.myFlight, {
				code: other.code,
				key: flight.key,
			}),
		).toBeNull();
	});

	it("refuses sign-up when closed, full or finished; scores when finished", async () => {
		const { anon, alice, course, code, competitionId, flight } =
			await withCompetition();
		const register = (target = code) =>
			refusal(
				anon.mutation(api.competitions.register, {
					code: target,
					startHoleIndex: 0,
					players: [{ name: "Iris", tee: 0 }],
				}),
			);
		await alice.mutation(api.competitions.setSignup, {
			competitionId,
			open: false,
		});
		expect(await register()).toBe("signupClosed");
		await alice.mutation(api.competitions.setSignup, {
			competitionId,
			open: true,
		});
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			for (let i = 1; i < 36; i++) {
				if (i % 12 === 0) {
					expect(await register()).toBe("busy");
					const other = await alice.mutation(
						api.competitions.create,
						competitionArgs(course, { name: "Other" }),
					);
					expect(await register(other.code)).toBe("ok");
					expect(
						(await anon.query(api.competitions.live, { code }))?.flights,
					).toHaveLength(i);
					vi.setSystemTime(Date.now() + 10_001);
				}
				expect(await register()).toBe("ok");
			}
			expect(await register()).toBe("full");
		} finally {
			vi.useRealTimers();
		}

		await alice.mutation(api.competitions.setFinished, {
			competitionId,
			finished: true,
		});
		expect(await register()).toBe("finished");
		const save = () =>
			refusal(
				anon.mutation(api.competitions.saveHole, {
					code,
					key: flight.key,
					holeIndex: 0,
					changes: all(4, 4),
				}),
			);
		expect(await save()).toBe("finished");
		expect((await anon.query(api.competitions.live, { code }))?.finished).toBe(
			true,
		);
		await alice.mutation(api.competitions.setFinished, {
			competitionId,
			finished: false,
		});
		expect(await save()).toBe("ok");
	});

	it("checks a flight's players and start hole", async () => {
		const { anon, code } = await withCompetition();
		const register = (
			args: Partial<FunctionArgs<typeof api.competitions.register>>,
		) =>
			refusal(
				anon.mutation(api.competitions.register, {
					code,
					startHoleIndex: 0,
					players: [{ name: "A", tee: 0 }],
					...args,
				}),
			);
		expect(await register({ players: [] })).toBe("invalid");
		expect(
			await register({
				players: Array.from({ length: 5 }, () => ({ name: "A", tee: 0 })),
			}),
		).toBe("invalid");
		expect(await register({ players: [{ name: "  ", tee: 0 }] })).toBe(
			"invalid",
		);
		expect(await register({ players: [{ name: "A", tee: 99 }] })).toBe(
			"invalid",
		);
		expect(
			await register({ players: [{ name: "A", tee: 0, handicapIndex: 60 }] }),
		).toBe("invalid");
		expect(await register({ startHoleIndex: 9 })).toBe("invalid");
		expect(await register({ startHoleIndex: 8 })).toBe("ok");
	});

	it("finds the organiser's own competition by its code, for nobody else", async () => {
		const { alice, anon, code, competitionId } = await withCompetition();
		expect(await alice.query(api.competitions.mineByCode, { code })).toBe(
			competitionId,
		);
		// A typed code ("k7m 4qp") resolves too; an unknown one is null.
		expect(
			await alice.query(api.competitions.mineByCode, {
				code: `${code.slice(0, 3).toLowerCase()} ${code.slice(3)}`,
			}),
		).toBe(competitionId);
		expect(
			await alice.query(api.competitions.mineByCode, { code: "ZZZZZZ" }),
		).toBeNull();
		expect(await anon.query(api.competitions.mineByCode, { code })).toBeNull();
	});

	it("keeps another user's competition away from them", async () => {
		const { bob, code, competitionId, alice } = await withCompetition();
		const detail = await alice.query(api.competitions.get, { competitionId });
		const flightId = detail?.flights[0]._id as Id<"competitionFlights">;
		expect(await bob.query(api.competitions.get, { competitionId })).toBeNull();
		expect(await bob.query(api.competitions.mine, {})).toEqual([]);
		expect(await bob.query(api.competitions.mineByCode, { code })).toBeNull();
		for (const call of [
			bob.mutation(api.competitions.setSignup, { competitionId, open: false }),
			bob.mutation(api.competitions.setFinished, {
				competitionId,
				finished: true,
			}),
			bob.mutation(api.competitions.remove, { competitionId }),
			bob.mutation(api.competitions.removeFlight, { flightId }),
			bob.mutation(api.competitions.flightKey, { flightId }),
			bob.mutation(api.competitions.correctHole, {
				flightId,
				holeIndex: 0,
				changes: all(4, 4),
			}),
		]) {
			expect(await refusal(call)).toBe("notFound");
		}
	});

	it("applies a late scorer save to the flight as it is now", async () => {
		const { alice, anon, code, competitionId, flight } =
			await withCompetition();
		const detail = await alice.query(api.competitions.get, { competitionId });
		const flightId = detail?.flights[0]._id as Id<"competitionFlights">;
		await anon.mutation(api.competitions.saveHole, {
			code,
			key: flight.key,
			holeIndex: 0,
			changes: all(4, 5),
		});
		// The organiser sets Bas to "not played" and enters hole 2 for him.
		await alice.mutation(api.competitions.correctHole, {
			flightId,
			holeIndex: 0,
			changes: [{ player: 1, result: null }],
		});
		await alice.mutation(api.competitions.correctHole, {
			flightId,
			holeIndex: 1,
			changes: [{ player: 1, result: 6 }],
		});
		// The scorer's offline saves arrive late: Anna changed on hole 1,
		// par only accepted on hole 2.
		await anon.mutation(api.competitions.saveHole, {
			code,
			key: flight.key,
			holeIndex: 0,
			changes: [{ player: 0, result: 3 }],
		});
		await anon.mutation(api.competitions.saveHole, {
			code,
			key: flight.key,
			holeIndex: 1,
			changes: [
				{ player: 0, result: 4, ifEmpty: true },
				{ player: 1, result: 4, ifEmpty: true },
			],
		});
		const live = await anon.query(api.competitions.live, { code });
		expect(live?.flights[0].players.map((p) => p.results.slice(0, 2))).toEqual([
			[3, 4],
			[null, 6],
		]);
	});

	it("lets the organiser correct, resend, remove a flight and delete", async () => {
		const { alice, anon, t, code, competitionId, flight } =
			await withCompetition();
		const detail = await alice.query(api.competitions.get, { competitionId });
		expect(JSON.stringify(detail)).not.toContain(flight.key);
		const flightId = detail?.flights[0]._id as Id<"competitionFlights">;
		await alice.mutation(api.competitions.correctHole, {
			flightId,
			holeIndex: 0,
			changes: all(3, 6),
		});
		expect(await alice.mutation(api.competitions.flightKey, { flightId })).toBe(
			flight.key,
		);
		expect(
			(await anon.query(api.competitions.live, { code }))?.flights[0].players[0]
				.results[0],
		).toBe(3);
		await alice.mutation(api.competitions.removeFlight, { flightId });
		expect(
			await refusal(
				anon.mutation(api.competitions.saveHole, {
					code,
					key: flight.key,
					holeIndex: 0,
					changes: all(4, 4),
				}),
			),
		).toBe("wrongKey");
		await alice.mutation(api.competitions.remove, { competitionId });
		const left = await t.run(async (ctx) => ({
			competitions: await ctx.db.query("competitions").collect(),
			flights: await ctx.db.query("competitionFlights").collect(),
		}));
		expect(left).toEqual({ competitions: [], flights: [] });
	});

	it("copies the course at creation and refuses what cannot be played", async () => {
		const { alice, bob, course, competitionId } = await withCompetition();
		const detail = await alice.query(api.competitions.get, { competitionId });
		expect(detail?.holes).toHaveLength(9);
		expect(detail?.tees[0].name).toBe(course.tees[0].name);
		expect(
			await refusal(
				alice.mutation(
					api.competitions.create,
					competitionArgs(course, { name: " " }),
				),
			),
		).toBe("invalid");
		expect(
			await refusal(
				alice.mutation(
					api.competitions.create,
					competitionArgs(course, { date: "19-12-2026" }),
				),
			),
		).toBe("invalid");
		expect(
			await refusal(
				alice.mutation(
					api.competitions.create,
					competitionArgs(course, { holeRefs: ["nope"] }),
				),
			),
		).toBe("invalid");
		// Bob cannot use Alice's private copy.
		const copyId = await alice.mutation(api.courses.fork, {
			courseId: course.course._id,
		});
		const copy = await alice.query(api.courses.get, { courseId: copyId });
		expect(
			await refusal(
				bob.mutation(
					api.competitions.create,
					competitionArgs(course, {
						courseId: copyId,
						teeId: copy?.tees[0]._id as Id<"tees">,
					}),
				),
			),
		).toBe("notFound");
	});

	it("needs a session to organise and refuses connected apps any write", async () => {
		const { t, course, competitionId } = await withCompetition();
		await expect(
			t.mutation(api.competitions.create, competitionArgs(course)),
		).rejects.toThrow("Not signed in.");
		const app = t.withIdentity({
			...ALICE,
			client_id: "client_claude",
			scope: "fairway:read fairway:write",
		});
		expect(await app.query(api.competitions.mine, {})).toHaveLength(1);
		expect(
			await refusal(
				app.mutation(api.competitions.setFinished, {
					competitionId,
					finished: true,
				}),
			),
		).toBe("readOnly");
		const detail = await app.query(api.competitions.get, { competitionId });
		expect(
			await refusal(
				app.mutation(api.competitions.flightKey, {
					flightId: detail?.flights[0]._id as Id<"competitionFlights">,
				}),
			),
		).toBe("readOnly");
	});

	it("keeps the public writes for browsers: connected apps are refused, sessions are not", async () => {
		const { t, alice, code, flight } = await withCompetition();
		for (const scope of ["fairway:read", "fairway:read fairway:write"]) {
			const app = t.withIdentity({
				...ALICE,
				client_id: "client_claude",
				scope,
			});
			expect(
				await refusal(
					app.mutation(api.competitions.register, {
						code,
						startHoleIndex: 0,
						players: [{ name: "Bot", tee: 0 }],
					}),
				),
			).toBe("readOnly");
			expect(
				await refusal(
					app.mutation(api.competitions.saveHole, {
						code,
						key: flight.key,
						holeIndex: 0,
						changes: all(4, 5),
					}),
				),
			).toBe("readOnly");
		}
		expect(
			await refusal(
				alice.mutation(api.competitions.register, {
					code,
					startHoleIndex: 0,
					players: [{ name: "Alice", tee: 0 }],
				}),
			),
		).toBe("ok");
	});

	it("refuses a date that is not a real day", async () => {
		const { alice, course } = await withCompetition();
		expect(
			await refusal(
				alice.mutation(
					api.competitions.create,
					competitionArgs(course, { date: "2026-02-31" }),
				),
			),
		).toBe("invalid");
	});
});

describe("writes replayed from the phone's outbox (APP-1244)", () => {
	const score = (strokes: number, revision?: number) => ({
		playerIndex: 0,
		strokes,
		putts: 2,
		...(revision === undefined ? {} : { revision }),
	});
	const stored = async (t: Backend, roundId: Id<"rounds">, holeIndex: number) =>
		await t.run(async (ctx) =>
			(
				await ctx.db
					.query("holeScores")
					.withIndex("by_round", (q) => q.eq("roundId", roundId))
					.collect()
			).find((row) => row.holeIndex === holeIndex && row.playerIndex === 0),
		);

	it("counts every write in revision; a row without one counts as 0", async () => {
		const { t, alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await t.run(async (ctx) => {
			await ctx.db.insert("holeScores", {
				roundId,
				holeIndex: 1,
				playerIndex: 0,
				strokes: 6,
			});
		});
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [score(5)],
		});
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [score(4)],
		});
		expect((await stored(t, roundId, 0))?.revision).toBe(2);
		// An older row reads as revision 0, so a replay that read it applies.
		const result = await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 1,
			scores: [score(5, 0)],
			operationId: "phone:a",
		});
		expect(result).toEqual({ conflicts: [] });
		expect(await stored(t, roundId, 1)).toMatchObject({
			strokes: 5,
			revision: 1,
		});
	});

	it("keeps a result stored since the revision a replay read, and names it", async () => {
		const { t, alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 2,
			scores: [score(5)],
		});
		// Another device corrects the hole while the phone is offline.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 2,
			scores: [score(3)],
		});
		const result = await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 2,
			scores: [score(7, 1)],
			operationId: "phone:b",
		});
		expect(result).toEqual({ conflicts: [{ holeIndex: 2, playerIndex: 0 }] });
		expect(await stored(t, roundId, 2)).toMatchObject({
			strokes: 3,
			revision: 2,
		});
		// Two queued corrections in a row: the second read the first's revision.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 3,
			scores: [score(6, 0)],
			operationId: "phone:c1",
		});
		expect(
			await alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 3,
				scores: [score(5, 1)],
				operationId: "phone:c2",
			}),
		).toEqual({ conflicts: [] });
		expect((await stored(t, roundId, 3))?.strokes).toBe(5);
	});

	it("keeps the save's operationId on the row; any other write clears it (APP-2146)", async () => {
		const { t, alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [score(5, 0)],
			operationId: "phone:op1",
		});
		expect(await stored(t, roundId, 0)).toMatchObject({
			revision: 1,
			operationId: "phone:op1",
		});
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [score(4)],
		});
		const row = await stored(t, roundId, 0);
		expect(row?.revision).toBe(2);
		expect(row?.operationId).toBeUndefined();
	});

	it("leaves the row's operationId out of the data export (APP-2146)", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [score(5, 0)],
			operationId: "phone:op1",
		});
		const data = await collectExport((step) =>
			alice.query(api.account.exportPage, { step }),
		);
		const [row] = data.tables.holeScores as Record<string, unknown>[];
		expect(row).toMatchObject({ strokes: 5, revision: 1 });
		expect(row).not.toHaveProperty("operationId");
	});

	it("refuses a readOperationId longer than an operation id may be", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await expect(
			alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [{ ...score(5, 0), readOperationId: "x".repeat(201) }],
				operationId: "phone:op1",
			}),
		).rejects.toThrow("200");
	});

	it("refuses a revision read over a queued save that another write replaced (APP-2146)", async () => {
		const { t, alice, course } = await setup();
		const roundId = await startRound(alice, course);
		// The phone queued phone:q over revision 0; another device stored a
		// result first, so phone:q conflicts and the row is at revision 1.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 4,
			scores: [score(3)],
		});
		expect(
			await alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 4,
				scores: [score(6, 0)],
				operationId: "phone:q",
			}),
		).toEqual({ conflicts: [{ holeIndex: 4, playerIndex: 0 }] });
		// An edit begun over phone:q read revision 1 too: by chance the same.
		expect(
			await alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 4,
				scores: [{ ...score(7, 1), readOperationId: "phone:q" }],
				operationId: "phone:edit",
			}),
		).toEqual({ conflicts: [{ holeIndex: 4, playerIndex: 0 }] });
		expect((await stored(t, roundId, 4))?.strokes).toBe(3);
		// Over a queued save that was stored, the same edit applies.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 5,
			scores: [score(6, 0)],
			operationId: "phone:q2",
		});
		expect(
			await alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 5,
				scores: [{ ...score(5, 1), readOperationId: "phone:q2" }],
				operationId: "phone:edit2",
			}),
		).toEqual({ conflicts: [] });
		expect(await stored(t, roundId, 5)).toMatchObject({
			strokes: 5,
			revision: 2,
			operationId: "phone:edit2",
		});
	});

	it("applies a write sent twice once", async () => {
		const { t, alice, course } = await setup();
		const roundId = await startRound(alice, course);
		const save = {
			roundId,
			holeIndex: 0,
			scores: [score(5, 0)],
			advanceTo: 1,
			operationId: "phone:same",
		};
		await alice.mutation(api.rounds.saveHole, save);
		// A later live correction must survive the duplicate.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [score(4)],
		});
		expect(await alice.mutation(api.rounds.saveHole, save)).toEqual({
			conflicts: [],
		});
		expect(await stored(t, roundId, 0)).toMatchObject({
			strokes: 4,
			revision: 2,
		});
		const mark = {
			roundId,
			holeIndex: 0,
			position: { lat: 52, lng: 5 },
			markedAt: Date.now() - 60_000,
			operationId: "phone:mark",
		};
		const first = await alice.mutation(api.shots.markQueued, mark);
		// A repeat answers with the same shot, so a live mark keeps its id.
		expect(await alice.mutation(api.shots.markQueued, mark)).toEqual(first);
		const shots = await alice.query(api.shots.forRound, { roundId });
		expect(shots?.map((shot) => shot._id)).toEqual([first.shotId]);
		// The same key for another write is refused.
		await expect(
			alice.mutation(api.rounds.saveHole, { ...save, scores: [score(6, 0)] }),
		).rejects.toThrow("idempotency key");
	});

	it("refuses a replay for a round finished or deleted since, without throwing", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await alice.mutation(api.rounds.finish, { roundId });
		expect(
			await alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [score(5, 0)],
				operationId: "phone:late",
			}),
		).toEqual({ conflicts: [], refused: "finished" });
		expect(
			await alice.mutation(api.rounds.finish, {
				roundId,
				operationId: "phone:finish",
			}),
		).toEqual({ refused: "finished" });
		expect(
			await alice.mutation(api.rounds.setCurrentHole, {
				roundId,
				holeIndex: 1,
				operationId: "phone:move",
			}),
		).toEqual({ refused: "finished" });
		const other = await startRound(alice, course);
		await alice.mutation(api.rounds.abandon, { roundId: other });
		expect(
			await alice.mutation(api.shots.markQueued, {
				roundId: other,
				holeIndex: 0,
				position: { lat: 52, lng: 5 },
				markedAt: Date.now(),
				operationId: "phone:gone",
			}),
		).toEqual({ refused: "gone" });
		// Live writes still throw, so the score sheet shows the error.
		await expect(
			alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [score(5)],
			}),
		).rejects.toThrow("Round is not active.");
	});

	it("finishes a round from the outbox once", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		const finish = { roundId, operationId: "phone:fin" };
		expect(await alice.mutation(api.rounds.finish, finish)).toEqual({});
		expect(await alice.mutation(api.rounds.finish, finish)).toEqual({});
		expect(await alice.query(api.rounds.active, {})).toBeNull();
	});

	it("answers a repeat with the first answer, so a lost conflict is told again", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [score(5)],
		});
		const stale = {
			roundId,
			holeIndex: 0,
			scores: [score(7, 0)],
			operationId: "phone:lost",
		};
		const conflict = { conflicts: [{ holeIndex: 0, playerIndex: 0 }] };
		expect(await alice.mutation(api.rounds.saveHole, stale)).toEqual(conflict);
		expect(await alice.mutation(api.rounds.saveHole, stale)).toEqual(conflict);
	});

	it("refuses another user's round on every replayed write, and keeps no receipt", async () => {
		const { t, alice, bob, course } = await setup();
		const roundId = await startRound(alice, course);
		expect(
			await bob.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [score(5, 0)],
				operationId: "phone:bob",
			}),
		).toEqual({ conflicts: [], refused: "gone" });
		expect(
			await bob.mutation(api.rounds.setCurrentHole, {
				roundId,
				holeIndex: 1,
				operationId: "phone:bob-move",
			}),
		).toEqual({ refused: "gone" });
		expect(
			await bob.mutation(api.shots.markQueued, {
				roundId,
				holeIndex: 0,
				position: { lat: 52, lng: 5 },
				markedAt: Date.now(),
				operationId: "phone:bob-mark",
			}),
		).toEqual({ refused: "gone" });
		expect(
			await bob.mutation(api.rounds.finish, {
				roundId,
				operationId: "phone:bob-finish",
			}),
		).toEqual({ refused: "gone" });
		const round = await alice.query(api.rounds.active, {});
		expect(round?.round.status).toBe("active");
		expect(round?.round.currentHoleIndex).toBe(0);
		expect(round?.scores).toEqual([]);
		expect(await alice.query(api.shots.forRound, { roundId })).toEqual([]);
		expect(await t.run((ctx) => ctx.db.query("mcpReceipts").collect())).toEqual(
			[],
		);
	});

	it("refuses replayed writes without a session", async () => {
		const { t, alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await expect(
			t.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [score(5, 0)],
				operationId: "phone:anon",
			}),
		).rejects.toThrow("Not signed in.");
		await expect(
			t.mutation(api.rounds.setCurrentHole, {
				roundId,
				holeIndex: 1,
				operationId: "phone:anon-move",
			}),
		).rejects.toThrow("Not signed in.");
		await expect(
			t.mutation(api.shots.markQueued, {
				roundId,
				holeIndex: 0,
				position: { lat: 52, lng: 5 },
				markedAt: Date.now(),
				operationId: "phone:anon-mark",
			}),
		).rejects.toThrow("Not signed in.");
		await expect(
			t.mutation(api.rounds.finish, {
				roundId,
				operationId: "phone:anon-finish",
			}),
		).rejects.toThrow("Not signed in.");
	});

	it("bounds a marked shot's club by cutting it, keeping the shot", async () => {
		const { t, alice, course } = await setup();
		const roundId = await startRound(alice, course);
		const { shotId } = await alice.mutation(api.shots.markQueued, {
			roundId,
			holeIndex: 0,
			position: { lat: 52, lng: 5 },
			club: "x".repeat(5000),
			markedAt: Date.now(),
			operationId: "phone:club",
		});
		const shot = await t.run((ctx) => ctx.db.get(shotId as Id<"shots">));
		expect(shot?.club).toHaveLength(1000);
		// A club picked after the mark goes through setClub: cut the same way.
		await alice.mutation(api.shots.setClub, {
			shotId: shotId as Id<"shots">,
			club: "y".repeat(5000),
		});
		const changed = await t.run((ctx) => ctx.db.get(shotId as Id<"shots">));
		expect(changed?.club).toBe("y".repeat(1000));
		// Deleted since (its round discarded elsewhere): a replayed club is a
		// no-op, so it cannot hold up the outbox.
		await t.run((ctx) => ctx.db.delete(shotId as Id<"shots">));
		await expect(
			alice.mutation(api.shots.setClub, {
				shotId: shotId as Id<"shots">,
				club: "7i",
			}),
		).resolves.toBeNull();
	});
});

describe("live links (APP-1249)", () => {
	async function shared(format: "stroke" | "stableford" = "stroke") {
		const ctx = await setup();
		const roundId = await ctx.alice.mutation(api.rounds.start, {
			courseId: ctx.course.course._id,
			teeId: ctx.course.tees[0]._id,
			holeRefs: ctx.course.holes
				.slice(0, 9)
				.flatMap((h) => (h.ref ? [h.ref] : [])),
			format,
			players: [
				{ name: "Alice Smit", handicapIndex: 18 },
				{ name: "Bram de Vries", handicapIndex: 30 },
			],
		});
		await saveScore(ctx.alice, {
			roundId,
			holeIndex: 0,
			playerIndex: 0,
			strokes: 5,
			putts: 2,
			fir: false,
		});
		const { token } = await ctx.alice.mutation(api.liveShares.start, {
			roundId,
		});
		return { ...ctx, roundId, token };
	}

	async function invited() {
		const ctx = await shared();
		const { alice, roundId, t } = ctx;
		await alice.mutation(api.roundInvites.create, { roundId });
		const link = await alice.query(api.roundInvites.manage, { roundId });
		if (!link?.token) throw new Error("Missing invite");
		return {
			...ctx,
			invite: link.token,
			other: t.withIdentity({ subject: "other" }),
		};
	}
	it("reserves one guest atomically and only exposes earlier scores after approval", async () => {
		const {
			alice,
			bob,
			other,
			t,
			roundId,
			invite: token,
			token: spectator,
		} = await invited();
		const a = api.roundInvites;
		await saveScore(alice, {
			roundId,
			holeIndex: 0,
			playerIndex: 1,
			strokes: 4,
		});
		expect(await t.query(a.view, { token })).toBeNull();
		expect(await bob.query(a.manage, { roundId })).toBeNull();
		expect(await bob.query(a.view, { token: spectator })).toBeNull();
		expect(await bob.mutation(a.join, { token, index: 0, name: "Bob" })).toBe(
			false,
		);
		const racers = [bob, other];
		const result = await Promise.all(
			racers.map((r, i) =>
				r.mutation(a.join, { token, index: 1, name: `B${i}` }),
			),
		);
		expect(result.filter(Boolean)).toHaveLength(1);
		const winner = racers[result.indexOf(true)];
		const waiting = await winner.query(a.view, { token });
		if (waiting?.state !== "waiting") throw new Error("Expected reservation");
		expect(waiting).not.toHaveProperty("card");
		const args = { roundId, id: waiting.id, approve: true };
		await expect(winner.mutation(a.decide, args)).rejects.toThrow();
		expect(await alice.mutation(a.decide, args)).toBe(true);
		expect(await alice.mutation(a.decide, args)).toBe(false);
		expect(await winner.query(a.view, { token })).toMatchObject({
			state: "joined",
			index: 1,
			card: {
				scores: expect.arrayContaining([
					expect.objectContaining({ playerIndex: 1, strokes: 4 }),
				]),
			},
		});
		expect(
			await racers[result.indexOf(false)].mutation(a.join, {
				token,
				index: 1,
				name: "Sam",
			}),
		).toBe(false);
	});
	it("withdraws, declines, stops stale claims and blocks joins after finish", async () => {
		const { alice, bob, t, roundId, invite: token } = await invited();
		const a = api.roundInvites;
		for (const action of ["withdraw", "decline", "stop"]) {
			expect(
				await bob.mutation(a.join, { token, index: 1, name: "Bram" }),
			).toBe(true);
			const waiting = await bob.query(a.view, { token });
			if (waiting?.state !== "waiting") throw new Error("Expected reservation");
			const id = waiting.id;
			if (action === "withdraw") await bob.mutation(a.withdraw, { id });
			if (action === "decline")
				await alice.mutation(a.decide, { id, roundId, approve: false });
			if (action === "stop") await alice.mutation(a.stop, { roundId, token });
			expect(
				await alice.mutation(a.decide, { id, roundId, approve: true }),
			).toBe(false);
		}
		expect(await bob.mutation(a.join, { token, name: "Bob" })).toBe(false);
		await alice.mutation(a.create, { roundId });
		const fresh = (await alice.query(a.manage, { roundId }))?.token;
		if (!fresh) throw new Error("Expected fresh link");
		expect(fresh).not.toBe(token);
		await t.run((ctx) => ctx.db.patch(roundId, { status: "finished" }));
		expect(await bob.mutation(a.join, { token: fresh, name: "Bob" })).toBe(
			false,
		);
	});
	it("adds each player once, caps the flight and drops bindings on deletion", async () => {
		const { bob, other, t, invite: token, roundId } = await invited();
		const a = api.roundInvites;
		for (const r of [bob, bob, other])
			expect(await r.mutation(a.join, { token, name: "Guest" })).toBe(true);
		expect(
			await t
				.withIdentity({ subject: "fifth" })
				.mutation(a.join, { token, name: "Fifth" }),
		).toBe(false);
		expect((await t.run((ctx) => ctx.db.get(roundId)))?.players).toHaveLength(
			4,
		);
		expect(
			(await t.run((ctx) => ctx.db.get(roundId)))?.players[2].beforeJoin,
		).toEqual([0]);
		await t.run((ctx) => purgeUserData(ctx, BOB.subject));
		expect((await t.run((ctx) => ctx.db.get(roundId)))?.players[2].name).toBe(
			"—",
		);
		expect(await bob.query(a.view, { token })).toMatchObject({
			state: "choose",
			canAdd: false,
		});
	});

	it("makes a 128-bit token and keeps it until stopped", async () => {
		const { alice, roundId, token } = await shared();
		expect(token).toMatch(/^[0-9a-f]{32}$/);
		expect(await alice.mutation(api.liveShares.start, { roundId })).toEqual({
			token,
			showNames: false,
		});
		expect(await alice.query(api.liveShares.forRound, { roundId })).toEqual({
			token,
			showNames: false,
		});
	});

	it("shows a valid token's round signed out, with initials and no private data", async () => {
		const { t, token } = await shared();
		const round = await t.query(api.liveShares.view, { token });
		expect(round).not.toBeNull();
		expect(round?.players.map((p) => p.label)).toEqual(["AS", "BV"]);
		expect(round?.holes).toHaveLength(9);
		expect(round?.scores).toEqual([
			{ holeIndex: 0, playerIndex: 0, strokes: 5, nr: undefined },
		]);
		const text = JSON.stringify(round);
		for (const secret of [
			"user_alice",
			"Alice",
			"Bram",
			"handicapIndex",
			"putts",
			"fir",
			"lat",
			"notes",
			token,
		]) {
			expect(text, secret).not.toContain(secret);
		}
	});

	it("shows playing handicaps only where the format scores with them", async () => {
		const stroke = await shared();
		const gross = await stroke.t.query(api.liveShares.view, {
			token: stroke.token,
		});
		expect(gross?.players.map((p) => p.playingHandicap)).toEqual([0, 0]);
		const stableford = await shared("stableford");
		const points = await stableford.t.query(api.liveShares.view, {
			token: stableford.token,
		});
		expect(points?.players.every((p) => (p.playingHandicap ?? 0) > 0)).toBe(
			true,
		);
	});

	it("updates the page with the next save", async () => {
		const { t, alice, roundId, token } = await shared();
		await saveScore(alice, {
			roundId,
			holeIndex: 0,
			playerIndex: 1,
			strokes: 7,
		});
		const round = await t.query(api.liveShares.view, { token });
		expect(round?.scores.map((s) => s.strokes).sort()).toEqual([5, 7]);
	});

	it("shows names only when the owner turns them on", async () => {
		const { t, alice, roundId, token } = await shared();
		await alice.mutation(api.liveShares.setShowNames, {
			roundId,
			token,
			showNames: true,
		});
		const round = await t.query(api.liveShares.view, { token });
		expect(round?.players.map((p) => p.label)).toEqual([
			"Alice Smit",
			"Bram de Vries",
		]);
	});

	it("answers null for a guessed or malformed token", async () => {
		const { t } = await shared();
		for (const token of [
			"0".repeat(32),
			"f".repeat(32),
			"",
			"x".repeat(5000),
		]) {
			expect(await t.query(api.liveShares.view, { token })).toBeNull();
		}
	});

	it("answers null once stopped, and a new share makes a new token", async () => {
		const { t, alice, roundId, token } = await shared();
		await alice.mutation(api.liveShares.stop, { roundId, token });
		expect(await t.query(api.liveShares.view, { token })).toBeNull();
		expect(await alice.query(api.liveShares.forRound, { roundId })).toBeNull();
		const again = await alice.mutation(api.liveShares.start, { roundId });
		expect(again.token).not.toBe(token);
		expect(await t.query(api.liveShares.view, { token })).toBeNull();
		expect(
			await t.query(api.liveShares.view, { token: again.token }),
		).not.toBeNull();
	});

	it("lets a stale screen neither stop nor change a newer link", async () => {
		const { t, alice, roundId, token: old } = await shared();
		await alice.mutation(api.liveShares.stop, { roundId, token: old });
		const { token } = await alice.mutation(api.liveShares.start, { roundId });
		expect(
			await alice.mutation(api.liveShares.stop, { roundId, token: old }),
		).toEqual({ stopped: false });
		await expect(
			alice.mutation(api.liveShares.setShowNames, {
				roundId,
				token: old,
				showNames: true,
			}),
		).rejects.toThrow("This link is no longer shared.");
		const round = await t.query(api.liveShares.view, { token });
		expect(round?.players.map((p) => p.label)).toEqual(["AS", "BV"]);
	});

	it("infers the playing order of an older round without a start hole", async () => {
		const { t, alice, roundId, token } = await shared();
		await t.run(async (ctx) => {
			await ctx.db.patch(roundId, { startHoleIndex: undefined });
			for (const row of await ctx.db
				.query("holeScores")
				.filter((q) => q.eq(q.field("roundId"), roundId))
				.collect()) {
				await ctx.db.delete(row._id);
			}
		});
		// A shotgun start on hole 5: 5 to 9, then round to 1.
		for (const holeIndex of [4, 5, 6, 7, 8, 0]) {
			await saveScore(alice, {
				roundId,
				holeIndex,
				playerIndex: 0,
				strokes: 4,
			});
		}
		const round = await t.query(api.liveShares.view, { token });
		expect(round?.playingOrder).toEqual([4, 5, 6, 7, 8, 0, 1, 2, 3]);
	});

	it("never shows strokes kept under a pick-up", async () => {
		const { t, roundId, token } = await shared();
		await t.run(async (ctx) => {
			const row = await ctx.db
				.query("holeScores")
				.filter((q) => q.eq(q.field("roundId"), roundId))
				.first();
			if (row) await ctx.db.patch(row._id, { strokes: 7, nr: true });
		});
		const round = await t.query(api.liveShares.view, { token });
		expect(round?.scores).toEqual([{ holeIndex: 0, playerIndex: 0, nr: true }]);
	});

	it("answers null for a deleted round, and deletes its links", async () => {
		const { t, alice, roundId, token } = await shared();
		await alice.mutation(api.rounds.abandon, { roundId });
		expect(await t.query(api.liveShares.view, { token })).toBeNull();
		const left = await t.run((ctx) => ctx.db.query("roundShares").collect());
		expect(left).toEqual([]);
	});

	it("keeps showing a finished round", async () => {
		const { t, alice, roundId, token } = await shared();
		await alice.mutation(api.rounds.finish, { roundId });
		const round = await t.query(api.liveShares.view, { token });
		expect(round?.finished).toBe(true);
	});

	it("lets only the owner start, change or stop a link", async () => {
		const { t, bob, roundId } = await shared();
		await expect(
			bob.mutation(api.liveShares.start, { roundId }),
		).rejects.toThrow("Round not found.");
		await expect(
			bob.mutation(api.liveShares.setShowNames, {
				roundId,
				token: "0".repeat(32),
				showNames: true,
			}),
		).rejects.toThrow("Round not found.");
		await expect(
			bob.mutation(api.liveShares.stop, { roundId, token: "0".repeat(32) }),
		).rejects.toThrow("Round not found.");
		await expect(t.mutation(api.liveShares.start, { roundId })).rejects.toThrow(
			"Not signed in.",
		);
		expect(await bob.query(api.liveShares.forRound, { roundId })).toBeNull();
		expect(await t.query(api.liveShares.forRound, { roundId })).toBeNull();
	});

	it("never gives a connected app the token or a write", async () => {
		const { t, roundId } = await shared();
		const app = t.withIdentity({
			...ALICE,
			client_id: "client_claude",
			scope: "openid fairway:read fairway:write",
		});
		expect(await app.query(api.liveShares.forRound, { roundId })).toBeNull();
		await expect(
			app.mutation(api.liveShares.start, { roundId }),
		).rejects.toThrow(ConvexError);
		await expect(
			app.mutation(api.liveShares.stop, { roundId, token: "0".repeat(32) }),
		).rejects.toThrow(ConvexError);
	});

	it("refuses to share a practice round", async () => {
		const { alice, course } = await setup();
		const roundId = await alice.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke",
			players: [{ name: "Alice" }],
			simulated: true,
		});
		await expect(
			alice.mutation(api.liveShares.start, { roundId }),
		).rejects.toThrow("A practice round cannot be shared.");
	});

	it("exports a link without its token, and purges it with the account", async () => {
		const { t, alice, token } = await shared();
		const data = await collectExport((step) =>
			alice.query(api.account.exportPage, { step }),
		);
		expect(data.tables.roundShares).toHaveLength(1);
		expect(JSON.stringify(data)).not.toContain(token);
		await t.run(async (ctx) => {
			while (!(await purgeUserData(ctx, ALICE.subject)).done) {}
		});
		expect(await t.query(api.liveShares.view, { token })).toBeNull();
		expect(await t.run((ctx) => ctx.db.query("roundShares").collect())).toEqual(
			[],
		);
	});
});

describe("tee club (APP-1320)", () => {
	it("stores the owner's tee club, trims it, clears it and keeps it for older apps", async () => {
		const { alice, course } = await setup();
		const roundId = await alice.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke",
			players: [{ name: "Alice" }, { name: "Carol" }],
		});
		const own = async () =>
			(await alice.query(api.rounds.active, {}))?.scores.find(
				(s) => s.holeIndex === 0 && s.playerIndex === 0,
			);
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, strokes: 4, teeClub: "  3w " }],
		});
		expect(await own()).toMatchObject({ teeClub: "3w" });
		// An older app sends no club: the stored one stays.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, strokes: 5, fir: true }],
		});
		expect(await own()).toMatchObject({ strokes: 5, teeClub: "3w" });
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, teeClub: null }],
		});
		expect(await own()).not.toHaveProperty("teeClub");
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, teeClub: "   " }],
		});
		expect(await own()).not.toHaveProperty("teeClub");
	});

	it("refuses a tee club for another player", async () => {
		const { alice, course } = await setup();
		const roundId = await alice.mutation(api.rounds.start, {
			courseId: course.course._id,
			teeId: course.tees[0]._id,
			holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
			format: "stroke",
			players: [{ name: "Alice" }, { name: "Carol" }],
		});
		await expect(
			alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: 0,
				scores: [{ playerIndex: 1, strokes: 4, teeClub: "Driver" }],
			}),
		).rejects.toThrow("Only the owner can record personal stats.");
	});

	it("refuses a tee club on a hole that is not a par 4 or 5 (APP-2262)", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course, 18);
		const refs = course.holes.slice(0, 18).flatMap((h) => (h.ref ? [h] : []));
		const par3 = refs.findIndex((h) => h.par === 3);
		expect(par3).toBeGreaterThanOrEqual(0);
		await expect(
			alice.mutation(api.rounds.saveHole, {
				roundId,
				holeIndex: par3,
				scores: [{ playerIndex: 0, strokes: 3, teeClub: "7i" }],
			}),
		).rejects.toThrow("A tee club is only recorded on a par 4 or 5.");
		// Clearing one stays allowed.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: par3,
			scores: [{ playerIndex: 0, strokes: 3, teeClub: null }],
		});
	});

	it("keeps a club stored with a result when a starting par arrives late", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, strokes: 6, teeClub: "3w" }],
		});
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [
				{ playerIndex: 0, startingPar: true, strokes: 4, teeClub: "Driver" },
			],
		});
		const row = (await alice.query(api.rounds.active, {}))?.scores.find(
			(s) => s.holeIndex === 0 && s.playerIndex === 0,
		);
		expect(row).toMatchObject({ strokes: 6, teeClub: "3w" });
	});

	it("keeps a result saved without a club when a starting club arrives late", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, strokes: 6 }],
		});
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [
				{ playerIndex: 0, startingPar: true, strokes: 4, teeClub: "Driver" },
			],
		});
		const row = (await alice.query(api.rounds.active, {}))?.scores.find(
			(s) => s.holeIndex === 0 && s.playerIndex === 0,
		);
		expect(row).toMatchObject({ strokes: 6 });
		expect(row).not.toHaveProperty("teeClub");
	});

	it("stores the bag club's id with its name, and whether it was chosen (APP-2344)", async () => {
		const { alice, course } = await setup();
		const clubId = await alice.mutation(api.clubs.create, {
			name: "3w",
			carryMeters: 200,
		});
		const roundId = await startRound(alice, course);
		const own = async () =>
			(await alice.query(api.rounds.active, {}))?.scores.find(
				(s) => s.holeIndex === 0 && s.playerIndex === 0,
			);
		// The sheet's starting club, saved untouched.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [
				{
					playerIndex: 0,
					startingPar: true,
					strokes: 4,
					teeClub: " 3W ",
					teeClubDefault: true,
				},
			],
		});
		expect(await own()).toMatchObject({
			teeClub: "3W",
			teeClubId: clubId,
			teeClubDefault: true,
		});
		// Another field leaves the club and its mark.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, putts: 2 }],
		});
		expect(await own()).toMatchObject({ teeClubDefault: true });
		// A name not in the bag has no id; a club sent without the mark was chosen.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, teeClub: "Driver" }],
		});
		const chosen = await own();
		expect(chosen).toMatchObject({ teeClub: "Driver" });
		expect(chosen).not.toHaveProperty("teeClubId");
		expect(chosen).not.toHaveProperty("teeClubDefault");
		// The mark alone, without a club, changes nothing.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, teeClubDefault: true }],
		});
		expect(await own()).not.toHaveProperty("teeClubDefault");
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, teeClub: "3w", teeClubDefault: true }],
		});
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, teeClub: null }],
		});
		const cleared = await own();
		for (const key of ["teeClub", "teeClubId", "teeClubDefault"]) {
			expect(cleared).not.toHaveProperty(key);
		}
	});

	it("keeps the club id the phone sends when it is the owner's, after a rename too (APP-2344)", async () => {
		const { alice, bob, course } = await setup();
		const clubId = await alice.mutation(api.clubs.create, {
			name: "3 Wood",
			carryMeters: 200,
		});
		const bobClub = await bob.mutation(api.clubs.create, {
			name: "3w",
			carryMeters: 200,
		});
		const roundId = await startRound(alice, course);
		const own = async () =>
			(await alice.query(api.rounds.active, {}))?.scores.find(
				(s) => s.holeIndex === 0 && s.playerIndex === 0,
			);
		// The stored name "3w" no longer matches the bag; the id still does.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [
				{
					playerIndex: 0,
					strokes: 4,
					teeClub: "3w",
					teeClubDefault: null,
					teeClubId: clubId,
				},
			],
		});
		expect(await own()).toMatchObject({ teeClub: "3w", teeClubId: clubId });
		// Someone else's club is never taken; the saved name keeps its club.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, teeClub: "3w", teeClubId: bobClub }],
		});
		expect(await own()).toMatchObject({ teeClubId: clubId });
		// Without an id, the saved name too, as an older phone sends it.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, teeClub: "3W", teeClubId: null }],
		});
		expect(await own()).toMatchObject({ teeClubId: clubId });
		// Another name no club has: no id.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, teeClub: "Putter" }],
		});
		expect(await own()).not.toHaveProperty("teeClubId");
		// Nor a string that is no club id.
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, teeClub: "3 wood", teeClubId: "nonsense" }],
		});
		expect(await own()).toMatchObject({ teeClubId: clubId });
	});

	it("leaves a name two bag clubs share without an id (APP-2344)", async () => {
		const { alice, course } = await setup();
		for (const carryMeters of [180, 170]) {
			await alice.mutation(api.clubs.create, { name: "Hybrid", carryMeters });
		}
		const roundId = await startRound(alice, course);
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, strokes: 4, teeClub: "hybrid" }],
		});
		const row = (await alice.query(api.rounds.active, {}))?.scores.find(
			(s) => s.holeIndex === 0 && s.playerIndex === 0,
		);
		expect(row).toMatchObject({ teeClub: "hybrid" });
		expect(row).not.toHaveProperty("teeClubId");
	});

	it("dates a finished round when a connected app confirms its starting club (APP-2344)", async () => {
		const { t, alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [
				{ playerIndex: 0, strokes: 5, teeClub: "Driver", teeClubDefault: true },
			],
		});
		await alice.mutation(api.rounds.finish, { roundId });
		const writer = t.withIdentity({
			...ALICE,
			client_id: "client_claude",
			scope: "fairway:read fairway:write",
		});
		await writer.mutation(api.rounds.amend, {
			operationId: "mcp:confirm",
			roundId,
			scores: [{ holeIndex: 0, teeClub: "Driver" }],
		});
		const detail = await alice.query(api.rounds.detail, { roundId });
		expect(detail?.scores[0]).not.toHaveProperty("teeClubDefault");
		expect(detail?.round.amendedAt).toEqual(expect.any(Number));
	});

	it("counts a club a connected app sets as chosen, found by name (APP-2344)", async () => {
		const { t, alice, course } = await setup();
		const clubId = await alice.mutation(api.clubs.create, {
			name: "3 Wood",
			carryMeters: 200,
		});
		const roundId = await alice.mutation(api.rounds.logPast, pastRound(course));
		const writer = t.withIdentity({
			...ALICE,
			client_id: "client_claude",
			scope: "fairway:read fairway:write",
		});
		const par4 = course.holes.slice(0, 9).findIndex((h) => h.par === 4);
		await writer.mutation(api.rounds.amend, {
			operationId: "mcp:club",
			roundId,
			scores: [
				{
					holeIndex: par4,
					strokes: 5,
					teeClub: "3 wood",
					teeClubDefault: true,
					teeClubId: "nonsense",
				},
			],
		});
		const row = (
			await alice.query(api.rounds.detail, { roundId })
		)?.scores.find((s) => s.holeIndex === par4);
		expect(row).toMatchObject({ teeClub: "3 wood", teeClubId: clubId });
		expect(row).not.toHaveProperty("teeClubDefault");
	});

	it("keeps an untouched starting club out of the usual club, in Stats' data (APP-2344)", async () => {
		const { alice, course } = await setup();
		const roundId = await startRound(alice, course);
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [
				{ playerIndex: 0, strokes: 5, teeClub: "Driver", teeClubDefault: true },
			],
		});
		await alice.mutation(api.rounds.finish, { roundId });
		expect(await alice.query(api.rounds.teeClubs, {})).toEqual([]);
		expect(
			await alice.query(api.rounds.statsBatch, { ids: [roundId] }),
		).toMatchObject([
			{ results: [{ teeClub: "Driver", teeClubDefault: true }] },
		]);
	});

	it("gives Stats and the starting club the owner's clubs only", async () => {
		const { alice, bob, course } = await setup();
		const roundId = await startRound(alice, course);
		await alice.mutation(api.rounds.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, strokes: 5, fir: false, teeClub: "Driver" }],
		});
		expect(await alice.query(api.rounds.teeClubs, {})).toEqual([]);
		await alice.mutation(api.rounds.finish, { roundId });
		const saved = (await alice.query(api.rounds.detail, { roundId }))
			?.scores[0];
		expect(await alice.query(api.rounds.teeClubs, {})).toEqual([
			{ club: "Driver", at: saved?.updatedAt, roundId },
		]);
		expect(await bob.query(api.rounds.teeClubs, {})).toEqual([]);
		expect(
			await alice.query(api.rounds.statsBatch, { ids: [roundId] }),
		).toMatchObject([{ results: [{ fir: false, teeClub: "Driver" }] }]);
	});
});
