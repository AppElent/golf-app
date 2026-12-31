import { describe, expect, it } from "vitest";
import {
	clubWords,
	courseRatingIssue,
	detailIssues,
	isScorecardCourse,
	issueCount,
	parIssue,
	SCORECARD_TEES,
	type Scorecard,
	sameClub,
	scorecardIssues,
	scorecardIssueText,
	scorecardProgress,
	slopeIssue,
	strokeIndexIssues,
	teeRowName,
	teesFromRows,
} from "./scorecard";

const holes = (si: number[], par = 4) =>
	si.map((strokeIndex, i) => ({
		number: i + 1,
		par,
		strokeIndex,
		lengths: { yellow: 300 },
	}));

const card = (over: Partial<Scorecard> = {}): Scorecard => ({
	name: "De Vlietlanden",
	club: "Golfclub De Vlietlanden",
	city: "Leiden",
	tees: [
		{
			marker: "yellow",
			men: { courseRating: 70.9, slopeRating: 129 },
		},
	],
	holes: holes([7, 15, 3, 11, 1, 13, 17, 5, 9, 8, 4, 16, 12, 2, 10, 18, 6, 14]),
	...over,
});

const fields = (issues: { field: string }[]) => issues.map((i) => i.field);

describe("par", () => {
	it("takes 3 to 6", () => {
		expect([3, 4, 5, 6].map(parIssue)).toEqual([null, null, null, null]);
		expect(parIssue(2)).toBe("Par is between 3 and 6.");
		expect(parIssue(7)).not.toBeNull();
		expect(parIssue(4.5)).not.toBeNull();
	});
});

describe("slope", () => {
	it("takes whole numbers from 55 to 155", () => {
		expect(slopeIssue(55)).toBeNull();
		expect(slopeIssue(155)).toBeNull();
		expect(slopeIssue(54)).toBe("Slope is between 55 and 155.");
		expect(slopeIssue(156)).not.toBeNull();
		expect(slopeIssue(120.5)).not.toBeNull();
	});
});

describe("course rating", () => {
	it("takes 45 to 90 for 18 holes", () => {
		expect(courseRatingIssue(45, 18)).toBeNull();
		expect(courseRatingIssue(72.1, 18)).toBeNull();
		expect(courseRatingIssue(90, 18)).toBeNull();
		expect(courseRatingIssue(44.9, 18)).not.toBeNull();
		expect(courseRatingIssue(90.1, 18)).not.toBeNull();
	});

	it("also takes a 9-hole rating on a 9-hole course", () => {
		expect(courseRatingIssue(26.7, 9)).toBeNull();
		expect(courseRatingIssue(70.9, 9)).toBeNull();
		expect(courseRatingIssue(19.9, 9)).not.toBeNull();
	});

	it("keeps one decimal", () => {
		expect(courseRatingIssue(70.95, 18)).not.toBeNull();
	});
});

describe("stroke index", () => {
	it("takes a permutation of 1–18 on 18 holes", () => {
		expect(scorecardIssues(card(), 18)).toEqual([]);
	});

	it("marks every hole of a duplicate, naming the others, as one thing to fix", () => {
		const issues = strokeIndexIssues([
			{ number: 5, strokeIndex: 1 },
			{ number: 11, strokeIndex: 1 },
			{ number: 14, strokeIndex: 1 },
			{ number: 2, strokeIndex: 2 },
		]);
		expect(issues[0]).toEqual({
			field: "hole.5.strokeIndex",
			code: "strokeIndexTwice",
			params: { si: 1, others: [11, 14] },
			group: "strokeIndex.1",
			message: "SI 1 is on holes 11 and 14 too. Use each number once.",
		});
		expect(fields(issues)).toEqual([
			"hole.5.strokeIndex",
			"hole.11.strokeIndex",
			"hole.14.strokeIndex",
		]);
		expect(issues[1].params?.others).toEqual([5, 14]);
		expect(issueCount(issues)).toBe(1);
	});

	it("words a duplicate with one other hole in the singular", () => {
		const issues = strokeIndexIssues([
			{ number: 5, strokeIndex: 1 },
			{ number: 11, strokeIndex: 1 },
		]);
		expect(issues.map((i) => i.message)).toEqual([
			"SI 1 is on hole 11 too. Use each number once.",
			"SI 1 is on hole 5 too. Use each number once.",
		]);
	});

	it("refuses a number outside 1–18", () => {
		expect(strokeIndexIssues([{ number: 1, strokeIndex: 19 }])).toHaveLength(1);
		expect(strokeIndexIssues([{ number: 1, strokeIndex: 0 }])).toHaveLength(1);
	});

	it("takes unique numbers up to 18 on 9 holes, as 9-hole cards print them", () => {
		const nine = card({ holes: holes([1, 3, 5, 7, 9, 11, 13, 15, 17], 3) });
		expect(scorecardIssues(nine, 9)).toEqual([]);
	});

	it("allows an incomplete card", () => {
		const partial = card();
		partial.holes[3] = { number: 4, lengths: {} };
		expect(scorecardIssues(partial, 18)).toEqual([]);
		expect(scorecardProgress(partial)).toEqual({
			filled: 17,
			total: 18,
			complete: false,
		});
		expect(scorecardProgress(card()).complete).toBe(true);
	});
});

