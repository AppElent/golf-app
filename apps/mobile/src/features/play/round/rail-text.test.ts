import { playEn, playNl } from "../../../i18n/messages/play";
import { railHazardLimit, railRowText } from "./rail-text";

const at = { lat: 52, lng: 5 };

describe("railRowText", () => {
	it("shortens a hazard on screen and spells it out for VoiceOver", () => {
		const bunker = { kind: "bunker", at, meters: 208, carry: 225 } as const;
		expect(
			railRowText({ ...bunker, side: "right" }, "m", false, playNl),
		).toEqual({
			label: "Bunker R",
			carry: "carry 225",
			spoken: "Bunker rechts, 208 meter, carry 225. Richtpunt hierheen.",
		});
	});

	it("names no side for water across the line", () => {
		const water = { kind: "water", at, meters: 100, carry: 120 } as const;
		const { label, spoken } = railRowText(
			{ ...water, side: "center" },
			"yd",
			true,
			playEn,
		);
		expect(label).toBe("Water");
		expect(spoken).toBe("Water, 109 yards, carry 131. Target is here.");
	});

	it("says which middle it is", () => {
		const { label, carry, spoken } = railRowText(
			{ kind: "center", at, meters: 152 },
			"m",
			true,
			playNl,
		);
		expect(label).toBe("Midden");
		expect(carry).toBeNull();
		expect(spoken).toBe("Midden green, 152 meter. Richtpunt staat hier.");
	});
});

describe("railHazardLimit", () => {
	it("lists what fits, at most four", () => {
		expect(railHazardLimit(640, 1)).toBe(4);
		expect(railHazardLimit(500, 1)).toBe(3);
		expect(railHazardLimit(500, 1.25)).toBe(2);
		expect(railHazardLimit(100, 1)).toBe(0);
	});
	it("stops shrinking at the cap of the text size", () => {
		expect(railHazardLimit(500, 3)).toBe(railHazardLimit(500, 1.25));
	});
});
