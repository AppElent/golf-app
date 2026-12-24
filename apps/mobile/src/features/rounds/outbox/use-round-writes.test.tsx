/** One write path: live with signal, queued without (APP-1244). */
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import type { Id } from "../../../convex/api";
import { type OutboxApi, OutboxContext } from "./outbox-context";
import { HANDOFF_MS, useRoundWrites } from "./use-round-writes";

const mockSaveHole = jest.fn(
	async (_args: unknown): Promise<unknown> => ({ conflicts: [] }),
);
const mockFinish = jest.fn(async (_args: unknown): Promise<unknown> => ({}));
jest.mock("convex/react", () => ({
	useMutation: (mutation: never) => {
		const { getFunctionName } =
			jest.requireActual<typeof import("convex/server")>("convex/server");
		const name = getFunctionName(mutation);
		if (name === "rounds:saveHole") return mockSaveHole;
		if (name === "rounds:finish") return mockFinish;
		return jest.fn();
	},
}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid-1" }));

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
		enqueue: jest.fn((entry: { id?: string }) => entry.id ?? "q1"),
		update: jest.fn(),
		remove: jest.fn(),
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
	expect(outbox.enqueue).toHaveBeenCalledWith({
		kind: "saveHole",
		roundId: "r1",
		args,
	});
});

it("saves live with signal, without the revision", async () => {
	const { outbox, wrapper } = setup(false);
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await expect(result.current.saveHole(round, args)).resolves.toEqual({
		queued: false,
	});
	expect(mockSaveHole).toHaveBeenCalledWith({
		roundId: "r1",
		holeIndex: 0,
		scores: [{ playerIndex: 0, strokes: 4 }],
		operationId: "phone:uuid-1",
	});
	expect(outbox.enqueue).not.toHaveBeenCalled();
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
	expect(outbox.enqueue).toHaveBeenCalledWith(
		expect.objectContaining({ id: "uuid-1", kind: "saveHole" }),
	);
	// The live request lands after all: the queued copy goes.
	await act(async () => {
		settle({ conflicts: [] });
	});
	expect(outbox.remove).toHaveBeenCalledWith("uuid-1");
});

it("says a live save failed when the round finished meanwhile", async () => {
	mockSaveHole.mockResolvedValueOnce({ conflicts: [], refused: "finished" });
	const { wrapper } = setup(false);
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await expect(result.current.saveHole(round, args)).rejects.toThrow(
		"Round is not active.",
	);
});

it("always writes a simulated round live", async () => {
	const { outbox, wrapper } = setup(true);
	const { result } = await renderHook(() => useRoundWrites(), { wrapper });
	await expect(
		result.current.finish({ ...round, simulated: true }),
	).resolves.toEqual({ queued: false });
	expect(mockFinish).toHaveBeenCalledWith({ roundId: "r1" });
	expect(outbox.enqueue).not.toHaveBeenCalled();
});
