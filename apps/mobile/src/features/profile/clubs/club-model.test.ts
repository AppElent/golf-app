import { parseCarry } from "./club-model";

describe("parseCarry", () => {
	it("accepts whole metres in range", () => {
		expect(parseCarry("150")).toEqual({ ok: true, value: 150 });
	});
	it.each(["0", "401", "15.5", ""])("rejects %s", (text) => {
		expect(parseCarry(text).ok).toBe(false);
	});
});

it("round-trips whole yards without rounding metres or changing a saved value", () => {
	const parsed = parseCarry("165", "yd");
	expect(parsed.ok && parsed.value).toBeCloseTo(150.876, 2);
	expect(parseCarry("164", "yd", 150)).toEqual({ ok: true, value: 150 });
	expect(parseCarry("438", "yd").ok).toBe(false);
});
