import {
	addBeforeFinish,
	BEFORE_FINISH_MS,
	beforeFinish,
} from "./before-finish";

afterEach(() => jest.useRealTimers());

describe("beforeFinish (APP-2160)", () => {
	it("is undefined without a gate, so the finish goes on in the same tick", () => {
		expect(beforeFinish("r1")).toBeUndefined();
	});

	it("runs each gate for the round and stops after its removal", async () => {
		const gate = jest.fn(async () => undefined);
		const remove = addBeforeFinish(gate);
		await beforeFinish("r1");
		expect(gate).toHaveBeenCalledWith("r1");
		remove();
		expect(beforeFinish("r1")).toBeUndefined();
	});

	it("never lets a failing or hanging gate stop the finish", async () => {
		jest.useFakeTimers();
		const removeFailing = addBeforeFinish(async () => {
			throw new Error("boom");
		});
		const removeHanging = addBeforeFinish(() => new Promise(() => {}));
		let done = false;
		const run = beforeFinish("r1")?.then(() => {
			done = true;
		});
		await jest.advanceTimersByTimeAsync(BEFORE_FINISH_MS - 1);
		expect(done).toBe(false);
		await jest.advanceTimersByTimeAsync(1);
		await run;
		expect(done).toBe(true);
		removeFailing();
		removeHanging();
	});
});
