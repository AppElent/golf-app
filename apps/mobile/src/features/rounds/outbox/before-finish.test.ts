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

	it("fails the finish when a gate fails", async () => {
		const remove = addBeforeFinish(async () => {
			throw new Error("boom");
		});
		await expect(beforeFinish("r1")).rejects.toThrow("boom");
		remove();
	});

	it("fails the finish when a gate hangs past the limit", async () => {
		jest.useFakeTimers();
		const remove = addBeforeFinish(() => new Promise(() => {}));
		let failed = false;
		const run = beforeFinish("r1")?.catch(() => {
			failed = true;
		});
		await jest.advanceTimersByTimeAsync(BEFORE_FINISH_MS - 1);
		expect(failed).toBe(false);
		await jest.advanceTimersByTimeAsync(1);
		await run;
		expect(failed).toBe(true);
		remove();
	});
});
