import { en } from "../../../i18n/messages/en";
import { nl } from "../../../i18n/messages/nl";
import { personalBestLine, qualifyingStatus } from "./qualifying-model";

describe("qualifyingStatus", () => {
	it("says whether a qualifying round's scores are entered", () => {
		expect(qualifyingStatus(undefined, nl.complete)).toBeNull();
		expect(qualifyingStatus({ marker: "Jan" }, nl.complete)).toBe(
			"Qualifying · nog invoeren",
		);
		expect(qualifyingStatus({ marker: "Jan", enteredAt: 1 }, nl.complete)).toBe(
			"Qualifying · ingevoerd",
		);
	});
});

describe("personalBestLine", () => {
	it("words each personal best with what it beat", () => {
		const line = (best: Parameters<typeof personalBestLine>[0]) =>
			personalBestLine(best, en.complete, "Yellow");
		expect(
			line({ kind: "bestEver", holeCount: 18, strokes: 82, previous: 85 }),
		).toEqual({ title: "Best 18 holes ever: 82", sub: "Was 85" });
		expect(line({ kind: "bestOnTee", strokes: 41, previous: 43 })).toEqual({
			title: "Best here from Yellow: 41",
			sub: "Was 43",
		});
		expect(line({ kind: "firstEagle", ref: "(7)" })).toEqual({
			title: "First eagle ever, on hole 7",
			sub: null,
		});
		expect(line({ kind: "fewestPutts", putts: 28, previous: 30 }).title).toBe(
			"Fewest putts: 28",
		);
		expect(line({ kind: "firstBirdieOnHole", ref: "12" }).title).toBe(
			"First birdie on hole 12",
		);
	});
});
