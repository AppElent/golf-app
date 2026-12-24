/** The rules for sending the outbox (APP-1244). */
import { MAX_SERVER_FAILURES } from "../../watch/round/watch-entry-runner";
import type { OutboxEntry } from "./outbox-model";
import {
	type ReplayDeps,
	replayOutbox,
	type SendResult,
} from "./outbox-replay";

const save = (id: string): OutboxEntry => ({
	id,
	at: 1,
	roundId: "r1" as OutboxEntry["roundId"],
	kind: "saveHole",
	args: { holeIndex: 0, scores: [{ playerIndex: 0, strokes: 4 }] },
});
const finish = (id: string): OutboxEntry => ({
	...save(id),
	kind: "finish",
	args: {},
});

function setup(
	initial: OutboxEntry[],
	send: (entry: OutboxEntry) => Promise<SendResult>,
) {
	let list = [...initial];
	const deps = {
		entries: () => list,
		send: jest.fn(send),
		remove: jest.fn((id: string) => {
			list = list.filter((e) => e.id !== id);
		}),
		onConflict: jest.fn(),
		onRefused: jest.fn(),
		onRejected: jest.fn(),
		failures: new Map<string, number>(),
	} satisfies ReplayDeps;
	return { deps, left: () => list.map((e) => e.id) };
}

const convexError = () =>
	Object.assign(new Error("refused"), { name: "ConvexError" });

it("sends oldest first and drains", async () => {
	const { deps, left } = setup([save("a"), save("b")], async () => ({}));
	await expect(replayOutbox(deps)).resolves.toBe("drained");
	expect(deps.send.mock.calls.map(([e]) => e.id)).toEqual(["a", "b"]);
	expect(left()).toEqual([]);
});

it("tells which hole kept the server's value", async () => {
	const conflicts = [{ holeIndex: 0, playerIndex: 0 }];
	const { deps } = setup([save("a")], async () => ({ conflicts }));
	await replayOutbox(deps);
	expect(deps.onConflict).toHaveBeenCalledWith(save("a"), conflicts);
});

it("tells a write for a round gone or finished elsewhere", async () => {
	const { deps } = setup([save("a")], async () => ({ refused: "gone" }));
	await replayOutbox(deps);
	expect(deps.onRefused).toHaveBeenCalledWith(save("a"), "gone");
});

it("says nothing when a queued finish finds the round finished", async () => {
	const { deps, left } = setup([finish("f")], async () => ({
		refused: "finished",
	}));
	await replayOutbox(deps);
	expect(deps.onRefused).not.toHaveBeenCalled();
	expect(left()).toEqual([]);
});

it("drops a write the server refuses every time and goes on", async () => {
	const { deps, left } = setup([save("a"), save("b")], async (e) => {
		if (e.id === "a") throw convexError();
		return {};
	});
	await expect(replayOutbox(deps)).resolves.toBe("drained");
	expect(deps.onRejected).toHaveBeenCalledTimes(1);
	expect(left()).toEqual([]);
});

it("stops and keeps the write when the connection drops", async () => {
	const { deps, left } = setup([save("a"), save("b")], async () => {
		throw new Error("Connection lost while action was in flight");
	});
	await expect(replayOutbox(deps)).resolves.toBe("stopped");
	expect(left()).toEqual(["a", "b"]);
	expect(deps.onRejected).not.toHaveBeenCalled();
});

it("drops a write after repeated server faults", async () => {
	const { deps, left } = setup([save("a")], async () => {
		throw new Error("[CONVEX M(rounds:saveHole)] Server Error");
	});
	for (let i = 1; i < MAX_SERVER_FAILURES; i++) {
		await expect(replayOutbox(deps)).resolves.toBe("stopped");
	}
	expect(left()).toEqual(["a"]);
	await expect(replayOutbox(deps)).resolves.toBe("drained");
	expect(deps.onRejected).toHaveBeenCalledTimes(1);
});
