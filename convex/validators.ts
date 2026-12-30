import type { Units } from "@fairway/core/format";
import type { LatLng } from "@fairway/core/geo";
import type {
	FormatOptions,
	HoleScore,
	RoundFormat,
	RoundTeam,
	ScoreUpdate,
} from "@fairway/core/round";
import { type Infer, v } from "convex/values";

/**
 * Validators shared by the schema and function args, so a stored shape and the
 * write that fills it can't drift. `ValidatorsMatchCore` below fails to compile
 * when they stop matching @fairway/core.
 */

export const latLng = v.object({ lat: v.number(), lng: v.number() });

export const unitPreference = v.union(v.literal("m"), v.literal("yd"));

export const roundFormat = v.union(
	v.literal("stroke"),
	v.literal("stableford"),
	v.literal("match"),
	v.literal("skins"),
	v.literal("sixes"),
	v.literal("scramble"),
);

export const formatOptions = v.object({
	scoring: v.union(v.literal("net"), v.literal("gross")),
	carryOver: v.optional(v.boolean()),
});

export const roundTeam = v.object({ playerIndexes: v.array(v.number()) });

const unclearableScoreFields = {
	penalties: v.optional(v.number()),
	nr: v.optional(v.boolean()),
};

const missSide = v.union(v.literal("left"), v.literal("right"));

const greenMiss = v.union(missSide, v.literal("short"), v.literal("long"));

/** One player's stored result on one hole. */
export const holeScoreFields = {
	...unclearableScoreFields,
	strokes: v.optional(v.number()),
	putts: v.optional(v.number()),
	fir: v.optional(v.boolean()),
	firMiss: v.optional(missSide),
	gir: v.optional(v.boolean()),
	girMiss: v.optional(greenMiss),
	bunker: v.optional(v.boolean()),
	teeClub: v.optional(v.string()),
	teeClubId: v.optional(v.string()),
	teeClubDefault: v.optional(v.boolean()),
};

/**
 * A result a connected app logs: the stored fields without the ones the
 * server sets with a tee club (APP-2344).
 */
const { teeClubId: _id, teeClubDefault: _default, ...logged } = holeScoreFields;
export const loggedScoreFields = logged;

/** A write to one result: omitted fields keep their value, `null` clears. */
export const scoreUpdateFields = {
	...unclearableScoreFields,
	strokes: v.optional(v.union(v.number(), v.null())),
	putts: v.optional(v.union(v.number(), v.null())),
	fir: v.optional(v.union(v.boolean(), v.null())),
	firMiss: v.optional(v.union(missSide, v.null())),
	gir: v.optional(v.union(v.boolean(), v.null())),
	girMiss: v.optional(v.union(greenMiss, v.null())),
	bunker: v.optional(v.union(v.boolean(), v.null())),
	teeClub: v.optional(v.union(v.string(), v.null())),
	teeClubDefault: v.optional(v.union(v.boolean(), v.null())),
	teeClubId: v.optional(v.union(v.string(), v.null())),
};

type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
/** Keys too: an extra optional field alone leaves both types assignable. */
type Same<A, B> = Mutual<A, B> extends true ? Mutual<keyof A, keyof B> : false;
type Assert<T extends true> = T;

export type ValidatorsMatchCore = [
	Assert<Same<Infer<typeof latLng>, LatLng>>,
	Assert<Same<Infer<typeof unitPreference>, Units>>,
	Assert<Same<Infer<typeof roundFormat>, RoundFormat>>,
	Assert<Same<Infer<typeof formatOptions>, FormatOptions>>,
	Assert<Same<Infer<typeof roundTeam>, RoundTeam>>,
	Assert<
		Same<
			Infer<ReturnType<typeof v.object<typeof holeScoreFields>>>,
			Omit<HoleScore, "holeIndex" | "playerIndex">
		>
	>,
	Assert<
		Same<
			Infer<ReturnType<typeof v.object<typeof scoreUpdateFields>>>,
			ScoreUpdate
		>
	>,
];

/** Live scoring (APP-1731), as `@fairway/core/competition` types them. */
export const competitionFormat = v.union(
	v.literal("stableford"),
	v.literal("stroke"),
);
export const competitionScoring = v.union(v.literal("net"), v.literal("gross"));
/** Strokes, "nr" (picked up) or null (not played). */
export const holeResult = v.union(v.number(), v.literal("nr"), v.null());
