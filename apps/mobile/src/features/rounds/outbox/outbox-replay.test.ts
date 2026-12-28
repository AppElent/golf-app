/** The rules for sending the outbox (APP-1244). */
import { MAX_SERVER_FAILURES } from "../../watch/round/watch-entry-runner";
import type { OutboxEntry } from "./outbox-model";
import {
	type ReplayDeps,
	replayOutbox,
	type SendResult,
} from "./outbox-replay";

const save = (id: string): Extract<OutboxEntry, { kind: "saveHole" }> => ({
	id,
	at: 1,
	roundId: "r1" as OutboxEntry["roundId"],
	kind: "saveHole",
	args: { holeIndex: 0, scores: [{ playerIndex: 0, strokes: 4 }] },
});
const finish = (id: string): OutboxEntry => ({
	id,
	at: 1,
	roundId: "r1" as OutboxEntry["roundId"],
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
		settle: jest.fn(
			(id: string, changes?: ReadonlyMap<string, OutboxEntry | null>) => {
				const had = list.some((e) => e.id === id);
				if (!had) return false;
				list = list.flatMap((e) => {
					if (e.id === id) return [];
					if (!changes?.has(e.id)) return [e];
					const next = changes.get(e.id);
					return next ? [next] : [];
				});
				return true;
			},
		),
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

it("drops a later queued correction of a row that kept the server's value", async () => {
	// The phone read revision 2, queued a score, then corrected it against
	// the predicted revision 3; another device wrote revision 3 first.
	const first = save("a");
	const correction: OutboxEntry = {
		...save("b"),
		args: {
			holeIndex: 0,
			scores: [
				{
					playerIndex: 0,
					strokes: 3,
					revision: 3,
					readOperationId: "phone:a",
				},
				{ playerIndex: 1, strokes: 5, revision: 1 },
			],
			advanceTo: 1,
		},
	};
	const later: OutboxEntry = {
		...save("c"),
		args: {
			holeIndex: 0,
			scores: [
				{ playerIndex: 0, strokes: 2, revision: 4, readOperationId: "phone:b" },
			],
		},
	};
	const sent: OutboxEntry[] = [];
	const { deps, left } = setup([first, correction, later], async (entry) => {
		sent.push(entry);
		return entry.id === "a"
			? { conflicts: [{ holeIndex: 0, playerIndex: 0 }] }
			: {};
	});
	expect(await replayOutbox(deps)).toBe("drained");
	expect(left()).toEqual([]);
	// Player 1's score in the correction still went; player 0's did not.
	expect(sent.map((e) => e.id)).toEqual(["a", "b"]);
	expect(sent[1]).toMatchObject({
		kind: "saveHole",
		args: { scores: [{ playerIndex: 1, strokes: 5 }] },
	});
	expect(deps.onConflict).toHaveBeenCalledTimes(1);
});

it("still sends a later Watch save of that row: it read no revision", async () => {
	const sent: OutboxEntry[] = [];
	const { deps } = setup([save("a"), save("watch-1")], async (entry) => {
		sent.push(entry);
		return entry.id === "a"
			? { conflicts: [{ holeIndex: 0, playerIndex: 0 }] }
			: {};
	});
	await replayOutbox(deps);
	expect(sent.map((e) => e.id)).toEqual(["a", "watch-1"]);
});

it("drops only the saves that read the refused write, and saves that read those (APP-2160)", async () => {
	const based = (
		id: string,
		readOperationId: string,
		strokes: number,
	): OutboxEntry => ({
		...save(id),
		args: {
			holeIndex: 0,
			scores: [{ playerIndex: 0, strokes, revision: 3, readOperationId }],
		},
	});
	// "b" read the refused Watch save, "c" read "b"; "d" read the stored row
	// while the Watch save was still on its way, "e" a stored row with no
	// write id: the server checks those.
	const entries = [
		save("watch-1"),
		based("b", "phone:watch-1", 5),
		based("c", "phone:b", 6),
		based("d", "phone:p9", 7),
		{
			...save("e"),
			args: {
				holeIndex: 0,
				scores: [{ playerIndex: 0, strokes: 8, revision: 3 }],
			},
		},
	];
	const sent: OutboxEntry[] = [];
	const { deps, left } = setup(entries, async (entry) => {
		sent.push(entry);
		return entry.id === "watch-1"
			? { conflicts: [{ holeIndex: 0, playerIndex: 0 }] }
			: {};
	});
	expect(await replayOutbox(deps)).toBe("drained");
	expect(left()).toEqual([]);
	expect(sent.map((e) => e.id)).toEqual(["watch-1", "d", "e"]);
});

it("keeps only the hole move of a correction left with no score", async () => {
	const correction: OutboxEntry = {
		...save("b"),
		args: {
			holeIndex: 0,
			scores: [
				{ playerIndex: 0, strokes: 3, revision: 3, readOperationId: "phone:a" },
			],
			advanceTo: 1,
		},
	};
	const sent: OutboxEntry[] = [];
	const { deps } = setup([save("a"), correction], async (entry) => {
		sent.push(entry);
		return entry.id === "a"
			? { conflicts: [{ holeIndex: 0, playerIndex: 0 }] }
			: {};
	});
	await replayOutbox(deps);
	expect(sent[1]).toEqual({
		id: "b",
		at: 1,
		roundId: "r1",
		kind: "setCurrentHole",
		args: { holeIndex: 1 },
	});
});

it("waits behind a held entry, keeping the order", async () => {
	const { deps, left } = setup(
		[{ ...save("a"), held: true }, save("b")],
		async () => ({}),
	);
	expect(await replayOutbox(deps)).toBe("held");
	expect(deps.send).not.toHaveBeenCalled();
	expect(left()).toEqual(["a", "b"]);
});

it("says nothing about an entry its live request settled meanwhile", async () => {
	const { deps } = setup([save("a")], async () => {
		deps.settle("a");
		return { conflicts: [{ holeIndex: 0, playerIndex: 0 }] };
	});
	expect(await replayOutbox(deps)).toBe("drained");
	expect(deps.onConflict).not.toHaveBeenCalled();
});
