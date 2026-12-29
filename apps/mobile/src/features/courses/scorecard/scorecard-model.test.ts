import { scorecardIssues } from "@fairway/core/scorecard";
import {
	type ScorecardDraft,
	toScorecard,
} from "@fairway/core/scorecard-draft";
import { en } from "../../../i18n/messages/en";
import { nl } from "../../../i18n/messages/nl";
import {
	createdSince,
	detailsDirty,
	firstEmptyField,
	holeIssue,
	holeSubtitle,
	issuesByField,
	issueText,
	nextStep,
	teeSubtitle,
} from "./scorecard-model";

const draft = (holes = 2): ScorecardDraft => ({
	name: "Old",
	club: "Noordwijkse",
	city: "Noordwijk",
	tees: [
		{ marker: "white", menCr: "", menSlope: "", womenCr: "", womenSlope: "" },
		{ marker: "red", menCr: "", menSlope: "", womenCr: "", womenSlope: "" },
	],
	holes: Array.from({ length: holes }, (_, i) => ({
		number: i + 1,
		par: "",
		strokeIndex: "",
		lengths: {},
	})),
});

describe("issue text", () => {
	it("names every other hole with a repeated SI, in the phone's language", () => {
		const one = {
			code: "strokeIndexTwice" as const,
			params: { si: 3, others: [7] },
		};
		const many = {
			code: "strokeIndexTwice" as const,
			params: { si: 3, others: [7, 9, 12] },
		};
		expect(issueText(en.courses, "en", one)).toBe(
			"SI 3 is on hole 7 too. Use each number once.",
		);
		expect(issueText(en.courses, "en", many)).toBe(
			"SI 3 is on holes 7, 9 and 12 too. Use each number once.",
		);
		expect(issueText(nl.courses, "nl", many)).toBe(
			"SI 3 staat ook op holes 7, 9 en 12. Gebruik elk nummer één keer.",
		);
	});

	it("words each issue the shared rules raise, in Dutch too", () => {
		const d = draft(9);
		d.name = "";
		d.holes[0].par = "8";
		d.holes[1].strokeIndex = "19";
		d.holes[2].lengths.white = "1200";
		const issues = scorecardIssues(toScorecard(d), 9);
		expect(issues.length).toBeGreaterThan(0);
		for (const issue of issues) {
			expect(issueText(nl.courses, "nl", issue)).not.toBe("");
			expect(issueText(nl.courses, "nl", issue)).not.toContain("{");
		}
		const byField = issuesByField(nl.courses, "nl", issues);
		expect(byField.get("hole.1.par")).toBe(nl.courses.cardIssues.par);
		expect(holeIssue(byField, 2)).toBe(nl.courses.cardIssues.strokeIndexRange);
	});

	it("falls back to the server's English from before issue codes", () => {
		const byField = issuesByField(en.courses, "en", [
			{ field: "name", message: "Old server text" } as never,
		]);
		expect(byField.get("name")).toBe("Old server text");
	});
});

describe("hole sheet steps", () => {
	it("walks SI, then each tee's length, then the next hole, then closes", () => {
		const d = draft(2);
		expect(nextStep(d, 1, "si")).toEqual({
			kind: "field",
			field: "length.white",
		});
		expect(nextStep(d, 1, "length.white")).toEqual({
			kind: "field",
			field: "length.red",
		});
		expect(nextStep(d, 1, "length.red")).toEqual({ kind: "hole", number: 2 });
		expect(nextStep(d, 2, "length.red")).toEqual({ kind: "done" });
	});

	it("opens a hole at its first empty field, else at SI", () => {
		const d = draft(1);
		expect(firstEmptyField(d, 1)).toBe("si");
		d.holes[0].strokeIndex = "5";
		expect(firstEmptyField(d, 1)).toBe("length.white");
		d.holes[0].lengths = { white: "350", red: "300" };
		expect(firstEmptyField(d, 1)).toBe("si");
	});

	it("says what a hole row is missing", () => {
		const hole = draft(1).holes[0];
		expect(holeSubtitle(en.courses, hole, undefined)).toBe(
			"Par and SI missing",
		);
		expect(holeSubtitle(en.courses, { ...hole, par: "4" }, undefined)).toBe(
			"Par 4 · SI missing",
		);
		expect(
			holeSubtitle(
				en.courses,
				{ ...hole, par: "4", strokeIndex: "7" },
				undefined,
			),
		).toBe("Par 4 · SI 7");
		expect(holeSubtitle(en.courses, hole, "Wrong")).toBe("Wrong");
	});
});

it("lists a tee's rating per gender, with the locale's decimal", () => {
	const tee = { ...draft().tees[0], menCr: "71.2", menSlope: "131" };
	const comma = (t: string) => t.replace(".", ",");
	expect(teeSubtitle(nl.courses, tee, new Map(), comma)).toContain("71,2");
	expect(teeSubtitle(en.courses, draft().tees[0], new Map(), comma)).toBe(
		en.courses.cardTeeUnrated,
	);
});

describe("an interrupted create", () => {
	const course = (patch: Record<string, unknown>) => ({
		_id: "c1",
		_creationTime: 1,
		name: "Old",
		club: "Noordwijkse",
		ownerId: "u1",
		...patch,
	});

	it("finds only the user's new scorecard course with the same club and name", () => {
		const list = [
			course({ _id: "new", name: " old " }),
			course({ _id: "before" }),
			course({ _id: "other", name: "New" }),
			course({ _id: "catalog", catalogKey: "k" }),
			course({ _id: "copy", forkedFrom: "x" }),
			course({ _id: "retired", retired: true }),
		];
		expect(
			createdSince(list, new Set(["before"]), {
				club: "noordwijkse",
				name: "Old",
			}).map((c) => c._id),
		).toEqual(["new"]);
	});
});

it("asks before leaving the new-course form only once something changed", () => {
	const blank = {
		club: "Kennemer",
		name: "",
		city: "",
		holeCount: 18 as const,
		suggest: true,
	};
	expect(detailsDirty(blank, "Kennemer")).toBe(false);
	expect(detailsDirty({ ...blank, name: "A" }, "Kennemer")).toBe(true);
	expect(detailsDirty({ ...blank, holeCount: 9 }, "Kennemer")).toBe(true);
	expect(detailsDirty({ ...blank, suggest: false }, "Kennemer")).toBe(true);
	expect(detailsDirty({ ...blank, club: "Kenn" }, "Kennemer")).toBe(true);
});