describe("details and tees", () => {
	it("needs club, course name and city, each up to 80 characters", () => {
		expect(fields(detailIssues({ name: " ", club: "", city: "x" }))).toEqual([
			"club",
			"name",
		]);
		expect(
			detailIssues({ name: "x".repeat(81), club: "c", city: "x" })[0].field,
		).toBe("name");
	});

	it("saves a card without tees yet, but plays it only with one; a tee is rated for men or women", () => {
		const teeless = card({
			tees: [],
			holes: card().holes.map((h) => ({ ...h, lengths: {} })),
		});
		expect(scorecardIssues(teeless, 18)).toEqual([]);
		expect(scorecardProgress(teeless).complete).toBe(false);
		expect(
			fields(scorecardIssues(card({ tees: [{ marker: "red" }] }), 18)),
		).toContain("tee.red");
	});

	it("checks each tee's rating and refuses a colour twice", () => {
		const issues = scorecardIssues(
			card({
				tees: [
					{ marker: "yellow", men: { courseRating: 70.9, slopeRating: 29 } },
					{ marker: "yellow", women: { courseRating: 76.4, slopeRating: 137 } },
				],
			}),
			18,
		);
		expect(fields(issues)).toEqual(["tee.yellow.men.slope", "tee.yellow"]);
	});

	it("refuses a length for a tee the card lacks, and holes it lacks", () => {
		const c = card();
		c.holes[0].lengths = { blue: 300 };
		expect(fields(scorecardIssues(c, 18))).toEqual(["hole.1.length.blue"]);
		expect(fields(scorecardIssues(card(), 9))).toContain("holes");
	});

	it("names tees like the catalog and reads them back", () => {
		expect(teeRowName("yellow", "men")).toBe("Geel · heren");
		expect(teeRowName("red", "women")).toBe("Rood · dames");
		expect(
			teesFromRows([
				{
					name: "Rood · dames",
					marker: "red",
					courseRating: 71.8,
					slopeRating: 127,
				},
				{
					name: "Geel · heren",
					marker: "yellow",
					courseRating: 70.9,
					slopeRating: 129,
				},
			]),
		).toEqual([
			{ marker: "yellow", men: { courseRating: 70.9, slopeRating: 129 } },
			{ marker: "red", women: { courseRating: 71.8, slopeRating: 127 } },
		]);
	});
});

describe("scorecard course", () => {
	it("is owned and neither a copy nor a catalog course", () => {
		expect(isScorecardCourse({ ownerId: "u" })).toBe(true);
		expect(isScorecardCourse({ ownerId: "u", forkedFrom: "c" })).toBe(false);
		expect(isScorecardCourse({})).toBe(false);
	});
});

describe("same club", () => {
	it("ignores case, accents and filler words", () => {
		expect(clubWords("Golfclub De Vlietlanden")).toEqual(["vlietlanden"]);
		expect(sameClub("Golfclub Welderen", "Golfbaan Landgoed Welderen")).toBe(
			true,
		);
		expect(sameClub("De Oosterhoutse Golf Club", "Oosterhoutse GC")).toBe(true);
		expect(sameClub("Golf & Country Club Hénny", "henny")).toBe(true);
	});

	it("tells different clubs apart", () => {
		expect(sameClub("Golfclub Welderen", "De Oosterhoutse Golf Club")).toBe(
			false,
		);
		expect(sameClub("Golfclub", "Golfbaan")).toBe(false);
	});
});

describe("tee markers", () => {
	it("match the Convex validator's list", () => {
		expect(SCORECARD_TEES.map((t) => t.marker)).toEqual([
			"white",
			"yellow",
			"blue",
			"red",
			"orange",
		]);
	});
});

describe("issue codes", () => {
	it("gives every issue a code and the params a client words it with", () => {
		const issues = scorecardIssues(
			card({
				club: "",
				name: "x".repeat(81),
				tees: [
					{ marker: "yellow", men: { courseRating: 19, slopeRating: 30 } },
					{ marker: "red" },
				],
				holes: [
					{ number: 1, par: 7, strokeIndex: 19, lengths: { blue: 300 } },
					...holes([2, 3, 4, 5, 6, 7, 8, 9]).map((h) => ({
						...h,
						number: h.number + 1,
						lengths: { yellow: 1000 },
					})),
				],
			}),
			9,
		);
		expect(
			issues.map(({ field, code, params }) => ({ field, code, params })),
		).toEqual([
			{ field: "club", code: "detailMissing", params: { detail: "club" } },
			{
				field: "name",
				code: "detailTooLong",
				params: { detail: "name", limit: 81 },
			},
			{ field: "tee.yellow.men.cr", code: "courseRating", params: { low: 20 } },
			{ field: "tee.yellow.men.slope", code: "slope", params: undefined },
			{ field: "tee.red", code: "teeUnrated", params: undefined },
			{ field: "hole.1.par", code: "par", params: undefined },
			{ field: "hole.1.length.blue", code: "lengthNoTee", params: undefined },
			...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({
				field: `hole.${n}.length.yellow`,
				code: "length",
				params: undefined,
			})),
			{
				field: "hole.1.strokeIndex",
				code: "strokeIndexRange",
				params: undefined,
			},
		]);
		for (const i of issues) {
			expect(i.message).toBe(scorecardIssueText(i.code, i.params));
		}
	});

	it("keeps the web's English text", () => {
		expect(scorecardIssueText("detailMissing", { detail: "name" })).toBe(
			"Enter the course name.",
		);
		expect(scorecardIssueText("courseRating", { low: 45 })).toBe(
			"Course rating is between 45 and 90, with one decimal.",
		);
		expect(scorecardIssueText("holeCount", { holes: 18 })).toBe(
			"The card has 18 holes.",
		);
	});
});
