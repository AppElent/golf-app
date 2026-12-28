/** One write path: live with signal, queued without (APP-1244). */
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import type { Id } from "../../../convex/api";
import { addBeforeFinish } from "./before-finish";
import { type OutboxApi, OutboxContext } from "./outbox-context";
import { HANDOFF_MS, useRoundWrites } from "./use-round-writes";

const mockSaveHole = jest.fn(
	async (_args: unknown): Promise<unknown> => ({ conflicts: [] }),
);
const mockFinish = jest.fn(async (_args: unknown): Promise<unknown> => ({}));
const mockMarkQueued = jest.fn(
	async (_args: unknown): Promise<unknown> => ({ shotId: "s1" }),
);
jest.mock("convex/react", () => ({
	useMutation: (mutation: never) => {
		const { getFunctionName } =
			jest.requireActual<typeof import("convex/server")>("convex/server");
		const name = getFunctionName(mutation);
		if (name === "rounds:saveHole") return mockSaveHole;
		if (name === "rounds:finish") return mockFinish;
		if (name === "shots:markQueued") return mockMarkQueued;
		return jest.fn();
	},
}));

const round = { _id: "r1" as Id<"rounds"> };
const args = {
	holeIndex: 0,
	scores: [{ playerIndex: 0, strokes: 4, revision: 2 }],
};

function setup(queueing: boolean) {
	const outbox = {
		account: "u1",
		entries: [],
		connected: !queueing,
		queueing,
		sending: false,
		synced: false,
		justSettled: null,
		admit: jest.fn(
			(entry: { id?: string }): { live: boolean; id: string | null } => ({
				live: !queueing,
				id: entry.id ?? (queueing ? "q1" : "uuid-1"),
			}),
		),
		release: jest.fn(),
		pickClub: jest.fn((): "pending" | string | null => "pending"),
		settle: jest.fn(() => true),
		tellConflicts: jest.fn(),
	} satisfies OutboxApi;
	const wrapper = ({ children }: { children: ReactNode }) => (
		<OutboxContext.Provider value={outbox}>{children}</OutboxContext.Provider>
	);
	return { outbox, wrapper };
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.useRealTimers();
});

it("queues a hole save without signal, with the revision it read", async () => {
	const { outbox, wrapper } = setup(true);
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await expect(result.current.saveHole(round, args)).resolves.toEqual({
		queued: true,
	});
	expect(mockSaveHole).not.toHaveBeenCalled();
	expect(outbox.admit).toHaveBeenCalledWith({
		kind: "saveHole",
		roundId: "r1",
		args,
	});
});

it("saves live with signal and the revision, its place held in the outbox", async () => {
	const { outbox, wrapper } = setup(false);
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await expect(result.current.saveHole(round, args)).resolves.toEqual({
		queued: false,
	});
	expect(outbox.admit).toHaveBeenCalledWith({
		kind: "saveHole",
		roundId: "r1",
		args,
	});
	expect(mockSaveHole).toHaveBeenCalledWith({
		roundId: "r1",
		...args,
		operationId: "phone:uuid-1",
	});
	expect(outbox.settle).toHaveBeenCalledWith("uuid-1", { conflicts: [] });
});

it("tells a conflict a live save gets, as the replay does", async () => {
	const conflict = { conflicts: [{ holeIndex: 0, playerIndex: 0 }] };
	mockSaveHole.mockResolvedValueOnce(conflict);
	const { outbox, wrapper } = setup(false);
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await result.current.saveHole(round, args);
	expect(outbox.settle).toHaveBeenCalledWith("uuid-1", conflict);
});

it("hands a live save with no answer to the outbox under the same id", async () => {
	jest.useFakeTimers();
	let settle: (value: unknown) => void = () => {};
	mockSaveHole.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				settle = resolve;
			}),
	);
	const { outbox, wrapper } = setup(false);
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	let outcome: unknown;
	const pending = result.current.saveHole(round, args).then((value) => {
		outcome = value;
	});
	await act(async () => {
		jest.advanceTimersByTime(HANDOFF_MS);
		await pending;
	});
	expect(outcome).toEqual({ queued: true });
	// Its place was taken before it was sent; now the hold goes.
	expect(outbox.release).toHaveBeenCalledWith("uuid-1");
	expect(outbox.settle).not.toHaveBeenCalled();
	// The live request lands after all: its answer settles the entry.
	await act(async () => {
		settle({ conflicts: [] });
	});
	expect(outbox.settle).toHaveBeenCalledWith("uuid-1", { conflicts: [] });
});

it("sends a Watch entry under the Watch's own id", async () => {
	const { outbox, wrapper } = setup(true);
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await result.current.saveHole(round, args, { id: "watch-1" });
	expect(outbox.admit).toHaveBeenCalledWith(
		expect.objectContaining({ id: "watch-1" }),
	);
});

it("queues a Watch entry asked to queue, never live (APP-2160)", async () => {
	const { outbox, wrapper } = setup(false);
	outbox.admit.mockImplementation((entry: { id?: string }) => ({
		live: false,
		id: entry.id ?? "q1",
	}));
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await expect(
		result.current.saveHole(round, args, { id: "watch-1", queue: true }),
	).resolves.toEqual({ queued: true });
	expect(outbox.admit).toHaveBeenCalledWith(
		expect.objectContaining({ id: "watch-1" }),
		{ queue: true },
	);
	expect(mockSaveHole).not.toHaveBeenCalled();
});

