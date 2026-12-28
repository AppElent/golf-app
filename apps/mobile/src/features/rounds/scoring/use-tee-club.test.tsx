import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { type OutboxApi, OutboxContext } from "../outbox/outbox-context";
import type { OutboxEntry } from "../outbox/outbox-model";
import type { ActiveRound } from "../use-active-round";
import { useTeeClub } from "./use-tee-club";

let mockShots: unknown[] = [];
let mockHistory: unknown[] = [];
jest.mock("../../../convex/query-cache", () => {
	const { getFunctionName } = jest.requireActual("convex/server");
	return {
		useLiveQuery: (query: never) => {
			const name = getFunctionName(query);
			if (name === "shots:forRound") return mockShots;
			if (name === "rounds:teeClubs") return mockHistory;
			return [];
		},
	};
});

const roundId = "r1" as ActiveRound["round"]["_id"];
const active = {
	round: { _id: roundId, userId: "u1", startedAt: 1 },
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
