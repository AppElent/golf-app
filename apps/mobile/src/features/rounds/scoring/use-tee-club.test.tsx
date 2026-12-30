import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { type OutboxApi, OutboxContext } from "../outbox/outbox-context";
import type { OutboxEntry } from "../outbox/outbox-model";
import type { ActiveRound } from "../use-active-round";
import { useTeeClub } from "./use-tee-club";

let mockShots: unknown[] = [];
let mockHistory: unknown[] = [];
let mockClubs: unknown[] = [];
let mockCourse: unknown;
jest.mock("../../../convex/query-cache", () => {
	const { getFunctionName } = jest.requireActual("convex/server");
	return {
		useLiveQuery: (query: never) => {
			const name = getFunctionName(query);
			if (name === "shots:forRound") return mockShots;
			if (name === "rounds:teeClubs") return mockHistory;
			if (name === "clubs:list") return mockClubs;
			if (name === "courses:get") return mockCourse;
			return [];
		},
	};
});

const roundId = "r1" as ActiveRound["round"]["_id"];
const active = {
	round: {
		_id: roundId,
		userId: "u1",
		startedAt: 1,
		holeRefs: ["h1"],
		courseId: "c1",
	},
	tee: { marker: "yellow" },
	holes: [{ par: 4 }],
	scores: [],
} as unknown as ActiveRound;

const withEntries =
	(entries: OutboxEntry[]) =>
	({ children }: { children: ReactNode }) => (
		<OutboxContext.Provider value={{ entries } as unknown as OutboxApi}>
			{children}
		</OutboxContext.Provider>
	);

beforeEach(() => {
	mockShots = [];
	mockClubs = [];
	// A scorecard course: no tees known, so the earliest mark counts.
	mockCourse = { geometry: [] };
	mockHistory = [{ club: "3w", at: 5, roundId: "old" }];
});

it("starts on the club of a mark still queued on this phone (APP-1320)", async () => {
	const mark = {
		id: "q1",
		at: 9,
		roundId,
		kind: "mark",
		args: { holeIndex: 0, position: { lat: 52, lng: 5 }, markedAt: 9 },
		club: "5w",
	} as unknown as OutboxEntry;
	const { result } = await renderHook(() => useTeeClub(active, 0), {
		wrapper: withEntries([mark]),
	});
	expect(result.current.startingClub).toBe("5w");
});

it("starts on the earliest mark, stored or queued", async () => {
	mockShots = [
		{ _id: "s1", userId: "u1", holeIndex: 0, club: "7i", markedAt: 25 },
	];
	const mark = {
		id: "q1",
		at: 10,
		roundId,
		kind: "mark",
		args: { holeIndex: 0, position: { lat: 52, lng: 5 }, markedAt: 10 },
		club: "Driver",
	} as unknown as OutboxEntry;
	const { result } = await renderHook(() => useTeeClub(active, 0), {
		wrapper: withEntries([mark]),
	});
	expect(result.current.startingClub).toBe("Driver");
});

it("skips another player's stored mark and falls back to the usual club", async () => {
	mockShots = [{ _id: "s1", userId: "u2", holeIndex: 0, club: "7i" }];
	const { result } = await renderHook(() => useTeeClub(active, 0), {
		wrapper: withEntries([]),
	});
	expect(result.current.startingClub).toBe("3w");
});

// A tee at 52,5 and a mark 250 m up the hole.
const tee = { lat: 52, lng: 5 };
const approach = { lat: 52 + 250 / 111_200, lng: 5 };
const withTee = {
	geometry: [
		{
			ref: "h1",
			teeBoxes: [{ position: tee, colors: ["yellow"] }],
			tees: [],
			greens: [],
			fairways: [],
			bunkers: [],
			water: [],
		},
	],
};

it("ignores an approach marked alone on a hole with known tees (APP-2262)", async () => {
	mockCourse = withTee;
	mockShots = [
		{
			_id: "s1",
			userId: "u1",
			holeIndex: 0,
			club: "7i",
			markedAt: 5,
			position: approach,
		},
	];
	const { result } = await renderHook(() => useTeeClub(active, 0), {
		wrapper: withEntries([]),
	});
	expect(result.current.startingClub).toBe("3w");
});

it("starts on a mark made at the tee", async () => {
	mockCourse = withTee;
	mockShots = [
		{
			_id: "s1",
			userId: "u1",
			holeIndex: 0,
			club: "5w",
			markedAt: 5,
			position: tee,
		},
		{
			_id: "s2",
			userId: "u1",
			holeIndex: 0,
			club: "7i",
			markedAt: 2,
			position: approach,
		},
	];
	const { result } = await renderHook(() => useTeeClub(active, 0), {
		wrapper: withEntries([]),
	});
	expect(result.current.startingClub).toBe("5w");
});

it.each([
	["course", () => (mockCourse = undefined)],
	["bag", () => (mockClubs = undefined as never)],
	["tee club history", () => (mockHistory = undefined as never)],
	["marks", () => (mockShots = undefined as never)],
])(
	"has no starting club while the %s is loading (APP-2262)",
	async (_, unload) => {
		mockShots = [
			{
				_id: "s1",
				userId: "u1",
				holeIndex: 0,
				club: "7i",
				markedAt: 5,
				position: approach,
			},
		];
		unload();
		const { result } = await renderHook(() => useTeeClub(active, 0), {
			wrapper: withEntries([]),
		});
		expect(result.current.startingClub).toBeUndefined();
	},
);

it("falls back to the golfer's longest club, not a default Driver", async () => {
	mockHistory = [];
	// A small bag: the picker fills in default clubs, Driver among them.
	mockClubs = [
		{ _id: "c1", name: "1W", carryMeters: 200 },
		{ _id: "c2", name: "7i", carryMeters: 140 },
	];
	const { result } = await renderHook(() => useTeeClub(active, 0), {
		wrapper: withEntries([]),
	});
	expect(result.current.bag.map((club) => club.name)).toContain("Driver");
	expect(result.current.startingClub).toBe("1W");
});

it("falls back to Driver without any club of the golfer's", async () => {
	mockHistory = [];
	const { result } = await renderHook(() => useTeeClub(active, 0), {
		wrapper: withEntries([]),
	});
	expect(result.current.startingClub).toBe("Driver");
});

it("waits for the stored marks even with a mark queued (APP-2262)", async () => {
	mockShots = undefined as never;
	const queued = {
		id: "q1",
		at: 9,
		roundId,
		kind: "mark",
		args: { holeIndex: 0, position: { lat: 52, lng: 5 }, markedAt: 9 },
		club: "5w",
	} as unknown as OutboxEntry;
	const { result, rerender } = await renderHook(() => useTeeClub(active, 0), {
		wrapper: withEntries([queued]),
	});
	expect(result.current.startingClub).toBeUndefined();
	// An earlier stored tee mark arrives: it is the tee shot.
	mockShots = [
		{
			_id: "s1",
			userId: "u1",
			holeIndex: 0,
			club: "3w",
			markedAt: 2,
			position: { lat: 52, lng: 5 },
		},
	];
	await rerender({});
	expect(result.current.startingClub).toBe("3w");
});
