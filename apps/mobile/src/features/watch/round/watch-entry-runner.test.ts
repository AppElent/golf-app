import {
	classifyFailure,
	createWatchEntryRunner,
	MAX_SERVER_FAILURES,
} from "./watch-entry-runner";

const active = {
	round: { _id: "r1", holeRefs: ["1", "2", "3"] },
	holes: [{ par: 4 }, { par: 3 }, { par: 5 }],
};
const score = {
	id: "e1",
	kind: "score",
	roundId: "r1",
	holeIndex: 0,
	strokes: 5,
};

const serverError =
	"[CONVEX M(rounds:saveHole)] [Request ID: abc] Server Error\nUncaught Error: boom";

function setup(save: () => Promise<unknown>) {
	const state = { active: active as typeof active | null, simulating: false };
	const saveHole = jest.fn(save);
	const reportRejected = jest.fn();
	let rev = 100;
	const answer = createWatchEntryRunner({
		active: () => state.active,
		simulating: () => state.simulating,
		saveHole,
		setCurrentHole: jest.fn(async () => null),
		reportRejected,
		rev: () => ++rev,
	});
	const handle = async (message: Record<string, unknown>) =>
		(await answer(message)).result;
	return { state, saveHole, reportRejected, handle, answer };
}

describe("createWatchEntryRunner", () => {
	it("saves an entry once while its mutation hangs, however often it is resent", async () => {
		let settle: () => void = () => {};
		const { saveHole, handle } = setup(
			() => new Promise<void>((resolve) => (settle = resolve)),
		);
		const first = handle(score);
		expect(await handle(score)).toBe("retry");
		expect(await handle(score)).toBe("retry");
		expect(saveHole).toHaveBeenCalledTimes(1);
		settle();
		expect(await first).toBe("saved");
		// The watch gave up on the first reply: its next resend learns it.
		expect(await handle(score)).toBe("saved");
		// That answer can be lost as well: it is given again, never saved twice.
		expect(await handle(score)).toBe("saved");
		expect(saveHole).toHaveBeenCalledTimes(1);
	});

	it("answers a save with the revision taken once it resolved, on every resend", async () => {
		let settle: () => void = () => {};
		const { answer } = setup(
			() => new Promise<void>((resolve) => (settle = resolve)),
		);
		const first = answer(score);
		// Still running: no revision yet.
		expect(await answer(score)).toEqual({ result: "retry" });
		settle();
		expect(await first).toEqual({ result: "saved", rev: 101 });
		// A resend learns the revision of the save, not a later one: contexts
		// read since then already show it.
		expect(await answer(score)).toEqual({ result: "saved", rev: 101 });
	});

	it("answers a refusal without a revision", async () => {
		const { state, answer } = setup(async () => null);
		state.active = null;
		expect(await answer(score)).toEqual({ result: "rejected" });
	});

	it("keeps an entry when the mutation fails and the round still plays", async () => {
		const { handle, reportRejected } = setup(() =>
			Promise.reject(new Error(serverError)),
		);
		expect(await handle(score)).toBe("retry");
		expect(reportRejected).not.toHaveBeenCalled();
	});

	it("rejects an entry whose round was finished while it was saved, unreported", async () => {
		const { state, handle, reportRejected } = setup(async () => {
			state.active = null;
			throw new Error("Round is not active.");
		});
		expect(await handle(score)).toBe("rejected");
		expect(reportRejected).not.toHaveBeenCalled();
	});

	it("rejects and reports a ConvexError at once", async () => {
		const refusal = Object.assign(new Error("Hole is locked."), {
			name: "ConvexError",
		});
		const { handle, saveHole, reportRejected } = setup(() =>
			Promise.reject(refusal),
		);
		expect(await handle(score)).toBe("rejected");
		expect(reportRejected).toHaveBeenCalledWith({
			kind: "score",
			roundId: "r1",
			reason: "ConvexError",
		});
		// The next resend gets the same answer without saving again.
		expect(await handle(score)).toBe("rejected");
		expect(saveHole).toHaveBeenCalledTimes(1);
	});

	it("rejects and reports an argument validation error at once", async () => {
		const { handle, reportRejected } = setup(() =>
			Promise.reject(
				new Error(
					"[CONVEX M(rounds:saveHole)] [Request ID: abc] Server Error\nArgumentValidationError: Value does not match validator.",
				),
			),
		);
		expect(await handle(score)).toBe("rejected");
		expect(reportRejected).toHaveBeenCalledWith({
			kind: "score",
			roundId: "r1",
			reason: "ArgumentValidationError",
		});
	});

	it("keeps an entry on a network or unknown error, however often", async () => {
		const { handle, reportRejected } = setup(() =>
			Promise.reject(new TypeError("Network request failed")),
		);
		for (let i = 0; i < MAX_SERVER_FAILURES + 2; i++) {
			expect(await handle(score)).toBe("retry");
		}
		expect(reportRejected).not.toHaveBeenCalled();
	});

	it(`rejects and reports an entry after ${MAX_SERVER_FAILURES} server errors in a row`, async () => {
		const { handle, reportRejected } = setup(() =>
			Promise.reject(new Error(serverError)),
		);
		for (let i = 1; i < MAX_SERVER_FAILURES; i++) {
			expect(await handle(score)).toBe("retry");
		}
		expect(reportRejected).not.toHaveBeenCalled();
		expect(await handle(score)).toBe("rejected");
		expect(reportRejected).toHaveBeenCalledWith({
			kind: "score",
			roundId: "r1",
			reason: "repeated",
		});
	});

	it("starts counting again after an error that is not the server's", async () => {
		let fail = new Error(serverError);
		const { handle } = setup(() => Promise.reject(fail));
		for (let i = 1; i < MAX_SERVER_FAILURES; i++) await handle(score);
		fail = new TypeError("Network request failed");
		expect(await handle(score)).toBe("retry");
		fail = new Error(serverError);
		expect(await handle(score)).toBe("retry");
	});

	it("counts server errors per entry", async () => {
		const { handle } = setup(() => Promise.reject(new Error(serverError)));
		for (let i = 1; i < MAX_SERVER_FAILURES; i++) await handle(score);
		expect(await handle({ ...score, id: "e2" })).toBe("retry");
	});

	it("keeps a real round's entries while a simulated round plays", async () => {
		const { state, saveHole, handle } = setup(async () => null);
		state.simulating = true;
		expect(await handle({ ...score, roundId: "real" })).toBe("retry");
		state.simulating = false;
		expect(await handle({ ...score, roundId: "real" })).toBe("rejected");
		expect(saveHole).not.toHaveBeenCalled();
	});
});

