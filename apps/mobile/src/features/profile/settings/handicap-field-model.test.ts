import { parseHandicapIndex } from "@fairway/core/handicap";
import {
	joinHandicapText,
	splitHandicapText,
	typeHandicapText,
} from "./handicap-field-model";

const parse = (plus: boolean, digits: string) =>
	parseHandicapIndex(joinHandicapText({ plus, digits }));

describe("handicap field text", () => {
	it('stores "+1,2" as −1.2', () => {
		expect(splitHandicapText("+1,2")).toEqual({ plus: true, digits: "1,2" });
		expect(parse(true, "1,2")).toEqual({ valid: true, value: -1.2 });
	});

	it('takes "54" and "0" as they are', () => {
		expect(parse(false, "54")).toEqual({ valid: true, value: 54 });
		expect(parse(true, "0")).toEqual({ valid: true, value: 0 });
	});

	it("refuses values out of range", () => {
		expect(parse(false, "54,1").valid).toBe(false);
		expect(parse(false, "60").valid).toBe(false);
		expect(parse(true, "10,1").valid).toBe(false);
		expect(parse(true, "10").valid).toBe(true);
	});

	it("keeps empty empty, plus or not", () => {
		expect(joinHandicapText({ plus: true, digits: " " })).toBe("");
		expect(parse(true, "")).toEqual({ valid: true, value: null });
	});

	it("turns Plus on for a typed or pasted sign, and keeps it otherwise", () => {
		const regular = { plus: false, digits: "" };
		expect(typeHandicapText(regular, "+2,4")).toEqual({
			plus: true,
			digits: "2,4",
		});
		expect(typeHandicapText(regular, "−3")).toEqual({
			plus: true,
			digits: "3",
		});
		expect(typeHandicapText({ plus: true, digits: "1" }, "1,")).toEqual({
			plus: true,
			digits: "1,",
		});
	});
});
