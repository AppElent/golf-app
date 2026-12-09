import { en } from "../../../i18n/messages/en";
import { nl } from "../../../i18n/messages/nl";
import {
	barWidths,
	chartMax,
	isLeakCategory,
	leakCount,
	signedStrokes,
} from "./leak-model";

const decimal = (n: number) => n.toFixed(1).replace(".", ",");

describe("signedStrokes", () => {
	it("signs a gap with a true minus and leaves zero bare", () => {
		expect(signedStrokes(1.6, decimal)).toBe("+1,6");
		expect(signedStrokes(-0.12, decimal)).toBe("−0,1");
		expect(signedStrokes(0.04, decimal)).toBe("0,0");
	});
});

describe("leakCount", () => {
	it("counts in the category's own words", () => {
		expect(leakCount("nl", nl.leak, "threePutts", 3)).toBe("3 drie-putts");
		expect(leakCount("nl", nl.leak, "threePutts", 1)).toBe("1 drie-putt");
		expect(leakCount("nl", nl.leak, "penalties", 1)).toBe("1 strafslag");
		expect(leakCount("nl", nl.leak, "fairwayLeft", 2)).toBe("2 × links");
		expect(leakCount("en", en.leak, "threePutts", 3)).toBe("3 3-putts");
		expect(leakCount("en", en.leak, "greenInside100", 1)).toBe(
			"1 green missed",
		);
	});
});

describe("barWidths", () => {
	it("scales the larger value to 80% of the track", () => {
		expect(barWidths(2.4, 0.8)).toEqual([0.8, (0.8 / 2.4) * 0.8]);
		expect(barWidths(0, 0)).toEqual([0, 0]);
	});
});

describe("chartMax", () => {
	it("leaves headroom over the highest bar or line", () => {
		const points = [
			{ roundId: "a", rate: 2, best: false },
			{ roundId: "b", rate: null, best: false },
		];
		expect(chartMax(points, [3, 1])).toBeCloseTo(3.3);
		expect(chartMax([], [0])).toBe(1);
	});
});

describe("isLeakCategory", () => {
	it("accepts only known categories", () => {
		expect(isLeakCategory("threePutts")).toBe(true);
		expect(isLeakCategory("putts")).toBe(false);
		expect(isLeakCategory(undefined)).toBe(false);
	});
});