describe("one entry per slot (APP-2160)", () => {
	it("runs a hole's next entry only once the one running for it settled", async () => {
		const settle: Array<() => void> = [];
		const { saveHole, handle } = setup(
			() => new Promise<void>((resolve) => settle.push(resolve)),
		);
		const first = handle(score);
		expect(await handle({ ...score, id: "e2", strokes: 6 })).toBe("retry");
		// Another hole is not held up.
		const other = handle({ ...score, id: "e3", holeIndex: 1 });
		expect(saveHole).toHaveBeenCalledTimes(2);
		for (const resolve of settle) resolve();
		expect(await first).toBe("saved");
		expect(await other).toBe("saved");
		saveHole.mockImplementation(async () => undefined);
		expect(await handle({ ...score, id: "e2", strokes: 6 })).toBe("saved");
		expect(saveHole).toHaveBeenCalledTimes(3);
	});

	it("answers a score the server holds already without saving it again", async () => {
		const { state, saveHole, handle } = setup(async () => null);
		state.active = {
			...active,
			scores: [
				{
					holeIndex: 0,
					playerIndex: 0,
					revision: 4,
					operationId: "phone:watch-e1",
				},
			],
		} as typeof active;
		expect(await handle({ ...score, baseRevision: 2 })).toBe("saved");
		expect(saveHole).not.toHaveBeenCalled();
	});
});

describe("a write the server ran once already (APP-2160)", () => {
	it("answers saved, with no revision, when the server holds the write under another reading", async () => {
		const { saveHole, reportRejected, answer } = setup(async () => {
			throw Object.assign(new Error("used"), {
				name: "ConvexError",
				data: { code: "operationConflict" },
			});
		});
		// No revision: a later phone edit in the context must win over it.
		expect(await answer(score)).toEqual({ result: "saved" });
		expect(saveHole).toHaveBeenCalledTimes(1);
		expect(reportRejected).not.toHaveBeenCalled();
	});
});

