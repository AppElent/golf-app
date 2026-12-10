import { parStrip } from "./par-strip-model";

const type = (par: 3 | 4 | 5, average: number | null, holes = 10) => ({
	par,
	average,
	holes: average === null ? 0 : holes,
});

describe("parStrip", () => {
	it("shares a scale of at least 1 stroke", () => {
		const strip = parStrip([type(3, 3.25), type(4, 4.5), type(5, 4.75)]);
		expect(strip?.max).toBe(1);
		expect(strip?.rows.map((r) => r.bar)).toEqual([0.25, 0.5, 0.25]);
		expect(strip?.rows.map((r) => r.diff)).toEqual([0.25, 0.5, -0.25]);
	});
	it("grows the scale to the largest difference on either side", () => {
		expect(parStrip([type(3, 4.9), type(4, 6.45), type(5, 7.63)])?.max).toBe(3);
		expect(parStrip([type(3, 3), type(4, 5), type(5, 3.5)])?.max).toBe(2);
	});
	it("has no bar when the difference reads 0.0", () => {
		const strip = parStrip([type(3, 3), type(4, 4.04), type(5, 4.96)]);
		expect(strip?.rows.map((r) => r.bar)).toEqual([0, 0, 0]);
	});
	it("keeps a par type without holes, outside the scale", () => {
		const strip = parStrip([type(3, 3.5), type(4, 4.5), type(5, null)]);
		expect(strip?.max).toBe(1);
		expect(strip?.rows[2]).toEqual({
			par: 5,
			holes: 0,
			average: null,
			diff: null,
			bar: 0,
		});
	});
	it("is null when no par type has holes", () => {
		expect(parStrip([type(3, null), type(4, null), type(5, null)])).toBeNull();
	});
});
