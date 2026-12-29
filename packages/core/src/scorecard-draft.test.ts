import { describe, expect, it } from "vitest";
import {
	addTee,
	checkDraft,
	draftFromCourse,
	firstMissingHole,
	freeMarkers,
	issueCount,
	removeTee,
	type ScorecardDraft,
	sameDraft,
	teeLengthCount,
	toScorecard,
} from "./scorecard-draft";

function blank(holeCount = 18): ScorecardDraft {
	return {
		name: "De Vlietlanden",
		club: "Golfclub De Vlietlanden",
		city: "Leiden",
		tees: [],
		holes: Array.from({ length: holeCount }, (_, i) => ({
			number: i + 1,
			par: "",
			strokeIndex: "",
			lengths: {},
		})),
	};
}

describe("scorecard draft", () => {
	it("reads a stored course back into the form", () => {
		const draft = draftFromCourse({
			course: { name: "Course", club: "Club", city: "City" },
			tees: [
				{
					name: "Geel · heren",
					marker: "yellow",
					courseRating: 70.9,
					slopeRating: 129,
				},
				{
					name: "Rood · dames",
					marker: "red",
					courseRating: 71.8,
					slopeRating: 127,
				},
			],
			holes: [{ number: 1, par: 4, strokeIndex: 7, lengths: { yellow: 342 } }],
		});
		expect(draft.tees).toEqual([
			{
				marker: "yellow",
				menCr: "70.9",
				menSlope: "129",
				womenCr: "",
				womenSlope: "",
			},
			{
				marker: "red",
				menCr: "",
				menSlope: "",
				womenCr: "71.8",
				womenSlope: "127",
			},
		]);
		expect(draft.holes[0]).toEqual({
			number: 1,
			par: "4",
			strokeIndex: "7",
			lengths: { yellow: "342" },
		});
	});

	it("saves an empty field as no value, and a comma as a decimal point", () => {
		let draft = addTee(blank(9), "yellow");
		draft.tees[0] = { ...draft.tees[0], menCr: "35,2", menSlope: "120" };
		draft.holes[0] = {
			...draft.holes[0],
			par: "4",
			lengths: { yellow: "342" },
		};
		const card = toScorecard(draft);
		expect(card.tees).toEqual([
			{ marker: "yellow", men: { courseRating: 35.2, slopeRating: 120 } },
		]);
		expect(card.holes[0]).toEqual({
			number: 1,
			par: 4,
			lengths: { yellow: 342 },
		});
		expect(card.holes[1]).toEqual({ number: 2, lengths: {} });
		draft = removeTee(draft, "yellow");
		expect(toScorecard(draft).holes[0].lengths).toEqual({});
	});

	it("names each broken field, and counts the duplicate stroke index once", () => {
		const draft = addTee(blank(), "yellow");
		draft.tees[0] = { ...draft.tees[0], menCr: "70.9", menSlope: "29" };
		draft.holes[4].strokeIndex = "1";
		draft.holes[10].strokeIndex = "1";
		const check = checkDraft(draft);
		expect(check.byField.get("tee.yellow.men.slope")).toBe(
			"Slope is between 55 and 155.",
		);
		expect(check.byField.get("hole.5.strokeIndex")).toBe(
			"SI 1 is on hole 11 too. Use each number once.",
		);
		expect(check.byField.get("hole.11.strokeIndex")).toBe(
			"SI 1 is on hole 5 too. Use each number once.",
		);
		expect(issueCount(check.issues)).toBe(2);
	});

	it("counts the holes a tee has lengths on, and finds the first missing hole", () => {
		const draft = addTee(addTee(blank(), "yellow"), "red");
		draft.holes[0].lengths = { yellow: "342", red: " " };
		draft.holes[1].lengths = { yellow: "120" };
		expect(teeLengthCount(draft, "yellow")).toBe(2);
		expect(teeLengthCount(draft, "red")).toBe(0);
		expect(firstMissingHole(draft)).toBe(1);
		draft.holes[0] = { ...draft.holes[0], par: "4", strokeIndex: "7" };
		expect(firstMissingHole(draft)).toBe(2);
	});

	it("parses a comma or a point as the decimal separator", () => {
		const draft = addTee(blank(9), "yellow");
		draft.tees[0] = { ...draft.tees[0], menCr: "35,4", womenCr: "36.1" };
		draft.tees[0] = { ...draft.tees[0], menSlope: "121", womenSlope: "119" };
		expect(toScorecard(draft).tees[0]).toEqual({
			marker: "yellow",
			men: { courseRating: 35.4, slopeRating: 121 },
			women: { courseRating: 36.1, slopeRating: 119 },
		});
		expect(checkDraft(draft).issues).toEqual([]);
	});

	it("refuses a half-typed rating instead of dropping it", () => {
		const draft = addTee(blank(), "red");
		draft.tees[0] = { ...draft.tees[0], womenSlope: "127" };
		expect(checkDraft(draft).byField.has("tee.red.women.cr")).toBe(true);
	});

	it("keeps tees in card order and offers only free colours", () => {
		const draft = addTee(addTee(blank(), "red"), "white");
		expect(draft.tees.map((t) => t.marker)).toEqual(["white", "red"]);
		expect(freeMarkers(draft)).toEqual(["yellow", "blue", "orange"]);
	});

	it("sees no change when a value is typed and cleared again", () => {
		const before = blank();
		const after = structuredClone(before);
		after.holes[0].par = " ";
		expect(sameDraft(before, after)).toBe(true);
		after.holes[0].par = "4";
		expect(sameDraft(before, after)).toBe(false);
	});

	it("counts holes with par and stroke index as filled", () => {
		const draft = addTee(blank(9), "yellow");
		draft.tees[0].menCr = "35.2";
		draft.tees[0].menSlope = "120";
		for (const hole of draft.holes) {
			hole.par = "4";
			hole.strokeIndex = String(hole.number * 2 - 1);
		}
		expect(checkDraft(draft).progress).toEqual({
			filled: 9,
			total: 9,
			complete: true,
		});
	});
});
