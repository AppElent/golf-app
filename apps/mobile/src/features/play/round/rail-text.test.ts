import { playEn, playNl } from "../../../i18n/messages/play";
import { railRowText } from "./rail-text";

const at = { lat: 52, lng: 5 };
const count = 1;

describe("railRowText", () => {
	it("shortens a hazard on screen and spells it out for VoiceOver", () => {
		const bunker = {
			kind: "bunker",
			at,
			meters: 208,
			carry: 225,
			count,
		} as const;
		expect(
			railRowText({ ...bunker, side: "right" }, "m", false, playNl),
		).toEqual({
			label: "Bunker R",
			number: "208",
			carry: "225",
			spoken: "Bunker rechts, 208 meter, carry 225. Richtpunt hierheen.",
		});
	});

	it("names bunkers that share a row together", () => {
		const bunkers = { kind: "bunker", at, meters: 412, carry: 435 } as const;
		const { label, spoken } = railRowText(
			{ ...bunkers, side: "left", count: 3 },
			"m",
			false,
			playNl,
		);
		expect(label).toBe("Bunkers L");
		expect(spoken).toBe(
			"Bunkers links, 412 meter, carry 435. Richtpunt hierheen.",
		);
	});

	it("names no side for water across the line", () => {
		const water = {
			kind: "water",
			at,
			meters: 100,
			carry: 120,
			count,
		} as const;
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
			{ kind: "center", at, meters: 152, count },
			"m",
			true,
			playNl,
		);
		expect(label).toBe("Midden");
		expect(carry).toBeNull();
		expect(spoken).toBe("Midden green, 152 meter. Richtpunt staat hier.");
	});
});
