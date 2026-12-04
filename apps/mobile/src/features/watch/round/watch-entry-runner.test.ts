import { createWatchEntryRunner } from "./watch-entry-runner";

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

function setup(save: () => Promise<unknown>) {
	const state = { active: active as typeof active | null, simulating: false };
	const saveHole = jest.fn(save);
	const handle = createWatchEntryRunner({
		active: () => state.active,
		simulating: () => state.simulating,
		saveHole,
		setCurrentHole: jest.fn(async () => null),
	});
	return { state, saveHole, handle };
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

	it("keeps an entry when the mutation fails and the round still plays", async () => {
		const { handle } = setup(() => Promise.reject(new Error("Server Error")));
		expect(await handle(score)).toBe("retry");
	});

	it("rejects an entry whose round was finished while it was saved", async () => {
		const { state, handle } = setup(async () => {
			state.active = null;
			throw new Error("Round is not active.");
		});
		expect(await handle(score)).toBe("rejected");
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
