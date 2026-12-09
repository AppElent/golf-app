import { en } from "../../../i18n/messages/en";
import { nl } from "../../../i18n/messages/nl";
import { hazardText } from "./hazard-text";

const water = {
	kind: "water" as const,
	side: "left" as const,
	reach: 208,
	carry: 225,
};

describe("hazardText", () => {
	it("reads short on screen and in full words for VoiceOver (en)", () => {
		expect(hazardText(water, "m", en.play)).toEqual({
			shown: "Water L · 208 / 225 over",
			spoken: "Water left, 208 m to reach, 225 m to carry",
		});
	});

	it("uses L, R and M in Dutch", () => {
		expect(hazardText(water, "m", nl.play).shown).toBe(
			"Water L · 208 / 225 voorbij",
		);
		expect(
			hazardText({ ...water, kind: "bunker", side: "center" }, "m", nl.play)
				.shown,
		).toBe("Bunker M · 208 / 225 voorbij");
		expect(hazardText({ ...water, side: "right" }, "m", nl.play).spoken).toBe(
			"Water rechts, 208 m tot begin, 225 m tot voorbij",
		);
	});

	it("has no arrows left", () => {
		for (const side of ["left", "right", "center"] as const) {
			const { shown } = hazardText({ ...water, side }, "yd", en.play);
			expect(shown).not.toMatch(/[←→↑]/);
		}
	});
});