describe("beforeFinish (APP-2160)", () => {
	it("queues an entry answered retry while the round loaded", async () => {
		const { state, saveHole, handle, answer } = setup(async () => null);
		state.active = undefined as never;
		expect(await handle(score)).toBe("retry");
		state.active = active;
		await answer.beforeFinish("r1");
		expect(saveHole).toHaveBeenCalledTimes(1);
		expect(saveHole).toHaveBeenCalledWith(expect.anything(), "e1", {
			queue: true,
		});
		// Its resend is answered from that save, never saved twice.
		expect(await handle(score)).toBe("saved");
		expect(saveHole).toHaveBeenCalledTimes(1);
	});

	it("queues an entry whose live save failed, not one already saved", async () => {
		let fail = true;
		const { saveHole, handle, answer } = setup(async () => {
			if (fail) throw new TypeError("Network request failed");
			return null;
		});
		expect(await handle(score)).toBe("retry");
		expect(await handle({ ...score, id: "e2", holeIndex: 1 })).toBe("retry");
		fail = false;
		expect(await handle({ ...score, id: "e2", holeIndex: 1 })).toBe("saved");
		saveHole.mockClear();
		await answer.beforeFinish("r1");
		expect(saveHole).toHaveBeenCalledTimes(1);
		expect(saveHole).toHaveBeenCalledWith(
			expect.objectContaining({ holeIndex: 0 }),
			"e1",
			{ queue: true },
		);
	});

	it("waits for an entry still running, then queues it if it failed", async () => {
		let fail: (error: Error) => void = () => {};
		const { saveHole, handle, answer } = setup(
			() => new Promise((_, reject) => (fail = reject)),
		);
		const first = handle(score);
		let done = false;
		const gate = answer.beforeFinish("r1").then(() => {
			done = true;
		});
		await Promise.resolve();
		expect(done).toBe(false);
		saveHole.mockImplementation(async () => null);
		fail(new TypeError("Network request failed"));
		expect(await first).toBe("retry");
		await gate;
		expect(saveHole).toHaveBeenLastCalledWith(expect.anything(), "e1", {
			queue: true,
		});
	});

	it("never queues an entry the watch replaced since (review: Finish restoring a replaced score)", async () => {
		const { state, saveHole, handle, answer } = setup(async () => null);
		state.active = undefined as never;
		expect(await handle(score)).toBe("retry");
		state.active = active;
		expect(await handle({ ...score, id: "e2", strokes: 6 })).toBe("saved");
		saveHole.mockClear();
		await answer.beforeFinish("r1");
		expect(saveHole).not.toHaveBeenCalled();
	});

	it("fails when an entry still cannot be queued, so the Finish waits", async () => {
		const { state, handle, answer } = setup(async () => {
			throw new TypeError("Storage full");
		});
		state.active = undefined as never;
		expect(await handle(score)).toBe("retry");
		state.active = active;
		await expect(answer.beforeFinish("r1")).rejects.toThrow(
			"A Watch entry could not be queued.",
		);
	});

	it("leaves rejected entries and other rounds alone", async () => {
		const { state, saveHole, handle, answer } = setup(async () => null);
		state.active = undefined as never;
		expect(await handle({ ...score, roundId: "r2" })).toBe("retry");
		state.active = null;
		expect(await handle({ ...score, id: "e3" })).toBe("rejected");
		state.active = active;
		await answer.beforeFinish("r1");
		expect(saveHole).not.toHaveBeenCalled();
	});
});

describe("classifyFailure", () => {
	it("tells refusals, server errors and the rest apart", () => {
		expect(
			classifyFailure(Object.assign(new Error("x"), { name: "ConvexError" })),
		).toEqual({ kind: "deterministic", errorClass: "ConvexError" });
		expect(classifyFailure(new Error(serverError))).toEqual({
			kind: "server",
		});
		expect(classifyFailure(new TypeError("Network request failed"))).toEqual({
			kind: "other",
		});
		expect(classifyFailure("weird")).toEqual({ kind: "other" });
	});
});