it("admits a finish only after the Watch's waiting entries (APP-2160)", async () => {
	const { outbox, wrapper } = setup(true);
	const order: string[] = [];
	let release: () => void = () => {};
	const remove = addBeforeFinish(async (roundId) => {
		order.push(`gate:${roundId}`);
		await new Promise<void>((resolve) => (release = resolve));
		order.push("watch entry queued");
	});
	outbox.admit.mockImplementation((entry: { id?: string; kind?: string }) => {
		order.push(`admit:${entry.kind}`);
		return { live: false, id: entry.id ?? "q1" };
	});
	try {
		const { result } = await renderHook(() => useRoundWrites(), { wrapper });
		const finishing = result.current.finish(round);
		await act(async () => {});
		expect(order).toEqual(["gate:r1"]);
		release();
		await expect(finishing).resolves.toEqual({ queued: true });
		expect(order).toEqual(["gate:r1", "watch entry queued", "admit:finish"]);
	} finally {
		remove();
	}
});

it("admits no finish when a Watch entry could not go ahead of it (APP-2160)", async () => {
	const { outbox, wrapper } = setup(true);
	const remove = addBeforeFinish(async () => {
		throw new Error("Watch entry not queued.");
	});
	try {
		const { result } = await renderHook(() => useRoundWrites(), { wrapper });
		await expect(result.current.finish(round)).rejects.toThrow(
			"Watch entry not queued.",
		);
		expect(outbox.admit).not.toHaveBeenCalled();
		expect(mockFinish).not.toHaveBeenCalled();
	} finally {
		remove();
	}
});

it("refuses to answer for a write the outbox did not keep", async () => {
	const { outbox, wrapper } = setup(true);
	outbox.admit.mockReturnValueOnce({ live: false, id: null });
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await expect(result.current.setCurrentHole(round, 3)).rejects.toThrow(
		"Outbox not kept.",
	);
});

it("says a live save failed when the round finished meanwhile", async () => {
	mockSaveHole.mockResolvedValueOnce({ conflicts: [], refused: "finished" });
	const { outbox, wrapper } = setup(false);
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await expect(result.current.saveHole(round, args)).rejects.toThrow(
		"Round is not active.",
	);
	// Its held place goes without a second notice.
	expect(outbox.settle).toHaveBeenCalledWith("uuid-1", {});
});

it("always writes a simulated round live", async () => {
	const { outbox, wrapper } = setup(true);
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await expect(
		result.current.finish({ ...round, simulated: true }),
	).resolves.toEqual({ queued: false });
	expect(mockFinish).toHaveBeenCalledWith({ roundId: "r1" });
	expect(outbox.admit).not.toHaveBeenCalled();
});

it("marks live under an operation id, with the shot's id back", async () => {
	const { outbox, wrapper } = setup(false);
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	const shot = { holeIndex: 0, position: { lat: 52, lng: 5 } };
	await expect(result.current.mark(round, shot)).resolves.toEqual({
		queued: false,
		shotId: "s1",
	});
	expect(mockMarkQueued).toHaveBeenCalledWith(
		expect.objectContaining({ ...shot, operationId: "phone:uuid-1" }),
	);
	expect(outbox.admit).toHaveBeenCalledWith(
		expect.objectContaining({ kind: "mark" }),
	);
});

it("hands a finish with no answer to the outbox, like a hole save", async () => {
	jest.useFakeTimers();
	mockFinish.mockImplementationOnce(() => new Promise(() => {}));
	const { outbox, wrapper } = setup(false);
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	let outcome: unknown;
	const pending = result.current.finish(round).then((value) => {
		outcome = value;
	});
	await act(async () => {
		jest.advanceTimersByTime(HANDOFF_MS);
		await pending;
	});
	expect(outcome).toEqual({ queued: true });
	expect(mockFinish).toHaveBeenCalledWith({
		roundId: "r1",
		operationId: "phone:uuid-1",
	});
	expect(outbox.release).toHaveBeenCalledWith("uuid-1");
});

it("queues a write admitted behind one that waits, though it once looked live", async () => {
	// The confirm opened with signal and an empty outbox; at admission a Watch
	// save waits: the finish goes behind it, never live past it.
	const { outbox, wrapper } = setup(false);
	outbox.admit.mockReturnValueOnce({ live: false, id: "f1" });
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await expect(result.current.finish(round)).resolves.toEqual({
		queued: true,
	});
	expect(mockFinish).not.toHaveBeenCalled();
});

it("writes plainly live when the disk refuses a live write's hold", async () => {
	const { outbox, wrapper } = setup(false);
	outbox.admit.mockReturnValueOnce({ live: true, id: null });
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await expect(result.current.finish(round)).resolves.toEqual({
		queued: false,
	});
	expect(mockFinish).toHaveBeenCalledWith({ roundId: "r1" });
});

it("keeps a hole save's read revision when the disk refuses its hold, and tells a conflict (APP-2146)", async () => {
	const { outbox, wrapper } = setup(false);
	outbox.admit.mockReturnValueOnce({ live: true, id: null });
	mockSaveHole.mockResolvedValueOnce({
		conflicts: [{ holeIndex: 0, playerIndex: 0 }],
	});
	const read = {
		holeIndex: 0,
		scores: [
			{ playerIndex: 0, strokes: 5, revision: 2, readOperationId: "phone:q1" },
		],
	};
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await expect(result.current.saveHole(round, read)).resolves.toEqual({
		queued: false,
	});
	// Still only over what the sheet read: a stale draft never overwrites.
	expect(mockSaveHole).toHaveBeenCalledWith({ roundId: "r1", ...read });
	expect(outbox.tellConflicts).toHaveBeenCalledWith("r1", [
		{ holeIndex: 0, playerIndex: 0 },
	]);
});
