/**
 * The round being played through a lapse of Convex auth with the socket up
 * (APP-2146): Convex then answers as no one, and that `null` must not read
 * as "no round in progress".
 */
import { renderHook } from "@testing-library/react-native";
import { type FunctionReference, getFunctionName } from "convex/server";
import type { ReactNode } from "react";
import { useLiveQuery, useQuery } from "../../convex/query-cache";
import { SimulationModeContext } from "../simulation/mode/use-simulation-mode";
import { type OutboxApi, OutboxContext } from "./outbox/outbox-context";
import type { OutboxEntry } from "./outbox/outbox-model";
import {
	type ActiveRound,
	useActiveRound,
	useDisplayedActiveRound,
} from "./use-active-round";

let mockAuthenticated = true;
// A new account per test: what is held outlasts a mount.
let mockUser = 0;
jest.mock("@clerk/expo", () => ({
	useAuth: () => ({ sessionId: `sess_${mockUser}` }),
}));
jest.mock("convex/react", () => ({
	useConvexAuth: () => ({ isAuthenticated: mockAuthenticated }),
}));
jest.mock("../../convex/query-cache", () => ({
	useLiveQuery: jest.fn(),
	useQuery: jest.fn(),
}));

const round = {
	round: { _id: "r1", currentHoleIndex: 3 },
	holes: [{ par: 4 }],
	scores: [],
} as unknown as ActiveRound;

let real: ActiveRound | null = round;
let simulated: ActiveRound | null = null;
jest
	.mocked(useLiveQuery)
	.mockImplementation(((query: unknown, args: unknown) =>
		args === "skip"
			? undefined
			: getFunctionName(query as FunctionReference<"query">) ===
					"rounds:activeSimulation"
				? simulated
				: real) as typeof useLiveQuery);

const setSimulating = jest.fn();
let simulating = false;
let entries: OutboxEntry[] = [];

const wrapper = ({ children }: { children: ReactNode }) => (
	<SimulationModeContext.Provider value={{ simulating, setSimulating }}>
		<OutboxContext.Provider value={{ entries } as unknown as OutboxApi}>
			{children}
		</OutboxContext.Provider>
	</SimulationModeContext.Provider>
);

beforeEach(() => {
	mockUser += 1;
	mockAuthenticated = true;
	real = round;
	simulated = null;
	simulating = false;
	entries = [];
	setSimulating.mockClear();
});

it("keeps the round while Convex, signed out by a lapse, answers null", async () => {
	const { result, rerender } = await renderHook(() => useActiveRound(), {
		wrapper,
	});
	expect(result.current?.round._id).toBe("r1");
	mockAuthenticated = false;
	real = null;
	await rerender({});
	expect(result.current?.round._id).toBe("r1");
	// Signed in again: Convex's answer counts once more.
	mockAuthenticated = true;
	await rerender({});
	expect(result.current).toBeNull();
});

it("ends the round held through the lapse once its finish is queued", async () => {
	const { result, rerender } = await renderHook(() => useActiveRound(), {
		wrapper,
	});
	mockAuthenticated = false;
	real = null;
	entries = [
		{ id: "f", at: 1, roundId: "r1", kind: "finish", args: {} } as OutboxEntry,
	];
	await rerender({});
	expect(result.current).toBeNull();
});

it("stays finished when the round was finished before the lapse", async () => {
	real = null;
	const { result, rerender } = await renderHook(() => useActiveRound(), {
		wrapper,
	});
	mockAuthenticated = false;
	await rerender({});
	expect(result.current).toBeNull();
});

it("does not end a simulation because a lapse answers null", async () => {
	simulating = true;
	simulated = round;
	const { result, rerender } = await renderHook(() => useActiveRound(), {
		wrapper,
	});
	mockAuthenticated = false;
	simulated = null;
	await rerender({});
	expect(result.current?.round._id).toBe("r1");
	expect(setSimulating).not.toHaveBeenCalled();
});

it("keeps the round when the screens mount again during the lapse", async () => {
	const first = await renderHook(() => useActiveRound(), { wrapper });
	expect(first.result.current?.round._id).toBe("r1");
	// The session gate unmounts the screens through the connected lapse...
	await first.unmount();
	mockAuthenticated = false;
	real = null;
	// ...and mounts them again on the next disconnect, still not signed in.
	const again = await renderHook(() => useActiveRound(), { wrapper });
	expect(again.result.current?.round._id).toBe("r1");
});

it("never holds a display copy for the live screens", async () => {
	// The play screen's display read a stale copy from disk...
	jest.mocked(useQuery).mockReturnValue(round);
	real = null;
	await renderHook(() => useDisplayedActiveRound(), { wrapper });
	// ...then a lapse: the live screens see Convex's own answer.
	mockAuthenticated = false;
	const live = await renderHook(() => useActiveRound(), { wrapper });
	expect(live.result.current).toBeNull();
});

it("holds nothing for another session", async () => {
	const first = await renderHook(() => useActiveRound(), { wrapper });
	expect(first.result.current?.round._id).toBe("r1");
	await first.unmount();
	mockUser += 1;
	mockAuthenticated = false;
	real = null;
	const other = await renderHook(() => useActiveRound(), { wrapper });
	expect(other.result.current).toBeNull();
});
